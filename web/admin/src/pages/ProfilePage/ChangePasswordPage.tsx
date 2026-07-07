import React from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { EyeIcon, EyeOffIcon, LockIcon, CheckIcon, XIcon, ArrowLeftIcon, AlertTriangleIcon } from 'lucide-react';
import { useTranslation } from '@/hooks/use-translation';
import { updatePassword } from '@/api/auth';
import { toast } from 'sonner';

interface IPasswordRequirement {
  label: string;
  met: boolean;
}

export default function ChangePasswordPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isForce = searchParams.get('force') === '1';

  const [currentPassword, setCurrentPassword] = React.useState('');
  const [newPassword, setNewPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [showCurrentPassword, setShowCurrentPassword] = React.useState(false);
  const [showNewPassword, setShowNewPassword] = React.useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = React.useState(false);
  const [isLoading, setIsLoading] = React.useState(false);

  // 密码强度要求
  const requirements: IPasswordRequirement[] = [
    { label: t('changePassword.passwordMinLength') || '至少8个字符', met: newPassword.length >= 8 },
    { label: t('changePassword.requireUppercase') || '包含大写字母', met: /[A-Z]/.test(newPassword) },
    { label: t('changePassword.requireLowercase') || '包含小写字母', met: /[a-z]/.test(newPassword) },
    { label: t('changePassword.requireNumber') || '包含数字', met: /[0-9]/.test(newPassword) },
    { label: t('changePassword.requireSpecial') || '包含特殊字符', met: /[!@#$%^&*(),.?":{}|<>]/.test(newPassword) },
  ];

  const metRequirementsCount = requirements.filter((r) => r.met).length;
  const strengthLevel =
    metRequirementsCount === 0
      ? 'none'
      : metRequirementsCount <= 2
        ? 'weak'
        : metRequirementsCount <= 4
          ? 'medium'
          : 'strong';

  const strengthConfig = {
    none: { label: '', color: 'bg-gray-200', width: '0%' },
    weak: { label: t('changePassword.weak') || '弱', color: 'bg-destructive', width: '33%' },
    medium: { label: t('changePassword.medium') || '中', color: 'bg-warning', width: '66%' },
    strong: { label: t('changePassword.strong') || '强', color: 'bg-success', width: '100%' },
  };

  const canSubmit =
    currentPassword.length > 0 &&
    newPassword.length >= 8 &&
    newPassword === confirmPassword;

  const handleSubmit = async () => {
    if (!canSubmit) return;

    setIsLoading(true);
    try {
      // 获取当前用户 ID
      const userStr = sessionStorage.getItem('__global_liteknow_user');
      if (!userStr) {
        toast.error('用户信息不存在，请重新登录');
        navigate('/login');
        return;
      }
      const user = JSON.parse(userStr);

      await updatePassword(user.id, {
        oldPassword: currentPassword,
        newPassword: newPassword,
      });

      if (isForce) {
        // 强制改密成功 → 清除登录态，跳转到登录页
        sessionStorage.clear();
        toast.success('密码修改成功，请使用新密码重新登录');
        navigate('/login');
      } else {
        toast.success(t('changePassword.passwordChanged') || '密码修改成功', {
          description: t('changePassword.loginWithNewPassword') || '请使用新密码重新登录',
        });
        navigate('/profile');
      }
    } catch (error: any) {
      const message = error.response?.data?.message || error.message || '密码修改失败';
      toast.error(message);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <section className="w-full max-w-2xl mx-auto">
      {/* 返回按钮（强制改密模式不显示） */}
      {!isForce && (
        <Button
          variant="ghost"
          className="mb-4 -ml-2"
          onClick={() => navigate('/profile')}
        >
          <ArrowLeftIcon className="w-4 h-4 mr-2" />
          {t('profile.backToProfile') || '返回个人资料'}
        </Button>
      )}

      {/* 页面标题 */}
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-foreground">
          {isForce ? '首次登录，请修改密码' : (t('changePassword.title') || '修改密码')}
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          {isForce
            ? '为保障账户安全，首次登录需要设置一个新密码'
            : (t('changePassword.titleDesc') || '请设置一个新的强密码来保护您的账户安全')}
        </p>
      </div>

      {/* 强制改密提示条 */}
      {isForce && (
        <div className="mb-6 flex items-center gap-3 p-4 rounded-lg bg-warning/10 border border-warning/30">
          <AlertTriangleIcon className="w-5 h-5 text-warning shrink-0" />
          <div>
            <p className="text-sm font-medium text-warning">需要修改密码</p>
            <p className="text-xs text-warning/70">修改密码后，系统将自动跳转到登录页，请使用新密码重新登录</p>
          </div>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <LockIcon className="w-5 h-5 text-primary" />
            {t('changePassword.setNewPassword') || '设置新密码'}
          </CardTitle>
          <CardDescription>
            {t('changePassword.setNewPasswordDesc') || '为了账户安全，请定期更换密码并确保密码强度足够'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* 当前密码 */}
          <div className="space-y-2">
            <Label htmlFor="current-password">当前密码</Label>
            <div className="relative">
              <Input
                id="current-password"
                type={showCurrentPassword ? 'text' : 'password'}
                placeholder={t('changePassword.currentPasswordPlaceholder') || '请输入当前密码'}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="pr-10"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-0 top-0 h-full px-3 hover:bg-transparent"
                onClick={() => setShowCurrentPassword(!showCurrentPassword)}
              >
                {showCurrentPassword ? (
                  <EyeOffIcon className="w-4 h-4 text-muted-foreground" />
                ) : (
                  <EyeIcon className="w-4 h-4 text-muted-foreground" />
                )}
              </Button>
            </div>
          </div>

          {/* 新密码 */}
          <div className="space-y-2">
            <Label htmlFor="new-password">{t('changePassword.newPassword') || '新密码'}</Label>
            <div className="relative">
              <Input
                id="new-password"
                type={showNewPassword ? 'text' : 'password'}
                placeholder="请输入新密码"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="pr-10"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-0 top-0 h-full px-3 hover:bg-transparent"
                onClick={() => setShowNewPassword(!showNewPassword)}
              >
                {showNewPassword ? (
                  <EyeOffIcon className="w-4 h-4 text-muted-foreground" />
                ) : (
                  <EyeIcon className="w-4 h-4 text-muted-foreground" />
                )}
              </Button>
            </div>

            {/* 密码强度指示器 */}
            {newPassword.length > 0 && (
              <div className="space-y-3 mt-4 p-4 bg-muted/50 rounded-lg">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">{t('changePassword.passwordStrength') || '密码强度'}</span>
                  <span
                    className={`font-medium ${
                      strengthLevel === 'weak'
                        ? 'text-destructive'
                        : strengthLevel === 'medium'
                          ? 'text-warning'
                          : 'text-success'
                    }`}
                  >
                    {strengthConfig[strengthLevel].label}
                  </span>
                </div>
                <div className="h-2 w-full bg-muted rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${strengthConfig[strengthLevel].color}`}
                    style={{ width: strengthConfig[strengthLevel].width }}
                  />
                </div>

                {/* 密码要求列表 */}
                <div className="grid grid-cols-2 gap-2 pt-2">
                  {requirements.map((req, index) => (
                    <div key={index} className="flex items-center gap-2 text-sm">
                      {req.met ? (
                        <CheckIcon className="w-4 h-4 text-success" />
                      ) : (
                        <XIcon className="w-4 h-4 text-muted-foreground" />
                      )}
                      <span className={req.met ? 'text-foreground' : 'text-muted-foreground'}>
                        {req.label}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 确认新密码 */}
          <div className="space-y-2">
            <Label htmlFor="confirm-password">{t('changePassword.confirmPassword') || '确认新密码'}</Label>
            <div className="relative">
              <Input
                id="confirm-password"
                type={showConfirmPassword ? 'text' : 'password'}
                placeholder={t('changePassword.confirmPasswordPlaceholder') || '请再次输入新密码'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="pr-10"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-0 top-0 h-full px-3 hover:bg-transparent"
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
              >
                {showConfirmPassword ? (
                  <EyeOffIcon className="w-4 h-4 text-muted-foreground" />
                ) : (
                  <EyeIcon className="w-4 h-4 text-muted-foreground" />
                )}
              </Button>
            </div>
            {confirmPassword.length > 0 && newPassword !== confirmPassword && (
              <p className="text-sm text-destructive">{t('changePassword.passwordMismatch') || '两次输入的密码不一致'}</p>
            )}
          </div>

          {/* 操作按钮 */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
            {!isForce && (
              <Button variant="outline" onClick={() => navigate('/profile')} disabled={isLoading}>
                {t('common.cancel') || '取消'}
              </Button>
            )}
            <Button onClick={handleSubmit} disabled={!canSubmit || isLoading}>
              {isLoading ? t('common.saving') || '修改中...' : (isForce ? '修改密码并重新登录' : (t('changePassword.confirmChange') || '确认修改'))}
            </Button>
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
