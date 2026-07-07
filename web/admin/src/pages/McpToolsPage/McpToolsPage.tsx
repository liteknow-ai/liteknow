import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  PuzzleIcon,
  ShoppingBagIcon,
  ScrollTextIcon,
} from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PageHeader } from '@/components/shared';
import McpServiceListSection from './McpServiceListSection';
import McpMarketplaceSection from './McpMarketplaceSection';
import McpCallLogsSection from './McpCallLogsSection';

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

export default function McpToolsPage() {
  const [activeTab, setActiveTab] = useState('services');

  return (
    <motion.div
      className="w-full space-y-6"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      <motion.section variants={itemVariants} className="w-full">
        <PageHeader
          title="MCP工具"
          description="管理MCP服务与工具，支持stdio/SSE双协议，零代码对接外部系统"
          icon={<PuzzleIcon className="w-6 h-6 text-primary-foreground" />}
        />
      </motion.section>

      <motion.section variants={itemVariants} className="w-full">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="grid w-full grid-cols-3 lg:w-auto lg:inline-flex h-auto p-1">
            <TabsTrigger value="services" className="gap-2 py-2.5">
              <PuzzleIcon className="w-4 h-4" />
              <span className="hidden sm:inline">我的工具</span>
              <span className="sm:hidden">我的</span>
            </TabsTrigger>
            <TabsTrigger value="marketplace" className="gap-2 py-2.5">
              <ShoppingBagIcon className="w-4 h-4" />
              <span className="hidden sm:inline">插件市场</span>
              <span className="sm:hidden">市场</span>
            </TabsTrigger>
            <TabsTrigger value="logs" className="gap-2 py-2.5">
              <ScrollTextIcon className="w-4 h-4" />
              <span className="hidden sm:inline">调用日志</span>
              <span className="sm:hidden">日志</span>
            </TabsTrigger>
          </TabsList>

          <div className="mt-6">
            <TabsContent value="services" className="m-0">
              <McpServiceListSection />
            </TabsContent>
            <TabsContent value="marketplace" className="m-0">
              <McpMarketplaceSection />
            </TabsContent>
            <TabsContent value="logs" className="m-0">
              <McpCallLogsSection />
            </TabsContent>
          </div>
        </Tabs>
      </motion.section>
    </motion.div>
  );
}
