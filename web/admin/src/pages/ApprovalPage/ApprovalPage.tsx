import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  CheckCircle2Icon, XCircleIcon, ClockIcon, RefreshCwIcon,
  ShieldCheckIcon, EyeIcon, SearchIcon, AlertTriangleIcon,
} from 'lucide-react';
import { PageHeader, EmptyState } from '@/components/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { Loader2Icon } from 'lucide-react';
import {
  getPendingApprovals, getApprovalHistory, approveApproval, rejectApproval,
  type McpApproval,
} from '@/api/approval';

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.05, delayChildren: 0.1 } },
};
const itemVariants = {
  hidden: { opacity: 0, y: 10 },
  visible: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 300, damping: 24 } },
};

const statusBadge: Record<string, { label: string; variant: 'default' | 'secondary' | 'outline' | 'destructive' }> = {
  pending: { label: '待审批', variant: 'outline' },
  approved: { label: '已通过', variant: 'default' },
  rejected: { label: '已拒绝', variant: 'destructive' },
  expired: { label: '已过期', variant: 'secondary' },
};

export default function ApprovalPage() {
  const [approvals, setApprovals] = useState<McpApproval[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('pending');
  const [page, setPage] = useState(1);
  const [showDetail, setShowDetail] = useState<McpApproval | null>(null);
  const [commentInput, setCommentInput] = useState('');
  const [actionLoading, setActionLoading] = useState<number | null>(null);

  const pageSize = 20;

  const fetchData = async () => {
    setLoading(true);
    try {
      if (tab === 'pending') {
        const res = await getPendingApprovals({ page, size: pageSize });
        setApprovals(res.records);
        setTotal(res.total);
      } else {
        const res = await getApprovalHistory({ page, size: pageSize });
        setApprovals(res.records);
        setTotal(res.total);
      }
    } catch (e: any) {
      toast.error(e.message || '加载失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, [page, tab]);

  const handleApprove = async (id: number) => {
    setActionLoading(id);
    try {
      await approveApproval(id, 0, commentInput || undefined);
      toast.success('已通过');
      setShowDetail(null);
      setCommentInput('');
      fetchData();
    } catch (e: any) {
      toast.error(e.message || '操作失败');
    } finally {
      setActionLoading(null);
    }
  };

  const handleReject = async (id: number) => {
    if (!commentInput.trim()) {
      toast.error('请填写拒绝原因');
      return;
    }
    setActionLoading(id);
    try {
      await rejectApproval(id, 0, commentInput);
      toast.success('已拒绝');
      setShowDetail(null);
      setCommentInput('');
      fetchData();
    } catch (e: any) {
      toast.error(e.message || '操作失败');
    } finally {
      setActionLoading(null);
    }
  };

  const openDetail = (a: McpApproval) => {
    setShowDetail(a);
    setCommentInput('');
  };

  return (
    <motion.div className="w-full space-y-6" variants={containerVariants} initial="hidden" animate="visible">
      <motion.section variants={itemVariants}>
        <PageHeader
          title="审批管理"
          description="管理工具调用审批 —— 查看待审批项、审批历史和操作记录"
          icon={<ShieldCheckIcon className="w-6 h-6" />}
        />
      </motion.section>

      <motion.section variants={itemVariants}>
        <Card>
          <CardHeader className="pb-0">
            <Tabs value={tab} onValueChange={v => { setTab(v); setPage(1); }}>
              <div className="flex items-center justify-between">
                <TabsList>
                  <TabsTrigger value="pending">
                    <ClockIcon className="w-4 h-4 mr-2" />
                    待审批
                  </TabsTrigger>
                  <TabsTrigger value="history">
                    <CheckCircle2Icon className="w-4 h-4 mr-2" />
                    审批历史
                  </TabsTrigger>
                </TabsList>
                <Button variant="outline" size="icon" onClick={fetchData}>
                  <RefreshCwIcon className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                </Button>
              </div>

              <TabsContent value="pending" className="pt-4">
                {renderTable()}
              </TabsContent>
              <TabsContent value="history" className="pt-4">
                {renderTable()}
              </TabsContent>
            </Tabs>
          </CardHeader>
        </Card>
      </motion.section>

      {/* 审批详情 Dialog */}
      <Dialog open={!!showDetail} onOpenChange={v => { if (!v) setShowDetail(null); }}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>审批详情</DialogTitle>
            <DialogDescription>查看工具调用参数并做出审批决定</DialogDescription>
          </DialogHeader>
          {showDetail && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <Label className="text-muted-foreground">工具名称</Label>
                  <p className="font-medium">{showDetail.toolName || '-'}</p>
                </div>
                <div>
                  <Label className="text-muted-foreground">状态</Label>
                  <Badge variant={statusBadge[showDetail.status]?.variant}>
                    {statusBadge[showDetail.status]?.label || showDetail.status}
                  </Badge>
                </div>
                <div>
                  <Label className="text-muted-foreground">申请原因</Label>
                  <p className="font-medium">{showDetail.reason || '-'}</p>
                </div>
                <div>
                  <Label className="text-muted-foreground">创建时间</Label>
                  <p className="font-medium">{new Date(showDetail.createdAt).toLocaleString()}</p>
                </div>
              </div>

              <div>
                <Label className="text-muted-foreground">调用参数（JSON）</Label>
                <pre className="mt-1 p-3 bg-muted rounded-lg text-xs overflow-auto max-h-48">
                  {showDetail.inputJson ? (() => {
                    try { return JSON.stringify(JSON.parse(showDetail.inputJson), null, 2); }
                    catch { return showDetail.inputJson; }
                  })() : '无'}
                </pre>
              </div>

              {showDetail.status === 'pending' && (
                <>
                  <div className="space-y-2">
                    <Label>审批意见</Label>
                    <Textarea
                      value={commentInput}
                      onChange={e => setCommentInput(e.target.value)}
                      placeholder="填写审批意见（拒绝时必填）"
                      rows={3}
                    />
                  </div>
                  <div className="flex justify-end gap-3">
                    <Button
                      variant="outline"
                      onClick={() => setShowDetail(null)}
                    >
                      取消
                    </Button>
                    <Button
                      variant="destructive"
                      onClick={() => handleReject(showDetail.id!)}
                      disabled={actionLoading === showDetail.id}
                    >
                      {actionLoading === showDetail.id ? <Loader2Icon className="w-4 h-4 animate-spin mr-2" /> : <XCircleIcon className="w-4 h-4 mr-2" />}
                      拒绝
                    </Button>
                    <Button
                      onClick={() => handleApprove(showDetail.id!)}
                      disabled={actionLoading === showDetail.id}
                    >
                      {actionLoading === showDetail.id ? <Loader2Icon className="w-4 h-4 animate-spin mr-2" /> : <CheckCircle2Icon className="w-4 h-4 mr-2" />}
                      通过
                    </Button>
                  </div>
                </>
              )}

              {showDetail.status !== 'pending' && (
                <div className="space-y-2">
                  {showDetail.comment && (
                    <div>
                      <Label className="text-muted-foreground">审批意见</Label>
                      <p className="text-sm">{showDetail.comment}</p>
                    </div>
                  )}
                  <div className="text-xs text-muted-foreground">
                    {showDetail.approvedAt && `通过时间: ${new Date(showDetail.approvedAt).toLocaleString()}`}
                    {showDetail.rejectedAt && `拒绝时间: ${new Date(showDetail.rejectedAt).toLocaleString()}`}
                  </div>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </motion.div>
  );

  function renderTable() {
    if (loading) {
      return (
        <div className="flex justify-center py-12">
          <Loader2Icon className="w-6 h-6 animate-spin text-muted-foreground" />
        </div>
      );
    }

    if (approvals.length === 0) {
      return (
        <EmptyState
          icon={<ShieldCheckIcon className="w-12 h-12" />}
          title={tab === 'pending' ? '暂无待审批项' : '暂无审批历史'}
          description={tab === 'pending' ? '所有工具调用均已完成审批' : '尚无已处理的审批记录'}
        />
      );
    }

    return (
      <>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>工具名称</TableHead>
              <TableHead>状态</TableHead>
              <TableHead>申请原因</TableHead>
              <TableHead>创建时间</TableHead>
              <TableHead className="w-20">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {approvals.map(a => (
              <TableRow key={a.id}>
                <TableCell className="font-medium">{a.toolName || '-'}</TableCell>
                <TableCell>
                  <Badge variant={statusBadge[a.status]?.variant}>
                    {statusBadge[a.status]?.label || a.status}
                  </Badge>
                </TableCell>
                <TableCell className="text-sm text-muted-foreground truncate max-w-[200px]">
                  {a.reason || '-'}
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  {new Date(a.createdAt).toLocaleString()}
                </TableCell>
                <TableCell>
                  <Button variant="ghost" size="sm" onClick={() => openDetail(a)}>
                    <EyeIcon className="w-4 h-4" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <div className="flex items-center justify-between mt-4 text-sm text-muted-foreground">
          <span>共 {total} 条</span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>
              上一页
            </Button>
            <Button variant="outline" size="sm" disabled={page * pageSize >= total} onClick={() => setPage(p => p + 1)}>
              下一页
            </Button>
          </div>
        </div>
      </>
    );
  }
}
