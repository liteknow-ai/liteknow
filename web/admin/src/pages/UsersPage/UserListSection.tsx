import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  SearchIcon,
  MoreHorizontalIcon,
  Edit3Icon,
  UserXIcon,
  UserCheckIcon,
  Trash2Icon,
  ChevronLeftIcon,
  ChevronRightIcon,
  FilterIcon,
  KeyIcon,
} from 'lucide-react';
import { useTranslation } from '@/hooks/use-translation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { User, getUsers, updateUser, updateUserStatus, deleteUser, resetPassword, getAllRoles } from '@/api/auth';
import type { Role } from '@/api/auth';
import { showConfirm } from '@/lib/confirm';
import { toast } from 'sonner';

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.05,
      delayChildren: 0.1,
    },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 10 },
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

const getRoleBadge = (roleCode: string | undefined, roleName: string | undefined, t: (key: string) => string) => {
  const code = roleCode || '';
  const name = roleName || '普通用户';
  
  switch (code) {
    case 'super_admin':
      return (
        <Badge variant="default" className="bg-primary hover:bg-primary">
          {name}
        </Badge>
      );
    case 'admin':
      return (
        <Badge variant="secondary" className="bg-warning/20 text-warning hover:bg-warning/20">
          {name}
        </Badge>
      );
    default:
      return (
        <Badge variant="outline" className="text-muted-foreground">
          {name}
        </Badge>
      );
  }
};

const getStatusBadge = (status: number | undefined, t: (key: string) => string) => {
  const statusVal = status || 0;
  
  switch (statusVal) {
    case 1:
      return (
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-success" />
          <span className="text-sm text-success">{t('users.statusActive') || '正常'}</span>
        </div>
      );
    case 0:
      return (
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-muted-foreground" />
          <span className="text-sm text-muted-foreground">{t('users.statusDisabled') || '已禁用'}</span>
        </div>
      );
    default:
      return (
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-muted-foreground" />
          <span className="text-sm text-muted-foreground">{t('users.statusUnknown') || '未知'}</span>
        </div>
      );
  }
};

const formatDate = (dateString?: string, t?: (key: string) => string): string => {
  if (!dateString) return '-';
  const date = new Date(dateString);
  const now = new Date();
  const diff = now.getTime() - date.getTime();
  const days = Math.floor(diff / 86400000);

  if (days === 0) {
    return `${t('common.today') || '今天'} ${date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`;
  } else if (days === 1) {
    return t('common.yesterday') || '昨天';
  } else if (days < 7) {
    return `${days} ${t('common.daysAgo') || '天前'}`;
  } else {
    return date.toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' });
  }
};

const getInitials = (name: string): string => {
  return name.slice(0, 2).toUpperCase();
};

const getAvatarColor = (name: string): string => {
  const colors = [
    'bg-blue-500',
    'bg-green-500',
    'bg-purple-500',
    'bg-orange-500',
    'bg-pink-500',
    'bg-teal-500',
  ];
  const index = name.charCodeAt(0) % colors.length;
  return colors[index];
};

interface UserListSectionProps {
  refreshKey?: number;
}

export default function UserListSection({ refreshKey = 0 }: UserListSectionProps) {
  const { t } = useTranslation();
  const [users, setUsers] = useState<User[]>([]);
  const [filteredUsers, setFilteredUsers] = useState<User[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const pageSize = 5;

  // Edit dialog state
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editUsername, setEditUsername] = useState('');
  const [editNickname, setEditNickname] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editRoleId, setEditRoleId] = useState('');
  const [editRoles, setEditRoles] = useState<Role[]>([]);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Reset password dialog state
  const [resetPwdDialogOpen, setResetPwdDialogOpen] = useState(false);
  const [resettingUser, setResettingUser] = useState<User | null>(null);
  const [isResetting, setIsResetting] = useState(false);

  useEffect(() => {
    fetchUsers();
  }, [refreshKey]);

  const fetchUsers = async () => {
    setLoading(true);
    try {
      const userList = await getUsers(1, 100);
      if (userList) {
        setUsers(userList);
        setFilteredUsers(userList);
      }
    } catch (error) {
      console.error('Failed to fetch users:', error);
      toast.error('获取用户列表失败', {
        description: '请检查网络连接或稍后重试',
      });
    } finally {
      setLoading(false);
    }
  };

  const loadEditRoles = async () => {
    try {
      const roleList = await getAllRoles();
      setEditRoles(roleList.filter((r) => r.status === 1));
    } catch (error) {
      console.error('Failed to load roles:', error);
    }
  };

  const handleEdit = (user: User) => {
    loadEditRoles();
    setEditingUser(user);
    setEditUsername(user.username);
    setEditNickname(user.nickname || '');
    setEditEmail(user.email || '');
    setEditPhone(user.phone || '');
    setEditRoleId(user.roleId || '');
    setIsEditDialogOpen(true);
  };

  const handleSaveEdit = async () => {
    if (!editingUser) return;
    setIsSavingEdit(true);
    try {
      await updateUser(editingUser.id, {
        username: editUsername.trim(),
        nickname: editNickname.trim(),
        email: editEmail.trim(),
        phone: editPhone.trim() || undefined,
        roleId: editRoleId || undefined,
      });
      toast.success('更新成功', {
        description: '用户信息已更新',
      });
      setIsEditDialogOpen(false);
      fetchUsers();
    } catch (error: any) {
      const message = error.response?.data?.message || error.message || '更新失败';
      toast.error(message);
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleResetPassword = async () => {
    if (!resettingUser) return;
    setIsResetting(true);
    try {
      await resetPassword(resettingUser.id, 'Lite123456');
      toast.success('密码已重置为 Lite123456', {
        description: '用户下次登录时需修改密码',
      });
      setResetPwdDialogOpen(false);
    } catch (error: any) {
      const message = error.response?.data?.message || error.message || '重置密码失败';
      toast.error(message);
    } finally {
      setIsResetting(false);
    }
  };

  useEffect(() => {
    let result = users;

    if (searchQuery) {
      result = result.filter(
        (user) =>
          user.username.toLowerCase().includes(searchQuery.toLowerCase()) ||
          user.email?.toLowerCase().includes(searchQuery.toLowerCase()) ||
          user.nickname?.toLowerCase().includes(searchQuery.toLowerCase())
      );
    }

    if (roleFilter && roleFilter !== 'all') {
      result = result.filter((user) => user.roleCode === roleFilter);
    }

    if (statusFilter && statusFilter !== 'all') {
      const statusVal = statusFilter === 'active' ? 1 : 0;
      result = result.filter((user) => user.status === statusVal);
    }

    setFilteredUsers(result);
    setCurrentPage(1);
  }, [searchQuery, roleFilter, statusFilter, users]);

  const totalPages = Math.ceil(filteredUsers.length / pageSize);
  const paginatedUsers = filteredUsers.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  const handleToggleStatus = async (userId: string) => {
    const user = users.find((u) => u.id === userId);
    if (!user) return;

    const newStatus = user.status === 1 ? 0 : 1;
    
    try {
      await updateUserStatus(userId, newStatus);
      const updated = users.map((u) =>
        u.id === userId ? { ...u, status: newStatus as 0 | 1 } : u
      );
      setUsers(updated);
      toast.success('状态更新成功', {
        description: `用户已${newStatus === 1 ? '启用' : '禁用'}`,
      });
    } catch (error) {
      console.error('Failed to update user status:', error);
      toast.error('更新状态失败', {
          description: '请稍后重试',
        });
    }
  };

  const handleDelete = async (userId: string) => {
    if (await showConfirm(t('users.confirmDelete') || '确定要删除该用户吗？此操作不可恢复。')) {
      try {
        await deleteUser(userId);
        const updated = users.filter((user) => user.id !== userId);
        setUsers(updated);
        toast.success('删除成功', {
        description: '用户已删除',
      });
    } catch (error) {
        console.error('Failed to delete user:', error);
        toast.error('删除失败', {
          description: '请稍后重试',
        });
      }
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-32">
        <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <section className="w-full space-y-6">
      <motion.div variants={containerVariants} initial="hidden" animate="visible">
        {/* 筛选栏 */}
        <motion.div variants={itemVariants}>
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder={t('users.searchPlaceholder') || '搜索用户名、昵称或邮箱...'}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 h-10"
              />
            </div>
            <div className="flex gap-2">
              <Select value={roleFilter} onValueChange={setRoleFilter}>
                <SelectTrigger className="w-[140px] h-10">
                  <FilterIcon className="w-4 h-4 mr-2" />
                  <SelectValue placeholder={t('users.roleFilter') || '角色筛选'} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t('users.allRoles') || '全部角色'}</SelectItem>
                  <SelectItem value="super_admin">超级管理员</SelectItem>
                  <SelectItem value="admin">管理员</SelectItem>
                  <SelectItem value="user">普通用户</SelectItem>
                  <SelectItem value="read_only">只读用户</SelectItem>
                </SelectContent>
              </Select>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-[140px] h-10">
                  <SelectValue placeholder={t('users.statusFilter') || '状态筛选'} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t('users.allStatuses') || '全部状态'}</SelectItem>
                  <SelectItem value="active">{t('users.statusActive') || '正常'}</SelectItem>
                  <SelectItem value="inactive">{t('users.statusDisabled') || '已禁用'}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </motion.div>

        {/* 表格 */}
        <motion.div variants={itemVariants}>
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-[200px]">{t('users.user') || '用户'}</TableHead>
                <TableHead>{t('users.role') || '角色'}</TableHead>
                <TableHead>{t('users.status') || '状态'}</TableHead>
                <TableHead>{t('users.createTime') || '创建时间'}</TableHead>
                <TableHead className="w-[100px]">{t('users.actions') || '操作'}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginatedUsers.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                    {t('users.noUsersFound') || '未找到匹配的用户'}
                  </TableCell>
                </TableRow>
              ) : (
                paginatedUsers.map((user) => (
                  <TableRow key={user.id} className="group">
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <Avatar className={`w-9 h-9 ${getAvatarColor(user.username)}`}>
                          <AvatarFallback className="text-primary-foreground text-sm font-medium">
                            {getInitials(user.nickname || user.username)}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-medium truncate">{user.nickname || user.username}</p>
                            {(user as any).needPwdChange === 1 && (
                              <Badge
                                variant="outline"
                                className="text-warning border-warning/30 bg-warning/5 text-[10px] px-1.5 py-0 h-4"
                              >
                                {t('users.notChangePassword') || '未改密'}
                              </Badge>
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground truncate">{user.email}</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>{getRoleBadge(user.roleCode, user.roleName, t)}</TableCell>
                    <TableCell>{getStatusBadge(user.status, t)}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {formatDate(user.createTime, t)}
                    </TableCell>
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            <MoreHorizontalIcon className="w-4 h-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onClick={() => handleEdit(user)}
                            disabled={user.roleCode === 'super_admin'}
                            className={user.roleCode === 'super_admin' ? 'opacity-50 cursor-not-allowed' : ''}
                          >
                            <Edit3Icon className="w-4 h-4 mr-2" />
                            {t('users.edit') || '编辑'}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => {
                              setResettingUser(user);
                              setResetPwdDialogOpen(true);
                            }}
                            disabled={user.roleCode === 'super_admin'}
                            className={user.roleCode === 'super_admin' ? 'opacity-50 cursor-not-allowed' : ''}
                          >
                            <KeyIcon className="w-4 h-4 mr-2" />
                            重置密码
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => handleToggleStatus(user.id)}>
                            {user.status === 1 ? (
                              <>
                                <UserXIcon className="w-4 h-4 mr-2" />
                                {t('users.disableUser') || '禁用用户'}
                              </>
                            ) : (
                              <>
                                <UserCheckIcon className="w-4 h-4 mr-2" />
                                {t('users.enableUser') || '启用用户'}
                              </>
                            )}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => handleDelete(user.id)}
                            disabled={user.roleCode === 'super_admin'}
                            className={`text-destructive focus:text-destructive ${user.roleCode === 'super_admin' ? 'opacity-50 cursor-not-allowed' : ''}`}
                          >
                            <Trash2Icon className="w-4 h-4 mr-2" />
                            {t('users.delete') || '删除'}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </motion.div>

        {/* 分页 */}
        {filteredUsers.length > 0 && (
          <motion.div variants={itemVariants} className="flex items-center justify-between pt-2">
            <p className="text-sm text-muted-foreground">
              {t('users.paginationInfo', { count: filteredUsers.length, page: currentPage, total: totalPages }) || `共 ${filteredUsers.length} 位用户，第 ${currentPage} / ${totalPages} 页`}
            </p>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-border text-muted-foreground hover:bg-muted/50 hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronLeftIcon className="w-4 h-4" />
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                <button
                  key={page}
                  onClick={() => setCurrentPage(page)}
                  className={`inline-flex items-center justify-center w-8 h-8 rounded-lg text-sm font-medium transition-colors ${
                    page === currentPage
                      ? 'bg-primary text-primary-foreground'
                      : 'border border-border text-muted-foreground hover:bg-muted/50 hover:text-foreground'
                  }`}
                >
                  {page}
                </button>
              ))}
              <button
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-border text-muted-foreground hover:bg-muted/50 hover:text-foreground disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronRightIcon className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        )}
      </motion.div>

      {/* Edit Dialog */}
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('users.editUser') || '编辑用户'}</DialogTitle>
            <DialogDescription>{t('users.editUserDesc') || '修改用户基本信息'}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="edit-username">{t('users.username') || '用户名'}</Label>
              <Input
                id="edit-username"
                value={editUsername}
                onChange={(e) => setEditUsername(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-nickname">{t('users.nickname') || '昵称'}</Label>
              <Input
                id="edit-nickname"
                value={editNickname}
                onChange={(e) => setEditNickname(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-email">{t('users.email') || '邮箱'}</Label>
              <Input
                id="edit-email"
                type="email"
                value={editEmail}
                onChange={(e) => setEditEmail(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-phone">{t('users.phone') || '手机号'}</Label>
              <Input
                id="edit-phone"
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>{t('users.rolePermission') || '角色权限'}</Label>
              <Select value={editRoleId} onValueChange={setEditRoleId}>
                <SelectTrigger>
                  <SelectValue placeholder={t('users.selectRole') || '选择角色'} />
                </SelectTrigger>
                <SelectContent>
                  {editRoles.map((role) => (
                    <SelectItem key={role.id} value={role.id}>
                      {role.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsEditDialogOpen(false)} disabled={isSavingEdit}>
              {t('common.cancel') || '取消'}
            </Button>
            <Button onClick={handleSaveEdit} disabled={!editUsername.trim() || isSavingEdit}>
              {isSavingEdit ? (t('common.saving') || '保存中...') : (t('common.save') || '保存')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reset Password Dialog */}
      <Dialog open={resetPwdDialogOpen} onOpenChange={setResetPwdDialogOpen}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>确认重置密码</DialogTitle>
            <DialogDescription>
              该操作将重置用户 <strong>{resettingUser?.nickname || resettingUser?.username}</strong> 的密码。
            </DialogDescription>
          </DialogHeader>
          <div className="py-4 space-y-3">
            <div className="p-3 rounded-lg bg-warning/10 border border-warning/30">
              <p className="text-sm text-warning font-medium">重置信息</p>
              <p className="text-sm text-warning/80 mt-1">
                新密码：<code className="px-2 py-0.5 rounded bg-warning/20 font-mono">Lite123456</code>
              </p>
              <p className="text-sm text-warning/80 mt-1">
                重置后用户首次登录时需修改密码
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResetPwdDialogOpen(false)} disabled={isResetting}>
              取消
            </Button>
            <Button variant="default" onClick={handleResetPassword} disabled={isResetting}>
              {isResetting ? '重置中...' : '确认重置'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}