import React, { useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import { UsersIcon, ShieldIcon, UserPlusIcon } from 'lucide-react';
import { useTranslation } from '@/hooks/use-translation';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PageHeader } from '@/components/shared';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import UserListSection from './UserListSection';
import RoleConfigSection from './RoleConfigSection';
import { createUser, getAllRoles } from '@/api/auth';
import type { Role } from '@/api/auth';
import { toast } from 'sonner';

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.1,
      delayChildren: 0.1,
    },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      type: 'spring',
      stiffness: 100,
      damping: 15,
    },
  },
};

export default function UsersPage() {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState('users');
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [isCreating, setIsCreating] = useState(false);

  // Create user form fields
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newConfirmPassword, setNewConfirmPassword] = useState('');
  const [newNickname, setNewNickname] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newRoleId, setNewRoleId] = useState('');
  const [roles, setRoles] = useState<Role[]>([]);

  // Refresh trigger for user list
  const [refreshKey, setRefreshKey] = useState(0);

  const loadRoles = useCallback(async () => {
    try {
      const roleList = await getAllRoles();
      setRoles(roleList.filter((r) => r.status === 1));
    } catch (error) {
      console.error('Failed to load roles:', error);
    }
  }, []);

  const handleOpenDialog = useCallback(() => {
    loadRoles();
    setNewUsername('');
    setNewPassword('');
    setNewConfirmPassword('');
    setNewNickname('');
    setNewEmail('');
    setNewPhone('');
    setNewRoleId('');
    setIsCreateDialogOpen(true);
  }, [loadRoles]);

  const canCreate =
    newUsername.trim().length > 0 &&
    newPassword.length >= 6 &&
    newPassword === newConfirmPassword;

  const passwordMismatch =
    newConfirmPassword.length > 0 && newPassword !== newConfirmPassword;

  const handleCreate = useCallback(async () => {
    if (!canCreate) return;
    setIsCreating(true);
    try {
      await createUser({
        username: newUsername.trim(),
        nickname: newNickname.trim() || newUsername.trim(),
        password: newPassword,
        email: newEmail.trim(),
        phone: newPhone.trim() || undefined,
        roleId: newRoleId || undefined,
        status: 1,
      });
      toast.success(t('users.createSuccess') || '用户创建成功', {
        description: t('users.createSuccessDesc') || '用户可使用账号和初始密码登录',
      });
      setIsCreateDialogOpen(false);
      setRefreshKey((k) => k + 1);
    } catch (error: any) {
      const message =
        error.response?.data?.message || error.message || (t('users.createFailed') || '创建用户失败');
      toast.error(message);
    } finally {
      setIsCreating(false);
    }
  }, [canCreate, newUsername, newNickname, newPassword, newRoleId, t]);

  return (
    <motion.div
      className="w-full space-y-6"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      {/* 页面头部 */}
      <motion.div variants={itemVariants} className="w-full">
        <PageHeader
          title={t('users.title') || '用户管理'}
          description={t('users.description') || '管理企业用户账号和权限配置'}
          icon={<UsersIcon className="w-6 h-6 text-primary-foreground" />}
          actions={
            <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
              <DialogTrigger asChild>
                <Button className="gap-2" onClick={handleOpenDialog}>
                  <UserPlusIcon className="w-4 h-4" />
                  {t('users.createUser') || '创建用户'}
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-md">
                <DialogHeader>
                  <DialogTitle>{t('users.createNewUser') || '创建新用户'}</DialogTitle>
                  <DialogDescription>
                    {t('users.createNewUserDesc') || '创建用户账号，用户首次登录时需要修改密码'}
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4 py-4">
                  <div className="space-y-2">
                    <Label htmlFor="username">
                      {t('users.username') || '用户名'} <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="username"
                      placeholder={t('users.usernamePlaceholder') || '请输入用户名'}
                      value={newUsername}
                      onChange={(e) => setNewUsername(e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="nickname">{t('users.nickname') || '昵称'}</Label>
                    <Input
                      id="nickname"
                      placeholder={t('users.nicknamePlaceholder') || '可选，留空则使用用户名'}
                      value={newNickname}
                      onChange={(e) => setNewNickname(e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="new-email">{t('users.email') || '邮箱'}</Label>
                    <Input
                      id="new-email"
                      type="email"
                      placeholder="user@company.com"
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="new-phone">{t('users.phone') || '手机号'}</Label>
                    <Input
                      id="new-phone"
                      placeholder="13800138000"
                      value={newPhone}
                      onChange={(e) => setNewPhone(e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="password">
                      {t('users.password') || '密码'} <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="password"
                      type="password"
                      placeholder={t('users.passwordPlaceholder') || '请输入初始密码'}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="confirm-password">
                      {t('users.confirmPassword') || '确认密码'} <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="confirm-password"
                      type="password"
                      placeholder={t('users.confirmPasswordPlaceholder') || '请再次输入密码'}
                      value={newConfirmPassword}
                      onChange={(e) => setNewConfirmPassword(e.target.value)}
                    />
                    {passwordMismatch && (
                      <p className="text-sm text-destructive">
                        {t('users.passwordMismatch') || '两次输入的密码不一致'}
                      </p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label>{t('users.rolePermission') || '角色权限'}</Label>
                    <Select value={newRoleId} onValueChange={setNewRoleId}>
                      <SelectTrigger>
                        <SelectValue placeholder={t('users.selectRole') || '选择角色'} />
                      </SelectTrigger>
                      <SelectContent>
                        {roles.map((role) => (
                          <SelectItem key={role.id} value={role.id}>
                            {role.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <DialogFooter>
                  <Button
                    variant="outline"
                    onClick={() => setIsCreateDialogOpen(false)}
                    disabled={isCreating}
                  >
                    {t('common.cancel') || '取消'}
                  </Button>
                  <Button onClick={handleCreate} disabled={!canCreate || isCreating}>
                    {isCreating
                      ? t('common.creating') || '创建中...'
                      : t('users.confirmCreate') || '创建'}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          }
        />
      </motion.div>

      {/* 标签页 */}
      <motion.div variants={itemVariants}>
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="grid w-full max-w-md grid-cols-2">
            <TabsTrigger value="users" className="gap-2">
              <UsersIcon className="w-4 h-4" />
              {`${t('users.userList') || '用户列表'} (8)`}
            </TabsTrigger>
            <TabsTrigger value="roles" className="gap-2">
              <ShieldIcon className="w-4 h-4" />
              {t('users.rolePermissionConfig') || '角色权限'}
            </TabsTrigger>
          </TabsList>
          <TabsContent value="users" className="mt-6">
            <UserListSection refreshKey={refreshKey} />
          </TabsContent>
          <TabsContent value="roles" className="mt-6">
            <RoleConfigSection />
          </TabsContent>
        </Tabs>
      </motion.div>
    </motion.div>
  );
}
