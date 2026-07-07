# Claw 技能管理与技能接口实现方案

## 背景

Claw 前端调用的 `/skills/*`（复数）后端端点从未实现，导致上传 zip、删除、批量操作等功能全部 404。
本方案以**上传技能**（`POST /skills/upload`）为切入点，补齐后端接口，同时与上游 AgentScope Java Skill 系统对齐。

## AgentScope Skill 标准参考

AgentScope Java（`io.agentscope.core.skill`）是 LiteKnow 的上游框架，Claw 的技能系统应与之对齐。

### 核心模型 `AgentSkill`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `name` | String | 是 | 技能标识（小写字母、数字、下划线） |
| `description` | String | 是 | 供 LLM 判断是否触发该技能的描述 |
| `skillContent` | String | 是 | SKILL.md 正文（不含 YAML frontmatter） |
| `resources` | Map<String, String> | 否 | 引用文件（references/scripts/assets） |
| `source` | String | 否 | 来源标识，默认 "custom" |

### 包结构

```
skill-name/
├── SKILL.md              # 必须：YAML frontmatter + 正文
├── references/           # 可选：长文档，按需加载
├── scripts/              # 可选：可执行脚本（shell/python）
└── assets/               # 可选：输出模版/图标
```

### SKILL.md 格式

```yaml
---
name: code-reviewer
description: Use when user asks for code review
license: Apache-2.0
metadata:
  key: value
---
## Full instructions here...
```

- `name` + `description` 注入 LLM system prompt（~100 tokens）
- 完整正文只在 LLM 激活 skill 时通过 `load_skill_through_path` 按需加载
- `SkillUtil.createFromZip()` 从 zip 创建 AgentSkill，zip 必须包含 SKILL.md

### 存储模型 `agentscope_skills`

| 列 | 类型 | 对应我们的 |
|---|---|---|
| `name` | VARCHAR(255) UNIQUE | `mcp_skill.name` ✅ |
| `description` | TEXT | `mcp_skill.description` ✅ |
| `skill_content` | LONGTEXT | **我们新增的 `content` → 对齐** |
| `source` | VARCHAR(255) | `mcp_skill.provenance` ✅ |
| `metadata_json` | LONGTEXT NULL | **我们未存 metadata.json 原文** |
| `created_at` / `updated_at` | TIMESTAMP | ✅ |

### 技能来源（Repository）

- `WorkspaceSkillRepository` — 文件系统 `workspace/skills/`
- `MysqlSkillRepository` — MySQL 表
- `GitSkillRepository` — Git 仓库
- `NacosSkillRepository` — Nacos 配置中心
- `ClasspathSkillRepository` — JAR 内资源

Claw 上传技能对应于将技能写入 `MysqlSkillRepository` 的等价存储。

## 现状分析

### 后端已有能力

| 组件 | 路径 | 状态 |
|---|---|---|
| `SkillPackageController` | `/v1/skill/{id}/export` `POST /v1/skill/import` `POST /v1/skill/import/preview` | ✅ 已实现 |
| `SkillPackageUnpacker` | `.../skill/pkg/SkillPackageUnpacker.java` | ✅ 解析 `.skill.zip`，校验、冲突处理、DB 写入 |
| `SkillPackagePacker` | `.../skill/pkg/SkillPackagePacker.java` | ✅ 从 DB 动态生成 zip |
| `SkillPackageValidator` | `.../skill/pkg/SkillPackageValidator.java` | ✅ 字段校验 |
| `McpSkill` entity | `.../model/entity/McpSkill.java` | ✅ 技能表 |
| `McpSkillService` | `.../service/McpSkillService.java` | ✅ CRUD |
| `SkillBindingService` | `.../service/SkillBindingService.java` | ✅ 安装/卸载/审批 |

### 当前问题

`.skill.zip` 包结构：
```
my-skill.skill.zip
├── metadata.json    — name, displayName, description, category, promptHint, tools
└── SKILL.md         — 完整 markdown 指令内容
```

`SkillPackageUnpacker` 当前处理流程：
```
ZIP → 读取 metadata.json → 提取结构化字段 → 写入 mcp_skill 表
  ↳ SKILL.md ❌ 未提取
  ↳ metadata.json ❌ 未保留原文
```

即 `SKILL.md` 被丢弃，`metadata.json` 原文未保留。claw 前端 `mapSkill()` 将 `promptHint` 映射为 `content`，但 promptHint 只是简短提示，不是完整指令。

### 与 AgentScope 标准差异分析

| 维度 | AgentScope 标准 | 我们当前 | 影响 |
|---|---|---|---|
| 元数据位置 | SKILL.md YAML frontmatter | 独立 metadata.json | 格式不同，但功能等价 |
| SKILL.md 存储 | `skill_content` LONGTEXT | 丢弃 ❌ | 需新增 `content` 列 |
| metadata 原文 | `metadata_json` LONGTEXT | 丢弃 ❌ | 需新增 `metadata_json` 列 |
| 资源文件 | `resources` Map | 不支持 | 需新增 `resources_json` 列 |
| skill 来源 | `source` VARCHAR | `provenance` VARCHAR ✅ | 一致 |
| LLM 触发描述 | `description` 注入 prompt | `promptHint` 做展示 | 不同用途，可共存 |

### 遗留端点概览

| 前端路径 | Claw 方法 | 说明 |
|---|---|---|
| `POST /skills/upload` | `skillApi.uploadSkill()` | **本方案实现** — 上传 `.skill.zip` |
| `POST /skills` | `skillApi.createSkill()` | 创建纯文本技能（后续补齐） |
| `PUT /skills/save` | `skillApi.saveSkill()` | 保存编辑（后续补齐） |
| `POST /skills/batch-enable` | `skillApi.batchEnableSkills()` | 批量启用（后续补齐） |
| `POST /skills/batch-disable` | `skillApi.batchDisableSkills()` | 批量禁用（后续补齐） |
| `POST /skills/batch-delete` | `skillApi.batchDeleteSkills()` | 批量删除（后续补齐） |
| `DELETE /skills/{name}` | `skillApi.deleteSkill()` | 按 name 删除（后续补齐） |
| `POST /skills/pool/create` | `skillApi.createSkillPoolSkill()` | 池创建（后续补齐） |

**说明**：`skillApi.listSkills()` 已通过 `skill.ts` fallback 逻辑调用 `/skill/list?page=1&size=100`（单数），列表功能正常。仅变更操作为 404。

## 方案

### 存储模型设计

#### 核心设计原则

1. **与 AgentScope AgentSkill 模型对齐**：`mcp_skill` 表应能无损映射到 `AgentSkill`
2. **保留原始数据**：`metadata.json` 原文和 `SKILL.md` 都需持久化，支持未来 schema 演进
3. **不存 zip 文件**：可通过 `SkillPackagePacker` 从 DB 动态重建

#### 新增列

| 新增列 | 类型 | 对应 AgentScope | 说明 |
|---|---|---|---|
| `content` | TEXT | `skill_content` | SKILL.md 全文（不含 YAML frontmatter 的 markdown 正文） |
| `metadata_json` | LONGTEXT | `metadata_json` | metadata.json 原文 JSON，支持未来字段扩展 |
| `resources_json` | TEXT | `resources` | zip 中非 SKILL.md/metadata.json 的文件映射 `{"path": "content", ...}` |

#### 最终 `mcp_skill` 表结构

| 列 | 类型 | 说明 |
|---|---|---|
| `id` | BIGINT PK | 自增 ID |
| `name` | VARCHAR(255) UNIQUE | 技能名（对应 AgentSkill.name） |
| `display_name` | VARCHAR(255) | 展示名 |
| `description` | TEXT | 供 LLM 触发的描述（对应 AgentSkill.description） |
| `category` | VARCHAR(100) | 分类 |
| `prompt_hint` | TEXT | 简短提示（claw 前端展示用，非 LLM 触发） |
| **`content`** | **TEXT** | **SKILL.md markdown 正文（对应 AgentSkill.skillContent）** |
| **`metadata_json`** | **LONGTEXT** | **metadata.json 原文 JSON** |
| **`resources_json`** | **TEXT** | **zip 中其他文件的映射 JSON** |
| `provenance` | VARCHAR(50) | 来源（对应 AgentSkill.source） |
| `state` | VARCHAR(20) | 状态 |
| `version` | INT | 版本号 |
| `global_default` | INT | 是否全局默认 |
| `install_count` | INT | 安装次数 |
| ... | ... | 其他现有字段 |

#### 前端映射

```
mcp_skill.content → LiteKnowSkill.content → mapSkill() → SkillSpec.content
```

`mapSkill()` 优先使用 `content`，fallback 到 `promptHint`：

```ts
content: skill.content || skill.promptHint || skill.description || "",
```

不影响已有数据的展示。

#### 关于 `.skill.zip` 格式的说明

当前格式（`metadata.json` + `SKILL.md`）与 AgentScope 标准（YAML frontmatter in SKILL.md）**功能等价**，暂不强制对齐。理由：

- `metadata.json` 中的 `tools` 字段（工具绑定）是 LiteKnow 特有能力，AgentScope 无此概念
- 两种格式可通过工具无损互转
- 现有 `.skill.zip` 文件无需重新打包

如果将来需要与 AgentScope 官方市场互通，可增加一个转换层，在导入时自动将 `metadata.json` 的内容注入 SKILL.md 的 YAML frontmatter。

### 接口规约

```
POST /skills/upload
Content-Type: multipart/form-data

Query Params:
  enable       — boolean，上传后是否自动启用（前端默认 true）
  target_name  — string，可选，覆盖 zip 内 skill 的 name

Body:
  file — .skill.zip 文件（MultipartFile）

Response 200:
{
  "imported": ["skill-name-1"],
  "count": 1,
  "enabled": true,
  "conflicts": [
    {
      "reason": "NAME_EXISTS",
      "skill_name": "my-skill",
      "suggested_name": "my-skill_imported_1700000000000"
    }
  ]
}
```

**变更说明**（相比初版设计）：
- 移除 `rename_map` 参数：增加 controller 复杂度但无前端调用场景，后续按需添加
- 明确 `resources_json` 的提取：zip 中非 `SKILL.md` / `metadata.json` 的文件统一归入 resources

### Flyway 迁移

```sql
-- MySQL (db/upgrade/0.2.0/mysql/03__add_skill_content.sql)
ALTER TABLE mcp_skill ADD COLUMN content TEXT AFTER prompt_hint;
ALTER TABLE mcp_skill ADD COLUMN metadata_json LONGTEXT AFTER content;
ALTER TABLE mcp_skill ADD COLUMN resources_json TEXT AFTER metadata_json;

-- SQLite (db/upgrade/0.2.0/sqlite/03__add_skill_content.sql)
ALTER TABLE mcp_skill ADD COLUMN content TEXT;
ALTER TABLE mcp_skill ADD COLUMN metadata_json TEXT;
ALTER TABLE mcp_skill ADD COLUMN resources_json TEXT;
```

### 实现步骤

#### 1. Flyway 迁移
- 在 `db/upgrade/0.2.0/mysql/` 和 `db/upgrade/0.2.0/sqlite/` 各加 `03__add_skill_content.sql`
- `application-dev.yml` 增加 SQLite 升级路径：`classpath:db/upgrade/0.2.0/sqlite`
- `application-prod.yml` 已有 MySQL 升级路径（0.2.0），无需变更

#### 2. McpSkill 实体加字段

```java
/** SKILL.md 完整 markdown 指令内容 — 对应 AgentSkill.skillContent */
private String content;

/** metadata.json 原文 JSON */
private String metadataJson;

/** zip 中非 SKILL.md/metadata.json 的文件映射 JSON */
private String resourcesJson;
```

#### 3. SkillPackageContent 加字段

```java
public record SkillPackageContent(
    String name,
    String displayName,
    String description,
    String category,
    String promptHint,
    String content,              // 新增：SKILL.md 正文
    String metadataJson,         // 新增：metadata.json 原文
    String resourcesJson,        // 新增：其他资源文件映射
    List<Long> toolIds,
    String rawMetadataJson       // 保留：与 metadataJson 相同，兼容
) {}
```

#### 4. SkillPackageUnpacker 提取 SKILL.md + 资源文件

`extractZip()` 方法增加：

```java
if ("SKILL.md".equals(entry.getName())) {
    skillContent = content;           // SKILL.md 正文
} else if ("metadata.json".equals(entry.getName())) {
    metaJson = content;               // metadata.json 原文
    // ... 现有解析逻辑不变
} else {
    // 其他文件归入 resources
    resourcesMap.put(entry.getName(), content);
}
```

`unpack()` 写入实体：

```java
skill.setContent(pkg.content() != null ? pkg.content() : pkg.promptHint());
skill.setMetadataJson(pkg.metadataJson());
skill.setResourcesJson(pkg.resourcesJson());
```

#### 5. 新建 `ClawSkillUploadController`

```java
@RestController
@RequestMapping("/skills")
@RequiredArgsConstructor
@RequirePermission("skill")
public class ClawSkillUploadController {

    private final SkillPackageUnpacker unpacker;
    private final SkillBindingService bindingService;
    private final McpSkillService skillService;

    @PostMapping("/upload")
    @OperationLog("上传技能")
    @RequiresRole({"admin", "operator", "user"})
    public Result<ClawUploadResult> uploadSkill(
            @RequestParam("file") MultipartFile file,
            @RequestParam(required = false, defaultValue = "true") boolean enable,
            @RequestParam(required = false) String targetName) throws IOException {

        byte[] data = file.getBytes();

        // 1. 处理 targetName（在 zip 中替换 metadata.json 的 name）
        if (StringUtils.hasText(targetName)) {
            data = replaceNameInZip(data, targetName);
        }

        // 2. 导入 DB
        SkillImportResult result = unpacker.unpack(data, "rename");

        // 3. 启用
        if (enable && result.skillId() != null) {
            Long userId = ...; // 从 SecurityContext 获取当前用户
            bindingService.install(result.skillId(), "enterprise", userId, null, userId);
        }

        // 4. 拼接返回
        List<String> imported = result.skillId() != null
                ? List.of(skillService.getById(result.skillId()).getName())
                : List.of();
        // ... 构建 ClawUploadResult
    }

    /** 在 zip 的 metadata.json 中替换 name 字段 */
    private byte[] replaceNameInZip(byte[] data, String newName) throws IOException {
        // 读取 zip → 找到 metadata.json → 解析 JSON → 替换 name → 重新打包
    }
}
```

#### 6. DTO

```java
// ai-client 模块 com.ailite.dto.ClawUploadResult
public record ClawUploadResult(
    List<String> imported,
    int count,
    boolean enabled,
    List<ConflictInfo> conflicts
) {
    public record ConflictInfo(String reason, String skillName, String suggestedName) {}
}
```

#### 7. 前端修改

```ts
// web/claw/src/api/modules/liteknow.ts
export interface LiteKnowSkill {
  // ... 现有字段
  content?: string;        // 新增
  metadataJson?: string;   // 新增
  resourcesJson?: string;  // 新增
}

export function mapSkill(skill: LiteKnowSkill, enabled = true): SkillSpec {
  return {
    content: skill.content || skill.promptHint || skill.description || "",
    // ... 其他不变
  };
}
```

### 关键设计决策

| 决策 | 选择 | 理由 |
|---|---|---|
| 路径前缀 | `/skills`（复数） | 与 claw 前端 `skillApi.uploadSkill()` 一致 |
| SKILL.md 存储 | `mcp_skill.content` 列 | 等价于 AgentScope `skill_content` |
| metadata.json 原文 | `mcp_skill.metadata_json` 列 | 对齐 AgentScope `metadata_json`，支持未来扩展 |
| 资源文件 | `mcp_skill.resources_json` 列 | 对齐 AgentScope `resources`，支持 references/scripts/assets |
| .skill.zip 文件 | 不持久化 | 可通过 `SkillPackagePacker` 从 DB 动态重建 |
| zip 解析 | 复用 `SkillPackageUnpacker` | 已有校验+tool 绑定+冲突处理 |
| enable 语义 | 创建 enterprise binding | 与 `SkillInstallController.install()` 一致 |
| targetName | controller 层预处理 zip | 最小侵入式修改 |
| rename_map | 暂不实现 | 无前端调用场景，后续按需添加 |
| 映射兼容 | `mapSkill()` content/promptHint fallback | 已有数据（promptHint）和新数据（content）都能正常展示 |
| 包格式对齐 | 保留 metadata.json + SKILL.md | 功能等价且包含 tools 等特有字段；未来可加转换层 |

### 文件变更清单

| 文件 | 变更类型 | 说明 |
|---|---|---|
| `api/.../db/upgrade/0.2.0/mysql/03__add_skill_content.sql` | 新增 | MySQL 加 content + metadata_json + resources_json 列 |
| `api/.../db/upgrade/0.2.0/sqlite/03__add_skill_content.sql` | 新增 | SQLite 加三列 |
| `api/.../resources/application-dev.yml` | 修改 | Flyway locations 增加 SQLite 升级路径 |
| `api/.../model/entity/McpSkill.java` | 修改 | 加 content / metadataJson / resourcesJson 字段 |
| `api/.../skill/pkg/SkillPackageContent.java` | 修改 | 加对应字段 |
| `api/.../skill/pkg/SkillPackageUnpacker.java` | 修改 | 提取 SKILL.md + metadata.json 原文 + 资源文件映射 |
| `api/.../controller/ClawSkillUploadController.java` | 新增 | `/skills/upload` 端点 |
| `ai-client/.../dto/ClawUploadResult.java` | 新增 | 上传结果 DTO |
| `api/.../skill/pkg/SkillPackageController.java` | 修改 | 确保 `/v1/skill/import` 路径也写入 content 字段 |
| `web/claw/src/api/modules/liteknow.ts` | 修改 | LiteKnowSkill 加 `content?`；mapSkill() 优先用 content |
| `web/claw/src/api/types/skill.ts` | 修改 | 调整注释 |

## 后续建议（本方案范围外）

### 其他 `/skills/*` 端点

按需逐步补齐，复用现有 Service：

| 前端方法 | 后端方法 |
|---|---|
| `skillApi.deleteSkill(name)` | `McpSkillService.getByName() → removeById()` |
| `skillApi.batchEnableSkills(names)` | 遍历调用 `SkillBindingService.install(provenance=enterprise)` |
| `skillApi.createSkill(name, content)` | `McpSkillService.createSkill()` |
| `skillApi.saveSkill(payload)` | `McpSkillService.updateSkill()` |

### AgentScope MysqlSkillRepository 集成

后续可考虑将 `mcp_skill` 表作为 `MysqlSkillRepository` 的数据源，使 Claw 上传的技能自动出现在 Harness Agent 的可用技能列表中。需要：

1. 实现 `MysqlSkillRepository` 接口适配 `mcp_skill` 表
2. 将 `mcp_skill.content` → `skill_content`，`mcp_skill.metadata_json` → `metadata_json`
3. 注册到 Harness 的 `AgentSkillRepository` 链

### .skill.zip 格式互转

若需要与 AgentScope 官方市场互通，实现一个转换工具：
- 导入时：`metadata.json` → 注入 SKILL.md YAML frontmatter
- 导出时：SKILL.md YAML frontmatter → 提取 `metadata.json`
