## 简介
通过飞书 Open API 创建、获取和更新飞书云文档。支持 Markdown 格式内容自动转换为飞书文档块，兼容飞书（feishu.cn）和 Lark（larkoffice.com）平台。

## 使用方法
1. 配置 App ID、App Secret 和 API 地址。
2. 调用 `create_feishu_doc` 创建文档，`get_feishu_doc_content` 获取内容，`update_feishu_doc` 更新文档。

## 典型场景
- AI 自动创建和管理飞书云文档
- 知识库内容同步与更新
- 文档定期备份与归档
