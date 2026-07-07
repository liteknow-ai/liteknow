import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import SettingsLayout from './SettingsLayout';
import { useTranslation } from '@/hooks/use-translation';
import {
  UploadIcon,
  ImageIcon,
  PaletteIcon,
  RefreshCcwIcon,
  Building2Icon,
  MonitorIcon,
} from 'lucide-react';
import { getSystemConfig, saveSystemConfig, resetSystemConfig, SystemConfig } from '@/api/system';

// 主题色预设
const themeColors = [
  { name: '科技蓝', value: '#2563eb', class: 'bg-blue-600' },
  { name: '深青', value: '#0891b2', class: 'bg-cyan-600' },
  { name: '紫罗兰', value: '#7c3aed', class: 'bg-violet-600' },
  { name: '玫瑰红', value: '#db2777', class: 'bg-pink-600' },
  { name: '橙红', value: '#ea580c', class: 'bg-orange-600' },
  { name: '翠绿', value: '#16a34a', class: 'bg-green-600' },
  { name: '深蓝', value: '#1e40af', class: 'bg-blue-800' },
  { name: '暗黑', value: '#1e293b', class: 'bg-muted' },
];

// 默认配置
const defaultConfig: SystemConfig = {
  platformName: '轻知',
  platformSubName: 'LiteKnow',
  logoUrl: '',
  loginBgUrl: '',
  faviconUrl: '',
  themeColor: '#2563eb',
  language: 'zh-CN',
  timezone: 'Asia/Shanghai',
  sidebarCollapsed: 'false',
  customCss: '',
  enterpriseName: '',
  enterpriseWebsite: '',
  enterprisePhone: '',
  enterpriseEmail: '',
  enterpriseDescription: '',
};

export default function EnterpriseSettingsPage() {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState<SystemConfig>(defaultConfig);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  useEffect(() => {
    fetchConfig();
  }, []);

  const fetchConfig = async () => {
    setLoading(true);
    try {
      const config = await getSystemConfig();
      if (config) {
        setFormData({ ...defaultConfig, ...config });
        setSidebarCollapsed(config.sidebarCollapsed === 'true');
      }
    } catch (error) {
      console.error('Failed to fetch system config:', error);
      toast.error(t('settings.fetchFailed') || '获取配置失败');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const configToSave = {
        ...formData,
        sidebarCollapsed: sidebarCollapsed ? 'true' : 'false',
      };
      await saveSystemConfig(configToSave);
      toast.success(t('settings.enterpriseSaved') || '企业设置已保存');
    } catch (error) {
      console.error('Failed to save system config:', error);
      toast.error(t('settings.saveFailed') || '保存配置失败');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    try {
      const config = await resetSystemConfig('platform');
      if (config) {
        setFormData({ ...formData, ...config });
        toast.success(t('settings.restoredDefault') || '已恢复默认设置');
      }
    } catch (error) {
      console.error('Failed to reset config:', error);
      toast.error(t('settings.resetFailed') || '重置失败');
    }
  };

  const handleLogoUpload = () => {
    toast.info(t('settingsPage.selectImageFile') || '请选择图片文件', {
      description: t('settingsPage.imageFileHint') || '支持 JPG、PNG 格式，建议尺寸 512×512',
    });
  };

  const handleLoginBgUpload = () => {
    toast.info(t('settingsPage.selectBgImage') || '请选择背景图片', {
      description: t('settingsPage.bgImageHint') || '建议尺寸 1920×1080，支持 JPG、PNG',
    });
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
        {/* 企业信息 */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building2Icon className="w-5 h-5 text-primary" />
              {t('settingsPage.enterpriseInfo') || '企业信息'}
            </CardTitle>
            <CardDescription>{t('settingsPage.enterpriseInfoDesc') || '配置企业基本信息'}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>{t('settingsPage.enterpriseName') || '企业名称'}</Label>
                <Input
                  value={formData.enterpriseName}
                  onChange={(e) => setFormData({ ...formData, enterpriseName: e.target.value })}
                  placeholder={t('settingsPage.enterpriseNamePlaceholder') || '请输入企业名称'}
                />
              </div>
              <div className="space-y-2">
                <Label>{t('settingsPage.enterpriseWebsite') || '企业网站'}</Label>
                <Input
                  value={formData.enterpriseWebsite}
                  onChange={(e) => setFormData({ ...formData, enterpriseWebsite: e.target.value })}
                  placeholder={t('settingsPage.enterpriseWebsitePlaceholder') || 'https://www.example.com'}
                />
              </div>
              <div className="space-y-2">
                <Label>{t('settingsPage.enterprisePhone') || '联系电话'}</Label>
                <Input
                  value={formData.enterprisePhone}
                  onChange={(e) => setFormData({ ...formData, enterprisePhone: e.target.value })}
                  placeholder={t('settingsPage.enterprisePhonePlaceholder') || '请输入联系电话'}
                />
              </div>
              <div className="space-y-2">
                <Label>{t('settingsPage.enterpriseEmail') || '企业邮箱'}</Label>
                <Input
                  value={formData.enterpriseEmail}
                  onChange={(e) => setFormData({ ...formData, enterpriseEmail: e.target.value })}
                  placeholder={t('settingsPage.enterpriseEmailPlaceholder') || 'contact@example.com'}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label>{t('settingsPage.enterpriseDescription') || '企业简介'}</Label>
              <Textarea
                value={formData.enterpriseDescription}
                onChange={(e) => setFormData({ ...formData, enterpriseDescription: e.target.value })}
                placeholder={t('settingsPage.enterpriseDescriptionPlaceholder') || '请输入企业简介'}
                rows={3}
              />
            </div>
          </CardContent>
        </Card>

        {/* 平台个性化设置 */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <PaletteIcon className="w-5 h-5 text-primary" />
              {t('settingsPage.platformPersonalization') || '平台个性化'}
            </CardTitle>
            <CardDescription>{t('settingsPage.platformPersonalizationDesc') || '自定义平台的品牌标识和视觉风格'}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Logo 设置 */}
            <div className="space-y-4">
              <Label className="text-base">{t('settingsPage.platformLogo') || '平台 Logo'}</Label>
              <div className="flex items-start gap-6">
                <div className="flex flex-col items-center gap-2">
                  <div className="w-20 h-20 rounded-xl bg-muted/50 border-2 border-dashed border-border flex items-center justify-center overflow-hidden">
                    {formData.logoUrl ? (
                      <img src={formData.logoUrl} alt="Logo" className="w-full h-full object-cover" />
                    ) : (
                      <ImageIcon className="w-8 h-8 text-muted-foreground" />
                    )}
                  </div>
                  <span className="text-xs text-muted-foreground">{t('settingsPage.preview') || '预览效果'}</span>
                </div>
                <div className="flex-1 space-y-3">
                  <Input
                    value={formData.logoUrl}
                    onChange={(e) => setFormData({ ...formData, logoUrl: e.target.value })}
                    placeholder={t('settingsPage.logoUrlPlaceholder') || '输入 Logo 图片 URL'}
                  />
                  <div className="flex gap-2">
                    <Button variant="outline" onClick={handleLogoUpload} className="gap-2">
                      <UploadIcon className="w-4 h-4" />
                      {t('settingsPage.uploadLogo') || '上传 Logo'}
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() => setFormData({ ...formData, logoUrl: '' })}
                      disabled={!formData.logoUrl}
                    >
                      {t('common.clear') || '清除'}
                    </Button>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {t('settingsPage.logoFileHint') || '支持 JPG、PNG、SVG 格式，建议尺寸 512×512px，文件大小不超过 2MB'}
                  </p>
                </div>
              </div>
            </div>

            <div className="h-px bg-border" />

            {/* 平台名称 */}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>{t('settingsPage.platformName') || '平台名称'}</Label>
                <Input
                  value={formData.platformName}
                  onChange={(e) => setFormData({ ...formData, platformName: e.target.value })}
                  placeholder={t('settingsPage.platformNamePlaceholder') || '例如：轻知'}
                />
                <p className="text-xs text-muted-foreground">{t('settingsPage.platformNameDesc') || '显示在页面顶部和登录页'}</p>
              </div>
              <div className="space-y-2">
                <Label>{t('settingsPage.platformSubName') || '平台副标题'}</Label>
                <Input
                  value={formData.platformSubName}
                  onChange={(e) => setFormData({ ...formData, platformSubName: e.target.value })}
                  placeholder={t('settingsPage.platformSubNamePlaceholder') || '例如：LiteKnow'}
                />
                <p className="text-xs text-muted-foreground">{t('settingsPage.platformSubNameDesc') || '显示在平台名称下方'}</p>
              </div>
            </div>

            {/* 品牌预览 */}
            <div className="p-4 bg-muted/50 rounded-lg border border-border">
              <Label className="text-sm text-muted-foreground mb-3 block">{t('settingsPage.brandPreview') || '品牌预览'}</Label>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg overflow-hidden bg-white shadow-sm">
                  {formData.logoUrl ? (
                    <img src={formData.logoUrl} alt="Logo" className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full bg-primary" style={{ backgroundColor: formData.themeColor }} />
                  )}
                </div>
                <div>
                  <p className="font-semibold text-foreground">{formData.platformName || '轻知'}</p>
                  <p className="text-xs text-muted-foreground">{formData.platformSubName || 'LiteKnow'}</p>
                </div>
              </div>
            </div>

            <div className="h-px bg-border" />

            {/* 主题色设置 */}
            <div className="space-y-3">
              <Label className="text-base">{t('settingsPage.themeColor') || '主题色'}</Label>
              <div className="flex flex-wrap gap-3">
                {themeColors.map((color) => (
                  <button
                    key={color.value}
                    onClick={() => setFormData({ ...formData, themeColor: color.value })}
                    className={`group relative w-10 h-10 rounded-lg ${color.class} transition-all ${
                      formData.themeColor === color.value
                        ? 'ring-2 ring-offset-2 ring-primary scale-110'
                        : 'hover:scale-105'
                    }`}
                    title={t('settingsPage.' + color.name) || color.name}
                  >
                    {formData.themeColor === color.value && (
                      <div className="absolute inset-0 flex items-center justify-center">
                        <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                        </svg>
                      </div>
                    )}
                  </button>
                ))}
                <div className="flex items-center gap-2 ml-2">
                  <input
                    type="color"
                    value={formData.themeColor}
                    onChange={(e) => setFormData({ ...formData, themeColor: e.target.value })}
                    className="w-10 h-10 rounded-lg cursor-pointer border-0 p-0"
                  />
                  <span className="text-sm text-muted-foreground">{t('settingsPage.custom') || '自定义'}</span>
                </div>
              </div>
            </div>

            <div className="h-px bg-border" />

            {/* 登录页背景 */}
            <div className="space-y-3">
              <Label className="text-base">{t('settingsPage.loginBg') || '登录页背景'}</Label>
              <div className="flex gap-4">
                <div
                  className={`w-40 h-24 rounded-lg border-2 border-dashed flex flex-col items-center justify-center cursor-pointer transition-colors ${
                    formData.loginBgUrl ? 'border-primary bg-primary/5' : 'border-border hover:border-primary'
                  }`}
                  onClick={handleLoginBgUpload}
                >
                  {formData.loginBgUrl ? (
                    <img src={formData.loginBgUrl} alt={t('settingsPage.bg') || '背景'} className="w-full h-full object-cover rounded-lg" />
                  ) : (
                    <>
                      <ImageIcon className="w-6 h-6 text-muted-foreground mb-1" />
                      <span className="text-xs text-muted-foreground">{t('settingsPage.clickToUpload') || '点击上传'}</span>
                    </>
                  )}
                </div>
                <div className="flex-1 space-y-2">
                  <Input
                    value={formData.loginBgUrl}
                    onChange={(e) => setFormData({ ...formData, loginBgUrl: e.target.value })}
                    placeholder={t('settingsPage.bgUrlPlaceholder') || '输入背景图片 URL'}
                  />
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={handleLoginBgUpload} className="gap-1">
                      <UploadIcon className="w-3.5 h-3.5" />
                      {t('settingsPage.uploadBg') || '上传背景'}
                    </Button>
                    {formData.loginBgUrl && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setFormData({ ...formData, loginBgUrl: '' })}
                      >
                        {t('settingsPage.useDefault') || '使用默认'}
                      </Button>
                    )}
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {t('settingsPage.bgImageSizeHint') || '建议尺寸 1920×1080px，支持 JPG、PNG 格式'}
                  </p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 界面配置 */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MonitorIcon className="w-5 h-5 text-primary" />
              {t('settingsPage.interfaceConfig') || '界面配置'}
            </CardTitle>
            <CardDescription>{t('settingsPage.interfaceConfigDesc') || '配置系统界面语言和显示选项'}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>{t('settingsPage.defaultLanguage') || '默认语言'}</Label>
                <Select value={formData.language} onValueChange={(v) => setFormData({ ...formData, language: v })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="zh-CN">{t('common.simplifiedChinese') || '简体中文'}</SelectItem>
                    <SelectItem value="en-US">English</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>{t('settingsPage.timezone') || '时区设置'}</Label>
                <Select value={formData.timezone} onValueChange={(v) => setFormData({ ...formData, timezone: v })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Asia/Shanghai">Asia/Shanghai (GMT+8)</SelectItem>
                    <SelectItem value="Asia/Hong_Kong">Asia/Hong Kong (GMT+8)</SelectItem>
                    <SelectItem value="America/New_York">America/New York (GMT-5)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex items-center justify-between p-4 border rounded-lg">
              <div>
                <p className="font-medium">{t('settingsPage.sidebarCollapsed') || '侧边栏默认收起'}</p>
                <p className="text-sm text-muted-foreground">{t('settingsPage.sidebarCollapsedDesc') || '登录后侧边栏默认处于收起状态'}</p>
              </div>
              <Switch checked={sidebarCollapsed} onCheckedChange={setSidebarCollapsed} />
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