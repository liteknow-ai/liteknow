# MCP 插件热插拔机制设计

## 问题

当前 mcp-plugins 模块的 10 个 `@Component` + `@Tool` Bean 在编译期硬编码注册到 Spring 容器中。增减插件必须修改代码、重新编译、重启服务。对于插件市场场景需要支持：

- 运行时安装/卸载插件 JAR
- 不同版本共存的隔离
- 不中断正在执行的插件调用

## 架构分层

分为三层：**基座层 → SPI 层 → 插件层**，层间通过 SPI 接口解耦，运行时插件层可动态装卸。

```
┌─────────────────────────────────────────────────────────────┐
│                    插件层 Plugin Layer                        │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐   │
│  │DateTime  │  │Knowledge │  │ DbQuery  │  │ File     │   │  ← 每个插件独立 JAR
│  │CL#1      │  │CL#2      │  │ CL#3     │  │ CL#4     │   │    独立 ClassLoader
│  └────┬─────┘  └────┬─────┘  └────┬─────┘  └────┬─────┘   │
│       │             │             │             │           │
│  ┌────┴─────┐  ┌────┴─────┐  ┌────┴─────┐  ┌────┴─────┐   │
│  │Contact   │  │Http      │  │Notification│ │DocGen   │   │
│  │CL#5      │  │CL#6      │  │ CL#7      │  │ CL#8     │   │
│  └────┬─────┘  └────┬─────┘  └────┬─────┘  └────┬─────┘   │
│       │             │             │             │           │
│  ┌────┴─────┐  ┌────┴─────┐                                  │
│  │DbWrite   │  │Aggregator│                                  │
│  │CL#9      │  │CL#10     │                                  │
│  └──────────┘  └──────────┘                                  │
├─────────────────────────────────────────────────────────────┤
│                     SPI 层（mcp-plugin-api）                  │
│              McpPlugin / PluginToolDef / ToolInvoker         │  ← 接口定义，不依赖 Spring
├─────────────────────────────────────────────────────────────┤
│                  基座层 Base Layer（mcp/mcp-bootstrap）       │
│  ┌──────────────────────────────────────────────────────┐   │
│  │ PluginManager        DynamicToolRegistry             │   │  ← 核心管理逻辑
│  │  - install(jar)       - register(pluginId, tools)    │   │
│  │  - uninstall(id)      - unregister(pluginId)         │   │
│  │  - list()             - getAllTools()                 │   │
│  └──────────┬───────────────────────────┬───────────────┘   │
│             │                           │                     │
│             ▼                           ▼                     │
│  ┌──────────────────────────────────────────────┐           │
│  │           McpServerConfig                     │           │
│  │  McpServerSync + StdioServerTransportProvider  │           │
│  │  运行时从 DynamicToolRegistry 读取 tool 列表    │           │
│  └──────────────────────────────────────────────┘           │
└─────────────────────────────────────────────────────────────┘
```

## 模块拆分

### 项目目录结构

```
liteknow/
├── backend/
└── mcp/                              # MCP 模块集合
    ├── mcp-bootstrap/                # 【基座】插件基座 Spring Boot 应用
    │   ├── pom.xml
    │   └── src/
    │       └── main/java/com/ailite/mcp/plugin/
    │           ├── McpPluginApplication.java      # 启动类
    │           ├── manager/
    │           │   ├── PluginManager.java         # 生命周期管理
    │           │   └── DynamicToolRegistry.java   # 运行时 Tool 注册中心
    │           ├── config/
    │           │   └── McpServerConfig.java       # MCP Server 手动配置
    │           └── controller/
    │               └── PluginManageController.java # 安装/卸载/列表 API
    ├── mcp-plugin-api/               # 【SPI】公共接口模块（jar）
    │   ├── pom.xml
    │   └── src/main/java/com/ailite/mcp/plugin/api/
    │       ├── McpPlugin.java          # 插件主接口
    │       ├── PluginToolDef.java      # 工具定义 record
    │       └── ToolInvoker.java        # 工具调用器
    └── mcp-plugins/                   # 【插件】预制插件源码目录
        ├── pom.xml                   # 聚合 POM（打包所有插件）
        ├── plugin-datetime/
        ├── plugin-knowledge/
        ├── plugin-dbquery/
        ├── plugin-dbwrite/
        ├── plugin-file/
        ├── plugin-httpclient/
        ├── plugin-notification/
        ├── plugin-contact/
        ├── plugin-docgen/
        └── plugin-aggregator/
```

### 模块依赖关系

```
mcp-plugin-api           (纯接口，零依赖)
      ▲
      │
mcp-bootstrap ─────────  (基座：Spring Boot 应用，mcp/ 目录下)
  │   ▲                     依赖 mcp-plugin-api
  │   │                     运行 MCP Server 管理插件
  │   └── PluginManager 通过 SPI 加载插件 JAR
  │
mcp-plugin/*              (每个插件 JAR 依赖 mcp-plugin-api)
                          打包为独立 JAR，含 META-INF/services 文件
```

### mcp-plugin-api（SPI 层）

**定位**：纯接口模块，零依赖，不引入 Spring。被基座（mcp/mcp-bootstrap）和所有插件 JAR 同时依赖。

**作用**：
- 定义插件和基座之间的契约
- 编译期绑定在基座中，运行时也被插件 ClassLoader 加载（作为桥接 ClassLoader 的公共父类）
- 确保插件 JAR 和基座之间类型一致

```java
package com.ailite.mcp.plugin.api;

/** 插件主接口 —— 每个插件 JAR 需实现 */
public interface McpPlugin {
    String getId();
    String getName();
    String getVersion();
    void init(Map<String, String> config);
    void destroy();
    List<PluginToolDef> getTools();
}

/** 工具定义（非 @Tool 注解，纯 POJO，避免 Spring 类型耦合） */
public record PluginToolDef(
    String name,
    String description,
    JsonSchema inputSchema,
    ToolInvoker invoker
) {}

/** JSON Schema 定义（轻量 POJO，不依赖外部 schema 库） */
public record JsonSchema(
    String type,
    Map<String, Object> properties,
    List<String> required
) {}

/** 工具调用器 */
@FunctionalInterface
public interface ToolInvoker {
    Object invoke(Map<String, Object> args);
}
```

### mcp-plugin-manager（核心）

**DynamicToolRegistry** — 运行时 Tool 注册中心：

```java
@Component
public class DynamicToolRegistry {
    private final ConcurrentMap<String, PluginToolDef> tools = new ConcurrentHashMap<>();
    // 记录每个 tool 归属的插件
    private final ConcurrentMap<String, String> toolOwners = new ConcurrentHashMap<>();

    public void register(String pluginId, List<PluginToolDef> pluginTools) {
        for (var t : pluginTools) {
            toolOwners.put(t.name(), pluginId);
            tools.put(t.name(), t);
        }
    }

    public void unregister(String pluginId) {
        toolOwners.entrySet()
            .removeIf(e -> e.getValue().equals(pluginId));
        tools.keySet()
            .removeIf(name -> pluginId.equals(toolOwners.get(name)));
    }

    public List<PluginToolDef> getAllTools() {
        return List.copyOf(tools.values());
    }

    public PluginToolDef getTool(String name) {
        return tools.get(name);
    }
}
```

**PluginManager** — 生命周期管理：

```java
@Component
public class PluginManager {
    private final DynamicToolRegistry registry;
    private final Path pluginStoreDir;
    private final ConcurrentMap<String, InstalledPlugin> installed = new ConcurrentHashMap<>();

    public PluginManager(DynamicToolRegistry registry,
                         @Value("${plugin.store-dir:/opt/liteknow/plugins}") String storeDir) {
        this.registry = registry;
        this.pluginStoreDir = Path.of(storeDir);
    }

    /** 安装插件 JAR */
    public synchronized PluginInfo install(Path jarPath, Map<String, String> config) {
        // 1. 创建独立 ClassLoader
        URLClassLoader cl = new URLClassLoader(
            new URL[]{jarPath.toUri().toURL()},
            McpPlugin.class.getClassLoader()  // 父 CL 只暴露 API
        );

        // 2. SPI 加载 McpPlugin 实现
        McpPlugin plugin = ServiceLoader.load(McpPlugin.class, cl)
            .findFirst()
            .orElseThrow(() -> new IllegalArgumentException("未找到 McpPlugin SPI 实现"));

        // 3. 检查是否已安装
        if (installed.containsKey(plugin.getId())) {
            throw new IllegalStateException("插件已安装: " + plugin.getId());
        }

        // 4. 初始化
        plugin.init(config);

        // 5. 注册 Tool
        registry.register(plugin.getId(), plugin.getTools());

        // 6. 记录状态
        var info = new PluginInfo(plugin.getId(), plugin.getName(),
            plugin.getVersion(), config, "installed");
        installed.put(plugin.getId(), new InstalledPlugin(plugin, cl, info));

        // 7. 通知 MCP Server 同步 tool 列表
        notifyToolListChanged();

        return info;
    }

    /** 卸载插件 */
    public synchronized void uninstall(String pluginId) {
        InstalledPlugin ip = installed.remove(pluginId);
        if (ip == null) throw new IllegalArgumentException("插件未安装: " + pluginId);

        try {
            // 1. 取消注册 Tool
            registry.unregister(pluginId);

            // 2. 销毁插件
            ip.plugin().destroy();

            // 3. 通知 MCP Server 同步
            notifyToolListChanged();
        } finally {
            // 4. 关闭 ClassLoader
            try { ip.classLoader().close(); } catch (IOException ignored) {}
        }
    }

    /** 启动时加载持久化记录 */
    @PostConstruct
    public void loadInstalledPlugins() { /* 扫描 pluginStoreDir + DB 记录 */ }

    private void notifyToolListChanged() {
        ApplicationEventPublisher publisher = /* inject */;
        publisher.publishEvent(new ToolListChangedEvent(this));
    }
}
```

## 插件生命周期

```
                        ┌──────────────┐
                        │    UNKNOWN   │  ← JAR 上传到存储目录，未被管理
                        └──────┬───────┘
                               │ install()
                               ▼
                        ┌──────────────┐
                   ┌───▶│  INSTALLING  │  ← 创建 ClassLoader → SPI 加载 → init()
                   │    └──────┬───────┘
                   │           │ 成功
                   │           ▼
                   │    ┌──────────────┐
                   │    │   INSTALLED  │  ← Tool 已注册到 Registry，McpServer 已同步
                   │    └──────┬───────┘
                   │           │
                   │     ┌─────┴─────┐
                   │     │           │
                   │     ▼           ▼
                   │  ┌────────┐  ┌──────────┐
                   │  │ ACTIVE │  │ DISABLED │  ← Tool 从 Registry 摘除但不销毁
                   │  │ (默认)  │  │          │     可重新启用
                   │  └────────┘  └─────┬────┘
                   │                    │ enable()
                   │                    ▼
                   │               ┌────────┐
                   │               │ ACTIVE │
                   │               └────────┘
                   │
                   │  uninstall()
                   │
                   │    ┌──────────────┐
                   │    │ UNINSTALLING │  ← 取消注册 Tool → destroy() → 关闭 ClassLoader
                   │    └──────┬───────┘
                   │           │ 成功
                   │           ▼
                   │    ┌──────────────┐
                   └────│  UNINSTALLED │  ← JAR 文件仍存在，可重新安装
                        └──────────────┘

   upgrade():
   ┌──────────────────────────────────────┐
   │  1. uninstall(oldVersion)            │
   │  2. install(newJar, newConfig)       │
   │  3. 版本不兼容时回滚到旧版本          │
   └──────────────────────────────────────┘

   启动恢复 (@PostConstruct):
   ┌──────────────────────────────────────┐
   │  应用启动 → 扫描 DB plugin_record    │
   │  → 对 enabled=true 依次 install()    │
   │  → 恢复失败记录到 FAILED 状态         │
   └──────────────────────────────────────┘
```

### 状态定义

| 状态 | 说明 |
|------|------|
| `UNKNOWN` | JAR 已存在但未安装到 PluginManager（仅文件存在） |
| `INSTALLING` | 安装中（创建 ClassLoader、SPI 加载、调用 init） |
| `INSTALLED` | 安装完成，Tool 已注册到 Registry，可被 MCP Client 发现 |
| `ACTIVE` | Tool 正在被调用（运行态，不影响管理操作） |
| `DISABLED` | 已停用，Tool 从 Registry 摘除，但 ClassLoader 保留，`destroy()` 未调用 |
| `UNINSTALLING` | 卸载中（取消注册、调用 destroy、关闭 ClassLoader） |
| `UNINSTALLED` | 已卸载，JAR 文件保留但插件实例已销毁 |
| `FAILED` | 安装/卸载/运行时发生异常 |

### 操作 → 状态转换

| 操作 | 前置状态 | 后置状态 | 行为 |
|------|----------|----------|------|
| `install(jar)` | UNKNOWN | INSTALLED | 创建 ClassLoader → SPI 加载插件 → `init(config)` → 注册 Tool → 同步 MCP Server。任一步失败 → FAILED，清理已分配资源 |
| `uninstall(id)` | INSTALLED/DISABLED | UNINSTALLED | 从 Registry 取消注册 Tool → `destroy()` → 关闭 ClassLoader → 同步 MCP Server |
| `disable(id)` | INSTALLED | DISABLED | 从 Registry 取消注册 Tool（保留 ClassLoader，不调 destroy），同步 MCP Server。工具调用时报 "plugin disabled" |
| `enable(id)` | DISABLED | INSTALLED | 重新注册 Tool 到 Registry，同步 MCP Server。不重新 init() |
| `upgrade(id, newJar)` | INSTALLED | INSTALLED | 先 uninstall → 用新 JAR 重新 install。新版本 init 失败时回滚：重新 install 旧 JAR |
| `reload(id)` | FAILED | INSTALLED | 重新加载（应用启动恢复时对 FAILED 插件的重试） |

### 状态边界处理

**安装过程中失败**：
- ClassLoader 已创建 → 关闭 ClassLoader
- SPI 已加载 → 调 `destroy()` → 关闭 ClassLoader  
- Tool 已部分注册 → 回滚已注册的 Tool → 关闭 ClassLoader

**卸载过程中失败**：
- `destroy()` 抛异常 → 记录错误日志，继续关闭 ClassLoader，状态标记为 UNINSTALLED（强制卸载）
- 关闭 ClassLoader 失败（`close()` 抛异常） → 记录告警，内存泄漏风险，不影响功能

**运行时 Tool 调用与生命周期的并发**：
- `uninstall()` 先取消注册 Tool → Registry 中移除 → 后续新调用直接 "tool not found"
- 已传入调用线程正在执行的 Tool 不受影响（PluginManager 持有引用，不关闭 ClassLoader 直到所有调用返回，**引用计数**机制）

**引用计数（调用中防卸载）**：

```java
public class PluginManager {
    // 调用前获取引用，阻止关闭
    public PluginRef acquire(String toolName) {
        PluginToolDef tool = registry.getTool(toolName);
        if (tool == null) throw new IllegalArgumentException("tool not found");
        String pluginId = registry.getOwner(toolName);
        InstalledPlugin ip = installed.get(pluginId);
        ip.refCount.incrementAndGet();
        return new PluginRef(ip, tool);
    }

    // 调用后释放引用
    public void release(PluginRef ref) {
        int remains = ref.owner().refCount.decrementAndGet();
        if (remains == 0 && ref.owner().pendingRemoval) {
            closeClassLoader(ref.owner());  // 等待中的卸载可以执行了
        }
    }

    public synchronized void uninstall(String pluginId) {
        InstalledPlugin ip = installed.get(pluginId);
        registry.unregister(pluginId);
        ip.plugin.destroy();
        if (ip.refCount.get() > 0) {
            // 仍有调用在执行，延迟关闭
            ip.pendingRemoval = true;
            return;
        }
        closeClassLoader(ip);
    }
}
```

### 与 MCP Server 集成

**放弃 Spring AI 的自动配置**，改为手动创建 McpServer 以支持运行时动态增减 tool：

```java
@Configuration
public class McpServerConfig {

    @Bean
    public McpServerTransportProvider transportProvider() {
        return new StdioServerTransportProvider();
    }

    @Bean
    public McpServerSync mcpServer(McpServerTransportProvider transport,
                                   DynamicToolRegistry registry,
                                   ApplicationEventPublisher publisher) {
        // 初始 tool 列表
        var tools = registry.getAllTools().stream()
            .map(t -> McpSchema.Tool(t.name(), t.description(), t.inputSchema()))
            .toList();

        McpServerSync server = McpServer.sync(transport)
            .serverInfo("liteknow-mcp-bootstrap", "1.0.0")
            .tools(tools)
            .build();

        // 监听 ToolListChangedEvent，运行时同步
        FluxSink./* 略 */;

        return server;
    }
}
```

**核心难点**：Spring AI 的 `McpServerAutoConfiguration` 在启动时通过 `SyncMcpToolCallbackProvider` 扫描所有 `@Tool` Bean 并注册，之后无法再增减。所以必须绕过自动配置，改用 `McpServer.sync(transport).tools(...)` 的编程式 API，并在每次安装/卸载后重新设置 tool 列表。

`McpServerSync` 的底层 `McpSession` 提供了 `addTools()` / `removeTools()` 方法，可在运行时更新。但通知客户端（MCP Client）需要触发 `listChanged` 通知，这需要保持 `McpServerSession` 引用并主动调用 `syncTools()`。

## 插件 JAR 结构

```
my-plugin-1.0.jar
├── META-INF/
│   └── services/
│       └── com.ailite.mcp.plugin.api.McpPlugin
├── plugin.json
└── com/example/MyPlugin.class
```

**plugin.json** 元数据文件：
```json
{
  "id": "my-plugin",
  "name": "My Plugin",
  "version": "1.0.0",
  "description": "示例插件",
  "minAppVersion": "1.0.0",
  "tools": ["my_tool_1", "my_tool_2"]
}
```

**SPI 文件内容**（`META-INF/services/com.ailite.mcp.plugin.api.McpPlugin`）：
```
com.example.MyPlugin
```

## 插件安装来源

| 来源 | API |
|------|-----|
| 上传 JAR | `POST /api/plugins/install` (multipart file) |
| 插件市场 | `POST /api/plugins/install-from-market {marketId, version}` |
| 目录扫描 | 启动时加载 `plugin.store-dir` 下所有 JAR |

## 安全管理

| 风险 | 措施 |
|------|------|
| 插件调用 System.exit() | 自定义 SecurityManager 拦截 exitVM |
| 插件读取敏感文件 | 限制文件系统权限（基于 SecurityManager） |
| 插件无限循环 | ToolInvoker 包装，设置调用超时（CompletableFuture + orTimeout） |
| 插件间冲突 | 独立 ClassLoader 隔离，不允许互访 |
| 插件耗内存 | JVM 层面无法限制单插件内存，建议容器化 |

## 持久化

```sql
CREATE TABLE mcp_plugin_record (
    id          VARCHAR(64) PRIMARY KEY,
    name        VARCHAR(128) NOT NULL,
    version     VARCHAR(32)  NOT NULL,
    jar_path    VARCHAR(512) NOT NULL,   -- 存储的 JAR 物理路径
    config      TEXT,                     -- JSON 配置
    enabled     BOOLEAN DEFAULT TRUE,
    installed_at TIMESTAMP NOT NULL,
    updated_at   TIMESTAMP NOT NULL
);
```

启动时加载所有 `enabled=true` 的记录，依次调用 `PluginManager.install()` 恢复状态。

## 现有预制插件的改造

当前 `mcp/mcp-bootstrap` 模块中的 10 个 `@Component` + `@Tool` 类**全部移出**，迁移到 `mcp/mcp-plugin/*` 子模块中。`mcp-bootstrap` 基座不再包含任何插件实现代码。

### 迁移前后对比

```
迁移前                               迁移后
mcp-plugins/                        mcp/mcp-bootstrap/    ← 基座（纯管理逻辑）
├── McpPluginApplication.java       ├── McpPluginApplication.java
├── aggregator/AggregatorTools.java ├── manager/PluginManager.java
├── datetime/DateTimeTools.java     ├── manager/DynamicToolRegistry.java
├── dbquery/DbQueryTools.java       ├── config/McpServerConfig.java
├── dbwrite/DbWriteTools.java       └── controller/PluginManageController.java
├── file/FileTools.java
├── httpclient/HttpTools.java       mcp/mcp-plugins/        ← 插件源码目录
├── knowledge/KnowledgeTools.java   ├── plugin-datetime/   (每个独立 JAR)
├── notification/NotificationTools.java ├── plugin-knowledge/
├── contact/ContactTools.java       ├── plugin-dbquery/
└── docgen/DocGenTools.java         ├── plugin-dbwrite/
                                    ├── plugin-file/
                                    ├── plugin-httpclient/
                                    ├── plugin-notification/
                                    ├── plugin-contact/
                                    ├── plugin-docgen/
                                    └── plugin-aggregator/
```

### 插件 JAR 结构（以 plugin-datetime 为例）

每个插件子模块打包为独立 JAR，目录结构：

```
mcp/plugin-datetime/
├── pom.xml                           # 依赖 mcp-plugin-api
└── src/main/
    ├── java/com/ailite/mcp/plugin/datetime/
    │   ├── DateTimePlugin.java        # 实现 McpPlugin 接口
    │   └── DateTimeTools.java         # 纯工具逻辑（无 Spring 注解）
    └── resources/
        └── META-INF/services/
            └── com.ailite.mcp.plugin.api.McpPlugin  # SPI 文件
```

### 实现示例

```java
// DateTimePlugin.java — 实现 McpPlugin SPI 接口，不再使用 @Component/@Tool
public class DateTimePlugin implements McpPlugin {
    @Override public String getId() { return "datetime"; }
    @Override public String getName() { return "日期时间插件"; }
    @Override public String getVersion() { return "1.0.0"; }
    @Override public void init(Map<String, String> config) { }
    @Override public void destroy() { }

    @Override
    public List<PluginToolDef> getTools() {
        DateTimeTools impl = new DateTimeTools();  // 纯 POJO，无 Spring
        return List.of(
            new PluginToolDef("datetime_now", "获取当前日期时间",
                JsonSchema.of(type("object").properties(
                    entry("timezone", Map.of("type", "string"))
                ).required(List.of())),
                args -> impl.getNow((String) args.get("timezone"))),
            new PluginToolDef("datetime_calc", "日期加减计算",
                JsonSchema.of(...), args -> impl.calc(...)),
            new PluginToolDef("datetime_diff", "日期差值计算",
                JsonSchema.of(...), args -> impl.diff(...))
        );
    }
}
```

```java
// DateTimeTools.java — 纯业务逻辑 POJO，无 Spring 注解依赖
public class DateTimeTools {
    public Map<String, Object> getNow(String timezone) { /* 同现有逻辑 */ }
    public Map<String, String> calc(Integer days, Integer months, String format) { /* 同现有逻辑 */ }
    public Map<String, Object> diff(String startDate, String endDate, String unit) { /* 同现有逻辑 */ }
}
```

```java
// SPI 文件 META-INF/services/com.ailite.mcp.plugin.api.McpPlugin
com.ailite.mcp.plugin.datetime.DateTimePlugin
```

## 变更清单

### 新增模块

| 模块 | 类型 | 说明 |
|------|------|------|
| `mcp-plugin-api` | 新增 | SPI 接口模块（~50 行），McpPlugin / PluginToolDef / ToolInvoker / JsonSchema，零依赖 |
| `mcp-plugins/plugin-datetime` | 新增 | 日期时间插件 JAR |
| `mcp-plugins/plugin-knowledge` | 新增 | 知识库插件 JAR |
| `mcp-plugins/plugin-dbquery` | 新增 | 数据库查询插件 JAR |
| `mcp-plugins/plugin-dbwrite` | 新增 | 数据库写入插件 JAR |
| `mcp-plugins/plugin-file` | 新增 | 文件操作插件 JAR |
| `mcp-plugins/plugin-httpclient` | 新增 | HTTP 请求插件 JAR |
| `mcp-plugins/plugin-notification` | 新增 | 通知发送插件 JAR |
| `mcp-plugins/plugin-contact` | 新增 | 联系人插件 JAR |
| `mcp-plugins/plugin-docgen` | 新增 | 文档生成插件 JAR |
| `mcp-plugins/plugin-aggregator` | 新增 | 聚合计算插件 JAR |

### 改造模块

| 模块 | 改动 |
|------|------|
| `mcp/mcp-bootstrap`（基座） | 移除全部 10 个 @Tool 插件实现代码；新增 PluginManager / DynamicToolRegistry / McpServerConfig / PluginManageController；移除 Spring AI 自动配置，手动创建 McpServer |

### 删除

| 文件 | 说明 |
|------|------|
| `mcp-plugins/.../datetime/` | 移入 `mcp/mcp-plugins/plugin-datetime/` |
| `mcp-plugins/.../knowledge/` | 移入 `mcp/mcp-plugins/plugin-knowledge/` |
| `mcp-plugins/.../dbquery/` | 移入 `mcp/mcp-plugins/plugin-dbquery/` |
| `mcp-plugins/.../dbwrite/` | 移入 `mcp/mcp-plugins/plugin-dbwrite/` |
| `mcp-plugins/.../file/` | 移入 `mcp/mcp-plugins/plugin-file/` |
| `mcp-plugins/.../httpclient/` | 移入 `mcp/mcp-plugins/plugin-httpclient/` |
| `mcp-plugins/.../notification/` | 移入 `mcp/mcp-plugins/plugin-notification/` |
| `mcp-plugins/.../contact/` | 移入 `mcp/mcp-plugins/plugin-contact/` |
| `mcp-plugins/.../docgen/` | 移入 `mcp/mcp-plugins/plugin-docgen/` |
| `mcp-plugins/.../aggregator/` | 移入 `mcp/mcp-plugins/plugin-aggregator/` |
| `mcp-plugins/.../base/McpPluginValidator.java` | 移除（各插件自验证） |
| `mcp-plugins/.../base/` | 移除（基座不再需要 base 包） |
