import React from 'react';
import { motion } from 'framer-motion';
import { FileTextIcon, Loader2Icon, CheckCircleIcon, XCircleIcon, ClockIcon } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import { IPendingDoc } from '@/data/mock-data';
import { useTranslation } from '@/hooks/use-translation';

interface IPendingDocsSectionProps {
  documents?: IPendingDoc[];
}

const PendingDocsSection: React.FC<IPendingDocsSectionProps> = ({ documents }) => {
  const { t } = useTranslation();
  // 从 sessionStorage 获取数据
  const [pendingDocs, setPendingDocs] = React.useState<IPendingDoc[]>([]);

  React.useEffect(() => {
    if (documents) {
      setPendingDocs(documents);
    } else {
      const stats = sessionStorage.getItem('__global_liteknow_dashboardStats');
      if (stats) {
        const parsed = JSON.parse(stats);
        setPendingDocs(parsed.pendingDocuments || []);
      }
    }
  }, [documents]);

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'parsing':
        return <Loader2Icon className="w-4 h-4 text-primary animate-spin" />;
      case 'completed':
        return <CheckCircleIcon className="w-4 h-4 text-success" />;
      case 'failed':
        return <XCircleIcon className="w-4 h-4 text-destructive" />;
      default:
        return <ClockIcon className="w-4 h-4 text-muted-foreground" />;
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'parsing':
        return (
          <Badge variant="secondary" className="text-xs">
            {t('dashboard.parsing') || '解析中'}
          </Badge>
        );
      case 'completed':
        return (
          <Badge variant="default" className="text-xs bg-success hover:bg-success">
            {t('dashboard.completed') || '已完成'}
          </Badge>
        );
      case 'failed':
        return (
          <Badge variant="destructive" className="text-xs">
            {t('dashboard.failed') || '失败'}
          </Badge>
        );
      default:
        return (
          <Badge variant="outline" className="text-xs">
            {t('dashboard.waiting') || '等待中'}
          </Badge>
        );
    }
  };

  const formatFileName = (name: string) => {
    if (name.length > 24) {
      return name.substring(0, 24) + '...';
    }
    return name;
  };

  return (
    <Card className="w-full">
      <CardHeader className="pb-4">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base font-semibold">{t('dashboard.pendingDocs') || '待处理文档'}</CardTitle>
          <Badge variant="outline" className="text-xs">
            {pendingDocs.length} {t('dashboard.docsCount') || '个文档'}
          </Badge>
        </div>
      </CardHeader>
      <CardContent>
        {pendingDocs.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
            <CheckCircleIcon className="w-10 h-10 mb-2 text-success/50" />
            <p className="text-sm">{t('dashboard.noPendingDocs') || '暂无待处理文档'}</p>
          </div>
        ) : (
          <div className="space-y-4">
            {pendingDocs.map((doc, index) => (
              <motion.div
                key={doc.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: index * 0.1 }}
                className="group"
              >
                <div className="flex items-start gap-3 p-3 rounded-lg bg-muted/30 hover:bg-muted/50 transition-colors">
                  {/* 文件图标 */}
                  <div className="flex-shrink-0 w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center">
                    <FileTextIcon className="w-4 h-4 text-primary" />
                  </div>

                  {/* 文档信息 */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <p className="text-sm font-medium text-foreground truncate" title={doc.name}>
                        {formatFileName(doc.name)}
                      </p>
                      {getStatusBadge(doc.status)}
                    </div>

                    {/* 进度条 */}
                    {doc.status === 'parsing' && (
                        <div className="space-y-1.5">
                        <Progress value={doc.progress || 0} className="h-1.5" />
                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                          <span className="flex items-center gap-1">
                            {getStatusIcon(doc.status)}
                            {t('dashboard.parsing') || '解析中'}
                          </span>
                          <span>{doc.progress || 0}%</span>
                        </div>
                      </div>
                    )}

                    {doc.status === 'completed' && (
                      <p className="text-xs text-muted-foreground flex items-center gap-1">
                        {getStatusIcon(doc.status)}
                        {t('dashboard.parseComplete') || '解析完成'}
                      </p>
                    )}

                    {doc.status === 'failed' && (
                      <p className="text-xs text-destructive flex items-center gap-1">
                        {getStatusIcon(doc.status)}
                        {t('dashboard.parseFailed') || '解析失败，请重试'}
                      </p>
                    )}
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default PendingDocsSection;
