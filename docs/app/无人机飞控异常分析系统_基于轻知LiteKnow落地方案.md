# 无人机飞控异常智能分析系统 — 基于轻知 LiteKnow 落地方案

> 场景：无人机飞行管控平台收到异常上报，自动分析根因、给出解决方案，事后沉淀为知识形成闭环

---

## 目录

1. [场景与痛点](#1-场景与痛点)
2. [整体架构](#2-整体架构)
3. [MCP 工具层设计](#3-mcp-工具层设计)
4. [知识库设计](#4-知识库设计)
5. [专家团队模板](#5-专家团队模板)
6. [处理流程详解](#6-处理流程详解)
7. [事后沉淀与自我迭代](#7-事后沉淀与自我迭代)
8. [Skill 包封装](#8-skill-包封装)
9. [验收标准](#9-验收标准)

---

## 1. 场景与痛点

### 1.1 业务背景

无人机飞行管控平台每天处理大量飞行任务，飞控系统、数传链路、电池、电机等任何一个环节出问题都可能导致任务中断或安全事故。当前痛点：

| 痛点 | 说明 |
|------|------|
| 排查依赖专家经验 | 异常分析高度依赖资深飞手和硬件工程师，新人无法独立处理 |
| 信息分散 | 异常描述在 IM、log 在飞控、图片在手机，需要人工汇总 |
| 重复排查 | 同类故障反复出现（如 GPS 信号丢失），每次重新排查 |
| 知识流失 | 工程师离职带走经验，新人不具备历史故障的上下文 |
| 响应慢 | 从接到异常报告到给出方案，平均耗时 2-4 小时 |

### 1.2 输入输出定义

```
输入（用户提供）：
  ├─ 异常描述文本    "飞机飞行中突然失去 GPS 信号，进入悬停模式"
  ├─ 异常截图       地面站界面截图 / 飞控报错弹窗
  └─ 飞控日志片段    .bin / .ulg / .csv 格式的飞控日志

输出（系统自动生成）：
  ├─ 异常分类          GPS 信号丢失 / IMU 故障 / 电机堵转 / 通信中断 / 电池欠压
  ├─ 根因分析          基于 log + 图片 + 描述的综合判断
  ├─ 解决方案          操作步骤 + 需更换的硬件件号 + 参数调整建议
  ├─ 置信度评分        分析结果的可信程度
  └─ 相似历史案例       关联此前处理过的同类故障及处理结果
```

### 1.3 与 LiteKnow 能力的映射

| 场景需求 | LiteKnow 能力 | 说明 |
|---------|--------------|------|
| 多模态输入处理 | MCP 工具（OCR / 日志解析） | 截图通过 OCR 提取文字，日志通过解析器提取关键参数 |
| 知识检索 | RAG + 向量知识库 | 搜索历史故障案例、飞控手册、硬件规格 |
| 多步推理 | Agent ReAct Loop | 逐步分析：收集信息 → 诊断 → 定位 → 出方案 |
| 多专家协作 | 专家团队模板 | 飞控专家 + 硬件专家 + 环境专家并行分析 |
| 事后知识沉淀 | Skill 自迭代 | 分析完成的案例自动入库，同类故障可复用 |
| 知识库管理 | 知识空间 | 按机型/部件/故障类型组织案例库 |

---

## 2. 整体架构

```
┌─────────────────────────────────────────────────────────────────────┐
│  用户上报层                                                          │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────────────────┐  │
│  │ 异常描述文本   │  │ 异常截图      │  │ 飞控日志（.ulg/.bin）    │  │
│  │（IM/工单输入） │  │（地面站截图）  │  │（从飞控下载）            │  │
│  └──────┬───────┘  └──────┬───────┘  └──────────┬───────────────┘  │
├─────────┴─────────────────┴─────────────────────┴──────────────────┤
│                                                                      │
│  AgentController.callAgent()  ← 单一入口 ReAct Loop                │
│    │                                                                │
│    ├─ IntentClassifier 匹配 → "drone_anomaly_analysis" 模板         │
│    │                                                                │
│    ▼                                                                │
│  ┌─────────────────────────────────────────────────────────────────┐│
│  │  专家团队模板: drone_expert_team                                 ││
│  │                                                                  ││
│  │  Stage 1（并行预处理）:                                           ││
│  │  ├─ sub_agent: log_parser       ← 解析飞控日志                   ││
│  │  ├─ sub_agent: screenshot_ocr   ← OCR 提取截图信息               ││
│  │  └─ sub_agent: case_retriever  ← 检索相似历史案例                ││
│  │                                                                  ││
│  │  Stage 2（并行分析）:                                             ││
│  │  ├─ sub_agent: flight_dynamics_expert  ← 飞行动力学分析          ││
│  │  ├─ sub_agent: hardware_expert         ← 硬件故障诊断            ││
│  │  └─ sub_agent: communication_expert    ← 通信链路分析            ││
│  │                                                                  ││
│  │  Stage 3（汇总）:                                                ││
│  │  └─ sub_agent: analyst_concluder       ← 综合分析出报告          ││
│  └─────────────────────────────────────────────────────────────────┘│
│    │                                                                │
│    ▼                                                                │
│  ┌─────────────────────────────────────────────────────────────────┐│
│  │  事后处理（异步）:                                               ││
│  │  ├─ 分析结果写入知识库 → agent_long_term_memory                  ││
│  │  ├─ 更新案例库 → kb_document（案例分类）                          ││
│  │  └─ 自迭代检测 → 频繁模式沉淀为 Skill/模板                        ││
│  └─────────────────────────────────────────────────────────────────┘│
└─────────────────────────────────────────────────────────────────────┘
```

### 2.1 与 LiteKnow 各模块的对应关系

```
LiteKnow 模块                      本场景中的角色
───────────────                    ────────────────
AgentController + ReAct Loop       异常分析的统一入口和推理引擎
RAG 知识库                         存储飞控手册、历史案例、硬件规格
MCP 插件                           日志解析、OCR、案例检索等工具
Skill                              封装「无人机异常分析」能力包
专家团队模板                       编排飞控/硬件/通信专家的并行分析
Memory 系统                       L2 长期记忆沉淀典型案例
自迭代                              频繁故障模式自动建议为 Skill/模板
RBAC + 审批                        分析报告审核、案例入库审批
前端（Vue3）                        异常工单看板、分析结果展示、案例管理
```

---

## 3. MCP 工具层设计

### 3.1 工具清单

```yaml
# tools/drone-log-parser/drone_log_parser.yaml
name: drone_log_parser
description: "解析无人机飞控日志文件，提取关键参数和异常事件"
input:
  - name: file_content
    type: string
    description: "飞控日志文件内容（base64 编码）"
  - name: file_format
    type: string
    enum: [ulg, bin, csv, tlog]
    description: "日志文件格式"
output:
  - summary: 飞行概要（时长、里程、最高高度等）
  - events: 异常事件列表（时间戳 + 事件类型 + 参数）
  - sensor_data: 关键传感器数据（IMU/GPS/气压计/磁力计）
  - motor_output: 电机输出曲线
  - flight_mode: 飞行模式变更记录
```

```yaml
# tools/drone-screenshot-ocr/drone_screenshot_ocr.yaml
name: drone_screenshot_ocr
description: "识别无人机地面站截图中的文字和告警信息"
input:
  - name: image_url
    type: string
    description: "截图文件 URL"
output:
  - raw_text: 识别出的所有文字
  - alerts: 告警信息列表
  - telemetry_values: 遥测数值（高度/速度/卫星数/电压等）
```

```yaml
# tools/drone-case-search/drone_case_search.yaml
name: drone_case_search
description: "搜索历史异常案例库，查找相似故障及处理方案"
input:
  - name: query
    type: string
    description: "搜索关键词，如'GPS信号丢失 M210'"
  - name: drone_model
    type: string
    required: false
    description: "按机型过滤"
  - name: fault_type
    type: string
    required: false
    enum: [gps, imu, motor, battery, comm, esc, fc]
    description: "按故障类型过滤"
output:
  - cases: 相似案例列表（含根因、方案、效果评分）
```

### 3.2 工具实现说明

```
日志解析工具:
  架构: Python MCP Plugin（mcp-pyhost）
  依赖: pyulog（解析 .ulg 格式）、pymavlink（解析 .bin/.tlog）
  核心逻辑:
    - 读取日志 → 提取时间序列数据
    - 检测已知异常模式（GPS 丢星、IMU 饱和、电压骤降等）
    - 输出结构化 JSON 供 Agent 分析

截图 OCR 工具:
  架构: Python MCP Plugin
  依赖: PaddleOCR / Surya OCR
  说明: 轻量 OCR，在 CPU 上也能运行。识别地面站截图中的告警弹窗和实时数据

案例检索工具:
  架构: Java MCP Plugin（通过 RAG 知识库）
  实现: 调用 LiteKnow 知识库的向量检索接口
  说明: 案例作为知识文档存储在知识空间中，按机型/故障类型分类
```

---

## 4. 知识库设计

### 4.1 知识空间规划

```
知识库 "无人机技术资料库"
│
├─ 飞控手册（按机型）
│   ├─ M210 RTK V2 飞控手册
│   ├─ M300 RTK 飞控手册
│   ├─ PX4 官方文档
│   └─ ArduPilot 参数说明
│
├─ 硬件规格
│   ├─ 电机规格与参数（T-Motor / DJI 各系列）
│   ├─ 电池技术参数（容量/放电倍率/循环寿命）
│   ├─ GPS 模块规格（UBLOX F9P/M9N 等）
│   └─ 数传电台参数
│
├─ 历史案例库（核心资产）
│   ├─ 2025-Q1 案例库（已积累 127 例）
│   ├─ 2025-Q2 案例库
│   └─ 2026-Q1 案例库
│
└─ 行业标准
    ├─ 无人机适航标准
    ├─ 飞控系统安全规范
    └─ 无人机故障代码手册
```

### 4.2 案例文档格式

```yaml
# 知识库中的案例文档结构
title: "M210 GPS 信号丢失故障分析与处理"
tags: [M210, GPS, 信号丢失, 故障案例]
metadata:
  drone_model: M210 RTK V2
  fault_type: gps_signal_loss
  severity: high
  occurrence_date: 2026-03-15
  operator: "某测绘公司"
  weather: "多云，城区"

content: |
  ## 故障描述
  
  2026年3月15日，某测绘公司在城区执行1:500地形图航测任务时，
  飞机起飞后约8分钟突然丢失GPS信号，飞行模式由GPS悬停自动
  切换为姿态模式（ATT），飞机开始漂移，操作员手动干预安全降落。

  ## 采集数据

  - 日志片段：见附件 M210_20260315.ulg
  - 截图：地面站截图显示GPS卫星数从18骤降至0
  - 环境：城区高楼密集，飞行高度120m

  ## 根因分析

  1. 主要成因：飞行路径经过高楼密集区，GPS信号被建筑遮挡
  2. 诱导因素：该航段GPS卫星数从18颗骤降至0颗，HDOP从0.8
     恶化至99.9
  3. 确认证据：log 中 `vehicle_gps_position` 主题在 08:23:15 开始
     连续 5 秒无更新，随后 `estimator_status.gps_fail` 置 1

  ## 解决方案

  1. 短期：飞行前确认航路不经过高楼密集区，或提高飞行高度至150m+
  2. 中期：配置视觉/激光辅助定位，GPS丢失时仍可保持位置
  3. 长期：在管控平台中预标注高风险GPS区域，自动规避

  ## 效果验证

  操作员调整航路后重新执行任务，全程GPS信号正常。
  后续此区域被标记为"GPS 高风险区"纳入知识库。
```

### 4.3 案例入库流程

```
分析报告完成
    │
    ├─ AnalystConcluder 子 Agent 执行最后一步：
    │     提取关键信息 →
    │     格式化案例文档 →
    │     调用 memory_write(importance=8) 写入长期记忆
    │
    ├─ 异步：
    │     将案例写入知识库（kb_document）
    │     自动分类到 "历史案例库/2026-Q2"
    │     建立向量索引（Milvus）
    │
    └─ 同步：
        分析报告返回给用户，附带相似案例链接
```

---

## 5. 专家团队模板

### 5.1 模板定义

```yaml
# expert-team/drone-anomaly-analysis.yaml
name: drone_anomaly_analysis
display_name: 无人机飞控异常分析专家组
description: "综合分析无人机飞控异常，定位根因并给出解决方案"
trigger_intents:
  - "无人机故障"
  - "飞控异常"
  - "飞机炸机"
  - "GPS 信号丢失"
  - "电机故障"
  - "通信中断"
  - "电池异常"
  - "无人机坠毁"
  - "分析飞控日志"
  - "无人机失控"

team:
  # === Stage 1: 并行预处理 ===

  - role: log_parser
    display: 飞控日志解析师
    agent_profile: |
      你是一名专业的飞控日志分析师。擅长读取和分析 PX4/ArduPilot/DJI 
      飞控日志文件，提取关键参数变化曲线和异常事件。
      特别注意以下指标：
      - GPS 卫星数、HDOP 突变
      - IMU 加速度计/陀螺仪饱和或数据跳变
      - 电池电压骤降、单节压差
      - 电机输出异常、ESC 报错
      - 飞行模式非预期切换
    tools: ["drone_log_parser"]
    input_from: master

  - role: screenshot_ocr
    display: 截图分析师
    agent_profile: |
      你是地面站截图分析专家，擅长从截图中提取关键信息。
      识别地面站界面中的告警弹窗、遥测数据和异常指示。
    tools: ["drone_screenshot_ocr"]
    input_from: master

  - role: case_retriever
    display: 历史案例检索师
    agent_profile: |
      你是无人机故障案例检索专家，负责搜索与当前故障最相似的历史案例。
      关注故障现象、机型、环境条件的相似度。
    tools: ["drone_case_search"]
    input_from: master

  # === Stage 2: 并行分析 ===

  - role: flight_dynamics_expert
    display: 飞行动力学专家
    agent_profile: |
      你是一名资深的无人机飞行动力学专家。基于日志解析结果和截图信息，
      从飞行控制角度分析异常原因，重点关注：
      - 飞行姿态是否异常（倾角过大、偏航漂移）
      - GPS/视觉定位是否正常
      - 飞控状态机切换是否合理
      - 控制回路参数是否超出安全边界
    tools: ["kb_search"]
    input_from: [log_parser, screenshot_ocr, case_retriever]

  - role: hardware_expert
    display: 无人机硬件专家
    agent_profile: |
      你是一名无人机硬件故障诊断专家。从硬件角度分析故障根因：
      - 电机/电调是否存在堵转、过热、缺相
      - 电池是否鼓包、欠压、内阻异常
      - IMU 传感器是否漂移或饱和
      - GPS 天线是否被遮挡或损坏
      - 线路连接是否松动
    tools: ["kb_search"]
    input_from: [log_parser, screenshot_ocr, case_retriever]

  - role: communication_expert
    display: 通信链路专家
    agent_profile: |
      你是一名无人机通信系统专家，分析数传/图传链路异常：
      - 遥控器信号 RSSI 是否正常
      - 数传链路丢包率是否超标
      - 是否受到同频干扰
      - 天线方向是否合理
      - 是否存在遥控失控保护触发
    tools: ["kb_search"]
    input_from: [log_parser, screenshot_ocr]

  # === Stage 3: 汇总 ===

  - role: analyst_concluder
    display: 首席分析师
    agent_profile: |
      你是一名经验丰富的无人机故障首席分析师。你的职责是整合所有专家的
      分析结果，做出最终判断并输出报告。注意：
      - 综合飞行动力学、硬件、通信三个角度的分析
      - 区分主因和诱因
      - 给出可操作的解决方案（按紧急程度排序）
      - 标明置信度
      - 引用最相似的 1-2 个历史案例
    tools: ["docx_generator"]
    input_from: [flight_dynamics_expert, hardware_expert, communication_expert]

flow:
  - stage: 1
    parallel: true                  # 三个预处理并行执行
    tasks: [log_parser, screenshot_ocr, case_retriever]
  - stage: 2
    parallel: true                  # 三个分析专家并行
    tasks: [flight_dynamics_expert, hardware_expert, communication_expert]
  - stage: 3
    parallel: false                 # 首席分析师串行汇总
    tasks: [analyst_concluder]

aggregation:
  strategy: pass_through            # 直接使用 analyst_concluder 的输出
  output_format: "异常分析报告"
```

### 5.2 模板匹配逻辑

```
用户上报异常：
  "飞机飞到一半突然 GPS 没了，悬停了一下开始漂移，还好切了手动救回来"
    │
    ▼
IntentClassifier 匹配 trigger_intents
    │
    ├─ 命中 "GPS 信号丢失" → 匹配 drone_anomaly_analysis 模板
    │     └─ 直接走模板模式（确定性编排）
    │
    ├─ 命中 "无人机故障"   → 匹配 drone_anomaly_analysis 模板
    │     └─ 同上
    │
    ├─ 未命中任何模板关键词
    │     └─ 自由模式：tools 中加入 sub_agent，LLM 自主决定是否调用
    │
    └─ 置信度过低（< 0.6）
          └─ 提示用户补充信息，或转人工
```

---

## 6. 处理流程详解

### 6.1 完整时序

```
用户: "飞机起飞后8分钟GPS丢失，帮忙分析原因"
  附: 截图.jpg + flight_log.ulg
    │
    ▼
AgentController.callAgent()
    │
    ├─ ① IntentClassifier → 匹配 "drone_anomaly_analysis"
    │
    ├─ ② 模板模式启动：
    │
    ├─ Stage 1（并行）:
    │   ├─ log_parser: 解析 .ulg → 输出结构化的传感器数据
    │   │     └─ "GPS 卫星数: 18→0, HDOP: 0.8→99.9, 08:23:15 开始丢失"
    │   ├─ screenshot_ocr: OCR 截图 → 提取告警文字
    │   │     └─ "GPS signal weak!  Position accuracy degraded"
    │   └─ case_retriever: 搜索历史案例
    │         └─ "M210 GPS 信号丢失（2025-11-20）相似度 87%"
    │
    ├─ Stage 2（并行）:
    │   ├─ flight_dynamics_expert:
    │   │     └─ "GPS 丢失后飞行模式从 GPS 悬停切为 ATT，飞机开始漂移，
    │   │          姿态角从 2° 增大到 15°，操作员及时切手动挽回"
    │   ├─ hardware_expert:
    │   │     └─ "GPS 天线安装位置正常，历史飞行中无同类问题。
    │   │          当天天气多云，非硬件故障。推断为环境遮挡"
    │   └─ communication_expert:
    │         └─ "数传链路 RSSI 正常，非通信问题。遥控器信号 -45dBm 正常"
    │
    ├─ Stage 3（汇总）:
    │   └─ analyst_concluder:
    │         └─ 输出完整分析报告
    │
    ├─ ④ 返回报告给用户
    │
    └─ ⑤ 异步：
          ├─ memory_write: 保存关键结论到长期记忆
          └─ kb_document: 案例写入知识库
```

### 6.2 分析报告输出示例

```json
{
  "report_id": "drone-20260612-001",
  "analysis_time": "2026-06-12T14:30:00+08:00",
  "status": "completed",

  "fault_classification": {
    "primary": "gps_signal_loss",
    "secondary": ["flight_mode_transition", "position_loss"],
    "severity": "high"
  },

  "root_cause": {
    "main": "飞行路径经过高楼密集区，GPS 信号被建筑物遮挡导致卫星数骤降至0",
    "contributing_factors": [
      "飞行高度120m低于周边建筑",
      "未启用视觉辅助定位"
    ],
    "evidence": [
      "08:23:15 GPS 卫星数 18→0（log 确认）",
      "HDOP 从 0.8 恶化至 99.9",
      "截图显示 'GPS signal weak' 告警",
      "同期 IMU/气压计数据正常，排除飞控本身故障"
    ],
    "confidence": 0.92
  },

  "solution": {
    "immediate": [
      "当前飞行器使用 ATT 模式手动降落，检查 GPS 天线连接"
    ],
    "short_term": [
      "避免在密集城区低空（<150m）执行 GPS 相关任务",
      "飞行前检查航路是否经过高风险区域"
    ],
    "long_term": [
      "配置视觉/激光辅助定位（若硬件支持）",
      "在管控平台中标注城区 GPS 高风险区域"
    ]
  },

  "referenced_cases": [
    {
      "case_id": "KC-20251120-003",
      "title": "M210 GPS 信号丢失（城区环境）",
      "similarity": 0.87,
      "link": "/knowledge/cases/KC-20251120-003"
    }
  ],

  "knowledge_actions": [
    "自动保存为案例 → KC-20260612-001",
    "更新 GPS 高风险区域标记：东经 113.XXX, 北纬 23.XXX"
  ]
}
```

### 6.3 异常处理

| 场景 | 处理方式 |
|------|---------|
| 日志格式无法识别 | 返回 "无法解析日志格式，请确认文件为 .ulg/.bin/.csv" |
| OCR 识别结果为空 | 跳过截图分析，标注 "截图分析跳过"，其他专家继续 |
| 无相似历史案例 | case_retriever 返回 "无高相似度案例"，其他专家按正常流程分析 |
| 多个专家结论矛盾 | analyst_concluder 综合判断，标注分歧点，给出主要结论和次要结论 |
| 置信度整体偏低（< 0.6） | 输出中标注 "建议人工复核"，标记为待审核状态 |

---

## 7. 事后沉淀与自我迭代

### 7.1 知识沉淀路径

```
分析报告生成
    │
    ├─ ① memory_write（L2 长期记忆）
    │     └─ type: fact, importance: 8
    │     └─ "M210 在城区低空飞行 GPS 信号丢失，原因为建筑遮挡"
    │     └─ 写入 agent_long_term_memory，下轮对话自动注入
    │
    ├─ ② 案例入库（知识库文档）
    │     ├─ 调用 kb_document.create()
    │     ├─ 分类: 历史案例库/2026-Q2
    │     ├─ 标签: [M210, GPS, 信号丢失, 城区环境]
    │     └─ 建立向量索引，供后续检索
    │
    └─ ③ 模型微调素材（可选）
          └─ 大量同类案例可转为模型微调的输入-output 对
```

### 7.2 自迭代触发

```
SkillAutoDiscoveryTrigger 在每次分析完成后检查：

触发条件 1: complex_task
  ─ 本次分析共调用 7 次工具（3 预处理 + 3 分析 + 1 汇总）
  ─ LLM 评估：此流程可复用于同类故障 → 建议创建 Skill

触发条件 2: repeat_pattern
  ─ 本周内 "GPS 信号丢失" 出现 5 次
  ─ → 建议创建 "GPS 信号丢失专项分析" 专家团队模板
  ─ → 推送给管理员审批
      ├─ 包含默认的排查步骤和参数
      └─ 审批通过后，下次 GPS 故障直接进专用模板

触发条件 3: user_feedback
  ─ 用户对分析结果点赞 → 此案例标记为高质量
  ─ 用户对分析结果点踩并给出正确答案 → 自动更新案例库，修正相似度权重
```

### 7.3 长期效果

```
第 1 个月（冷启动）:
  - 人工梳理 50 例历史典型故障入库
  - 系统预置 3 个基础专家团队模板
  - 每次分析都需要 Stage 1/2/3 全部执行

第 3 个月:
  - 积累 200+ 案例
  - 重复故障（如 GPS 信号丢失）已有 87% 匹配到历史案例
  - 综合分析速度从 5 分钟降至 2 分钟（向量检索取代部分 Agent 推理）

第 6 个月:
  - 积累 500+ 案例，覆盖 90% 常见故障
  - 自动沉淀 20+ 专项模板（GPS 专项、电池专项、通信专项...）
  - 已有 40% 的故障走「直接匹配历史案例出方案」路径，不需要完整分析流程
```

---

## 8. Skill 包封装

### 8.1 SKILL.md

```yaml
---
name: drone_anomaly_analysis
display_name: 无人机飞控异常分析
version: 1.0.0
category: operations
icon: drone
provenance: system
state: published

dependencies:
  tools:
    - drone_log_parser
    - drone_screenshot_ocr
    - drone_case_search
  skills: []
  scripts: []

execution_rules:
  approval: none
  max_calls_per_session: 20
  timeout_seconds: 300
  parallel_stages: true

tags:
  - drone
  - fault_analysis
  - operations
  - aerospace

permissions:
  roles:
    - admin
    - operator
    - engineer
---

## Description

无人机飞控异常智能分析系统。用户提供异常描述、截图和飞控日志，
系统自动从飞行动力学、硬件、通信三个维度综合分析，定位根因并给出解决方案。

## Prompt Hint

当用户描述无人机飞行异常、要求分析飞控日志、排查炸机原因、
或上传飞控数据文件时使用此 Skill。支持 .ulg/.bin/.csv 日志格式。

## Execution Rules

### 调用限制
- 单次分析建议不超过 300 秒
- 日志文件建议不超过 50MB
- 并发分析任务不超过 5 个

### 数据安全
- 日志文件和截图仅在分析期间缓存，分析完成后自动清理
- 案例入库前经脱敏处理（去除敏感位置信息）
```

### 8.2 预置的专家团队模板（随 Skill 发布）

```yaml
# 模板 1：通用异常分析（完整 3 阶段）
name: drone_general_analysis
display_name: 无人机通用异常分析
          # （完整 3 阶段，如上文 5.1 定义）

# 模板 2：GPS 信号丢失专项（精简 2 阶段）
name: gps_loss_specialist
display_name: GPS 信号丢失专项
team:
  - role: log_gps_check
  - role: environment_analyzer
  - role: gps_concluder
flow:
  - stage: 1, parallel: [log_gps_check, environment_analyzer]
  - stage: 2, parallel: false, [gps_concluder]

# 模板 3：电机/动力系统专项
name: motor_failure_specialist
display_name: 电机故障专项分析
          # ......

# 模板 4：通信链路专项
name: comm_loss_specialist
display_name: 通信链路异常专项
          # ......
```

---

## 9. 验收标准

### 9.1 功能验收

| # | 验收项 | 预期结果 |
|---|--------|---------|
| 1 | 上传 .ulg 日志 + 描述文本 | 自动分析并输出结构化报告 |
| 2 | 上传截图 + 描述文本（无日志） | OCR 提取截图信息，结合描述分析 |
| 3 | 只提供描述文本 | 基于知识库检索给出初步判断 |
| 4 | 已入库的同类故障复现 | 匹配到历史案例，报告包含案例引用 |
| 5 | 分析报告生成 | 包含根因、证据、解决方案、置信度 |
| 6 | 案例自动入库 | 知识库中可检索到新案例 |

### 9.2 质量验收

| # | 指标 | 目标值 |
|---|------|--------|
| 1 | 常见故障（GPS/IMU/电池）根因定位准确率 | ≥ 85% |
| 2 | 端到端分析耗时 | ≤ 5 分钟 |
| 3 | 案例检索 Top-3 命中率 | ≥ 90% |
| 4 | 用户对分析结果的满意度 | ≥ 80% |
| 5 | 新案例入库后 24h 内可检索 | 即时生效 |

### 9.3 迭代目标

| 阶段 | 时间 | 目标 |
|------|------|------|
| Phase 1 MVP | 第 1-2 周 | 基础 3 阶段分析流程跑通，预置 50 例训练案例 |
| Phase 2 知识积累 | 第 3-4 周 | 案例库扩充至 200+，GPS/IMU/电池专项模板上线 |
| Phase 3 自迭代 | 第 5-6 周 | 自迭代检测启动，自动沉淀模板和案例 |
| Phase 4 精细化 | 第 7-8 周 | 置信度体系完善，用户反馈闭环，准确率 ≥ 85% |

---

> 文档版本：v1.0 · 最后更新：2026-06-12
