import React, { useState, useEffect, useMemo } from 'react';
import { motion } from 'framer-motion';
import {
  ShieldIcon,
  UserCogIcon,
  UserIcon,
  PlusIcon,
  CheckIcon,
  Trash2Icon,
  EyeIcon,
  EditIcon,
  SaveIcon,
  ChevronRightIcon,
} from 'lucide-react';
import { useTranslation } from '@/hooks/use-translation';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { toast } from 'sonner';
import {
  getAllRoles,
  getRolePermissions,
  assignPermissions,
  createRole,
  updateRole,
  deleteRole,
  getAllPermissions,
  Role,
  Permission,
} from '@/api/auth';

// 角色图标和颜色映射
const getRoleStyle = (roleCode: string) => {
  switch (roleCode) {
    case 'super_admin':
      return { icon: ShieldIcon, color: 'bg-destructive/10 text-destructive', badge: 'destructive' };
    case 'admin':
      return { icon: UserCogIcon, color: 'bg-warning/10 text-warning', badge: 'warning' };
    case 'user':
      return { icon: UserIcon, color: 'bg-muted text-muted-foreground', badge: 'outline' };
    case 'read_only':
      return { icon: EyeIcon, color: 'bg-primary/10 text-primary', badge: 'secondary' };
    default:
      return { icon: UserIcon, color: 'bg-muted text-muted-foreground', badge: 'outline' };
  }
};

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.1, delayChildren: 0.1 },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { type: 'spring', stiffness: 100, damping: 15 },
  },
};

export default function RoleConfigSection() {
  const { t } = useTranslation();

  // 内置角色（最高权限，不可修改权限、不可删除）
  const isProtectedRole = (roleCode?: string) => roleCode === 'super_admin' || roleCode === 'admin';

  const [roles, setRoles] = useState<Role[]>([]);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingPerms, setLoadingPerms] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selectedRole, setSelectedRole] = useState<Role | null>(null);
  const [rolePermissions, setRolePermissions] = useState<Record<string, string[]>>({});
  const [editedPermissions, setEditedPermissions] = useState<string[]>([]);

  // 权限树展开/折叠状态
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set());

  // 构建权限树
  interface TreeNode {
    permission: Permission;
    children: TreeNode[];
  }

  const permissionTree = useMemo(() => {
    const childMap = new Map<string, Permission[]>();
    for (const p of permissions) {
      const parentKey = (p.parentId && p.parentId !== '0') ? String(p.parentId) : 'root';
      if (!childMap.has(parentKey)) childMap.set(parentKey, []);
      childMap.get(parentKey)!.push(p);
    }
    for (const [, children] of childMap) {
      children.sort((a, b) => a.sortOrder - b.sortOrder);
    }
    function toTree(parentKey: string): TreeNode[] {
      return (childMap.get(parentKey) || []).map((p) => ({
        permission: p,
        children: toTree(p.id),
      }));
    }
    return toTree('root');
  }, [permissions]);

  // 收集节点及所有子孙节点的 ID
  const collectNodeIds = (node: TreeNode): string[] => {
    return [node.permission.id, ...node.children.flatMap(collectNodeIds)];
  };

  // 切换树节点（级联子节点）
  const handleTreeToggle = (node: TreeNode) => {
    if (!selectedRole || isProtectedRole(selectedRole.code)) return;
    const ids = collectNodeIds(node);
    const allChecked = ids.every((id) => editedPermissions.includes(id));
    if (allChecked) {
      setEditedPermissions(editedPermissions.filter((id) => !ids.includes(id)));
    } else {
      const existing = editedPermissions.filter((id) => !ids.includes(id));
      setEditedPermissions([...existing, ...ids]);
    }
  };

  // 判断节点是否全选
  const isNodeAllChecked = (node: TreeNode): boolean => {
    const ids = collectNodeIds(node);
    return ids.every((id) => editedPermissions.includes(id));
  };

  // 判断节点是否有部分子项选中
  const isNodePartiallyChecked = (node: TreeNode): boolean => {
    const ids = collectNodeIds(node);
    const checkedCount = ids.filter((id) => editedPermissions.includes(id)).length;
    return checkedCount > 0 && checkedCount < ids.length;
  };

  // 内置角色：自动全选所有权限，禁用修改
  useEffect(() => {
    if (isProtectedRole(selectedRole?.code) && permissions.length > 0) {
      setEditedPermissions(permissions.map((p) => p.id));
    }
  }, [selectedRole, permissions]);

  // 切换展开/折叠
  const toggleExpand = (id: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // 递归渲染树节点
  const renderTreeNode = (node: TreeNode, depth: number) => {
    const isProtected = isProtectedRole(selectedRole?.code);
    const hasChildren = node.children.length > 0;
    const isExpanded = expandedKeys.has(node.permission.id);
    const allChecked = hasChildren && isNodeAllChecked(node);
    const partialChecked = hasChildren && isNodePartiallyChecked(node);
    const isChecked = editedPermissions.includes(node.permission.id);

    return (
      <div key={node.permission.id}>
        <div
          className="flex items-center gap-1.5 px-2 py-1.5 rounded-md hover:bg-muted/40 transition-colors group"
          style={{ paddingLeft: `${depth * 28 + 8}px` }}
        >
          {/* 展开/折叠按钮 */}
          {hasChildren ? (
            <button
              type="button"
              onClick={() => toggleExpand(node.permission.id)}
              className="w-5 h-5 flex items-center justify-center rounded hover:bg-muted/60 shrink-0"
            >
              <ChevronRightIcon
                className={`w-4 h-4 text-muted-foreground transition-transform duration-150 ${
                  isExpanded ? 'rotate-90' : ''
                }`}
              />
            </button>
          ) : (
            <span className="w-5 h-5 shrink-0" />
          )}

          {/* 复选框 */}
          <Checkbox
            checked={
              hasChildren
                ? allChecked
                  ? true
                  : partialChecked
                    ? 'indeterminate'
                    : false
                : isChecked
            }
            onCheckedChange={() => {
              if (hasChildren) {
                handleTreeToggle(node);
              } else {
                handlePermissionToggle(node.permission.id);
              }
            }}
            disabled={isProtected}
            className="shrink-0"
          />

          {/* 权限名称 */}
          <div className="min-w-0 flex-1">
            <span
              className={`text-sm truncate ${
                hasChildren ? 'font-semibold text-foreground' : 'text-muted-foreground'
              }`}
            >
              {node.permission.name}
            </span>
            {node.permission.code && (
              <span className="ml-2 text-[10px] text-muted-foreground/40 font-mono">
                {node.permission.code}
              </span>
            )}
          </div>

          {/* 子项计数（仅父节点） */}
          {hasChildren && (
            <span className="text-[11px] text-muted-foreground/50 tabular-nums shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
              {collectNodeIds(node).filter((id) => editedPermissions.includes(id)).length - 1}
              /{node.children.length}
            </span>
          )}
        </div>

        {/* 子节点 */}
        {hasChildren && isExpanded && (
          <div>{node.children.map((child) => renderTreeNode(child, depth + 1))}</div>
        )}
      </div>
    );
  };

  // 创建/编辑角色对话框
  const [roleDialogOpen, setRoleDialogOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<Role | null>(null);
  const [roleForm, setRoleForm] = useState({ name: '', code: '', description: '' });

  // 删除确认对话框
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deletingRole, setDeletingRole] = useState<Role | null>(null);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    setLoading(true);
    try {
      // 获取角色列表和权限列表（权限树）
      const [rolesData, permsData] = await Promise.all([
        getAllRoles(),
        getAllPermissions(),
      ]);
      setRoles(rolesData);
      setPermissions(permsData);

      // 默认选中第一个角色（权限懒加载，由 handleRoleSelect 触发）
      if (rolesData.length > 0) {
        await handleRoleSelect(rolesData[0]);
      }
    } catch (error) {
      console.error('Failed to fetch data:', error);
      toast.error(t('role.fetchFailed') || '获取数据失败');
    } finally {
      setLoading(false);
    }
  };

  const loadRolePermissions = async (role: Role): Promise<string[]> => {
    // 已缓存，直接返回
    if (rolePermissions[role.id]) {
      return rolePermissions[role.id];
    }
    setLoadingPerms(true);
    try {
      const perms = await getRolePermissions(role.id);
      const ids = perms.map((p) => p.id);
      setRolePermissions((prev) => ({ ...prev, [role.id]: ids }));
      return ids;
    } catch (e) {
      console.error('Failed to load role permissions:', e);
      setRolePermissions((prev) => ({ ...prev, [role.id]: [] }));
      return [];
    } finally {
      setLoadingPerms(false);
    }
  };

  const handleRoleSelect = async (role: Role) => {
    setSelectedRole(role);
    const ids = await loadRolePermissions(role);
    setEditedPermissions([...ids]);
  };

  const handlePermissionToggle = (permissionId: string) => {
    if (!selectedRole) return;

    const hasPermission = editedPermissions.includes(permissionId);
    if (hasPermission) {
      setEditedPermissions(editedPermissions.filter(p => p !== permissionId));
    } else {
      setEditedPermissions([...editedPermissions, permissionId]);
    }
  };

  const handleSavePermissions = async () => {
    if (!selectedRole) return;

    setSaving(true);
    try {
      await assignPermissions(selectedRole.id, editedPermissions);
      setRolePermissions({ ...rolePermissions, [selectedRole.id]: editedPermissions });
      toast.success(t('role.permissionsSaved') || '权限已保存');
    } catch (error) {
      console.error('Failed to save permissions:', error);
      toast.error(t('role.saveFailed') || '保存权限失败');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateRole = () => {
    setEditingRole(null);
    setRoleForm({ name: '', code: '', description: '' });
    setRoleDialogOpen(true);
  };

  const handleEditRole = (role: Role) => {
    setEditingRole(role);
    setRoleForm({
      name: role.name,
      code: role.code,
      description: role.description || '',
    });
    setRoleDialogOpen(true);
  };

  const handleSaveRole = async () => {
    if (!roleForm.name.trim() || !roleForm.code.trim()) {
      toast.error(t('role.nameAndCodeRequired') || '角色名称和代码不能为空');
      return;
    }

    setSaving(true);
    try {
      if (editingRole) {
        await updateRole(editingRole.id, {
          name: roleForm.name,
          code: roleForm.code,
          description: roleForm.description,
        });
        toast.success(t('role.updated') || '角色已更新');
      } else {
        await createRole({
          name: roleForm.name,
          code: roleForm.code,
          description: roleForm.description,
        });
        toast.success(t('role.created') || '角色已创建');
      }
      setRoleDialogOpen(false);
      fetchData();
    } catch (error) {
      console.error('Failed to save role:', error);
      toast.error(t('role.saveFailed') || '保存角色失败');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRole = (role: Role) => {
    setDeletingRole(role);
    setDeleteDialogOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!deletingRole) return;

    setSaving(true);
    try {
      await deleteRole(deletingRole.id);
      toast.success(t('role.deleted') || '角色已删除');
      setDeleteDialogOpen(false);
      setDeletingRole(null);
      fetchData();
    } catch (error) {
      console.error('Failed to delete role:', error);
      toast.error(t('role.deleteFailed') || '删除角色失败');
    } finally {
      setSaving(false);
    }
  };

  const isPermissionChanged = () => {
    if (!selectedRole) return false;
    const original = rolePermissions[selectedRole.id] || [];
    return JSON.stringify(original.sort()) !== JSON.stringify(editedPermissions.sort());
  };

  return (
    <motion.div
      className="w-full space-y-6"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      {/* 角色列表卡片 */}
      <motion.div variants={itemVariants}>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <div className="flex items-center gap-2">
              <div className="p-2 bg-primary/10 rounded-lg">
                <ShieldIcon className="w-5 h-5 text-primary" />
              </div>
              <div>
                <CardTitle className="text-base font-semibold">
                  {t('users.rolePermissionConfig') || '角色权限配置'}
                </CardTitle>
                <CardDescription className="text-xs">
                  {t('users.rolePermissionDesc') || '管理系统角色及其权限'}
                </CardDescription>
              </div>
            </div>
            <Button variant="outline" size="sm" onClick={handleCreateRole} className="gap-1">
              <PlusIcon className="w-4 h-4" />
              {t('role.createRole') || '新建角色'}
            </Button>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* 角色列表 */}
              <div className="lg:col-span-1 space-y-3">
                <h4 className="text-sm font-medium text-muted-foreground mb-3">
                  {t('users.selectRole') || '选择角色'}
                </h4>
                {loading ? (
                  <div className="py-8 flex items-center justify-center">
                    <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                  </div>
                ) : roles.length === 0 ? (
                  <div className="py-8 text-center text-muted-foreground text-sm">
                    {t('role.noRoles') || '暂无角色数据'}
                  </div>
                ) : (
                  roles.map((role) => {
                    const style = getRoleStyle(role.code);
                    const RoleIcon = style.icon;
                    return (
                      <motion.div
                        key={role.id}
                        whileHover={{ scale: 1.01 }}
                        whileTap={{ scale: 0.99 }}
                        className={`p-4 rounded-lg border cursor-pointer transition-all ${
                          selectedRole?.id === role.id
                            ? 'border-primary bg-primary/5'
                            : 'border-border hover:border-primary/50 hover:bg-accent/50'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div
                            className="flex items-center gap-3 flex-1"
                            onClick={() => handleRoleSelect(role)}
                          >
                            <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${style.color}`}>
                              <RoleIcon className="w-5 h-5" />
                            </div>
                            <div>
                              <p className="font-medium text-sm">{role.name}</p>
                              <p className="text-xs text-muted-foreground">{role.code}</p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            {selectedRole?.id === role.id && (
                              <CheckIcon className="w-5 h-5 text-primary" />
                            )}
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6 opacity-0 group-hover:opacity-100"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleEditRole(role);
                              }}
                            >
                              <EditIcon className="w-3.5 h-3.5" />
                            </Button>
                            {!isProtectedRole(role.code) && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-6 w-6 text-destructive opacity-0 group-hover:opacity-100"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeleteRole(role);
                                }}
                              >
                                <Trash2Icon className="w-3.5 h-3.5" />
                              </Button>
                            )}
                          </div>
                        </div>
                        <p className="text-xs text-muted-foreground mt-2" onClick={() => handleRoleSelect(role)}>
                          {role.description || '-'}
                        </p>
                      </motion.div>
                    );
                  })
                )}
              </div>

              {/* 权限矩阵 */}
              <div className="lg:col-span-2">
                {!selectedRole ? (
                  <div className="py-12 flex flex-col items-center justify-center text-muted-foreground">
                    <ShieldIcon className="w-12 h-12 mb-3 opacity-50" />
                    <p className="text-sm">{t('role.selectRoleFirst') || '请先选择一个角色'}</p>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between mb-4">
                      <h4 className="text-sm font-medium">
                        {selectedRole.name} {t('users.permissionsOf') || '的权限'}
                        <Badge variant="secondary" className="ml-2">
                          {editedPermissions.length} 项操作
                        </Badge>
                      </h4>
                      {isPermissionChanged() && (
                        <Button
                          variant="default"
                          size="sm"
                          onClick={handleSavePermissions}
                          disabled={saving}
                          className="gap-1"
                        >
                          <SaveIcon className="w-4 h-4" />
                          {saving ? (t('common.saving') || '保存中...') : (t('common.save') || '保存')}
                        </Button>
                      )}
                    </div>

                    <div className="border rounded-lg p-2">
                      {loadingPerms ? (
                        <div className="py-12 flex items-center justify-center">
                          <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                        </div>
                      ) : permissionTree.length === 0 ? (
                        <div className="py-12 text-center text-muted-foreground text-sm">
                          {t('permission.noPermissions') || '暂无权限数据'}
                        </div>
                      ) : (
                        permissionTree.map((node) => renderTreeNode(node, 0))
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* 创建/编辑角色对话框 */}
      <Dialog open={roleDialogOpen} onOpenChange={setRoleDialogOpen}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>
              {editingRole ? (t('role.editRole') || '编辑角色') : (t('role.createRole') || '新建角色')}
            </DialogTitle>
            <DialogDescription>
              {editingRole ? (t('role.editRoleDesc') || '修改角色信息') : (t('role.createRoleDesc') || '创建新的系统角色')}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="roleName">{t('role.name') || '角色名称'}</Label>
              <Input
                id="roleName"
                value={roleForm.name}
                onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })}
                placeholder={t('role.namePlaceholder') || '例如：运营人员'}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="roleCode">{t('role.code') || '角色代码'}</Label>
              <Input
                id="roleCode"
                value={roleForm.code}
                onChange={(e) => setRoleForm({ ...roleForm, code: e.target.value })}
                placeholder={t('role.codePlaceholder') || '例如：operator'}
                disabled={isProtectedRole(editingRole?.code)}
              />
              <p className="text-xs text-muted-foreground">
                {t('role.codeHint') || '角色代码用于系统识别，建议使用英文'}
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="roleDesc">{t('role.description') || '描述'}</Label>
              <Textarea
                id="roleDesc"
                value={roleForm.description}
                onChange={(e) => setRoleForm({ ...roleForm, description: e.target.value })}
                placeholder={t('role.descPlaceholder') || '简要描述角色的职责和权限范围'}
                rows={3}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRoleDialogOpen(false)}>
              {t('common.cancel') || '取消'}
            </Button>
            <Button onClick={handleSaveRole} disabled={saving}>
              {saving ? (t('common.saving') || '保存中...') : (t('common.save') || '保存')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 删除确认对话框 */}
      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle className="text-destructive">
              {t('role.confirmDelete') || '确认删除'}
            </DialogTitle>
            <DialogDescription>
              {t('role.deleteWarning') || '删除角色后，拥有该角色的用户将失去相应权限。此操作不可恢复。'}
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <p className="text-sm">
              {t('role.deleteConfirmText') || '确定要删除角色'}: <strong>{deletingRole?.name}</strong>？
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteDialogOpen(false)}>
              {t('common.cancel') || '取消'}
            </Button>
            <Button variant="destructive" onClick={handleConfirmDelete} disabled={saving}>
              {saving ? (t('common.deleting') || '删除中...') : (t('common.delete') || '删除')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}