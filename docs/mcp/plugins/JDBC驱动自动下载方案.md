# JDBC 驱动自动下载方案

## 1. 问题背景

### 1.1 现状

`plugin-dbquery` 和 `plugin-dbwrite` 两个数据库插件依赖 JDBC 驱动来连接数据库，但当前存在以下问题：

- **plugin-dbwrite** 的业务逻辑已完整实现（`db_execute` 工具），但其 `init()` 方法中调用 `Class.forName(driverClass)` 会抛出 `ClassNotFoundException`，因为驱动 JAR 不在 classpath 上。`DriverManager.getConnection()` 也因没有已注册的驱动而失败。
- **plugin-dbquery** 目前仅为桩代码，`db_query` 工具恒返回 `"not implemented"`，同样面临驱动缺失问题。
- **两个插件的 pom.xml 均未声明任何 JDBC 驱动依赖**，也未被打包到 fat JAR 中。
- **jhost** 的 `PluginManager` 使用 `URLClassLoader(new URL[]{jarUrl}, McpPlugin.class.getClassLoader())` 加载插件，父 ClassLoader 中没有任何 JDBC 驱动。
- **jhost 的 pom.xml** 同样未声明任何 JDBC 驱动依赖。

### 1.2 矛盾

数据库插件需要将 JDBC 驱动 JAR 添加到 classpath 才能正常工作，但：

- 无法将驱动打包到插件 JAR 中（否则插件体积膨胀 10x+，且 Oracle 驱动有许可证限制）。
- 无法将驱动添加到 jhost 基础 classpath（否则部署时需要预装所有驱动，且版本更新需要重启 jhost）。
- 不同插件实例可能需要不同版本的驱动。

### 1.3 目标

设计一套机制，在用户安装数据库插件时，由 jhost 根据 `driver_class` 配置自动从 Maven Central 下载对应的 JDBC 驱动 JAR，将其加载到插件的 ClassLoader 中，使 `Class.forName()` 和 `DriverManager.getConnection()` 正常运行。

---

## 2. 方案概述

### 2.1 核心思路

在 jhost 中新增以下组件：

1. **DriverRegistry**：静态映射表，将 JDBC 驱动类全限定名映射到 Maven 坐标（groupId:artifactId:version）。
2. **MavenCentralDownloader**：利用 Java 标准 HTTP Client 从 Maven Central 下载 JAR，缓存到本地磁盘。
3. **驱动缓存**：下载的驱动 JAR 存储在 `{plugin.store-dir}/drivers/` 目录，全局共享。

在 `PluginManager.install()` 流程中插入驱动下载步骤：读取 config 中的 `driver_class`，查表获取 Maven 坐标，下载 JAR 到缓存目录，最后将驱动 JAR 路径一并传入 `URLClassLoader`。

### 2.2 多源下载链（全隔离私网支持）

驱动 JAR 的获取按优先级依次尝试以下来源：

```
1. 本地缓存              → {plugin.store-dir}/drivers/
2. 内置 Bundled 驱动     → jhost classpath: bundled-drivers/  (开源驱动预打包)
3. 后端 Driver Proxy     → GET /api/mcp/drivers/{artifact}/download
4. 企业内网 Maven 镜像   → plugin.driver.maven-mirror (Nexus/Artifactory)
5. Maven Central         → repo1.maven.org (公网，私网环境不可达)
```

配置可禁用不需要的来源（如私网环境关闭 Maven Central，纯内网用后端 Proxy）。

### 2.3 关键设计决策

| 决策 | 选项 | 选择 |
|------|------|------|
| 驱动 JAR 的加载方式 | 放入插件 URLClassLoader vs 放入系统 ClassLoader | **放入插件 URLClassLoader**，隔离性更好 |
| 下载时机 | 安装时 vs 首次调用时 | **安装时下载**，失败时给出警告但不阻止安装 |
| 缓存策略 | 每次检查 vs 永久缓存 | **永久缓存**（版本固定），用文件名标识版本 |
| 版本管理 | 硬编码 vs 可配置 | **DriverRegistry 提供默认版本**，config 可覆盖 |
| 私网环境 | 手动拷贝 vs 后端代理 vs 内置打包 | **三层策略组合**：开源驱动内置 + 后端管理端上传 + Maven 镜像配置 |
| 下载源优先级 | 固定 vs 可配置 | **可配置下载链**，按优先级依次尝试，支持启停特定源 |

---

## 3. 架构设计

### 3.1 组件关系

```
┌─────────────────────────────────────────────────────────────────────────┐
│                        jhost (mcp-jhost)                               │
│                                                                         │
│  ┌──────────────────────────────────────────────────┐                  │
│  │           PluginManager                           │                  │
│  │                                                  │                  │
│  │  install(jarPath, config)                        │                  │
│  │    │                                             │                  │
│  │    ├─ 1. 复制 JAR 到持久化目录                    │                  │
│  │    ├─ 2. 读取 plugin.json                        │                  │
│  │    ├─ 3. 检查 config.driver_class                │                  │
│  │    │     └─→ DriverRegistry.lookup(class)        │                  │
│  │    │           └─→ MavenArtifact                 │                  │
│  │    ├─ 4. DriverResolver.resolve(artifact)        │                  │
│  │    │     ├─ 4a. 本地缓存命中 ? → return          │                  │
│  │    │     ├─ 4b. Bundled 驱动 ?   → 解包+缓存     │                  │
│  │    │     ├─ 4c. 后端 Proxy 可达 ? → HTTP 下载     │                  │
│  │    │     ├─ 4d. Maven 镜像配置 ? → HTTP 下载      │                  │
│  │    │     └─ 4e. Maven Central   → HTTP 下载      │                  │
│  │    │     └─→ 缓存目录中的 driver.jar              │                  │
│  │    ├─ 5. 构建 URLClassLoader(plugin.jar,         │                  │
│  │    │         driver1.jar, driver2.jar, ...)      │                  │
│  │    ├─ 6. ServiceLoader 加载 McpPlugin            │                  │
│  │    ├─ 7. plugin.init(config)                     │                  │
│  │    └─ 8. 注册 @Tool 方法                         │                  │
│  │                                                  │                  │
│  └──────────────────────────────────────────────────┘                  │
│                                                                         │
│  ┌──────────────────┐  ┌──────────────────────────────┐                │
│  │  DriverRegistry   │  │  DriverResolver               │                │
│  │  (static map)     │  │  (multi-source downloader)    │                │
│  │                   │  │                               │                │
│  │  driver_class →   │  │  1. LocalCacheResolver        │                │
│  │  MavenArtifact    │  │  2. BundledDriverResolver     │                │
│  └──────────────────┘  │  3. BackendProxyResolver       │                │
│                        │  4. MavenMirrorResolver        │                │
│                        │  5. MavenCentralResolver       │                │
│                        └──────────────────────────────┘                │
│                                                                         │
│  ┌──────────────────────────────────────────┐                          │
│  │            DriverCache                    │                          │
│  │  {plugin.store-dir}/drivers/              │                          │
│  │    mysql-connector-j-8.0.33.jar           │                          │
│  │    postgresql-42.7.1.jar                  │                          │
│  └──────────────────────────────────────────┘                          │
│                                                                         │
│  ┌──────────────────────────────────────────┐                          │
│  │            Bundled Drivers                │                          │
│  │  jhost classpath: bundled-drivers/        │                          │
│  │    sqlite-jdbc-3.45.1.0.jar (内置)         │                          │
│  │    h2-2.2.224.jar (内置)                   │                          │
│  └──────────────────────────────────────────┘                          │
└─────────────────────────────────────────────────────────────────────────┘
                                                                        │
              ┌──────────────┬──────────────┬────────────────┐
              │              │              │                │
              ▼              ▼              ▼                ▼
   ┌──────────────┐ ┌──────────────┐ ┌──────────────┐ ┌──────────────┐
   │  后端 API     │ │  企业 Maven  │ │  Maven       │ │  管理端上传  │
   │  Driver Proxy │ │  镜像/Nexus  │ │  Central     │ │  (后台管理)  │
   │  /api/mcp/   │ │              │ │ (不可达)     │ │              │
   │  drivers/    │ │              │ │              │ │              │
   └──────────────┘ └──────────────┘ └──────────────┘ └──────────────┘
```

### 3.2 类加载层次

```
┌─────────────────────────────────────────┐
│        App ClassLoader                    │
│  (jhost 启动类路径)                       │
│  - spring-boot 自身依赖                   │
│  - spring-ai 依赖                        │
│  - jplugin-common (McpPlugin SPI)       │
│  - 不包含任何 JDBC 驱动                    │
└────────────────┬────────────────────────┘
                 │ parent
                 ▼
┌─────────────────────────────────────────┐
│    Plugin URLClassLoader                 │
│  (每个插件实例独享)                       │
│                                         │
│  URL[] = [                              │
│    plugin-a.jar,                        │
│    drivers/mysql-connector-j-8.0.33.jar,│
│    drivers/postgresql-42.7.1.jar        │
│  ]                                      │
│                                         │
│  McpPlugin SPI 实现 → plugin init()     │
│  Class.forName(driverClass) → 找到驱动   │
│  DriverManager.getConnection() → 正常   │
└─────────────────────────────────────────┘
```

`DriverManager` 是 JDK 内部类，使用调用者的 ClassLoader 来加载驱动。驱动 JAR 在 Plugin URLClassLoader 中，`Class.forName()` 和 `DriverManager.getConnection()` 都是从插件的 ClassLoader 调用的，因此可以正常找到驱动。

---

## 4. 详细设计

### 4.1 MavenArtifact — Maven 坐标值对象

```java
package com.ailite.mcp.plugin.manager.driver;

/**
 * Maven 坐标值对象。
 */
public record MavenArtifact(
    String groupId,
    String artifactId,
    String version
) {
    /** 构造 Maven Central 的 JAR 下载 URL */
    public String toMavenCentralUrl() {
        String groupPath = groupId.replace('.', '/');
        return String.format("https://repo1.maven.org/maven2/%s/%s/%s/%s-%s.jar",
            groupPath, artifactId, version, artifactId, version);
    }

    /** 生成缓存文件名：{groupId}.{artifactId}-{version}.jar */
    public String toCacheFileName() {
        return groupId + "." + artifactId + "-" + version + ".jar";
    }
}
```

### 4.2 DriverRegistry — 驱动注册表

```java
package com.ailite.mcp.plugin.manager.driver;

/**
 * JDBC 驱动注册表。
 * 将驱动类名映射到 Maven Central 上的 JAR 坐标。
 * 支持通过 config 中的 driver_version 覆盖默认版本。
 */
public class DriverRegistry {

    private static final Map<String, MavenArtifact> REGISTRY = new LinkedHashMap<>();

    static {
        REGISTRY.put("com.mysql.cj.jdbc.Driver",
            new MavenArtifact("com.mysql", "mysql-connector-j", "8.0.33"));
        REGISTRY.put("org.postgresql.Driver",
            new MavenArtifact("org.postgresql", "postgresql", "42.7.1"));
        REGISTRY.put("oracle.jdbc.OracleDriver",
            new MavenArtifact("com.oracle.database.jdbc", "ojdbc11", "23.3.0.23.09"));
        REGISTRY.put("com.microsoft.sqlserver.jdbc.SQLServerDriver",
            new MavenArtifact("com.microsoft.sqlserver", "mssql-jdbc", "12.6.1.jre11"));
        REGISTRY.put("org.sqlite.JDBC",
            new MavenArtifact("org.xerial", "sqlite-jdbc", "3.45.1.0"));
        REGISTRY.put("org.h2.Driver",
            new MavenArtifact("com.h2database", "h2", "2.2.224"));
    }

    public static MavenArtifact lookup(String driverClass) {
        return REGISTRY.get(driverClass);
    }

    /** 支持 user config 中的 driver_version 覆盖默认版本 */
    public static MavenArtifact resolve(String driverClass, String versionOverride) {
        MavenArtifact base = lookup(driverClass);
        if (base == null) return null;
        if (versionOverride != null && !versionOverride.isBlank()) {
            return new MavenArtifact(base.groupId(), base.artifactId(), versionOverride);
        }
        return base;
    }
}
```

### 4.3 DriverResolver — 多源驱动解析器

取代单一的 MavenCentralDownloader，改为多源驱动解析器。按优先级依次尝试，命中即返回：

```java
public class DriverResolver {

    private final List<DriverSource> sources;

    public DriverResolver(Path cacheDir, String backendBaseUrl, String mavenMirror) {
        this.sources = List.of(
            new LocalCacheSource(cacheDir),           // 1. 本地缓存
            new BundledDriverSource(),                 // 2. JAR 内置驱动
            new BackendProxySource(backendBaseUrl),    // 3. 后端 Driver Proxy
            new MavenMirrorSource(mavenMirror),        // 4. 企业 Maven 镜像
            new MavenCentralSource()                   // 5. Maven Central（可禁用）
        );
    }

    public Path resolve(MavenArtifact artifact) {
        for (DriverSource source : sources) {
            if (!source.isEnabled()) continue;
            Optional<Path> result = source.download(artifact);
            if (result.isPresent()) {
                // 复制到缓存目录（如果不是已经在缓存中）
                return cacheResult(result.get(), artifact);
            }
        }
        throw new DriverDownloadException("所有驱动源均无法下载: " + artifact);
    }
}
```

每个 DriverSource 实现独立策略：

| 数据源 | 实现类 | 策略说明 |
|--------|--------|---------|
| 本地缓存 | `LocalCacheSource` | 检查 `{store-dir}/drivers/{cacheFileName}` 是否存在且非空 |
| 内置驱动 | `BundledDriverSource` | 从 jhost classpath 的 `bundled-drivers/` 目录解压预置的开源驱动 |
| 后端代理 | `BackendProxySource` | 从后端 API `/api/mcp/drivers/{group}/{artifact}/{version}/download` 下载 |
| Maven 镜像 | `MavenMirrorSource` | 从配置的 Maven 镜像地址下载（如 Nexus） |
| Maven Central | `MavenCentralSource` | 从 `repo1.maven.org` 下载（私网可禁用） |

### 4.4 PluginManager 变更

#### 修改 `install()` 方法

在构建 URLClassLoader 之前插入驱动下载步骤：

```java
public synchronized PluginInfo install(Path jarPath, Map<String, String> config) {
    // ... 步骤 1-2: 复制 JAR、读取元数据 ...

    // ==== 新增: JDBC 驱动自动下载 ====
    List<Path> driverJars = resolveDriverJars(config);

    // 构建 URL 数组：插件 JAR + 驱动 JAR
    List<URL> urls = new ArrayList<>();
    urls.add(storedJar.toUri().toURL());
    for (Path driverJar : driverJars) {
        urls.add(driverJar.toUri().toURL());
    }

    cl = new URLClassLoader(urls.toArray(new URL[0]),
            McpPlugin.class.getClassLoader());

    // ... 后续逻辑不变 ...
}
```

#### 新增 `resolveDriverJars()` 方法

```java
private List<Path> resolveDriverJars(Map<String, String> config) {
    String driverClass = config.get("driver_class");
    if (driverClass == null || driverClass.isBlank()) return List.of();

    String versionOverride = config.get("driver_version");
    MavenArtifact artifact = DriverRegistry.resolve(driverClass, versionOverride);
    if (artifact == null) {
        log.warn("未知的 JDBC 驱动类: driver_class={}", driverClass);
        return List.of();
    }

    try {
        Path driverJar = driverDownloader.download(artifact);
        return List.of(driverJar);
    } catch (DriverDownloadException e) {
        log.warn("JDBC 驱动下载失败，插件仍可安装但数据库功能不可用: {}", e.getMessage());
        return List.of();
    }
}
```

`registerInstance()` 同理，在创建第二个 URLClassLoader 的位置也需要加入驱动 JAR 路径。

### 4.5 DbQueryPlugin 完整实现

当前 `db_query` 工具是桩代码，需要完整实现 SQL 查询逻辑：

**主要变更：**
- **新增字段**：`jdbcUrl`, `username`, `password`（同 dbwrite）
- **实现 `init(config)`**：从 config 读取数据库连接参数，尝试 `Class.forName(driverClass)`（驱动由 PluginManager 预先加载到 ClassLoader）
- **实现 `getConnection()`**：`DriverManager.getConnection(jdbcUrl, username, password)`
- **实现 `db_query` 工具**：
  1. 验证 SQL 以 SELECT 开头
  2. 支持 `maxRows`（`Statement.setMaxRows()`）和 `timeout`（`Statement.setQueryTimeout()`）
  3. 执行查询，提取列名和行数据
  4. 返回结构化的查询结果 (`columns`, `rows`, `rowCount`)
- **`getConfigSchema()`**：补齐驱动选项，与 dbwrite 保持一致（6 种数据库）

---

## 5. 支持数据库列表

| 数据库 | 驱动类 | groupId | artifactId | 默认版本 | 许可证 |
|--------|--------|---------|------------|---------|--------|
| MySQL | `com.mysql.cj.jdbc.Driver` | com.mysql | mysql-connector-j | 8.0.33 | GPLv2 |
| PostgreSQL | `org.postgresql.Driver` | org.postgresql | postgresql | 42.7.1 | BSD-2 |
| Oracle | `oracle.jdbc.OracleDriver` | com.oracle.database.jdbc | ojdbc11 | 23.3.0.23.09 | Oracle Free Use |
| SQL Server | `com.microsoft.sqlserver.jdbc.SQLServerDriver` | com.microsoft.sqlserver | mssql-jdbc | 12.6.1.jre11 | MIT |
| SQLite | `org.sqlite.JDBC` | org.xerial | sqlite-jdbc | 3.45.1.0 | Apache2 |
| H2 | `org.h2.Driver` | com.h2database | h2 | 2.2.224 | MPL 2.0 |

**版本选择原则**：优先使用主流最新稳定版，兼容 JDK 17（jhost 运行环境）。

**版本覆盖**：用户可在插件配置中传入可选的 `driver_version` 字段覆盖默认版本，例如：

```json
{
  "jdbc_url": "jdbc:mysql://host:3306/db",
  "username": "root",
  "password": "xxx",
  "driver_class": "com.mysql.cj.jdbc.Driver",
  "driver_version": "8.0.36"
}
```

---

## 6. 安装流程

### 完整安装序列

```
用户通过管理端安装 dbwrite 插件
         │
         ▼
后端 (api)
  1. 记录 mcp_plugin 记录
  2. POST /api/plugins/install-by-key → jhost
     body: {pluginKey, config: {driver_class, jdbc_url, ...}}
         │
         ▼
jhost PluginManager.install(jarPath, config)
  ├─ A. 复制 JAR 到持久化目录
  ├─ B. 读取 plugin.json
  ├─ C. resolveDriverJars(config)  ← 新增
  │    ├─ config.driver_class = "com.mysql.cj.jdbc.Driver"
  │    ├─ DriverRegistry.lookup() → MavenArtifact("com.mysql", "mysql-connector-j", "8.0.33")
  │    ├─ driverCacheDir/exists? → no
  │    ├─ MavenCentralDownloader.download()
  │    │   ├─ GET https://repo1.maven.org/maven2/com/mysql/mysql-connector-j/8.0.33/...
  │    │   └─ 保存到 drivers/com.mysql.mysql-connector-j-8.0.33.jar
  │    └─ return [driverPath]
  ├─ D. URLClassLoader(plugin.jar, driver.jar, ...)
  ├─ E. ServiceLoader → McpPlugin
  ├─ F. plugin.init(config) → Class.forName() 成功
  ├─ G. 注册 @Tool
  └─ H. 保存 config sidecar
```

### 重启恢复流程

```
jhost 重启
  └─ PluginManager.loadInstalledPlugins()
       ├─ 扫描 *.jar + 读取 *.config.json（含 driver_class）
       └─ 对每个 JAR 调用 install(jar, config)
            └─ resolveDriverJars(config) → 缓存命中 → 无需下载
```

---

## 7. 全隔离私网环境部署方案

### 7.1 三层策略

```
┌────────────────────────────────────────────────────────────────┐
│  全隔离私网环境 JDBC 驱动部署策略                               │
│                                                                │
│  第一层：内置 Bundle（零配置）                                  │
│  ├─ 作用：最常用的开源驱动直接打包在 jhost 中                  │
│  ├─ 覆盖：SQLite、H2、MySQL、PostgreSQL                        │
│  ├─ 优点：零网络依赖，开箱即用                                 │
│  └─ 局限：许可证限制（Oracle/SQL Server 不可内置分发）          │
│                                                                │
│  第二层：后端 Driver Proxy（管理端上传，自动分发）              │
│  ├─ 作用：管理员通过管理端上传驱动 JAR，jhost 从后端下载       │
│  ├─ 覆盖：所有驱动（含 Oracle、SQL Server）                    │
│  ├─ 优点：一次上传，所有 jhost 节点自动获取；版本可控          │
│  └─ 流程：管理页面上传 → 后端存储 → jhost 安装时下载           │
│                                                                │
│  第三层：企业 Maven 镜像（已有基础设施复用）                   │
│  ├─ 作用：对接企业已有 Nexus/Artifactory 仓库                  │
│  ├─ 覆盖：所有 Maven Central 可获取的驱动                      │
│  ├─ 优点：复用现有基础设施；版本管理统一                       │
│  └─ 配置：plugin.driver.maven-mirror 指向内网仓库              │
│                                                                │
│  兜底：手动拷贝（万能方案）                                     │
│  └─ 直接将驱动 JAR 放入 {store-dir}/drivers/ 目录             │
└────────────────────────────────────────────────────────────────┘
```

### 7.2 后端 Driver Management API

新增后端 API，支持管理员上传和管理驱动 JAR：

```yaml
# 后端 API 端点
POST   /api/mcp/drivers/upload                    # 上传驱动 JAR
GET    /api/mcp/drivers                            # 列出已上传驱动
DELETE /api/mcp/drivers/{id}                       # 删除驱动
GET    /api/mcp/drivers/{group}/{artifact}/{version}/download  # jhost 下载
```

**后端存储策略**：驱动 JAR 存放到已有的存储服务（与插件 JAR 共用），保持架构一致性。

**管理端 UI**：在插件市场的系统设置页面增加「JDBC 驱动管理」入口：

```
┌──────────────────────────────────────────────┐
│  JDBC 驱动管理                       (+) 上传 │
├──────────────────────────────────────────────┤
│ ✅ MySQL     8.0.33    2.4 MB   2026-06-01   │
│ ✅ PostgreSQL 42.7.1   1.1 MB   2026-06-01   │
│ ⚠️  Oracle    未上传                          │
│ ⚠️  SQL Server 未上传                         │
│ ✅ SQLite    3.45.1.0  0.7 MB   (内置)       │
│ ✅ H2        2.2.224   2.3 MB   (内置)       │
└──────────────────────────────────────────────┘
```

### 7.3 推荐部署配置

#### 场景 A：全隔离私网（无任何公网访问）

```yaml
# jhost application.yml
plugin:
  driver:
    # 关闭 Maven Central（公网不可达）
    source-maven-central: false
    # 开启后端代理（管理端上传驱动）
    source-backend-proxy: true
    backend-base-url: http://backend:8080
    # 可选：企业内网 Maven 镜像
    maven-mirror: http://nexus.example.com/repository/maven-public
```

**部署步骤**：
1. 管理端上传 Oracle 和 SQL Server 驱动 JAR（如有需要）
2. SQLite / H2 / MySQL / PostgreSQL 驱动内置在 jhost 中，无需额外操作
3. 安装数据库插件时自动从内置或后端获取驱动

#### 场景 B：受限公网（可访问内网 Maven 镜像）

```yaml
plugin:
  driver:
    source-maven-central: false
    source-maven-mirror: true
    maven-mirror: http://nexus.example.com/repository/maven-public
```

#### 场景 C：标准部署（可访问公网）

```yaml
plugin:
  driver:
    source-maven-central: true     # 默认开启
    source-backend-proxy: false    # 无需后端代理
```

### 7.4 内置 Bundle 驱动选择

| 数据库 | 是否内置 | 原因 |
|--------|---------|------|
| SQLite | ✅ 内置 | Apache 2.0 许可证，~0.7MB，零配置常用 |
| H2 | ✅ 内置 | MPL 2.0 许可证，~2.3MB，测试/开发常用 |
| MySQL | ✅ 内置 | GPLv2 许可证，~2.4MB，最常用数据库 |
| PostgreSQL | ✅ 内置 | BSD-2 许可证，~1.1MB，最常用数据库 |
| Oracle | ❌ 不内置 | 许可证限制，需管理端上传 |
| SQL Server | ❌ 不内置 | 许可证限制，需管理端上传 |

### 7.5 错误处理

| 错误场景 | 处理方式 | 对插件的影响 |
|---------|---------|-------------|
| `driver_class` 不在 DriverRegistry 中 | log.warn，返回空列表 | 插件可安装，数据库工具执行时报 SQLException |
| 所有驱动源均不可达 | log.warn，返回空列表 | 同上 |
| 下载的 JAR 文件损坏 | log.warn，返回空列表 | 同上 |

**核心原则**：驱动下载失败 **不阻止插件安装**。管理员可以看到插件已安装但数据库工具不可用的状态。

---

## 8. 配置项

```yaml
# jhost application.yml
plugin:
  driver:
    # 驱动源开关
    source-local-cache: true       # 本地缓存
    source-bundled: true           # JAR 内置驱动
    source-backend-proxy: false    # 后端 Driver Proxy
    source-maven-mirror: false     # 企业 Maven 镜像
    source-maven-central: true     # Maven Central（私网请关闭）
    
    # 后端代理配置（私网环境）
    backend-base-url: http://localhost:8080
    
    # Maven 镜像配置
    maven-mirror: https://mirrors.aliyun.com/maven2
    download-timeout: 30s
```

---

## 9. 涉及的文件清单

### 新增文件 (7)

| 文件路径 | 说明 |
|---------|------|
| `mcp-jhost/src/main/java/com/ailite/mcp/plugin/manager/driver/MavenArtifact.java` | Maven 坐标值对象 |
| `mcp-jhost/src/main/java/com/ailite/mcp/plugin/manager/driver/DriverRegistry.java` | JDBC 驱动注册表（6 种） |
| `mcp-jhost/src/main/java/com/ailite/mcp/plugin/manager/driver/DriverResolver.java` | 多源驱动解析器（下载链编排） |
| `mcp-jhost/src/main/java/com/ailite/mcp/plugin/manager/driver/DriverDownloadException.java` | 驱动下载异常类 |
| `mcp-jhost/src/main/java/com/ailite/mcp/plugin/manager/driver/source/DriverSource.java` | 驱动源接口 |
| `mcp-jhost/src/main/java/com/ailite/mcp/plugin/manager/driver/source/*.java` | 各驱动源实现（LocalCache/Bundled/BackendProxy/MavenMirror/MavenCentral） |
| `api/src/main/java/com/ailite/controller/McpDriverController.java` | 后端驱动管理 API |
| `api/src/main/java/com/ailite/service/McpDriverService.java` | 后端驱动管理服务 |

### 修改文件 (4)

| 文件路径 | 修改内容 |
|---------|---------|
| `mcp-jhost/src/main/java/com/ailite/mcp/plugin/manager/PluginManager.java` | 新增 `resolveDriverJars()`；修改 `install()` 和 `registerInstance()` 以包含驱动 JAR 到 URLClassLoader；新增 `DriverResolver` 字段 |
| `mcp-jplugins/jplugins/plugin-dbquery/src/main/java/com/ailite/mcp/plugin/dbquery/DbQueryPlugin.java` | 完整实现：`init()`、`getConnection()`、`db_query` SELECT 查询逻辑 |
| `mcp-jhost/src/main/resources/application.yml` | 新增 `plugin.driver.*` 配置项 |
| `api/src/main/resources/application.yml` | 新增驱动文件存储路径配置 |

### Bundled 驱动（内置于 jhost）

在 jhost 构建时（pom.xml 或 Dockerfile）预下载开源驱动 JAR 并打包到 classpath：

```xml
<!-- jhost pom.xml：新增 bundled-drivers 资源目录 -->
<build>
  <resources>
    <resource>
      <directory>bundled-drivers</directory>
    </resource>
  </resources>
</build>
```

`bundled-drivers/` 目录存放预下载的驱动 JAR，jhost 启动时自动解压到缓存目录。

---

## 10. 验证要点

| 测试项 | 说明 |
|-------|------|
| DriverRegistry 查找 | 所有 6 个已知驱动类返回非空 MavenArtifact；未知类返回 null |
| MavenArtifact URL | `toMavenCentralUrl()` 和 `toCacheFileName()` 格式正确 |
| Maven Central 下载 | 测试下载 MySQL 驱动 JAR 成功 |
| 缓存命中 | 第二次下载返回缓存路径 |
| 类加载验证 | 驱动 JAR 加入 URLClassLoader 后，`Class.forName()` 可加载驱动 |
| 网络不可达 | 插件安装成功但驱动缺失，工具调用时报 SQLException |
| 真实连接 | 使用 MySQL/PostgreSQL 验证完整连接链路 |
| 重启恢复 | jhost 重启后自动加载插件，驱动缓存命中 |
