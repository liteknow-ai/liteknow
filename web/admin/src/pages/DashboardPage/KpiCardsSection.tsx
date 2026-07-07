import React from 'react';
import { motion } from 'framer-motion';
import { DatabaseIcon, FileTextIcon, MessageSquareIcon, UsersIcon, BotIcon, ActivityIcon } from 'lucide-react';
import StatCard from '@/components/shared/StatCard';
import { useTranslation } from '@/hooks/use-translation';
import { getDashboardOverview } from '@/api/dashboard';
import { toast } from 'sonner';

interface IKpiCardsSectionProps {}

const KpiCardsSection: React.FC<IKpiCardsSectionProps> = () => {
  const { t } = useTranslation();
  const [loading, setLoading] = React.useState(true);
  const [stats, setStats] = React.useState({
    knowledgeBaseCount: 0,
    documentCount: 0,
    qaCount: 0,
    activeUserCount: 0,
    agentCount: 0,
    activeAgentCount: 0,
  });

  React.useEffect(() => {
    const fetchStats = async () => {
      setLoading(true);
      try {
        const data = await getDashboardOverview();
        if (data) {
          setStats({
            knowledgeBaseCount: data.knowledgeCount || 0,
            documentCount: data.documentCount || 0,
            qaCount: data.todayChatCount || 0,
            activeUserCount: data.userCount || 0,
            agentCount: data.agentCount || 0,
            activeAgentCount: data.activeAgentCount || 0,
          });
        }
      } catch (error) {
        toast.error('获取统计数据失败');
      } finally {
        setLoading(false);
      }
    };
    fetchStats();
  }, []);

  const kpiItems = [
    {
      label: t('dashboard.knowledgeBaseCount') || '知识库数量',
      value: stats.knowledgeBaseCount,
      icon: <DatabaseIcon className="w-5 h-5 text-blue-600" />,
      color: 'text-blue-600',
    },
    {
      label: t('dashboard.documentCount') || '文档总数',
      value: stats.documentCount,
      icon: <FileTextIcon className="w-5 h-5 text-green-600" />,
      color: 'text-green-600',
    },
    {
      label: t('dashboard.qaCount') || '问答次数',
      value: stats.qaCount,
      icon: <MessageSquareIcon className="w-5 h-5 text-purple-600" />,
      color: 'text-purple-600',
    },
    {
      label: t('dashboard.agentCount') || '智能体数量',
      value: stats.agentCount,
      icon: <BotIcon className="w-5 h-5 text-violet-600" />,
      color: 'text-violet-600',
    },
    {
      label: t('dashboard.activeAgentCount') || '活跃智能体',
      value: stats.activeAgentCount,
      icon: <ActivityIcon className="w-5 h-5 text-emerald-600" />,
      color: 'text-emerald-600',
    },
    {
      label: t('dashboard.activeUserCount') || '活跃用户',
      value: stats.activeUserCount,
      icon: <UsersIcon className="w-5 h-5 text-orange-600" />,
      color: 'text-orange-600',
    },
  ];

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
        stiffness: 100,
        damping: 15,
      },
    },
  };

  return (
    <section className="w-full">
      <motion.div
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4"
        variants={containerVariants}
        initial="hidden"
        animate="visible"
      >
        {kpiItems.map((item) => (
          <motion.div key={item.label} variants={itemVariants}>
            <StatCard
              label={item.label}
              value={item.value}
              icon={item.icon}
              className="hover:border-primary/20"
            />
          </motion.div>
        ))}
      </motion.div>
    </section>
  );
};

export default KpiCardsSection;
