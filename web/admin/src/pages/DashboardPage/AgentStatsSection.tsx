import React from 'react';
import { motion } from 'framer-motion';
import { BotIcon, ZapIcon, MessageCircleIcon, TrendingUpIcon } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { useTranslation } from '@/hooks/use-translation';

interface IAgentStats {
  totalAgents: number;
  activeAgents: number;
  totalConversations: number;
  avgResponseTime: string;
  topAgents: Array<{
    name: string;
    usage: number;
    total: number;
  }>;
}

export default function AgentStatsSection() {
  const { t } = useTranslation();
  const [stats] = React.useState<IAgentStats>({
    totalAgents: 12,
    activeAgents: 8,
    totalConversations: 3256,
    avgResponseTime: '1.2s',
    topAgents: [
      { name: '财税合规智能体', usage: 856, total: 1000 },
      { name: '生产质检智能体', usage: 642, total: 1000 },
      { name: '电商客服智能体', usage: 523, total: 1000 },
      { name: '运维助理智能体', usage: 389, total: 1000 },
    ],
  });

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
    hidden: { opacity: 0, y: 10 },
    visible: {
      opacity: 1,
      y: 0,
      transition: {
        type: 'spring',
        stiffness: 100,
        damping: 15,
      },
    },
  };

  return (
    <Card className="h-full">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-primary/10 rounded-lg">
              <BotIcon className="w-4 h-4 text-primary" />
            </div>
            <CardTitle className="text-base font-semibold">{t('dashboard.agentStats') || '智能体使用统计'}</CardTitle>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* 统计概览 */}
        <motion.div
          className="grid grid-cols-3 gap-3"
          variants={containerVariants}
          initial="hidden"
          animate="visible"
        >
          <motion.div
            variants={itemVariants}
            className="text-center p-3 bg-muted/50 rounded-lg"
          >
            <div className="flex items-center justify-center gap-1 mb-1">
              <ZapIcon className="w-3.5 h-3.5 text-amber-500" />
              <span className="text-xl font-bold">{stats.activeAgents}</span>
              <span className="text-xs text-muted-foreground">/{stats.totalAgents}</span>
            </div>
            <p className="text-xs text-muted-foreground">{t('dashboard.activeAgents') || '活跃智能体'}</p>
          </motion.div>

          <motion.div
            variants={itemVariants}
            className="text-center p-3 bg-muted/50 rounded-lg"
          >
            <div className="flex items-center justify-center gap-1 mb-1">
              <MessageCircleIcon className="w-3.5 h-3.5 text-blue-500" />
              <span className="text-xl font-bold">{stats.totalConversations.toLocaleString()}</span>
            </div>
            <p className="text-xs text-muted-foreground">{t('dashboard.conversationCount') || '对话次数'}</p>
          </motion.div>

          <motion.div
            variants={itemVariants}
            className="text-center p-3 bg-muted/50 rounded-lg"
          >
            <div className="flex items-center justify-center gap-1 mb-1">
              <TrendingUpIcon className="w-3.5 h-3.5 text-green-500" />
              <span className="text-xl font-bold">{stats.avgResponseTime}</span>
            </div>
            <p className="text-xs text-muted-foreground">{t('dashboard.avgResponse') || '平均响应'}</p>
          </motion.div>
        </motion.div>

        {/* 热门智能体排行 */}
        <div className="space-y-3">
          <h4 className="text-sm font-medium text-muted-foreground">{t('dashboard.topAgents') || '热门智能体 TOP4'}</h4>
          <div className="space-y-2">
            {stats.topAgents.map((agent, index) => (
              <div key={agent.name} className="space-y-1">
                <div className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2">
                    <span className="w-4 h-4 rounded bg-primary/10 text-primary text-xs flex items-center justify-center font-medium">
                      {index + 1}
                    </span>
                    <span className="truncate max-w-[120px]">{agent.name}</span>
                  </div>
                  <span className="text-muted-foreground text-xs">{agent.usage}{t('dashboard.times') || '次'}</span>
                </div>
                <Progress value={(agent.usage / agent.total) * 100} className="h-1.5" />
              </div>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
