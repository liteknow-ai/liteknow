# LiteClaw 本机代理客户端方案

> LiteClaw 当前是纯云端工作台，无法触达用户本机的文件、应用、shell、桌面环境，导致大量"帮我在本机处理 X"的场景无法承接。本文分析该能力的必要性、调研主流竞品、给出本机代理客户端的架构方案。
>
> **关联文档**：`01-Claw智能路由架构方案.md`、`03-Claw技能市场架构方案.md`、`08-自动化工作流方案.md`、`09-自动化调度与执行模型分析.md`

---

## 目录

1. [问题陈述](#一问题陈述)
2. [场景必要性分析](#二场景必要性分析)
3. [竞品分析](#三竞品分析)
4. [形态选项](#四形态选项)
5. [推荐方案](#五推荐方案)
6. [架构设计](#六架构设计)
7. [安全模型](#七安全模型)
8. [典型场景链路](#八典型场景链路)
9. [实施路径](#九实施路径)
10. [风险与对策](#十风险与对策)
11. [与现有架构的关系](#十一与现有架构的关系)

---

## 一、问题陈述

### 1.1 现状

LiteClaw 当前是**纯云端工作台**：

- 用户的对话、RAG、记忆、技能执行都跑在云端 Spring Boot 后端
- 工具能力通过 MCP Server（`mcp-jhost`）+ jplugin 模块提供，但这些都是**云端服务器侧**的工具
- 用户能做的：聊天、查企业知识库、调云端 API（HTTP/DB 查询等）、生成内容

### 1.2 触达不到的能力

| 类别 | 示例 | 当前是否支持 |
|---|---|---|
| 本机文件操作 | "把这份本地 Word 转成 PDF 归档到 D 盘" | ❌ |
| 本机应用自动化 | "打开 Outlook 发封带附件的邮件" | ❌ |
| 本机 shell / 脚本 | "运行我桌面上那个 Python 脚本" | ❌ |
| 桌面环境感知 | "整理我桌面上这堆截图" | ❌ |
| 跨应用工作流 | "从 ERP 客户端导数据到 Excel 再发邮件" | ❌ |
| 本机 IDE / Git 操作 | "切到 bugfix 分支跑下测试" | ❌ |
| 系统集成 | "改下我的网络代理设置" | ❌ |

### 1.3 体验割裂的代价

用户在日常工作中**频繁在云端 claw 与本机之间切换**：在 claw 里问策略，又得切回本机执行；执行结果再复制回 claw 给 LLM 分析。这种割裂让"AI 助手"的承诺大打折扣——助手只动嘴不动手。

> 一句话：**没有本机操作能力的 AI 工作台，最多是个会聊天的 RAG 引擎**。

---

## 二、场景必要性分析

### 2.1 按用户角色拆解被阻塞场景

#### 办公族（占比最大，~60% 用户）

| 场景 | 出现频率 | 价值 |
|---|---|---|
| 本地文件整理、归类、重命名、转格式 | 每日 | 节省繁琐手工 |
| Office 文档自动化（Excel 数据清洗、PPT 生成、Word 排版） | 每日 | 高 |
| 本地邮件客户端发邮件、归档 | 每日 | 中 |
| 截图/下载文件夹清理 | 每周 | 中 |
| 本地数据导出/导入跨应用流转 | 每周 | 高 |

#### 开发者（~25% 用户）

| 场景 | 出现频率 | 价值 |
|---|---|---|
| 本地仓库 git 操作（branch/commit/test） | 每小时 | 高 |
| 本地脚本运行与结果回传 | 每日 | 高 |
| 本地数据库/Redis 调试 | 每日 | 中 |
| IDE 自动化（打开项目、运行任务、查定义） | 每日 | 中 |
| 本地开发环境管理（docker、版本切换） | 每周 | 中 |

#### 管理者/分析者（~15% 用户）

| 场景 | 出现频率 | 价值 |
|---|---|---|
| 本地 ERP/BI 客户端数据导出 | 每周 | 高 |
| 跨系统数据汇总到 Excel 报表 | 每周 | 高 |
| 本地会议纪要整理 + 派发 | 每日 | 中 |
| 桌面便签/待办同步 | 每日 | 中 |

### 2.2 量化判断

- 上述场景占据知识工作者**每日 30-50% 的时间**
- 当前 LiteClaw 只能服务其中**约 30%**（纯云端那部分）
- 不补齐本机能力，**至少 30% 的高价值场景被让给竞品**（GLM-PC、豆包桌面、Cursor、Claude Desktop 等）

### 2.3 战略必要性

1. **企业 AI 工作台的护城河**：能跨云-端完成工作流，是工作台 vs 单点助手的分水岭
2. **与企业 IT 已有系统的桥**：很多企业系统只有桌面客户端，没有 API，必须本机操作
3. **数据主权**：本机代理让敏感数据可以"就地处理不外传"，比纯云端更合规
4. **避免被底层 OS 厂商挤压**：Microsoft Copilot、Apple Intelligence 都在 OS 层做集成，LiteClaw 不进则退

---

## 三、竞品分析

### 3.1 主流竞品速览（截至 2026-07）

| 产品 | 形态 | 本机操作能力 | 安全模型 | 定位 |
|---|---|---|---|---|
| **Microsoft Copilot for Windows** | OS 集成 | 系统级（设置/文件/应用/Edge） | MSA + Windows 权限 | 个人/企业通用 |
| **M365 Copilot** | 云 + 本地 Graph | Office 全家桶 | 租户级 | 企业办公 |
| **Apple Intelligence** | OS 集成 | macOS/iOS 系统级 | 设备级 | 个人 |
| **Claude Computer Use**（API） | 沙箱 VM | 截图 + 鼠标键盘（视觉驱动） | VM 沙箱 | 开发者集成 |
| **OpenAI Operator** | 云代理 | 浏览器内自动化 | 沙箱 + 用户确认 | 个人/订阅 |
| **ChatGPT Desktop App** | 桌面客户端 | 应用集成（IDE、命令）、语音 | 用户授权 | 个人 |
| **Claude Desktop / Claude Code** | 桌面客户端/CLI | 文件、shell、git、IDE | 项目级权限 | 开发者 |
| **Cursor / Cline / Windsurf** | IDE 内 | 文件、shell、git、MCP | 项目级 | 开发者 |
| **智谱 GLM-PC** | 桌面客户端 | shell + 文件 + 应用 | 用户授权 | 个人通用 |
| **豆包桌面版** | 桌面客户端 | 浏览器 + 文件 + OCR | 用户授权 | 个人通用 |
| **Kimi 桌面版 / 通义桌面** | 桌面客户端 | 浏览器 + 文件 | 用户授权 | 个人通用 |
| **QwenPaw** | 桌面客户端（Tauri） | shell + 文件 + 插件 | 主进程共享 | 开发者/个人 |
| **飞书智能伙伴 / 钉钉 AI** | 云 + 桌面客户端 | 飞书/钉钉生态内 | 租户级 | 企业协作 |
| **UiPath / Robocorp / 弘玳 / 来也** | RPA 平台 | 任意 GUI 自动化 | 企业部署 + 凭据库 | 企业 RPA |
| **Raycast AI / Alfred** | 桌面启动器 | 文件、URL、扩展 | 用户授权 | 个人效率 |
| **QoderWork** | 桌面客户端（local-first） | Office 工具/数据深度连接、多 Agent | local-first + Cloud Agents | 企业业务专家 |
| **Trae Work** | 桌面客户端 + Web | 协作 + 智能辅助（公开信息有限） | SaaS | 通用知识工作者 |
| **CodeBuddy Work / WorkBuddy** | 桌面客户端（腾讯云） | 办公 Agent 自动化（公开细节有限） | SaaS | 企业办公用户 |
| **Marvis** | 网页/客户端 | 营销场景自动化 | SaaS | 市场营销人员 |
| **Hermes Agent** | CLI/TUI（自托管） | 终端/文件/浏览器/cron + 多平台消息网关 | 开源自托管 | 中文个人/开发者 |

### 3.2 重点对标产品

用户指定对标的五款产品，逐个剖析：

#### 3.2.1 QoderWork（qoder.ai）

- **厂商**：Qoder（站点有 "Visit China Site" 入口，疑中国背景）
- **产品矩阵**：Qoder Desktop（开发）/ **QoderWork**（日常办公）/ QoderWake（7×24 AI 员工）/ Qoder CLI / Cloud Agents / JetBrains 插件
- **QoderWork 定位**：原文 "Built for everyday work—a local-first, self-directed, and secure AI work companion"
- **目标用户**：法务、财务、市场、HR、咨询等业务专家
- **核心能力**：多 Agent 专家协作、记忆与规则、技能与插件、Office 工具与数据深度连接
- **部署**：local-first 本机 + Cloud Agents 企业云
- **与 LiteClaw 重叠度**：**极高**——同样定位"企业工作 + 多 Agent + 技能/插件 + local-first"
- **关键差异**：
  - QoderWork **已有产品级实现**，LiteClaw 仍在方案阶段
  - Qoder 全套件覆盖更广（开发 + 办公 + 7×24 + CLI + 云 + 插件）
  - LiteClaw 优势点：**技能市场已设计完善（03 方案）+ 端云协议统一（MCP）+ 私有化优先**
  - QoderWork 的 "local-first" 更像 "数据存本机"，**未必有 LiteClaw 设计的端云 WebSocket 编排能力**

#### 3.2.2 Trae Work（trae.ai）

- **厂商**：ByteDance
- **产品矩阵**：**Trae Work**（专业 AI 工作助手）+ Trae IDE（10x AI Coding Engineer）+ Trae Work Web
- **定位**：原文 "Your Professional AI Work Assistant"
- **目标用户**：通用知识工作者 + 开发者（与 Trae IDE 共生）
- **核心能力**：协作、智能辅助（公开信息有限，能力细节无法核实）
- **部署**：闭源 SaaS
- **与 LiteClaw 重叠度**：**高**——同样定位 "AI Work Assistant"
- **关键差异**：
  - Trae 背后是字节生态（豆包模型 + 飞书生态），LiteClaw 走**私有化/混合**
  - 字节的端云能力 + 模型自研成本低，LiteClaw 难拼 SaaS 价格
  - LiteClaw 优势点：**企业私有化部署 + 数据主权 + MCP 协议开放**

#### 3.2.3 Marvis（marvisapp.com）

- **厂商**：Marvis.ai
- **定位**：原文 "Cursor for Marketers"——营销人员的 Cursor
- **目标用户**：市场营销人员
- **核心能力**：营销场景自动化（站点 JS 渲染，公开信息有限）
- **部署**：SaaS
- **与 LiteClaw 重叠度**：**中**——垂直行业 vs 横向通用
- **关键差异**：
  - Marvis 垂直深耕营销（SEO、内容、广告等），LiteClaw 横向覆盖多业务
  - Marvis 是单点 SaaS，LiteClaw 是企业级平台
  - 不构成正面竞争，但若 LiteClaw 不做营销场景的预置技能，营销用户可能流向 Marvis

#### 3.2.4 WorkBuddy / CodeBuddy Work（codebuddy.cn/work）

- **厂商**：Tencent（腾讯）
- **产品定位**：原文 "AI Agent 办公新范式"——企业办公 AI Agent
- **产品矩阵**：CodeBuddy（代码助手，IDE 插件形态）+ **CodeBuddy Work / WorkBuddy**（企业办公 Agent）
- **目标用户**：企业办公用户（与 CodeBuddy 的开发者用户互补）
- **核心能力**：办公场景的 Agent 自动化（站点 JS 渲染，公开细节有限，需进一步调研）
- **部署**：闭源 SaaS（腾讯云）
- **与 LiteClaw 重叠度**：**高**——同样定位"企业办公 + AI Agent"
- **关键差异**：
  - 腾讯背后生态：微信/企业微信、腾讯文档、腾讯会议——办公场景天然集成
  - 腾讯云 + 自研模型（混元）成本低，SaaS 价格竞争力强
  - LiteClaw 优势点：**私有化部署 + MCP 协议开放 + 跨腾讯生态的厂商中立性**
  - 大型企业往往不愿把数据绑在腾讯生态里，这是 LiteClaw 的切入点

#### 3.2.5 Hermes Agent（hermesagent.org.cn）

- **厂商**：开源中文社区项目（与 OpenClaw/龙虾 对标的国产开源 Agent）
- **定位**：原文 "开源、本地部署、越用越聪明的 AI Agent"
- **目标用户**：中文用户、个人/开发者为主
- **核心能力**：
  - **长期记忆 + Skills 技能沉淀**（兼容 agentskills.io 开放格式）
  - **MCP、终端、文件、浏览器、图片、TTS** 等 40+ 工具
  - **工具沙箱、容器隔离、命令审批**
  - **cron 调度**：日报、备份、巡检、提醒可自然语言配置
  - **多平台消息网关**：微信、飞书、企业微信、钉钉、QQ、WhatsApp、Discord、Slack
  - **多模型兼容**：Qwen、GLM、Kimi、MiniMax、Claude、Gemini、OpenAI 兼容、Ollama 本地
  - 提供 OpenClaw 迁移工具 `hermes claw migrate`
- **部署**：本地电脑、VPS、Docker、SSH、Modal、Daytona、云端开发环境——**不锁 IDE、不锁网页**
- **与 LiteClaw 重叠度**：**中-高**——同样支持 MCP、Skills、私有化部署
- **关键差异**：
  - Hermes 是**个人/单机 Agent**，LiteClaw 是**企业级多租户工作台**
  - Hermes 的**多平台消息网关**（微信/飞书/钉钉等）是亮点——LiteClaw 当前只有 Web，可借鉴
  - Hermes 的 Skills 兼容 agentskills.io 开放格式——LiteClaw 03 方案的技能市场是自有 DB，可考虑也兼容开放格式
  - Hermes 强调"越用越聪明"（记忆 + 技能沉淀），LiteClaw 07 历史会话 + 长期记忆方向一致但更重企业级
  - LiteClaw 优势点：**多租户 + 路由分发（小莱 + 专家）+ 企业审计 + 技能市场 binding 模型**——Hermes 是单用户 Agent，没有"企业接线员 + 专家团"的架构

#### 3.2.6 对标小结

| 产品 | 形态 | 目标用户 | 本机能力 | 部署 | 与 LiteClaw 重叠 | LiteClaw 差异化点 |
|---|---|---|---|---|---|---|
| **QoderWork** | 桌面 + 云 | 业务专家 | 强（local-first） | 混合 | 极高 | 私有化 + MCP 协议统一 + 技能市场已成型 |
| **Trae Work** | 桌面 + Web | 通用 + 开发 | 待核实 | SaaS | 高 | 私有化 + 数据主权 |
| **CodeBuddy Work** | 桌面（腾讯云） | 企业办公 | 办公 Agent 自动化 | SaaS | 高 | 厂商中立 + 私有化 + MCP 开放 |
| **Marvis** | 网页 | 营销 | 营销场景 | SaaS | 中 | 横向通用企业平台 |
| **Hermes Agent** | CLI/TUI（自托管） | 个人/开发者 | 终端/文件/浏览器/cron + 多平台消息网关 | 开源自托管 | 中-高 | 多租户 + 路由分发 + 企业审计 |

> **核心结论**：对标五款产品分两个阵营——
> - **大厂 SaaS 阵营**：QoderWork、Trae Work、CodeBuddy Work——三强都已把 "企业办公 + AI Agent" 这套做出来了，且背后是字节/腾讯的生态和模型成本优势
> - **开源自托管阵营**：Hermes Agent——单机/个人为主，但**多平台消息网关（微信/飞书/钉钉等）+ Skills 开放格式 + cron 调度** 是亮点，对开发者社区吸引力强
>
> LiteClaw 必须在以下三点建立差异化护城河：
> 1. **企业私有化优先**：大厂三强都是 SaaS/混合云，LiteClaw 走纯私有化，数据不出企业——大型企业、政府、金融的硬需求。Hermes 虽自托管但定位个人，未触及企业多租户
> 2. **MCP 协议开放 + 厂商中立**：三强都是各自生态绑定（字节系/腾讯系/Qoder 自家），LiteClaw 用开放 MCP 协议——这点 Hermes 也走 MCP，但 Hermes 是单机没有路由分发
> 3. **端云一体的技能市场 + 多专家路由**：03 方案的技能市场已设计完善（enterprise/personal binding、用户无感路由），Claw Mate 是其延伸；五款竞品中没有任何一家有"小莱接线员 + 专家团"的架构
>
> **可从 Hermes 借鉴的点**：
> - 多平台消息网关（微信/飞书/钉钉接入）——LiteClaw 当前只有 Web，IM 接入是高价值扩展
> - Skills 兼容 agentskills.io 开放格式——LiteClaw 03 方案的技能可考虑也兼容
> - cron 调度自然语言配置——与 08 自动化工作流方案协同
>
> 时间窗口紧迫——大厂三强会进一步瓜分企业办公市场，开源阵营会侵蚀开发者社区，LiteClaw 必须尽快把 Claw Mate 推到 POC 阶段。

### 3.3 关键趋势观察

1. **OS 厂商下沉**：Microsoft、Apple 直接在系统层做 AI 集成，第三方纯云端助手生存空间被挤压
2. **桌面客户端成主流**：ChatGPT、Claude、豆包、Kimi、通义、智谱都已出桌面版，纯 Web 助手逐渐落后
3. **视觉驱动 vs API 驱动分歧**：
   - Claude Computer Use 走视觉 + 鼠标键盘（普适但慢、贵、不稳）
   - Cursor/Claude Code 走 API/CLI（精准、快、稳但需对接每个工具）
   - 国内桌面助手多走"shell + 浏览器 + 文件"中间路线
4. **RPA 行业回归**：UiPath 等老牌 RPA 借 AI 重新焕发，强调"企业级流程自动化 + AI 决策"
5. **MCP 协议统一**：Anthropic 推的 MCP 正在成为本机工具协议事实标准，Claude Desktop、Cursor、Cline 都已支持
6. **"AI Work Assistant" 赛道升温**（2026 新趋势）：QoderWork、Trae Work、Marvis 等都在 2025-2026 集中入场，把"AI 助手"从聊天/RAG 升级为"端云协同办公"——LiteClaw 不进则退

### 3.4 LiteClaw 的差异化定位

| 维度 | LiteClaw 应走的方向 |
|---|---|
| 用户身份 | **企业用户**（非个人） |
| 部署形态 | **私有化/混合**（数据不出企业） |
| 工作流范围 | **跨云端技能市场 + 本机操作**（端云协同） |
| 安全诉求 | **企业级审计、权限、合规** |
| 与 OS 厂商 | 不正面竞争，做 OS-agnostic 跨平台层 |
| 与 RPA | 不做"无代码 GUI 录制"，做"AI 决策 + MCP 工具执行" |
| 与 Claude/Cursor | 不抢开发者，服务办公族 + 业务专家 |

> 一句话定位：**企业级、端云协同、技能市场驱动的本机代理客户端**——不与 OS 厂商争桌面，不和 RPA 拼录制，而是把云端技能市场的安装/路由能力延伸到本机。

---

## 四、形态选项

### 4.1 选项 A：纯浏览器扩展

- **形态**：Chrome/Edge 扩展，通过浏览器 DOM 操作 web 页面
- **能做**：浏览器内自动化（填表、抓取、Web 应用集成）
- **不能做**：本机文件、Office、shell、桌面应用
- **结论**：覆盖太窄，不解决核心场景

### 4.2 选项 B：轻量桌面客户端

- **形态**：Tauri/Electron 桌面应用，托盘驻留，与云端 WebSocket 通信
- **能做**：文件、shell、应用启动、剪贴板、通知
- **不能做**：复杂 GUI 自动化（点击按钮、读窗口内容）
- **复杂度**：中
- **结论**：覆盖 80% 高价值场景，性价比最高

### 4.3 选项 C：桌面客户端 + 系统服务

- **形态**：B 基础上 + 后台守护进程（Windows Service / launchd）
- **能做**：B 全部 + 系统级集成（开机自启、网络代理、文件监控、长时间任务）
- **复杂度**：高
- **结论**：Phase 2 引入，B 的演进方向

### 4.4 选项 D：远程桌面 / VNC 代理

- **形态**：云端 agent 通过 RDP/VNC 操作用户桌面
- **能做**：任意 GUI 操作
- **不能做**：低延迟、用户隐私
- **结论**：企业场景下用户体验差、合规风险高，**不推荐**

### 4.5 选项 E：MCP 本地服务器（基于现有 mcp-jplugin）

- **形态**：本机跑一个 MCP Server，复用云端 mcp-jhost 协议，把本机工具暴露为 MCP 工具
- **能做**：文件、shell、应用（通过 MCP 工具形式）
- **优势**：**与现有 LiteClaw 体系无缝融合**——技能市场里的技能本来就是 MCP 工具集合
- **结论**：作为 B/C 的工具层实现机制，**强烈推荐**

### 4.6 决策矩阵

| 选项 | 覆盖 | 复杂度 | 安全 | 与现有架构融合 | 推荐 |
|---|---|---|---|---|---|
| A 浏览器扩展 | 低 | 低 | 中 | 中 | ✗ |
| **B 轻量桌面客户端** | **高** | **中** | **高** | **高（走 E）** | **✓ Phase 1** |
| C 客户端 + 系统服务 | 高 | 高 | 高 | 高 | ✓ Phase 2 |
| D 远程桌面 | 高 | 高 | 低 | 低 | ✗ |
| E MCP 本地服务器 | 高 | 低 | 高 | 极高 | ✓ 作为 B/C 的工具层 |

---

## 五、推荐方案

### 5.1 总体结论

**选项 B + E**：轻量桌面客户端 **Claw Mate**，作为本机代理；其工具能力通过 MCP 协议暴露，与云端共享 `mcp-jplugin` 体系。

### 5.2 核心设计原则

1. **端云协同**：LLM/记忆/RAG/路由在云，本机执行在端；端云通过 WebSocket + mTLS 通信
2. **MCP 复用**：本机工具同样以 MCP Server 形式实现，复用 `jplugin-common` SPI，云端 LLM 调工具时不区分本机/云端
3. **技能市场延伸**：03 技能市场里新增 `scope: cloud | local | hybrid` 字段，标明技能在哪侧执行
4. **企业级安全**：用户级权限、操作确认 UI、allowlist、审计日志、私有化部署
5. **OS-agnostic**：Windows/macOS（甚至 Linux）通吃，工具层用各 OS 适配实现
6. **不做视觉驱动**：不走 Claude Computer Use 的截图+鼠标路线——慢、贵、不稳、合规难。优先 API/CLI，必要时再补 GUI 自动化

### 5.3 与 03 技能市场的关系

03 方案里技能 = MCP 工具集合，绑定到用户。引入本机代理后：

- 技能 `scope=cloud`：调云端 MCP Server（现有 `mcp-jhost`），如 DB 查询、企业知识库
- 技能 `scope=local`：调本机 MCP Server（Claw Mate 内），如文件操作、shell、本地应用
- 技能 `scope=hybrid`：云端 orchestrator 编排，端云协同（如"读本地 Excel → 云端分析 → 写回本地"）

`mcp_skill_binding` 表新增 `scope` 字段，路由层（小莱）根据 scope 决定工具调用走云端还是端侧。

---

## 六、架构设计

### 6.1 整体架构

```
┌──────────────────────────────────────────────────────────────┐
│                  LiteClaw 云端（现有架构）                     │
│                                                              │
│  ┌─────────┐   ┌──────────┐   ┌────────────┐   ┌─────────┐ │
│  │ 小莱    │──>│ 路由分发  │──>│ LLM/ReAct  │──>│ 工具调度 │ │
│  │ 接线员  │   │          │   │            │   │         │ │
│  └─────────┘   └──────────┘   └────────────┘   └────┬────┘ │
│                                                       │      │
│  ┌──────────────────────────────────────────────┐    │      │
│  │  云端 MCP Server (mcp-jhost:8089)            │<───┘      │
│  │  - plugin-dbquery / plugin-httpclient / ...  │           │
│  └──────────────────────────────────────────────┘           │
└─────────────────────────────┬────────────────────────────────┘
                              │
                              │ WebSocket + mTLS
                              │ (per-user 通道)
                              │
┌─────────────────────────────▼────────────────────────────────┐
│                Claw Mate（本机代理客户端，Tauri）              │
│                                                              │
│  ┌─────────────────┐   ┌──────────────┐   ┌──────────────┐  │
│  │ 通道管理         │   │ 权限/确认 UI │   │ 审计日志     │  │
│  │ (WebSocket+mTLS)│   │ (托盘弹窗)   │   │              │  │
│  └─────────────────┘   └──────────────┘   └──────────────┘  │
│                                                              │
│  ┌──────────────────────────────────────────────────────┐    │
│  │  本机 MCP Server（复用 jplugin SPI）                  │    │
│  │  ┌─────────────┐ ┌───────────┐ ┌─────────────────┐  │    │
│  │  │plugin-fs    │ │plugin-shell│ │plugin-office    │  │    │
│  │  │(文件/目录)  │ │(sandboxed)│ │(Word/Excel/PPT) │  │    │
│  │  └─────────────┘ └───────────┘ └─────────────────┘  │    │
│  │  ┌─────────────┐ ┌───────────┐ ┌─────────────────┐  │    │
│  │  │plugin-app   │ │plugin-clip│ │plugin-notify    │  │    │
│  │  │(应用启动)   │ │(剪贴板)   │ │(系统通知)       │  │    │
│  │  └─────────────┘ └───────────┘ └─────────────────┘  │    │
│  └──────────────────────────────────────────────────────┘    │
│                                                              │
│  ┌──────────────────────────────────────────────────────┐    │
│  │  OS 适配层（Windows / macOS / Linux）                 │    │
│  └──────────────────────────────────────────────────────┘    │
└──────────────────────────────────────────────────────────────┘
```

### 6.2 组件职责

| 组件 | 职责 | 实现位置 |
|---|---|---|
| Claw Mate 主进程 | 通道、UI、生命周期、审计 | Tauri 主进程（Rust + TypeScript） |
| 本机 MCP Server | 暴露本机工具给云端调用 | 复用 `jplugin-common` SPI，Java 子进程或原生实现 |
| 权限确认 UI | 高风险操作弹窗、allowlist 管理 | Tauri webview |
| OS 适配层 | 文件路径、shell、应用启动的 OS 差异 | 各 OS 适配模块 |
| 通道管理 | WebSocket + mTLS + 心跳 + 重连 | Rust（tokio-tungstenite） |
| 审计日志 | 所有操作的本地审计 + 上报 | SQLite 本地 + 异步上报云端 |

### 6.3 通信协议

#### 通道

- **传输**：WebSocket over TLS（mTLS 双向认证）
- **认证**：用户登录 LiteClaw 时下发一次性 pairing token，Claw Mate 用 token 完成配对，之后用设备证书通信
- **消息格式**：JSON-RPC 2.0，与 MCP 协议兼容
- **心跳**：30s ping/pong，超时重连
- **反向通道**：云端主动下发任务（不是请求-响应）

#### 消息示例

云端 → 本机（执行工具调用）：

```json
{
  "jsonrpc": "2.0",
  "id": "req-abc-123",
  "method": "tool.invoke",
  "params": {
    "tool": "fs.move",
    "args": {
      "from": "C:/Users/u/Downloads/report.docx",
      "to": "D:/Projects/2026Q2/reports/report.docx"
    },
    "confirmation_token": "ctoken-xyz",
    "skill_id": 42,
    "skill_name": "本地文件归档",
    "session_id": "sess-001"
  }
}
```

本机 → 云端（结果回传）：

```json
{
  "jsonrpc": "2.0",
  "id": "req-abc-123",
  "result": {
    "ok": true,
    "data": { "moved": true, "bytes": 124532 }
  },
  "audit": {
    "audit_id": "a-001",
    "started_at": "2026-07-02T10:23:11Z",
    "duration_ms": 412
  }
}
```

### 6.4 工具能力分层

| 层 | 工具示例 | 风险等级 | 是否需用户确认 |
|---|---|---|---|
| L0 只读 | `fs.read`、`fs.list`、`clip.read`、`sys.info` | 低 | 否 |
| L1 写本机 | `fs.write`、`fs.move`、`fs.delete`、`clip.write` | 中 | 首次确认，可勾"本次会话不再问" |
| L2 shell / 应用 | `shell.exec`（allowlist）、`app.launch` | 高 | 每次确认 |
| L3 跨应用编排 | `office.export`、`mail.send`、`browser.navigate` | 高 | 每次确认 + 路径预览 |
| L4 系统/网络 | `sys.config`、`net.proxy` | 极高 | 禁用，需管理员审批 |

### 6.5 关键数据结构

#### 设备配对（云端表 `mcp_user_device`）

```sql
CREATE TABLE IF NOT EXISTS `mcp_user_device` (
    `id`              BIGINT       NOT NULL AUTO_INCREMENT,
    `user_id`         BIGINT       NOT NULL COMMENT 'FK → 用户ID',
    `device_name`     VARCHAR(100) NOT NULL COMMENT '设备名（用户自命名）',
    `os_type`         VARCHAR(20)  NOT NULL COMMENT 'windows / macos / linux',
    `os_version`      VARCHAR(50)  DEFAULT NULL,
    `client_version`  VARCHAR(20)  NOT NULL COMMENT 'Claw Mate 版本',
    `device_cert_sn`  VARCHAR(64)  NOT NULL COMMENT '设备证书序列号',
    `pairing_token`   VARCHAR(64)  DEFAULT NULL COMMENT '一次性配对 token',
    `status`          VARCHAR(20)  NOT NULL DEFAULT 'paired' COMMENT 'paired / offline / revoked',
    `last_seen_at`    DATETIME     DEFAULT NULL,
    `created_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `revoked_at`      DATETIME     DEFAULT NULL,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_user_device` (`user_id`, `device_name`),
    KEY `idx_user` (`user_id`),
    KEY `idx_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='用户本机设备配对表';
```

#### 操作审计（云端表 `mcp_local_op_audit`）

```sql
CREATE TABLE IF NOT EXISTS `mcp_local_op_audit` (
    `id`              BIGINT       NOT NULL AUTO_INCREMENT,
    `audit_id`        VARCHAR(64)  NOT NULL COMMENT '本机生成的审计 ID',
    `user_id`         BIGINT       NOT NULL,
    `device_id`       BIGINT       NOT NULL,
    `skill_id`        BIGINT       DEFAULT NULL,
    `session_id`      VARCHAR(64)  DEFAULT NULL,
    `tool`            VARCHAR(100) NOT NULL COMMENT '工具名，如 fs.move',
    `args_json`       TEXT         DEFAULT NULL COMMENT '调用参数',
    `result_status`   VARCHAR(20)  NOT NULL COMMENT 'ok / denied / failed',
    `result_summary`  TEXT         DEFAULT NULL,
    `started_at`      DATETIME     NOT NULL,
    `finished_at`     DATETIME     DEFAULT NULL,
    `duration_ms`     INT          DEFAULT NULL,
    `created_at`      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uk_audit` (`audit_id`),
    KEY `idx_user` (`user_id`),
    KEY `idx_device` (`device_id`),
    KEY `idx_skill` (`skill_id`),
    KEY `idx_started` (`started_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='本机操作审计';
```

---

## 七、安全模型

### 7.1 权限原则

1. **用户级权限**：Claw Mate 以**当前用户身份**运行，不申请 admin/root。需要提权的操作（如改系统设置）走 Phase 2 的系统服务，且需 OS 弹窗授权
2. **最小授权**：每个 MCP 工具声明所需权限（路径前缀、命令 allowlist、网络域名），用户在 Claw Mate 内逐项授权
3. **默认拒绝**：未显式授权的操作一律拒绝，云端 LLM 无法越权调用

### 7.2 操作确认 UI

按风险等级（6.4）触发不同强度的确认：

- **L0 只读**：静默执行，只记审计
- **L1 写本机**：托盘弹窗"技能'本地文件归档'请求移动 1 个文件到 D:/Projects/...，是否允许？[允许] [拒绝] [本次会话允许]"
- **L2/L3**：弹窗 + 操作预览（具体路径、命令、参数）+ 倒计时（10s 不操作默认拒绝）
- **L4**：禁用，需管理员在云端审批

### 7.3 路径与命令 allowlist

- **路径白名单**：用户配置允许 claw 访问的目录前缀（如 `D:/Projects`、`~/Documents`），范围外一律拒绝
- **命令白名单**：`shell.exec` 只允许用户预批准的命令（`git`、`python`、`node` 等），新命令首次需确认
- **黑名单**：永远禁止 `rm -rf /`、`format`、`del /f /s /q C:\*` 等破坏性命令，硬编码不可改

### 7.4 数据主权

- **本机数据不上传**：除非用户显式同意（如"分析这份 Excel"需要把数据传云端 LLM），本机文件内容不离开本机
- **LLM 看到的是摘要**：本机工具默认返回结构化摘要（文件名、大小、行数），不返回文件内容；需要内容时单独请求，并触发"上传确认"弹窗
- **本地审计**：所有操作在 Claw Mate 本地 SQLite 落地，再异步上报云端审计表；本地副本不可删

### 7.5 通道安全

- **mTLS 双向认证**：云端与 Claw Mate 互验证书，证书由云端签发，设备绑定
- **pairing token 一次性**：用户在 Web 工作台扫码/输 token 完成配对，token 用过即焚
- **离线降级**：Claw Mate 与云端断连时，仅本地工具可执行（已授权的本地操作），不承接云端任务
- **重连限流**：异常重连做退避，防止暴力连接

### 7.6 沙箱与签名

- **Claw Mate 安装包签名**：Windows 用 EV 代码签名证书，macOS 用 Developer ID 签名 + 公证
- **MCP 插件签名**：本机 MCP 插件包要验签（弥补 QwenPaw 没做的部分）
- **本机工具进程隔离**：插件崩溃不影响 Mate 主进程，类似 QwenPaw 的"模块驱逐"策略但更严

---

## 八、典型场景链路

### 8.1 场景 1：本地文件整理

> 用户："把下载文件夹里这周的截图按日期归档到 D:/Screenshots/2026/07/"

```
1. 小莱意图识别 → 命中 "本地文件整理" skill (scope=local)
2. 校验：用户 effective skills 包含该 skill ✓
3. 路由到本机执行 → 通过 WebSocket 下发任务到 Claw Mate
4. Claw Mate 弹窗确认："列出 23 个截图文件，归档到 D:/Screenshots/2026/07/，是否允许？"
5. 用户点 [允许]
6. plugin-fs 执行 list + move 23 次
7. 本地审计记录 23 条
8. 结果回传云端："成功归档 23 个文件，跳过 2 个非图片"
9. 小莱把结果转述给用户
```

### 8.2 场景 2：Office 自动化

> 用户："把这个月销售数据从 ERP 导出，整理到 Excel 模板里，发给老板"

```
1. 小莱识别为 hybrid skill：本机导出 + 云端分析 + 本机邮件
2. Step 1 (local): plugin-app 控制 ERP 客户端导出 → CSV 落到本机临时目录
3. Step 2 (cloud): CSV 数据上传（确认后）→ 云端 LLM 清洗 + 套模板
4. Step 3 (local): plugin-office 写入 Excel 模板，plugin-app 调 Outlook 发邮件
5. 全程审计 + 每步确认
```

### 8.3 场景 3：本机脚本运行

> 用户："跑下我桌面上的 data_clean.py，把结果给我"

```
1. 识别为 local skill (scope=local)
2. Claw Mate 弹窗："执行 python ~/Desktop/data_clean.py，是否允许？"
3. 用户 [允许]
4. plugin-shell 在沙箱内执行，stdout/stderr 流式回传
5. 脚本输出经 LLM 分析后转述给用户
6. 审计记录命令、输出摘要、退出码
```

### 8.4 场景 4：跨应用工作流（RPA-lite）

> 用户："每天 9 点，从 OA 系统拉待办，整理后发飞书消息给我"

```
1. 识别为自动化工作流（08 方案）+ 本机操作（09 方案）
2. 调度器在 09:00 触发 hybrid skill
3. Step 1 (local): plugin-browser 自动化 OA 系统（或 plugin-app 操作 OA 客户端）
4. Step 2 (cloud): LLM 整理待办摘要
5. Step 3 (cloud): 通过 lark-im skill 发飞书消息
6. 全程审计 + 失败重试 + 告警
```

---

## 九、实施路径

### Phase 0：POC（2 周）

| 任务 | 交付物 |
|---|---|
| Tauri 桌面客户端骨架（托盘 + 配对） | 可登录、可显示"已连接" |
| WebSocket + mTLS 通道打通 | 云端能下发 ping，Mate 能回 pong |
| 一个本机 MCP 插件：plugin-fs（只读） | 云端 LLM 能调 `fs.list` 列出本机目录 |
| 操作审计本地 SQLite | 全部调用留痕 |

**验收**：用户在 Web 工作台问"列下我 D 盘根目录有什么"，Mate 列出目录。

### Phase 1：MVP（4 周）

| 任务 | 交付物 |
|---|---|
| plugin-fs 完整（read/write/move/delete） | L1 写操作 + 确认 UI |
| plugin-shell（allowlist） | L2 shell + 每次确认 |
| plugin-app（应用启动 + 透传参数） | L2 应用 |
| plugin-clip / plugin-notify | L0/L1 |
| 权限管理 UI（路径前缀、命令白名单） | 用户可配置 |
| 操作确认弹窗 + 倒计时 | L1/L2 体验完整 |
| 云端表 `mcp_user_device` / `mcp_local_op_audit` | 设备配对 + 审计上报 |
| 技能市场 `scope` 字段 | 03 方案扩展 |
| 安装包签名（Windows EV / macOS 公证） | 防 SmartScreen 拦截 |

**验收**：办公族用户能用 Claw Mate 完成日常 60% 的本机文件/shell 任务。

### Phase 2：Office / 浏览器自动化（6 周）

| 任务 | 交付物 |
|---|---|
| plugin-office（Word/Excel/PPT，COM / AppleScript） | L3 Office 自动化 |
| plugin-browser（CDP 控制本机 Chrome/Edge） | L3 浏览器自动化 |
| 跨应用工作流编排 | hybrid skill 链路 |
| 操作预览 UI（路径、命令、参数全展示） | L3 体验完整 |
| 系统服务（Windows Service / launchd） | 开机自启 + 长任务 |

**验收**：场景 8.2、8.4 端到端跑通。

### Phase 3：RPA-lite（8 周）

| 任务 | 交付物 |
|---|---|
| 录制器（用户操作 → skill 草稿） | 与 08 自动化工作流协同 |
| plugin-ui（轻量 GUI 自动化，优先 Windows UIA / macOS AX） | L4 但严格 allowlist |
| 跨 OS 适配（mac 完整支持） | Linux 视需求 |
| 企业策略下发（admin 配置 allowlist 模板） | 多租户管理 |
| 离线任务队列 | Mate 断网时缓存任务 |

**验收**：可替代部分轻量 RPA 场景，但**不与 UiPath 正面对抗**——定位仍是"AI 决策驱动的助手"，不是"无代码流程录制平台"。

---

## 十、风险与对策

| 风险 | 影响 | 对策 |
|---|---|---|
| 安全误授权导致数据泄露 | 高 | 默认拒绝 + allowlist + 审计 + 企业策略下发 |
| OS 升级破坏兼容 | 中 | CI 跑多 OS 版本 + Tauri 跨平台抽象 + 自动更新 |
| 用户对"AI 操作本机"有抵触 | 高 | 渐进式权限（L0 → L4）+ 全程可见审计 + 一键撤销 |
| 性能：WebSocket 通道延迟 | 中 | 本地工具优先批量化、流式 stdout、避免频繁小调用 |
| 与 OS 厂商 Copilot 之争 | 中 | 不正面对抗，定位"跨 OS + 企业私有化"差异化 |
| 与企业 RPA 部门冲突 | 中 | 互补定位：RPA 走稳定流程，Mate 走 AI 决策 |
| 签名证书成本 | 低 | EV 证书年费可控，分摊到企业订阅 |
| 合规（GDPR / 个保法） | 高 | 本机数据默认不上传 + 审计可导出 + 私有化部署 |
| 多 OS 客户端维护成本 | 中 | Tauri 共享核心 + OS 适配层薄封装 |
| 插件供应链安全 | 高 | 插件签名 + 仓库审核 + 白名单分发 |

---

## 十一、与现有架构的关系

| 现有方案 | 与本方案的关系 |
|---|---|
| **01 智能路由** | 小莱路由命中 `scope=local` skill 时，走本机通道而非云端 MCP；路由策略不变，只是分发目标多一个 |
| **03 技能市场** | `mcp_skill` 加 `scope` 字段（cloud/local/hybrid）；用户安装技能时不感知本机/云端，但 UI 标签提示 |
| **07 历史会话** | 本机操作的审计 ID 关联到会话，会话恢复时可重放本机操作（受 allowlist 约束） |
| **08 自动化工作流** | 自动化触发器可调度 hybrid skill，本机代理是端云协同工作流的执行末端 |
| **09 调度执行模型** | 本机代理是云端调度器的一个执行目标，调度器需感知"设备在线状态" |
| **04 QwenPaw 分析** | 借鉴其 Tauri 形态、shell/文件工具、桌面 pet UX；规避其无沙箱、无签名、无 lock 文件等问题 |

---

## 附录 A：与 QwenPaw 的对比

| 维度 | QwenPaw | Claw Mate |
|---|---|---|
| 形态 | Tauri 桌面客户端 | Tauri 桌面客户端（借鉴） |
| 通道 | 无（本地 LLM 直跑） | WebSocket + mTLS 与云端 |
| 工具协议 | 自有 plugin API | MCP（与云端统一） |
| 隔离 | 主进程共享 | 插件进程隔离 + allowlist |
| 签名 | 无 | EV 代码签名 + 公证 |
| 用户 | 个人开发者 | 企业用户 |
| 部署 | 单机 | 私有化/混合云 |

## 附录 B：技能市场 `scope` 字段定义

```sql
ALTER TABLE `mcp_skill`
  ADD COLUMN `scope` VARCHAR(20) NOT NULL DEFAULT 'cloud'
  COMMENT 'cloud(云端执行) / local(本机执行) / hybrid(端云协同)'
  AFTER `kind`;
```

API 响应示例：

```json
{
  "skillId": 42,
  "name": "本地文件归档",
  "scope": "local",
  "scopeLabel": "本机执行",
  "requires": ["local-bridge:fs"]
}
```

## 附录 C：配置项

```yaml
liteknow:
  claw-mate:
    enabled: true
    channel:
      ws-url: wss://example.com/mate/ws   # WebSocket 端点（部署时替换为实际地址）
      mtls: true
      heartbeat-seconds: 30
    pairing:
      token-ttl-seconds: 300                        # 配对 token 有效期
      one-time-use: true
    audit:
      local-retention-days: 90                      # 本地审计保留
      cloud-report-batch-size: 50                   # 批量上报
    permission:
      default-action: deny                          # 默认拒绝
      l1-remember-session: true                     # L1 可勾"本次会话不再问"
      l2-always-confirm: true
    path-allowlist-defaults:                        # 默认路径白名单
      - "~/Documents"
      - "~/Downloads"
      - "D:/Projects"
```

---

## 一句话总结

**Claw Mate = 企业级、端云协同、MCP 协议统一的本机代理客户端**——把云端技能市场的安装/路由能力延伸到用户桌面，让 LiteClaw 从"会聊天的 RAG 引擎"升级为"会动手的企业助手"。
