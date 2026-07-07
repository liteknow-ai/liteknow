import { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  PlusIcon, SearchIcon, RefreshCwIcon,
  MoreHorizontalIcon, Edit3Icon, Trash2Icon,
  ArrowUpDownIcon,
} from 'lucide-react';
import { useTranslation } from '@/hooks/use-translation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import {
  listDispatchRules, createDispatchRule, updateDispatchRule, deleteDispatchRule,
  type DispatchRule,
} from '@/api/dispatch-rule';

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.05 } },
};

const itemVariants = {
  hidden: { opacity: 0, y: 10 },
  visible: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 300, damping: 24 } },
};

const statusBadge: Record<string, { label: string; variant: 'default' | 'secondary' | 'outline' | 'destructive' }> = {
  active: { label: '启用', variant: 'default' },
  inactive: { label: '停用', variant: 'secondary' },
};

const targetTypeLabel: Record<string, string> = {
  agent: '专家',
  team: '团队',
};

export default function DispatchRulePage() {
  const { t } = useTranslation();
  const [rules, setRules] = useState<DispatchRule[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [searchDomain, setSearchDomain] = useState('');
  const [searchStatus, setSearchStatus] = useState('');

  // Form state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<DispatchRule | null>(null);
  const [formData, setFormData] = useState<Partial<DispatchRule>>({
    priority: 0,
    domain: '',
    scenario: '',
    targetType: 'agent',
    targetId: undefined,
    fallback: 'default_agent',
    status: 'active',
    description: '',
  });
  const [saving, setSaving] = useState(false);

  // Delete confirm
  const [deleteId, setDeleteId] = useState<number | null>(null);

  const loadRules = useCallback(async () => {
    setLoading(true);
    try {
      const params: any = { page, size: pageSize };
      if (searchDomain) params.domain = searchDomain;
      if (searchStatus) params.status = searchStatus;
      const data = await listDispatchRules(params);
      setRules(data.records || []);
      setTotal(data.total || 0);
    } catch (err: any) {
      toast.error(err?.msg || '加载路由规则失败');
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, searchDomain, searchStatus]);

  useEffect(() => {
    loadRules();
  }, [loadRules]);

  const openCreate = () => {
    setEditingRule(null);
    setFormData({
      priority: 0,
      domain: '',
      scenario: '',
      targetType: 'agent',
      targetId: undefined,
      fallback: 'default_agent',
      status: 'active',
      description: '',
    });
    setDialogOpen(true);
  };

  const openEdit = (rule: DispatchRule) => {
    setEditingRule(rule);
    setFormData({
      priority: rule.priority,
      domain: rule.domain,
      scenario: rule.scenario,
      targetType: rule.targetType,
      targetId: rule.targetId,
      fallback: rule.fallback || 'default_agent',
      status: rule.status || 'active',
      description: rule.description,
    });
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!formData.targetType || !formData.targetId) {
      toast.error('请填写目标类型和目标 ID');
      return;
    }
    setSaving(true);
    try {
      if (editingRule) {
        await updateDispatchRule(editingRule.id!, formData);
        toast.success('路由规则已更新');
      } else {
        await createDispatchRule(formData);
        toast.success('路由规则已创建');
      }
      setDialogOpen(false);
      loadRules();
    } catch (err: any) {
      toast.error(err?.msg || '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    try {
      await deleteDispatchRule(deleteId);
      toast.success('路由规则已删除');
      setDeleteId(null);
      loadRules();
    } catch (err: any) {
      toast.error(err?.msg || '删除失败');
    }
  };

  const totalPages = Math.ceil(total / pageSize);

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      className="space-y-6"
    >
      {/* 页面标题 */}
      <motion.div variants={itemVariants}>
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">路由规则</h1>
            <p className="text-sm text-muted-foreground mt-1">
              管理智能路由规则，按优先级匹配用户意图并路由到对应的专家或团队
            </p>
          </div>
          <Button onClick={openCreate}>
            <PlusIcon className="w-4 h-4 mr-2" />
            新建规则
          </Button>
        </div>
      </motion.div>

      {/* 搜索和过滤 */}
      <motion.div variants={itemVariants} className="flex items-center gap-3">
        <div className="relative flex-1 max-w-xs">
          <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="按领域搜索..."
            value={searchDomain}
            onChange={(e) => { setSearchDomain(e.target.value); setPage(1); }}
            className="pl-9"
          />
        </div>
        <Select
          value={searchStatus}
          onValueChange={(v) => { setSearchStatus(v === 'all' ? '' : v); setPage(1); }}
        >
          <SelectTrigger className="w-[140px]">
            <SelectValue placeholder="全部状态" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">全部状态</SelectItem>
            <SelectItem value="active">启用</SelectItem>
            <SelectItem value="inactive">停用</SelectItem>
          </SelectContent>
        </Select>
        <Button variant="outline" size="icon" onClick={loadRules}>
          <RefreshCwIcon className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </Button>
      </motion.div>

      {/* 规则列表 */}
      <motion.div variants={itemVariants}>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-medium">
              规则列表
              <span className="text-sm text-muted-foreground ml-2">({total})</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-16">优先级</TableHead>
                  <TableHead>领域</TableHead>
                  <TableHead>场景</TableHead>
                  <TableHead>目标类型</TableHead>
                  <TableHead>目标 ID</TableHead>
                  <TableHead>降级策略</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead className="w-20">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                      加载中...
                    </TableCell>
                  </TableRow>
                ) : rules.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                      暂无路由规则
                    </TableCell>
                  </TableRow>
                ) : (
                  rules.map((rule) => (
                    <TableRow key={rule.id}>
                      <TableCell className="font-medium">{rule.priority}</TableCell>
                      <TableCell>{rule.domain || '-'}</TableCell>
                      <TableCell>{rule.scenario || '-'}</TableCell>
                      <TableCell>
                        <Badge variant="outline">{targetTypeLabel[rule.targetType] || rule.targetType}</Badge>
                      </TableCell>
                      <TableCell>{rule.targetId}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {rule.fallback === 'reroute' ? '重新路由' : '默认 Agent'}
                      </TableCell>
                      <TableCell>
                        <Badge variant={statusBadge[rule.status || 'active']?.variant}>
                          {statusBadge[rule.status || 'active']?.label || rule.status}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8">
                              <MoreHorizontalIcon className="w-4 h-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-36">
                            <DropdownMenuItem onClick={() => openEdit(rule)}>
                              <Edit3Icon className="w-3.5 h-3.5 mr-2" />
                              编辑
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              className="text-destructive"
                              onClick={() => setDeleteId(rule.id!)}
                            >
                              <Trash2Icon className="w-3.5 h-3.5 mr-2" />
                              删除
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </CardContent>
          {/* 分页 */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between px-6 py-3 border-t">
              <span className="text-sm text-muted-foreground">
                共 {total} 条，第 {page}/{totalPages} 页
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  上一页
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  下一页
                </Button>
              </div>
            </div>
          )}
        </Card>
      </motion.div>

      {/* 创建/编辑对话框 */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>{editingRule ? '编辑路由规则' : '新建路由规则'}</DialogTitle>
            <DialogDescription>
              配置路由匹配条件和目标
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>优先级</Label>
                <Input
                  type="number"
                  value={formData.priority ?? 0}
                  onChange={(e) => setFormData({ ...formData, priority: parseInt(e.target.value) || 0 })}
                />
                <p className="text-xs text-muted-foreground">数字越大优先级越高</p>
              </div>
              <div className="space-y-2">
                <Label>状态</Label>
                <Select
                  value={formData.status || 'active'}
                  onValueChange={(v) => setFormData({ ...formData, status: v })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">启用</SelectItem>
                    <SelectItem value="inactive">停用</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>领域</Label>
                <Input
                  value={formData.domain || ''}
                  onChange={(e) => setFormData({ ...formData, domain: e.target.value })}
                  placeholder="如: data_analysis"
                />
              </div>
              <div className="space-y-2">
                <Label>场景</Label>
                <Input
                  value={formData.scenario || ''}
                  onChange={(e) => setFormData({ ...formData, scenario: e.target.value })}
                  placeholder="如: query_report"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>目标类型</Label>
                <Select
                  value={formData.targetType || 'agent'}
                  onValueChange={(v: 'agent' | 'team') => setFormData({ ...formData, targetType: v })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="agent">专家</SelectItem>
                    <SelectItem value="team">团队</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>目标 ID</Label>
                <Input
                  type="number"
                  value={formData.targetId ?? ''}
                  onChange={(e) => setFormData({ ...formData, targetId: parseInt(e.target.value) || undefined })}
                  placeholder="专家或团队的 ID"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label>降级策略</Label>
              <Select
                value={formData.fallback || 'default_agent'}
                onValueChange={(v) => setFormData({ ...formData, fallback: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="default_agent">默认 Agent（小莱）</SelectItem>
                  <SelectItem value="reroute">重新路由</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>描述</Label>
              <Textarea
                value={formData.description || ''}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="规则说明..."
                rows={2}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>取消</Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving ? '保存中...' : (editingRule ? '更新' : '创建')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 删除确认对话框 */}
      <Dialog open={deleteId !== null} onOpenChange={() => setDeleteId(null)}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>确认删除</DialogTitle>
            <DialogDescription>
              删除后该路由规则将不再生效，此操作不可撤销。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteId(null)}>取消</Button>
            <Button variant="destructive" onClick={handleDelete}>删除</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}
