import React from 'react';
import { motion } from 'framer-motion';
import { LayoutDashboardIcon } from 'lucide-react';
import { useTranslation } from '@/hooks/use-translation';
import { PageHeader } from '@/components/shared';
import KpiCardsSection from '@/pages/DashboardPage/KpiCardsSection';
import TrendChartSection from '@/pages/DashboardPage/TrendChartSection';
import PieChartSection from '@/pages/DashboardPage/PieChartSection';
import AgentStatsSection from '@/pages/DashboardPage/AgentStatsSection';
import SystemStatusSection from '@/pages/DashboardPage/SystemStatusSection';
import PendingDocsSection from '@/pages/DashboardPage/PendingDocsSection';

const DashboardPage: React.FC = () => {
  const { t } = useTranslation();
  return (
    <div className="w-full space-y-6">
      <PageHeader
        title={t('nav.dashboard') || '工作台'}
        description={t('dashboard.description') || '系统核心运营数据与快捷入口'}
        icon={<LayoutDashboardIcon className="w-6 h-6 text-primary-foreground" />}
      />

      <section className="w-full">
        <KpiCardsSection />
      </section>

      <section className="w-full grid grid-cols-1 lg:grid-cols-3 gap-6">
        <motion.div
          className="lg:col-span-2"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.2 }}
        >
          <TrendChartSection />
        </motion.div>
        <motion.div
          className="lg:col-span-1"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.3 }}
        >
          <PieChartSection />
        </motion.div>
      </section>

      <section className="w-full grid grid-cols-1 lg:grid-cols-3 gap-6">
        <motion.div
          className="lg:col-span-1"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.4 }}
        >
          <AgentStatsSection />
        </motion.div>
        <motion.div
          className="lg:col-span-1"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.5 }}
        >
          <SystemStatusSection />
        </motion.div>
        <motion.div
          className="lg:col-span-1"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.6 }}
        >
          <PendingDocsSection />
        </motion.div>
      </section>
    </div>
  );
};

export default DashboardPage;