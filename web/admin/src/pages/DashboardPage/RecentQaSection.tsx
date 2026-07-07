import React from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2Icon, XCircleIcon, MessageCircleIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ScrollArea } from '@/components/ui/scroll-area';
import { IRecentQa } from '@/data/mock-data';
import { useTranslation } from '@/hooks/use-translation';

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.08,
      delayChildren: 0.1,
    },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 12 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      type: 'spring',
      stiffness: 300,
      damping: 24,
    },
  },
};

const formatTime = (dateString: string, t: any): string => {
  const date = new Date(dateString);
  const now = new Date();
  const diff = now.getTime() - date.getTime();
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);

  if (minutes < 1) return t('dashboard.justNow') || '刚刚';
  if (minutes < 60) return `${minutes}${t('dashboard.minutesAgo') || '分钟前'}`;
  if (hours < 24) return `${hours}${t('dashboard.hoursAgo') || '小时前'}`;
  if (days < 7) return `${days}${t('dashboard.daysAgo') || '天前'}`;
  return date.toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' });
};

export default function RecentQaSection() {
  const { t } = useTranslation();
  const [qaList, setQaList] = React.useState<IRecentQa[]>([]);

  React.useEffect(() => {
    const data = sessionStorage.getItem('__global_liteknow_dashboardStats');
    if (data) {
      const stats = JSON.parse(data);
      setQaList(stats.recentQaList || []);
    }
  }, []);

  if (qaList.length === 0) {
    return (
      <Card className="w-full">
        <CardHeader>
          <CardTitle className="text-base font-semibold flex items-center gap-2">
            <MessageCircleIcon className="w-4 h-4 text-muted-foreground" />
            {t('dashboard.recentQa') || '最近问答记录'}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-sm text-muted-foreground text-center py-8">
            {t('dashboard.noQaRecords') || '暂无问答记录'}
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="w-full">
      <CardHeader className="pb-3">
        <CardTitle className="text-base font-semibold flex items-center gap-2">
          <MessageCircleIcon className="w-4 h-4 text-primary" />
          {t('dashboard.recentQa') || '最近问答记录'}
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0">
        <ScrollArea className="h-[280px] -mx-6 px-6">
          <motion.div
            className="space-y-3"
            variants={containerVariants}
            initial="hidden"
            animate="visible"
          >
            {qaList.map((qa) => (
              <motion.div
                key={qa.id}
                variants={itemVariants}
                className="group flex items-start gap-3 p-3 rounded-lg bg-muted/50/50 hover:bg-muted/50 transition-colors duration-200"
              >
                <div className="mt-0.5 shrink-0">
                  {qa.status === 'success' ? (
                    <CheckCircle2Icon className="w-4 h-4 text-success" />
                  ) : (
                    <XCircleIcon className="w-4 h-4 text-destructive" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground truncate group-hover:text-primary transition-colors">
                    {qa.question}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1 line-clamp-1">
                    {qa.answer}
                  </p>
                  <div className="flex items-center gap-2 mt-2">
                    <span className="text-xs text-muted-foreground">
                      {formatTime(qa.createdAt, t)}
                    </span>
                    <Badge
                      variant={qa.status === 'success' ? 'secondary' : 'destructive'}
                      className="text-[10px] px-1.5 py-0 h-4"
                    >
                      {qa.status === 'success' ? (t('dashboard.successStatus') || '成功') : (t('dashboard.failedStatus') || '失败')}
                    </Badge>
                  </div>
                </div>
              </motion.div>
            ))}
          </motion.div>
        </ScrollArea>
      </CardContent>
    </Card>
  );
}
