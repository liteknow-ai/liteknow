# LiteKnow 轻知 · AI中台系统 - 需求拆解文档

## 产品概述

- **产品类型**: 面向中小企业的私有化AI中台系统
- **场景类型**: <scene_type>prototype-app</scene_type>
- **目标用户**: 中小企业管理员、业务员工、运营负责人
- **核心价值**: 提供轻量化、私有化、低成本的RAG检索增强、知识库管理、智能问答能力
- **界面语言**: 中文
- **主题偏好**: light
- **导航模式**: 路径导航
- **导航布局**: Sidebar（侧边栏导航）

---

## 页面结构总览

| 页面名称 | 文件名 | 路由 | 页面类型 | 入口来源 |
|---------|-------|------|---------|---------|
| 登录页 | `LoginPage.tsx` | `/login` | 独立 | 直接访问 |
| 控制台仪表盘 | `DashboardPage.tsx` | `/` | 一级 | 导航 |
| 知识库管理 | `KnowledgeBasePage.tsx` | `/knowledge` | 一级 | 导航 |
| 智能问答 | `ChatPage.tsx` | `/chat` | 一级 | 导航 |
| 系统设置 | `SettingsPage.tsx` | `/settings` | 一级 | 导航 |
| 用户管理 | `UsersPage.tsx` | `/users` | 一级 | 导航 |

> **说明**：登录页为独立入口，登录后进入主应用框架（含侧边栏导航），其余5个页面为一级功能页面。

---

## 导航配置

- **导航布局**: Sidebar（左侧固定侧边栏）
- **用户信息**: 顶部显示当前用户头像、用户名、角色
- **导航项**:

| 导航文字 | 路由 | 图标 |
|---------|------|------|
| 控制台 | `/` | LayoutDashboard |
| 知识库 | `/knowledge` | Database |
| 智能问答 | `/chat` | MessageSquare |
| 用户管理 | `/users` | Users |
| 系统设置 | `/settings` | Settings |

---

## 功能列表

### 登录页
- **页面目标**: 用户身份验证入口
- **功能点**:
  - 账号密码输入表单
  - "记住我"选项
  - 登录按钮与加载状态
  - 登录错误提示
  - 企业级简洁风格设计

### 控制台仪表盘
- **页面目标**: 展示系统核心运营数据与快捷入口
- **功能点**:
  - **KPI 数据卡片行**: 知识库数量、文档总数、问答次数、活跃用户
  - **趋势图表**: 近7天问答量折线图
  - **占比图表**: 知识库使用占比饼图
  - **最近问答记录列表**: 展示最新问答记录（含问题、时间、状态）
  - **待处理文档列表**: 展示解析中的文档（含进度条、文档名、状态）
  - 使用模拟数据填充所有图表和列表

### 知识库管理
- **页面目标**: 知识库与文档的全生命周期管理
- **功能点**:
  - **左侧知识库列表**: 展示所有知识库，支持新建、重命名、删除
  - **知识库层级管理**: 支持文件夹层级结构展示
  - **右侧文档列表**: 展示选中知识库下的所有文档
  - **文档上传**: 支持拖拽上传、进度展示
  - **文档操作**: 删除文档、查看详情
  - **解析状态展示**: 文档状态标签（解析中/已完成/失败），解析中显示进度
  - **搜索过滤**: 知识库和文档的搜索功能
  - 使用模拟数据展示多种状态的文档

### 智能问答
- **页面目标**: 基于知识库的多轮对话问答
- **功能点**:
  - **左侧历史对话列表**: 展示会话历史，支持新建对话、删除对话
  - **中间聊天区域**: 
    - 用户消息气泡（右侧）
    - AI回复气泡（左侧，含思考过程动画）
    - 答案溯源展示（引用文档卡片）
    - 支持多轮对话上下文
  - **底部输入区**:
    - 文本输入框（支持多行）
    - 知识库选择器（下拉选择关联知识库）
    - 发送按钮
  - **快捷操作**: 复制回答、重新生成、点赞/点踩
  - 使用模拟对话数据展示交互效果

### 系统设置
- **页面目标**: 系统参数与配置管理
- **功能点**:
  - **模型配置**: 
    - 模型选择下拉框
    - 温度参数滑块
    - 最大Token数输入
  - **检索配置**:
    - 分块策略选择（自动/固定长度/语义分割）
    - 检索模式选择（语义检索/混合检索/关键词检索）
    - 相似度阈值滑块
  - **安全设置**:
    - 访问控制开关
    - 审计日志查看入口
  - **版本信息**: 系统版本号、更新日志
  - 使用表单组件展示配置项

### 用户管理
- **页面目标**: 企业用户与权限管理（管理员视角）
- **功能点**:
  - **用户列表**:
    - 表格展示：用户名、邮箱、角色、状态、最后登录时间
    - 操作列：编辑、禁用/启用、删除
    - 分页器
  - **角色权限配置**: 角色列表，权限矩阵展示
  - **邀请用户**: 邮箱输入、角色选择、发送邀请按钮
  - **搜索过滤**: 按用户名/邮箱搜索，按角色/状态筛选
  - 使用模拟用户数据填充表格

---

## 设计规范

### 色彩体系
- **主色调**: 科技蓝 `#2563eb` (blue-600)
- **辅助色**: 
  - 成功绿 `#22c55e` (green-500)
  - 警告黄 `#eab308` (yellow-500)
  - 错误红 `#ef4444` (red-500)
- **中性色**:
  - 背景白 `#ffffff`
  - 浅灰背景 `#f8fafc` (slate-50)
  - 边框灰 `#e2e8f0` (slate-200)
  - 文字主色 `#1e293b` (slate-800)
  - 文字次色 `#64748b` (slate-500)

### 布局规范
- **侧边栏**: 宽度 240px，固定定位，背景色 slate-50
- **顶部栏**: 高度 64px，包含面包屑、用户信息、通知图标
- **内容区**: 左侧留空侧边栏宽度，顶部留空顶部栏高度
- **页面内边距**: px-6 py-6 (24px)

### 组件规范
- **卡片**: 圆角 12px (rounded-xl)，阴影 shadow-sm，白色背景
- **按钮**: 
  - 主按钮: bg-blue-600 text-white hover:bg-blue-700
  - 次按钮: bg-white border border-slate-200 hover:bg-slate-50
  - 危险按钮: bg-red-50 text-red-600 hover:bg-red-100
- **输入框**: 圆角 8px，边框 slate-200，focus:ring-blue-500
- **表格**: 表头 slate-50 背景，hover 行高亮
- **标签**: 圆角全角，小字号，不同状态对应不同颜色

### 交互动效
- **Hover**: 按钮/链接 200ms 过渡，背景色/透明度变化
- **Loading**: 按钮加载状态显示 Spinner
- **卡片**: 悬浮轻微上浮 shadow-md 过渡
- **侧边栏**: 菜单项 hover 背景色变化，选中项左侧蓝色指示条
- **消息气泡**: 发送时轻微缩放动画

---

## 数据共享配置

| 存储键名 | 数据说明 | 使用页面 |
|---------|---------|---------|
| `__global_LiteKnow_user` | 当前登录用户信息，类型为 `IUser` | 所有页面（顶部用户信息） |
| `__global_LiteKnow_knowledgeBases` | 知识库列表，类型为 `IKnowledgeBase[]` | 知识库管理、智能问答 |
| `__global_LiteKnow_chatHistory` | 对话历史列表，类型为 `IChatSession[]` | 智能问答 |
| `__global_LiteKnow_users` | 用户列表（管理员视角），类型为 `IUser[]` | 用户管理 |
| `__global_LiteKnow_dashboardStats` | 仪表盘统计数据，类型为 `IDashboardStats` | 控制台仪表盘 |

```ts
interface IUser {
  id: string;
  username: string;
  email: string;
  avatar?: string;
  role: 'admin' | 'user' | 'operator';
  status: 'active' | 'inactive';
  lastLoginAt?: string;
}

interface IKnowledgeBase {
  id: string;
  name: string;
  description?: string;
  documentCount: number;
  createdAt: string;
  updatedAt: string;
  folders?: IFolder[];
}

interface IFolder {
  id: string;
  name: string;
  parentId?: string;
  documents: IDocument[];
}

interface IDocument {
  id: string;
  name: string;
  size: number;
  type: string;
  status: 'parsing' | 'completed' | 'failed';
  progress?: number;
  createdAt: string;
}

interface IChatSession {
  id: string;
  title: string;
  messages: IMessage[];
  createdAt: string;
  updatedAt: string;
}

interface IMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources?: ISource[];
  createdAt: string;
}

interface ISource {
  documentId: string;
  documentName: string;
  content: string;
  score: number;
}

interface IDashboardStats {
  knowledgeBaseCount: number;
  documentCount: number;
  qaCount: number;
  activeUserCount: number;
  dailyQaTrend: { date: string; count: number }[];
  kbUsageDistribution: { name: string; value: number }[];
  recentQaList: IRecentQa[];
  pendingDocuments: IPendingDoc[];
}

interface IRecentQa {
  id: string;
  question: string;
  answer: string;
  createdAt: string;
  status: 'success' | 'failed';
}

interface IPendingDoc {
  id: string;
  name: string;
  progress: number;
  status: 'parsing' | 'completed' | 'failed';
}

-------

我来为 LiteKnow 轻知 AI 中台系统生成完整的设计指南。这是一个面向中小企业的企业级 SaaS 系统，需要专业、可信、高效的设计语言。

<tool>generate_guidelines</tool>

<args>
{
  "scene_type": "prototype-app",
  "language": "zh-CN",
  "project_name": "LiteKnow-ai-platform",
  "project_title": "LiteKnow 轻知 · AI中台系统",
  "project_description": "面向中小企业的轻量化私有化AI中台系统原型，包含知识库管理、智能问答、RAG检索等核心功能模块",
  "target_users": "中小企业管理员、业务员工、运营负责人、渠道服务商",
  "tone": "专业、可信、高效、简洁",
  "keywords": ["AI中台", "RAG检索", "知识库", "私有化", "轻量化", "企业级SaaS"],
  "pages": [
    {
      "name": "登录页",
      "type": "entry",
      "description": "企业级简洁登录界面，账号密码认证入口"
    },
    {
      "name": "控制台仪表盘",
      "type": "dashboard",
      "description": "核心运营数据展示，KPI卡片、趋势图表、最近记录"
    },
    {
      "name": "知识库管理",
      "type": "management",
      "description": "知识库与文档全生命周期管理，双栏布局"
    },
    {
      "name": "智能问答",
      "type": "chat",
      "description": "基于知识库的多轮对话问答界面"
    },
    {
      "name": "系统设置",
      "type": "settings",
      "description": "模型配置、检索配置、安全设置等系统参数"
    },
    {
      "name": "用户管理",
      "type": "admin",
      "description": "企业用户与权限管理，管理员视角"
    }
  ],
  "navigation": {
    "type": "sidebar",
    "items": [
      { "name": "控制台", "path": "/", "icon": "LayoutDashboard" },
      { "name": "知识库", "path": "/knowledge", "icon": "Database" },
      { "name": "智能问答", "path": "/chat", "icon": "MessageSquare" },
      { "name": "用户管理", "path": "/users", "icon": "Users" },
      { "name": "系统设置", "path": "/settings", "icon": "Settings" }
    ]
  },
  "brand_color": "#2563eb",
  "theme": "light",
  "design_style": {
    "primary": "Rounded",
    "secondary": "Soft Blocks",
    "reasoning": "企业级SaaS需要现代亲和感，Rounded的pill按钮和柔和圆角降低技术距离感，Soft Blocks的层次阴影创造专业但不冰冷的视觉体验"
  },
  "key_requirements": [
    "侧边栏导航，顶部显示用户信息",
    "登录页独立，其余页面共享布局框架",
    "仪表盘需展示KPI卡片、趋势图、饼图、数据列表",
    "知识库管理需左右分栏，支持文件夹层级",
    "智能问答需聊天界面，支持消息气泡和引用来源",
    "用户管理需数据表格，支持分页和筛选",
    "所有功能区域使用模拟数据填充",
    "响应式布局适配，包含完整交互动效"
  ]
}
</args>
</tool>