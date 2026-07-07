import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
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
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  SearchIcon,
  PlusIcon,
  MoreVerticalIcon,
  EditIcon,
  Trash2Icon,
  BanIcon,
  CheckCircleIcon,
  MailIcon,
  UserIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import SettingsLayout from './SettingsLayout';
import { useTranslation } from '@/hooks/use-translation';

// 模拟用户数据
const mockUsers = [
  {
    id: '1',
    username: '张三',
    email: 'zhangsan@company.com',
    role: 'admin',
    status: 'active',
    avatar: '',
    lastLoginAt: '2024-03-20 14:30:00',
    createdAt: '2024-01-15',
  },
  {
    id: '2',
    username: '李四',
    email: 'lisi@company.com',
    role: 'user',
    status: 'active',
    avatar: '',
    lastLoginAt: '2024-03-19 09:15:00',
    createdAt: '2024-02-01',
  },
  {
    id: '3',
    username: '王五',
    email: 'wangwu@company.com',
    role: 'operator',
    status: 'inactive',
    avatar: '',
    lastLoginAt: '2024-03-10 16:45:00',
    createdAt: '2024-02-15',
  },
  {
    id: '4',
    username: '赵六',
    email: 'zhaoliu@company.com',
    role: 'user',
    status: 'active',
    avatar: '',
    lastLoginAt: '2024-03-18 11:20:00',
    createdAt: '2024-03-01',
  },
  {
    id: '5',
    username: '钱七',
    email: 'qianqi@company.com',
    role: 'user',
    status: 'active',
    avatar: '',
    lastLoginAt: '2024-03-17 08:30:00',
    createdAt: '2024-03-05',
  },
];

const roleColors: Record<string, string> = {
  admin: 'bg-red-100 text-red-700',
  user: 'bg-blue-100 text-blue-700',
  operator: 'bg-green-100 text-green-700',
};

// 角色标签 - 需要传入 t 函数以支持国际化
const getRoleLabels = (t: (key: string, fallback?: string) => string): Record<string, string> => ({
  admin: t('role.admin', '管理员'),
  user: t('role.user', '普通用户'),
  operator: t('role.operator', '运营'),
});

export default function UsersSettingsPage() {
  const { t } = useTranslation();
  const [users, setUsers] = useState(mockUsers);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [isInviteDialogOpen, setIsInviteDialogOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('user');

  const filteredUsers = users.filter((user) => {
    const matchesSearch =
      user.username.toLowerCase().includes(searchQuery.toLowerCase()) ||
      user.email.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesRole = roleFilter === 'all' || user.role === roleFilter;
    return matchesSearch && matchesRole;
  });

  const handleInvite = () => {
    if (!inviteEmail.trim()) {
      toast.error(t('settingsPage.enterEmail') || '请输入邮箱地址');
      return;
    }
    toast.success(t('settingsPage.inviteSent') || `邀请邮件已发送至 ${inviteEmail}`);
    setIsInviteDialogOpen(false);
    setInviteEmail('');
  };

  const handleToggleStatus = (userId: string) => {
    setUsers((prev) =>
      prev.map((user) =>
        user.id === userId
          ? { ...user, status: user.status === 'active' ? 'inactive' : 'active' }
          : user
      )
    );
    toast.success(t('settingsPage.userStatusUpdated') || '用户状态已更新');
  };

  const handleDelete = (userId: string) => {
    setUsers((prev) => prev.filter((user) => user.id !== userId));
    toast.success(t('settingsPage.userDeleted') || '用户已删除');
  };

  return (
    <SettingsLayout>
      {/* 统计卡片 */}
      <div className="grid grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">{t('settingsPage.totalUsers') || '总用户数'}</p>
                <p className="text-2xl font-bold">{users.length}</p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-blue-100 flex items-center justify-center">
                <UserIcon className="w-5 h-5 text-blue-600" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">{t('settingsPage.activeUsers') || '活跃用户数'}</p>
                <p className="text-2xl font-bold">
                  {users.filter((u) => u.status === 'active').length}
                </p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-green-100 flex items-center justify-center">
                <CheckCircleIcon className="w-5 h-5 text-green-600" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">{t('settingsPage.admins') || '管理员'}</p>
                <p className="text-2xl font-bold">
                  {users.filter((u) => u.role === 'admin').length}
                </p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-red-100 flex items-center justify-center">
                <UserIcon className="w-5 h-5 text-red-600" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">{t('settingsPage.todayLogins') || '今日登录'}</p>
                <p className="text-2xl font-bold">3</p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-purple-100 flex items-center justify-center">
                <MailIcon className="w-5 h-5 text-purple-600" />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 用户列表 */}
      <Card>
        <CardHeader className="pb-4">
          <div className="flex items-center justify-between">
            <CardTitle>{t('settingsPage.userList') || '用户列表'}</CardTitle>
            <Button onClick={() => setIsInviteDialogOpen(true)}>
              <PlusIcon className="w-4 h-4 mr-2" />
              {t('settingsPage.inviteUser') || '邀请用户'}
            </Button>
          </div>
          <div className="flex items-center gap-4 mt-4">
            <div className="relative flex-1 max-w-md">
              <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder={t('settingsPage.searchUserOrEmail') || '搜索用户姓名或邮箱'}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9"
              />
            </div>
            <Select value={roleFilter} onValueChange={setRoleFilter}>
              <SelectTrigger className="w-[140px]">
                <SelectValue placeholder={t('settingsPage.allRoles') || '全部角色'} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('settingsPage.allRoles') || '全部角色'}</SelectItem>
                <SelectItem value="admin">{t('role.admin') || '管理员'}</SelectItem>
                <SelectItem value="operator">{t('role.operator') || '运营'}</SelectItem>
                <SelectItem value="user">{t('role.normalUser') || '普通用户'}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          <div className="divide-y divide-border">
            {filteredUsers.map((user) => (
              <div
                key={user.id}
                className="flex items-center justify-between py-4 hover:bg-muted/50 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <Avatar className="w-10 h-10">
                    <AvatarImage src={user.avatar} />
                    <AvatarFallback>{user.username[0]}</AvatarFallback>
                  </Avatar>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{user.username}</span>
                      <Badge
                        variant={user.status === 'active' ? 'default' : 'secondary'}
                        className="text-xs"
                      >
                        {user.status === 'active' ? (t('common.enabled') || '正常') : (t('common.disabled') || '已禁用')}
                      </Badge>
                    </div>
                    <p className="text-sm text-muted-foreground">{user.email}</p>
                  </div>
                </div>
                <div className="flex items-center gap-6">
                  <Badge variant="outline" className={roleColors[user.role]}>
                    {getRoleLabels(t)[user.role]}
                  </Badge>
                  <span className="text-sm text-muted-foreground w-32">
                    {t('settingsPage.lastLogin') || '最后登录'}: {user.lastLoginAt.split(' ')[0]}
                  </span>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon">
                        <MoreVerticalIcon className="w-4 h-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem>
                        <EditIcon className="w-4 h-4 mr-2" />
                        {t('common.edit') || '编辑'}
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => handleToggleStatus(user.id)}>
                        {user.status === 'active' ? (
                          <>
                            <BanIcon className="w-4 h-4 mr-2" />
                            {t('common.disable') || '禁用'}
                          </>
                        ) : (
                          <>
                            <CheckCircleIcon className="w-4 h-4 mr-2" />
                            {t('common.enable') || '启用'}
                          </>
                        )}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        className="text-destructive"
                        onClick={() => handleDelete(user.id)}
                      >
                        <Trash2Icon className="w-4 h-4 mr-2" />
                        {t('common.delete') || '删除'}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* 邀请用户弹窗 */}
      <Dialog open={isInviteDialogOpen} onOpenChange={setIsInviteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('settingsPage.inviteUser') || '邀请用户'}</DialogTitle>
            <DialogDescription>{t('settingsPage.inviteUserDesc') || '发送邮件邀请新用户加入系统'}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">{t('settingsPage.emailAddress') || '邮箱地址'}</label>
              <Input
                placeholder={t('settingsPage.enterEmail') || '请输入邮箱地址'}
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">{t('settingsPage.role') || '角色'}</label>
              <Select value={inviteRole} onValueChange={setInviteRole}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="user">{t('role.normalUser') || '普通用户'}</SelectItem>
                  <SelectItem value="operator">{t('role.operator') || '运营'}</SelectItem>
                  <SelectItem value="admin">{t('role.admin') || '管理员'}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsInviteDialogOpen(false)}>
              {t('common.cancel') || '取消'}
            </Button>
            <Button onClick={handleInvite}>{t('settingsPage.sendInvite') || '发送邀请'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SettingsLayout>
  );
}
