import React, { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { PageHeader } from '@/components/shared';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Slider } from '@/components/ui/slider';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Separator } from '@/components/ui/separator';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { toast } from 'sonner';
import {
  PlayIcon,
  RotateCcwIcon,
  HistoryIcon,
  BarChart3Icon,
  SettingsIcon,
  FileQuestionIcon,
  CheckCircle2Icon,
  XCircleIcon,
  AlertTriangleIcon,
  ThumbsUpIcon,
  ThumbsDownIcon,
  MinusIcon,
  ChevronRightIcon,
  ClockIcon,
  DatabaseIcon,
  LayersIcon,
  MessageSquareIcon,
  SparklesIcon,
  FilterIcon,
  DownloadIcon,
  UploadIcon,
  FileSpreadsheetIcon,
  FileTextIcon,
  TagIcon,
  AlertCircleIcon,
  SearchIcon,
  Trash2Icon,
  ArrowLeftIcon,
} from 'lucide-react';
import { listSpaces, singleRecallTest, saveRecallTestResult, listRecallTestHistory, deleteRecallTestHistory } from '@/api/knowledge';
import type { RecallTestHistory } from '@/api/knowledge';

// 测试记录类型
interface IRecallTestRecord {
  id: string;
  query: string;
  knowledgeBaseId: string;
  knowledgeBaseName: string;
  topK: number;
  retrieveType: 'hybrid' | 'semantic';
  results: IRecallResult[];
  answer: string;
  createdAt: string;
  createdBy: string;
  duration: number;
  rating?: 'excellent' | 'good' | 'miss' | 'wrong' | 'redundant';
  issues?: string[];
  notes?: string;
}

// 召回结果类型
interface IRecallResult {
  id: string;
  content: string;
  documentName: string;
  documentId: string;
  knowledgeSpace: string;
  similarity: number;       // 归一化显示值 (0-100)
  rawSimilarity: number;    // 原始余弦相似度 (0-1)，用于保存历史
  chunkIndex: number;
  totalChunks: number;
  createdAt: string;
  rating?: 'relevant' | 'irrelevant' | 'partial';
}

// 问题归因选项
const issueTypes = [
  { value: 'chunk-too-small', label: '切片过碎', description: '知识块切分过小，信息不完整' },
  { value: 'chunk-too-large', label: '切片过大', description: '知识块切分过大，包含过多无关信息' },
  { value: 'keyword-missing', label: '关键词缺失', description: '关键业务词汇未被正确识别' },
  { value: 'semantic-mismatch', label: '语义不匹配', description: '向量语义理解与实际意图不符' },
  { value: 'duplicate', label: '文档重复', description: '存在重复或高度相似的内容' },
  { value: 'outdated', label: '内容过期', description: '文档内容已过期或失效' },
  { value: 'parse-failed', label: '解析失败', description: '文档解析异常或格式损坏' },
];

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

export default function RecallTestPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState('test');

  // 测试配置状态
  const [selectedKB, setSelectedKB] = useState('');
  const [testQuery, setTestQuery] = useState('');
  const [topK, setTopK] = useState(5);
  const [retrieveMode, setRetrieveMode] = useState<'hybrid' | 'semantic'>('semantic');
  const [knowledgeBases, setKnowledgeBases] = useState<{ id: string; name: string }[]>([]);

  // 测试结果状态
  const [isTesting, setIsTesting] = useState(false);
  const [testResults, setTestResults] = useState<IRecallResult[]>([]);
  const [aiAnswer, setAiAnswer] = useState('');
  const [testDuration, setTestDuration] = useState(0);

  // 评分和标记状态
  const [overallRating, setOverallRating] = useState<string>('');
  const [selectedIssues, setSelectedIssues] = useState<string[]>([]);
  const [testNotes, setTestNotes] = useState('');
  const [chunkRatings, setChunkRatings] = useState<Record<string, string>>({});

  // 历史记录
  const [testHistory, setTestHistory] = useState<IRecallTestRecord[]>([]);
  const [selectedHistory, setSelectedHistory] = useState<IRecallTestRecord | null>(null);
  const [showHistoryDetail, setShowHistoryDetail] = useState(false);

/**
 * 将余弦相似度（范围 0~1）归一化到 0-100
 * ChromaDB 使用余弦距离转相似度：score = 1 - distance，范围 [0, 1]
 */
const normalizeSimilarity = (score: number): number => {
  return Math.round(Math.max(0, Math.min(1, score)) * 100);
};

  // 加载知识库列表和历史记录
  useEffect(() => {
    const fetchData = async () => {
      try {
        // 加载知识库列表
        const spaces = await listSpaces(1, 100);
        const spaceList = Array.isArray(spaces) ? spaces : (spaces as any)?.records || [];
        const kbList = spaceList.map((s: any) => ({
          id: String(s.id),
          name: s.name || '未命名知识库',
        }));
        setKnowledgeBases(kbList);
        if (kbList.length > 0) {
          setSelectedKB(kbList[0].id);
        }

        // 加载历史记录
        const historyResult = await listRecallTestHistory(1, 50);
        const history: IRecallTestRecord[] = (historyResult.records || []).map((h: RecallTestHistory) => ({
          id: h.id,
          query: h.query,
          knowledgeBaseId: h.spaceId,
          knowledgeBaseName: h.spaceName,
          topK: h.topK,
          retrieveType: (h.retrieveType === 'hybrid' || h.retrieveType === 'semantic') ? h.retrieveType : 'semantic',
          results: h.results?.fragments?.map((f: any) => ({
            id: f.fragmentId,
            content: f.content,
            documentName: '文档',
            documentId: f.sourceDocId,
            knowledgeSpace: '',
            // 兼容旧数据：如果 similarityScore > 1，说明是已归一化的旧数据，直接使用
            similarity: f.similarityScore > 1
                ? f.similarityScore
                : normalizeSimilarity(f.similarityScore),
            chunkIndex: 1,
            totalChunks: 10,
            createdAt: h.createdAt,
          })) || [],
          answer: '',
          createdAt: h.createdAt,
          createdBy: h.createdBy,
          duration: h.duration,
          rating: h.rating,
          issues: h.issues,
          notes: h.notes,
        }));
        setTestHistory(history);
      } catch (error) {
        console.error('加载数据失败:', error);
        toast.error('加载知识库列表失败');
        // 使用本地存储作为后备
        const stored = sessionStorage.getItem('__global_liteknow_recallTestHistory');
        if (stored) {
          setTestHistory(JSON.parse(stored));
        }
      }
    };
    fetchData();
  }, []);

  // 执行召回测试
  const handleTest = async () => {
    if (!testQuery.trim()) {
      toast.error('请输入测试问题');
      return;
    }

    setIsTesting(true);
    setTestResults([]);
    setAiAnswer('');

    const startTime = Date.now();
    try {
      // 调用召回测试 API
      const result = await singleRecallTest({
        testQuestion: testQuery,
        spaceId: selectedKB,
        recallTopN: topK,
        retrieveType: retrieveMode,
      });

      const duration = Date.now() - startTime;
      setTestDuration(duration);

      // 转换 API 结果
      const results: IRecallResult[] = (result.fragments || []).map((f, idx) => ({
        id: f.fragmentId || `chunk-${idx}`,
        content: f.content,
        documentName: '文档',
        documentId: f.sourceDocId || 'unknown',
        knowledgeSpace: '知识库',
        similarity: normalizeSimilarity(f.similarityScore),
        rawSimilarity: f.similarityScore,
        chunkIndex: idx + 1,
        totalChunks: result.fragments?.length || 0,
        createdAt: new Date().toISOString(),
      }));

      if (results.length === 0) {
        toast.warning('召回结果为空，知识库可能未完成向量化');
      } else {
        toast.success(`召回测试完成，找到 ${results.length} 条相关结果`);
      }
      setTestResults(results.slice(0, topK));
    } catch (error: any) {
      console.error('召回测试失败:', error);
      const errorMsg = error?.response?.data?.message || error?.message || '召回测试失败，请检查知识库状态';
      toast.error(errorMsg);
      setTestResults([]);
      setTestDuration(0);
    } finally {
      setIsTesting(false);
    }
  };

  // 保存测试结果
  const handleSaveResult = async () => {
    const kb = knowledgeBases.find((k) => k.id === selectedKB);
    const newRecord: IRecallTestRecord = {
      id: `test-${Date.now()}`,
      query: testQuery,
      knowledgeBaseId: selectedKB,
      knowledgeBaseName: kb?.name || '',
      topK,
      retrieveType: retrieveMode,
      results: testResults,
      answer: aiAnswer,
      createdAt: new Date().toISOString(),
      createdBy: 'current_user',
      duration: testDuration,
      rating: overallRating,
      issues: selectedIssues,
      notes: testNotes,
    };

    // 将 testResults 转换为 API 期望的 RecallTestResult 格式（保存原始cosine相似度）
    const resultsForApi = {
      recordId: `record-${Date.now()}`,
      fragments: testResults.map((r) => ({
        fragmentId: r.id,
        similarityScore: r.rawSimilarity,
        sourceDocId: r.documentId,
        content: r.content,
        isValid: true,
      })),
    };

    try {
      // 尝试保存到服务器
      await saveRecallTestResult({
        query: testQuery,
        spaceId: selectedKB,
        spaceName: kb?.name || '',
        topK,
        retrieveType: retrieveMode,
        results: resultsForApi,
        rating: overallRating,
        issues: selectedIssues,
        notes: testNotes,
        duration: testDuration,
      });
      toast.success('测试结果已保存');
    } catch (error) {
      console.error('保存到服务器失败，使用本地存储:', error);
      // 降级：保存到本地存储
      sessionStorage.setItem('__global_liteknow_recallTestHistory', JSON.stringify([newRecord, ...testHistory]));
      toast.success('测试结果已保存（本地）');
    }

    const updated = [newRecord, ...testHistory];
    setTestHistory(updated);
  };

  // 重置测试
  const handleReset = () => {
    setTestQuery('');
    setTestResults([]);
    setAiAnswer('');
    setOverallRating('');
    setSelectedIssues([]);
    setTestNotes('');
    setChunkRatings({});
  };

  // 查看历史详情
  const handleViewHistory = (record: IRecallTestRecord) => {
    setSelectedHistory(record);
    setShowHistoryDetail(true);
  };

  // 删除历史记录
  const handleDeleteHistory = async (id: string) => {
    try {
      await deleteRecallTestHistory(id);
    } catch (error) {
      console.error('删除历史记录失败:', error);
    }
    const updated = testHistory.filter((h) => h.id !== id);
    setTestHistory(updated);
    sessionStorage.setItem('__global_liteknow_recallTestHistory', JSON.stringify(updated));
    toast.success('记录已删除');
  };

  // 获取评分标签
  const getRatingBadge = (rating?: string) => {
    switch (rating) {
      case 'excellent':
        return <Badge className="bg-green-100 text-green-700 hover:bg-green-100">优秀</Badge>;
      case 'good':
        return <Badge className="bg-blue-100 text-blue-700 hover:bg-blue-100">合格</Badge>;
      case 'miss':
        return <Badge className="bg-orange-100 text-orange-700 hover:bg-orange-100">漏召回</Badge>;
      case 'wrong':
        return <Badge className="bg-red-100 text-red-700 hover:bg-red-100">错召回</Badge>;
      case 'redundant':
        return <Badge className="bg-gray-100 text-gray-700 hover:bg-gray-100">冗余</Badge>;
      default:
        return <Badge variant="outline">未评分</Badge>;
    }
  };

  // 获取相似度颜色（分数范围 0-100）
  const getSimilarityColor = (score: number) => {
    if (score >= 80) return 'text-green-600';
    if (score >= 60) return 'text-yellow-600';
    return 'text-red-600';
  };

  return (
    <motion.div
      className="w-full flex flex-col gap-6"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      {/* 页面头部 */}
      <motion.div variants={itemVariants}>
        <PageHeader
          title="召回测试"
          description="可视化、可量化、可调试的知识库召回测试工具"
          onBack={() => navigate('/knowledge')}
          actions={
            <div className="flex items-center gap-2">
              <Button variant="outline" className="gap-2">
                <UploadIcon className="w-4 h-4" />
                导入题库
              </Button>
              <Button variant="outline" className="gap-2">
                <FileSpreadsheetIcon className="w-4 h-4" />
                批量测试
              </Button>
            </div>
          }
        />
      </motion.div>

      {/* 主内容区 */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="grid w-full max-w-md grid-cols-2">
          <TabsTrigger value="test" className="gap-2">
            <PlayIcon className="w-4 h-4" />
            召回测试
          </TabsTrigger>
          <TabsTrigger value="history" className="gap-2">
            <HistoryIcon className="w-4 h-4" />
            测试历史
          </TabsTrigger>
        </TabsList>

        {/* 召回测试面板 */}
        <TabsContent value="test" className="space-y-6 mt-6">
          <div className="grid grid-cols-12 gap-6">
            {/* 左侧测试配置 */}
            <div className="col-span-4 space-y-6">
              {/* 测试配置卡片 */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <SettingsIcon className="w-4 h-4 text-primary" />
                    测试配置
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* 知识库选择 */}
                  <div className="space-y-2">
                    <label className="text-sm font-medium">选择知识库</label>
                    <Select value={selectedKB} onValueChange={setSelectedKB}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {knowledgeBases.map((kb) => (
                          <SelectItem key={kb.id} value={kb.id}>
                            {kb.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* 召回条数 */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-sm font-medium">召回条数 (TopK)</label>
                      <span className="text-sm text-muted-foreground">{topK}</span>
                    </div>
                    <Slider
                      value={[topK]}
                      onValueChange={(v) => setTopK(v[0])}
                      min={1}
                      max={20}
                      step={1}
                    />
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>Top 1</span>
                      <span>Top 10</span>
                      <span>Top 20</span>
                    </div>
                  </div>

                  <Separator />

                  {/* 检索模式 */}
                  <div className="space-y-2">
                    <label className="text-sm font-medium">检索模式</label>
                    <Select value={retrieveMode} onValueChange={(v: 'hybrid' | 'semantic') => setRetrieveMode(v)}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="hybrid">
                          <div className="flex items-center gap-2">
                            <LayersIcon className="w-4 h-4 text-primary" />
                            <span>多路召回</span>
                          </div>
                        </SelectItem>
                        <SelectItem value="semantic">
                          <div className="flex items-center gap-2">
                            <SparklesIcon className="w-4 h-4 text-primary" />
                            <span>向量检索</span>
                          </div>
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground mt-1">
                      {retrieveMode === 'hybrid' ? 'BM25 + 向量融合检索，提升召回率' : '仅使用向量相似度检索'}
                    </p>
                  </div>
                </CardContent>
              </Card>

              {/* 测试问题输入 */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <FileQuestionIcon className="w-4 h-4 text-primary" />
                    测试问题
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <Textarea
                    placeholder="请输入企业真实业务问题，模拟员工日常提问场景..."
                    value={testQuery}
                    onChange={(e) => setTestQuery(e.target.value)}
                    rows={6}
                  />
                  <div className="flex gap-2">
                    <Button
                      onClick={handleTest}
                      disabled={isTesting || !testQuery.trim()}
                      className="flex-1 gap-2"
                    >
                      {isTesting ? (
                        <>
                          <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                          测试中...
                        </>
                      ) : (
                        <>
                          <PlayIcon className="w-4 h-4" />
                          执行召回测试
                        </>
                      )}
                    </Button>
                    <Button variant="outline" onClick={handleReset} className="gap-2">
                      <RotateCcwIcon className="w-4 h-4" />
                      重置
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* 右侧结果展示 */}
            <div className="col-span-8 space-y-6">
              {testResults.length > 0 ? (
                <>
                  {/* 召回结果列表 */}
                  <Card>
                    <CardHeader className="pb-3">
                      <div className="flex items-center justify-between">
                        <CardTitle className="flex items-center gap-2 text-base">
                          <LayersIcon className="w-4 h-4 text-primary" />
                          召回结果
                        </CardTitle>
                        <Badge variant="outline">共 {testResults.length} 条</Badge>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {testResults.map((result, index) => (
                        <div
                          key={result.id}
                          className="border border-border rounded-lg p-4 space-y-3 hover:border-primary/50 transition-colors"
                        >
                          {/* 头部信息 */}
                          <div className="flex items-start justify-between">
                            <div className="flex items-center gap-2">
                              <Badge variant="outline">#{index + 1}</Badge>
                              <span className={`font-semibold ${getSimilarityColor(result.similarity)}`}>
                                {result.similarity}
                              </span>
                              <span className="text-xs text-muted-foreground">相似度</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <Badge variant="secondary">{result.knowledgeSpace}</Badge>
                              <span className="text-xs text-muted-foreground">
                                {new Date(result.createdAt).toLocaleDateString('zh-CN')}
                              </span>
                            </div>
                          </div>

                          {/* 内容 */}
                          <p className="text-sm text-foreground leading-relaxed">{result.content}</p>

                          {/* 来源信息 */}
                          <div className="flex items-center gap-4 text-xs text-muted-foreground">
                            <span className="flex items-center gap-1">
                              <FileTextIcon className="w-3.5 h-3.5" />
                              {result.documentName}
                            </span>
                            <span className="flex items-center gap-1">
                              <LayersIcon className="w-3.5 h-3.5" />
                              片段 {result.chunkIndex}/{result.totalChunks}
                            </span>
                          </div>

                          {/* 片段评级 */}
                          <div className="flex items-center gap-2 pt-2 border-t border-border">
                            <span className="text-xs text-muted-foreground">片段评级：</span>
                            <div className="flex gap-1">
                              <Button
                                variant={chunkRatings[result.id] === 'relevant' ? 'default' : 'outline'}
                                size="sm"
                                className="h-7 text-xs gap-1"
                                onClick={() =>
                                  setChunkRatings({ ...chunkRatings, [result.id]: 'relevant' })
                                }
                              >
                                <ThumbsUpIcon className="w-3 h-3" />
                                相关
                              </Button>
                              <Button
                                variant={chunkRatings[result.id] === 'partial' ? 'default' : 'outline'}
                                size="sm"
                                className="h-7 text-xs gap-1"
                                onClick={() =>
                                  setChunkRatings({ ...chunkRatings, [result.id]: 'partial' })
                                }
                              >
                                <MinusIcon className="w-3 h-3" />
                                部分相关
                              </Button>
                              <Button
                                variant={chunkRatings[result.id] === 'irrelevant' ? 'default' : 'outline'}
                                size="sm"
                                className="h-7 text-xs gap-1"
                                onClick={() =>
                                  setChunkRatings({ ...chunkRatings, [result.id]: 'irrelevant' })
                                }
                              >
                                <ThumbsDownIcon className="w-3 h-3" />
                                不相关
                              </Button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </CardContent>
                  </Card>

                  {/* 整体评分 */}
                  <Card>
                    <CardHeader className="pb-3">
                      <CardTitle className="flex items-center gap-2 text-base">
                        <BarChart3Icon className="w-4 h-4 text-primary" />
                        测试评分与质检
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {/* 整体评级 */}
                      <div className="space-y-2">
                        <label className="text-sm font-medium">整体评级</label>
                        <div className="flex gap-2 flex-wrap">
                          {[
                            { value: 'excellent', label: '优秀', icon: CheckCircle2Icon, color: 'bg-green-100 text-green-700 border-green-200' },
                            { value: 'good', label: '合格', icon: CheckCircle2Icon, color: 'bg-blue-100 text-blue-700 border-blue-200' },
                            { value: 'miss', label: '漏召回', icon: AlertTriangleIcon, color: 'bg-orange-100 text-orange-700 border-orange-200' },
                            { value: 'wrong', label: '错召回', icon: XCircleIcon, color: 'bg-red-100 text-red-700 border-red-200' },
                            { value: 'redundant', label: '冗余', icon: AlertCircleIcon, color: 'bg-gray-100 text-gray-700 border-gray-200' },
                          ].map((rating) => (
                            <Button
                              key={rating.value}
                              variant="outline"
                              className={`gap-2 ${overallRating === rating.value ? rating.color : ''}`}
                              onClick={() => setOverallRating(rating.value)}
                            >
                              <rating.icon className="w-4 h-4" />
                              {rating.label}
                            </Button>
                          ))}
                        </div>
                      </div>

                      {/* 问题归因 */}
                      <div className="space-y-2">
                        <label className="text-sm font-medium">问题归因</label>
                        <div className="grid grid-cols-2 gap-2">
                          {issueTypes.map((issue) => (
                            <div
                              key={issue.value}
                              className={`flex items-start gap-2 p-2 rounded-lg border border-border cursor-pointer transition-colors ${
                                selectedIssues.includes(issue.value)
                                  ? 'border-primary bg-primary/5'
                                  : 'hover:border-primary/50'
                              }`}
                              onClick={() => {
                                if (selectedIssues.includes(issue.value)) {
                                  setSelectedIssues(selectedIssues.filter((i) => i !== issue.value));
                                } else {
                                  setSelectedIssues([...selectedIssues, issue.value]);
                                }
                              }}
                            >
                              <div
                                className={`w-4 h-4 rounded border flex items-center justify-center mt-0.5 ${
                                  selectedIssues.includes(issue.value)
                                    ? 'bg-primary border-primary'
                                    : 'border-input'
                                }`}
                              >
                                {selectedIssues.includes(issue.value) && (
                                  <CheckCircle2Icon className="w-3 h-3 text-white" />
                                )}
                              </div>
                              <div>
                                <p className="text-sm font-medium">{issue.label}</p>
                                <p className="text-xs text-muted-foreground">{issue.description}</p>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* 备注 */}
                      <div className="space-y-2">
                        <label className="text-sm font-medium">测试备注</label>
                        <Textarea
                          placeholder="记录测试过程中的观察、问题描述或优化建议..."
                          value={testNotes}
                          onChange={(e) => setTestNotes(e.target.value)}
                          rows={3}
                        />
                      </div>

                      {/* 保存按钮 */}
                      <Button onClick={handleSaveResult} className="w-full gap-2">
                        <CheckCircle2Icon className="w-4 h-4" />
                        保存测试结果
                      </Button>
                    </CardContent>
                  </Card>
                </>
              ) : (
                <Card className="h-[400px] flex flex-col items-center justify-center">
                  <DatabaseIcon className="w-12 h-12 text-muted-foreground/50 mb-4" />
                  <p className="text-muted-foreground">输入测试问题并执行召回测试</p>
                  <p className="text-sm text-muted-foreground/70 mt-1">
                    测试结果将在此处展示
                  </p>
                </Card>
              )}
            </div>
          </div>
        </TabsContent>

        {/* 测试历史 */}
        <TabsContent value="history" className="space-y-6 mt-6">
          {testHistory.length > 0 ? (
            <div className="space-y-4">
              {testHistory.map((record) => (
                <Card key={record.id} className="hover:border-primary/50 transition-colors">
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between">
                      <div className="flex-1 space-y-2">
                        <div className="flex items-center gap-3">
                          <Badge variant="outline">{record.knowledgeBaseName}</Badge>
                          {getRatingBadge(record.rating)}
                          <span className="text-xs text-muted-foreground">
                            {new Date(record.createdAt).toLocaleString('zh-CN')}
                          </span>
                        </div>
                        <p className="text-sm font-medium">{record.query}</p>
                        <div className="flex items-center gap-4 text-xs text-muted-foreground">
                          <span>召回 {record.results.length} 条</span>
                          <span>耗时 {record.duration}ms</span>
                          {record.issues && record.issues.length > 0 && (
                            <span className="flex items-center gap-1 text-orange-600">
                              <AlertCircleIcon className="w-3.5 h-3.5" />
                              {record.issues.length} 个问题
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleViewHistory(record)}
                          className="gap-1"
                        >
                          查看详情
                          <ChevronRightIcon className="w-4 h-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-destructive"
                          onClick={() => handleDeleteHistory(record.id)}
                        >
                          <Trash2Icon className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <Card className="h-[400px] flex flex-col items-center justify-center">
              <HistoryIcon className="w-12 h-12 text-muted-foreground/50 mb-4" />
              <p className="text-muted-foreground">暂无测试记录</p>
              <p className="text-sm text-muted-foreground/70 mt-1">
                执行召回测试后，记录将显示在此处
              </p>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      {/* 历史详情弹窗 */}
      <Dialog open={showHistoryDetail} onOpenChange={setShowHistoryDetail}>
        <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>测试详情</DialogTitle>
            <DialogDescription>
              {selectedHistory?.query}
            </DialogDescription>
          </DialogHeader>
          {selectedHistory && (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                {getRatingBadge(selectedHistory.rating)}
                <span className="text-sm text-muted-foreground">
                  {new Date(selectedHistory.createdAt).toLocaleString('zh-CN')}
                </span>
              </div>

              <Accordion type="single" collapsible className="w-full">
                <AccordionItem value="answer">
                  <AccordionTrigger>AI 回答</AccordionTrigger>
                  <AccordionContent>
                    <div className="bg-muted/50 rounded-lg p-4 text-sm whitespace-pre-line">
                      {selectedHistory.answer}
                    </div>
                  </AccordionContent>
                </AccordionItem>
                <AccordionItem value="results">
                  <AccordionTrigger>
                    召回结果 ({selectedHistory.results.length} 条)
                  </AccordionTrigger>
                  <AccordionContent className="space-y-3">
                    {selectedHistory.results.map((result, index) => (
                      <div key={result.id} className="border border-border rounded-lg p-3 space-y-2">
                        <div className="flex items-center gap-2">
                          <Badge variant="outline">#{index + 1}</Badge>
                          <span className={`font-semibold ${getSimilarityColor(result.similarity)}`}>
                            {result.similarity}
                          </span>
                          <Badge variant="secondary">{result.knowledgeSpace}</Badge>
                        </div>
                        <p className="text-sm text-foreground">{result.content}</p>
                        <p className="text-xs text-muted-foreground">{result.documentName}</p>
                      </div>
                    ))}
                  </AccordionContent>
                </AccordionItem>
                {selectedHistory.issues && selectedHistory.issues.length > 0 && (
                  <AccordionItem value="issues">
                    <AccordionTrigger>问题归因</AccordionTrigger>
                    <AccordionContent>
                      <div className="flex flex-wrap gap-2">
                        {selectedHistory.issues.map((issue) => {
                          const issueType = issueTypes.find((i) => i.value === issue);
                          return (
                            <Badge key={issue} variant="outline">
                              {issueType?.label || issue}
                            </Badge>
                          );
                        })}
                      </div>
                    </AccordionContent>
                  </AccordionItem>
                )}
              </Accordion>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}
