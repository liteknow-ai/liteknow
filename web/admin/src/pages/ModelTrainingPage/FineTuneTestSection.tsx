import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  GitCompareIcon,
  SendIcon,
  Loader2Icon,
  CheckCircleIcon,
  XCircleIcon,
  SparklesIcon,
  BrainIcon,
  ArrowRightLeftIcon,
  CopyIcon,
  ThumbsUpIcon,
  ThumbsDownIcon,
  RotateCcwIcon,
  MessageSquareIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import {
  listVersions,
  compareVersions,
  getBaseModels,
  LoRAVersion,
} from '@/api/finetune';

interface ITestResult {
  id: string;
  question: string;
  baseResponse: string;
  fineTunedResponse: string;
  baseLatency: number;
  fineTunedLatency: number;
  rating?: 'better' | 'same' | 'worse';
  versionName: string;
  timestamp: string;
}

const presetQuestions = [
  '公司的年假政策是什么？',
  '如何申请费用报销？',
  '产品保修期是多久？',
  '如何处理客户投诉？',
  '新员工入职流程是什么？',
  '公司考勤制度规定？',
  '项目立项需要哪些材料？',
  '如何申请加班调休？',
];

export default function FineTuneTestSection() {
  const [versions, setVersions] = useState<LoRAVersion[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedVersion, setSelectedVersion] = useState<string>('');
  const [testQuestion, setTestQuestion] = useState('');
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<ITestResult | null>(null);
  const [testHistory, setTestHistory] = useState<ITestResult[]>([]);
  const [showHistory, setShowHistory] = useState(false);

  useEffect(() => {
    fetchVersions();
    loadHistoryFromStorage();
  }, []);

  const fetchVersions = async () => {
    try {
      setLoading(true);
      const result = await listVersions();
      setVersions(result);
      if (result.length > 0 && !selectedVersion) {
        setSelectedVersion(result[0].name);
      }
    } catch (error) {
      toast.error('加载版本列表失败');
    } finally {
      setLoading(false);
    }
  };

  const loadHistoryFromStorage = () => {
    try {
      const stored = localStorage.getItem('fineTuneTestHistory');
      if (stored) {
        setTestHistory(JSON.parse(stored));
      }
    } catch (e) {
      console.error('Failed to load test history', e);
    }
  };

  const saveHistoryToStorage = (history: ITestResult[]) => {
    try {
      localStorage.setItem('fineTuneTestHistory', JSON.stringify(history.slice(0, 50)));
    } catch (e) {
      console.error('Failed to save test history', e);
    }
  };

  const handleTest = async () => {
    if (!testQuestion.trim()) {
      toast.error('请输入测试问题');
      return;
    }
    if (!selectedVersion) {
      toast.error('请选择微调版本');
      return;
    }

    setIsTesting(true);
    const startTime = Date.now();

    try {
      const result = await compareVersions(['base', selectedVersion], [testQuestion]);

      if (result.success && result.results) {
        const baseResponse = result.results['base']?.[testQuestion] || '基座模型未响应';
        const fineTunedResponse = result.results[selectedVersion]?.[testQuestion] || '微调模型未响应';

        const newResult: ITestResult = {
          id: `test-${Date.now()}`,
          question: testQuestion,
          baseResponse,
          fineTunedResponse,
          baseLatency: Date.now() - startTime,
          fineTunedLatency: Date.now() - startTime,
          versionName: selectedVersion,
          timestamp: new Date().toLocaleString('zh-CN'),
        };

        setTestResult(newResult);
        const newHistory = [newResult, ...testHistory];
        setTestHistory(newHistory);
        saveHistoryToStorage(newHistory);
        toast.success('测试完成');
      } else {
        toast.error(result.error || '测试失败');
      }
    } catch (error: any) {
      toast.error(error.message || '测试请求失败');
    } finally {
      setIsTesting(false);
    }
  };

  const handleRate = (resultId: string, rating: 'better' | 'same' | 'worse') => {
    const updatedHistory = testHistory.map((item) =>
      item.id === resultId ? { ...item, rating } : item
    );
    setTestHistory(updatedHistory);
    saveHistoryToStorage(updatedHistory);
    if (testResult?.id === resultId) {
      setTestResult({ ...testResult, rating });
    }
    toast.success('评价已记录');
  };

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success('已复制到剪贴板');
  };

  const loadHistoryItem = (item: ITestResult) => {
    setTestQuestion(item.question);
    setSelectedVersion(item.versionName);
    setTestResult(item);
    setShowHistory(false);
  };

  const clearHistory = () => {
    setTestHistory([]);
    localStorage.removeItem('fineTuneTestHistory');
    toast.success('历史记录已清空');
  };

  return (
    <section className="w-full space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center">
            <GitCompareIcon className="w-5 h-5 text-white" />
          </div>
          <div>
            <h2 className="text-xl font-semibold text-foreground">微调效果对比测试</h2>
            <p className="text-sm text-muted-foreground">对比基础模型与微调后模型的输出差异</p>
          </div>
        </div>
        <Button variant="outline" onClick={() => setShowHistory(!showHistory)} className="gap-2">
          <MessageSquareIcon className="w-4 h-4" />
          测试历史 ({testHistory.length})
        </Button>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <BrainIcon className="w-4 h-4 text-primary" />
            选择微调模型版本
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Select value={selectedVersion} onValueChange={setSelectedVersion}>
            <SelectTrigger className="w-full md:w-96">
              <SelectValue placeholder={loading ? "加载中..." : "选择微调版本"} />
            </SelectTrigger>
            <SelectContent>
              {versions.map((version) => (
                <SelectItem key={version.name} value={version.name}>
                  <div className="flex items-center gap-2">
                    <SparklesIcon className="w-4 h-4 text-violet-500" />
                    <span className="font-medium">{version.name}</span>
                    <Badge variant="secondary" className="text-xs">
                      Rank: {version.lora_rank}
                    </Badge>
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {selectedVersion && (
            <p className="text-xs text-muted-foreground mt-2">
              已选择 {selectedVersion}，将对比基座模型与此微调版本的输出
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <MessageSquareIcon className="w-4 h-4 text-primary" />
            输入测试问题
          </CardTitle>
          <CardDescription>输入企业业务场景的真实问题，对比模型输出效果</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Textarea
            placeholder="请输入测试问题，例如：公司的年假政策是什么？如何处理客户投诉？"
            value={testQuestion}
            onChange={(e) => setTestQuestion(e.target.value)}
            className="min-h-[100px] resize-none"
          />

          <div className="flex flex-wrap gap-2">
            <span className="text-xs text-muted-foreground py-1">快捷问题：</span>
            {presetQuestions.map((q) => (
              <button
                key={q}
                onClick={() => setTestQuestion(q)}
                className="text-xs px-2 py-1 rounded-md bg-muted hover:bg-muted/80 transition-colors"
              >
                {q}
              </button>
            ))}
          </div>

          <div className="flex justify-end">
            <Button onClick={handleTest} disabled={isTesting || !testQuestion.trim() || !selectedVersion} className="gap-2">
              {isTesting ? (
                <>
                  <Loader2Icon className="w-4 h-4 animate-spin" />
                  测试中...
                </>
              ) : (
                <>
                  <SendIcon className="w-4 h-4" />
                  开始对比测试
                </>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>

      {testResult && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
        >
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base flex items-center gap-2">
                  <ArrowRightLeftIcon className="w-4 h-4 text-primary" />
                  对比结果
                </CardTitle>
                <div className="flex items-center gap-2">
                  <Badge variant="outline">
                    基座: {testResult.baseLatency}ms
                  </Badge>
                  <Badge variant="outline" className="border-violet-500 text-violet-600">
                    微调: {testResult.fineTunedLatency}ms
                  </Badge>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-lg bg-muted flex items-center justify-center">
                        <BrainIcon className="w-4 h-4 text-muted-foreground" />
                      </div>
                      <div>
                        <p className="text-sm font-medium">基座模型</p>
                        <p className="text-xs text-muted-foreground">无 LoRA 适配器</p>
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleCopy(testResult.baseResponse)}
                      className="gap-1"
                    >
                      <CopyIcon className="w-3.5 h-3.5" />
                      复制
                    </Button>
                  </div>
                  <div className="p-4 rounded-lg bg-muted/50 border">
                    <p className="text-sm text-foreground whitespace-pre-wrap">
                      {testResult.baseResponse}
                    </p>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-lg bg-violet-100 flex items-center justify-center">
                        <SparklesIcon className="w-4 h-4 text-violet-600" />
                      </div>
                      <div>
                        <p className="text-sm font-medium">微调后模型</p>
                        <p className="text-xs text-muted-foreground">{testResult.versionName}</p>
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleCopy(testResult.fineTunedResponse)}
                      className="gap-1"
                    >
                      <CopyIcon className="w-3.5 h-3.5" />
                      复制
                    </Button>
                  </div>
                  <div className="p-4 rounded-lg bg-violet-50 border border-violet-200">
                    <p className="text-sm text-foreground whitespace-pre-wrap">
                      {testResult.fineTunedResponse}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-border">
                <p className="text-sm font-medium mb-3">微调效果评价</p>
                <div className="flex items-center gap-3">
                  <Button
                    variant={testResult.rating === 'better' ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => handleRate(testResult.id, 'better')}
                    className="gap-2"
                  >
                    <ThumbsUpIcon className="w-4 h-4" />
                    效果更好
                  </Button>
                  <Button
                    variant={testResult.rating === 'same' ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => handleRate(testResult.id, 'same')}
                    className="gap-2"
                  >
                    <span className="w-4 h-4 flex items-center justify-center">=</span>
                    效果相当
                  </Button>
                  <Button
                    variant={testResult.rating === 'worse' ? 'destructive' : 'outline'}
                    size="sm"
                    onClick={() => handleRate(testResult.id, 'worse')}
                    className="gap-2"
                  >
                    <ThumbsDownIcon className="w-4 h-4" />
                    效果更差
                  </Button>
                </div>
                {testResult.rating && (
                  <div className="mt-3 flex items-center gap-2">
                    {testResult.rating === 'better' && (
                      <Badge className="bg-success gap-1">
                        <CheckCircleIcon className="w-3 h-3" />
                        已评价：微调效果更好
                      </Badge>
                    )}
                    {testResult.rating === 'same' && (
                      <Badge variant="secondary" className="gap-1">
                        已评价：效果相当
                      </Badge>
                    )}
                    {testResult.rating === 'worse' && (
                      <Badge variant="destructive" className="gap-1">
                        <XCircleIcon className="w-3 h-3" />
                        已评价：需要优化
                      </Badge>
                    )}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </motion.div>
      )}

      {showHistory && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
        >
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">测试历史记录</CardTitle>
                <Button variant="ghost" size="sm" onClick={clearHistory}>
                  清空历史
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {testHistory.length === 0 ? (
                <p className="text-muted-foreground text-center py-4">暂无测试历史</p>
              ) : (
                <div className="space-y-3 max-h-96 overflow-y-auto">
                  {testHistory.map((item) => (
                    <div
                      key={item.id}
                      className="p-4 rounded-lg border border-border hover:bg-muted/50 transition-colors cursor-pointer"
                      onClick={() => loadHistoryItem(item)}
                    >
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          <p className="text-sm font-medium mb-1">{item.question}</p>
                          <div className="flex items-center gap-2 text-xs text-muted-foreground">
                            <span>{item.versionName}</span>
                            <span>·</span>
                            <span>{item.timestamp}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {item.rating === 'better' && (
                            <Badge className="bg-success">
                              <ThumbsUpIcon className="w-3 h-3 mr-1" />
                              优
                            </Badge>
                          )}
                          {item.rating === 'worse' && (
                            <Badge variant="destructive">
                              <ThumbsDownIcon className="w-3 h-3 mr-1" />
                              差
                            </Badge>
                          )}
                          <Button variant="ghost" size="sm" className="gap-1">
                            <RotateCcwIcon className="w-3.5 h-3.5" />
                            重测
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </motion.div>
      )}
    </section>
  );
}