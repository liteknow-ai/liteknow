import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  GlobeIcon,
  ShieldCheckIcon,
  LockIcon,
  SparklesIcon,
  ScrollTextIcon,
  SettingsIcon,
  ServerIcon,
  ZapIcon,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useTranslation } from '@/hooks/use-translation';
import { PageHeader } from '@/components/shared';
import PlatformConfigSection from './PlatformConfigSection';
import ExternalCapabilitySection from './ExternalCapabilitySection';
import SecurityControlSection from './SecurityControlSection';
import AccessLogSection from './AccessLogSection';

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



export default function OpenPlatformPage() {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState('platforms');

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
          title={t('openPlatform.pageTitle') || '开放对接平台'}
          description={t('openPlatform.pageDesc') || '企微/飞书/微信三端互通，将私有化智能体、知识库、工作流能力安全可控发布至第三方平台'}
          icon={<GlobeIcon className="w-6 h-6 text-primary-foreground" />}
        />
      </motion.section>

      {/* Tab 内容区 */}
      <motion.section variants={itemVariants} className="w-full">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="grid w-full grid-cols-4 lg:w-auto lg:inline-flex h-auto p-1">
            <TabsTrigger value="platforms" className="gap-2 py-2.5">
              <SettingsIcon className="w-4 h-4" />
              <span className="hidden sm:inline">{t('openPlatform.tab.platforms') || '平台对接'}</span>
              <span className="sm:hidden">{t('openPlatform.tab.platformsShort') || '对接'}</span>
            </TabsTrigger>
            <TabsTrigger value="capabilities" className="gap-2 py-2.5">
              <ZapIcon className="w-4 h-4" />
              <span className="hidden sm:inline">{t('openPlatform.tab.capabilities') || '对外能力'}</span>
              <span className="sm:hidden">{t('openPlatform.tab.capabilitiesShort') || '能力'}</span>
            </TabsTrigger>
            <TabsTrigger value="security" className="gap-2 py-2.5">
              <ShieldCheckIcon className="w-4 h-4" />
              <span className="hidden sm:inline">{t('openPlatform.tab.security') || '安全管控'}</span>
              <span className="sm:hidden">{t('openPlatform.tab.securityShort') || '安全'}</span>
            </TabsTrigger>
            <TabsTrigger value="logs" className="gap-2 py-2.5">
              <ScrollTextIcon className="w-4 h-4" />
              <span className="hidden sm:inline">{t('openPlatform.tab.logs') || '访问日志'}</span>
              <span className="sm:hidden">{t('openPlatform.tab.logsShort') || '日志'}</span>
            </TabsTrigger>
          </TabsList>

          <div className="mt-6">
            <TabsContent value="platforms" className="m-0">
              <PlatformConfigSection />
            </TabsContent>

            <TabsContent value="capabilities" className="m-0">
              <ExternalCapabilitySection />
            </TabsContent>

            <TabsContent value="security" className="m-0">
              <SecurityControlSection />
            </TabsContent>

            <TabsContent value="logs" className="m-0">
              <AccessLogSection />
            </TabsContent>
          </div>
        </Tabs>
      </motion.section>
    </motion.div>
  );
}
