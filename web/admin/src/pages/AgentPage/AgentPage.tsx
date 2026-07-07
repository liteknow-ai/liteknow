import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  BotIcon,
  PlusIcon,
  MessageSquareIcon,
  XIcon,
  Trash2Icon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useTranslation } from '@/hooks/use-translation';
import { PageHeader } from '@/components/shared/PageHeader';
import AgentListSection from './AgentListSection';
import AgentChatSection from './AgentChatSection';
import AgentCreatePage from './AgentCreatePage';
import { createAgent, deleteAgent, getAgent, AIAgent } from '@/api/agent';
import type { IAgent } from '@/data/mock-data';
import { toast } from 'sonner';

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

export default function AgentPage() {
  const { t } = useTranslation();
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [editAgentId, setEditAgentId] = useState<string | null>(null);
  const [chatAgent, setChatAgent] = useState<IAgent | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [agentToDelete, setAgentToDelete] = useState<IAgent | null>(null);

  const handleCreate = () => {
    setEditAgentId(null);
    setShowCreateDialog(true);
  };

  const handleEdit = (agent: IAgent) => {
    setEditAgentId(agent.id);
    setShowCreateDialog(true);
  };

  const handleChat = (agent: IAgent) => {
    setChatAgent(agent);
  };

  // 处理预制智能体对话 - 先创建智能体再对话
  const handleChatPresetAgent = async (preset: {
    id: string;
    name: string;
    description: string;
    promptTemplate: string;
    category: string;
  }) => {
    try {
      // 创建智能体
      const newAgent: Omit<AIAgent, 'id' | 'createTime' | 'updateTime'> = {
        name: preset.name,
        role: preset.category,
        description: preset.description,
        promptTemplate: preset.promptTemplate,
        knowledgeSpaceIds: [],
        status: 'active',
        creatorId: 'user-001',
      };

      const created = await createAgent(newAgent);

      // 转换为 IAgent 格式并打开对话
      const chatAgentData: IAgent = {
        id: String(created.id),
        name: created.name,
        description: created.description || '',
        status: 'published',
        systemPrompt: created.promptTemplate || '',
        roleDefinition: created.role || '',
        knowledgeBaseIds: created.knowledgeSpaceIds || [],
        mcpToolIds: [],
        createdAt: created.createTime || new Date().toISOString(),
        updatedAt: created.updateTime || new Date().toISOString(),
        createdBy: created.creatorId || 'user-001',
        usageCount: 0,
      };

      setChatAgent(chatAgentData);
      setRefreshKey(prev => prev + 1);
      toast.success(t('agent.presetChatReady') || '智能体已就绪，开始对话');
    } catch (error) {
      toast.error(t('agent.presetChatFailed') || '无法启动对话');
    }
  };

  const handleCloseDialog = () => {
    setShowCreateDialog(false);
    setEditAgentId(null);
    setRefreshKey(prev => prev + 1);
  };

  const handleDuplicate = async (agent: IAgent) => {
    try {
      const original = await getAgent(agent.id);
      const duplicated: Omit<AIAgent, 'id' | 'createTime' | 'updateTime'> = {
        name: `${original.name} (副本)`,
        role: original.role,
        description: original.description,
        promptTemplate: original.promptTemplate,
        knowledgeSpaceIds: original.knowledgeSpaceIds,
        status: 'inactive',
        creatorId: original.creatorId,
      };
      await createAgent(duplicated);
      toast.success(t('agent.duplicateSuccess') || '智能体复制成功');
      setRefreshKey(prev => prev + 1);
    } catch (error) {
      toast.error(t('agent.duplicateFailed') || '智能体复制失败');
    }
  };

  const handleDeleteRequest = (agent: IAgent) => {
    setAgentToDelete(agent);
  };

  const handleDeleteConfirm = async () => {
    if (!agentToDelete) return;
    try {
      await deleteAgent(agentToDelete.id);
      toast.success(t('agent.deleteSuccess') || '智能体删除成功');
      setRefreshKey(prev => prev + 1);
    } catch (error) {
      toast.error(t('agent.deleteFailed') || '智能体删除失败');
    } finally {
      setAgentToDelete(null);
    }
  };

  // 从预制模板创建智能体
  const handleUsePreset = async (preset: {
    id: string;
    name: string;
    description: string;
    promptTemplate: string;
    category: string;
  }) => {
    try {
      // 创建智能体
      const newAgent: Omit<AIAgent, 'id' | 'createTime' | 'updateTime'> = {
        name: preset.name,
        role: preset.category,
        description: preset.description,
        promptTemplate: preset.promptTemplate,
        knowledgeSpaceIds: [],
        status: 'active',
        creatorId: 'user-001',
      };

      const created = await createAgent(newAgent);
      toast.success(t('agent.createFromTemplateSuccess') || '智能体创建成功');

      // 刷新列表并打开编辑页
      setEditAgentId(String(created.id));
      setShowCreateDialog(true);
      setRefreshKey(prev => prev + 1);
    } catch (error) {
      toast.error(t('agent.createFromTemplateFailed') || '从模板创建智能体失败');
    }
  };

  return (
    <motion.div
      className="w-full space-y-6"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      <motion.section variants={itemVariants} className="w-full">
        <PageHeader
          title={t('agent.title') || 'AI智能体'}
          description={t('agent.description') || '零代码可视化创建智能体，支持绑定知识库与MCP工具，多轮自主思考与任务拆解，预置5大行业智能体开箱即用，全流程操作审计，100%内网闭环执行'}
          icon={<BotIcon className="w-6 h-6 text-primary-foreground" />}
          actions={
            <Button onClick={handleCreate} className="gap-2">
              <PlusIcon className="w-4 h-4" />
              {t('agent.createAgent') || '创建智能体'}
            </Button>
          }
        />
      </motion.section>

      <motion.section variants={itemVariants} className="w-full">
        <AgentListSection
          refreshKey={refreshKey}
          onCreate={handleCreate}
          onEdit={handleEdit}
          onChat={handleChat}
          onChatPreset={handleChatPresetAgent}
          onDuplicate={handleDuplicate}
          onDelete={handleDeleteRequest}
          onUsePreset={handleUsePreset}
        />
      </motion.section>

      {/* 创建/编辑智能体弹框 */}
      <Dialog open={showCreateDialog} onOpenChange={handleCloseDialog}>
        <DialogContent className="max-w-4xl max-h-[90vh] p-0 overflow-hidden">
          <div className="overflow-y-auto max-h-[90vh] px-6 py-6">
            <AgentCreatePage
              agentId={editAgentId || undefined}
              onSuccess={handleCloseDialog}
              onCancel={handleCloseDialog}
            />
          </div>
        </DialogContent>
      </Dialog>

      {/* 删除确认弹框 */}
      <AlertDialog open={!!agentToDelete} onOpenChange={() => setAgentToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <Trash2Icon className="w-5 h-5 text-destructive" />
              {t('agent.deleteTitle') || '删除智能体'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('agent.deleteConfirm') || `确定要删除智能体「${agentToDelete?.name}」吗？此操作不可撤销。`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel') || '取消'}</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteConfirm}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {t('common.delete') || '删除'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 对话测试弹框 */}
      <Dialog open={!!chatAgent} onOpenChange={() => setChatAgent(null)}>
        {chatAgent && (
          <DialogContent
            className="max-w-3xl max-h-[85vh] p-0 overflow-hidden"
            showCloseButton={false}
          >
            <div className="flex flex-col h-[85vh]">
              <div className="px-6 py-4 border-b border-border bg-gradient-to-r from-violet-500/10 to-purple-500/10 flex items-center justify-between shrink-0">
                <DialogTitle className="flex items-center gap-2 text-lg font-semibold">
                  <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center">
                    <MessageSquareIcon className="w-4 h-4 text-white" />
                  </div>
                  {`与 ${chatAgent.name} 对话`}
                </DialogTitle>
                <button
                  onClick={() => setChatAgent(null)}
                  className="rounded-sm opacity-70 hover:opacity-100 transition-opacity p-1"
                >
                  <XIcon className="w-5 h-5" />
                </button>
              </div>
              <div className="flex-1 overflow-hidden">
                <AgentChatSection agent={chatAgent} />
              </div>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </motion.div>
  );
}