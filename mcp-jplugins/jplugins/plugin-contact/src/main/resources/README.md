联系人插件基于 LDAP 协议实现企业通讯录查询。支持按关键字搜索联系人（cn/sn/uid）和列出组织部门列表。

使用方法：配置 LDAP 服务器地址、绑定 DN、密码和搜索基路径后，调用 contact_search_user 搜索用户或 contact_list_departments 查看部门。

典型场景：企业员工通讯录查询、统一身份认证集成、组织架构展示。
