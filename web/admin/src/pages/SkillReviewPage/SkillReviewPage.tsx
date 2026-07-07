import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  CheckCircle2Icon, XCircleIcon, ClockIcon, RefreshCwIcon,
  PuzzleIcon, EyeIcon,
} from 'lucide-react';
import { PageHeader, EmptyState } from '@/components/shared';
import { Button } from '@/components/ui/button';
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
  listSkillReviews, approveSkillReview, rejectSkillReview,
  type McpSkillInstallLog,
} from '@/api/skills';

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.05, delayChildren: 0.1 } },
};
const itemVariants = {
  hidden: { opacity: 0, y: 10 },
  visible: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 300, damping: 24 } },
};

const statusBadge: Record<string, { label: string; variant: 'default' | 'secondary' | 'outline' | 'destructive' }> = {
  pending: { label: '待审核', variant: 'outline' },
  approved: { label: '已通过', variant: 'default' },
  rejected: { label: '已拒绝', variant: 'destructive' },
};

const provenanceLabel: Record<string, string> = {
  enterprise: '企业',
  personal: '个人',
};

export default function SkillReviewPage() {
  const [reviews, setReviews] = useState<McpSkillInstallLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'pending' | 'approved' | 'rejected'>('pending');
  const [showDetail, setShowDetail] = useState<McpSkillInstallLog | null>(null);
  const [commentInput, setCommentInput] = useState('');
  const [actionLoading, setActionLoading] = useState<number | null>(null);

  const fetchData = async () => {
    setLoading(true);
    try {
      const res = await listSkillReviews(tab);
      setReviews(res || []);
    } catch (e: any) {
      toast.error(e.message || '加载失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, [tab]);

  const handleApprove = async (id: number) => {
    setActionLoading(id);
    try {
      await approveSkillReview(id, commentInput || undefined);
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
      await rejectSkillReview(id, commentInput);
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

  const openDetail = (r: McpSkillInstallLog) => {
    setShowDetail(r);
    setCommentInput('');
  };

  return (
    <motion.div className="w-full space-y-6" variants={containerVariants} initial="hidden" animate="visible">
      <motion.section variants={itemVariants}>
        <PageHeader
          title="技能升级审核"
          description="管理个人 → 企业技能升级申请 —— 查看、批准或拒绝"
          icon={<PuzzleIcon className="w-6 h-6" />}
        />
      </motion.section>

      <motion.section variants={itemVariants}>
        <Card>
          <CardHeader className="pb-0">
            <Tabs value={tab} onValueChange={v => setTab(v as any)}>
              <div className="flex items-center justify-between">
                <TabsList>
                  <TabsTrigger value="pending">
                    <ClockIcon className="w-4 h-4 mr-2" />
                    待审核
                  </TabsTrigger>
                  <TabsTrigger value="approved">
                    <CheckCircle2Icon className="w-4 h-4 mr-2" />
                    已通过
                  </TabsTrigger>
                  <TabsTrigger value="rejected">
                    <XCircleIcon className="w-4 h-4 mr-2" />
                    已拒绝
                  </TabsTrigger>
                </TabsList>
                <Button variant="outline" size="icon" onClick={fetchData}>
                  <RefreshCwIcon className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                </Button>
              </div>

              <TabsContent value={tab} className="pt-4">
                {renderTable()}
              </TabsContent>
            </Tabs>
          </CardHeader>
        </Card>
      </motion.section>

      <Dialog open={!!showDetail} onOpenChange={v => { if (!v) setShowDetail(null); }}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>技能升级审核</DialogTitle>
            <DialogDescription>查看申请详情并做出审核决定</DialogDescription>
          </DialogHeader>
          {showDetail && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <Label className="text-muted-foreground">技能 ID</Label>
                  <p className="font-medium">{showDetail.skillId}</p>
                </div>
                <div>
                  <Label className="text-muted-foreground">归属</Label>
                  <p className="font-medium">{provenanceLabel[showDetail.provenance] || showDetail.provenance}</p>
                </div>
                <div>
                  <Label className="text-muted-foreground">状态</Label>
                  <Badge variant={statusBadge[showDetail.status]?.variant}>
                    {statusBadge[showDetail.status]?.label || showDetail.status}
                  </Badge>
                </div>
                <div>
                  <Label className="text-muted-foreground">申请时间</Label>
                  <p className="font-medium">{new Date(showDetail.createdAt).toLocaleString()}</p>
                </div>
              </div>

              <div>
                <Label className="text-muted-foreground">申请原因</Label>
                <p className="text-sm">{showDetail.detail || '-'}</p>
              </div>

              {showDetail.status === 'pending' && (
                <>
                  <div className="space-y-2">
                    <Label>审核意见</Label>
                    <Textarea
                      value={commentInput}
                      onChange={e => setCommentInput(e.target.value)}
                      placeholder="填写审核意见（拒绝时必填）"
                      rows={3}
                    />
                  </div>
                  <div className="flex justify-end gap-3">
                    <Button variant="outline" onClick={() => setShowDetail(null)}>取消</Button>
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
                  {showDetail.reviewComment && (
                    <div>
                      <Label className="text-muted-foreground">审核意见</Label>
                      <p className="text-sm">{showDetail.reviewComment}</p>
                    </div>
                  )}
                  {showDetail.reviewedAt && (
                    <div className="text-xs text-muted-foreground">
                      审核时间: {new Date(showDetail.reviewedAt).toLocaleString()}
                    </div>
                  )}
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

    if (reviews.length === 0) {
      return (
        <EmptyState
          icon={<PuzzleIcon className="w-12 h-12" />}
          title="暂无审核记录"
          description={tab === 'pending' ? '暂无待审核的技能升级申请' : `暂无${statusBadge[tab]?.label}记录`}
        />
      );
    }

    return (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>技能 ID</TableHead>
            <TableHead>归属</TableHead>
            <TableHead>状态</TableHead>
            <TableHead>申请原因</TableHead>
            <TableHead>申请时间</TableHead>
            <TableHead className="w-20">操作</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {reviews.map(r => (
            <TableRow key={r.id}>
              <TableCell className="font-medium">#{r.skillId}</TableCell>
              <TableCell>
                <Badge variant="outline">{provenanceLabel[r.provenance] || r.provenance}</Badge>
              </TableCell>
              <TableCell>
                <Badge variant={statusBadge[r.status]?.variant}>
                  {statusBadge[r.status]?.label || r.status}
                </Badge>
              </TableCell>
              <TableCell className="text-sm text-muted-foreground truncate max-w-[200px]">
                {r.detail || '-'}
              </TableCell>
              <TableCell className="text-xs text-muted-foreground">
                {new Date(r.createdAt).toLocaleString()}
              </TableCell>
              <TableCell>
                <Button variant="ghost" size="sm" onClick={() => openDetail(r)}>
                  <EyeIcon className="w-4 h-4" />
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  }
}
