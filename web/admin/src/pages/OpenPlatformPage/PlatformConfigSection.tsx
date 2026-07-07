import React, { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from '@/hooks/use-translation';
import {
  MessageCircleIcon,
  UsersIcon,
  SmartphoneIcon,
  BotIcon,
  CheckCircleIcon,
  XCircleIcon,
  CopyIcon,
  RefreshCwIcon,
  ExternalLinkIcon,
  ShieldCheckIcon,
  KeyIcon,
  WifiIcon,
  Loader2Icon,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { toast } from 'sonner';
import {
  getAllPlatformConfigs,
  updatePlatformConfig,
  testPlatformConnection,
  type OpenPlatformConfig,
  type OpenPlatformConfigDTO,
} from '@/api/open-platform';

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.08 },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { type: 'spring', stiffness: 200, damping: 20 },
  },
};

const platformMeta: Record<string, { name: string; icon: React.ReactNode; color: string }> = {
  feishu: { name: '飞书', icon: <MessageCircleIcon className="w-5 h-5" />, color: 'bg-blue-500/10 text-blue-500' },
  dingtalk: { name: '钉钉', icon: <BotIcon className="w-5 h-5" />, color: 'bg-orange-500/10 text-orange-500' },
  wecom: { name: '企业微信', icon: <UsersIcon className="w-5 h-5" />, color: 'bg-emerald-500/10 text-emerald-500' },
  wechat: { name: '微信生态', icon: <SmartphoneIcon className="w-5 h-5" />, color: 'bg-green-500/10 text-green-500' },
};

// 各平台独有的额外配置字段（在 extraConfig 中管理）
const platformExtraFields: Record<string, Array<{ key: string; label: string; placeholder: string }>> = {
  feishu: [
    { key: 'apiBase', label: 'API 地址', placeholder: 'https://open.feishu.cn' },
    { key: 'encryptKey', label: 'Encrypt Key', placeholder: 'AES 密钥（可选）' },
  ],
  dingtalk: [
    { key: 'apiBase', label: 'API 地址', placeholder: 'https://api.dingtalk.com' },
    { key: 'robotCode', label: 'Robot Code', placeholder: '钉钉机器人编码' },
  ],
  wecom: [
    { key: 'apiBase', label: 'API 地址', placeholder: 'https://qyapi.weixin.qq.com' },
  ],
  wechat: [],
};

// 平台中文名
const platformLabel: Record<string, string> = {
  feishu: '飞书',
  dingtalk: '钉钉',
  wecom: '企业微信',
  wechat: '微信',
};

export default function PlatformConfigSection() {
  const { t } = useTranslation();
  const [platforms, setPlatforms] = useState<OpenPlatformConfig[]>([]);
  const [activeTab, setActiveTab] = useState('feishu');
  const [loading, setLoading] = useState(true);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  // 可编辑的表单副本
  const [formData, setFormData] = useState<Record<string, Record<string, string>>>({});

  // 加载配置
  const loadConfigs = useCallback(async () => {
    setLoading(true);
    try {
      const configs = await getAllPlatformConfigs();
      setPlatforms(configs);
      // 初始化表单数据
      const fd: Record<string, Record<string, string>> = {};
      for (const cfg of configs) {
        fd[cfg.platformType] = {
          appId: cfg.appId || '',
          appSecret: cfg.appSecret || '',
          corpId: cfg.corpId || '',
          agentId: cfg.agentId || '',
          token: cfg.token || '',
          encodingAESKey: cfg.encodingAESKey || '',
          extraConfig: cfg.extraConfig || '{}',
        };
      }
      setFormData(fd);
    } catch (e: any) {
      toast.error(t('openPlatform.toast.loadFailed') || '加载平台配置失败');
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    loadConfigs();
  }, [loadConfigs]);

  const activePlatform = platforms.find((p) => p.platformType === activeTab);
  const activeForm = formData[activeTab] || {};

  const updateForm = (key: string, value: string) => {
    setFormData((prev) => ({
      ...prev,
      [activeTab]: { ...prev[activeTab], [key]: value },
    }));
  };

  // 保存配置
  const handleSave = async () => {
    if (!activePlatform) return;
    setSavingId(activePlatform.platformType);
    try {
      const data: OpenPlatformConfigDTO = {
        appId: activeForm.appId,
        appSecret: activeForm.appSecret,
        corpId: activeForm.corpId,
        agentId: activeForm.agentId,
        token: activeForm.token,
        encodingAESKey: activeForm.encodingAESKey,
        enabled: activePlatform.enabled,
      };
      await updatePlatformConfig(activePlatform.platformType, data);
      toast.success(t('openPlatform.toast.saved') || '配置已保存');
      await loadConfigs();
    } catch (e: any) {
      toast.error(t('openPlatform.toast.saveFailed') || '保存失败');
    } finally {
      setSavingId(null);
    }
  };

  // 测试连接
  const handleTest = async () => {
    if (!activePlatform) return;
    setTestingId(activePlatform.platformType);
    try {
      const result = await testPlatformConnection(activePlatform.platformType);
      if (result.success) {
        toast.success(t('openPlatform.toast.connected') || '连接成功');
      } else {
        toast.error(result.message || (t('openPlatform.toast.connectFailed') || '连接失败'));
      }
      await loadConfigs();
    } catch (e: any) {
      toast.error(t('openPlatform.toast.connectFailed') || '连接测试失败');
    } finally {
      setTestingId(null);
    }
  };

  // 切换启用
  const handleToggleEnabled = async (platformType: string, enabled: number) => {
    try {
      const cfg = platforms.find((p) => p.platformType === platformType);
      if (!cfg) return;
      const fd = formData[platformType] || {};
      await updatePlatformConfig(platformType, {
        appId: fd.appId,
        appSecret: fd.appSecret,
        enabled,
      });
      toast.success(enabled ? (t('openPlatform.toast.enabled') || '已启用') : (t('openPlatform.toast.disabled') || '已禁用'));
      await loadConfigs();
    } catch (e: any) {
      toast.error(t('openPlatform.toast.updateFailed') || '更新失败');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2Icon className="w-6 h-6 animate-spin text-muted-foreground" />
        <span className="ml-3 text-muted-foreground">{t('common.loading') || '加载中...'}</span>
      </div>
    );
  }

  return (
    <motion.div
      className="w-full"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      <motion.div variants={itemVariants} className="mb-6">
        <h2 className="text-lg font-semibold">{t('openPlatform.platformConfig.title') || '平台对接配置'}</h2>
        <p className="text-sm text-muted-foreground mt-1">
          {t('openPlatform.platformConfig.desc') || '配置飞书、钉钉、企业微信、微信生态三端对接，实现「内网算力自持、外网轻量化触达」'}
        </p>
      </motion.div>

      <motion.div variants={itemVariants}>
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="grid w-full grid-cols-4 h-auto p-1">
            {Object.keys(platformMeta).map((key) => (
              <TabsTrigger key={key} value={key} className="gap-2 py-2.5">
                {platformMeta[key].icon}
                <span className="hidden sm:inline">{platformMeta[key].name}</span>
              </TabsTrigger>
            ))}
          </TabsList>

          <div className="mt-6">
            {Object.keys(platformMeta).map((key) => (
              <TabsContent key={key} value={key} className="m-0">
                {activePlatform?.platformType === key && (
                  <PlatformConfigForm
                    platform={activePlatform}
                    formData={activeForm}
                    onUpdate={updateForm}
                    onSave={handleSave}
                    onTest={handleTest}
                    onToggleEnabled={(enabled) => handleToggleEnabled(key, enabled)}
                    saving={savingId === key}
                    testing={testingId === key}
                    extraFields={platformExtraFields[key] || []}
                  />
                )}
              </TabsContent>
            ))}
          </div>
        </Tabs>
      </motion.div>
    </motion.div>
  );
}

interface PlatformConfigFormProps {
  platform: OpenPlatformConfig;
  formData: Record<string, string>;
  onUpdate: (key: string, value: string) => void;
  onSave: () => void;
  onTest: () => void;
  onToggleEnabled: (enabled: number) => void;
  saving: boolean;
  testing: boolean;
  extraFields: Array<{ key: string; label: string; placeholder: string }>;
}

function PlatformConfigForm({
  platform,
  formData,
  onUpdate,
  onSave,
  onTest,
  onToggleEnabled,
  saving,
  testing,
  extraFields,
}: PlatformConfigFormProps) {
  const { t } = useTranslation();
  const [showSecret, setShowSecret] = useState(false);
  const meta = platformMeta[platform.platformType] || platformMeta.feishu;

  // 解析 extraConfig
  let extra: Record<string, string> = {};
  try {
    extra = formData.extraConfig ? JSON.parse(formData.extraConfig) : {};
  } catch { /* ignore */ }

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success(t('openPlatform.toast.copied') || '已复制到剪贴板');
  };

  return (
    <div className="space-y-6">
      {/* 连接状态 */}
      <Card>
        <CardContent className="p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className={`w-10 h-10 rounded-full ${meta.color.split(' ')[0]} flex items-center justify-center`}>
                <div className={meta.color.split(' ')[1]}>{meta.icon}</div>
              </div>
              <div>
                <h4 className="font-medium">{meta.name}</h4>
                <p className="text-sm text-muted-foreground">
                  {platform.status === 'connected'
                    ? (t('openPlatform.platform.connected') || '已连接并正常运行')
                    : platform.status === 'error'
                      ? (t('openPlatform.platform.error') || '连接异常')
                      : (t('openPlatform.platform.disconnected') || '未连接')}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Badge
                variant={platform.status === 'connected' ? 'default' : 'outline'}
                className={
                  platform.status === 'connected'
                    ? 'bg-green-500 text-white hover:bg-green-600'
                    : platform.status === 'error'
                      ? 'bg-red-500 text-white'
                      : 'border-border text-muted-foreground'
                }
              >
                {platform.status === 'connected' ? (
                  <><CheckCircleIcon className="w-3 h-3 mr-1" />{t('openPlatform.status.connected') || '已连接'}</>
                ) : platform.status === 'error' ? (
                  <><XCircleIcon className="w-3 h-3 mr-1" />{t('openPlatform.status.error') || '异常'}</>
                ) : (
                  <><XCircleIcon className="w-3 h-3 mr-1" />{t('openPlatform.status.disconnected') || '未连接'}</>
                )}
              </Badge>
              <Switch checked={platform.enabled === 1} onCheckedChange={(v) => onToggleEnabled(v ? 1 : 0)} />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 应用凭证 */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <KeyIcon className="w-4 h-4" />
            {t('openPlatform.config.credentials') || '应用凭证'}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* App ID / CorpId（根据平台不同） */}
          {platform.platformType === 'wecom' ? (
            <>
              <FieldRow label={t('openPlatform.config.corpId') || '企业ID'} value={formData.corpId || ''} onChange={(v) => onUpdate('corpId', v)} />
              <FieldRow label={t('openPlatform.config.agentId') || 'AgentId'} value={formData.agentId || ''} onChange={(v) => onUpdate('agentId', v)} />
            </>
          ) : (
            <FieldRow label={t('openPlatform.config.appId') || 'App ID'} value={formData.appId || ''} onChange={(v) => onUpdate('appId', v)} />
          )}

          {/* App Secret */}
          <div className="space-y-2">
            <Label className="text-sm text-muted-foreground">{t('openPlatform.config.appSecret') || 'App Secret'}</Label>
            <div className="flex gap-2">
              <Input
                type={showSecret ? 'text' : 'password'}
                value={formData.appSecret || ''}
                onChange={(e) => onUpdate('appSecret', e.target.value)}
                className="font-mono text-sm"
                placeholder="请输入 Secret"
              />
              <Button variant="outline" size="icon" onClick={() => setShowSecret(!showSecret)}>
                {showSecret ? <XCircleIcon className="w-4 h-4" /> : <KeyIcon className="w-4 h-4" />}
              </Button>
            </div>
          </div>

          {/* Token (飞书 → verificationToken, 企微 → token) */}
          {(platform.platformType === 'feishu' || platform.platformType === 'wecom') && (
            <FieldRow
              label={platform.platformType === 'feishu' ? 'Verification Token' : (t('openPlatform.config.token') || 'Token')}
              value={formData.token || ''}
              onChange={(v) => onUpdate('token', v)}
              placeholder="请输入 Token"
              isPassword
            />
          )}

          {/* EncodingAESKey (企微必需) */}
          {platform.platformType === 'wecom' && (
            <FieldRow
              label={t('openPlatform.config.encodingAESKey') || 'EncodingAESKey'}
              value={formData.encodingAESKey || ''}
              onChange={(v) => onUpdate('encodingAESKey', v)}
              placeholder="请输入 EncodingAESKey"
              isPassword
            />
          )}

          {/* 额外配置字段（extraConfig） */}
          {extraFields.map((field) => (
            <FieldRow
              key={field.key}
              label={field.label}
              value={extra[field.key] || ''}
              onChange={(v) => {
                const newExtra = { ...extra, [field.key]: v };
                onUpdate('extraConfig', JSON.stringify(newExtra));
              }}
              placeholder={field.placeholder}
            />
          ))}
        </CardContent>
      </Card>

      {/* Webhook URL 显示 */}
      {platform.webhookUrl && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <WifiIcon className="w-4 h-4" />
              {t('openPlatform.config.webhookUrl') || '回调地址'}
            </CardTitle>
            <CardDescription className="text-xs">
              在 {platformLabel[platform.platformType] || platform.platformType} 开放平台配置此 URL
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex gap-2">
              <Input value={platform.webhookUrl} readOnly className="font-mono text-sm bg-muted/50" />
              <Button variant="outline" size="icon" onClick={() => handleCopy(platform.webhookUrl || '')}>
                <CopyIcon className="w-4 h-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* 操作按钮 */}
      <div className="flex gap-3">
        <Button variant="outline" className="gap-2" onClick={onTest} disabled={testing}>
          {testing ? <Loader2Icon className="w-4 h-4 animate-spin" /> : <RefreshCwIcon className="w-4 h-4" />}
          {t('openPlatform.action.reconnect') || '测试连接'}
        </Button>
        <Button className="gap-2" onClick={onSave} disabled={saving}>
          {saving ? <Loader2Icon className="w-4 h-4 animate-spin" /> : <ShieldCheckIcon className="w-4 h-4" />}
          {t('openPlatform.action.saveConfig') || '保存配置'}
        </Button>
      </div>
    </div>
  );
}

function FieldRow({
  label,
  value,
  onChange,
  placeholder,
  isPassword,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  isPassword?: boolean;
}) {
  return (
    <div className="space-y-2">
      <Label className="text-sm text-muted-foreground">{label}</Label>
      <Input
        type={isPassword ? 'password' : 'text'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="font-mono text-sm"
        placeholder={placeholder}
      />
    </div>
  );
}
