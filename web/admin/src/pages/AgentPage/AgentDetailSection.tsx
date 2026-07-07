import React from 'react';
import { motion } from 'framer-motion';
import {
  BotIcon,
  BookOpenIcon,
  WrenchIcon,
  MessageSquareIcon,
  CalendarIcon,
  UserIcon,
  ChevronLeftIcon,
  PlayIcon,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useTranslation } from '@/hooks/use-translation';
import type { IAgent, IKnowledgeBase, IMcpService } from '@/data/mock-data';

interface IAgentDetailSectionProps {
  agent: IAgent | null;
  knowledgeBases: IKnowledgeBase[];
  mcpServices: IMcpService[];
  onBack: () => void;
  onEdit: () => void;
  onChat: () => void;
}

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.1,
      delayChildren: 0.1,
    },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      type: 'spring',
      stiffness: 200,
      damping: 20,
    },
  },
};

const AgentDetailSection: React.FC<IAgentDetailSectionProps> = ({
  agent,
  knowledgeBases,
  mcpServices,
  onBack,
  onEdit,
  onChat,
}) => {
  const { t } = useTranslation();

  if (!agent) {
    return (
      <div className="w-full flex items-center justify-center py-16">
        <div className="text-center text-muted-foreground">
          <BotIcon className="w-12 h-12 mx-auto mb-4 opacity-50" />
          <p>{t('agent.selectAgent') || '未选择智能体'}</p>
        </div>
      </div>
    );
  }

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'published':
        return <Badge className="bg-success text-success-foreground">{t('agent.published') || '已发布'}</Badge>;
      case 'draft':
        return <Badge variant="secondary">{t('agent.draft') || '草稿'}</Badge>;
      case 'archived':
        return <Badge variant="outline">{t('agent.archived') || '已归档'}</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  const boundKnowledgeBases = knowledgeBases.filter((kb) =>
    agent.knowledgeBaseIds.includes(kb.id)
  );

  const boundTools = mcpServices.flatMap((service) =>
    service.tools.filter((tool) => agent.mcpToolIds.includes(tool.id))
  );

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <motion.div
      className="w-full space-y-6"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      {/* 头部操作栏 */}
      <motion.div variants={itemVariants} className="flex items-center justify-between">
        <Button variant="ghost" onClick={onBack} className="gap-2">
          <ChevronLeftIcon className="w-4 h-4" />
          {t('common.back') || '返回列表'}
        </Button>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={onEdit} className="gap-2">
            {t('common.edit') || '编辑智能体'}
          </Button>
          <Button onClick={onChat} className="gap-2">
            <PlayIcon className="w-4 h-4" />
            {t('agent.startChat') || '开始对话'}
          </Button>
        </div>
      </motion.div>

      {/* 智能体基本信息卡片 */}
      <motion.div variants={itemVariants}>
        <Card>
          <CardContent className="p-6">
            <div className="flex items-start gap-6">
              <Avatar className="w-20 h-20">
                <AvatarImage src={agent.avatar} />
                <AvatarFallback className="bg-primary/10 text-primary text-2xl">
                  <BotIcon className="w-8 h-8" />
                </AvatarFallback>
              </Avatar>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-3 mb-2">
                  <h2 className="text-2xl font-bold text-foreground">{agent.name}</h2>
                  {getStatusBadge(agent.status)}
                </div>
                <p className="text-muted-foreground mb-4">{agent.description}</p>
                <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
                  <div className="flex items-center gap-1.5">
                    <UserIcon className="w-4 h-4" />
                    <span>创建者: {agent.createdBy}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <CalendarIcon className="w-4 h-4" />
                    <span>创建于: {formatDate(agent.createdAt)}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <CalendarIcon className="w-4 h-4" />
                    <span>更新于: {formatDate(agent.updatedAt)}</span>
                  </div>
                </div>
              </div>
              <div className="text-center px-6 py-4 bg-primary/5 rounded-lg">
                <div className="text-3xl font-bold text-primary">{agent.usageCount.toLocaleString()}</div>
                <div className="text-sm text-muted-foreground">{t('agent.usageCount') || '总调用次数'}</div>
              </div>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* 配置信息网格 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 系统提示词 */}
        <motion.div variants={itemVariants}>
          <Card className="h-full">
            <CardHeader>
              <CardTitle className="text-base font-semibold flex items-center gap-2">
                <MessageSquareIcon className="w-5 h-5 text-primary" />
                {t('agent.systemPrompt') || '系统提示词'}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="bg-muted/50 rounded-lg p-4 text-sm leading-relaxed whitespace-pre-wrap">
                {agent.systemPrompt}
              </div>
            </CardContent>
          </Card>
        </motion.div>

        {/* 角色定义 */}
        <motion.div variants={itemVariants}>
          <Card className="h-full">
            <CardHeader>
              <CardTitle className="text-base font-semibold flex items-center gap-2">
                <BotIcon className="w-5 h-5 text-primary" />
                {t('agent.roleDefinition') || '角色定义'}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="bg-muted/50 rounded-lg p-4 text-sm leading-relaxed">
                {agent.roleDefinition}
              </div>
            </CardContent>
          </Card>
        </motion.div>
      </div>

      {/* 绑定的知识库 */}
      <motion.div variants={itemVariants}>
        <Card>
            <CardHeader>
              <CardTitle className="text-base font-semibold flex items-center gap-2">
                <BookOpenIcon className="w-5 h-5 text-primary" />
                {t('agent.boundKb') || '绑定的知识库'}
                <Badge variant="secondary" className="ml-2">
                  {boundKnowledgeBases.length}
                </Badge>
              </CardTitle>
            </CardHeader>
          <CardContent>
            {boundKnowledgeBases.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {boundKnowledgeBases.map((kb) => (
                  <div
                    key={kb.id}
                    className="flex items-center gap-3 p-3 rounded-lg border border-border hover:bg-accent/50 transition-colors"
                  >
                    <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                      <BookOpenIcon className="w-5 h-5 text-primary" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm truncate">{kb.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {kb.documentCount} 个文档
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8 text-muted-foreground">
                <BookOpenIcon className="w-10 h-10 mx-auto mb-2 opacity-50" />
                <p className="text-sm">{t('agent.noBoundKb') || '未绑定知识库'}</p>
              </div>
            )}
          </CardContent>
        </Card>
      </motion.div>

      {/* 绑定的MCP工具 */}
      <motion.div variants={itemVariants}>
        <Card>
            <CardHeader>
              <CardTitle className="text-base font-semibold flex items-center gap-2">
                <WrenchIcon className="w-5 h-5 text-primary" />
                {t('agent.boundTools') || '绑定的MCP工具'}
                <Badge variant="secondary" className="ml-2">
                  {boundTools.length}
                </Badge>
              </CardTitle>
            </CardHeader>
          <CardContent>
            {boundTools.length > 0 ? (
              <div className="space-y-3">
                {boundTools.map((tool) => (
                  <div
                    key={tool.id}
                    className="flex items-center gap-3 p-4 rounded-lg border border-border hover:bg-accent/50 transition-colors"
                  >
                    <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                      <WrenchIcon className="w-5 h-5 text-primary" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm">{tool.name}</p>
                      <p className="text-xs text-muted-foreground truncate">
                        {tool.description}
                      </p>
                    </div>
                    <Badge variant="outline" className="shrink-0">
                      {mcpServices.find((s) => s.id === tool.serviceId)?.name}
                    </Badge>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-8 text-muted-foreground">
                <WrenchIcon className="w-10 h-10 mx-auto mb-2 opacity-50" />
                <p className="text-sm">{t('agent.noBoundTools') || '未绑定MCP工具'}</p>
              </div>
            )}
          </CardContent>
        </Card>
      </motion.div>

      {/* 使用统计 */}
      <motion.div variants={itemVariants}>
        <Card>
          <CardHeader>
            <CardTitle className="text-base font-semibold">{t('agent.usageAnalysis') || '使用统计'}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="text-center p-4 bg-primary/5 rounded-lg">
                <div className="text-2xl font-bold text-primary">{agent.usageCount.toLocaleString()}</div>
                <div className="text-xs text-muted-foreground mt-1">{t('agent.usageCount') || '总调用次数'}</div>
              </div>
              <div className="text-center p-4 bg-primary/5 rounded-lg">
                <div className="text-2xl font-bold text-primary">{boundKnowledgeBases.length}</div>
                <div className="text-xs text-muted-foreground mt-1">{t('agent.boundKb') || '绑定知识库'}</div>
              </div>
              <div className="text-center p-4 bg-primary/5 rounded-lg">
                <div className="text-2xl font-bold text-primary">{boundTools.length}</div>
                <div className="text-xs text-muted-foreground mt-1">{t('agent.boundTools') || '绑定工具'}</div>
              </div>
              <div className="text-center p-4 bg-primary/5 rounded-lg">
                <div className="text-2xl font-bold text-primary">
                  {Math.ceil((new Date().getTime() - new Date(agent.createdAt).getTime()) / (1000 * 60 * 60 * 24))}
                </div>
                <div className="text-xs text-muted-foreground mt-1">{t('agent.runningDays') || '运行天数'}</div>
              </div>
            </div>
          </CardContent>
        </Card>
      </motion.div>
    </motion.div>
  );
};

export default AgentDetailSection;
