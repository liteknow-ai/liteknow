import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from '@/hooks/use-translation';
import {
  BrainIcon,
  DatabaseIcon,
  CpuIcon,
  LayersIcon,
  FlaskConicalIcon,
  ShieldCheckIcon,
} from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PageHeader } from '@/components/shared/PageHeader';
import DatasetManageSection from './DatasetManageSection';
import LoraTrainingSection from './LoraTrainingSection';
import ModelVersionSection from './ModelVersionSection';
import FineTuneTestSection from './FineTuneTestSection';
import TrainingAuditSection from './TrainingAuditSection';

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

export default function ModelTrainingPage() {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState('datasets');

  return (
    <motion.div
      className="w-full space-y-6"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      {/* 页面头部 */}
      <PageHeader
        title={t('training.title') || '私有化模型微调'}
        description={t('training.description') || '轻量化私有化小样本微调平台，基于LoRA架构实现企业专属模型训练，16G服务器即可完成，全程内网私有化，数据零外泄'}
        icon={<BrainIcon className="w-6 h-6 text-primary-foreground" />}
      />

      {/* Tab 内容区 */}
      <motion.section variants={itemVariants} className="w-full">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="grid w-full grid-cols-5 lg:w-auto lg:inline-flex h-auto p-1">
            <TabsTrigger value="datasets" className="gap-2 py-2.5">
              <DatabaseIcon className="w-4 h-4" />
              <span className="hidden sm:inline">{t('training.datasets') || '数据集管理'}</span>
              <span className="sm:hidden">{t('training.dataset') || '数据集'}</span>
            </TabsTrigger>
            <TabsTrigger value="training" className="gap-2 py-2.5">
              <CpuIcon className="w-4 h-4" />
              <span className="hidden sm:inline">{t('training.lora') || 'LoRA训练'}</span>
              <span className="sm:hidden">{t('training.train') || '训练'}</span>
            </TabsTrigger>
            <TabsTrigger value="versions" className="gap-2 py-2.5">
              <LayersIcon className="w-4 h-4" />
              <span className="hidden sm:inline">{t('training.versions') || '版本管理'}</span>
              <span className="sm:hidden">{t('training.version') || '版本'}</span>
            </TabsTrigger>
            <TabsTrigger value="testing" className="gap-2 py-2.5">
              <FlaskConicalIcon className="w-4 h-4" />
              <span className="hidden sm:inline">{t('training.testing') || '效果测试'}</span>
              <span className="sm:hidden">{t('training.test') || '测试'}</span>
            </TabsTrigger>
            <TabsTrigger value="audit" className="gap-2 py-2.5">
              <ShieldCheckIcon className="w-4 h-4" />
              <span className="hidden sm:inline">{t('training.audit') || '安全审计'}</span>
              <span className="sm:hidden">{t('training.auditShort') || '审计'}</span>
            </TabsTrigger>
          </TabsList>

          <div className="mt-6">
            <TabsContent value="datasets" className="m-0">
              <DatasetManageSection />
            </TabsContent>

            <TabsContent value="training" className="m-0">
              <LoraTrainingSection />
            </TabsContent>

            <TabsContent value="versions" className="m-0">
              <ModelVersionSection />
            </TabsContent>

            <TabsContent value="testing" className="m-0">
              <FineTuneTestSection />
            </TabsContent>

            <TabsContent value="audit" className="m-0">
              <TrainingAuditSection />
            </TabsContent>
          </div>
        </Tabs>
      </motion.section>
    </motion.div>
  );
}
