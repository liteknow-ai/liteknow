import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  LayoutTemplateIcon,
  SearchIcon,
  FilterIcon,
  FileTextIcon,
  FactoryIcon,
  CalculatorIcon,
  ShoppingCartIcon,
  ServerIcon,
  DownloadIcon,
  EyeIcon,
  CheckCircleIcon,
  ClockIcon,
  UsersIcon,
  ZapIcon,
  ArrowRightIcon,
  SparklesIcon,
  LayersIcon,
  WorkflowIcon,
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';

// 模板分类
interface ITemplateCategory {
  id: string;
  name: string;
  icon: React.ReactNode;
  color: string;
  description: string;
}

// 工作流模板
interface IWorkflowTemplate {
  id: string;
  name: string;
  description: string;
  category: string;
  tags: string[];
  nodeCount: number;
  estimatedTime: string;
  difficulty: 'easy' | 'medium' | 'hard';
  usageCount: number;
  lastUpdated: string;
  features: string[];
  nodes: string[];
}

// 模板分类数据
const templateCategories: ITemplateCategory[] = [
  {
    id: 'office',
    name: '通用办公',
    icon: <FileTextIcon className="w-5 h-5" />,
    color: 'bg-blue-500',
    description: '文档处理、知识管理、批量操作',
  },
  {
    id: 'manufacturing',
    name: '生产制造',
    icon: <FactoryIcon className="w-5 h-5" />,
    color: 'bg-amber-500',
    description: '质检、设备监控、生产报表',
  },
  {
    id: 'finance',
    name: '财税合规',
    icon: <CalculatorIcon className="w-5 h-5" />,
    color: 'bg-emerald-500',
    description: '票据处理、风险筛查、报表汇总',
  },
  {
    id: 'commerce',
    name: '电商商贸',
    icon: <ShoppingCartIcon className="w-5 h-5" />,
    color: 'bg-purple-500',
    description: '售后处理、订单解析、客服话术',
  },
  {
    id: 'devops',
    name: '系统运维',
    icon: <ServerIcon className="w-5 h-5" />,
    color: 'bg-rose-500',
    description: '日志采集、故障诊断、告警推送',
  },
];

// 工作流模板数据
const workflowTemplates: IWorkflowTemplate[] = [
  // 通用办公
  {
    id: 'tpl-office-001',
    name: '文档自动入库流程',
    description: '自动监控指定文件夹，将新增文档解析后入库到知识库，支持Word、PDF、Excel等多种格式',
    category: 'office',
    tags: ['文档处理', '知识库', '自动入库'],
    nodeCount: 5,
    estimatedTime: '2-5分钟',
    difficulty: 'easy',
    usageCount: 1286,
    lastUpdated: '2026-05-10',
    features: ['文件夹监控', '自动解析', '智能分类', '批量处理'],
    nodes: ['文件监听', '格式解析', '内容提取', '知识库写入', '通知推送'],
  },
  {
    id: 'tpl-office-002',
    name: '资料智能总结',
    description: '自动读取长文档内容，使用AI生成摘要和关键要点，支持导出总结报告',
    category: 'office',
    tags: ['AI总结', '文档分析', '报告生成'],
    nodeCount: 4,
    estimatedTime: '1-3分钟',
    difficulty: 'easy',
    usageCount: 892,
    lastUpdated: '2026-05-08',
    features: ['长文解析', '智能摘要', '要点提取', '报告导出'],
    nodes: ['文档读取', '内容分段', 'AI总结', '报告生成'],
  },
  {
    id: 'tpl-office-003',
    name: '知识库自动更新',
    description: '定时同步多源数据到知识库，自动检测变更并增量更新，保持知识库时效性',
    category: 'office',
    tags: ['知识库', '定时同步', '增量更新'],
    nodeCount: 6,
    estimatedTime: '5-10分钟',
    difficulty: 'medium',
    usageCount: 567,
    lastUpdated: '2026-05-12',
    features: ['定时触发', '变更检测', '增量同步', '版本管理'],
    nodes: ['定时触发', '数据源连接', '变更检测', '内容解析', '知识库更新', '更新通知'],
  },
  {
    id: 'tpl-office-004',
    name: '批量文件处理',
    description: '批量处理文件夹内文档，支持重命名、格式转换、内容提取、归档整理等操作',
    category: 'office',
    tags: ['批量处理', '文件操作', '自动化'],
    nodeCount: 4,
    estimatedTime: '3-8分钟',
    difficulty: 'easy',
    usageCount: 743,
    lastUpdated: '2026-05-06',
    features: ['批量读取', '格式转换', '智能命名', '自动归档'],
    nodes: ['批量读取', '规则匹配', '文件处理', '归档整理'],
  },
  // 生产制造
  {
    id: 'tpl-mfg-001',
    name: '质检资料自动审核',
    description: '自动审核质检报告，比对标准阈值，识别异常数据并生成审核结论',
    category: 'manufacturing',
    tags: ['质量检测', '自动审核', '异常识别'],
    nodeCount: 6,
    estimatedTime: '1-2分钟',
    difficulty: 'medium',
    usageCount: 423,
    lastUpdated: '2026-05-11',
    features: ['报告读取', '标准比对', '异常检测', '审核结论'],
    nodes: ['报告读取', '数据提取', '标准比对', '异常判断', '结论生成', '结果推送'],
  },
  {
    id: 'tpl-mfg-002',
    name: '设备日志分析',
    description: '自动采集设备运行日志，分析异常模式，预测设备故障并提前告警',
    category: 'manufacturing',
    tags: ['设备监控', '日志分析', '故障预测'],
    nodeCount: 7,
    estimatedTime: '5-15分钟',
    difficulty: 'hard',
    usageCount: 312,
    lastUpdated: '2026-05-09',
    features: ['日志采集', '异常检测', '故障预测', '智能告警'],
    nodes: ['日志采集', '数据清洗', '模式分析', '异常检测', '故障预测', '告警生成', '通知推送'],
  },
  {
    id: 'tpl-mfg-003',
    name: '异常问题推送',
    description: '自动识别生产线异常事件，根据问题类型推送至对应责任人处理',
    category: 'manufacturing',
    tags: ['异常处理', '自动分派', '消息推送'],
    nodeCount: 5,
    estimatedTime: '实时',
    difficulty: 'medium',
    usageCount: 289,
    lastUpdated: '2026-05-07',
    features: ['异常监听', '智能分类', '责任分派', '消息推送'],
    nodes: ['异常监听', '问题分类', '责任匹配', '消息推送', '处理跟踪'],
  },
  {
    id: 'tpl-mfg-004',
    name: '生产报表自动生成',
    description: '自动汇总生产数据，生成日报、周报、月报，支持多种报表格式导出',
    category: 'manufacturing',
    tags: ['报表生成', '数据汇总', '自动定时'],
    nodeCount: 5,
    estimatedTime: '2-3分钟',
    difficulty: 'easy',
    usageCount: 534,
    lastUpdated: '2026-05-10',
    features: ['数据汇总', '报表生成', '定时发送', '多格式导出'],
    nodes: ['数据采集', '数据汇总', '报表生成', '格式转换', '报表推送'],
  },
  // 财税合规
  {
    id: 'tpl-fin-001',
    name: '票据识别归档',
    description: '自动识别发票、收据等票据信息，提取关键字段并归档到财务系统',
    category: 'finance',
    tags: ['票据识别', 'OCR', '自动归档'],
    nodeCount: 5,
    estimatedTime: '30秒-1分钟',
    difficulty: 'easy',
    usageCount: 867,
    lastUpdated: '2026-05-12',
    features: ['票据扫描', 'OCR识别', '字段提取', '自动归档'],
    nodes: ['票据读取', 'OCR识别', '字段提取', '数据校验', '系统归档'],
  },
  {
    id: 'tpl-fin-002',
    name: '财税法规自查',
    description: '自动检查财务数据合规性，比对最新财税法规，识别潜在风险点',
    category: 'finance',
    tags: ['合规检查', '风险识别', '法规比对'],
    nodeCount: 6,
    estimatedTime: '3-5分钟',
    difficulty: 'hard',
    usageCount: 234,
    lastUpdated: '2026-05-11',
    features: ['数据读取', '法规比对', '风险识别', '合规报告'],
    nodes: ['财务数据读取', '法规库查询', '规则匹配', '风险识别', '报告生成', '结果推送'],
  },
  {
    id: 'tpl-fin-003',
    name: '风险单据筛查',
    description: '自动筛查异常单据，识别重复报销、金额异常、审批缺失等风险',
    category: 'finance',
    tags: ['风险筛查', '异常检测', '单据审核'],
    nodeCount: 5,
    estimatedTime: '1-2分钟',
    difficulty: 'medium',
    usageCount: 456,
    lastUpdated: '2026-05-08',
    features: ['单据读取', '异常检测', '风险评分', '预警通知'],
    nodes: ['单据采集', '规则校验', '异常检测', '风险评分', '预警推送'],
  },
  {
    id: 'tpl-fin-004',
    name: '月度报表自动汇总',
    description: '自动汇总各部门财务数据，生成月度财务报表并发送给管理层',
    category: 'finance',
    tags: ['报表汇总', '定时任务', '自动发送'],
    nodeCount: 6,
    estimatedTime: '5-10分钟',
    difficulty: 'medium',
    usageCount: 378,
    lastUpdated: '2026-05-09',
    features: ['数据汇总', '报表生成', '定时发送', '权限控制'],
    nodes: ['定时触发', '数据汇总', '报表生成', '数据校验', '审批流转', '报表发送'],
  },
  // 电商商贸
  {
    id: 'tpl-com-001',
    name: '售后问题分类',
    description: '自动分析客户售后咨询内容，智能分类问题类型并分派给对应客服组',
    category: 'commerce',
    tags: ['售后处理', '智能分类', '自动分派'],
    nodeCount: 5,
    estimatedTime: '实时',
    difficulty: 'easy',
    usageCount: 623,
    lastUpdated: '2026-05-10',
    features: ['内容分析', '智能分类', '自动分派', '优先级判定'],
    nodes: ['消息监听', '内容分析', '问题分类', '优先级判定', '工单分派'],
  },
  {
    id: 'tpl-com-002',
    name: '客户话术生成',
    description: '根据客户问题和订单信息，自动生成个性化回复话术，提升客服效率',
    category: 'commerce',
    tags: ['话术生成', 'AI写作', '客服辅助'],
    nodeCount: 4,
    estimatedTime: '5-10秒',
    difficulty: 'easy',
    usageCount: 789,
    lastUpdated: '2026-05-11',
    features: ['问题分析', '话术生成', '风格适配', '知识库联动'],
    nodes: ['问题分析', '订单查询', '话术生成', '回复推送'],
  },
  {
    id: 'tpl-com-003',
    name: '订单数据解析',
    description: '自动解析订单数据，提取关键信息并同步到ERP、财务等系统',
    category: 'commerce',
    tags: ['订单处理', '数据同步', '系统对接'],
    nodeCount: 5,
    estimatedTime: '1-2分钟',
    difficulty: 'medium',
    usageCount: 534,
    lastUpdated: '2026-05-07',
    features: ['订单读取', '数据解析', '多系统同步', '异常处理'],
    nodes: ['订单监听', '数据解析', '数据校验', '系统同步', '同步确认'],
  },
  {
    id: 'tpl-com-004',
    name: '投诉工单自动归档',
    description: '自动处理客户投诉工单，记录处理过程，归档到客户档案库',
    category: 'commerce',
    tags: ['投诉处理', '工单管理', '自动归档'],
    nodeCount: 5,
    estimatedTime: '实时',
    difficulty: 'easy',
    usageCount: 412,
    lastUpdated: '2026-05-12',
    features: ['工单监听', '处理跟踪', '满意度分析', '自动归档'],
    nodes: ['工单监听', '处理跟踪', '结果确认', '满意度分析', '档案归档'],
  },
  // 系统运维
  {
    id: 'tpl-ops-001',
    name: '系统日志采集',
    description: '自动采集服务器、应用系统日志，集中存储并提供检索分析能力',
    category: 'devops',
    tags: ['日志采集', '集中存储', '检索分析'],
    nodeCount: 4,
    estimatedTime: '持续运行',
    difficulty: 'easy',
    usageCount: 567,
    lastUpdated: '2026-05-10',
    features: ['日志监听', '实时采集', '数据清洗', '集中存储'],
    nodes: ['日志监听', '实时采集', '数据清洗', '存储入库'],
  },
  {
    id: 'tpl-ops-002',
    name: '故障智能诊断',
    description: '基于日志和监控数据，自动诊断系统故障原因并推荐解决方案',
    category: 'devops',
    tags: ['故障诊断', '智能分析', '自动修复'],
    nodeCount: 7,
    estimatedTime: '1-3分钟',
    difficulty: 'hard',
    usageCount: 298,
    lastUpdated: '2026-05-11',
    features: ['异常检测', '根因分析', '方案推荐', '自动修复'],
    nodes: ['监控监听', '异常检测', '日志分析', '根因定位', '方案推荐', '修复执行', '结果验证'],
  },
  {
    id: 'tpl-ops-003',
    name: '运维记录自动归档',
    description: '自动记录运维操作过程，生成运维日志并归档到知识库',
    category: 'devops',
    tags: ['运维记录', '操作审计', '知识沉淀'],
    nodeCount: 4,
    estimatedTime: '实时',
    difficulty: 'easy',
    usageCount: 445,
    lastUpdated: '2026-05-08',
    features: ['操作监听', '记录生成', '知识沉淀', '审计追溯'],
    nodes: ['操作监听', '记录生成', '内容审核', '知识库归档'],
  },
  {
    id: 'tpl-ops-004',
    name: '异常告警推送',
    description: '实时监控系统指标，异常时自动推送告警到对应责任人',
    category: 'devops',
    tags: ['监控告警', '实时推送', '故障通知'],
    nodeCount: 5,
    estimatedTime: '实时',
    difficulty: 'medium',
    usageCount: 689,
    lastUpdated: '2026-05-09',
    features: ['指标监控', '异常检测', '智能分级', '多渠道推送'],
    nodes: ['指标采集', '异常检测', '告警分级', '责任匹配', '消息推送'],
  },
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

export default function WorkflowTemplatesSection() {
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState<IWorkflowTemplate | null>(null);
  const [isImportDialogOpen, setIsImportDialogOpen] = useState(false);
  const [importingTemplate, setImportingTemplate] = useState<string | null>(null);

  const filteredTemplates = workflowTemplates.filter((template) => {
    const matchCategory = selectedCategory === 'all' || template.category === selectedCategory;
    const matchSearch =
      template.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      template.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
      template.tags.some((tag) => tag.toLowerCase().includes(searchQuery.toLowerCase()));
    return matchCategory && matchSearch;
  });

  const handleImport = async (template: IWorkflowTemplate) => {
    setImportingTemplate(template.id);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    setImportingTemplate(null);
    setIsImportDialogOpen(false);
    setSelectedTemplate(null);
    toast.success(`模板「${template.name}」导入成功`, {
      description: '已创建工作流，请前往画布查看',
    });
  };

  const getDifficultyBadge = (difficulty: string) => {
    switch (difficulty) {
      case 'easy':
        return <Badge variant="outline" className="text-xs bg-emerald-50 text-emerald-600 border-emerald-200">简单</Badge>;
      case 'medium':
        return <Badge variant="outline" className="text-xs bg-amber-50 text-amber-600 border-amber-200">中等</Badge>;
      case 'hard':
        return <Badge variant="outline" className="text-xs bg-rose-50 text-rose-600 border-rose-200">高级</Badge>;
      default:
        return null;
    }
  };

  const getCategoryColor = (categoryId: string) => {
    const category = templateCategories.find((c) => c.id === categoryId);
    return category?.color || 'bg-gray-500';
  };

  return (
    <motion.div className="w-full space-y-6" variants={containerVariants} initial="hidden" animate="visible">
      {/* 分类选择 - 简洁标签样式 */}
      <motion.div variants={itemVariants}>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setSelectedCategory('all')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-medium transition-all duration-200 ${
              selectedCategory === 'all'
                ? 'bg-primary text-white shadow-sm shadow-primary/30 hover:shadow-md hover:shadow-primary/40'
                : 'bg-white border border-border text-muted-foreground hover:border-primary/40 hover:text-primary hover:bg-primary/5'
            }`}
          >
            <LayoutTemplateIcon className="w-4 h-4" />
            全部模板
            <span className={`ml-1 px-1.5 py-0.5 text-xs rounded-full ${
              selectedCategory === 'all' ? 'bg-white/20' : 'bg-muted/50 text-muted-foreground'
            }`}>
              {workflowTemplates.length}
            </span>
          </button>
          {templateCategories.map((category) => (
            <button
              key={category.id}
              onClick={() => setSelectedCategory(category.id)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-medium transition-all duration-200 ${
                selectedCategory === category.id
                  ? 'bg-primary text-white shadow-sm shadow-primary/30 hover:shadow-md hover:shadow-primary/40'
                  : 'bg-white border border-border text-muted-foreground hover:border-primary/40 hover:text-primary hover:bg-primary/5'
              }`}
            >
              {category.icon}
              <span>{category.name}</span>
              <span className={`ml-1 px-1.5 py-0.5 text-xs rounded-full ${
                selectedCategory === category.id ? 'bg-white/20' : 'bg-muted/50 text-muted-foreground'
              }`}>
                {workflowTemplates.filter((t) => t.category === category.id).length}
              </span>
            </button>
          ))}
        </div>
      </motion.div>

      {/* 搜索栏 */}
      <motion.div variants={itemVariants} className="flex items-center gap-3">
        <div className="relative flex-1">
          <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="搜索模板名称、描述或标签..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select defaultValue="popular">
          <SelectTrigger className="w-[140px]">
            <FilterIcon className="w-4 h-4 mr-2" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="popular">最热使用</SelectItem>
            <SelectItem value="newest">最新更新</SelectItem>
            <SelectItem value="difficulty-asc">难度从低到高</SelectItem>
            <SelectItem value="difficulty-desc">难度从高到低</SelectItem>
          </SelectContent>
        </Select>
      </motion.div>

      {/* 模板列表 */}
      <motion.div variants={itemVariants}>
        {filteredTemplates.length === 0 ? (
          <div className="text-center py-12">
            <LayoutTemplateIcon className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
            <p className="text-muted-foreground">未找到匹配的模板</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredTemplates.map((template) => (
              <motion.div key={template.id} variants={itemVariants}>
                <Card className="h-full hover:shadow-md transition-shadow group">
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between">
                      <div className="flex items-start gap-3">
                        <div className={`w-10 h-10 rounded-lg ${getCategoryColor(template.category)} flex items-center justify-center text-white shrink-0`}>
                          <WorkflowIcon className="w-5 h-5" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <CardTitle className="text-base font-semibold truncate">{template.name}</CardTitle>
                          <div className="flex items-center gap-2 mt-1">
                            {getDifficultyBadge(template.difficulty)}
                            <span className="text-xs text-muted-foreground flex items-center gap-1">
                              <ClockIcon className="w-3 h-3" />
                              {template.estimatedTime}
                            </span>
                          </div>
                        </div>
                      </div>
                      <span className="text-xs text-muted-foreground flex items-center gap-1">
                        <UsersIcon className="w-3 h-3" />
                        {template.usageCount}
                      </span>
                    </div>
                  </CardHeader>
                  <CardContent className="pt-0">
                    <p className="text-sm text-muted-foreground line-clamp-2 mb-3">{template.description}</p>
                    <div className="flex flex-wrap gap-1.5 mb-3">
                      {template.tags.map((tag) => (
                        <Badge key={tag} variant="secondary" className="text-xs font-normal">
                          {tag}
                        </Badge>
                      ))}
                    </div>
                    <div className="flex items-center justify-between pt-3 border-t border-border">
                      <div className="flex items-center gap-4 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1">
                          <LayersIcon className="w-3.5 h-3.5" />
                          {template.nodeCount}个节点
                        </span>
                        <span className="flex items-center gap-1">
                          <ClockIcon className="w-3.5 h-3.5" />
                          {template.lastUpdated}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setSelectedTemplate(template);
                            setIsImportDialogOpen(true);
                          }}
                        >
                          <EyeIcon className="w-4 h-4" />
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => handleImport(template)}
                          disabled={importingTemplate === template.id}
                        >
                          {importingTemplate === template.id ? (
                            <motion.div
                              animate={{ rotate: 360 }}
                              transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
                            >
                              <ZapIcon className="w-4 h-4" />
                            </motion.div>
                          ) : (
                            <DownloadIcon className="w-4 h-4 mr-1" />
                          )}
                          导入
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </div>
        )}
      </motion.div>

      {/* 模板详情对话框 */}
      <Dialog open={isImportDialogOpen} onOpenChange={setIsImportDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          {selectedTemplate && (
            <>
              <DialogHeader>
                <div className="flex items-start gap-3">
                  <div className={`w-12 h-12 rounded-lg ${getCategoryColor(selectedTemplate.category)} flex items-center justify-center text-white shrink-0`}>
                    <WorkflowIcon className="w-6 h-6" />
                  </div>
                  <div className="flex-1">
                    <DialogTitle className="text-lg">{selectedTemplate.name}</DialogTitle>
                    <DialogDescription className="mt-1">{selectedTemplate.description}</DialogDescription>
                    <div className="flex items-center gap-2 mt-2">
                      {getDifficultyBadge(selectedTemplate.difficulty)}
                      {selectedTemplate.tags.map((tag) => (
                        <Badge key={tag} variant="secondary" className="text-xs">
                          {tag}
                        </Badge>
                      ))}
                    </div>
                  </div>
                </div>
              </DialogHeader>

              <div className="space-y-4 py-4">
                {/* 核心特性 */}
                <div>
                  <h4 className="text-sm font-medium mb-2 flex items-center gap-2">
                    <SparklesIcon className="w-4 h-4 text-amber-500" />
                    核心特性
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {selectedTemplate.features.map((feature) => (
                      <Badge key={feature} variant="outline" className="font-normal">
                        <CheckCircleIcon className="w-3 h-3 mr-1 text-emerald-500" />
                        {feature}
                      </Badge>
                    ))}
                  </div>
                </div>

                {/* 流程节点 */}
                <div>
                  <h4 className="text-sm font-medium mb-2 flex items-center gap-2">
                    <LayersIcon className="w-4 h-4 text-blue-500" />
                    流程节点 ({selectedTemplate.nodeCount}个)
                  </h4>
                  <div className="flex items-center flex-wrap gap-2">
                    {selectedTemplate.nodes.map((node, index) => (
                      <React.Fragment key={node}>
                        <Badge variant="secondary" className="font-normal">
                          {index + 1}. {node}
                        </Badge>
                        {index < selectedTemplate.nodes.length - 1 && (
                          <ArrowRightIcon className="w-3 h-3 text-muted-foreground" />
                        )}
                      </React.Fragment>
                    ))}
                  </div>
                </div>

                {/* 使用统计 */}
                <div className="grid grid-cols-3 gap-4 p-4 bg-muted/50 rounded-lg">
                  <div className="text-center">
                    <p className="text-2xl font-bold text-primary">{selectedTemplate.usageCount}</p>
                    <p className="text-xs text-muted-foreground">累计使用</p>
                  </div>
                  <div className="text-center">
                    <p className="text-2xl font-bold text-blue-500">{selectedTemplate.nodeCount}</p>
                    <p className="text-xs text-muted-foreground">节点数量</p>
                  </div>
                  <div className="text-center">
                    <p className="text-2xl font-bold text-emerald-500">{selectedTemplate.estimatedTime}</p>
                    <p className="text-xs text-muted-foreground">预计耗时</p>
                  </div>
                </div>

                {/* 导入说明 */}
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg">
                  <p className="text-sm text-amber-800">
                    <strong>导入说明：</strong>导入后将创建工作流副本，您可以根据实际业务需求进行修改调整。
                    模板中的MCP工具、知识库引用需要您提前配置好对应资源。
                  </p>
                </div>
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setIsImportDialogOpen(false)}>
                  取消
                </Button>
                <Button
                  onClick={() => handleImport(selectedTemplate)}
                  disabled={importingTemplate === selectedTemplate.id}
                  className="gap-2"
                >
                  {importingTemplate === selectedTemplate.id ? (
                    <>
                      <motion.div
                        animate={{ rotate: 360 }}
                        transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
                      >
                        <ZapIcon className="w-4 h-4" />
                      </motion.div>
                      导入中...
                    </>
                  ) : (
                    <>
                      <DownloadIcon className="w-4 h-4" />
                      一键导入模板
                    </>
                  )}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}
