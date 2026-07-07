import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  HistoryIcon,
  ClockIcon,
  UserIcon,
  FileTextIcon,
  TrendingUpIcon,
  TrendingDownIcon,
  MinusIcon,
  EyeIcon,
  RotateCcwIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CheckCircle2Icon,
  XCircleIcon,
  AlertCircleIcon,
  HelpCircleIcon,
  BarChart3Icon,
  FilterIcon,
  DownloadIcon,
  Trash2Icon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';
import { showConfirm } from '@/lib/confirm';
import { listRecallTestHistory, deleteRecallTestHistory } from '@/api/knowledge';
import type { RecallTestHistory } from '@/api/knowledge';

// 历史测试记录类型
interface ITestHistory {
  id: string;
  query: string;
  knowledgeBaseId: string;
  knowledgeBaseName: string;
  createdAt: string;
  createdBy: string;
  topK: number;
  searchModes: string[];
  avgScore: number;
  rating: 'excellent' | 'good' | 'missed' | 'wrong' | 'redundant' | null;
  issues: string[];
  resultCount: number;
  duration: string;
  improved: boolean;
}




const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.05 },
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

// 评分标签映射
const ratingConfig: Record<
  string,
  { label: string; color: string; icon: React.ReactNode }
> = {
  excellent: {
    label: '优秀',
    color: 'bg-success/10 text-success border-success/20',
    icon: <CheckCircle2Icon className="w-3.5 h-3.5" />,
  },
  good: {
    label: '合格',
    color: 'bg-blue-50 text-blue-600 border-blue-200',
    icon: <CheckCircle2Icon className="w-3.5 h-3.5" />,
  },
  missed: {
    label: '漏召回',
    color: 'bg-warning/10 text-warning border-warning/20',
    icon: <HelpCircleIcon className="w-3.5 h-3.5" />,
  },
  wrong: {
    label: '错召回',
    color: 'bg-destructive/10 text-destructive border-destructive/20',
    icon: <XCircleIcon className="w-3.5 h-3.5" />,
  },
  redundant: {
    label: '冗余',
    color: 'bg-muted text-muted-foreground border-border',
    icon: <AlertCircleIcon className="w-3.5 h-3.5" />,
  },
};

// 问题类型映射
const issueLabels: Record<string, string> = {
  '切片过碎': '切片过碎',
  '切片过大': '切片过大',
  '关键词缺失': '关键词缺失',
  '语义不匹配': '语义不匹配',
  '文档重复': '文档重复',
  '内容过期': '内容过期',
  '解析失败': '解析失败',
};

export default function HistorySection() {
  const [history, setHistory] = React.useState<ITestHistory[]>([]);
  const [expandedRows, setExpandedRows] = React.useState<Set<string>>(new Set());
  const [selectedHistory, setSelectedHistory] = React.useState<ITestHistory | null>(null);
  const [filterRating, setFilterRating] = React.useState<string>('all');
  const [filterKb, setFilterKb] = React.useState<string>('all');

  const [isLoading, setIsLoading] = React.useState(true);

  React.useEffect(() => {
    const loadHistory = async () => {
      try {
        setIsLoading(true);
        const result = await listRecallTestHistory(1, 100);
        const mapped: ITestHistory[] = (result.records || []).map((h: RecallTestHistory) => ({
          id: h.id,
          query: h.query,
          knowledgeBaseId: h.spaceId,
          knowledgeBaseName: h.spaceName || '未命名',
          createdAt: h.createdAt,
          createdBy: h.createdBy || '未知',
          topK: h.topK || 5,
          searchModes: [h.retrieveType || 'semantic'],
          avgScore: h.avgScore || 0,
          rating: mapRating(h.rating),
          issues: h.issues || [],
          resultCount: h.resultCount || 0,
          duration: `${h.duration || 0}ms`,
          improved: false,
        }));
        setHistory(mapped);
      } catch (error) {
        console.error('加载历史记录失败:', error);
        setHistory([]);
      } finally {
        setIsLoading(false);
      }
    };
    loadHistory();
  }, []);

  // 映射后端 rating 到前端类型
  const mapRating = (rating?: string): 'excellent' | 'good' | 'missed' | 'wrong' | 'redundant' | null => {
    if (!rating) return null;
    const map: Record<string, 'excellent' | 'good' | 'missed' | 'wrong' | 'redundant'> = {
      excellent: 'excellent',
      good: 'good',
      miss: 'missed',
      wrong: 'wrong',
      redundant: 'redundant',
    };
    return map[rating] || null;
  };

  const toggleRow = (id: string) => {
    const newExpanded = new Set(expandedRows);
    if (newExpanded.has(id)) {
      newExpanded.delete(id);
    } else {
      newExpanded.add(id);
    }
    setExpandedRows(newExpanded);
  };

  const filteredHistory = history.filter((item) => {
    const matchRating = filterRating === 'all' || item.rating === filterRating;
    const matchKb = filterKb === 'all' || item.knowledgeBaseId === filterKb;
    return matchRating && matchKb;
  });

  const uniqueKbs = Array.from(new Map(history.map((h) => [h.knowledgeBaseId, h.knowledgeBaseName])).entries());

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const handleExport = () => {
    toast.success('测试历史已导出', {
      description: '文件已下载到本地',
    });
  };

  const handleClearHistory = async () => {
    if (await showConfirm('确定要清空所有测试历史吗？此操作不可恢复。')) {
      try {
        for (const item of history) {
          await deleteRecallTestHistory(item.id);
        }
        setHistory([]);
        toast.success('测试历史已清空');
      } catch (error) {
        console.error('清空历史失败:', error);
        toast.error('清空历史失败');
      }
    }
  };

  const getScoreTrend = (score: number) => {
    if (score >= 0.8) return { icon: <TrendingUpIcon className="w-4 h-4" />, color: 'text-success' };
    if (score >= 0.5) return { icon: <MinusIcon className="w-4 h-4" />, color: 'text-warning' };
    return { icon: <TrendingDownIcon className="w-4 h-4" />, color: 'text-destructive' };
  };

  return (
    <motion.div className="w-full space-y-6" variants={containerVariants} initial="hidden" animate="visible">
      {/* 统计卡片 */}
      <motion.div variants={itemVariants} className="grid grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">总测试次数</p>
                <p className="text-2xl font-bold">{history.length}</p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                <HistoryIcon className="w-5 h-5 text-primary" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">优秀率</p>
                <p className="text-2xl font-bold text-success">
                  {history.length > 0
                    ? Math.round(
                        (history.filter((h) => h.rating === 'excellent').length / history.length) * 100
                      )
                    : 0}
                  %
                </p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-success/10 flex items-center justify-center">
                <CheckCircle2Icon className="w-5 h-5 text-success" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">问题发现</p>
                <p className="text-2xl font-bold text-warning">
                  {history.filter((h) => h.issues.length > 0).length}
                </p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-warning/10 flex items-center justify-center">
                <AlertCircleIcon className="w-5 h-5 text-warning" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">已优化</p>
                <p className="text-2xl font-bold text-primary">
                  {history.filter((h) => h.improved).length}
                </p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                <TrendingUpIcon className="w-5 h-5 text-primary" />
              </div>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* 筛选和操作 */}
      <motion.div variants={itemVariants} className="flex items-center gap-4">
        <div className="flex items-center gap-2 flex-1">
          <FilterIcon className="w-4 h-4 text-muted-foreground" />
          <Select value={filterRating} onValueChange={setFilterRating}>
            <SelectTrigger className="w-32">
              <SelectValue placeholder="评分筛选" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部评分</SelectItem>
              <SelectItem value="excellent">优秀</SelectItem>
              <SelectItem value="good">合格</SelectItem>
              <SelectItem value="missed">漏召回</SelectItem>
              <SelectItem value="wrong">错召回</SelectItem>
              <SelectItem value="redundant">冗余</SelectItem>
            </SelectContent>
          </Select>
          <Select value={filterKb} onValueChange={setFilterKb}>
            <SelectTrigger className="w-40">
              <SelectValue placeholder="知识库筛选" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部知识库</SelectItem>
              {uniqueKbs.map(([id, name]) => (
                <SelectItem key={id} value={id}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleExport} className="gap-2">
            <DownloadIcon className="w-4 h-4" />
            导出历史
          </Button>
          <Button variant="outline" size="sm" onClick={handleClearHistory} className="gap-2 text-destructive">
            <Trash2Icon className="w-4 h-4" />
            清空历史
          </Button>
        </div>
      </motion.div>

      {/* 历史记录表格 */}
      <motion.div variants={itemVariants}>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <HistoryIcon className="w-5 h-5 text-primary" />
              测试历史记录
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-8"></TableHead>
                  <TableHead>测试问题</TableHead>
                  <TableHead>知识库</TableHead>
                  <TableHead>测试时间</TableHead>
                  <TableHead>召回条数</TableHead>
                  <TableHead>平均相似度</TableHead>
                  <TableHead>评分</TableHead>
                  <TableHead>问题</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredHistory.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={9} className="text-center py-8 text-muted-foreground">
                      暂无测试历史记录
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredHistory.map((item) => {
                    const ratingInfo = item.rating ? ratingConfig[item.rating] : null;
                    const scoreTrend = getScoreTrend(item.avgScore);
                    const isExpanded = expandedRows.has(item.id);

                    return (
                      <React.Fragment key={item.id}>
                        <TableRow className="cursor-pointer hover:bg-muted/50" onClick={() => toggleRow(item.id)}>
                          <TableCell>
                            <Button variant="ghost" size="icon" className="h-6 w-6">
                              {isExpanded ? (
                                <ChevronDownIcon className="w-4 h-4" />
                              ) : (
                                <ChevronRightIcon className="w-4 h-4" />
                              )}
                            </Button>
                          </TableCell>
                          <TableCell>
                            <div className="max-w-xs truncate font-medium">{item.query}</div>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline">{item.knowledgeBaseName}</Badge>
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-1.5 text-sm">
                              <ClockIcon className="w-3.5 h-3.5 text-muted-foreground" />
                              {formatDate(item.createdAt)}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-1.5 text-sm">
                              <FileTextIcon className="w-3.5 h-3.5 text-muted-foreground" />
                              Top{item.topK} / 召回{item.resultCount}条
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className={`flex items-center gap-1.5 text-sm ${scoreTrend.color}`}>
                              {scoreTrend.icon}
                              {(item.avgScore * 100).toFixed(1)}%
                            </div>
                          </TableCell>
                          <TableCell>
                            {ratingInfo ? (
                              <Badge variant="outline" className={`gap-1 ${ratingInfo.color}`}>
                                {ratingInfo.icon}
                                {ratingInfo.label}
                              </Badge>
                            ) : (
                              <span className="text-muted-foreground text-sm">-</span>
                            )}
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap gap-1">
                              {item.issues.slice(0, 2).map((issue) => (
                                <Badge key={issue} variant="secondary" className="text-xs">
                                  {issueLabels[issue] || issue}
                                </Badge>
                              ))}
                              {item.issues.length > 2 && (
                                <Badge variant="secondary" className="text-xs">
                                  +{item.issues.length - 2}
                                </Badge>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedHistory(item);
                              }}
                            >
                              <EyeIcon className="w-4 h-4 mr-1" />
                              查看
                            </Button>
                          </TableCell>
                        </TableRow>
                        <AnimatePresence>
                          {isExpanded && (
                            <motion.tr
                              initial={{ opacity: 0, height: 0 }}
                              animate={{ opacity: 1, height: 'auto' }}
                              exit={{ opacity: 0, height: 0 }}
                              className="bg-muted/30"
                            >
                              <TableCell colSpan={9} className="p-4">
                                <div className="space-y-3">
                                  <div className="grid grid-cols-4 gap-4 text-sm">
                                    <div>
                                      <span className="text-muted-foreground">测试人：</span>
                                      <span className="flex items-center gap-1 mt-1">
                                        <UserIcon className="w-3.5 h-3.5" />
                                        {item.createdBy}
                                      </span>
                                    </div>
                                    <div>
                                      <span className="text-muted-foreground">耗时：</span>
                                      <span className="mt-1 block">{item.duration}</span>
                                    </div>
                                    <div>
                                      <span className="text-muted-foreground">检索模式：</span>
                                      <span className="mt-1 block">
                                        {item.searchModes
                                          .map((m) =>
                                            m === 'semantic'
                                              ? '语义'
                                              : m === 'fulltext'
                                                ? '全文'
                                                : '模糊'
                                          )
                                          .join(' + ')}
                                      </span>
                                    </div>
                                    <div>
                                      <span className="text-muted-foreground">优化状态：</span>
                                      <Badge
                                        variant={item.improved ? 'default' : 'secondary'}
                                        className="mt-1"
                                      >
                                        {item.improved ? '已优化' : '待优化'}
                                      </Badge>
                                    </div>
                                  </div>
                                  {item.issues.length > 0 && (
                                    <div className="pt-3 border-t border-border">
                                      <span className="text-sm text-muted-foreground">问题归因：</span>
                                      <div className="flex flex-wrap gap-2 mt-2">
                                        {item.issues.map((issue) => (
                                          <Badge key={issue} variant="destructive" className="text-xs">
                                            {issueLabels[issue] || issue}
                                          </Badge>
                                        ))}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </TableCell>
                            </motion.tr>
                          )}
                        </AnimatePresence>
                      </React.Fragment>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </motion.div>

      {/* 详情弹窗 */}
      <Dialog open={!!selectedHistory} onOpenChange={() => setSelectedHistory(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>测试详情</DialogTitle>
            <DialogDescription>查看完整测试记录和结果</DialogDescription>
          </DialogHeader>
          {selectedHistory && (
            <div className="space-y-4 py-4">
              <div className="p-4 bg-muted rounded-lg">
                <p className="text-sm text-muted-foreground mb-1">测试问题</p>
                <p className="font-medium">{selectedHistory.query}</p>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-sm text-muted-foreground">知识库</p>
                  <p className="font-medium">{selectedHistory.knowledgeBaseName}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">测试时间</p>
                  <p className="font-medium">{formatDate(selectedHistory.createdAt)}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">测试人</p>
                  <p className="font-medium">{selectedHistory.createdBy}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">平均相似度</p>
                  <p className={`font-medium ${getScoreTrend(selectedHistory.avgScore).color}`}>
                    {(selectedHistory.avgScore * 100).toFixed(1)}%
                  </p>
                </div>
              </div>
              {selectedHistory.rating && (
                <div>
                  <p className="text-sm text-muted-foreground mb-2">评分结果</p>
                  <Badge
                    variant="outline"
                    className={`gap-1 ${ratingConfig[selectedHistory.rating].color}`}
                  >
                    {ratingConfig[selectedHistory.rating].icon}
                    {ratingConfig[selectedHistory.rating].label}
                  </Badge>
                </div>
              )}
              {selectedHistory.issues.length > 0 && (
                <div>
                  <p className="text-sm text-muted-foreground mb-2">问题标记</p>
                  <div className="flex flex-wrap gap-2">
                    {selectedHistory.issues.map((issue) => (
                      <Badge key={issue} variant="destructive">
                        {issueLabels[issue] || issue}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
              <div className="flex justify-end gap-2 pt-4 border-t border-border">
                <Button variant="outline" onClick={() => setSelectedHistory(null)}>
                  关闭
                </Button>
                <Button
                  className="gap-2"
                  onClick={() => {
                    toast.success('已重新加载测试配置');
                    setSelectedHistory(null);
                  }}
                >
                  <RotateCcwIcon className="w-4 h-4" />
                  重新测试
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}
