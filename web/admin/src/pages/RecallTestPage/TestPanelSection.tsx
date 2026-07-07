import React from 'react';
import { motion } from 'framer-motion';
import {
  SearchIcon,
  Settings2Icon,
  DatabaseIcon,
  PlayIcon,
  MessageSquareIcon,
  SlidersHorizontalIcon,
  CheckIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { toast } from 'sonner';

interface ITestPanelProps {
  onStartTest: (config: ITestConfig) => void;
  isLoading?: boolean;
}

export interface ITestConfig {
  question: string;
  knowledgeBaseId: string;
  topK: number;
  enableSemanticSearch: boolean;
  enableFullTextSearch: boolean;
  enableFuzzySearch: boolean;
  similarityThreshold: number;
}

const containerVariants = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.3 },
  },
};

const mockKnowledgeBases = [
  { id: 'kb-001', name: '产品知识库', docCount: 156 },
  { id: 'kb-002', name: '销售知识库', docCount: 89 },
  { id: 'kb-003', name: '客服知识库', docCount: 234 },
  { id: 'kb-004', name: '人事制度库', docCount: 67 },
  { id: 'kb-005', name: '财务规范库', docCount: 45 },
];

const topKOptions = [
  { value: 5, label: 'Top 5', description: '精准匹配，适合明确问题' },
  { value: 10, label: 'Top 10', description: '平衡模式，推荐设置' },
  { value: 20, label: 'Top 20', description: '宽泛搜索，适合探索性问答' },
];

const similarityOptions = [
  { value: 0.7, label: '0.7', description: '宽松匹配' },
  { value: 0.8, label: '0.8', description: '标准匹配' },
  { value: 0.9, label: '0.9', description: '严格匹配' },
];

export default function TestPanelSection({ onStartTest, isLoading = false }: ITestPanelProps) {
  const [config, setConfig] = React.useState<ITestConfig>({
    question: '',
    knowledgeBaseId: 'kb-001',
    topK: 10,
    enableSemanticSearch: true,
    enableFullTextSearch: true,
    enableFuzzySearch: false,
    similarityThreshold: 0.8,
  });

  const [showAdvanced, setShowAdvanced] = React.useState(false);

  const handleStartTest = () => {
    if (!config.question.trim()) {
      toast.error('请输入测试问题');
      return;
    }
    if (!config.knowledgeBaseId) {
      toast.error('请选择知识库');
      return;
    }
    onStartTest(config);
  };

  const canStartTest = config.question.trim().length > 0 && config.knowledgeBaseId && !isLoading;

  return (
    <motion.div variants={containerVariants} initial="hidden" animate="visible">
      <Card className="border-border/50">
        <CardHeader className="pb-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
                <SearchIcon className="w-5 h-5 text-primary" />
              </div>
              <div>
                <CardTitle className="text-base">召回测试</CardTitle>
                <CardDescription>输入业务问题，测试知识库召回效果</CardDescription>
              </div>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowAdvanced(!showAdvanced)}
              className="gap-1"
            >
              <SlidersHorizontalIcon className="w-4 h-4" />
              {showAdvanced ? '收起配置' : '高级配置'}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* 问题输入区域 */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="flex items-center gap-2">
                <MessageSquareIcon className="w-4 h-4 text-muted-foreground" />
                测试问题
              </Label>
              <span className="text-xs text-muted-foreground">
                {config.question.length}/500
              </span>
            </div>
            <Textarea
              placeholder="请输入企业真实业务问题，例如：公司的年假政策是什么？如何申请报销？"
              value={config.question}
              onChange={(e) => setConfig({ ...config, question: e.target.value })}
              className="min-h-[100px] resize-none"
              maxLength={500}
            />
            <p className="text-xs text-muted-foreground">
              建议输入员工日常实际业务问题，以测试真实召回效果
            </p>
          </div>

          {/* 基础配置 */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label className="flex items-center gap-2">
                <DatabaseIcon className="w-4 h-4 text-muted-foreground" />
                选择知识库
              </Label>
              <Select
                value={config.knowledgeBaseId}
                onValueChange={(value) => setConfig({ ...config, knowledgeBaseId: value })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="选择知识库" />
                </SelectTrigger>
                <SelectContent>
                  {mockKnowledgeBases.map((kb) => (
                    <SelectItem key={kb.id} value={kb.id}>
                      <div className="flex items-center justify-between w-full">
                        <span>{kb.name}</span>
                        <Badge variant="secondary" className="ml-2 text-xs">
                          {kb.docCount} 文档
                        </Badge>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label className="flex items-center gap-2">
                <Settings2Icon className="w-4 h-4 text-muted-foreground" />
                召回条数
              </Label>
              <Select
                value={config.topK.toString()}
                onValueChange={(value) => setConfig({ ...config, topK: parseInt(value) })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {topKOptions.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value.toString()}>
                      <div className="flex flex-col">
                        <span>{opt.label}</span>
                        <span className="text-xs text-muted-foreground">{opt.description}</span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* 高级配置 */}
          {showAdvanced && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="space-y-4 pt-4 border-t border-border"
            >
              <div className="space-y-3">
                <Label className="text-sm font-medium">检索模式配置</Label>
                <div className="grid grid-cols-3 gap-4">
                  <div className="flex items-center justify-between p-3 border rounded-lg">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-blue-500" />
                      <span className="text-sm">语义检索</span>
                    </div>
                    <Switch
                      checked={config.enableSemanticSearch}
                      onCheckedChange={(checked) =>
                        setConfig({ ...config, enableSemanticSearch: checked })
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between p-3 border rounded-lg">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-green-500" />
                      <span className="text-sm">全文检索</span>
                    </div>
                    <Switch
                      checked={config.enableFullTextSearch}
                      onCheckedChange={(checked) =>
                        setConfig({ ...config, enableFullTextSearch: checked })
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between p-3 border rounded-lg">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-orange-500" />
                      <span className="text-sm">模糊检索</span>
                    </div>
                    <Switch
                      checked={config.enableFuzzySearch}
                      onCheckedChange={(checked) =>
                        setConfig({ ...config, enableFuzzySearch: checked })
                      }
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <Label className="text-sm font-medium">相似度阈值</Label>
                <Select
                  value={config.similarityThreshold.toString()}
                  onValueChange={(value) =>
                    setConfig({ ...config, similarityThreshold: parseFloat(value) })
                  }
                >
                  <SelectTrigger className="w-[200px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {similarityOptions.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value.toString()}>
                        <div className="flex items-center gap-2">
                          <span>{opt.label}</span>
                          <span className="text-xs text-muted-foreground">- {opt.description}</span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  低于此阈值的召回片段将被过滤，建议保持默认值 0.8
                </p>
              </div>
            </motion.div>
          )}

          {/* 开始测试按钮 */}
          <div className="pt-2">
            <Button
              onClick={handleStartTest}
              disabled={!canStartTest}
              className="w-full gap-2"
              size="lg"
            >
              {isLoading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  测试中...
                </>
              ) : (
                <>
                  <PlayIcon className="w-4 h-4" />
                  开始召回测试
                </>
              )}
            </Button>
            {!config.question.trim() && (
              <p className="text-xs text-center text-muted-foreground mt-2">
                请输入测试问题后开始测试
              </p>
            )}
          </div>
        </CardContent>
      </Card>
    </motion.div>
  );
}
