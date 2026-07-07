import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from '@/hooks/use-translation';
import {
  WorkflowIcon,
  LayoutTemplateIcon,
  ScrollTextIcon,
  BellIcon,
  Link2Icon,
} from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PageHeader } from '@/components/shared';
import WorkflowCanvasSection from './WorkflowCanvasSection';
import WorkflowTemplatesSection from './WorkflowTemplatesSection';
import WorkflowLogsSection from './WorkflowLogsSection';
import WorkflowTriggersSection from './WorkflowTriggersSection';
import WorkflowIntegrationSection from './WorkflowIntegrationSection';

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

export default function WorkflowPage() {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState('canvas');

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
          title={t('workflow.title') || 'AI工作流编排'}
          description={t('workflow.description') || '可视化拖拽编排自动化工作流，支持MCP工具、知识库、智能体深度联动'}
          icon={<WorkflowIcon className="w-6 h-6 text-primary-foreground" />}
        />
      </motion.section>

      {/* Tab 内容区 */}
      <motion.section variants={itemVariants} className="w-full">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="grid w-full grid-cols-5 lg:w-auto lg:inline-flex h-auto p-1">
            <TabsTrigger value="canvas" className="gap-2 py-2.5">
              <LayoutTemplateIcon className="w-4 h-4" />
              <span className="hidden sm:inline">{t('workflow.canvas') || '画布编排'}</span>
              <span className="sm:hidden">{t('workflow.canvas') || '编排'}</span>
            </TabsTrigger>
            <TabsTrigger value="templates" className="gap-2 py-2.5">
              <WorkflowIcon className="w-4 h-4" />
              <span className="hidden sm:inline">{t('workflow.templates') || '行业模板'}</span>
              <span className="sm:hidden">{t('workflow.templates') || '模板'}</span>
            </TabsTrigger>
            <TabsTrigger value="triggers" className="gap-2 py-2.5">
              <BellIcon className="w-4 h-4" />
              <span className="hidden sm:inline">{t('workflow.triggers') || '触发管理'}</span>
              <span className="sm:hidden">{t('workflow.triggers') || '触发'}</span>
            </TabsTrigger>
            <TabsTrigger value="logs" className="gap-2 py-2.5">
              <ScrollTextIcon className="w-4 h-4" />
              <span className="hidden sm:inline">{t('workflow.logs') || '执行日志'}</span>
              <span className="sm:hidden">{t('workflow.logs') || '日志'}</span>
            </TabsTrigger>
            <TabsTrigger value="integration" className="gap-2 py-2.5">
              <Link2Icon className="w-4 h-4" />
              <span className="hidden sm:inline">{t('workflow.integration') || '联动配置'}</span>
              <span className="sm:hidden">{t('workflow.integration') || '联动'}</span>
            </TabsTrigger>
          </TabsList>

          <div className="mt-6">
            <TabsContent value="canvas" className="m-0">
              <WorkflowCanvasSection />
            </TabsContent>

            <TabsContent value="templates" className="m-0">
              <WorkflowTemplatesSection />
            </TabsContent>

            <TabsContent value="triggers" className="m-0">
              <WorkflowTriggersSection />
            </TabsContent>

            <TabsContent value="logs" className="m-0">
              <WorkflowLogsSection />
            </TabsContent>

            <TabsContent value="integration" className="m-0">
              <WorkflowIntegrationSection />
            </TabsContent>
          </div>
        </Tabs>
      </motion.section>
    </motion.div>
  );
}
