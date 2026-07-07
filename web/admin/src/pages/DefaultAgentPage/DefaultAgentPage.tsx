import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  BotIcon, SparklesIcon, SaveIcon, EyeIcon,
  RefreshCwIcon, RotateCcwIcon,
} from 'lucide-react';
import { useTranslation } from '@/hooks/use-translation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';
import { get, put } from '@/api/axios';
import { listEmployees, updateEmployee, type AiAgentVO } from '@/api/employee';

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.08 } },
};

const itemVariants = {
  hidden: { opacity: 0, y: 16 },
  visible: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 200, damping: 20 } },
};

export default function DefaultAgentPage() {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [previewContent, setPreviewContent] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  // Default agent form state
  const [agentId, setAgentId] = useState<number | string | null>(null);
  const [formData, setFormData] = useState({
    name: '小莱',
    role: '智能工作助理',
    description: '',
  });

  useEffect(() => {
    loadDefaultAgent();
  }, []);

  const loadDefaultAgent = async () => {
    setLoading(true);
    try {
      // Get the first page of agents and find the default one
      const data = await listEmployees(1, 100);
      const agents = data.records || [];
      // Find agent with code=DEFAULT, or name '小莱', or first enabled agent
      const defaultAgent = agents.find(
        (a: any) => a.code === 'DEFAULT' || a.name === '小莱',
      ) || agents[0];

      if (defaultAgent) {
        setAgentId(defaultAgent.id);
        setFormData({
          name: defaultAgent.name || '小莱',
          role: defaultAgent.role || '智能工作助理',
          description: defaultAgent.description || '',
        });
      }
    } catch (err: any) {
      toast.error('加载默认 Agent 失败');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!agentId) {
      toast.error('未找到默认 Agent');
      return;
    }
    setSaving(true);
    try {
      await updateEmployee(agentId, {
        name: formData.name,
        role: formData.role,
        description: formData.description,
      });
      toast.success('默认 Agent 配置已更新');
    } catch (err: any) {
      toast.error(err?.msg || '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const handlePreview = async () => {
    setPreviewLoading(true);
    try {
      const data = await get<{ welcome?: string }>('/chat/welcome');
      setPreviewContent(data?.welcome || '暂无欢迎语');
    } catch {
      setPreviewContent('（无法加载欢迎语，请确认服务端配置）');
    } finally {
      setPreviewLoading(false);
    }
  };

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      className="space-y-6 max-w-3xl"
    >
      {/* 页面标题 */}
      <motion.div variants={itemVariants}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
              <BotIcon className="w-5 h-5 text-primary" />
            </div>
            <div>
              <h1 className="text-2xl font-bold">默认 Agent 配置</h1>
              <p className="text-sm text-muted-foreground mt-0.5">
                配置用户首次进入时的默认智能助理「小莱」
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={loadDefaultAgent} disabled={loading}>
              <RefreshCwIcon className={`w-4 h-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
              刷新
            </Button>
            <Button onClick={handleSave} disabled={saving || !agentId}>
              <SaveIcon className="w-4 h-4 mr-2" />
              {saving ? '保存中...' : '保存配置'}
            </Button>
          </div>
        </div>
      </motion.div>

      {loading ? (
        <div className="flex items-center justify-center py-16 text-muted-foreground">
          加载中...
        </div>
      ) : (
        <>
          {/* 基本信息 */}
          <motion.div variants={itemVariants}>
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <SparklesIcon className="w-4 h-4 text-primary" />
                  <CardTitle className="text-base">基本信息</CardTitle>
                </div>
                <CardDescription>专家名称、角色和描述</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>名称</Label>
                    <Input
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>角色</Label>
                    <Input
                      value={formData.role}
                      onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label>描述</Label>
                  <Textarea
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    rows={3}
                    placeholder="智能助理的描述信息..."
                  />
                </div>
              </CardContent>
            </Card>
          </motion.div>

          {/* 引导配置说明 */}
          <motion.div variants={itemVariants}>
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <SparklesIcon className="w-4 h-4 text-primary" />
                  <CardTitle className="text-base">引导与欢迎</CardTitle>
                </div>
                <CardDescription>
                  欢迎语和推荐问题通过 Prompt 模板渲染，可在「提示词管理」中编辑
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center gap-3">
                  <Button
                    variant="outline"
                    onClick={handlePreview}
                    disabled={previewLoading}
                  >
                    <EyeIcon className="w-4 h-4 mr-2" />
                    {previewLoading ? '加载中...' : '预览欢迎语'}
                  </Button>
                  <Badge variant="secondary" className="text-xs">
                    模板: default-agent.welcome
                  </Badge>
                </div>
                {previewContent !== null && (
                  <div className="p-4 rounded-lg bg-muted/50 border text-sm leading-relaxed whitespace-pre-wrap">
                    {previewContent}
                  </div>
                )}
              </CardContent>
            </Card>
          </motion.div>
        </>
      )}
    </motion.div>
  );
}
