import React from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from '@/hooks/use-translation';
import KpiCardsSection from './KpiCardsSection';
import TrendChartSection from './TrendChartSection';
import PieChartSection from './PieChartSection';
import AgentStatsSection from './AgentStatsSection';
import SystemStatusSection from './SystemStatusSection';
import PendingDocsSection from './PendingDocsSection';

const DashboardPage: React.FC = () => {
  const { t } = useTranslation();
  return (
    <div className="w-full space-y-6">
      {/* KPI 数据卡片行 */}
      <section className="w-full">
        <KpiCardsSection />
      </section>

      {/* 中间图表区域 */}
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

      {/* 底部区域 */}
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
