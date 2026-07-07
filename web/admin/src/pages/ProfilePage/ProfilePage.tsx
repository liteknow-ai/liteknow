import React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import {
  UserIcon,
  MailIcon,
  PhoneIcon,
  BuildingIcon,
  BriefcaseIcon,
  CalendarIcon,
  CameraIcon,
  SaveIcon,
  Loader2Icon,
} from 'lucide-react';
import { useTranslation } from '@/hooks/use-translation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';
import { getCurrentUser, updateUser, type User } from '@/api/auth';

// 表单验证 schema
const profileSchema = z.object({
  username: z.string().min(2, '用户名至少2个字符').max(20, '用户名最多20个字符'),
  email: z.string().email('请输入有效的邮箱地址'),
  phone: z.string().regex(/^1[3-9]\d{9}$/, '请输入有效的手机号').optional().or(z.literal('')),
  department: z.string().optional(),
  position: z.string().optional(),
  bio: z.string().max(200, '个人简介最多200字').optional(),
});

type ProfileFormData = z.infer<typeof profileSchema>;

export default function ProfilePage() {
  const { t } = useTranslation();
  const [isEditing, setIsEditing] = React.useState(false);
  const [isLoading, setIsLoading] = React.useState(true);
  const [isSaving, setIsSaving] = React.useState(false);
  const [user, setUser] = React.useState<User | null>(null);

  const form = useForm<ProfileFormData>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      username: '',
      email: '',
      phone: '',
      department: '',
      position: '',
      bio: '',
    },
  });

  // 加载用户信息
  React.useEffect(() => {
    (async () => {
      try {
        const userData = await getCurrentUser();
        setUser(userData);
        form.reset({
          username: userData.username,
          email: userData.email,
          phone: userData.phone || '',
          department: userData.department || '',
          position: userData.position || '',
          bio: userData.bio || '',
        });
      } catch {
        toast.error(t('common.loadFailed') || '加载用户信息失败');
      } finally {
        setIsLoading(false);
      }
    })();
  }, []);

  const onSubmit = async (data: ProfileFormData) => {
    if (!user) return;
    setIsSaving(true);
    try {
      const updated = await updateUser(user.id, data);
      setUser((prev) => prev ? { ...prev, ...updated } : null);
      sessionStorage.setItem('__global_liteknow_user', JSON.stringify({ ...user, ...updated }));
      setIsEditing(false);
      toast.success(t('profile.profileUpdated') || '个人资料已更新');
    } catch {
      toast.error(t('common.saveFailed') || '保存失败');
    } finally {
      setIsSaving(false);
    }
  };

  const handleAvatarChange = () => {
    toast.info(t('profile.avatarUploadDev') || '头像上传功能开发中');
  };

  const formatRole = (roleCode?: string, roleName?: string) => {
    const roleMap: Record<string, { label: string; color: string }> = {
      admin: { label: t('role.admin') || '管理员', color: 'bg-red-50 text-red-600 border-red-200' },
      operator: { label: t('role.operator') || '运营', color: 'bg-blue-50 text-blue-600 border-blue-200' },
      user: { label: t('role.user') || '用户', color: 'bg-green-50 text-green-600 border-green-200' },
    };
    const key = roleCode || '';
    return roleMap[key] || { label: roleName || key || (t('role.user') || '用户'), color: 'bg-gray-50 text-gray-600 border-gray-200' };
  };

  if (isLoading) {
    return (
      <section className="w-full max-w-4xl mx-auto flex items-center justify-center min-h-[400px]">
        <Loader2Icon className="w-6 h-6 animate-spin text-muted-foreground" />
      </section>
    );
  }

  if (!user) {
    return (
      <section className="w-full max-w-4xl mx-auto">
        <div className="text-center py-12 text-muted-foreground">
          {t('common.loadFailed') || '加载用户信息失败'}
        </div>
      </section>
    );
  }

  return (
    <section className="w-full max-w-4xl mx-auto">
      {/* 页面标题 */}
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-foreground">{t('profile.title') || '个人资料'}</h1>
        <p className="text-sm text-muted-foreground mt-1">{t('profile.description') || '管理您的个人信息和账户设置'}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* 左侧：头像和基本信息卡片 */}
        <div className="lg:col-span-1">
          <Card>
            <CardContent className="p-6">
              <div className="flex flex-col items-center">
                {/* 头像 */}
                <div className="relative mb-4">
                  <Avatar className="w-24 h-24">
                    <AvatarImage src={user.avatar} />
                    <AvatarFallback className="text-2xl bg-primary/10 text-primary">
                      {user.username?.[0] || user.nickname?.[0] || 'U'}
                    </AvatarFallback>
                  </Avatar>
                  <button
                    onClick={handleAvatarChange}
                    className="absolute bottom-0 right-0 w-8 h-8 bg-primary text-primary-foreground rounded-full flex items-center justify-center shadow-md hover:bg-primary/90 transition-colors"
                  >
                    <CameraIcon className="w-4 h-4" />
                  </button>
                </div>

                {/* 用户名和角色 */}
                <h2 className="text-lg font-semibold text-foreground">{user.nickname || user.username}</h2>
                <Badge
                  variant="outline"
                  className={`mt-2 ${formatRole(user.roleCode, user.roleName).color}`}
                >
                  {formatRole(user.roleCode, user.roleName).label}
                </Badge>

                <Separator className="my-4 w-full" />

                {/* 账户信息 */}
                <div className="w-full space-y-3 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">{t('profile.userId') || '用户ID'}</span>
                    <span className="font-mono text-xs">{user.id}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">{t('profile.joinDate') || '注册时间'}</span>
                    <span>{user.createTime?.split('T')[0] || user.createTime}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">{t('profile.lastLogin') || '最后登录'}</span>
                    <span className="text-xs">{user.updateTime?.split('T')[0] || user.updateTime}</span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* 右侧：编辑表单 */}
        <div className="lg:col-span-2">
          <Card>
            <CardHeader className="pb-4">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base">{t('profile.basicInfo') || '基本信息'}</CardTitle>
                  <CardDescription className="text-sm mt-1">
                    {t('profile.basicInfoDesc') || '更新您的个人资料和联系方式'}
                  </CardDescription>
                </div>
                {!isEditing && (
                  <Button variant="outline" onClick={() => setIsEditing(true)}>
                    {t('profile.editProfile') || '编辑资料'}
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent>
              <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* 用户名 */}
                    <FormField
                      control={form.control}
                      name="username"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="flex items-center gap-2">
                            <UserIcon className="w-4 h-4 text-muted-foreground" />
                            {t('profile.username') || '用户名'}
                          </FormLabel>
                          <FormControl>
                            <Input
                              {...field}
                              disabled={!isEditing}
                              placeholder={t('profile.usernamePlaceholder') || '请输入用户名'}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    {/* 邮箱 */}
                    <FormField
                      control={form.control}
                      name="email"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="flex items-center gap-2">
                            <MailIcon className="w-4 h-4 text-muted-foreground" />
                            {t('profile.email') || '邮箱'}
                          </FormLabel>
                          <FormControl>
                            <Input
                              {...field}
                              type="email"
                              disabled={!isEditing}
                              placeholder={t('profile.emailPlaceholder') || '请输入邮箱'}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    {/* 手机号 */}
                    <FormField
                      control={form.control}
                      name="phone"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="flex items-center gap-2">
                            <PhoneIcon className="w-4 h-4 text-muted-foreground" />
                            {t('profile.phone') || '手机号'}
                          </FormLabel>
                          <FormControl>
                            <Input
                              {...field}
                              disabled={!isEditing}
                              placeholder={t('profile.phonePlaceholder') || '请输入手机号'}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    {/* 职位 */}
                    <FormField
                      control={form.control}
                      name="position"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="flex items-center gap-2">
                            <BriefcaseIcon className="w-4 h-4 text-muted-foreground" />
                            {t('profile.position') || '职位'}
                          </FormLabel>
                          <FormControl>
                            <Input
                              {...field}
                              disabled={!isEditing}
                              placeholder={t('profile.positionPlaceholder') || '请输入职位'}
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>

                  {/* 部门 */}
                  <FormField
                    control={form.control}
                    name="department"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="flex items-center gap-2">
                          <BuildingIcon className="w-4 h-4 text-muted-foreground" />
                          {t('profile.department') || '部门'}
                        </FormLabel>
                        <FormControl>
                          <Input
                            {...field}
                            disabled={!isEditing}
                            placeholder={t('profile.departmentPlaceholder') || '请输入部门'}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {/* 个人简介 */}
                  <FormField
                    control={form.control}
                    name="bio"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="flex items-center gap-2">
                          <CalendarIcon className="w-4 h-4 text-muted-foreground" />
                          {t('profile.bio') || '个人简介'}
                        </FormLabel>
                        <FormControl>
                          <textarea
                            {...field}
                            disabled={!isEditing}
                            placeholder={t('profile.bioPlaceholder') || '介绍一下自己...'}
                            rows={3}
                            className="w-full px-3 py-2 text-sm border border-input rounded-md bg-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 resize-none"
                          />
                        </FormControl>
                        <FormMessage />
                        {isEditing && (
                          <p className="text-xs text-muted-foreground text-right">
                            {(field.value?.length || 0)}/200
                          </p>
                        )}
                      </FormItem>
                    )}
                  />

                  {/* 操作按钮 */}
                  {isEditing && (
                    <div className="flex items-center justify-end gap-3 pt-4">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          setIsEditing(false);
                          form.reset({
                            username: user.username,
                            email: user.email,
                            phone: user.phone || '',
                            department: user.department || '',
                            position: user.position || '',
                            bio: user.bio || '',
                          });
                        }}
                      >
                        {t('common.cancel') || '取消'}
                      </Button>
                      <Button type="submit" disabled={isSaving}>
                        {isSaving ? (
                          <>
                            <Loader2Icon className="w-4 h-4 mr-2 animate-spin" />
                            {t('common.saving') || '保存中...'}
                          </>
                        ) : (
                          <>
                            <SaveIcon className="w-4 h-4 mr-2" />
                            {t('common.save') || '保存'}
                          </>
                        )}
                      </Button>
                    </div>
                  )}
                </form>
              </Form>
            </CardContent>
          </Card>
        </div>
      </div>
    </section>
  );
}
