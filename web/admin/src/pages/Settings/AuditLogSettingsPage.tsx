import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { DownloadIcon, SearchIcon, ChevronLeftIcon, ChevronRightIcon, RefreshCwIcon, EyeIcon } from 'lucide-react';
import { toast } from 'sonner';
import SettingsLayout from './SettingsLayout';
import { useTranslation } from '@/hooks/use-translation';
import { getAuditLogs, exportAuditLogs, AuditLog } from '@/api/audit';

export default function AuditLogSettingsPage() {
  const { t } = useTranslation();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null);
  const pageSize = 10;

  useEffect(() => {
    fetchLogs();
  }, [currentPage, filterType, filterStatus]);

  const fetchLogs = async () => {
    setLoading(true);
    try {
      const params: any = {
        page: currentPage,
        pageSize: pageSize,
      };

      if (searchQuery) {
        params.searchQuery = searchQuery;
      }

      if (filterType && filterType !== 'all') {
        params.filterType = filterType;
      }

      if (filterStatus && filterStatus !== 'all') {
        params.filterStatus = filterStatus === 'success' ? '1' : '0';
      }

      const result = await getAuditLogs(params);
      if (result) {
        setLogs(result.data || []);
        setTotalItems(result.total || 0);
        setTotalPages(Math.ceil((result.total || 0) / pageSize));
      }
    } catch (error) {
      console.error('Failed to fetch audit logs:', error);
      toast.error(t('settings.fetchLogFailed') || '获取操作日志失败');
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = () => {
    setCurrentPage(1);
    fetchLogs();
  };

  const handleExport = async () => {
    try {
      toast.success(t('settings.exportingLog') || '日志导出中...');
      const result = await exportAuditLogs({});
      if (result && result.url) {
        window.open(result.url, '_blank');
        toast.success(t('settings.exportSuccess') || '导出成功');
      }
    } catch (error) {
      console.error('Export failed:', error);
      toast.error(t('settings.exportFailed') || '导出失败');
    }
  };

  const getStatusBadge = (status: string) => {
    const isSuccess = status === 'success' || status === '1';
    return (
      <Badge variant={isSuccess ? 'default' : 'destructive'}>
        {isSuccess ? (t('common.success') || '成功') : (t('common.failed') || '失败')}
      </Badge>
    );
  };

  const formatTimestamp = (timestamp: string) => {
    if (!timestamp) return '-';
    try {
      const date = new Date(timestamp);
      return date.toLocaleString('zh-CN', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return timestamp;
    }
  };

  const truncateParams = (params: string | undefined, maxLength: number = 50) => {
    if (!params) return '-';
    if (params.length <= maxLength) return params;
    return params.substring(0, maxLength) + '...';
  };

  return (
    <SettingsLayout>
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>{t('settingsPage.operationLog') || '操作日志'}</CardTitle>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={fetchLogs} disabled={loading}>
                <RefreshCwIcon className={`w-4 h-4 mr-1 ${loading ? 'animate-spin' : ''}`} />
                {t('common.refresh') || '刷新'}
              </Button>
              <Button variant="outline" size="sm" onClick={handleExport}>
                <DownloadIcon className="w-4 h-4 mr-2" />
                {t('settingsPage.exportLog') || '导出日志'}
              </Button>
            </div>
          </div>
          <div className="flex items-center gap-4 mt-4">
            <div className="relative flex-1 max-w-md">
              <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder={t('settingsPage.searchUserOrAction') || '搜索用户或操作'}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                className="pl-9"
              />
            </div>
            <Select value={filterType} onValueChange={setFilterType}>
              <SelectTrigger className="w-[140px]">
                <SelectValue placeholder={t('settingsPage.operationType') || '操作类型'} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('common.all') || '全部'}</SelectItem>
                <SelectItem value="create">{t('common.create') || '创建'}</SelectItem>
                <SelectItem value="update">{t('common.update') || '更新'}</SelectItem>
                <SelectItem value="delete">{t('common.delete') || '删除'}</SelectItem>
                <SelectItem value="query">{t('common.query') || '查询'}</SelectItem>
              </SelectContent>
            </Select>
            <Select value={filterStatus} onValueChange={setFilterStatus}>
              <SelectTrigger className="w-[120px]">
                <SelectValue placeholder={t('settingsPage.result') || '结果'} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('common.all') || '全部'}</SelectItem>
                <SelectItem value="success">{t('common.success') || '成功'}</SelectItem>
                <SelectItem value="failed">{t('common.failed') || '失败'}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center justify-center h-32">
              <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
            </div>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('settingsPage.user') || '用户'}</TableHead>
                    <TableHead>{t('settingsPage.operation') || '操作'}</TableHead>
                    <TableHead className="w-[200px]">{t('settingsPage.params') || '请求参数'}</TableHead>
                    <TableHead>{t('settingsPage.time') || '时间'}</TableHead>
                    <TableHead>{t('settingsPage.ipAddress') || 'IP地址'}</TableHead>
                    <TableHead>{t('settingsPage.result') || '结果'}</TableHead>
                    <TableHead className="w-[60px]">{t('common.action') || '操作'}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {logs.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                        {t('settingsPage.noLogs') || '暂无操作日志'}
                      </TableCell>
                    </TableRow>
                  ) : (
                    logs.map((log) => (
                      <TableRow key={log.id}>
                        <TableCell>{log.operator?.name || '-'}</TableCell>
                        <TableCell>{log.operation || '-'}</TableCell>
                        <TableCell className="max-w-[200px]">
                          <span className="truncate block" title={log.details}>
                            {truncateParams(log.details)}
                          </span>
                        </TableCell>
                        <TableCell>{formatTimestamp(log.timestamp)}</TableCell>
                        <TableCell>{log.ip || '-'}</TableCell>
                        <TableCell>{getStatusBadge(log.status)}</TableCell>
                        <TableCell>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6"
                            onClick={() => setSelectedLog(log)}
                          >
                            <EyeIcon className="w-4 h-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>

              {totalItems > 0 && (
                <div className="flex items-center justify-between pt-4">
                  <p className="text-sm text-muted-foreground">
                    {`${t('settingsPage.total') || '共'} ${totalItems} ${t('settingsPage.records') || '条记录'}，${t('settingsPage.page') || '第'} ${currentPage} / ${totalPages} ${t('settingsPage.pages') || '页'}`}
                  </p>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      disabled={currentPage === 1}
                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-border text-muted-foreground hover:bg-muted/50 hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    >
                      <ChevronLeftIcon className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      disabled={currentPage === totalPages}
                      className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-border text-muted-foreground hover:bg-muted/50 hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    >
                      <ChevronRightIcon className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* 详情弹窗 */}
      <Dialog open={!!selectedLog} onOpenChange={() => setSelectedLog(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t('settingsPage.logDetail') || '日志详情'}</DialogTitle>
          </DialogHeader>
          {selectedLog && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-sm font-medium text-muted-foreground">{t('settingsPage.user') || '用户'}</label>
                  <p className="text-sm">{selectedLog.operator?.name || '-'}</p>
                </div>
                <div>
                  <label className="text-sm font-medium text-muted-foreground">{t('settingsPage.operation') || '操作'}</label>
                  <p className="text-sm">{selectedLog.operation || '-'}</p>
                </div>
                <div>
                  <label className="text-sm font-medium text-muted-foreground">{t('settingsPage.time') || '时间'}</label>
                  <p className="text-sm">{formatTimestamp(selectedLog.timestamp)}</p>
                </div>
                <div>
                  <label className="text-sm font-medium text-muted-foreground">{t('settingsPage.ipAddress') || 'IP地址'}</label>
                  <p className="text-sm">{selectedLog.ip || '-'}</p>
                </div>
                <div>
                  <label className="text-sm font-medium text-muted-foreground">{t('settingsPage.result') || '结果'}</label>
                  <p className="text-sm">{getStatusBadge(selectedLog.status)}</p>
                </div>
                <div>
                  <label className="text-sm font-medium text-muted-foreground">{t('settingsPage.target') || '对象'}</label>
                  <p className="text-sm">{selectedLog.targetName || '-'}</p>
                </div>
              </div>
              <div>
                <label className="text-sm font-medium text-muted-foreground">{t('settingsPage.params') || '请求参数'}</label>
                <pre className="mt-2 p-3 bg-muted rounded-md text-sm overflow-auto max-h-[300px] whitespace-pre-wrap break-all">
                  {selectedLog.details || '-'}
                </pre>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </SettingsLayout>
  );
}