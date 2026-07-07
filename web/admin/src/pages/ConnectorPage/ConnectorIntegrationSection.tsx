import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Link2Icon,
  DatabaseIcon,
  PuzzleIcon,
  BotIcon,
  WorkflowIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  SettingsIcon,
  PlusIcon,
  Trash2Icon,
  Edit3Icon,
  RefreshCwIcon,
  AlertCircleIcon,
  ToggleLeftIcon,
  ToggleRightIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';

// 联动规则类型
interface IIntegrationRule {
  id: string;
  name: string;
  sourceConnector: string;
  targetModule: 'knowledge' | 'mcp' | 'agent' | 'workflow';
  targetId: string;
  targetName: string;
  mappingType: 'auto' | 'manual';
  syncMode: 'realtime' | 'scheduled' | 'manual';
  status: 'active' | 'inactive';
  lastSyncAt?: string;
  syncCount: number;
}

// 模拟联动规则
const mockIntegrationRules: IIntegrationRule[] = [
  {
    id: 'int-001',
    name: 'ERP库存数据→知识库',
    sourceConnector: 'conn-001',
    targetModule: 'knowledge',
    targetId: 'kb-001',
    targetName: '产品知识库',
    mappingType: 'auto',
    syncMode: 'scheduled',
    status: 'active',
    lastSyncAt: '2026-05-13 14:30:00',
    syncCount: 156,
  },
  {
    id: 'int-002',
    name: '财务数据→MCP工具',
    sourceConnector: 'conn-002',
    targetModule: 'mcp',
    targetId: 'mcp-001',
    targetName: '财务报表查询',
    mappingType: 'manual',
    syncMode: 'realtime',
    status: 'active',
    lastSyncAt: '2026-05-13 15:45:00',
    syncCount: 89,
  },
  {
    id: 'int-003',
    name: '客户台账→智能体',
    sourceConnector: 'conn-003',
    targetModule: 'agent',
    targetId: 'agent-001',
    targetName: '客服助手',
    mappingType: 'manual',
    syncMode: 'manual',
    status: 'inactive',
    syncCount: 0,
  },
  {
    id: 'int-004',
    name: '订单数据→工作流',
    sourceConnector: 'conn-004',
    targetModule: 'workflow',
    targetId: 'wf-001',
    targetName: '订单处理流程',
    mappingType: 'auto',
    syncMode: 'realtime',
    status: 'active',
    lastSyncAt: '2026-05-13 16:00:00',
    syncCount: 234,
  },
];

// 容器动画
const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.05, delayChildren: 0.1 },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { type: 'spring', stiffness: 300, damping: 24 },
  },
};

// 模块配置
const moduleConfig = {
  knowledge: {
    icon: <DatabaseIcon className="w-4 h-4" />,
    label: '知识库',
    color: 'bg-blue-500',
    description: '将老旧系统数据同步至知识库，支持智能问答',
  },
  mcp: {
    icon: <PuzzleIcon className="w-4 h-4" />,
    label: 'MCP工具',
    color: 'bg-cyan-500',
    description: '将系统能力封装为MCP工具，供智能体调用',
  },
  agent: {
    icon: <BotIcon className="w-4 h-4" />,
    label: 'AI智能体',
    color: 'bg-amber-500',
    description: '智能体可直接读取老旧系统数据执行业务',
  },
  workflow: {
    icon: <WorkflowIcon className="w-4 h-4" />,
    label: '工作流',
    color: 'bg-violet-500',
    description: '基于系统数据变更触发自动化流程',
  },
};

export default function ConnectorIntegrationSection() {
  const [rules, setRules] = useState<IIntegrationRule[]>(mockIntegrationRules);
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [selectedModule, setSelectedModule] = useState<string>('');
  const [newRuleName, setNewRuleName] = useState('');

  const handleToggleStatus = (ruleId: string) => {
    setRules((prev) =>
      prev.map((rule) =>
        rule.id === ruleId
          ? { ...rule, status: rule.status === 'active' ? 'inactive' : 'active' }
          : rule
      )
    );
    toast.success('联动规则状态已更新');
  };

  const handleDelete = (ruleId: string) => {
    setRules((prev) => prev.filter((rule) => rule.id !== ruleId));
    toast.success('联动规则已删除');
  };

  const handleAddRule = () => {
    if (!newRuleName || !selectedModule) {
      toast.error('请填写完整信息');
      return;
    }
    const newRule: IIntegrationRule = {
      id: `int-${Date.now()}`,
      name: newRuleName,
      sourceConnector: 'conn-new',
      targetModule: selectedModule as any,
      targetId: 'target-new',
      targetName: '新目标',
      mappingType: 'manual',
      syncMode: 'manual',
      status: 'inactive',
      syncCount: 0,
    };
    setRules((prev) => [...prev, newRule]);
    setIsAddDialogOpen(false);
    setNewRuleName('');
    setSelectedModule('');
    toast.success('联动规则创建成功');
  };

  const handleSync = (ruleId: string) => {
    toast.success('开始同步数据...');
    setTimeout(() => {
      setRules((prev) =>
        prev.map((rule) =>
          rule.id === ruleId
            ? { ...rule, lastSyncAt: new Date().toLocaleString(), syncCount: rule.syncCount + 1 }
            : rule
        )
      );
      toast.success('数据同步完成');
    }, 1500);
  };

  return (
    <motion.div className="w-full space-y-6" variants={containerVariants} initial="hidden" animate="visible">
      {/* 联动概览 */}
      <motion.section variants={itemVariants} className="w-full">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {Object.entries(moduleConfig).map(([key, config]) => (
            <Card key={key} className="border-border/50">
              <CardContent className="p-4">
                <div className="flex items-start gap-3">
                  <div className={`w-10 h-10 rounded-lg ${config.color} flex items-center justify-center text-white shrink-0`}>
                    {config.icon}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold text-sm">{config.label}</h3>
                      <Badge variant="secondary" className="text-xs">
                        {rules.filter((r) => r.targetModule === key).length} 条规则
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">{config.description}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </motion.section>

      {/* 联动规则列表 */}
      <motion.section variants={itemVariants} className="w-full">
        <Card>
          <CardHeader className="pb-4">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-lg flex items-center gap-2">
                  <Link2Icon className="w-5 h-5 text-primary" />
                  联动规则配置
                </CardTitle>
                <CardDescription>配置老旧系统与核心模块的数据联动规则</CardDescription>
              </div>
              <Button onClick={() => setIsAddDialogOpen(true)} className="gap-2">
                <PlusIcon className="w-4 h-4" />
                新建联动规则
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {rules.map((rule) => {
                const module = moduleConfig[rule.targetModule];
                return (
                  <motion.div
                    key={rule.id}
                    variants={itemVariants}
                    className="flex items-center gap-4 p-4 rounded-lg border bg-card hover:bg-accent/50 transition-colors"
                  >
                    {/* 源系统 */}
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <div className="w-10 h-10 rounded-lg bg-muted/50 flex items-center justify-center shrink-0">
                        <DatabaseIcon className="w-5 h-5 text-muted-foreground" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium text-sm truncate">{rule.name}</p>
                        <p className="text-xs text-muted-foreground">源: {rule.sourceConnector}</p>
                      </div>
                    </div>

                    {/* 箭头 */}
                    <ArrowRightIcon className="w-4 h-4 text-muted-foreground shrink-0" />

                    {/* 目标模块 */}
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <div className={`w-10 h-10 rounded-lg ${module.color} flex items-center justify-center text-white shrink-0`}>
                        {module.icon}
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium text-sm truncate">{rule.targetName}</p>
                        <p className="text-xs text-muted-foreground">{module.label}</p>
                      </div>
                    </div>

                    {/* 映射类型 */}
                    <Badge variant={rule.mappingType === 'auto' ? 'default' : 'secondary'} className="shrink-0">
                      {rule.mappingType === 'auto' ? '自动映射' : '手动映射'}
                    </Badge>

                    {/* 同步模式 */}
                    <Badge variant="outline" className="shrink-0">
                      {rule.syncMode === 'realtime' ? '实时同步' : rule.syncMode === 'scheduled' ? '定时同步' : '手动同步'}
                    </Badge>

                    {/* 状态 */}
                    <div className="flex items-center gap-2 shrink-0">
                      {rule.status === 'active' ? (
                        <ToggleRightIcon
                          className="w-6 h-6 text-primary cursor-pointer"
                          onClick={() => handleToggleStatus(rule.id)}
                        />
                      ) : (
                        <ToggleLeftIcon
                          className="w-6 h-6 text-muted-foreground cursor-pointer"
                          onClick={() => handleToggleStatus(rule.id)}
                        />
                      )}
                    </div>

                    {/* 统计 */}
                    <div className="text-right shrink-0 w-24">
                      <p className="text-sm font-medium">{rule.syncCount}</p>
                      <p className="text-xs text-muted-foreground">同步次数</p>
                    </div>

                    {/* 操作 */}
                    <div className="flex items-center gap-1 shrink-0">
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleSync(rule.id)}>
                        <RefreshCwIcon className="w-4 h-4" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-8 w-8">
                        <Edit3Icon className="w-4 h-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-destructive"
                        onClick={() => handleDelete(rule.id)}
                      >
                        <Trash2Icon className="w-4 h-4" />
                      </Button>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </motion.section>

      {/* 联动能力说明 */}
      <motion.section variants={itemVariants} className="w-full">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <SettingsIcon className="w-5 h-5 text-primary" />
              四大核心联动能力
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="flex gap-3 p-4 rounded-lg bg-blue-50 border border-blue-100">
                <DatabaseIcon className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-medium text-sm text-blue-900">联动知识库</h4>
                  <p className="text-xs text-blue-700 mt-1">
                    老旧系统业务数据自动同步入库，转化为企业结构化知识，支持智能问答、数据查询、业务溯源
                  </p>
                </div>
              </div>
              <div className="flex gap-3 p-4 rounded-lg bg-cyan-50 border border-cyan-100">
                <PuzzleIcon className="w-5 h-5 text-cyan-600 shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-medium text-sm text-cyan-900">联动MCP插件</h4>
                  <p className="text-xs text-cyan-700 mt-1">
                    将老旧系统能力一键封装为标准化MCP工具，支持AI智能体自主调用老旧系统数据、执行业务操作
                  </p>
                </div>
              </div>
              <div className="flex gap-3 p-4 rounded-lg bg-amber-50 border border-amber-100">
                <BotIcon className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-medium text-sm text-amber-900">联动AI智能体</h4>
                  <p className="text-xs text-amber-700 mt-1">
                    智能体可读取老旧ERP库存、老旧财务数据、售后台账，自动完成数据汇总、风险筛查、报表生成
                  </p>
                </div>
              </div>
              <div className="flex gap-3 p-4 rounded-lg bg-violet-50 border border-violet-100">
                <WorkflowIcon className="w-5 h-5 text-violet-600 shrink-0 mt-0.5" />
                <div>
                  <h4 className="font-medium text-sm text-violet-900">联动工作流</h4>
                  <p className="text-xs text-violet-700 mt-1">
                    基于老旧系统数据触发自动化流程，实现数据变更→AI判断→流程执行→结果推送的全自动闭环
                  </p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </motion.section>

      {/* 新建联动规则弹窗 */}
      <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>新建联动规则</DialogTitle>
            <DialogDescription>配置老旧系统与核心模块的数据联动</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">规则名称</label>
              <input
                type="text"
                value={newRuleName}
                onChange={(e) => setNewRuleName(e.target.value)}
                placeholder="例如：ERP库存→知识库"
                className="w-full px-3 py-2 rounded-md border bg-background text-sm"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">选择联接器</label>
              <Select>
                <SelectTrigger>
                  <SelectValue placeholder="选择源系统联接器" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="conn-001">ERP系统联接器</SelectItem>
                  <SelectItem value="conn-002">财务系统联接器</SelectItem>
                  <SelectItem value="conn-003">CRM系统联接器</SelectItem>
                  <SelectItem value="conn-004">库存台账联接器</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">目标模块</label>
              <Select value={selectedModule} onValueChange={setSelectedModule}>
                <SelectTrigger>
                  <SelectValue placeholder="选择联动的目标模块" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="knowledge">知识库</SelectItem>
                  <SelectItem value="mcp">MCP工具</SelectItem>
                  <SelectItem value="agent">AI智能体</SelectItem>
                  <SelectItem value="workflow">工作流</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">同步模式</label>
              <Select defaultValue="manual">
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="realtime">实时同步</SelectItem>
                  <SelectItem value="scheduled">定时同步</SelectItem>
                  <SelectItem value="manual">手动同步</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAddDialogOpen(false)}>
              取消
            </Button>
            <Button onClick={handleAddRule}>创建规则</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}
