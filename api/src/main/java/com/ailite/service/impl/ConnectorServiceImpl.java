package com.ailite.service.impl;

import com.ailite.common.exception.BusinessException;
import com.ailite.mapper.EcConnectorMapper;
import com.ailite.model.entity.EcConnector;
import com.ailite.service.ConnectorService;
import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import javax.naming.Context;
import javax.naming.directory.DirContext;
import javax.naming.directory.InitialDirContext;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.time.LocalDateTime;
import java.util.Hashtable;
import java.util.Map;
import java.net.HttpURLConnection;
import java.net.URL;

@Slf4j
@Service
@RequiredArgsConstructor
public class ConnectorServiceImpl extends ServiceImpl<EcConnectorMapper, EcConnector> implements ConnectorService {

    private final EcConnectorMapper connectorMapper;
    private final ObjectMapper objectMapper;

    @Override
    public IPage<EcConnector> getList(Long userId, Page<EcConnector> page) {
        LambdaQueryWrapper<EcConnector> wrapper = new LambdaQueryWrapper<>();
        if (userId != null) {
            wrapper.eq(EcConnector::getCreatorId, userId);
        }
        wrapper.orderByDesc(EcConnector::getCreatedAt);
        return connectorMapper.selectPage(page, wrapper);
    }

    @Override
    public EcConnector create(EcConnector connector, Long userId) {
        connector.setCreatorId(userId);
        connector.setStatus("disconnected");
        connector.setSyncStatus("");
        connectorMapper.insert(connector);
        log.info("创建连接器: {} (类型: {})", connector.getName(), connector.getType());
        return connector;
    }

    @Override
    public EcConnector update(Long id, EcConnector connector) {
        EcConnector existing = connectorMapper.selectById(id);
        if (existing == null) {
            throw new BusinessException(com.ailite.common.ResultCode.NOT_FOUND, "connector.notFound");
        }
        if (connector.getName() != null) {
            existing.setName(connector.getName());
        }
        if (connector.getDescription() != null) {
            existing.setDescription(connector.getDescription());
        }
        if (connector.getConfig() != null) {
            existing.setConfig(connector.getConfig());
            // 配置更新后重置状态
            existing.setStatus("disconnected");
            existing.setSyncStatus("");
        }
        if (connector.getStatus() != null) {
            existing.setStatus(connector.getStatus());
        }
        connectorMapper.updateById(existing);
        log.info("更新连接器: {}", existing.getName());
        return existing;
    }

    @Override
    public void delete(Long id) {
        EcConnector connector = connectorMapper.selectById(id);
        if (connector == null) {
            throw new BusinessException(com.ailite.common.ResultCode.NOT_FOUND, "connector.notFound");
        }
        connectorMapper.deleteById(id);
        log.info("删除连接器: {}", connector.getName());
    }

    @Override
    public EcConnector getDetail(Long id) {
        EcConnector connector = connectorMapper.selectById(id);
        if (connector == null) {
            throw new BusinessException(com.ailite.common.ResultCode.NOT_FOUND, "connector.notFound");
        }
        return connector;
    }

    @Override
    public EcConnector testConnection(Long id) {
        EcConnector connector = connectorMapper.selectById(id);
        if (connector == null) {
            throw new BusinessException(com.ailite.common.ResultCode.NOT_FOUND, "connector.notFound");
        }

        Map<String, Object> config = parseConfig(connector.getConfig());
        String type = connector.getType();

        try {
            boolean success = doTestConnection(type, config);
            connector.setStatus(success ? "connected" : "error");
            log.info("连接器 {} 测试结果: {}", connector.getName(), success ? "成功" : "失败");
        } catch (Exception e) {
            log.error("连接器 {} 测试失败: {}", connector.getName(), e.getMessage());
            connector.setStatus("error");
        }

        connectorMapper.updateById(connector);
        return connector;
    }

    @Override
    public EcConnector syncData(Long id) {
        EcConnector connector = connectorMapper.selectById(id);
        if (connector == null) {
            throw new BusinessException(com.ailite.common.ResultCode.NOT_FOUND, "connector.notFound");
        }

        if (!"connected".equals(connector.getStatus())) {
            log.warn("连接器 {} 未连接，无法同步数据", connector.getName());
            throw new IllegalStateException("连接器未连接，请先测试连接");
        }

        Map<String, Object> config = parseConfig(connector.getConfig());
        String type = connector.getType();

        try {
            connector.setSyncStatus("syncing");
            connectorMapper.updateById(connector);

            doSyncData(type, config, connector);

            connector.setSyncStatus("synced");
            connector.setLastSyncTime(LocalDateTime.now());
            log.info("连接器 {} 数据同步完成", connector.getName());
        } catch (Exception e) {
            log.error("连接器 {} 数据同步失败: {}", connector.getName(), e.getMessage());
            connector.setSyncStatus("failed");
        }

        connectorMapper.updateById(connector);
        return connector;
    }

    /**
     * 解析配置JSON
     */
    private Map<String, Object> parseConfig(String configJson) {
        if (configJson == null || configJson.isEmpty()) {
            return Map.of();
        }
        try {
            return objectMapper.readValue(configJson, new TypeReference<Map<String, Object>>() {});
        } catch (Exception e) {
            log.warn("解析配置失败: {}", e.getMessage());
            return Map.of();
        }
    }

    /**
     * 根据类型执行实际的连接测试
     */
    private boolean doTestConnection(String type, Map<String, Object> config) {
        switch (type) {
            case "ldap":
                return testLdapConnection(config);
            case "database":
                return testDatabaseConnection(config);
            case "api":
                return testApiConnection(config);
            case "wechat":
                return testWechatConnection(config);
            case "dingtalk":
                return testDingtalkConnection(config);
            case "feishu":
                return testFeishuConnection(config);
            case "knowledge":
                return testKnowledgeConnection(config);
            default:
                log.warn("未知的连接器类型: {}", type);
                return false;
        }
    }

    /**
     * LDAP连接测试
     */
    private boolean testLdapConnection(Map<String, Object> config) {
        String serverUrl = getStringConfig(config, "serverUrl");
        String baseDN = getStringConfig(config, "baseDN");
        String bindDN = getStringConfig(config, "bindDN");
        String bindPassword = getStringConfig(config, "bindPassword");

        if (serverUrl == null || bindDN == null || bindPassword == null) {
            log.warn("LDAP配置不完整: serverUrl={}, bindDN={}", serverUrl, bindDN);
            return false;
        }

        Hashtable<String, String> env = new Hashtable<>();
        env.put(Context.INITIAL_CONTEXT_FACTORY, "com.sun.jndi.ldap.LdapCtxFactory");
        env.put(Context.PROVIDER_URL, serverUrl);
        env.put(Context.SECURITY_AUTHENTICATION, "simple");
        env.put(Context.SECURITY_PRINCIPAL, bindDN);
        env.put(Context.SECURITY_CREDENTIALS, bindPassword);
        env.put("com.sun.jndi.ldap.connect.timeout", "5000");

        DirContext ctx = null;
        try {
            ctx = new InitialDirContext(env);
            log.info("LDAP连接成功: {}", serverUrl);
            return true;
        } catch (Exception e) {
            log.error("LDAP连接失败: {}", e.getMessage());
            return false;
        } finally {
            if (ctx != null) {
                try {
                    ctx.close();
                } catch (Exception ignored) {}
            }
        }
    }

    /**
     * 数据库连接测试
     */
    private boolean testDatabaseConnection(Map<String, Object> config) {
        String host = getStringConfig(config, "host");
        Integer port = getIntConfig(config, "port");
        String database = getStringConfig(config, "database");
        String username = getStringConfig(config, "username");
        String password = getStringConfig(config, "password");
        String driver = getStringConfig(config, "driver", "mysql");

        if (host == null || database == null || username == null || password == null) {
            log.warn("数据库配置不完整: host={}, database={}", host, database);
            return false;
        }

        String url = buildDatabaseUrl(driver, host, port, database);
        String driverClass = getDriverClass(driver);

        try {
            Class.forName(driverClass);
            try (Connection conn = DriverManager.getConnection(url, username, password)) {
                log.info("数据库连接成功: {}", url);
                return conn.isValid(5);
            }
        } catch (ClassNotFoundException e) {
            log.error("数据库驱动未找到: {}", driverClass);
            return false;
        } catch (SQLException e) {
            log.error("数据库连接失败: {}", e.getMessage());
            return false;
        }
    }

    /**
     * API连接测试
     */
    private boolean testApiConnection(Map<String, Object> config) {
        String baseUrl = getStringConfig(config, "baseUrl");
        String apiKey = getStringConfig(config, "apiKey");
        Integer timeout = getIntConfig(config, "timeout", 30000);

        if (baseUrl == null) {
            log.warn("API配置不完整: baseUrl为空");
            return false;
        }

        try {
            URL url = new URL(baseUrl);
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(Math.min(timeout, 10000));
            conn.setReadTimeout(Math.min(timeout, 10000));

            if (apiKey != null && !apiKey.isEmpty()) {
                conn.setRequestProperty("Authorization", "Bearer " + apiKey);
            }

            int responseCode = conn.getResponseCode();
            conn.disconnect();

            // 200-399都认为是成功
            boolean success = responseCode >= 200 && responseCode < 400;
            log.info("API连接测试: {} 响应码: {}", baseUrl, responseCode);
            return success;
        } catch (Exception e) {
            log.error("API连接失败: {}", e.getMessage());
            return false;
        }
    }

    /**
     * 企业微信连接测试 - 调用gettoken接口验证
     */
    private boolean testWechatConnection(Map<String, Object> config) {
        String corpId = getStringConfig(config, "corpId");
        String secret = getStringConfig(config, "secret");

        if (corpId == null || secret == null) {
            log.warn("企业微信配置不完整: corpId为空");
            return false;
        }

        try {
            String url = "https://qyapi.weixin.qq.com/cgi-bin/gettoken?corpid=" + corpId + "&corpsecret=" + secret;
            HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(10000);

            int responseCode = conn.getResponseCode();
            conn.disconnect();

            log.info("企业微信API调用: 响应码 {}", responseCode);
            return responseCode == 200;
        } catch (Exception e) {
            log.error("企业微信连接测试失败: {}", e.getMessage());
            return false;
        }
    }

    /**
     * 钉钉连接测试 - 调用gettoken接口验证
     */
    private boolean testDingtalkConnection(Map<String, Object> config) {
        String appKey = getStringConfig(config, "appKey");
        String appSecret = getStringConfig(config, "appSecret");

        if (appKey == null || appSecret == null) {
            log.warn("钉钉配置不完整: appKey为空");
            return false;
        }

        try {
            String url = "https://oapi.dingtalk.com/gettoken?appkey=" + appKey + "&appsecret=" + appSecret;
            HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(10000);

            int responseCode = conn.getResponseCode();
            conn.disconnect();

            log.info("钉钉API调用: 响应码 {}", responseCode);
            return responseCode == 200;
        } catch (Exception e) {
            log.error("钉钉连接测试失败: {}", e.getMessage());
            return false;
        }
    }

    /**
     * 飞书连接测试 - 调用tenantAccessToken接口验证
     */
    private boolean testFeishuConnection(Map<String, Object> config) {
        String appId = getStringConfig(config, "appId");
        String appSecret = getStringConfig(config, "appSecret");

        if (appId == null || appSecret == null) {
            log.warn("飞书配置不完整: appId为空");
            return false;
        }

        try {
            String url = "https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal";
            HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
            conn.setRequestMethod("POST");
            conn.setRequestProperty("Content-Type", "application/json");
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(10000);
            conn.setDoOutput(true);

            String body = "{\"app_id\":\"" + appId + "\",\"app_secret\":\"" + appSecret + "\"}";
            conn.getOutputStream().write(body.getBytes());

            int responseCode = conn.getResponseCode();
            conn.disconnect();

            log.info("飞书API调用: 响应码 {}", responseCode);
            return responseCode == 200;
        } catch (Exception e) {
            log.error("飞书连接测试失败: {}", e.getMessage());
            return false;
        }
    }

    /**
     * 知识库连接测试
     */
    private boolean testKnowledgeConnection(Map<String, Object> config) {
        String baseUrl = getStringConfig(config, "baseUrl");
        String apiKey = getStringConfig(config, "apiKey");

        if (baseUrl == null) {
            log.warn("知识库配置不完整: baseUrl为空");
            return false;
        }

        return testApiConnection(config); // 复用API测试逻辑
    }

    /**
     * 根据类型执行实际的数据同步
     */
    private void doSyncData(String type, Map<String, Object> config, EcConnector connector) {
        // 数据同步是耗时操作，这里只做框架实现
        // 实际同步应该通过异步任务处理
        switch (type) {
            case "ldap":
                syncLdapUsers(config);
                break;
            case "database":
                syncDatabaseData(config);
                break;
            case "wechat":
                syncWechatContacts(config);
                break;
            case "dingtalk":
                syncDingtalkContacts(config);
                break;
            case "feishu":
                syncFeishuContacts(config);
                break;
            case "api":
                syncApiData(config);
                break;
            case "knowledge":
                syncKnowledgeData(config);
                break;
            default:
                log.warn("未知的同步类型: {}", type);
        }
    }

    private void syncLdapUsers(Map<String, Object> config) {
        log.info("LDAP用户同步开始...");
        // TODO: 实现LDAP用户同步到系统用户表
    }

    private void syncDatabaseData(Map<String, Object> config) {
        log.info("数据库数据同步开始...");
        // TODO: 实现数据库表数据同步
    }

    private void syncWechatContacts(Map<String, Object> config) {
        log.info("企业微信通讯录同步开始...");
        // TODO: 实现企业微信通讯录同步
    }

    private void syncDingtalkContacts(Map<String, Object> config) {
        log.info("钉钉通讯录同步开始...");
        // TODO: 实现钉钉通讯录同步
    }

    private void syncFeishuContacts(Map<String, Object> config) {
        log.info("飞书通讯录同步开始...");
        // TODO: 实现飞书通讯录同步
    }

    private void syncApiData(Map<String, Object> config) {
        log.info("API数据同步开始...");
        // TODO: 实现API数据拉取
    }

    private void syncKnowledgeData(Map<String, Object> config) {
        log.info("知识库数据同步开始...");
        // TODO: 实现知识库同步
    }

    /**
     * 辅助方法：获取字符串配置
     */
    private String getStringConfig(Map<String, Object> config, String key) {
        Object value = config.get(key);
        return value != null ? String.valueOf(value) : null;
    }

    private String getStringConfig(Map<String, Object> config, String key, String defaultValue) {
        String value = getStringConfig(config, key);
        return value != null ? value : defaultValue;
    }

    /**
     * 辅助方法：获取整数配置
     */
    private Integer getIntConfig(Map<String, Object> config, String key) {
        Object value = config.get(key);
        if (value == null) return null;
        if (value instanceof Number) return ((Number) value).intValue();
        try {
            return Integer.parseInt(String.valueOf(value));
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private Integer getIntConfig(Map<String, Object> config, String key, Integer defaultValue) {
        Integer value = getIntConfig(config, key);
        return value != null ? value : defaultValue;
    }

    /**
     * 构建数据库连接URL
     */
    private String buildDatabaseUrl(String driver, String host, Integer port, String database) {
        int portValue = port != null ? port : getDefaultPort(driver);
        switch (driver.toLowerCase()) {
            case "mysql":
                return "jdbc:mysql://" + host + ":" + portValue + "/" + database + "?useSSL=false&connectTimeout=5000";
            case "postgresql":
                return "jdbc:postgresql://" + host + ":" + portValue + "/" + database;
            case "oracle":
                return "jdbc:oracle:thin:@" + host + ":" + portValue + ":" + database;
            case "sqlserver":
                return "jdbc:sqlserver://" + host + ":" + portValue + ";databaseName=" + database;
            default:
                return "jdbc:mysql://" + host + ":" + portValue + "/" + database;
        }
    }

    private int getDefaultPort(String driver) {
        switch (driver.toLowerCase()) {
            case "mysql": return 3306;
            case "postgresql": return 5432;
            case "oracle": return 1521;
            case "sqlserver": return 1433;
            default: return 3306;
        }
    }

    private String getDriverClass(String driver) {
        switch (driver.toLowerCase()) {
            case "mysql": return "com.mysql.cj.jdbc.Driver";
            case "postgresql": return "org.postgresql.Driver";
            case "oracle": return "oracle.jdbc.driver.OracleDriver";
            case "sqlserver": return "com.microsoft.sqlserver.jdbc.SQLServerDriver";
            default: return "com.mysql.cj.jdbc.Driver";
        }
    }
}