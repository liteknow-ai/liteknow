# LiteKnow Prompt 模板化技术选型

> 目的：对比关键技术选项，说明为什么选 A 不选 B  
> 范围：模板引擎、缓存、热加载、多语言存储、版本管理、片段组合、租户覆盖  
> 前置：`轻知 LiteKnow Prompt 工程化方案.md`

---

## 目录

1. [模板引擎](#1-模板引擎)
2. [缓存方案](#2-缓存方案)
3. [热加载机制](#3-热加载机制)
4. [多语言存储模型](#4-多语言存储模型)
5. [版本快照策略](#5-版本快照策略)
6. [片段组合方式](#6-片段组合方式)
7. [租户覆盖策略](#7-租户覆盖策略)
8. [Schema 校验](#8-schema-校验)
9. [选型汇总](#9-选型汇总)

---

## 1. 模板引擎

### 选项对比

| 特性 | A: 自制 String.replace | B: Pebble | C: Handlebars (Java) |
|------|----------------------|-----------|---------------------|
| 依赖引入 | 零依赖 | `io.pebbletemplates:pebble:3.2.2` (384KB) | `com.github.jknack:handlebars:4.3.1` (287KB) |
| 语法 | `{var_name}` | `{{ var_name }}` | `{{var_name}}` |
| 条件逻辑 | 不支持 | `{% if %}` | `{{#if}}` |
| 循环 | 不支持 | `{% for %}` | `{{#each}}` |
| 片段嵌套 | 自制 `{frag:xxx}` | `{% include %}` | `{{> partial}}` |
| 性能 | ~0.1μs/次 | ~1-2μs/次（编译后） | ~1-3μs/次（编译后） |
| 学习成本 | 零 | 低（类似 Jinja2） | 中（{ mustache } 语法） |
| 安全性 | 无 XSS 风险（LLM 场景） | 自动转义（可关闭） | 自动转义（可关闭） |
| 动态变量名 | 天然支持 | 不支持 | 不支持 |

### 决策：自制 String.replace + {{var}} 双括号

**理由**：

1. **需求匹配**：Prompt 模板只需要变量替换 + 片段引用，不需要条件、循环、过滤器。复杂逻辑应该在编排层（ReAct Loop）处理，不在模板层。
2. **性能**：String.replace 在 Java 17 中 JIT 后接近零开销，每次渲染 ~0.1μs。Pebble/Handlebars 每次需要编译 AST，即使缓存编译结果也有 ~1μs 开销，对于每秒数千次渲染的场景差异明显。
3. **可读性**：`{{var}}` 双括号比 `{var}` 更好——避免与 LLM 输出中可能出现的 `{}` 混淆，正则提取也更精确（`\w+` 不会误匹配 JSON 或自然语言中的花括号）。
4. **控制力**：自制方案可以精确控制变量未替换时的行为（保留原样 vs 抛异常 vs 替换为空），第三方引擎的行为不可控。

**扩展方案**（当需要条件逻辑时）：

```java
// 目前：纯变量替换
"你是{agent_role}" → "你是HR助手"

// 未来如需条件逻辑：引入 SpEL（Spring Expression Language）
// 不需要额外依赖，Spring 自带
"你{isAdmin ? '拥有管理权限' : '只有普通权限'}"
```

**不选 Pebble/Handlebars 的原因**：Prompt 模板的「逻辑」不应该放在模板里。一个需要条件判断的 prompt 应该拆成两个模板，由编排层决定用哪一个。这符合「模板是纯内容，逻辑在编排层」的分层原则。

---

## 2. 缓存方案

### 选项对比

| 特性 | A: Caffeine 本地缓存 | B: Redis 集中缓存 | C: 无缓存（直读 DB） |
|------|---------------------|------------------|-------------------|
| 依赖 | `caffeine:3.1.8` (345KB) | `spring-boot-starter-data-redis` (~2MB) + Redis 服务 | 无 |
| 延迟 | ~0.01ms（堆内） | ~1ms（网络往返） | ~5ms（DB 查询） |
| 一致性 | 单机最终一致（30s 窗口） | 实时一致 | 实时一致 |
| 集群支持 | 每节点独立缓存 | 全局共享 | — |
| 运维成本 | 零 | 需维护 Redis 集群 | 零 |
| 适用场景 | 单机部署、中小规模 | 多节点、高一致性要求 | 极低频率调用 |

### 决策：Caffeine 本地缓存

**理由**：

1. **Prompt 模板的读多写少特性**：模板数量有限（< 500 个），读频率极高（每次 LLM 调用都读），写频率极低（运营人员手动修改）。Caffeine 的 `refreshAfterWrite` + 最大容量设置非常适合此模式。
2. **延迟敏感**：Prompt 渲染在 LLM 调用链路上，每毫秒都影响端到端延迟。本地缓存 0.01ms vs Redis 1ms，差两个数量级。
3. **30s 最终一致性可接受**：Prompt 修改不是原子操作，运营人员改完模板后 30 秒生效完全合理。如果急需生效，管理 API 直接调用 `cache.evict(code)` 即可立即生效。
4. **运维简化**：不引入 Redis，减少一个中间件依赖。对于企业私有化部署（特别是内网环境），多一个中间件就是多一份运维负担。

**不选 Redis 的原因**：只有当系统需要多节点实时一致（比如配置中心的秒级生效）才值得引入 Redis。Prompt 模板没有这种需求——30 秒内所有节点最终一致即可。

**Caffeine 配置**：

```java
Cache<String, PromptTemplate> cache = Caffeine.newBuilder()
    .maximumSize(1000)           // 最多缓存 1000 个模板
    .expireAfterWrite(1, TimeUnit.HOURS)  // 1 小时未访问自动过期
    .refreshAfterWrite(30, TimeUnit.SECONDS)  // 30 秒轮询刷新
    .recordStats()               // 记录命中率
    .build();
```

---

## 3. 热加载机制

### 选项对比

| 特性 | A: 定时轮询 DB | B: Redis Pub/Sub 通知 | C: Canal 监听 binlog | D: 手动触发（管理 API 自带 evict） |
|------|--------------|---------------------|---------------------|-------------------------------|
| 实现复杂度 | 低（@Scheduled + Mapper） | 中（Redis + 消息监听） | 高（部署 Canal + 解析 binlog） | 最低（PUT 时主动清缓存） |
| 延迟 | 30s 轮询间隔 | ~100ms | ~100ms | 即时（调用 API 时） |
| 额外依赖 | 无 | Redis | Canal + Kafka/RabbitMQ | 无 |
| 可靠性 | 最终一致，轮询必然收敛 | 消息丢失可能不一致 | 高（binlog 不丢失） | 依赖调用方主动触发 |
| 是否覆盖所有更新路径 | ✅ 覆盖 | ❌ 只覆盖 API 更新 | ✅ 覆盖所有 SQL 变更 | ❌ 只覆盖 API 更新 |

### 决策：定时轮询 DB + API 主动 evict 双重保障

**理由**：

1. **轮询是兜底**：30 秒的 @Scheduled 是保证机制——任何更新（包括运维直接改 DB）最终都会在 30 秒内生效。这是不可绕过的安全网。
2. **API evict 是加速**：通过管理 API 更新模板时，`PUT /template` 在写入 DB 后立即调用 `cache.evict(code)`，实现**即时生效**。运营人员看到"更新成功"时，下一次请求就已经是新内容。
3. **两个机制互补**：API 更新走加速路径（即时），SQL 直改走轮询路径（30 秒内）。不需要引入 Redis/Canal。

```java
// 管理 API 更新模板
@PutMapping("/template/{code}")
public Result<Void> update(@PathVariable String code, @RequestBody UpdateRequest req) {
    // 1. 写入 DB
    templateMapper.updateByCode(code, req.getMessagesJson());
    // 2. 生成版本快照
    versionMapper.insertSnapshot(code, req.getMessagesJson());
    // 3. 主动清除缓存 → 即时生效
    templateCache.evict(code);
    return Result.success();
}
```

**不选 Canal 的原因**：Canal 需要部署独立服务监听 MySQL binlog，对于 Prompt 模板这种低频变更场景过于沉重。模板的 30 秒延迟完全可以接受。

**不选纯手动触发的理由**：如果运维人员直接连 DB 修改（紧急修复），没有经过 API，就不会触发 evict。轮询兜底保证这种场景不会导致"改了 DB 但缓存一直不过期"。

---

## 4. 多语言存储模型

### 选项对比

| 特性 | A: 内嵌 Map<locale, string> | B: 独立行（sys_prompt_i18n 表） | C: 分列（zh_content / en_content） |
|------|---------------------------|------------------------------|----------------------------------|
| 存储位置 | 模板 messages_json 中 | 独立表，FK 关联 | 模板主表的多个列 |
| 查询单语言 | 需解析整个 JSON | 直接 WHERE locale=? | 直接 selected 列 |
| 新增语言 | 改 Schema（加 key） | INSERT 新行 | 改 Schema（加列） |
| 维护复杂度 | 低（都在 JSON 里） | 中（JOIN 查询） | 高（ALTER TABLE 频繁） |
| 适合语言数 | < 5 种 | 5-20 种 | < 5 种但不需要 |

### 决策：已延迟 — 当前版本中文优先

**说明**：
- `sys_prompt_i18n` 表和 `SysPromptI18n` 实体已创建，具备多语言存储基础设施
- 但当前 PromptRenderService.render() 暂未集成 locale 参数和语言路由逻辑
- LiteKnow 当前面向中文企业客户，多语言需求不迫切
- 待海外客户场景明确后，按「内嵌 Map<locale, string>」方案实施

**当前实现**：
- `SysPromptTemplate.content` 为单文本 `TEXT` 列（非 `messages_json`），不包含多语言内容
- 渲染返回扁平 `String`，所有语言版本的内容统一在同一字段中管理
- Python 侧 `prompt_service.render_prompt()` 不传 `locale` 参数

---

## 5. 版本快照策略

### 选项对比

| 特性 | A: 全量快照 | B: Diff 增量存储 | C: Event Sourcing（事件溯源） |
|------|-----------|----------------|-----------------------------|
| 存储量 | 大（每次全量） | 小（只存差异） | 中等（存储变更事件） |
| 回滚速度 | 快（直接恢复快照） | 中（需逐层 apply） | 中（需重放事件） |
| Diff 计算 | 需计算两次快照差异 | 天然是差异 | 天然是差异 |
| 实现复杂度 | 低 | 中（Myer's diff 算法） | 高（事件存储 + 投影） |
| 可读性 | 高（直接看快照） | 低（需要拼合才能看懂） | 低（需要重放才能得到当前态） |

### 决策：全量快照 + 按需计算 diff

**理由**：

1. **Prompt 模板内容小**：一个模板的 messages_json 通常在 1-5KB，即使 1000 个版本也只要 5MB 存储。全量快照的存储成本可以忽略。
2. **回滚是最关键的操作**：运营人员回滚时，要求"一键恢复"而不是"逐层回退"。全量快照直接 `UPDATE messages_json = snapshot` 即可。
3. **Diff 可视化**：需要给运营人员展示两个版本的差异时，在应用层做 diff（在内存中比较两次快照），不在存储层做。

```java
// 版本对比（按需计算，不存储 diff）
public DiffResult diff(String code, String v1, String v2) {
    String snapshot1 = versionMapper.getSnapshot(code, v1);
    String snapshot2 = versionMapper.getSnapshot(code, v2);
    return computeDiff(snapshot1, snapshot2);  // 内存中 Myer's diff
}
```

**不选 diff 存储的原因**：差量版本的回滚操作是 O(n)——v10 回滚到 v3 需要逆序 apply v9, v8, ..., v4 的 diff。如果中间版本有冲突（人工编辑导致上下文变化），可能会 apply 失败。全量快照 O(1) 回滚，没有冲突风险。

---

## 6. 片段组合方式

### 选项对比

| 特性 | A: 内联引用 `{frag:xxx}` | B: 编译时拼接（{% include %}） | C: 运行时代码组合 |
|------|------------------------|----------------------------|----------------|
| 依赖 | 无 | 模板引擎自带 | 无 |
| 热更新片段 | ✅ 是（引用即最新） | ❌ 否（编译时已展开） | ✅ 是 |
| 调试可见性 | ❌ 最终输出中不可见来源 | ✅ 展开后可见 | ✅ 代码中可见 |
| 模板作者体验 | ✅ 直接在消息内容中引用 | ✅ 在模板中声明 | ❌ 需要改代码 |
| 循环引用风险 | ⚠️ 运行时检测 | ✅ 编译时检测 | ✅ 代码静态检查 |

### 决策：内联引用 `{frag:xxx}` + 非递归单层解析

**理由**：

1. **模板作者友好**：运营人员在消息内容中直接看到 `{frag:source-citation}`，知道这里会插入一段引用格式。不需要编辑 YAML 的 `include` 段。
2. **热更新片段**：发布新版本片段后，所有引用该片段的模板即时生效，不需要重新编辑每个模板。比如更新"来源引用格式"后，所有 agent 的 prompt 自动更新。
3. **实现简单**：渲染时单层查找替换 `{frag:xxx}` 模式，从缓存中获取片段内容替换即可。**非递归**，片段内容中如果包含 `{frag:yyy}` 会被原样保留。片段内容可以包含 `{{var}}` 变量，由后续变量注入步骤统一处理。

```java
// 解析内联引用（非递归单层）
private String resolveFragments(String content) {
    Matcher m = FRAG_PATTERN.matcher(content);
    StringBuffer sb = new StringBuffer();
    while (m.find()) {
        String fragCode = m.group(1);
        SysPromptFragment frag = fragmentCache.get(fragCode);
        if (frag != null) {
            m.appendReplacement(sb, Matcher.quoteReplacement(frag.getContent()));
        }
    }
    m.appendTail(sb);
    return sb.toString();
}
```

**为什么不支持递归**：
- 真实场景中从未出现过片段嵌套片段的需求（合规声明不会引用来源格式，来源格式不会引用合规声明）
- 递归需要深度限制和循环检测，复杂度远高于收益

---

## 7. 租户覆盖策略

### 选项对比

| 特性 | A: 消息级别覆盖（overlay） | B: 全量复制（每个租户一份） | C: 模板继承（extends） |
|------|-------------------------|------------------------|---------------------|
| 存储 | 只存覆盖的 message | 每个租户完整副本 | 只存差异部分 |
| 存储量 | 极小 | 大 | 中 |
| 读取性能 | 快（merge 后缓存） | 最快（直接命中） | 中（需递归查找父模板） |
| 管理复杂度 | 低（只管理差异） | 高（每个租户独立管理） | 中（继承链管理） |
| 原始模板升级 | ✅ 自动继承 | ❌ 需更新所有副本 | ✅ 自动继承 |

### 决策：Agent 级全量 content 覆盖

**理由**：

1. **架构匹配**：LiteKnow 以 Agent 为定制单元（非租户），每个 Agent 有独立的 prompt 定制需求。Agent 级覆盖直接在 `sys_prompt_override.agent_id` 上做全量替换。
2. **简单可靠**：全量 content 替换比消息级别 overlay 合并更直观——覆盖就是「整个 prompt 换成另一段」，没有合并规则的理解成本。
3. **适合私有化部署**：LiteKnow 面向企业私有化部署，单租户场景下租户级覆盖没有必要。

```java
// 覆盖逻辑：全量 content 替换
private String resolveOverride(Long templateId, Long agentId) {
    SysPromptOverride override = overrideMapper.selectOne(
        wrapper.eq("template_id", templateId).eq("agent_id", agentId));
    return override != null ? override.getContent() : null;
}
```

**不选消息级别 overlay 的原因**：当前系统渲染返回的是扁平 `String` 而非结构化 `List<ChatMessage>`，消息级覆盖需要先解析 JSON、逐 role 合并、再序列化。全量替换不存在这个问题。

**不选租户级覆盖的原因**：LiteKnow 以私有化部署为主，多租户场景非核心需求。以后有需要可基于 `tenant_id` 扩展。当前 `sys_prompt_override` 表使用 `agent_id` 作为覆盖键。

---

## 8. Schema 校验

### 选项对比

| 特性 | A: JSON Schema | B: 自制校验注解 | C: YAML Schema（Kwalify） |
|------|--------------|---------------|--------------------------|
| 依赖 | `everit-json-schema:1.14.4` (1.2MB) | 无 | `kwalify:0.7.2` (Java 版已过时) |
| 表达能力 | 强（required/pattern/oneOf/if-then） | 中等（基础类型 + 必填检查） | 中等 |
| 错误信息 | 自动生成 | 需手动写 | 自动生成 |
| 扩展性 | 自定义 keyword | 自由 | 有限 |
| Java 生态 | 活跃 | — | 已过时 |

### 决策：自校验（Spring Validation + 自定义注解）+ JSON Schema 辅助

**理由**：

1. **校验内容不复杂**：模板的校验主要是：
   - 必填字段（code, name, type, messages_json）
   - 每个 message 必须有 role 和 content
   - content 必须是 Map<locale, string>
   - 引用的 fragment code 必须存在
   
   这些用 Spring 的 `@Valid` + `@NotNull` + `@NotEmpty` 完全够用，不需要引入 JSON Schema。

2. **复杂校验用自定义注解**：比如「content 中的变量必须在 variables 中声明」这种跨字段校验，自定义注解比 JSON Schema 的 `if-then` 更可读。

3. **JSON Schema 作为辅助层**：对于第三方开发者通过 API 创建模板的场景，可以提供 JSON Schema 作为 API 文档的一部分（OpenAPI 支持），但服务端用 Java 校验逻辑做实际验证。

```java
// 变量声明校验（跨字段）
@Target(FIELD)
@Retention(RUNTIME)
@Constraint(validatedBy = VariablesValidator.class)
public @interface ValidVariables { }

// Validator 实现
public class VariablesValidator implements ConstraintValidator<ValidVariables, PromptTemplate> {
    @Override
    public boolean isValid(PromptTemplate t, ConstraintValidatorContext ctx) {
        Set<String> declared = t.getVariables().stream()
            .map(VariableDef::getName).collect(Collectors.toSet());
        Set<String> used = extractPlaceholders(t.getMessagesJson());
        used.removeAll(FRAGMENT_PLACEHOLDERS); // 排除 {frag:xxx}
        used.removeAll(declared);
        if (!used.isEmpty()) {
            ctx.buildConstraintViolationWithTemplate(
                "使用了未声明的变量: " + used).addConstraintViolation();
            return false;
        }
        return true;
    }
}
```

**不选 JSON Schema 的原因**：引入新依赖 + 模板的校验逻辑偏业务（过期变量检查、片段引用验证），不是纯结构校验。JSON Schema 擅长结构校验，不擅长业务校验，最终还是要写 Java 代码。不如直接用 Java 校验。

---

## 9. 选型汇总

| 决策点 | 选择 | 关键理由 |
|--------|------|---------|
| **模板引擎** | 自制 String.replace + {{var}} 双括号 | 避免与 LLM 输出的 `{}` 冲突；性能最优；零依赖 |
| **缓存** | Caffeine 本地缓存 | 读多写少，30s 最终一致性可接受；不引入 Redis，简化运维 |
| **热加载** | 定时轮询 DB + API 主动 evict | 轮询兜底 + API 即时生效，覆盖所有更新路径 |
| **多语言存储** | 已延迟（当前版本中文优先） | `sys_prompt_i18n` 表已就位，渲染层暂未集成 |
| **版本快照** | 全量快照（Integer 自增） | 模板体积小，全量存储成本可忽略；O(1) 回滚无冲突 |
| **片段组合** | 内联引用 {frag:xxx}（非递归单层） | 模板作者友好，热更新片段即时生效；无需循环检测 |
| **租户覆盖** | Agent 级全量 content 覆盖 | LiteKnow 以 Agent 为定制单元，全量替换更简单可靠 |
| **Schema 校验** | Spring Validation + 自定义注解 | 校验偏业务逻辑，JSON Schema 表达能力过剩 |
| **变量注入** | `{{var}}` 双括号语法 | 避免与 LLM 输出的 `{}` 混淆，正则提取更精确 |

### 依赖清单（最小化）

```xml
<!-- 唯一新增依赖：Caffeine 缓存 -->
<dependency>
    <groupId>com.github.ben-manes.caffeine</groupId>
    <artifactId>caffeine</artifactId>
    <version>3.1.8</version>
</dependency>
```

其他所有能力都基于：
- Spring Boot 自带：`@Scheduled`（轮询）、`@Valid`（校验）、Jackson（JSON 序列化）
- JDK 自带：`String.replace`（变量注入）、`ConcurrentHashMap`（缓存后备）
