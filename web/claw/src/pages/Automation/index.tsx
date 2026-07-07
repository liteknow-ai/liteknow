import { useState, useMemo, useEffect, useCallback } from "react";
import {
  Button,
  Card,
  Tag,
  Dropdown,
  Empty,
  Badge,
  Tooltip,
  List,
  Switch,
  Modal,
  Form,
  Input,
  Select,
  TimePicker,
  message,
  Spin,
} from "antd";
import {
  PlayCircleOutlined,
  MoreOutlined,
  PlusOutlined,
  ClockCircleOutlined,
  CheckCircleOutlined,
  SettingOutlined,
  ThunderboltOutlined,
  CalendarOutlined,
  FileTextOutlined,
  RobotOutlined,
  BellOutlined,
  CodeOutlined,
  DatabaseOutlined,
  EditOutlined,
  DeleteOutlined,
  AppstoreOutlined,
  MessageOutlined,
  InfoCircleOutlined,
  CloseOutlined,
  CloseCircleFilled,
} from "@ant-design/icons";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";
import styles from "./index.module.less";
import { automationApi } from "../../api/modules/automation";
import { runtimeApi, templateApi } from "../../api/modules/automation";
import type { WorkflowVO, ExecutionVO, WorkflowConfig, TemplateVO } from "../../api/modules/automation";
import { pageRecords } from "../../api/modules/liteknow";

dayjs.extend(relativeTime);

/** 前端 UI 模型（对 WorkflowVO 的增强，补充图标、触发文本等 UI 派生字段） */
interface WorkflowUI {
  id: string;
  name: string;
  description: string;
  icon: React.ReactNode;
  iconBg: string;
  iconColor: string;
  status: "active" | "paused";
  lastRun: string | null;
  nextRun: string | null;
  successRate: number;
  totalRuns: number;
  category: string;
  trigger: string;
  triggerType: "scheduled" | "manual" | "event";
  updatedAt: string;
  prompt: string;
  config: WorkflowConfig | null;
  mode: string;
  runtime: string;
}

interface FormValues {
  name: string;
  description: string;
  category: string;
  triggerType: "scheduled" | "manual" | "event";
  cronExpression?: string;
  enabled: boolean;
  scheduleType?: "daily" | "weekly" | "monthly";
  scheduleTime?: dayjs.Dayjs;
  scheduleDays?: number[];
  scheduleDayOfMonth?: number;
  prompt?: string;
  mode?: "work" | "code";
  model?: string;
  runtime?: "cloud" | "local";
}

const iconMap: Record<string, { icon: React.ReactNode; bg: string; color: string }> = {
  news: { icon: <NewspaperOutlined />, bg: "#e6f7ff", color: "#1890ff" },
  check: { icon: <CheckCircleOutlined />, bg: "#f6ffed", color: "#52c41a" },
  file: { icon: <FileTextOutlined />, bg: "#fff7e6", color: "#fa8c16" },
  database: { icon: <DatabaseOutlined />, bg: "#f9f0ff", color: "#722ed1" },
  bell: { icon: <BellOutlined />, bg: "#fff1f0", color: "#f5222d" },
  code: { icon: <CodeOutlined />, bg: "#e6fffb", color: "#13c2c2" },
  robot: { icon: <RobotOutlined />, bg: "#e6f7ff", color: "#1890ff" },
  calendar: { icon: <CalendarOutlined />, bg: "#f9f0ff", color: "#722ed1" },
  app: { icon: <AppstoreOutlined />, bg: "#fff7e6", color: "#fa8c16" },
  thunder: { icon: <ThunderboltOutlined />, bg: "#fffbe6", color: "#faad14" },
};

const defaultIcon = iconMap.robot;

const weekDays = [
  { key: 1, label: "一" },
  { key: 2, label: "二" },
  { key: 3, label: "三" },
  { key: 4, label: "四" },
  { key: 5, label: "五" },
  { key: 6, label: "六" },
  { key: 0, label: "日" },
];

type TabKey = "workflows" | "templates" | "history";
type FilterStatus = "all" | "active" | "paused";
type ModalMode = "create" | "edit";

/** 根据 config 生成触发文本 */
function describeTrigger(config: WorkflowConfig | null): string {
  if (!config) return "手动触发";
  if (config.triggerType === "manual") return "手动触发";
  if (config.triggerType === "event") return "事件触发";
  const sc = config.scheduleConfig;
  if (!sc) return "定时触发";
  const time = sc.time || "09:00";
  if (sc.type === "daily") return `每天 ${time}`;
  if (sc.type === "weekly") {
    const days = (sc.daysOfWeek || [])
      .map((d) => weekDays.find((w) => w.key === d)?.label || "")
      .filter(Boolean)
      .join("");
    return `每周${days} ${time}`;
  }
  if (sc.type === "monthly") {
    const day = sc.dayOfMonth || 1;
    return `每月${day}日 ${time}`;
  }
  return `定时 ${time}`;
}

/** 生成定时信息文本（周期 + 下次时间） */
function buildScheduleInfo(wf: WorkflowUI): string {
  const triggerText = wf.trigger;
  if (wf.triggerType === "scheduled" && wf.nextRun) {
    const nextRunText = dayjs(wf.nextRun).format("MM-DD HH:mm");
    return `${triggerText} · 下次 ${nextRunText}`;
  }
  return triggerText;
}

/** 从 config.icon 解析图标 */
function resolveIcon(config: WorkflowConfig | null) {
  const key = config?.icon || "";
  return iconMap[key] || defaultIcon;
}

function mapWorkflowVO(vo: WorkflowVO): WorkflowUI {
  const cfg = vo.config || {};
  const iconResolved = resolveIcon(cfg);
  return {
    id: vo.id,
    name: vo.name,
    description: vo.description || "",
    icon: iconResolved.icon,
    iconBg: iconResolved.bg,
    iconColor: iconResolved.color,
    status: vo.status === "active" ? "active" : "paused",
    lastRun: vo.lastRunTime,
    nextRun: vo.nextRunTime,
    successRate: vo.successRate,
    totalRuns: vo.totalRuns,
    category: cfg.category || "未分类",
    trigger: describeTrigger(cfg),
    triggerType: cfg.triggerType || "manual",
    updatedAt: vo.updateTime || "",
    prompt: cfg.prompt || "",
    config: vo.config,
    mode: cfg.mode || "work",
    runtime: cfg.runtime || "cloud",
  };
}

function AutomationPage() {
  useTranslation();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<TabKey>("workflows");
  const [statusFilter, setStatusFilter] = useState<FilterStatus>("all");
  const [selectedExecutionId, setSelectedExecutionId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<ModalMode>("create");
  const [editingWorkflow, setEditingWorkflow] = useState<WorkflowUI | null>(null);
  const [form] = Form.useForm<FormValues>();

  // Watch form fields for schedule type rendering
  const scheduleType = Form.useWatch("scheduleType", form);
  const scheduleDays = Form.useWatch("scheduleDays", form);
  const scheduleDayOfMonth = Form.useWatch("scheduleDayOfMonth", form);

  // API state
  const [workflows, setWorkflows] = useState<WorkflowUI[]>([]);
  const [executions, setExecutions] = useState<ExecutionVO[]>([]);
  const [loading, setLoading] = useState(false);
  const [execLoading, setExecLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Template state
  const [templates, setTemplates] = useState<TemplateVO[]>([]);
  const [templateLoading, setTemplateLoading] = useState(false);

  /** 获取模板列表 */
  const fetchTemplates = useCallback(async () => {
    setTemplateLoading(true);
    try {
      const res = await templateApi.listTemplates();
      setTemplates(res);
    } catch (e) {
      console.error("获取模板列表失败", e);
    } finally {
      setTemplateLoading(false);
    }
  }, []);

  /** 获取工作流列表 */
  const fetchWorkflows = useCallback(async () => {
    setLoading(true);
    try {
      const res = await automationApi.listWorkflows({ page: 1, size: 100 });
      const list = pageRecords(res).map(mapWorkflowVO);
      setWorkflows(list);
    } catch (e) {
      console.error("获取工作流列表失败", e);
      message.error("获取工作流列表失败");
    } finally {
      setLoading(false);
    }
  }, []);

  /** 获取执行记录 */
  const fetchExecutions = useCallback(async () => {
    setExecLoading(true);
    try {
      const res = await automationApi.listExecutions({ page: 1, size: 50 });
      setExecutions(pageRecords(res));
    } catch (e) {
      console.error("获取执行记录失败", e);
    } finally {
      setExecLoading(false);
    }
  }, []);

  /** 获取某个工作流的执行记录（用于详情抽屉） */
  const fetchWorkflowExecutions = useCallback(async (workflowId: string) => {
    try {
      return await automationApi.getExecutionHistory(workflowId, 5);
    } catch {
      return [];
    }
  }, []);

  useEffect(() => {
    fetchWorkflows();
    fetchExecutions();
  }, [fetchWorkflows, fetchExecutions]);

  // 切换到模板 Tab 时加载模板
  useEffect(() => {
    if (activeTab === "templates") {
      fetchTemplates();
    }
  }, [activeTab, fetchTemplates]);

  // 心跳：每 30 秒通知后端前端在线（用于 local 类型工作流的心跳保护）
  useEffect(() => {
    const id = setInterval(() => {
      runtimeApi.heartbeat(1).catch(() => {/* 忽略心跳失败 */});
    }, 30_000);
    return () => clearInterval(id);
  }, []);

  const filteredWorkflows = useMemo(() => {
    return workflows.filter((wf) => {
      if (statusFilter !== "all" && wf.status !== statusFilter) return false;
      return true;
    });
  }, [workflows, statusFilter]);

  /** 工作流 ID → WorkflowUI 映射 */
  const workflowMap = useMemo(() => {
    const map = new Map<string, WorkflowUI>();
    workflows.forEach(wf => map.set(wf.id, wf));
    return map;
  }, [workflows]);

  /** 当前选中的执行记录 */
  const selectedExecution = useMemo(() => {
    if (!selectedExecutionId) return null;
    return executions.find(e => e.executionId === selectedExecutionId) || null;
  }, [selectedExecutionId, executions]);

  /** 选中执行记录对应的工作流 */
  const selectedExecWorkflow = useMemo(() => {
    if (!selectedExecution) return null;
    return workflowMap.get(selectedExecution.workflowId) || null;
  }, [selectedExecution, workflowMap]);

  const stats = useMemo(() => {
    const total = workflows.length;
    const active = workflows.filter((w) => w.status === "active").length;
    const totalRuns = workflows.reduce((sum, w) => sum + w.totalRuns, 0);
    const avgSuccess =
      workflows.length > 0
        ? Math.round(workflows.reduce((sum, w) => sum + w.successRate, 0) / workflows.length)
        : 0;
    return { total, active, totalRuns, avgSuccess };
  }, [workflows]);

  const handleSelectExecution = (execution: ExecutionVO) => {
    setSelectedExecutionId(execution.executionId);
  };

  const handleExecutionClick = (execution: ExecutionVO) => {
    if (execution.sessionId) {
      navigate(`/chat/${execution.sessionId}`);
    } else {
      message.info("该执行记录暂无关联的会话");
    }
  };

  const handleRunNow = async (workflow: WorkflowUI) => {
    try {
      const exec = await automationApi.executeWorkflow(workflow.id);
      message.loading({ content: `正在执行：${workflow.name}`, key: `exec-${workflow.id}`, duration: 0 });
      // 选中该执行记录
      setSelectedExecutionId(exec.executionId);

      // 立即跳转到任务对话窗口（如果有 sessionId）
      if (exec.sessionId) {
        navigate(`/chat/${exec.sessionId}`);
      }

      // 轮询执行结果（2s 间隔，最多 5 分钟）
      const pollInterval = 2_000;
      const maxAttempts = 150; // 5 分钟 / 2 秒
      let attempts = 0;

      const poll = async (): Promise<void> => {
        if (attempts >= maxAttempts) {
          message.destroy(`exec-${workflow.id}`);
          message.warning(`执行超时：${workflow.name}`);
          return;
        }
        attempts++;
        try {
          const history = await automationApi.getExecutionHistory(workflow.id, 1);
          if (history.length > 0) {
            const latest = history[0];
            if (latest.status !== "running" && latest.status !== "pending") {
              message.destroy(`exec-${workflow.id}`);
              if (latest.status === "success") {
                message.success(`执行完成：${workflow.name}`);
              } else {
                message.error(`执行失败：${workflow.name}${latest.errorMessage ? ` - ${latest.errorMessage}` : ""}`);
              }
              fetchWorkflows();
              fetchExecutions();
              return;
            }
          }
        } catch {
          // 轮询失败时继续重试
        }
        setTimeout(poll, pollInterval);
      };

      setTimeout(poll, pollInterval);
    } catch {
      message.error("触发执行失败");
    }
  };

  const handleToggleStatus = async (workflow: WorkflowUI, enabled: boolean) => {
    try {
      await automationApi.updateWorkflowStatus(workflow.id, {
        status: enabled ? "active" : "paused",
      });
      setWorkflows((prev) =>
        prev.map((w) =>
          w.id === workflow.id
            ? { ...w, status: enabled ? "active" : "paused" }
            : w,
        ),
      );
    } catch {
      message.error("状态切换失败");
    }
  };

  const handleCreate = () => {
    setModalMode("create");
    setEditingWorkflow(null);
    form.resetFields();
    form.setFieldsValue({
      triggerType: "scheduled",
      enabled: true,
      category: "信息获取",
      scheduleType: "weekly",
      scheduleTime: dayjs("09:00", "HH:mm"),
      scheduleDays: [1],
      scheduleDayOfMonth: 1,
      prompt: "",
      mode: "work",
      model: "TRAE Auto Model",
      runtime: "cloud",
    });
    setModalOpen(true);
  };

  const handleCreateFromChat = () => {
    sessionStorage.setItem("liteknow_pending_automation_chat", "true");
    sessionStorage.setItem("liteknow_automation_input", "帮我创建一个自动化任务，请引导我完成配置。");
    navigate("/chat");
  };

  const handleEdit = (workflow: WorkflowUI) => {
    setModalMode("edit");
    setEditingWorkflow(workflow);
    const sc = workflow.config?.scheduleConfig;
    form.setFieldsValue({
      name: workflow.name,
      description: workflow.description,
      category: workflow.category,
      triggerType: workflow.triggerType,
      enabled: workflow.status === "active",
      scheduleType: sc?.type || "daily",
      scheduleTime: sc?.time ? dayjs(sc.time, "HH:mm") : dayjs("09:00", "HH:mm"),
      scheduleDays: sc?.daysOfWeek || [1, 2, 3, 4, 5],
      scheduleDayOfMonth: sc?.dayOfMonth || 1,
      prompt: workflow.prompt,
      mode: workflow.mode as "work" | "code",
      model: "TRAE Auto Model",
      runtime: workflow.runtime as "cloud" | "local",
    });
    setModalOpen(true);
  };

  const handleDelete = (workflow: WorkflowUI) => {
    Modal.confirm({
      title: "确认删除",
      content: `确定要删除自动化「${workflow.name}」吗？此操作不可恢复。`,
      okText: "删除",
      cancelText: "取消",
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await automationApi.deleteWorkflow(workflow.id);
          setWorkflows((prev) => prev.filter((w) => w.id !== workflow.id));
          message.success("删除成功");
        } catch {
          message.error("删除失败");
        }
      },
    });
  };

  const buildScheduleConfig = (values: FormValues) => {
    if (values.triggerType !== "scheduled") return undefined;
    const base = {
      type: values.scheduleType || "daily",
      time: values.scheduleTime ? values.scheduleTime.format("HH:mm") : "09:00",
    };
    if (values.scheduleType === "weekly") {
      return { ...base, daysOfWeek: values.scheduleDays || [] };
    }
    if (values.scheduleType === "monthly") {
      return { ...base, dayOfMonth: values.scheduleDayOfMonth || 1 };
    }
    return base;
  };

  const handleModalOk = async () => {
    try {
      const values = await form.validateFields();
      setSubmitting(true);

      const iconKeys = Object.keys(iconMap);
      const iconKey = iconKeys[Math.floor(Math.random() * iconKeys.length)];
      const iconDef = iconMap[iconKey];

      const config: WorkflowConfig = {
        prompt: values.prompt || "",
        triggerType: values.triggerType || "scheduled",
        scheduleConfig: buildScheduleConfig({ ...values, triggerType: values.triggerType || "scheduled" }),
        category: values.category,
        icon: iconKey,
        iconBg: iconDef.bg,
        iconColor: iconDef.color,
        model: values.model || "TRAE Auto Model",
        mode: values.mode || "work",
        runtime: values.runtime || "cloud",
      };

      if (modalMode === "create") {
        await automationApi.createWorkflow({
          name: values.name,
          description: values.description,
          config,
        });
        message.success("创建成功");
      } else if (editingWorkflow) {
        // 编辑时保留原有 icon
        config.icon = editingWorkflow.config?.icon || iconKey;
        config.iconBg = editingWorkflow.config?.iconBg || iconDef.bg;
        config.iconColor = editingWorkflow.config?.iconColor || iconDef.color;

        await automationApi.updateWorkflow(editingWorkflow.id, {
          name: values.name,
          description: values.description,
          config,
        });
        message.success("保存成功");
      }

      setModalOpen(false);
      fetchWorkflows();
    } catch {
      // validation failed or API error
    } finally {
      setSubmitting(false);
    }
  };

  const handleUseTemplate = (tpl: { id?: string; title: string; desc: string; prompt: string }) => {
    setModalMode("create");
    setEditingWorkflow(null);
    form.resetFields();
    form.setFieldsValue({
      name: tpl.title,
      description: tpl.desc,
      category: "效率提升",
      triggerType: "scheduled",
      enabled: true,
      scheduleType: "daily",
      scheduleTime: dayjs("09:00", "HH:mm"),
      scheduleDays: [1, 2, 3, 4, 5],
      scheduleDayOfMonth: 1,
      prompt: tpl.prompt,
      mode: "work",
      model: "TRAE Auto Model",
      runtime: "cloud",
    });
    setModalOpen(true);
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "success":
        return "success";
      case "failed":
        return "error";
      case "running":
        return "processing";
      case "cancelled":
        return "default";
      default:
        return "default";
    }
  };

  const getStatusText = (status: string) => {
    switch (status) {
      case "success":
        return "成功";
      case "failed":
        return "失败";
      case "running":
        return "运行中";
      case "cancelled":
        return "已取消";
      default:
        return status;
    }
  };

  return (
    <div className={styles.automationPage}>
      <div className={styles.pageHeader}>
        <div className={styles.headerLeft}>
          <h1 className={styles.pageTitle}>自动化</h1>
          <p className={styles.pageSubtitle}>配置和管理自动化任务，让 LiteKnow 按计划执行工作流。</p>
        </div>
        <div className={styles.headerActions}>
          <Button className={styles.manualCreateBtn} icon={<PlusOutlined />} onClick={handleCreate}>
            手动新建
          </Button>
          <Button className={styles.chatCreateBtn} icon={<MessageOutlined />} onClick={handleCreateFromChat}>
            在对话中创建
          </Button>
        </div>
      </div>

      <div className={styles.statsRow}>
        <Card className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.statIconBlue}`}>
            <ThunderboltOutlined />
          </div>
          <span className={styles.statValue}>{stats.total}</span>
          <span className={styles.statLabel}>自动化总数</span>
        </Card>
        <Card className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.statIconGreen}`}>
            <PlayCircleOutlined />
          </div>
          <span className={styles.statValue}>{stats.active}</span>
          <span className={styles.statLabel}>运行中</span>
        </Card>
        <Card className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.statIconOrange}`}>
            <CheckCircleOutlined />
          </div>
          <span className={styles.statValue}>{stats.totalRuns}</span>
          <span className={styles.statLabel}>累计执行</span>
        </Card>
        <Card className={styles.statCard}>
          <div className={`${styles.statIcon} ${styles.statIconPurple}`}>
            <SettingOutlined />
          </div>
          <span className={styles.statValue}>{stats.avgSuccess}%</span>
          <span className={styles.statLabel}>平均成功率</span>
        </Card>
      </div>

      <div className={styles.tabsBar}>
        <div className={styles.tabsLeft}>
          <button
            className={`${styles.tabBtn} ${activeTab === "workflows" ? styles.tabBtnActive : ""}`}
            onClick={() => setActiveTab("workflows")}
          >
            我的自动化
          </button>
          <button
            className={`${styles.tabBtn} ${activeTab === "templates" ? styles.tabBtnActive : ""}`}
            onClick={() => setActiveTab("templates")}
          >
            模板库
          </button>
          <button
            className={`${styles.tabBtn} ${activeTab === "history" ? styles.tabBtnActive : ""}`}
            onClick={() => setActiveTab("history")}
          >
            执行记录
          </button>
        </div>
      </div>

      {activeTab === "workflows" && (
        <div className={styles.contentArea}>
          <div className={styles.filterBar}>
            <div className={styles.filterRight}>
              <Dropdown
                trigger={["click"]}
                menu={{
                  items: [
                    { key: "all", label: "全部状态" },
                    { key: "active", label: "运行中" },
                    { key: "paused", label: "已暂停" },
                  ],
                  onClick: ({ key }) => setStatusFilter(key as FilterStatus),
                  selectedKeys: [statusFilter],
                }}
              >
                <Button>
                  {statusFilter === "all" ? "全部状态" : statusFilter === "active" ? "运行中" : "已暂停"}
                </Button>
              </Dropdown>
            </div>
          </div>

          <Spin spinning={loading}>
            {filteredWorkflows.length === 0 && !loading ? (
              <Empty description="暂无自动化任务" className={styles.emptyState} />
            ) : (
              <div className={styles.workflowGrid}>
                {filteredWorkflows.map((wf) => (
                  <Card key={wf.id} className={styles.workflowCard} hoverable>
                    <div className={styles.workflowCardHeader}>
                      <div className={styles.workflowIcon} style={{ background: wf.iconBg }}>
                        <span style={{ color: wf.iconColor }}>{wf.icon}</span>
                      </div>
                      <Badge status={wf.status === "active" ? "success" : "default"} text={wf.status === "active" ? "运行中" : "已暂停"} />
                      <Dropdown
                        trigger={["click"]}
                        menu={{
                          items: [
                            { key: "run", label: "立即执行", icon: <PlayCircleOutlined />, disabled: wf.status !== "active" },
                            { key: "edit", label: "编辑", icon: <EditOutlined /> },
                            { type: "divider" as const },
                            { key: "delete", label: "删除", icon: <DeleteOutlined />, danger: true },
                          ],
                          onClick: ({ key, domEvent }) => {
                            domEvent.stopPropagation();
                            if (key === "run") handleRunNow(wf);
                            if (key === "edit") handleEdit(wf);
                            if (key === "delete") handleDelete(wf);
                          },
                        }}
                      >
                        <button className={styles.moreBtn} onClick={(e) => e.stopPropagation()}><MoreOutlined /></button>
                      </Dropdown>
                    </div>
                    <div className={styles.workflowName}>{wf.name}</div>
                    <div className={styles.workflowDesc}>{wf.description}</div>
                    <div className={styles.workflowMeta}>
                      <span className={styles.triggerText}>
                        <ClockCircleOutlined /> {buildScheduleInfo(wf)}
                      </span>
                    </div>
                    <div className={styles.workflowFooter}>
                      <div className={styles.footerStat}>
                        <span className={styles.footerStatValue}>{wf.totalRuns}</span>
                        <span className={styles.footerStatLabel}>次执行</span>
                      </div>
                      <div className={styles.footerStat}>
                        <span className={styles.footerStatValue} style={{ color: "#52c41a" }}>{wf.successRate}%</span>
                        <span className={styles.footerStatLabel}>成功率</span>
                      </div>
                      <div onClick={(e) => e.stopPropagation()}>
                        <Switch size="small" checked={wf.status === "active"} onChange={(checked) => handleToggleStatus(wf, checked)} />
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </Spin>
        </div>
      )}

      {activeTab === "templates" && (
        <div className={styles.contentArea}>
          <Spin spinning={templateLoading}>
            {templates.length === 0 && !templateLoading ? (
              <Empty description="暂无模板" className={styles.emptyState} />
            ) : (
              <div className={styles.templateGrid}>
                {templates.map((tpl) => {
                  const iconDef = iconMap[tpl.icon] || iconMap.robot;
                  return (
                    <Card key={tpl.id} className={styles.templateCard} hoverable>
                      <div className={styles.templateIcon} style={{ background: tpl.iconBg || iconDef.bg }}>
                        <span style={{ color: tpl.iconColor || iconDef.color }}>{iconDef.icon}</span>
                      </div>
                      <div className={styles.templateTitle}>{tpl.name}</div>
                      <div className={styles.templateDesc}>{tpl.description}</div>
                      <Button
                        type="primary"
                        block
                        className={styles.useTemplateBtn}
                        onClick={() => {
                          handleUseTemplate({
                            id: tpl.id,
                            title: tpl.name,
                            desc: tpl.description || "",
                            prompt: tpl.prompt,
                          });
                          templateApi.recordUsage(tpl.id).catch(() => {});
                        }}
                      >
                        使用模板
                      </Button>
                    </Card>
                  );
                })}
              </div>
            )}
          </Spin>
        </div>
      )}

      {activeTab === "history" && (
        <div className={styles.contentArea}>
          <Spin spinning={execLoading}>
            <Card className={styles.historyCard} styles={{ body: { padding: 0 } }}>
              <List
                dataSource={executions}
                locale={{ emptyText: <Empty description="暂无执行记录" /> }}
                renderItem={(item) => (
                  <List.Item
                    className={styles.historyItem}
                    onClick={() => handleExecutionClick(item)}
                    style={{ cursor: item.sessionId ? "pointer" : "default" }}
                  >
                    <div className={styles.historyLeft}>
                      <div
                        className={styles.historyIcon}
                        style={{
                          background:
                            item.status === "success"
                              ? "#f6ffed"
                              : item.status === "failed"
                              ? "#fff1f0"
                              : item.status === "running"
                              ? "#e6f7ff"
                              : "#f5f5f5",
                        }}
                      >
                        {item.status === "success" ? (
                          <CheckCircleOutlined style={{ color: "#52c41a" }} />
                        ) : item.status === "failed" ? (
                          <CloseCircleFilled style={{ color: "#f5222d" }} />
                        ) : item.status === "running" ? (
                          <PlayCircleOutlined style={{ color: "#1890ff" }} />
                        ) : (
                          <ClockCircleOutlined style={{ color: "#8c8c8c" }} />
                        )}
                      </div>
                      <div className={styles.historyInfo}>
                        <div className={styles.historyName}>{workflowMap.get(item.workflowId)?.name || `工作流 #${item.workflowId}`}</div>
                        <div className={styles.historyMeta}>
                          <span className={styles.historyTime}>
                            <ClockCircleOutlined />{" "}
                            {item.startTime ? dayjs(item.startTime).format("YYYY-MM-DD HH:mm:ss") : "-"}
                          </span>
                          {item.durationMs != null && (
                            <span className={styles.historyDuration}>
                              {item.durationMs < 1000 ? `${item.durationMs}ms` : `${(item.durationMs / 1000).toFixed(1)}s`}
                            </span>
                          )}
                          <Tag
                            color={item.triggerType === "manual" ? "orange" : "blue"}
                            className={styles.historyTag}
                          >
                            {item.triggerType === "manual" ? "手动触发" : "定时触发"}
                          </Tag>
                        </div>
                      </div>
                    </div>
                    <div className={styles.historyRight}>
                      <Tag color={getStatusColor(item.status)} className={styles.historyStatusTag}>
                        {getStatusText(item.status)}
                      </Tag>
                    </div>
                  </List.Item>
                )}
              />
            </Card>
          </Spin>
        </div>
      )}

      <Modal
        title={modalMode === "create" ? "新建自动化任务" : "编辑自动化任务"}
        open={modalOpen}
        onOk={handleModalOk}
        onCancel={() => setModalOpen(false)}
        okText={modalMode === "create" ? "创建" : "保存"}
        cancelText="取消"
        width={720}
        destroyOnHidden
        className={styles.createModal}
        closeIcon={<CloseOutlined />}
        footer={
          <div className={styles.modalFooter}>
            <Button onClick={() => setModalOpen(false)}>取消</Button>
            <Button type="primary" onClick={handleModalOk} loading={submitting}>
              {modalMode === "create" ? "创建" : "保存"}
            </Button>
          </div>
        }
      >
        <Form form={form} layout="vertical" preserve={false} className={styles.createForm}>
          <Form.Item
            label="任务名称"
            name="name"
            rules={[{ required: true, message: "请输入任务名称" }]}
            className={styles.formItem}
          >
            <Input placeholder="请输入任务名称" maxLength={50} className={styles.nameInput} />
          </Form.Item>

          <Form.Item label="触发时间" className={styles.formItem}>
            <div className={styles.scheduleRow}>
              <Form.Item name="scheduleType" noStyle>
                <Select className={styles.scheduleTypeSelect}>
                  <Select.Option value="daily">每天</Select.Option>
                  <Select.Option value="weekly">每周</Select.Option>
                  <Select.Option value="monthly">每月</Select.Option>
                </Select>
              </Form.Item>
              <Form.Item name="scheduleTime" noStyle>
                <TimePicker
                  className={styles.scheduleTimeInput}
                  format="HH:mm"
                  placeholder="选择时间"
                  allowClear={false}
                />
              </Form.Item>
            </div>
            {scheduleType === "weekly" && (
              <div className={styles.weekDaysRow}>
                <Form.Item name="scheduleDays" noStyle>
                  <Select
                    mode="multiple"
                    placeholder="选择每周执行的天数"
                    className={styles.weekDaySelect}
                    popupMatchSelectWidth={false}
                    dropdownStyle={{ minWidth: 160 }}
                  >
                    {weekDays.map((day) => (
                      <Select.Option key={day.key} value={day.key}>
                        周{day.label}
                      </Select.Option>
                    ))}
                  </Select>
                </Form.Item>
              </div>
            )}
            {scheduleType === "monthly" && (
              <div className={styles.monthDayRow}>
                <Form.Item name="scheduleDayOfMonth" noStyle>
                  <Select
                    className={styles.monthDaySelect}
                    popupMatchSelectWidth={false}
                    dropdownStyle={{ minWidth: 220 }}
                  >
                    {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                      <Select.Option key={d} value={d}>
                        第 {d} 天
                      </Select.Option>
                    ))}
                  </Select>
                </Form.Item>
              </div>
            )}
          </Form.Item>

          <Form.Item className={styles.formItem}>
            <div className={styles.promptLabelRow}>
              <span className={styles.promptLabel}>
                你希望 LiteKnow 做什么？
                <Tooltip title="描述你希望自动化任务执行的具体内容">
                  <InfoCircleOutlined className={styles.infoIcon} />
                </Tooltip>
              </span>
            </div>
            <Form.Item name="prompt" noStyle>
              <Input.TextArea
                className={styles.promptTextarea}
                placeholder="请描述你希望自动化任务执行的内容..."
                rows={8}
              />
            </Form.Item>
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}

function NewspaperOutlined() {
  return (
    <svg viewBox="64 64 896 896" width="1em" height="1em" fill="currentColor">
      <path d="M832 64H192c-17.7 0-32 14.3-32 32v832c0 17.7 14.3 32 32 32h640c17.7 0 32-14.3 32-32V96c0-17.7-14.3-32-32-32zm-40 824H232V136h560v752zM304 240h416c4.4 0 8-3.6 8-8v-48c0-4.4-3.6-8-8-8H304c-4.4 0-8 3.6-8 8v48c0 4.4 3.6 8 8 8zm0 144h416c4.4 0 8-3.6 8-8v-48c0-4.4-3.6-8-8-8H304c-4.4 0-8 3.6-8 8v48c0 4.4 3.6 8 8 8zm0 144h256c4.4 0 8-3.6 8-8v-48c0-4.4-3.6-8-8-8H304c-4.4 0-8 3.6-8 8v48c0 4.4 3.6 8 8 8z" />
    </svg>
  );
}

export default AutomationPage;
