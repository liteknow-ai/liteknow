import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Slider } from '@/components/ui/slider';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  ShieldIcon,
  KeyIcon,
  LockIcon,
  ClockIcon,
  GlobeIcon,
  RefreshCcwIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import SettingsLayout from './SettingsLayout';
import { useTranslation } from '@/hooks/use-translation';
import { getSystemConfigByType, saveSystemConfig, resetSystemConfig, SystemConfig } from '@/api/system';

// 默认安全配置
const defaultSecurityConfig = {
  forcePasswordComplexity: 'true',
  minPasswordLength: '8',
  passwordExpireDays: '90',
  passwordHistoryCount: '5',
  mfaEnabled: 'false',
  loginFailureLock: 'true',
  maxLoginAttempts: '5',
  lockDurationMinutes: '30',
  sessionTimeoutMinutes: '120',
  allowRememberMe: 'true',
  ipWhitelistEnabled: 'false',
  ipWhitelist: '',
  ipBlacklistEnabled: 'false',
  ipBlacklist: '',
};

export default function SecuritySettingsPage() {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [config, setConfig] = useState(defaultSecurityConfig);

  // 开关状态（需要转换为 boolean）
  const [forcePasswordComplexity, setForcePasswordComplexity] = useState(true);
  const [mfaEnabled, setMfaEnabled] = useState(false);
  const [loginFailureLock, setLoginFailureLock] = useState(true);
  const [allowRememberMe, setAllowRememberMe] = useState(true);
  const [ipWhitelistEnabled, setIpWhitelistEnabled] = useState(false);
  const [ipBlacklistEnabled, setIpBlacklistEnabled] = useState(false);

  // 密码长度滑块值
  const [passwordLength, setPasswordLength] = useState(8);

  useEffect(() => {
    fetchConfig();
  }, []);

  const fetchConfig = async () => {
    setLoading(true);
    try {
      const result = await getSystemConfigByType('security');
      if (result) {
        const mergedConfig = { ...defaultSecurityConfig, ...result };
        setConfig(mergedConfig);
        // 更新开关状态
        setForcePasswordComplexity(mergedConfig.forcePasswordComplexity === 'true');
        setMfaEnabled(mergedConfig.mfaEnabled === 'true');
        setLoginFailureLock(mergedConfig.loginFailureLock === 'true');
        setAllowRememberMe(mergedConfig.allowRememberMe === 'true');
        setIpWhitelistEnabled(mergedConfig.ipWhitelistEnabled === 'true');
        setIpBlacklistEnabled(mergedConfig.ipBlacklistEnabled === 'true');
        setPasswordLength(parseInt(mergedConfig.minPasswordLength) || 8);
      }
    } catch (error) {
      console.error('Failed to fetch security config:', error);
      toast.error(t('settings.fetchFailed') || '获取配置失败');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const configToSave = {
        ...config,
        forcePasswordComplexity: forcePasswordComplexity ? 'true' : 'false',
        minPasswordLength: passwordLength.toString(),
        mfaEnabled: mfaEnabled ? 'true' : 'false',
        loginFailureLock: loginFailureLock ? 'true' : 'false',
        allowRememberMe: allowRememberMe ? 'true' : 'false',
        ipWhitelistEnabled: ipWhitelistEnabled ? 'true' : 'false',
        ipBlacklistEnabled: ipBlacklistEnabled ? 'true' : 'false',
      };
      await saveSystemConfig(configToSave);
      toast.success(t('settings.securitySaved') || '安全设置已保存');
    } catch (error) {
      console.error('Failed to save security config:', error);
      toast.error(t('settings.saveFailed') || '保存配置失败');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    try {
      const result = await resetSystemConfig('security');
      if (result) {
        const mergedConfig = { ...defaultSecurityConfig, ...result };
        setConfig(mergedConfig);
        setForcePasswordComplexity(mergedConfig.forcePasswordComplexity === 'true');
        setMfaEnabled(mergedConfig.mfaEnabled === 'true');
        setLoginFailureLock(mergedConfig.loginFailureLock === 'true');
        setAllowRememberMe(mergedConfig.allowRememberMe === 'true');
        setIpWhitelistEnabled(mergedConfig.ipWhitelistEnabled === 'true');
        setIpBlacklistEnabled(mergedConfig.ipBlacklistEnabled === 'true');
        setPasswordLength(parseInt(mergedConfig.minPasswordLength) || 8);
        toast.success(t('settings.restoredDefault') || '已恢复默认设置');
      }
    } catch (error) {
      console.error('Failed to reset config:', error);
      toast.error(t('settings.resetFailed') || '重置失败');
    }
  };

  if (loading) {
    return (
      <SettingsLayout>
        <div className="flex items-center justify-center h-32">
          <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
        </div>
      </SettingsLayout>
    );
  }

  return (
    <SettingsLayout>
      <div className="space-y-6">
        {/* 密码策略 */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <KeyIcon className="w-5 h-5 text-primary" />
              {t('settingsPage.passwordPolicy') || '密码策略'}
            </CardTitle>
            <CardDescription>{t('settingsPage.passwordPolicyDesc') || '配置用户密码的安全要求'}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* 强制密码复杂度 */}
            <div className="flex items-center justify-between p-4 border rounded-lg">
              <div>
                <p className="font-medium">{t('settingsPage.forcePasswordComplexity') || '强制密码复杂度'}</p>
                <p className="text-sm text-muted-foreground">
                  {t('settingsPage.forcePasswordComplexityDesc') || '要求包含大小写字母、数字和特殊字符'}
                </p>
              </div>
              <Switch checked={forcePasswordComplexity} onCheckedChange={setForcePasswordComplexity} />
            </div>

            {/* 最小密码长度 */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <Label>{t('settingsPage.minPasswordLength') || '最小密码长度'}</Label>
                <Badge variant="secondary">{passwordLength} {t('settingsPage.characters') || '字符'}</Badge>
              </div>
              <Slider
                value={[passwordLength]}
                onValueChange={(v) => setPasswordLength(v[0])}
                min={6}
                max={20}
                step={1}
              />
              <p className="text-sm text-muted-foreground">
                {t('settingsPage.minPasswordLengthDesc') || '用户密码必须达到此最小长度要求'}
              </p>
            </div>

            {/* 其他密码配置 */}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>{t('settingsPage.passwordExpireDays') || '密码过期天数'}</Label>
                <Input
                  type="number"
                  value={config.passwordExpireDays}
                  onChange={(e) => setConfig({ ...config, passwordExpireDays: e.target.value })}
                  min={0}
                />
                <p className="text-xs text-muted-foreground">
                  {t('settingsPage.passwordExpireDaysDesc') || '0 表示永不过期'}
                </p>
              </div>
              <div className="space-y-2">
                <Label>{t('settingsPage.passwordHistoryCount') || '密码历史记录'}</Label>
                <Input
                  type="number"
                  value={config.passwordHistoryCount}
                  onChange={(e) => setConfig({ ...config, passwordHistoryCount: e.target.value })}
                  min={0}
                  max={20}
                />
                <p className="text-xs text-muted-foreground">
                  {t('settingsPage.passwordHistoryCountDesc') || '不能使用最近N次使用的密码'}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 登录安全 */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <LockIcon className="w-5 h-5 text-primary" />
              {t('settingsPage.loginSecurity') || '登录安全'}
            </CardTitle>
            <CardDescription>{t('settingsPage.loginSecurityDesc') || '配置登录验证和安全策略'}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* 多因素认证 */}
            <div className="flex items-center justify-between p-4 border rounded-lg">
              <div>
                <p className="font-medium">{t('settingsPage.mfa') || '多因素认证 (MFA)'}</p>
                <p className="text-sm text-muted-foreground">
                  {t('settingsPage.mfaDesc') || '启用后用户登录需进行二次验证'}
                </p>
              </div>
              <Switch checked={mfaEnabled} onCheckedChange={setMfaEnabled} />
            </div>

            {/* 登录失败锁定 */}
            <div className="flex items-center justify-between p-4 border rounded-lg">
              <div>
                <p className="font-medium">{t('settingsPage.loginFailureLock') || '登录失败锁定'}</p>
                <p className="text-sm text-muted-foreground">
                  {t('settingsPage.loginFailureLockDesc') || '连续多次登录失败后锁定账户'}
                </p>
              </div>
              <Switch checked={loginFailureLock} onCheckedChange={setLoginFailureLock} />
            </div>

            {loginFailureLock && (
              <div className="grid grid-cols-2 gap-4 p-4 bg-muted/50 rounded-lg">
                <div className="space-y-2">
                  <Label>{t('settingsPage.maxLoginAttempts') || '最大尝试次数'}</Label>
                  <Input
                    type="number"
                    value={config.maxLoginAttempts}
                    onChange={(e) => setConfig({ ...config, maxLoginAttempts: e.target.value })}
                    min={3}
                    max={10}
                  />
                </div>
                <div className="space-y-2">
                  <Label>{t('settingsPage.lockDurationMinutes') || '锁定时长(分钟)'}</Label>
                  <Input
                    type="number"
                    value={config.lockDurationMinutes}
                    onChange={(e) => setConfig({ ...config, lockDurationMinutes: e.target.value })}
                    min={5}
                    max={60}
                  />
                </div>
              </div>
            )}

            {/* 会话超时 */}
            <div className="space-y-2">
              <Label className="flex items-center gap-2">
                <ClockIcon className="w-4 h-4" />
                {t('settingsPage.sessionTimeout') || '会话超时时间'}
              </Label>
              <Select
                value={config.sessionTimeoutMinutes}
                onValueChange={(v) => setConfig({ ...config, sessionTimeoutMinutes: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="30">30 {t('settingsPage.minutes') || '分钟'}</SelectItem>
                  <SelectItem value="60">1 {t('settingsPage.hour') || '小时'}</SelectItem>
                  <SelectItem value="120">2 {t('settingsPage.hours') || '小时'}</SelectItem>
                  <SelectItem value="240">4 {t('settingsPage.hours') || '小时'}</SelectItem>
                  <SelectItem value="480">8 {t('settingsPage.hours') || '小时'}</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {t('settingsPage.sessionTimeoutDesc') || '用户无操作超过此时间将自动退出'}
              </p>
            </div>

            {/* 允许记住登录 */}
            <div className="flex items-center justify-between p-4 border rounded-lg">
              <div>
                <p className="font-medium">{t('settingsPage.allowRememberMe') || '允许记住登录状态'}</p>
                <p className="text-sm text-muted-foreground">
                  {t('settingsPage.allowRememberMeDesc') || '用户可选择记住登录状态，下次自动登录'}
                </p>
              </div>
              <Switch checked={allowRememberMe} onCheckedChange={setAllowRememberMe} />
            </div>
          </CardContent>
        </Card>

        {/* IP 安全 */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <GlobeIcon className="w-5 h-5 text-primary" />
              {t('settingsPage.ipSecurity') || 'IP 安全'}
            </CardTitle>
            <CardDescription>{t('settingsPage.ipSecurityDesc') || '配置 IP 白名单和黑名单'}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* IP 白名单 */}
            <div className="space-y-4">
              <div className="flex items-center justify-between p-4 border rounded-lg">
                <div>
                  <p className="font-medium">{t('settingsPage.ipWhitelist') || 'IP 白名单'}</p>
                  <p className="text-sm text-muted-foreground">
                    {t('settingsPage.ipWhitelistDesc') || '仅允许白名单中的 IP 访问系统'}
                  </p>
                </div>
                <Switch checked={ipWhitelistEnabled} onCheckedChange={setIpWhitelistEnabled} />
              </div>
              {ipWhitelistEnabled && (
                <div className="space-y-2">
                  <Label>{t('settingsPage.whitelistIPs') || '白名单 IP 列表'}</Label>
                  <Textarea
                    value={config.ipWhitelist}
                    onChange={(e) => setConfig({ ...config, ipWhitelist: e.target.value })}
                    placeholder={t('settingsPage.whitelistIPsPlaceholder') || '每行一个 IP 或 IP 段，如：192.168.1.1 或 10.0.0.0/24'}
                    rows={4}
                  />
                  <p className="text-xs text-muted-foreground">
                    {t('settingsPage.whitelistIPsHint') || '支持单个 IP 或 CIDR 格式的 IP 段，每行一个'}
                  </p>
                </div>
              )}
            </div>

            {/* IP 黑名单 */}
            <div className="space-y-4">
              <div className="flex items-center justify-between p-4 border rounded-lg">
                <div>
                  <p className="font-medium">{t('settingsPage.ipBlacklist') || 'IP 黑名单'}</p>
                  <p className="text-sm text-muted-foreground">
                    {t('settingsPage.ipBlacklistDesc') || '禁止黑名单中的 IP 访问系统'}
                  </p>
                </div>
                <Switch checked={ipBlacklistEnabled} onCheckedChange={setIpBlacklistEnabled} />
              </div>
              {ipBlacklistEnabled && (
                <div className="space-y-2">
                  <Label>{t('settingsPage.blacklistIPs') || '黑名单 IP 列表'}</Label>
                  <Textarea
                    value={config.ipBlacklist}
                    onChange={(e) => setConfig({ ...config, ipBlacklist: e.target.value })}
                    placeholder={t('settingsPage.blacklistIPsPlaceholder') || '每行一个 IP 或 IP 段'}
                    rows={4}
                  />
                  <p className="text-xs text-muted-foreground">
                    {t('settingsPage.blacklistIPsHint') || '被列入黑名单的 IP 将无法访问系统'}
                  </p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* 安全概览 */}
        <Card className="bg-muted/30">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldIcon className="w-5 h-5" />
              {t('settingsPage.securityOverview') || '安全概览'}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="p-3 bg-background rounded-lg border">
                <p className="text-sm text-muted-foreground">{t('settingsPage.passwordSecurity') || '密码安全'}</p>
                <p className="font-semibold mt-1">
                  {forcePasswordComplexity ? (
                    <Badge variant="default" className="bg-success">{t('settingsPage.strong') || '强'}</Badge>
                  ) : (
                    <Badge variant="secondary">{t('settingsPage.basic') || '基础'}</Badge>
                  )}
                </p>
              </div>
              <div className="p-3 bg-background rounded-lg border">
                <p className="text-sm text-muted-foreground">{t('settingsPage.mfaStatus') || 'MFA 状态'}</p>
                <p className="font-semibold mt-1">
                  {mfaEnabled ? (
                    <Badge variant="default" className="bg-success">{t('settingsPage.enabled') || '已启用'}</Badge>
                  ) : (
                    <Badge variant="outline">{t('settingsPage.disabled') || '未启用'}</Badge>
                  )}
                </p>
              </div>
              <div className="p-3 bg-background rounded-lg border">
                <p className="text-sm text-muted-foreground">{t('settingsPage.loginProtection') || '登录保护'}</p>
                <p className="font-semibold mt-1">
                  {loginFailureLock ? (
                    <Badge variant="default" className="bg-success">{t('settingsPage.active') || '已激活'}</Badge>
                  ) : (
                    <Badge variant="outline">{t('settingsPage.inactive') || '未激活'}</Badge>
                  )}
                </p>
              </div>
              <div className="p-3 bg-background rounded-lg border">
                <p className="text-sm text-muted-foreground">{t('settingsPage.ipControl') || 'IP 控制'}</p>
                <p className="font-semibold mt-1">
                  {ipWhitelistEnabled || ipBlacklistEnabled ? (
                    <Badge variant="default" className="bg-success">{t('settingsPage.active') || '已激活'}</Badge>
                  ) : (
                    <Badge variant="outline">{t('settingsPage.inactive') || '未激活'}</Badge>
                  )}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 操作按钮 */}
        <div className="flex justify-between">
          <Button variant="outline" onClick={handleReset} className="gap-2">
            <RefreshCcwIcon className="w-4 h-4" />
            {t('settingsPage.restoreDefault') || '恢复默认'}
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? (t('common.saving') || '保存中...') : (t('settingsPage.saveSettings') || '保存设置')}
          </Button>
        </div>
      </div>
    </SettingsLayout>
  );
}