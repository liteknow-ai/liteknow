import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from '@/hooks/use-translation';
import {
  PlugIcon,
  SettingsIcon,
  SparklesIcon,
  ShieldCheckIcon,
  LockIcon,
  ZapIcon,
  RefreshCwIcon,
  MonitorIcon,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PageHeader } from '@/components/shared';
import ConnectorListSection from './ConnectorListSection';
import DataMappingSection from './DataMappingSection';
import SyncTaskSection from './SyncTaskSection';
import ConnectorMonitorSection from './ConnectorMonitorSection';
import ConnectorIntegrationSection from './ConnectorIntegrationSection';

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



export default function ConnectorPage() {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState('connectors');

  return (
    <motion.div
      className="w-full space-y-6"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      {/* 页面头部 */}
      <motion.section variants={itemVariants} className="w-full">
        <PageHeader
          title={t('connector.pageTitle') || '企业联接器'}
          description={t('connector.pageDesc') || '老旧系统集成中台，支持ERP、OA、CRM、数据库、Excel台账的零代码快速集成，全私有化内网对接，零侵入不破坏原有业务'}
          icon={<PlugIcon className="w-6 h-6 text-primary-foreground" />}
        />
      </motion.section>

      {/* Tab 内容区 */}
      <motion.section variants={itemVariants} className="w-full">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="grid w-full grid-cols-5 lg:w-auto lg:inline-flex h-auto p-1">
            <TabsTrigger value="connectors" className="gap-2 py-2.5">
              <PlugIcon className="w-4 h-4" />
              <span className="hidden sm:inline">{t('connector.tab.connectors') || '联接器管理'}</span>
              <span className="sm:hidden">{t('connector.tab.connectorsShort') || '联接器'}</span>
            </TabsTrigger>
            <TabsTrigger value="mapping" className="gap-2 py-2.5">
              <SettingsIcon className="w-4 h-4" />
              <span className="hidden sm:inline">{t('connector.tab.mapping') || '数据映射'}</span>
              <span className="sm:hidden">{t('connector.tab.mappingShort') || '映射'}</span>
            </TabsTrigger>
            <TabsTrigger value="sync" className="gap-2 py-2.5">
              <RefreshCwIcon className="w-4 h-4" />
              <span className="hidden sm:inline">{t('connector.tab.sync') || '同步任务'}</span>
              <span className="sm:hidden">{t('connector.tab.syncShort') || '同步'}</span>
            </TabsTrigger>
            <TabsTrigger value="monitor" className="gap-2 py-2.5">
              <MonitorIcon className="w-4 h-4" />
              <span className="hidden sm:inline">{t('connector.tab.monitor') || '监控日志'}</span>
              <span className="sm:hidden">{t('connector.tab.monitorShort') || '监控'}</span>
            </TabsTrigger>
            <TabsTrigger value="integration" className="gap-2 py-2.5">
              <ZapIcon className="w-4 h-4" />
              <span className="hidden sm:inline">{t('connector.tab.integration') || '联动配置'}</span>
              <span className="sm:hidden">{t('connector.tab.integrationShort') || '联动'}</span>
            </TabsTrigger>
          </TabsList>

          <div className="mt-6">
            <TabsContent value="connectors" className="m-0">
              <ConnectorListSection />
            </TabsContent>

            <TabsContent value="mapping" className="m-0">
              <DataMappingSection />
            </TabsContent>

            <TabsContent value="sync" className="m-0">
              <SyncTaskSection />
            </TabsContent>

            <TabsContent value="monitor" className="m-0">
              <ConnectorMonitorSection />
            </TabsContent>

            <TabsContent value="integration" className="m-0">
              <ConnectorIntegrationSection />
            </TabsContent>
          </div>
        </Tabs>
      </motion.section>
    </motion.div>
  );
}
