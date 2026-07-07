import React, { useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowRightLeftIcon,
  DatabaseIcon,
  FileSpreadsheetIcon,
  GlobeIcon,
  FileTextIcon,
  RefreshCwIcon,
  PlusIcon,
  Trash2Icon,
  Edit3Icon,
  CheckCircleIcon,
  AlertCircleIcon,
  SearchIcon,
  FilterIcon,
  SaveIcon,
  PlayIcon,
  SettingsIcon,
  MoreVerticalIcon,
  ChevronRightIcon,
  ChevronDownIcon,
  Wand2Icon,
  SparklesIcon,
  ShieldCheckIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { toast } from 'sonner';

// 数据源字段
interface ISourceField {
  name: string;
  type: string;
  sample?: string;
  selected?: boolean;
}

// 目标字段
interface ITargetField {
  name: string;
  type: string;
  required?: boolean;
  description?: string;
}

// 字段映射关系
interface IFieldMapping {
  id: string;
  sourceField: string;
  targetField: string;
  transformRule?: string;
  isActive: boolean;
}

// 数据清洗规则
interface ICleanRule {
  id: string;
  name: string;
  type: 'trim' | 'replace' | 'format' | 'validate' | 'filter';
  config: Record<string, any>;
  isActive: boolean;
}

// 映射配置
interface IMappingConfig {
  id: string;
  name: string;
  connectorId: string;
  connectorName: string;
  sourceType: 'api' | 'database' | 'file' | 'webpage';
  targetType: 'knowledge' | 'mcp' | 'workflow';
  fieldMappings: IFieldMapping[];
  cleanRules: ICleanRule[];
  syncMode: 'realtime' | 'incremental' | 'full';
  lastSyncAt?: string;
  status: 'active' | 'inactive' | 'error';
  createdAt: string;
}

// 模拟数据源字段
const mockSourceFields: ISourceField[] = [
  { name: 'id', type: 'number', sample: '10001', selected: true },
  { name: 'customer_name', type: 'string', sample: '张三科技有限公司', selected: true },
  { name: 'contact_person', type: 'string', sample: '张三', selected: true },
  { name: 'phone', type: 'string', sample: '13800138000', selected: true },
  { name: 'address', type: 'string', sample: '北京市朝阳区xxx路xxx号', selected: false },
  { name: 'order_amount', type: 'number', sample: '12500.00', selected: true },
  { name: 'order_date', type: 'datetime', sample: '2026-05-10 14:30:00', selected: true },
  { name: 'status', type: 'string', sample: '已完成', selected: true },
  { name: 'remarks', type: 'string', sample: '客户要求加急处理', selected: false },
  { name: 'created_by', type: 'string', sample: 'admin', selected: false },
];

// 模拟目标字段
const mockTargetFields: ITargetField[] = [
  { name: 'record_id', type: 'string', required: true, description: '记录唯一标识' },
  { name: 'company_name', type: 'string', required: true, description: '公司名称' },
  { name: 'contact_name', type: 'string', required: false, description: '联系人' },
  { name: 'phone_number', type: 'string', required: false, description: '联系电话' },
  { name: 'order_total', type: 'number', required: true, description: '订单金额' },
  { name: 'order_time', type: 'datetime', required: true, description: '订单时间' },
  { name: 'order_status', type: 'string', required: true, description: '订单状态' },
  { name: 'notes', type: 'string', required: false, description: '备注' },
  { name: 'category', type: 'string', required: false, description: '客户分类' },
  { name: 'priority', type: 'string', required: false, description: '优先级' },
];

// 模拟映射配置
const mockMappingConfigs: IMappingConfig[] = [
  {
    id: 'map-001',
    name: 'ERP订单数据映射',
    connectorId: 'conn-001',
    connectorName: 'ERP系统连接',
    sourceType: 'database',
    targetType: 'knowledge',
    fieldMappings: [
      { id: 'fm-001', sourceField: 'id', targetField: 'record_id', isActive: true },
      { id: 'fm-002', sourceField: 'customer_name', targetField: 'company_name', isActive: true },
      { id: 'fm-003', sourceField: 'contact_person', targetField: 'contact_name', isActive: true },
      { id: 'fm-004', sourceField: 'phone', targetField: 'phone_number', isActive: true },
    ],
    cleanRules: [
      { id: 'cr-001', name: '去除空格', type: 'trim', config: {}, isActive: true },
      { id: 'cr-002', name: '手机号格式化', type: 'format', config: { pattern: '###-####-####' }, isActive: true },
    ],
    syncMode: 'incremental',
    lastSyncAt: '2026-05-13 10:30:00',
    status: 'active',
    createdAt: '2026-05-01',
  },
  {
    id: 'map-002',
    name: 'CRM客户数据映射',
    connectorId: 'conn-002',
    connectorName: 'CRM系统连接',
    sourceType: 'api',
    targetType: 'mcp',
    fieldMappings: [
      { id: 'fm-005', sourceField: 'customer_name', targetField: 'company_name', isActive: true },
      { id: 'fm-006', sourceField: 'contact_person', targetField: 'contact_name', isActive: true },
    ],
    cleanRules: [],
    syncMode: 'realtime',
    lastSyncAt: '2026-05-13 11:00:00',
    status: 'active',
    createdAt: '2026-05-05',
  },
];

// 清洗规则模板
const CLEAN_RULE_TEMPLATES = [
  { type: 'trim', name: '去除首尾空格', description: '自动去除字符串首尾的空格字符' },
  { type: 'replace', name: '字符替换', description: '将指定字符替换为其他字符' },
  { type: 'format', name: '格式标准化', description: '按照指定格式规范化数据' },
  { type: 'validate', name: '数据校验', description: '验证数据是否符合规则，不符合则标记或过滤' },
  { type: 'filter', name: '数据过滤', description: '根据条件过滤不需要的数据' },
];

// 转换规则选项
const TRANSFORM_RULES = [
  { value: '', label: '无转换' },
  { value: 'uppercase', label: '转大写' },
  { value: 'lowercase', label: '转小写' },
  { value: 'date_format', label: '日期格式化' },
  { value: 'number_format', label: '数字格式化' },
  { value: 'trim', label: '去除空格' },
  { value: 'truncate', label: '截断文本' },
  { value: 'concat', label: '字段拼接' },
  { value: 'split', label: '字段拆分' },
  { value: 'lookup', label: '字典映射' },
];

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

// 获取源类型图标
const getSourceTypeIcon = (type: string) => {
  switch (type) {
    case 'database':
      return <DatabaseIcon className="w-4 h-4" />;
    case 'api':
      return <GlobeIcon className="w-4 h-4" />;
    case 'file':
      return <FileSpreadsheetIcon className="w-4 h-4" />;
    case 'webpage':
      return <FileTextIcon className="w-4 h-4" />;
    default:
      return <DatabaseIcon className="w-4 h-4" />;
  }
};

// 获取源类型颜色
const getSourceTypeColor = (type: string) => {
  switch (type) {
    case 'database':
      return 'bg-blue-100 text-blue-700';
    case 'api':
      return 'bg-green-100 text-green-700';
    case 'file':
      return 'bg-amber-100 text-amber-700';
    case 'webpage':
      return 'bg-purple-100 text-purple-700';
    default:
      return 'bg-gray-100 text-gray-700';
  }
};

// 获取目标类型标签
const getTargetTypeLabel = (type: string) => {
  switch (type) {
    case 'knowledge':
      return '知识库';
    case 'mcp':
      return 'MCP工具';
    case 'workflow':
      return '工作流';
    default:
      return type;
  }
};

export default function DataMappingSection() {
  const [mappingConfigs, setMappingConfigs] = useState<IMappingConfig[]>(mockMappingConfigs);
  const [selectedConfig, setSelectedConfig] = useState<IMappingConfig | null>(null);
  const [isEditMode, setIsEditMode] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sourceFields, setSourceFields] = useState<ISourceField[]>(mockSourceFields);
  const [targetFields] = useState<ITargetField[]>(mockTargetFields);
  const [fieldMappings, setFieldMappings] = useState<IFieldMapping[]>([]);
  const [cleanRules, setCleanRules] = useState<ICleanRule[]>([]);
  const [isAddRuleDialogOpen, setIsAddRuleDialogOpen] = useState(false);
  const [isTestDialogOpen, setIsTestDialogOpen] = useState(false);

  // 过滤配置
  const filteredConfigs = mappingConfigs.filter((config) =>
    config.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    config.connectorName.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // 选择配置进行编辑
  const handleSelectConfig = useCallback((config: IMappingConfig) => {
    setSelectedConfig(config);
    setFieldMappings(config.fieldMappings);
    setCleanRules(config.cleanRules);
    setIsEditMode(true);
  }, []);

  // 添加字段映射
  const handleAddMapping = useCallback(() => {
    const newMapping: IFieldMapping = {
      id: `fm-${Date.now()}`,
      sourceField: '',
      targetField: '',
      isActive: true,
    };
    setFieldMappings((prev) => [...prev, newMapping]);
  }, []);

  // 更新字段映射
  const handleUpdateMapping = useCallback((id: string, updates: Partial<IFieldMapping>) => {
    setFieldMappings((prev) =>
      prev.map((mapping) => (mapping.id === id ? { ...mapping, ...updates } : mapping))
    );
  }, []);

  // 删除字段映射
  const handleDeleteMapping = useCallback((id: string) => {
    setFieldMappings((prev) => prev.filter((mapping) => mapping.id !== id));
  }, []);

  // 添加清洗规则
  const handleAddCleanRule = useCallback((type: string) => {
    const template = CLEAN_RULE_TEMPLATES.find((t) => t.type === type);
    if (!template) return;

    const newRule: ICleanRule = {
      id: `cr-${Date.now()}`,
      name: template.name,
      type: type as ICleanRule['type'],
      config: {},
      isActive: true,
    };
    setCleanRules((prev) => [...prev, newRule]);
    setIsAddRuleDialogOpen(false);
    toast.success('清洗规则已添加');
  }, []);

  // 删除清洗规则
  const handleDeleteCleanRule = useCallback((id: string) => {
    setCleanRules((prev) => prev.filter((rule) => rule.id !== id));
  }, []);

  // 切换清洗规则状态
  const handleToggleCleanRule = useCallback((id: string) => {
    setCleanRules((prev) =>
      prev.map((rule) => (rule.id === id ? { ...rule, isActive: !rule.isActive } : rule))
    );
  }, []);

  // 保存映射配置
  const handleSaveConfig = useCallback(() => {
    if (!selectedConfig) return;

    const updatedConfig: IMappingConfig = {
      ...selectedConfig,
      fieldMappings,
      cleanRules,
    };

    setMappingConfigs((prev) =>
      prev.map((config) => (config.id === updatedConfig.id ? updatedConfig : config))
    );

    toast.success('数据映射配置已保存');
    setIsEditMode(false);
    setSelectedConfig(null);
  }, [selectedConfig, fieldMappings, cleanRules]);

  // 测试映射
  const handleTestMapping = useCallback(() => {
    setIsTestDialogOpen(true);
  }, []);

  // 返回列表
  const handleBackToList = useCallback(() => {
    setIsEditMode(false);
    setSelectedConfig(null);
    setFieldMappings([]);
    setCleanRules([]);
  }, []);

  // 编辑模式
  if (isEditMode && selectedConfig) {
    return (
      <motion.div
        className="w-full space-y-6"
        variants={containerVariants}
        initial="hidden"
        animate="visible"
      >
        {/* 头部 */}
        <motion.div variants={itemVariants} className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="sm" onClick={handleBackToList}>
              <ChevronRightIcon className="w-4 h-4 rotate-180 mr-1" />
              返回
            </Button>
            <div>
              <h2 className="text-lg font-semibold">{selectedConfig.name}</h2>
              <p className="text-sm text-muted-foreground">
                {selectedConfig.connectorName} · {getTargetTypeLabel(selectedConfig.targetType)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={handleTestMapping}>
              <PlayIcon className="w-4 h-4 mr-2" />
              测试映射
            </Button>
            <Button size="sm" onClick={handleSaveConfig}>
              <SaveIcon className="w-4 h-4 mr-2" />
              保存配置
            </Button>
          </div>
        </motion.div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* 字段映射 */}
          <motion.div variants={itemVariants}>
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ArrowRightLeftIcon className="w-5 h-5 text-primary" />
                    <CardTitle className="text-base">字段映射</CardTitle>
                  </div>
                  <Button size="sm" variant="outline" onClick={handleAddMapping}>
                    <PlusIcon className="w-4 h-4 mr-2" />
                    添加映射
                  </Button>
                </div>
                <CardDescription>配置源字段与目标字段的对应关系</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {fieldMappings.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <ArrowRightLeftIcon className="w-10 h-10 mx-auto mb-3 opacity-50" />
                    <p className="text-sm">暂无字段映射</p>
                    <p className="text-xs mt-1">点击上方按钮添加映射关系</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {fieldMappings.map((mapping) => (
                      <div
                        key={mapping.id}
                        className="flex items-center gap-2 p-3 rounded-lg border bg-card hover:bg-accent/50 transition-colors"
                      >
                        <Select
                          value={mapping.sourceField}
                          onValueChange={(value) =>
                            handleUpdateMapping(mapping.id, { sourceField: value })
                          }
                        >
                          <SelectTrigger className="w-[140px]">
                            <SelectValue placeholder="源字段" />
                          </SelectTrigger>
                          <SelectContent>
                            {sourceFields
                              .filter((f) => f.selected)
                              .map((field) => (
                                <SelectItem key={field.name} value={field.name}>
                                  {field.name}
                                </SelectItem>
                              ))}
                          </SelectContent>
                        </Select>

                        <ArrowRightLeftIcon className="w-4 h-4 text-muted-foreground shrink-0" />

                        <Select
                          value={mapping.targetField}
                          onValueChange={(value) =>
                            handleUpdateMapping(mapping.id, { targetField: value })
                          }
                        >
                          <SelectTrigger className="w-[140px]">
                            <SelectValue placeholder="目标字段" />
                          </SelectTrigger>
                          <SelectContent>
                            {targetFields.map((field) => (
                              <SelectItem key={field.name} value={field.name}>
                                {field.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>

                        <Select
                          value={mapping.transformRule || ''}
                          onValueChange={(value) =>
                            handleUpdateMapping(mapping.id, { transformRule: value })
                          }
                        >
                          <SelectTrigger className="w-[120px]">
                            <Wand2Icon className="w-3.5 h-3.5 mr-2" />
                            <SelectValue placeholder="转换规则" />
                          </SelectTrigger>
                          <SelectContent>
                            {TRANSFORM_RULES.map((rule) => (
                              <SelectItem key={rule.value} value={rule.value}>
                                {rule.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>

                        <div className="flex items-center gap-2 ml-auto">
                          <Switch
                            checked={mapping.isActive}
                            onCheckedChange={(checked) =>
                              handleUpdateMapping(mapping.id, { isActive: checked })
                            }
                          />
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-destructive"
                            onClick={() => handleDeleteMapping(mapping.id)}
                          >
                            <Trash2Icon className="w-4 h-4" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </motion.div>

          {/* 数据清洗 */}
          <motion.div variants={itemVariants}>
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <SparklesIcon className="w-5 h-5 text-primary" />
                    <CardTitle className="text-base">数据清洗规则</CardTitle>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setIsAddRuleDialogOpen(true)}
                  >
                    <PlusIcon className="w-4 h-4 mr-2" />
                    添加规则
                  </Button>
                </div>
                <CardDescription>配置数据标准化和清洗规则</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {cleanRules.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <SparklesIcon className="w-10 h-10 mx-auto mb-3 opacity-50" />
                    <p className="text-sm">暂无清洗规则</p>
                    <p className="text-xs mt-1">添加规则自动清洗和标准化数据</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {cleanRules.map((rule) => (
                      <div
                        key={rule.id}
                        className="flex items-center justify-between p-3 rounded-lg border bg-card hover:bg-accent/50 transition-colors"
                      >
                        <div className="flex items-center gap-3">
                          <Switch
                            checked={rule.isActive}
                            onCheckedChange={() => handleToggleCleanRule(rule.id)}
                          />
                          <div>
                            <p className="text-sm font-medium">{rule.name}</p>
                            <p className="text-xs text-muted-foreground">
                              类型: {CLEAN_RULE_TEMPLATES.find((t) => t.type === rule.type)?.name}
                            </p>
                          </div>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-destructive"
                          onClick={() => handleDeleteCleanRule(rule.id)}
                        >
                          <Trash2Icon className="w-4 h-4" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </motion.div>
        </div>

        {/* 源字段预览 */}
        <motion.div variants={itemVariants}>
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <DatabaseIcon className="w-5 h-5 text-primary" />
                源字段预览
              </CardTitle>
              <CardDescription>查看可用的源系统字段和数据样本</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="rounded-lg border overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-muted">
                    <tr>
                      <th className="px-4 py-2 text-left font-medium">选择</th>
                      <th className="px-4 py-2 text-left font-medium">字段名</th>
                      <th className="px-4 py-2 text-left font-medium">类型</th>
                      <th className="px-4 py-2 text-left font-medium">数据样本</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sourceFields.map((field) => (
                      <tr key={field.name} className="border-t border-border hover:bg-accent/50">
                        <td className="px-4 py-2">
                          <Checkbox
                            checked={field.selected}
                            onCheckedChange={(checked) => {
                              setSourceFields((prev) =>
                                prev.map((f) =>
                                  f.name === field.name ? { ...f, selected: !!checked } : f
                                )
                              );
                            }}
                          />
                        </td>
                        <td className="px-4 py-2 font-medium">{field.name}</td>
                        <td className="px-4 py-2">
                          <Badge variant="outline" className="text-xs">
                            {field.type}
                          </Badge>
                        </td>
                        <td className="px-4 py-2 text-muted-foreground">{field.sample}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </motion.div>

        {/* 添加清洗规则对话框 */}
        <Dialog open={isAddRuleDialogOpen} onOpenChange={setIsAddRuleDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>添加清洗规则</DialogTitle>
              <DialogDescription>选择要添加的数据清洗规则类型</DialogDescription>
            </DialogHeader>
            <div className="space-y-2 py-4">
              {CLEAN_RULE_TEMPLATES.map((template) => (
                <button
                  key={template.type}
                  className="w-full text-left p-4 rounded-lg border hover:bg-accent transition-colors"
                  onClick={() => handleAddCleanRule(template.type)}
                >
                  <p className="font-medium">{template.name}</p>
                  <p className="text-sm text-muted-foreground mt-1">{template.description}</p>
                </button>
              ))}
            </div>
          </DialogContent>
        </Dialog>

        {/* 测试映射对话框 */}
        <Dialog open={isTestDialogOpen} onOpenChange={setIsTestDialogOpen}>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>测试数据映射</DialogTitle>
              <DialogDescription>验证字段映射和清洗规则效果</DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="rounded-lg border overflow-hidden">
                <div className="bg-muted px-4 py-2 text-sm font-medium">源数据</div>
                <div className="p-4 space-y-2 text-sm">
                  <div className="flex">
                    <span className="w-32 text-muted-foreground">id:</span>
                    <span>10001</span>
                  </div>
                  <div className="flex">
                    <span className="w-32 text-muted-foreground">customer_name:</span>
                    <span>  张三科技有限公司  </span>
                  </div>
                  <div className="flex">
                    <span className="w-32 text-muted-foreground">phone:</span>
                    <span>13800138000</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-center">
                <ArrowRightLeftIcon className="w-6 h-6 text-primary" />
              </div>

              <div className="rounded-lg border overflow-hidden">
                <div className="bg-muted px-4 py-2 text-sm font-medium">转换后数据</div>
                <div className="p-4 space-y-2 text-sm">
                  <div className="flex">
                    <span className="w-32 text-muted-foreground">record_id:</span>
                    <span>10001</span>
                    <CheckCircleIcon className="w-4 h-4 text-green-500 ml-2" />
                  </div>
                  <div className="flex">
                    <span className="w-32 text-muted-foreground">company_name:</span>
                    <span>张三科技有限公司</span>
                    <CheckCircleIcon className="w-4 h-4 text-green-500 ml-2" />
                  </div>
                  <div className="flex">
                    <span className="w-32 text-muted-foreground">phone_number:</span>
                    <span>138-0013-8000</span>
                    <CheckCircleIcon className="w-4 h-4 text-green-500 ml-2" />
                  </div>
                </div>
              </div>

              <div className="bg-amber-50 border border-amber-200 rounded-lg p-3">
                <p className="text-sm text-amber-800">
                  <AlertCircleIcon className="w-4 h-4 inline mr-1" />
                  已应用清洗规则: 去除空格、手机号格式化
                </p>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setIsTestDialogOpen(false)}>
                关闭
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </motion.div>
    );
  }

  // 列表模式
  return (
    <motion.div
      className="w-full space-y-6"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      {/* 头部 */}
      <motion.div variants={itemVariants} className="flex flex-col sm:flex-row gap-4">
        <div className="relative flex-1">
          <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="搜索映射配置..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9"
          />
        </div>
        <Button>
          <PlusIcon className="w-4 h-4 mr-2" />
          新建映射配置
        </Button>
      </motion.div>

      {/* 统计卡片 */}
      <motion.div variants={itemVariants} className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-blue-100 flex items-center justify-center">
                <ArrowRightLeftIcon className="w-5 h-5 text-blue-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{mappingConfigs.length}</p>
                <p className="text-xs text-muted-foreground">映射配置</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-green-100 flex items-center justify-center">
                <CheckCircleIcon className="w-5 h-5 text-green-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">
                  {mappingConfigs.filter((c) => c.status === 'active').length}
                </p>
                <p className="text-xs text-muted-foreground">运行中</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-purple-100 flex items-center justify-center">
                <RefreshCwIcon className="w-5 h-5 text-purple-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">
                  {mappingConfigs.filter((c) => c.lastSyncAt).length}
                </p>
                <p className="text-xs text-muted-foreground">已同步</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* 配置列表 */}
      <motion.div variants={itemVariants}>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle>数据映射配置</CardTitle>
            <CardDescription>管理数据源到目标系统的字段映射关系</CardDescription>
          </CardHeader>
          <CardContent>
            {filteredConfigs.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                <ArrowRightLeftIcon className="w-12 h-12 mx-auto mb-4 opacity-50" />
                <p>暂无映射配置</p>
                <p className="text-sm mt-1">创建映射配置实现数据标准化转换</p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredConfigs.map((config) => (
                  <div
                    key={config.id}
                    className="flex items-center justify-between p-4 rounded-lg border bg-card hover:bg-accent/50 transition-colors cursor-pointer"
                    onClick={() => handleSelectConfig(config)}
                  >
                    <div className="flex items-center gap-4">
                      <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${getSourceTypeColor(config.sourceType)}`}>
                        {getSourceTypeIcon(config.sourceType)}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="font-medium">{config.name}</p>
                          <Badge
                            variant={config.status === 'active' ? 'default' : 'secondary'}
                            className="text-xs"
                          >
                            {config.status === 'active' ? '运行中' : '已停用'}
                          </Badge>
                        </div>
                        <p className="text-sm text-muted-foreground">
                          {config.connectorName} → {getTargetTypeLabel(config.targetType)}
                        </p>
                        <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
                          <span>{config.fieldMappings.length} 个字段映射</span>
                          <span>·</span>
                          <span>{config.cleanRules.length} 条清洗规则</span>
                          {config.lastSyncAt && (
                            <>
                              <span>·</span>
                              <span>上次同步: {config.lastSyncAt}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                    <ChevronRightIcon className="w-5 h-5 text-muted-foreground" />
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </motion.div>
    </motion.div>
  );
}
