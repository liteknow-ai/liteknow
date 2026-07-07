import React from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { EyeIcon, EyeOffIcon, LockIcon, CheckIcon, XIcon } from 'lucide-react';
import { useTranslation } from '@/hooks/use-translation';
import { toast } from 'sonner';

interface IChangePasswordDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface IPasswordRequirement {
  label: string;
  met: boolean;
}

export default function ChangePasswordDialog({
  open,
  onOpenChange,
}: IChangePasswordDialogProps) {
  const { t } = useTranslation();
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
    // 模拟API调用
    await new Promise((resolve) => setTimeout(resolve, 1000));

    toast.success(t('changePassword.passwordChanged') || '密码修改成功', {
      description: t('changePassword.loginWithNewPassword') || '请使用新密码重新登录',
    });

    setIsLoading(false);
    handleClose();
  };

  const handleClose = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowCurrentPassword(false);
    setShowNewPassword(false);
    setShowConfirmPassword(false);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <LockIcon className="w-5 h-5 text-primary" />
            {t('changePassword.title') || '修改密码'}
          </DialogTitle>
          <DialogDescription>{t('changePassword.titleDesc') || '请设置一个新的强密码来保护您的账户安全'}</DialogDescription>
        </DialogHeader>

        <div className="space-y-5 py-4">
          {/* 当前密码 */}
          <div className="space-y-2">
            <Label htmlFor="current-password">{t('changePassword.currentPassword') || '当前密码'}</Label>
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
                placeholder={t('changePassword.newPasswordPlaceholder') || '请输入新密码'}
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
              <div className="space-y-2 mt-3">
                <div className="flex items-center justify-between text-xs">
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
                <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${strengthConfig[strengthLevel].color}`}
                    style={{ width: strengthConfig[strengthLevel].width }}
                  />
                </div>

                {/* 密码要求列表 */}
                <div className="grid grid-cols-2 gap-2 mt-3">
                  {requirements.map((req, index) => (
                    <div key={index} className="flex items-center gap-1.5 text-xs">
                      {req.met ? (
                        <CheckIcon className="w-3.5 h-3.5 text-success" />
                      ) : (
                        <XIcon className="w-3.5 h-3.5 text-muted-foreground" />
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
            <Label htmlFor="confirm-password">确认新密码</Label>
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
              <p className="text-xs text-destructive">{t('changePassword.passwordMismatch') || '两次输入的密码不一致'}</p>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={handleClose} disabled={isLoading}>
            {t('common.cancel') || '取消'}
          </Button>
          <Button onClick={handleSubmit} disabled={!canSubmit || isLoading}>
            {isLoading ? t('common.saving') || '修改中...' : t('changePassword.confirmChange') || '确认修改'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
