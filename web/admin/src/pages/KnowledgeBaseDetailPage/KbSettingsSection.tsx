import React from 'react';
import { motion } from 'framer-motion';
import {
  Settings2Icon,
  ScissorsIcon,
  SearchIcon,
  FilterIcon,
  SaveIcon,
  RotateCcwIcon,
  Loader2Icon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Slider } from '@/components/ui/slider';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { getChunkConfig, updateChunkConfig } from '@/api/knowledge';

interface IKbSettings {
  chunkStrategy: string;
  chunkSize: number;
  overlapSize: number;
  separator: string;
  searchMode: string;
  similarityThreshold: number;
  topK: number;
  enableCleaning: boolean;
  removeHeadersFooters: boolean;
  removeEmptyLines: boolean;
  mergeShortParagraphs: boolean;
}

const defaultSettings: IKbSettings = {
  chunkStrategy: 'auto',
  chunkSize: 1500,
  overlapSize: 200,
  separator: '\n\n',
  searchMode: 'hybrid',
  similarityThreshold: 0.75,
  topK: 10,
  enableCleaning: true,
  removeHeadersFooters: false,
  removeEmptyLines: true,
  mergeShortParagraphs: true,
};

interface Props {
  knowledgeBaseId: string;
}

const containerVariants = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.3 },
  },
};

export default function KbSettingsSection({ knowledgeBaseId }: Props) {
  const [settings, setSettings] = React.useState<IKbSettings>(defaultSettings);
  const [isSaving, setIsSaving] = React.useState(false);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    const fetchConfig = async () => {
      setLoading(true);
      try {
        const config = await getChunkConfig(knowledgeBaseId);
        setSettings({
          chunkStrategy: config.chunkStrategy || defaultSettings.chunkStrategy,
          chunkSize: config.chunkSize || defaultSettings.chunkSize,
          overlapSize: config.overlapSize ?? defaultSettings.overlapSize,
          separator: config.separator || defaultSettings.separator,
          searchMode: config.searchMode || defaultSettings.searchMode,
          similarityThreshold: config.similarityThreshold ?? defaultSettings.similarityThreshold,
          topK: config.topK ?? defaultSettings.topK,
          enableCleaning: config.enableCleaning ?? defaultSettings.enableCleaning,
          removeHeadersFooters: config.removeHeadersFooters ?? defaultSettings.removeHeadersFooters,
          removeEmptyLines: config.removeEmptyLines ?? defaultSettings.removeEmptyLines,
          mergeShortParagraphs: config.mergeShortParagraphs ?? defaultSettings.mergeShortParagraphs,
        });
      } catch {
        // 加载失败使用默认配置
        console.warn('加载知识库配置失败，使用默认配置');
      } finally {
        setLoading(false);
      }
    };
    fetchConfig();
  }, [knowledgeBaseId]);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await updateChunkConfig(knowledgeBaseId, {
        chunkStrategy: settings.chunkStrategy,
        chunkSize: settings.chunkSize,
        overlapSize: settings.overlapSize,
        separator: settings.separator,
        searchMode: settings.searchMode,
        similarityThreshold: settings.similarityThreshold,
        topK: settings.topK,
        enableCleaning: settings.enableCleaning,
        removeHeadersFooters: settings.removeHeadersFooters,
        removeEmptyLines: settings.removeEmptyLines,
        mergeShortParagraphs: settings.mergeShortParagraphs,
      });
      toast.success('知识库设置已保存');
    } catch {
      toast.error('保存设置失败');
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = () => {
    setSettings(defaultSettings);
    toast.success('已恢复默认设置');
  };

  return (
    <motion.section
      className="w-full space-y-6"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2Icon className="w-8 h-8 animate-spin text-muted-foreground" />
        </div>
      ) : (
      <>
      {/* 切片规则配置 */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
              <ScissorsIcon className="w-5 h-5 text-primary" />
            </div>
            <div>
              <CardTitle className="text-base">切片规则</CardTitle>
              <CardDescription>配置文档解析时的文本切片策略</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* 切片策略 */}
          <div className="space-y-3">
            <Label className="flex items-center gap-2">
              切片策略
              <Badge variant="outline" className="text-xs font-normal">核心配置</Badge>
            </Label>
            <div className="grid grid-cols-3 gap-3">
              {[
                { value: 'auto', label: '智能分割', desc: '自动识别段落/表格边界，每块保留表头' },
                { value: 'semantic', label: '语义分割', desc: '基于语义相似度切分，仅用于无格式文本' },
              ].map((option) => (
                <button
                  key={option.value}
                  onClick={() => setSettings({ ...settings, chunkStrategy: option.value as IKbSettings['chunkStrategy'] })}
                  className={`p-4 rounded-lg border-2 text-left transition-all ${
                    settings.chunkStrategy === option.value
                      ? 'border-primary bg-primary/5'
                      : 'border-border hover:border-border/80'
                  }`}
                >
                  <p className="font-medium text-sm">{option.label}</p>
                  <p className="text-xs text-muted-foreground mt-1">{option.desc}</p>
                </button>
              ))}
            </div>
          </div>

          {/* 切片大小和重叠度 */}
          <div className="grid grid-cols-2 gap-6">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label>切片大小</Label>
                <span className="text-sm font-medium text-primary">{settings.chunkSize} 字符</span>
              </div>
              <Slider
                value={[settings.chunkSize]}
                onValueChange={(v) => setSettings({ ...settings, chunkSize: v[0] })}
                min={800}
                max={2000}
                step={50}
                className="w-full"
              />
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>800</span>
                <span>2000</span>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label>重叠度</Label>
                <span className="text-sm font-medium text-primary">{settings.overlapSize} 字符</span>
              </div>
              <Slider
                value={[settings.overlapSize]}
                onValueChange={(v) => setSettings({ ...settings, overlapSize: v[0] })}
                min={100}
                max={400}
                step={10}
                className="w-full"
              />
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>100</span>
                <span>400</span>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 检索配置 */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
              <SearchIcon className="w-5 h-5 text-primary" />
            </div>
            <div>
              <CardTitle className="text-base">检索配置</CardTitle>
              <CardDescription>配置知识库召回时的检索策略</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* 检索模式 */}
          <div className="space-y-3">
            <Label>检索模式</Label>
            <Select
              value={settings.searchMode}
              onValueChange={(v) => setSettings({ ...settings, searchMode: v as IKbSettings['searchMode'] })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="semantic">语义检索 - 基于向量相似度匹配</SelectItem>
                <SelectItem value="hybrid">混合检索 - 语义 + 关键词组合</SelectItem>
                <SelectItem value="keyword">关键词检索 - 精确匹配关键词</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* 相似度阈值 */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label>相似度阈值</Label>
              <span className="text-sm font-medium text-primary">{(settings.similarityThreshold * 100).toFixed(0)}%</span>
            </div>
            <Slider
              value={[settings.similarityThreshold]}
              onValueChange={(v) => setSettings({ ...settings, similarityThreshold: v[0] })}
              min={0.5}
              max={0.95}
              step={0.05}
              className="w-full"
            />
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>宽松 (50%)</span>
              <span>严格 (95%)</span>
            </div>
          </div>

          {/* TopK 召回数量 */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label>召回数量 (TopK)</Label>
              <span className="text-sm font-medium text-primary">{settings.topK} 条</span>
            </div>
            <Slider
              value={[settings.topK]}
              onValueChange={(v) => setSettings({ ...settings, topK: v[0] })}
              min={3}
              max={20}
              step={1}
              className="w-full"
            />
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>3</span>
              <span>20</span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 清洗规则 */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
              <FilterIcon className="w-5 h-5 text-primary" />
            </div>
            <div>
              <CardTitle className="text-base">清洗规则</CardTitle>
              <CardDescription>配置文档入库前的内容清洗选项</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between p-3 rounded-lg border border-border/50">
            <div>
              <p className="font-medium text-sm">启用内容清洗</p>
              <p className="text-xs text-muted-foreground">开启后将应用以下清洗规则</p>
            </div>
            <Switch
              checked={settings.enableCleaning}
              onCheckedChange={(v) => setSettings({ ...settings, enableCleaning: v })}
            />
          </div>

          {settings.enableCleaning && (
            <div className="space-y-3 pl-4 border-l-2 border-primary/20">
              {[
                { key: 'removeHeadersFooters', label: '去除页眉页脚', desc: '自动识别并删除文档页眉页脚内容' },
                { key: 'removeEmptyLines', label: '合并空行', desc: '将连续空行合并为单行' },
                { key: 'mergeShortParagraphs', label: '合并短段落', desc: '将过短的相邻段落合并为完整语义块' },
              ].map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between p-3 rounded-lg bg-muted/30"
                >
                  <div>
                    <p className="font-medium text-sm">{item.label}</p>
                    <p className="text-xs text-muted-foreground">{item.desc}</p>
                  </div>
                  <Switch
                    checked={settings[item.key as keyof Pick<IKbSettings, 'removeHeadersFooters' | 'removeEmptyLines' | 'mergeShortParagraphs'>] as boolean}
                    onCheckedChange={(v) => setSettings({ ...settings, [item.key]: v })}
                  />
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 操作按钮 */}
      <div className="flex justify-between">
        <Button variant="outline" onClick={handleReset} className="gap-2">
          <RotateCcwIcon className="w-4 h-4" />
          恢复默认
        </Button>
        <Button onClick={handleSave} disabled={isSaving} className="gap-2">
          <SaveIcon className="w-4 h-4" />
          {isSaving ? '保存中...' : '保存设置'}
        </Button>
      </div>
      </>
      )}
    </motion.section>
  );
}
