# LiteKnow Skill 包结构与生命周期定义

> 基于：`01-LiteKnow_Tool_Skill完整设计方案（参照Hermes）.md`  
> 范围：Skill 包结构定义（分发格式）、生命周期状态机、脚本引擎集成、导入/导出机制  
> 依赖：Phase 0 Skill 基础数据层（`mcp_skill` + `mcp_skill_tool` + `mcp_agent_skill` + `mcp_skill_version`）

---

## 目录

1. [Skill 包结构](#一skill-包结构)
2. [SKILL.md 格式规范](#二skillmd-格式规范)
3. [生命周期状态机](#三生命周期状态机)
4. [脚本引擎集成](#四脚本引擎集成)
5. [导入/导出机制](#五导入导出机制)
6. [组件架构](#六组件架构)
7. [附录：完整示例](#七附录完整示例)

---

## 一、Skill 包结构

### 1.1 包定义

一个 Skill 是一个**可分发、可版本化的单元**。在 LiteKnow 中，Skill 以目录或 `.skill` 归档形式存在：

```
my-skill.skill/                    # Skill 包根目录（.skill 为后缀）
│
├── SKILL.md                       # Skill 定义文件（必选，YAML frontmatter + Markdown body）
│
├── scripts/                       # 可执行脚本目录（可选，Skill 自带的执行逻辑）
│   ├── pre_check.py               # 执行前校验脚本
│   ├── post_process.py            # 执行后处理脚本
│   └── requirements.txt           # Python 依赖（可选）
│
├── tools/                         # 内置工具定义（可选，Skill 自带的工具）
│   ├── calculate_score.yaml       # 工具定义（参数 Schema）
│   └── generate_report.yaml
│
├── assets/                        # 静态资源（可选）
│   ├── icon.svg                   # Skill 图标
│   └── examples/                  # 使用示例
│       ├── example_1.json
│       └── example_2.json
│
├── tests/                         # 测试用例（可选，质检用）
│   ├── test_case_1.json           # 输入 → 期望输出
│   └── test_case_2.json
│
└── .skillignore                   # 排除规则（类似 .gitignore）
```

### 1.2 物理存储

Skill 包在系统中以两种形态存在：

| 形态 | 位置 | 说明 |
|------|------|------|
| **DB 记录** | `mcp_skill` 表 | 元数据、运行时使用 |
| **文件系统** | `data/skills/{skill_id}/` | 脚本、工具定义、资源文件 |

```
data/skills/
└── {skill_id}/                    # 以 ID 为目录名
    ├── SKILL.md
    ├── scripts/
    │   ├── pre_check.py
    │   └── post_process.py
    ├── tools/
    │   └── calculate_score.yaml
    ├── assets/
    │   └── icon.svg
    └── version.lock               # 当前版本的锁定快照
```

### 1.3 .skill 归档

用于分发和导入的压缩格式：

```bash
# 导出（从 DB + 文件系统打包）
skill pack {skill_id} → my-skill.skill.tar.gz

# 导入
skill unpack my-skill.skill.tar.gz → 写入 DB + 文件系统
```

内部结构是 tar.gz 压缩的目录树（与目录结构一致）。

---

## 二、SKILL.md 格式规范

### 2.1 完整格式

```markdown
---
# ===== 基础信息 =====
name: bid_evaluator               # Skill 标识名（全局唯一）
display_name: 标书评审助手         # 展示名
version: 1.2.0                    # 语义化版本（SemVer）
category: document                # 分类
icon: file-text                   # 图标
provenance: manual                # 来源：manual / agent / import / system
state: published                  # 状态：draft / published / stale / archived
runtime: python                   # 脚本运行时：python / nodejs / native（MCP工具）

# ===== 标签 =====
tags:
  - 标书
  - 评审
  - 导出

# ===== 依赖 =====
dependencies:                     # Skill 依赖的工具
  tools:
    - mcp__pdf_parser             # 引用 mcp_my_tool.name
    - mcp__docx_generator
  skills:                         # 依赖的其他 Skill（组合场景）
    - knowledge_retriever
  scripts:                        # 脚本运行时依赖
    - requests>=2.28.0
    - openpyxl

# ===== 执行规则 =====
execution_rules:
  requires_approval: true
  approval_reason: 导出标书将生成正式交付件
  max_calls_per_session: 5
  timeout_ms: 120000
  allowed_agents:                 # 允许使用此 Skill 的 Agent
    - bid_agent
    - pre_sales_agent

# ===== 权限 =====
permissions:
  network: false                  # 是否允许网络访问
  filesystem: true                # 是否允许文件读写
  env_vars:                       # 注入的环境变量
    - TEMPLATE_DIR
    - OUTPUT_DIR

# ===== 覆盖配置 =====
overrides:                        # 按 Agent 覆盖配置
  agent_bid_agent:
    max_calls_per_session: 10
---

## Description

标书评审助手用于**自动评估标书的完整性和合规性**。

主要功能：
1. 解析标书文件（PDF/Word）
2. 检查章节完整性（是否有缺失的必需章节）
3. 评估格式合规性
4. 生成评审报告

## Prompt Hint

当用户上传标书文件，要求评估标书质量、检查缺失章节或生成评审报告时，
使用此 Skill。此 Skill 会自动完成解析→检查→评分→报告的全流程。

## Execution Rules 详细说明

### 审批规则
- 导出的评审报告如果包含"不通过"结论，需要第二人确认
- 标书模板更新操作需要管理员审批

### 调用限制
- 单次会话最多 5 次
- 单次调用超时 120 秒
- 大文件（>50页）走异步队列

## Tools

| Tool | Required | Sort Order | Usage Hint |
|------|----------|------------|------------|
| pdf_parser | true | 1 | 解析标书 PDF，提取章节结构和文本内容 |
| docx_generator | true | 2 | 根据分析结果生成 Word 格式的评审报告 |
| knowledge_search | false | 0 | 检索相关标准和规范，辅助合规性判断 |

## Scripts

| Script | Type | Trigger | Description |
|--------|------|---------|-------------|
| pre_check.py | pre_execution | 工具调用前 | 校验输入参数完整性，准备临时工作目录 |
| post_process.py | post_execution | 工具调用后 | 清理临时文件，生成摘要日志 |

## Dependencies

- **Required Tools**: pdf_parser, docx_generator
- **Optional Tools**: knowledge_search
- **Script Runtimes**: python 3.10+
- **External Packages**: requests, openpyxl

## Changelog

### 1.2.0 (2026-06-12)
- 新增 post_process.py 脚本，执行后自动清理临时文件
- 优化 pdf_parser 对大文件的处理逻辑

### 1.1.0 (2026-06-01)
- 新增 knowledge_search 可选工具，辅助合规性判断
- 更新审批规则

### 1.0.0 (2026-05-15)
- 初始版本
```

### 2.2 Frontmatter 字段定义

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `name` | string | ✅ | Skill 标识名，全局唯一，小写+下划线 |
| `display_name` | string | ❌ | 中文展示名 |
| `version` | string | ✅ | 语义化版本 SemVer（`主.次.补丁`） |
| `category` | string | ✅ | 分类：document/knowledge/communication/export/approval/... |
| `icon` | string | ❌ | 图标标识 |
| `provenance` | string | ❌ | 来源：manual/agent/import/system |
| `state` | string | ❌ | 默认 draft |
| `runtime` | string | ❌ | 脚本运行时，默认 python |
| `tags` | array | ❌ | 标签列表 |
| `dependencies.tools` | array | ❌ | 依赖的 MCP 工具名列表 |
| `dependencies.skills` | array | ❌ | 依赖的 Skill 名列表 |
| `dependencies.scripts` | array | ❌ | pip 依赖字符串列表 |
| `execution_rules` | object | ❌ | 执行规则配置 |
| `permissions` | object | ❌ | 权限声明 |
| `overrides` | object | ❌ | 按 Agent 的覆盖配置 |

---

## 三、生命周期状态机

### 3.1 状态定义

```
                 审批通过
  ┌───────┐ ───────────▶ ┌─────────┐
  │ draft │              │published│──┐
  └───────┘              └─────────┘  │
       │                      │       │ 闲置 > 30d
       │ 编辑                 │       │
       │                      ▼       │
       │                  ┌───────┐   │
       └─────────────────▶│ stale │◀──┘
                          └───────┘
                              │
                              │ stale > 90d
                              ▼
                          ┌──────────┐
                          │ archived │
                          └──────────┘
                               │
                               │ 管理员恢复
                               ▼
                          ┌───────┐
                          │ draft │
                          └───────┘
```

### 3.2 状态表

| 状态 | 含义 | Agent 可见 | 可编辑 | 可执行 | 触发动作 |
|------|------|-----------|--------|--------|---------|
| `draft` | 草稿 | ❌ | ✅ | ❌ | 审批通过 → published |
| `published` | 已发布 | ✅ | ✅（创建新版本） | ✅ | 闲置 > 30 天 → stale |
| `stale` | 过时 | ⚠️ 告警提示 | ✅ | ⚠️ 确认后可用 | stale > 90 天 → archived |
| `archived` | 归档 | ❌ | ❌ | ❌ | 管理员手动恢复 → draft |

### 3.3 版本规则

```
版本号：SemVer（主版本.次版本.补丁）
  ├── 主版本：不兼容的变更（工具列表变更、脚本重写）
  ├── 次版本：向后兼容的新增（新增可选工具、新增脚本）
  └── 补丁 ：内部修复（脚本 bug 修复、描述优化、规则调整）
```

版本存储：
- `mcp_skill_version` 表保存每次发布的完整快照
- 快照内容 = `SKILL.md` + `scripts/` 的文件列表 + 文件内容 hash
- 回滚操作：从快照恢复 `mcp_skill` 表 + 文件系统

### 3.4 变更审批流

```
编辑 Skill（draft/published）
    │
    ├─ 变更类型判断
    │   ├─ 仅描述/标签/图标 → 不需要审批（直接更新）
    │   ├─ 工具/规则/权限变更 → 需审批（创建新版本）
    │   └─ 脚本变更 → 需审批 + 沙箱测试
    │
    ├─ 需要审批？
    │   ├─ 否 → 直接保存，版本号 +1
    │   └─ 是 → state → draft，推送到审批面板
    │
    └─ 审批通过
        ├─ 创建 mcp_skill_version 快照
        ├─ state → published
        └─ 通知已绑定的 Agent
```

---

## 四、脚本引擎集成

### 4.1 脚本类型

| 类型 | 触发时机 | 典型用途 | 返回值 |
|------|---------|---------|--------|
| `pre_execution` | Skill 中任一工具调用前 | 参数校验、环境准备、权限检查 | `{pass: bool, message: string}` |
| `post_execution` | Skill 中工具调用完成后 | 清理、日志聚合、后续触发 | `{cleanup: bool}` |
| `tool_transform` | 工具调用输入/输出转换 | 数据格式转换、参数映射 | 转换后的 payload |
| `scheduled` | 按定时规则触发 | 数据同步、状态检查 | 任意 |
| `custom` | 由 Agent 通过 `run_script` 调用 | 自定义处理逻辑 | 任意 |

### 4.2 脚本存储与执行

```
┌──────────────────────────────────────────────────┐
│                  McpToolEngine                     │
│                                                    │
│  callTool(request)                                 │
│      │                                              │
│      ├─ ① 检查 Skill 上下文                        │
│      │     ├─ 当前工具属于哪个 Skill？              │
│      │     └─ 该 Skill 有 pre_execution 脚本？      │
│      │                                              │
│      ├─ ② 执行 pre_execution 脚本（可选）          │
│      │     └─ ScriptRunner.run(skill, "pre_check")  │
│      │         ├─ 判断运行时：python / nodejs        │
│      │         ├─ 注入环境变量                       │
│      │         ├─ 执行脚本                           │
│      │         └─ 检查返回值                         │
│      │                                              │
│      ├─ ③ 执行实际工具                              │
│      │     └─ 已有的 MCP 工具调用逻辑               │
│      │                                              │
│      ├─ ④ 执行 post_execution 脚本（可选）          │
│      │     └─ ScriptRunner.run(skill, "post_process")│
│      │                                              │
│      └─ ⑤ 返回结果                                  │
│                                                    │
└──────────────────────────────────────────────────┘
```

### 4.3 ScriptRunner

```java
package com.ailite.skill.script;

/**
 * Skill 脚本执行器
 * <p>
 * 支持 Python / Node.js 脚本执行，运行在沙箱环境中。
 * 脚本存放在 data/skills/{skillId}/scripts/ 目录下。
 */
@Component
@RequiredArgsConstructor
public class SkillScriptRunner {

    private final ScriptSandbox sandbox;

    /**
     * 执行指定类型的脚本
     */
    public ScriptResult execute(SkillExecutionRequest req) {
        // 1. 查找脚本文件
        Path scriptPath = resolveScript(req.getSkillId(), req.getScriptName());
        if (!Files.exists(scriptPath)) {
            return ScriptResult.pass(); // 脚本不存在不是错误
        }

        // 2. 判断运行时
        ScriptRuntime runtime = detectRuntime(scriptPath);

        // 3. 准备沙箱环境
        SandboxContext ctx = SandboxContext.builder()
            .timeoutMs(req.getTimeoutMs())
            .envVars(buildEnvVars(req))
            .allowedPaths(req.getAllowedPaths())
            .networkAllowed(req.isNetworkAllowed())
            .build();

        // 4. 执行
        return sandbox.execute(scriptPath, runtime, ctx);
    }

    private ScriptRuntime detectRuntime(Path scriptPath) {
        String name = scriptPath.getFileName().toString();
        if (name.endsWith(".py")) return ScriptRuntime.PYTHON;
        if (name.endsWith(".js") || name.endsWith(".mjs")) return ScriptRuntime.NODEJS;
        throw new UnsupportedRuntimeException("不支持的脚本类型: " + name);
    }

    private Map<String, String> buildEnvVars(SkillExecutionRequest req) {
        return Map.of(
            "SKILL_ID", req.getSkillId().toString(),
            "TOOL_NAME", req.getToolName(),
            "TEMP_DIR", req.getTempDir().toString(),
            "LOG_LEVEL", "INFO"
        );
    }
}
```

### 4.4 安全性

企业环境安全红线：

| 限制 | 策略 |
|------|------|
| **网络隔离** | 默认禁止网络访问，由 SKILL.md 的 `permissions.network` 显式开启 |
| **文件系统隔离** | 只允许读写 `data/skills/{skillId}/` 和临时目录 |
| **执行超时** | 默认 30s，超过自动 kill |
| **资源限制** | 内存上限 256MB，CPU 单核 |
| **依赖安装** | 导入时安装 `requirements.txt`，沙箱内预装 |
| **日志审计** | 所有脚本执行记录 `mcp_call_log`，保留 stdout/stderr |

---

## 五、导入/导出机制

### 5.1 导出的数据流

```
导出请求（Export Skill）
    │
    ├─ ① 读取 mcp_skill 表 → 生成 SKILL.md frontmatter
    ├─ ② 读取 mcp_skill_tool + mcp_my_tool → 生成 Tools 表格
    ├─ ③ 读取文件系统 data/skills/{id}/ → 收集 scripts/ tools/ assets/
    ├─ ④ 组装 Skill 包目录
    │     ├─ SKILL.md（渲染生成）
    │     ├─ scripts/（从文件系统复制）
    │     ├─ tools/（从文件系统复制）
    │     └─ assets/（从文件系统复制）
    ├─ ⑤ （可选）打包为 .skill.tar.gz
    └─ ⑥ 返回下载或文件路径
```

### 5.2 导入的数据流

```
导入请求（Import Skill）
    │
    ├─ ① 接收上传 → 解包 .skill.tar.gz 或解压目录
    ├─ ② 校验
    │     ├─ SKILL.md 格式校验（frontmatter 必填字段）
    │     ├─ 依赖检查（引用的工具是否存在于目标系统）
    │     ├─ 脚本安全检查（静态扫描危险调用）
    │     └─ 命名冲突检查（name 是否已存在）
    │
    ├─ ③ 有冲突？
    │     ├─ 否 → 直接导入
    │     └─ 是 → 可选：覆盖 / 重命名 / 跳过
    │
    ├─ ④ 写入系统
    │     ├─ mcp_skill 表（version = 1, state = draft）
    │     ├─ mcp_skill_tool 表（映射到目标系统的 tool_id）
    │     ├─ data/skills/{newId}/ 文件系统
    │     └─ 安装脚本依赖（pip install / npm install）
    │
    ├─ ⑤ 推送通知
    │     └─ "新 Skill 已导入，待审批后可用"
    │
    └─ ⑥ 返回导入结果（含冲突详情）
```

### 5.3 导入冲突处理

```json
{
  "conflicts": [
    {
      "type": "name_exists",
      "message": "Skill 'bid_evaluator' 已存在（版本 1.3.0）",
      "options": ["skip", "override", "rename"]
    },
    {
      "type": "tool_missing",
      "message": "依赖工具 'pdf_parser' 在目标系统中不存在",
      "severity": "warning",
      "options": ["skip_tool", "abort"]
    },
    {
      "type": "version_downgrade",
      "message": "导入版本 1.0.0 低于当前版本 1.2.0",
      "severity": "warning",
      "options": ["skip", "force"]
    }
  ]
}
```

### 5.4 API

```java
@RestController
@RequestMapping("/v1/skill")
@RequiredArgsConstructor
public class SkillPackageController {

    private final SkillPackageService skillPackageService;

    /**
     * 导出 Skill 为 .skill.tar.gz
     */
    @GetMapping("/{id}/export")
    public ResponseEntity<Resource> exportSkill(@PathVariable Long id) {
        SkillPackage pkg = skillPackageService.exportSkill(id);
        return ResponseEntity.ok()
            .contentType(MediaType.APPLICATION_OCTET_STREAM)
            .header("Content-Disposition",
                "attachment; filename=\"" + pkg.getName() + ".skill.tar.gz\"")
            .body(pkg.toResource());
    }

    /**
     * 导入 .skill.tar.gz
     */
    @PostMapping("/import")
    public Result<SkillImportResult> importSkill(
            @RequestParam("file") MultipartFile file,
            @RequestParam(defaultValue = "skip") String conflictStrategy) {
        SkillImportResult result = skillPackageService.importSkill(file, conflictStrategy);
        return Result.success(result);
    }

    /**
     * 预检导入（不实际写入，只检测冲突）
     */
    @PostMapping("/import/preview")
    public Result<SkillImportPreview> previewImport(@RequestParam("file") MultipartFile file) {
        SkillImportPreview preview = skillPackageService.previewImport(file);
        return Result.success(preview);
    }
}
```

### 5.5 前端导入流程

```
┌──────────────────────────────────────────────┐
│  导入 Skill                                    │
│                                                │
│  ┌──────────────────────────────────────┐     │
│  │  拖拽 .skill 文件到此处              │     │
│  │  或点击上传                          │     │
│  └──────────────────────────────────────┘     │
│                                                │
│  ┌─ 预检结果 ──────────────────────────┐     │
│  │  ✅ SKILL.md 格式正确                │     │
│  │  ⚠️ pdf_parser 工具在系统中不存在     │     │
│  │  ❌ bid_evaluator 命名冲突            │     │
│  │                                       │     │
│  │  冲突处理策略：[跳过 ▼]              │     │
│  └──────────────────────────────────────┘     │
│                                                │
│  [取消]                    [确认导入]          │
└──────────────────────────────────────────────┘
```

---

## 六、组件架构

### 6.1 新增/修改的 Java 类

```
com.ailite.skill/
├── SkillManager.java                # (已有) 运行时注入
├── SkillMarkdownRenderer.java       # (已有) SKILL.md 渲染
│
├── package/                         # ★ 新增：Skill 包管理
│   ├── SkillPackageService.java     #   导入/导出编排
│   ├── SkillPackagePacker.java      #   DB + 文件 → .skill 打包
│   ├── SkillPackageUnpacker.java    #   .skill → DB + 文件系统 解包
│   └── SkillPackageValidator.java   #   格式校验 + 安全检查
│
├── lifecycle/                       # ★ 新增：生命周期管理
│   ├── SkillLifecycleService.java   #   状态流转 + 版本管理
│   ├── SkillStateMachine.java       #   状态机（draft/published/stale/archived）
│   └── SkillChangeDetector.java     #   变更类型检测（是否需要审批）
│
├── script/                          # ★ 新增：脚本引擎
│   ├── SkillScriptRunner.java       #   脚本执行器
│   ├── ScriptSandbox.java           #   沙箱（进程隔离）
│   └── ScriptRuntime.java           #   运行时枚举（python/nodejs）
│
└── controller/
    └── SkillPackageController.java  # ★ 新增：导入/导出 API
```

### 6.2 交付物清单

| 交付物 | 数量 | 说明 |
|--------|------|------|
| Java Entity | 2 个 | SkillPackage, SkillImportResult |
| Java Service | 5 个 | PackageService, Packer, Unpacker, Validator, LifecycleService |
| Java 工具类 | 4 个 | StateMachine, ChangeDetector, ScriptRunner, ScriptSandbox |
| Controller | 1 个 | SkillPackageController |
| 前端页面 | 1 个 | Skill 导入对话框 |
| API 端点 | 3 个 | GET export, POST import, POST preview |
| 文档 | 1 份 | SKILL.md 格式规范 |
| **合计** | **~17 个** | |

### 6.3 配置项

```yaml
liteknow:
  skill:
    package:
      storage-path: data/skills          # Skill 文件系统存储根目录
      max-file-size: 50MB                # 导入文件大小限制
      allowed-runtimes: python,nodejs    # 允许的脚本运行时
      script-timeout-ms: 30000           # 脚本超时
      sandbox:
        memory-limit-mb: 256
        cpu-limit: 1
        network-default-deny: true       # 默认禁止网络
    lifecycle:
      idle-threshold-days: 30
      stale-archive-days: 90
      auto-archive: true
    import:
      default-conflict-strategy: skip    # 默认冲突策略
```

---

## 七、附录：完整示例

### 7.1 一个完整的 Skill 包示例

`bid_evaluator.skill/` 的完整内容：

```
bid_evaluator.skill/
├── SKILL.md
├── scripts/
│   ├── pre_check.py
│   └── requirements.txt
├── tools/
│   └── calculate_score.yaml
├── assets/
│   ├── icon.svg
│   └── examples/
│       └── example_report.json
└── tests/
    ├── case_complete.json            # 完整标书 → 期望通过
    ├── case_missing_chapter.json     # 缺章标书 → 期望不通过
    └── case_format_error.json        # 格式错误 → 期望扣分
```

#### SKILL.md

```markdown
---
name: bid_evaluator
display_name: 标书评审助手
version: 1.0.0
category: document
runtime: python
provenance: manual
state: draft
tags:
  - 标书
  - 评审
dependencies:
  tools:
    - pdf_parser
    - docx_generator
  scripts:
    - requests>=2.28.0
execution_rules:
  requires_approval: true
  max_calls_per_session: 5
  timeout_ms: 120000
permissions:
  network: false
  filesystem: true
---

## Description

标书评审助手用于自动评估标书的完整性和合规性。

## Prompt Hint

当用户上传标书文件要求评审时使用此 Skill。

## Tools

| Tool | Required | Sort | Usage |
|------|----------|------|-------|
| pdf_parser | true | 1 | 解析标书 PDF |
| docx_generator | true | 2 | 生成评审报告 |

## Scripts

| Script | Type | Trigger | Description |
|--------|------|---------|-------------|
| pre_check.py | pre_execution | 工具调用前 | 校验输入参数 |

## Changelog

### 1.0.0 (2026-06-12)
- 初始版本
```

#### scripts/pre_check.py

```python
"""
标书评审前置校验脚本
在 pdf_parser 调用前执行，校验输入参数完整性。
"""
import os
import json
import sys

def main():
    # 从环境变量获取参数
    tool_name = os.environ.get("TOOL_NAME", "")
    params = json.loads(os.environ.get("TOOL_PARAMS", "{}"))

    if tool_name == "pdf_parser":
        # 校验文件路径
        file_path = params.get("file_path")
        if not file_path:
            print(json.dumps({"pass": False, "message": "缺少 file_path 参数"}))
            sys.exit(1)
        if not os.path.exists(file_path):
            print(json.dumps({"pass": False, "message": f"文件不存在: {file_path}"}))
            sys.exit(1)

    print(json.dumps({"pass": True, "message": "校验通过"}))

if __name__ == "__main__":
    main()
```

#### tools/calculate_score.yaml

```yaml
name: calculate_score
description: 根据评审结果计算标书综合得分
input_schema:
  type: object
  required:
    - items
  properties:
    items:
      type: array
      description: 评审项列表
      items:
        type: object
        properties:
          name:
            type: string
          score:
            type: number
          weight:
            type: number
    format:
      type: string
      enum: [百分制, 等级制]
      default: 百分制
output_schema:
  type: object
  properties:
    total_score:
      type: number
    grade:
      type: string
      enum: [优秀, 良好, 合格, 不合格]
```

---

> 本文档定义的 Skill 包格式与 `02` 的 `SKILL.md` 机制兼容并扩展。  
> `SkillMarkdownRenderer` 已有 export（DB→Markdown）能力，需补充 import（Markdown→DB）逻辑。  
> 脚本执行依赖 MCP 主机（`mcp-pyhost` 执行 Python 脚本，`mcp-jhost` 执行 Java/JAR）。
