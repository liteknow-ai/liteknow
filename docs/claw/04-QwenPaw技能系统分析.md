# QwenPaw 技能系统分析

> 对开源项目 QwenPaw（`./QwenPaw-main`）的 skill 实现做技术拆解，为 LiteClaw 技能市场设计提供参考。
>
> **关联文档**：`03-Claw技能市场架构方案.md`

---

## 目录

1. [全景架构](#一全景架构)
2. [两层抽象：plugin vs skill](#二两层抽象plugin-vs-skill)
3. [数据模型](#三数据模型)
4. [存储与并发](#四存储与并发)
5. [注册与发现](#五注册与发现)
6. [调度执行](#六调度执行)
7. [池与工作区](#七池与工作区)
8. [生命周期](#八生命周期)
9. [插件加载链路](#九插件加载链路)
10. [技能市场上游](#十技能市场上游)
11. [技能本体结构](#十一技能本体结构)
12. [对 LiteClaw 的启发](#十二对-liteclaw-的启发)

---

## 一、全景架构

```
[packaged builtins: agents/skills/<name>-<lang>/SKILL.md]
            │  registry._get_packaged_builtin_registry (内存 cache)
            ▼
[hub.py] ──install/install_pool──> [SkillService | SkillPoolService]
            │                           │
            │  HTTP providers:           ▼
            │  github / skills.sh /      [skill_pool/<name>/SKILL.md]
            │  lobehub / modelscope /     + skill_pool/skill.json (manifest)
            │  aliyun / clawhub                ▲
            │                                  │
            │  download_to_workspace           │ upload_from_workspace
            ▼                                  │
[<workspace>/skills/<name>/SKILL.md] ◄─────────┘
            + <workspace>/skill.json (enabled / channels / config)
            │
            │ resolve_effective_skills + apply_skill_config_env_overrides
            ▼
   agent system prompt ← SKILL.md content ; env vars ← config
            │
            ▼
   agent 调用 execute_shell_command(cwd=skill_dir, python scripts/...)
```

**七层职责**（位于 `src/qwenpaw/agents/skill_system/`）：

| 层 | 文件 | 职责 |
|---|---|---|
| DTO | `models.py` | `SkillInfo` / `SkillRequirements` / `BuiltinSkillVariant` 等纯数据结构 |
| 存储 | `store.py` | 文件系统 + JSON manifest 原语（读写、锁、缓存、安全扫描） |
| 注册 | `registry.py` | 内置发现 / manifest reconcile / 运行时解析 / env 注入 |
| 池 | `pool_service.py` | 跨工作区共享技能库 CRUD |
| 工作区 | `workspace_service.py` | 单工作区技能生命周期 |
| 远程 | `hub.py` | 远程市场客户端（搜索/安装/导入） |
| 对外 | `__init__.py` | 仅暴露 14 个符号 |

---

## 二、两层抽象：plugin vs skill

QwenPaw 里 "plugin" 与 "skill" 是两层独立抽象，不是同义词。

| 维度 | Plugin | Skill |
|---|---|---|
| 入口 | `plugin.json` + Python backend | `SKILL.md`（YAML frontmatter + Markdown） |
| 类型 | `TOOL / PROVIDER / HOOK / COMMAND / FRONTEND / GENERAL`（`architecture.py:12`） | 纯 prompt + 可选脚本资产 |
| 加载方式 | `importlib` 动态加载到主进程 | 文件落盘 + manifest 索引，由 agent 读 prompt |
| 可执行性 | 是（函数/类） | 否（脚本由 agent 自行调 `execute_shell_command` 执行） |
| 归属 | 全局 `~/.qwenpaw/plugins/<id>/` | workspace 私有 + 跨 workspace 共享池 |

**打通点**：plugin 在 `register()` 中调 `PluginApi.register_skill_provider`（`api.py:514`），把自己 `skills/` 下的 `SKILL.md` 子目录复制到所有现存与新建 workspace，并在 manifest 标 `source: "plugin:<id>"`。卸载时反向清理（`api.py:734`）。

plugin 还可通过 `register_tool`（`api.py:399`）暴露为 LLM 可调用的 **tool**，通过 `register_provider` 暴露为模型 **provider**。**plugin 是载体**，根据注册方式分别成为 tool / skill / provider。

---

## 三、数据模型

`src/qwenpaw/agents/skill_system/models.py` —— 全部用 Pydantic/dataclass，**没有 ORM、没有数据库表**。

### 3.1 核心实体

- `SkillInfo`（`models.py:45-61`）：运行时返回给调用方的技能详情。字段：
  - `name`（运行时标识，刻意不来自 frontmatter）
  - `description` / `version_text` / `content`（SKILL.md 全文）
  - `source`（`builtin` / `customized`）
  - `references` / `scripts`（两个 dict 树）
  - `emoji`
- `SkillRequirements`（`models.py:64-68`）：声明式依赖
  - `require_bins`：系统二进制（如 `qpdf` / `pdftotext`）
  - `require_envs`：需注入的环境变量名
- `BuiltinSkillVariant` / `BuiltinSkillIdentity`（`models.py:27-42`）：内置技能语言变体建模，`<name>-<lang>`（如 `pdf-zh`），同一技能可有 `en` / `zh` 双变体。
- `SkillConflictError`（`models.py:71-76`）：导入冲突时携带 `detail`。

### 3.2 manifest 是同一份 JSON，但分两层

| manifest | 路径 | schema_version |
|---|---|---|
| pool manifest | `skill_pool/skill.json` | `skill-pool-manifest.v1` |
| workspace manifest | `<workspace>/skill.json` | `workspace-skill-manifest.v1` |

- **pool entry**（`store.py:620-644` + `registry.py:899-951`）：`name` / `description` / `version_text` / `source` / `protected` / `requirements` / `updated_at` / `external(bool)` / 可选 `builtin_language` / `builtin_source_name` / `config` / `tags` / `installed_from`。
- **workspace entry**（`workspace_service.py:70-85`）：`enabled` / `channels` / `source` / `installed_from` / `config` / `metadata`（**完整 pool entry 嵌入**）/ `requirements` / `updated_at`。

> workspace 是 pool 的"快照 + 启用状态 + 路由 + config"。pool 是真相，workspace 是该工作区的局部视图。

### 3.3 概念对照表（与 LiteClaw）

| QwenPaw | LiteClaw 对应 | 差异 |
|---|---|---|
| `source: builtin/customized` | `provenance: enterprise/personal` | QwenPaw 不区分企业/个人，只区分"出厂/自装" |
| `installed_from: github/clawhub/...` | 无 | QwenPaw 记录安装来源字面量 |
| `channels: [console/discord/feishu/...]` | 无 | QwenPaw 按 channel 路由技能可见性 |
| 无 visibility 字段 | 通过 pool vs workspace 物理分层 + `enabled` + `channels` 实现 | |

**没有版本 semver 强约束、没有依赖树**。版本靠 `version_text`（自由文本）+ `builtin_skill_version` frontmatter 比对。Config schema 不强制 JSON Schema，由 `metadata.requires.env/bins` + `config` 任意 dict 表达（`store.py:578-617`）。

---

## 四、存储与并发

`store.py` —— **文件系统 + JSON manifest，无 SQLite**。

### 4.1 路径布局（`store.py:56-131`）

- 共享池：`WORKING_DIR/skill_pool/`，manifest 为 `skill_pool/skill.json`
- 工作区技能：`<workspace_dir>/skills/<skill_name>/`（旧名 `skill/` 自动 rename，`store.py:65-74`）
- 额外只读根：通过 config 的 `skill_paths` 配置，primary pool 总是优先

### 4.2 manifest 表结构（JSON）

- pool 默认（`store.py:394-400`）：`schema_version="skill-pool-manifest.v1"` / `version`（单调时间戳）/ `skills: {name: entry}` / `builtin_skill_names: [name]`
- workspace 默认（`store.py:386-392`）：`schema_version="workspace-skill-manifest.v1"` / `skills: {name: entry}`

### 4.3 技能本体

每个技能是一个目录，**入口固定 `SKILL.md`**（YAML frontmatter + Markdown body），可选 `references/` / `scripts/` 子目录（`store.py:791-834`）。

### 4.4 并发与原子性

- 跨进程文件锁 `.{name}.lock`（POSIX 用 fcntl，Windows 用 msvcrt，`store.py:308-326`）
- 原子写：临时文件 + `replace`（`store.py:343-365`）
- `mutate_json` 包"读-改-写"事务（`store.py:368-378`）

### 4.5 缓存

- `lru_cache(256)` 按 `(path, mtime_ns)` 缓存文件文本（`store.py:735-741`）
- manifest 读走 mtime cache（`store.py:744-773`）
- 内存注册表模块级 `_builtin_cache`（`registry.py:180-195`）

### 4.6 安全

- zip 解压校验大小（200MB 上限）、拒绝 symlink、拒绝路径穿越（`store.py:466-540`）
- 每次安装跑 `scan_skill_directory` 安全扫描（`store.py:942-943`）
- `load_skill_file` 强校验路径不出 skill_dir（`workspace_service.py:751-781`）

---

## 五、注册与发现

`registry.py` —— **启动时扫描 + 按需 reconcile** 混合策略。

### 5.1 内置技能发现

`_iter_packaged_builtin_dirs`（`registry.py:216-225`）扫描 `agents/skills/` 下所有带 `SKILL.md` 的目录，正则 `^(?P<name>.+)-(?P<lang>en|zh)$`（`registry.py:51-53`）解析"技能名 + 语言变体"，结果构建 `dict[name, dict[lang, BuiltinSkillVariant]]` 内存注册表。

### 5.2 语言偏好

从 `WORKING_DIR/settings.json` 的 `builtin_skill_language` 或 `language` 字段推断（`registry.py:80-106`）。

### 5.3 池初始化

`ensure_skill_pool_initialized`（`registry.py:846-863`）首次创建目录后调 `import_builtin_skills` 把全部内置同步进池。

### 5.4 运行时索引（reconcile）

- `reconcile_pool_manifest`（`registry.py:954-1019`）：扫描磁盘 `_discover_pool_skill_dirs`（按优先级 primary > extras，`registry.py:871-896`），重建 manifest entry
- `reconcile_workspace_manifest`（`registry.py:1022-1129`）：对工作区做同样的事，并保留用户态 `enabled` / `channels` / `config`

> **manifest 是描述性而非权威性——磁盘才是真相**。manifest 与磁盘不一致时以磁盘为准，下次 reconcile 会修正。

### 5.5 生效技能解析

`resolve_effective_skills(workspace_dir, channel_name)`（`registry.py:1172-1187`）取 `enabled=True` 且 `channels` 命中（含 `"all"`）的技能名列表。

### 5.6 更新通知

`get_pool_builtin_update_notice`（`registry.py:1285-1418`）对比 `builtin_skill_names` baseline 与当前 registry，输出 `added` / `missing` / `updated` / `removed` 并算 SHA-256 fingerprint，避免重复打扰用户。

---

## 六、调度执行

**关键认知**：技能不是函数、不是子 agent、也不是独立进程——本质是**给主 agent 读取的 prompt + 可执行脚本资产**。

### 6.1 调用链路

1. 主 agent 启动某次 turn 前，`apply_skill_config_env_overrides(workspace_dir, channel_name)`（`registry.py:347-391`）作为 context manager 被调用：
   - 读取工作区 manifest
   - 对每个生效技能把 `config` 中匹配 `require_envs` 的键注入为环境变量
   - 同时 `QWENPAW_SKILL_CONFIG_<NAME>` 也带上完整 JSON（`registry.py:248-305`）
   - 引用计数式 acquire/release（`registry.py:308-344`），支持多技能并发

2. `resolve_effective_skills` 给出名字列表，`SkillService.list_available_skills`（`workspace_service.py:126-143`）返回 `SkillInfo[]`，其中 `content` 是 SKILL.md 全文。

3. agent 框架把 `content` 拼进 system prompt，把 `references` / `scripts` 树展示给模型。

4. 模型自行决定调用 `execute_shell_command(cwd=skill_dir, cmd="python scripts/...")` 之类的工具。

5. 输入输出无显式序列化协议——**脚本 stdin/stdout 就是接口**，技能内文档约定调用方式（如 `pdf-zh/SKILL.md:9-11`：`cd {this_skill_dir} && python scripts/...`）。

### 6.2 含义

- 技能本体不是"被框架调用的函数"，而是"被模型读取的说明书"
- 框架不解析 SKILL.md 的语义，只负责把它塞进 prompt
- 真正的"工具调用"由 agent 的 shell tool 完成，技能的脚本只是 cwd 不同的执行上下文

---

## 七、池与工作区

两个独立的服务类，管两份存储：

### 7.1 SkillPoolService（`pool_service.py:108-937`）

管 `WORKING_DIR/skill_pool/`，是**跨工作区共享的技能库**（不是"预加载子集"）。职责：

- `create_skill` / `import_from_zip` / `delete_skill`
- `save_pool_skill`（原地编辑 / 重命名两种模式，`pool_service.py:448-614`）
- `upload_from_workspace`：把工作区技能提升到池
- `download_to_workspace`：把池技能下发到工作区（含 `builtin_upgrade` / `language_switch` / `conflict` 三类预检，`pool_service.py:686-904`）
- `preflight_download_to_workspace` / `set_pool_skill_tags`

池 entry 写盘前先在 `staged_skill_dir` 临时目录跑 `scan_skill_dir_or_raise`，通过安全扫描后再 `copy_skill_dir` 到目标（`pool_service.py:168-177`）。

### 7.2 SkillService（`workspace_service.py:88-781`）

管单个工作区 `skills/` 目录与 `skill.json`，是**该工作区私有的、和单次会话绑定的技能上下文**。除常规 CRUD 外，独有：

- `enable_skill` / `disable_skill`（`workspace_service.py:554-652`）
- `set_skill_channels`：按 channel 路由（`workspace_service.py:654-679`）
- `load_skill_file`：安全读取 `references/` 或 `scripts/` 下文件（强校验路径不出 skill_dir，`workspace_service.py:751-781`）

---

## 八、生命周期

### 8.1 安装（远程 → 池/工作区）

入口 `hub.py`：

- `install_skill_from_hub`（`hub.py:2135`）→ 工作区
- `import_pool_skill_from_hub`（`hub.py:2188`）→ 池

流程：`_prepare_install_payload`（`hub.py:2096-2132`）校验 URL → `_match_provider`（`hub.py:2054-2060`，按 PROVIDERS 顺序匹配）→ 对应 fetcher 拉 bundle → `_normalize_bundle`（`hub.py:786-849`）规整成 `(name, content, references, scripts, extra_files)` → `SkillService.create_skill` / `SkillPoolService.create_skill` 落盘。

`InstallOrigin` 字面量记录来源（`hub.py:38-50`）：`skills-sh` / `github` / `lobehub` / `modelscope` / `aliyun` / `clawhub`。

### 8.2 冲突

同名时返回 `SkillConflictError` 带 `suggested_name`（`store.py:655-700` 用 `YYYYMMDDHHMMSS` 后缀，最多 100 次重试）。

### 8.3 升级

- `update_single_builtin`（`registry.py:1421-1488`）：只对 builtin 池 entry，用 packaged 版本 `copy_skill_dir` 覆盖
- `import_builtin_skills`（`registry.py:662-796`）：批量同步，区分 `imported` / `updated` / `unchanged` / `conflicts`

### 8.4 卸载

- `SkillService.delete_skill`（`workspace_service.py:709-749`）：要求技能**先 disable** 才能删
- `SkillPoolService.delete_skill`（`pool_service.py:340-377`）

### 8.5 回滚

- `create_skill` 失败时清理已写盘的目录（`pool_service.py:190-221` / `workspace_service.py:187-227`）
- manifest 写失败抛 `SkillsError` 但文件已回滚

### 8.6 版本锁定

**没有显式 lock 文件**。版本一致性靠：

- `version_text` 比对（`registry.py:1200-1269` 的 `synced` / `outdated` 状态）
- 工作区级靠 `builtin_language` + SKILL.md SHA-256 比对（`registry.py:432-452` / `pool_service.py:739-760`）

### 8.7 搜索

`search_hub_skills`（`hub.py:1980-2023`）调用 ClawHub `/api/v1/search`。

---

## 九、插件加载链路

### 9.1 入口与发现

- 入口：`loader.py:90` `PluginLoader`，构造时传 `plugin_dirs: List[Path]`
- 发现：`discover_plugins`（`loader.py:103`）遍历每个 `plugin_dirs` 下子目录，要求 `plugin.json` 存在，由 `_load_manifest` 读取 + `PluginManifest.from_dict`（`architecture.py:171`）pydantic 校验
- manifest 缺 `type` 时由 `_infer_type_from_meta`（`architecture.py:65`）回退推断

### 9.2 加载来源

| 来源 | 入口 |
|---|---|
| 本地目录 | `load_plugin`（`loader.py:253`） |
| 本地 zip / 远程 URL | `app/routers/plugins.py:512` `install_plugin` 或 `cli/plugin_commands.py:511` `qwenpaw plugin install`，下载解压后 `load_plugin_from_path`（`loader.py:685`） |

### 9.3 校验

- **未做密码学签名校验**
- zip 解压用 `_safe_extract_zip`（`plugins.py:81` / `plugin_commands.py:320`）防 Zip Slip
- `plugin_id` 拼接到 install_dir 时做 `is_relative_to` 路径穿越检查（`loader.py:737`）
- `validation.py:15` `validate_plugin_module` 复刻加载语义做 dry-run import，要求模块导出 `Plugin` 类或 `plugin` 实例
- 依赖校验 `_check_dependencies_satisfied`（`loader.py:196`）：`importlib.metadata.version` + `find_spec` 双探针

### 9.4 加载失败降级

- `load_all_plugins`（`loader.py:408`）对每个 plugin try/except，单插件失败只打 log 不阻塞其它
- `load_plugin_from_path` 失败抛 `RuntimeError` / `FileNotFoundError` / `ValueError`，HTTP 层转 400/409/500（`plugins.py:593-602`）

### 9.5 运行时隔离

**没有沙箱、没有独立进程/容器**。插件直接 `importlib.util.exec_module`（`loader.py:346`）加载到主进程，与宿主共享 sys.path、event loop、内存。模块名前缀 `plugin_<id>`（横杠转下划线），用 `submodule_search_locations=[plugin_dir]` 让相对导入不污染全局 sys.path。

**崩溃隔离策略**："注册表清理 + 模块驱逐"：

- `unload_plugin`（`loader.py:766`）按 plugin_id 运行 shutdown/uninstall hook
- 从 `sys.modules` 删除 `plugin_<id>` 及其所有子模块前缀（`loader.py:835-841`）
- 调 `registry.unregister_plugin`（`registry.py:626`）清空 providers/hooks/commands/HTTP 路由/prompt sections
- `_cleanup_plugin_tools`（`loader.py:863`）从 `qwenpaw.agents.tools` 删除该插件注册的工具属性与 `__all__` 项
- HTTP 路由的移除甚至绕过 FastAPI 的属性缓存（`loader.py:870`），直接操作 `sys.modules`

依赖安装在 `asyncio.to_thread` 里跑（`loader.py:247` / `755`），避免阻塞 event loop；subprocess 超时 300s，stdout/stderr 实时流式写日志（`_run_subprocess_with_streaming_log`，`loader.py:463`）。

frozen 桌面构建下用独立的 bundled CPython 装到 `~/.qwenpaw/plugin_runtime/py3.x-<os>-<arch>/site/`，再 `site.addsitedir` 注入 sys.path（`loader.py:64-87`），避免 `sys.executable` 是冻结后端二进制造成 crash-loop。

### 9.6 安装目录

`PLUGINS_DIR = WORKING_DIR / "plugins"`（`constant.py:250`），`WORKING_DIR` 默认 `~/.qwenpaw`（`constant.py:101`），可由 `QWENPAW_WORKING_DIR` 覆盖。

---

## 十、技能市场上游

### 10.1 providers

`market/providers/__init__.py:17` 注册 4 个 provider，全部实现 `base.py:17` 的 `MarketProvider` Protocol（`available()` / `search()`，超时统一 `MARKET_SEARCH_TIMEOUT_S=15.0`）：

| key | label | 上游 | 认证 | 文件 |
|---|---|---|---|---|
| `qwenpaw` | QwenPaw | `https://platform.agentscope.io/openapi/v1/skills` | 无（公开 GET） | `qwenpaw.py` |
| `clawhub` | ClawHub | `https://clawhub.ai/api/v1/search` | 无 | `clawhub.py` |
| `modelscope` | ModelScope | `https://www.modelscope.cn/openapi/v1/skills` | 无 | `modelscope.py` |
| `aliyun` | Aliyun AgentExplorer | `agentexplorer.aliyuncs.com`（ACS3-HMAC-SHA256 签名） | AK/SK 环境变量 `ALIBABA_CLOUD_ACCESS_KEY_ID/SECRET` | `aliyun.py` |

`available()` 用于 UI 灰掉不可用的源：qwenpaw/clawhub/modelscope 始终可用；aliyun 在缺 AK/SK 或缺 `alibabacloud_tea_openapi` 等 SDK 时返回原因字符串（`aliyun.py:170-190`）。**无镜像/缓存层——每次搜索直接打上游**。

### 10.2 下载与安装流程

1. UI/CLI 提交 `POST /api/plugins/install` body=`{source: url, force}`，路由 `app/routers/plugins.py:512`
2. `install_plugin` 检测 URL，下载到 `tempfile.mkdtemp()/plugin.zip`（`_async_download`），`_safe_extract_zip` 解压（`plugins.py:541`）
3. `_find_plugin_dir` 定位含 `plugin.json` 的根
4. `loader.load_plugin_from_path(source_path, install_dir=get_plugins_dir())`（`loader.py:685`）：
   - 读 `plugin.json` → `PluginManifest`；如已 loaded 且非 force 抛 `ValueError`
   - `target_dir = install_dir / plugin_id`，做 `is_relative_to` 防穿越
   - 若 `source_path != target_dir`：删除旧 target_dir，`shutil.copytree` 拷入
   - 若有 `requirements.txt`：`asyncio.to_thread(_install_requirements)`，先试 `python -m pip`，pip 缺失再找 `uv`（`_find_uv`，`loader.py:432`），frozen 走 `_install_requirements_frozen` 用 bundled Python `pip install --target`
   - 重新读 manifest，调 `load_plugin(manifest, target_dir, config)`：`importlib.util.spec_from_file_location` → `exec_module` → 取 `module.plugin` → 实例化 `PluginApi` → `plugin_def.register(api)`（支持 async）
5. `_post_load_setup` 重载 agents 让新工具生效

### 10.3 分类与检索

`categories.py:30` 定义 5 个逻辑分类（与 ModelScope 原生 enum 对齐）：

- `skill-management`
- `developer-tools`
- `ai-media`
- `frontend-development`
- `marketing-seo`

每个有 `qwenpaw` / `modelscope` 两个原生 code 槽 + 中英文 `fallback` 词。`resolve(category_id, provider_key, lang)`（`categories.py:86`）做路由：该 provider 有原生 code → 用之；否则用本地化回退词做关键词搜索。

目前 `qwenpaw` 槽全为 `None`（等官方公布 code），`modelscope` 槽全为有效 code。

**检索是纯关键词，无 embedding**。`market/service.py:39` `search_market` 并发 `asyncio.gather` 各 provider 的 `search()`，`limit` 截到 `[1, 50]`。`service.py:80` `_run_one` 在空 query + 不支持 browse + 无 category 时短路跳过；aliyun 用 `nextToken` 游标分页，最多 walk 50 页（`aliyun.py:41`）。结果合并后返回 `list[MarketResult]` + per-provider `(has_more, total)`。

---

## 十一、技能本体结构

以 `pdf-zh` 为例（`src/qwenpaw/agents/skills/pdf-zh/`）：

```
pdf-zh/
├── SKILL.md          # 入口：frontmatter + Markdown 指南
├── LICENSE.txt
├── reference.md      # 高级功能参考（被 SKILL.md 引用）
├── forms.md          # 表单填写专题
└── scripts/          # 8 个可执行 Python 脚本
    ├── check_bounding_boxes.py
    ├── check_fillable_fields.py
    ├── convert_pdf_to_images.py
    ├── create_validation_image.py
    ├── extract_form_field_info.py
    ├── extract_form_structure.py
    ├── fill_fillable_fields.py
    └── fill_pdf_form_with_annotations.py
```

`SKILL.md` frontmatter（`pdf-zh/SKILL.md:1-7`）：

```yaml
name: pdf
description: 当用户需要对PDF文件进行任何操作时...
license: Proprietary. LICENSE.txt has complete terms
metadata:
  builtin_skill_version: "1.1"
```

正文显式约定脚本调用方式：`cd {this_skill_dir} && python scripts/...`（`pdf-zh/SKILL.md:9-11`），列出 `pypdf` / `pdfplumber` / `reportlab` / `pdftotext` / `pdftoppm` / `qpdf` 等前置要求（对应 `require_bins` / `require_envs` 机制）。

对比 `make_plan-zh`（`src/qwenpaw/agents/skills/make_plan-zh/`）：**只有 `SKILL.md` 一个文件**，无脚本——纯 prompt 型技能，frontmatter 用 `metadata.qwenpaw.emoji` 表达 emoji，`builtin_skill_version: "1.3"`。

> 技能可以是"纯文本指南"，也可以是"指南 + 脚本资产"。

### 11.1 插件清单文件

清单文件名固定 `plugin.json`（loader 强制，`loader.py:122`）。无 `plugin.yaml` / `pyproject.toml` 替代。Schema 由 `architecture.py:95` 的 `PluginManifest`（pydantic，`extra="ignore"`）定义。

关键字段：

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | str | 必填，min_length 1 |
| `version` | str | 必填 |
| `name` / `description` / `author` | str 或 i18n dict | `_coerce_manifest_str` 选 en 优先（`architecture.py:47`） |
| `entry` | `{frontend?, backend?}` | `PluginEntryPoints`（`architecture.py:38`），legacy `entry_point` 自动并入 `entry.backend` |
| `dependencies` | `List[str]` | **仅展示用，不参与解析**；真正装依赖的是 `requirements.txt` |
| `min_version` | str | 宿主最低版本，默认 `0.1.0` |
| `meta` | `Dict` | 自由结构；`tools[].name / config_fields` / `tool_name` / `provider_id` / `chat_model` / `hook_type` / `command_name` 等被用于类型推断与工具注册 |
| `type` | str | 显式 PluginType；缺失时由 `_infer_type_from_meta` 推断 |

示例（`plugins/tool/qwen-image/plugin.json` 摘要）：

```
id: "qwen-image-tool", version: "1.0.0", min_version: "1.1.6"
entry.backend: "qwen_image.py"
dependencies: ["dashscope>=1.25.16", "httpx>=0.24.0"]   # 仅说明
meta.tools: [
  { name: "generate_image_qwen", icon: "🖼️", requires_config: true,
    config_fields: [api_key(password,required), model(select), endpoint(text), timeout(number)] },
  { name: "edit_image_qwen", icon: "✏️", ... }
]
meta.api_key_url / api_key_hint / model_url   # UI 引导
```

### 11.2 bundle 与 tool

项目根 `plugins/` 是**官方随仓发布的示例/内置插件源**（非构建产物、非模板）。

- `plugins/bundle/`：大型综合插件
  - `qwenpaw-pet/`：桌面宠物集成（`plugin.py` 注册 startup/shutdown hook + HTTP router `/api/qwenpaw-pet`，`plugin.json` 同时声明 `backend: plugin.py` 与 `frontend: dist/index.js`，是双端插件）
  - `cloudpaw/`：阿里云部署编排，`plugin.py:_install_plugin_skills` 把 `skills/alicloud_cli` 等复制到 skill pool 并写 `skill.json` manifest（`source: "plugin:cloudpaw"`）；同时注册 tools、agents、routers、`/a2a` 命令。是"一个 plugin 同时提供 skill+tool+agent+router"的样板
- `plugins/tool/`：单功能 tool 插件（`qwen-image` / `gpt-image2` / `wan27`），每个 `plugin.json` 的 `meta.tools[]` 列出工具与 `config_fields`，`<name>.py` 是 backend entry，`<name>_tool.py` 是真实工具实现（用 `importlib.util.spec_from_file_location` 二次加载，避免被当成包成员）

---

## 十二、对 LiteClaw 的启发

### 12.1 可以借鉴的点

| QwenPaw 设计 | 对 LiteClaw 的启发 |
|---|---|
| **技能本体 = `SKILL.md` + 可选脚本** | LiteClaw 技能也可考虑用 Markdown 描述 + 可选脚本资产，而不是把技能做成纯函数。让 LLM 读说明书自己调工具，比硬编码工具调用更灵活 |
| **磁盘是真相，manifest 是描述** | 03 方案里 `mcp_skill_binding` 是 DB 驱动；可考虑双轨——DB 做用户绑定关系（用于权限/路由），文件系统做技能本体（用于版本/脚本分发） |
| **pool vs workspace 两层** | 类比 LiteClaw 的"企业 pool"（所有用户共享）+ "用户 workspace"（个人快照 + 启用状态）。和 03 方案的 enterprise/personal 不完全等价但思路相通 |
| **`require_bins` / `require_envs` 声明式依赖** | LiteClaw 装技能前可做同样的前置检查，避免装了不能用 |
| **多 provider 市场上游** | LiteClaw 技能市场也可对接多个上游（GitHub / 官方 / ModelScope / 私有源），`available()` 灰掉不可用源 |
| **`channels` 路由可见性** | LiteClaw 可借鉴"按 channel 控制技能可见性"，比如某些技能只在 IM 渠道可见、某些只在 web 可见 |
| **`installed_from` 字面量** | LiteClaw 安装记录里也可加来源字段，方便追溯 |
| **install 时安全扫描** | LiteClaw 装 zip/脚本技能前必须做路径穿越 / symlink / 大小限制检查 |

### 12.2 需要规避的点

| QwenPaw 设计 | 规避原因 |
|---|---|
| **插件无沙箱、共享主进程** | LiteClaw 是企业级多租户，插件/技能脚本必须沙箱隔离（容器/进程/语言运行时沙箱），否则一个恶意技能可拖垮整个平台 |
| **无密码学签名校验** | LiteClaw 企业场景必须做签名校验，至少 admin 装的 enterprise 技能要验签 |
| **纯关键词搜索、无 embedding** | LiteClaw 可考虑加 embedding 检索（项目里已有 `intent/embedding` 模块），匹配更准 |
| **`dependencies` 字段仅展示不解析** | LiteClaw 装技能时应真正解析依赖并装齐，否则用户装完不能用 |
| **无 lock 文件、版本靠 SHA-256 比对** | LiteClaw 企业级需要可重现部署，建议引入 lock 文件 |
| **manifest 与磁盘"以磁盘为准"** | 多租户环境下磁盘不可信（用户可能误删），建议 DB 才是真相、文件可重建 |

### 12.3 与 03 方案的对照

| 维度 | QwenPaw | LiteClaw 03 方案 |
|---|---|---|
| 绑定表 | 文件系统 manifest | DB 表 `mcp_skill_binding` |
| 用户/专家分离 | 无（agent 直接读 skill） | 有（用户 binding + 专家能力 `mcp_agent_skill` 分离） |
| 企业/个人 | `source: builtin/customized` + `installed_from` | `provenance: enterprise/personal` |
| 路由可见性 | `channels` | 暂无 |
| 配置覆盖 | `config` dict + env 注入 | `config_json` + JSON Merge Patch |
| 搜索 | 关键词，4 个 provider | 待定（建议加 embedding） |
| 沙箱 | 无 | 待定（建议有） |
| 签名 | 无 | 待定（建议有） |

### 12.4 关键启示

QwenPaw 的"技能 = 给 LLM 读的说明书 + 脚本资产"模型，比"技能 = 工具函数"更接近 Claude Skills 的设计哲学。如果 LiteClaw 走这条路，可以让技能更轻量、更易分发：

- 技能市场分两类：
  - **prompt 型技能**：纯 `SKILL.md`，装了之后给 agent 注入 prompt
  - **资产型技能**：`SKILL.md` + `scripts/`，agent 按说明书调脚本
- 而当前 03 方案的"技能 = MCP tool 集合"模型偏重，适合企业级基础设施，但不适合轻量个人工具

可以考虑在 03 方案里把 `mcp_skill` 表加一个 `kind` 字段（`prompt` / `asset` / `mcp_tools`），按类型走不同的加载链路。

---

## 附录：关键文件速查

| 主题 | 文件路径 |
|---|---|
| 技能系统入口 | `src/qwenpaw/agents/skill_system/__init__.py` |
| 数据模型 | `src/qwenpaw/agents/skill_system/models.py` |
| 存储原语 | `src/qwenpaw/agents/skill_system/store.py` |
| 注册/发现 | `src/qwenpaw/agents/skill_system/registry.py` |
| 池服务 | `src/qwenpaw/agents/skill_system/pool_service.py` |
| 工作区服务 | `src/qwenpaw/agents/skill_system/workspace_service.py` |
| 远程市场客户端 | `src/qwenpaw/agents/skill_system/hub.py` |
| 插件加载器 | `src/qwenpaw/plugins/loader.py` |
| 插件注册表 | `src/qwenpaw/plugins/registry.py` |
| 插件运行时 | `src/qwenpaw/plugins/runtime.py` |
| 插件校验 | `src/qwenpaw/plugins/validation.py` |
| 插件 API | `src/qwenpaw/plugins/api.py` |
| 插件架构 | `src/qwenpaw/plugins/architecture.py` |
| 市场服务 | `src/qwenpaw/market/service.py` |
| 市场分类 | `src/qwenpaw/market/categories.py` |
| 市场上游 | `src/qwenpaw/market/providers/{qwenpaw,clawhub,modelscope,aliyun}.py` |
| 内置技能 | `src/qwenpaw/agents/skills/<name>-<lang>/SKILL.md` |
| 官方插件 | `plugins/{bundle,tool}/<name>/plugin.json` |
