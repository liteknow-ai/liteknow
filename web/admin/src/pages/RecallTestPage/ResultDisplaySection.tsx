import React from 'react';
import { motion } from 'framer-motion';
import {
  FileTextIcon,
  DatabaseIcon,
  ClockIcon,
  CheckCircleIcon,
  XCircleIcon,
  AlertTriangleIcon,
  MinusCircleIcon,
  HelpCircleIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  ExternalLinkIcon,
  StarIcon,
  ThumbsUpIcon,
  ThumbsDownIcon,
  MoreHorizontalIcon,
  BarChart3Icon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

// 召回片段类型
interface IRecallChunk {
  id: string;
  content: string;
  similarity: number;
  documentName: string;
  documentId: string;
  knowledgeBaseName: string;
  knowledgeBaseId: string;
  createdAt: string;
  chunkIndex: number;
  totalChunks: number;
  rating?: 'excellent' | 'qualified' | 'missed' | 'wrong' | 'redundant' | null;
  issueType?:
    | 'fragment_too_small'
    | 'fragment_too_large'
    | 'keyword_missing'
    | 'semantic_mismatch'
    | 'duplicate'
    | 'outdated'
    | 'parse_failed'
    | null;
}

// 测试结果类型
interface ITestResult {
  answer: string;
  chunks: IRecallChunk[];
  totalChunks: number;
  avgSimilarity: number;
  responseTime: number;
  tokenUsed: number;
}

interface IResultDisplaySectionProps {
  result: ITestResult | null;
  onRateChunk: (chunkId: string, rating: IRecallChunk['rating']) => void;
  onMarkIssue: (chunkId: string, issueType: IRecallChunk['issueType']) => void;
  onViewDocument: (documentId: string) => void;
}

// 评分配置
const ratingConfig = {
  excellent: { label: '优秀', color: 'bg-green-100 text-green-700 border-green-200', icon: StarIcon },
  qualified: { label: '合格', color: 'bg-blue-100 text-blue-700 border-blue-200', icon: CheckCircleIcon },
  missed: { label: '漏召回', color: 'bg-orange-100 text-orange-700 border-orange-200', icon: AlertTriangleIcon },
  wrong: { label: '错召回', color: 'bg-red-100 text-red-700 border-red-200', icon: XCircleIcon },
  redundant: { label: '冗余', color: 'bg-gray-100 text-gray-700 border-gray-200', icon: MinusCircleIcon },
};

// 问题类型配置
const issueTypeConfig = {
  fragment_too_small: { label: '切片过碎', color: 'text-orange-600' },
  fragment_too_large: { label: '切片过大', color: 'text-orange-600' },
  keyword_missing: { label: '关键词缺失', color: 'text-red-600' },
  semantic_mismatch: { label: '语义不匹配', color: 'text-red-600' },
  duplicate: { label: '文档重复', color: 'text-yellow-600' },
  outdated: { label: '内容过期', color: 'text-gray-600' },
  parse_failed: { label: '解析失败', color: 'text-destructive' },
};

// 相似度颜色
const getSimilarityColor = (score: number) => {
  if (score >= 0.8) return 'text-green-600';
  if (score >= 0.6) return 'text-blue-600';
  if (score >= 0.4) return 'text-yellow-600';
  return 'text-red-600';
};

const getSimilarityBgColor = (score: number) => {
  if (score >= 0.8) return 'bg-green-500';
  if (score >= 0.6) return 'bg-blue-500';
  if (score >= 0.4) return 'bg-yellow-500';
  return 'bg-red-500';
};

// 单个召回片段卡片
interface IChunkCardProps {
  chunk: IRecallChunk;
  index: number;
  onRate: (rating: IRecallChunk['rating']) => void;
  onMarkIssue: (issueType: IRecallChunk['issueType']) => void;
  onViewDocument: () => void;
}

const ChunkCard: React.FC<IChunkCardProps> = ({ chunk, index, onRate, onMarkIssue, onViewDocument }) => {
  const [isExpanded, setIsExpanded] = React.useState(true);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.05 }}
      className={cn(
        'border rounded-lg overflow-hidden transition-all',
        chunk.rating === 'excellent' && 'border-green-300 bg-green-50/30',
        chunk.rating === 'qualified' && 'border-blue-300 bg-blue-50/30',
        chunk.rating === 'missed' && 'border-orange-300 bg-orange-50/30',
        chunk.rating === 'wrong' && 'border-red-300 bg-red-50/30',
        chunk.rating === 'redundant' && 'border-gray-300 bg-gray-50/30',
        !chunk.rating && 'border-border'
      )}
    >
      {/* 头部信息 */}
      <div className="px-4 py-3 bg-muted/30 border-b border-border flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Badge variant="outline" className="font-mono">
            #{index + 1}
          </Badge>
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium">相似度</span>
            <span className={cn('text-sm font-bold font-mono', getSimilarityColor(chunk.similarity))}>
              {(chunk.similarity * 100).toFixed(1)}%
            </span>
          </div>
          {/* 进度条 */}
          <div className="w-20 h-1.5 bg-muted rounded-full overflow-hidden">
            <div
              className={cn('h-full rounded-full', getSimilarityBgColor(chunk.similarity))}
              style={{ width: `${chunk.similarity * 100}%` }}
            />
          </div>
        </div>
        <div className="flex items-center gap-2">
          {chunk.rating && (
            <Badge variant="outline" className={cn('gap-1', ratingConfig[chunk.rating].color)}>
              {React.createElement(ratingConfig[chunk.rating].icon, { className: 'w-3 h-3' })}
              {ratingConfig[chunk.rating].label}
            </Badge>
          )}
          {chunk.issueType && (
            <Badge variant="outline" className="text-xs">
              {issueTypeConfig[chunk.issueType].label}
            </Badge>
          )}
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setIsExpanded(!isExpanded)}>
            {isExpanded ? <ChevronUpIcon className="w-4 h-4" /> : <ChevronDownIcon className="w-4 h-4" />}
          </Button>
        </div>
      </div>

      {/* 内容区域 */}
      {isExpanded && (
        <div className="p-4 space-y-4">
          {/* 来源信息 */}
          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              <FileTextIcon className="w-3.5 h-3.5" />
              {chunk.documentName}
            </span>
            <span className="flex items-center gap-1">
              <DatabaseIcon className="w-3.5 h-3.5" />
              {chunk.knowledgeBaseName}
            </span>
            <span className="flex items-center gap-1">
              <ClockIcon className="w-3.5 h-3.5" />
              {new Date(chunk.createdAt).toLocaleDateString('zh-CN')}
            </span>
            <span className="text-xs bg-muted px-2 py-0.5 rounded">
              片段 {chunk.chunkIndex}/{chunk.totalChunks}
            </span>
          </div>

          {/* 召回内容 */}
          <div className="bg-muted/50 rounded-lg p-4 text-sm leading-relaxed">{chunk.content}</div>

          {/* 操作栏 */}
          <div className="flex items-center justify-between pt-2 border-t border-border">
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">质量评级：</span>
              <div className="flex items-center gap-1">
                {(Object.keys(ratingConfig) as Array<keyof typeof ratingConfig>).map((key) => (
                  <Button
                    key={key}
                    variant={chunk.rating === key ? 'default' : 'outline'}
                    size="sm"
                    className="h-7 text-xs px-2"
                    onClick={() => onRate(chunk.rating === key ? null : key)}
                  >
                    {React.createElement(ratingConfig[key].icon, { className: 'w-3 h-3 mr-1' })}
                    {ratingConfig[key].label}
                  </Button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" className="h-7 text-xs gap-1">
                    <AlertTriangleIcon className="w-3 h-3" />
                    标记问题
                    <MoreHorizontalIcon className="w-3 h-3" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {(Object.keys(issueTypeConfig) as Array<keyof typeof issueTypeConfig>).map((key) => (
                    <DropdownMenuItem
                      key={key}
                      onClick={() => onMarkIssue(chunk.issueType === key ? null : key)}
                      className={cn('text-xs', chunk.issueType === key && 'bg-accent')}
                    >
                      {issueTypeConfig[key].label}
                      {chunk.issueType === key && <CheckCircleIcon className="w-3 h-3 ml-2" />}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              <Button variant="ghost" size="sm" className="h-7 text-xs gap-1" onClick={onViewDocument}>
                <ExternalLinkIcon className="w-3 h-3" />
                查看文档
              </Button>
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
};

const ResultDisplaySection: React.FC<IResultDisplaySectionProps> = ({
  result,
  onRateChunk,
  onMarkIssue,
  onViewDocument,
}) => {
  if (!result) {
    return (
      <Card className="h-full">
        <CardContent className="flex flex-col items-center justify-center h-[400px] text-muted-foreground">
          <HelpCircleIcon className="w-12 h-12 mb-4 opacity-50" />
          <p className="text-sm">输入问题并点击测试，查看召回结果</p>
        </CardContent>
      </Card>
    );
  }

  // 计算统计数据
  const ratedChunks = result.chunks.filter((c) => c.rating);
  const excellentCount = result.chunks.filter((c) => c.rating === 'excellent').length;
  const qualifiedCount = result.chunks.filter((c) => c.rating === 'qualified').length;
  const issueCount = result.chunks.filter((c) => c.issueType).length;

  return (
    <div className="space-y-4">
      {/* AI回答内容 */}
      <Card>
        <CardContent className="space-y-4 pt-4">
          <div className="bg-primary/5 rounded-lg p-4 text-sm leading-relaxed">{result.answer}</div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
            <span>响应时间: {(result.responseTime / 1000).toFixed(2)}s</span>
            <span>Token 消耗: {result.tokenUsed.toLocaleString()}</span>
            <span>召回片段: {result.chunks.length} 个</span>
            <span>平均相似度: {(result.avgSimilarity * 100).toFixed(1)}%</span>
          </div>
        </CardContent>
      </Card>

      {/* 统计概览 */}
      <div className="grid grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-4">
            <div className="text-2xl font-bold text-green-600">{excellentCount}</div>
            <div className="text-xs text-muted-foreground">优秀</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-2xl font-bold text-blue-600">{qualifiedCount}</div>
            <div className="text-xs text-muted-foreground">合格</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-2xl font-bold text-muted-foreground">{ratedChunks.length}</div>
            <div className="text-xs text-muted-foreground">已评级</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-2xl font-bold text-orange-600">{issueCount}</div>
            <div className="text-xs text-muted-foreground">问题标记</div>
          </CardContent>
        </Card>
      </div>

      {/* 召回片段列表 */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center justify-between">
            <span className="flex items-center gap-2">
              <FileTextIcon className="w-5 h-5 text-primary" />
              召回片段 ({result.chunks.length})
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {result.chunks.map((chunk, index) => (
            <ChunkCard
              key={chunk.id}
              chunk={chunk}
              index={index}
              onRate={(rating) => onRateChunk(chunk.id, rating)}
              onMarkIssue={(issueType) => onMarkIssue(chunk.id, issueType)}
              onViewDocument={() => onViewDocument(chunk.documentId)}
            />
          ))}
        </CardContent>
      </Card>
    </div>
  );
};

export default ResultDisplaySection;
