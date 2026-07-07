import React from 'react';
import { motion } from 'framer-motion';
import { GlobeIcon, ImageIcon, TypeIcon, PaletteIcon, InfoIcon } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Separator } from '@/components/ui/separator';
import logger from '@/lib/logger';
import { useTranslation } from '@/hooks/use-translation';

const containerVariants = {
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

export default function GeneralConfigSection() {
  const { t } = useTranslation();
  const [systemName, setSystemName] = React.useState('LiteKnow 轻知');
  const [systemDesc, setSystemDesc] = React.useState('AI工作台');
  const [logoUrl, setLogoUrl] = React.useState('');
  const [faviconUrl, setFaviconUrl] = React.useState('');
  const [enableNotifications, setEnableNotifications] = React.useState(true);
  const [enableAutoSave, setEnableAutoSave] = React.useState(true);
  const [language, setLanguage] = React.useState('zh-CN');

  const handleSave = () => {
    // 模拟保存
    logger.info(t('settingsPage.savingGeneralSettings') || '保存通用设置');
  };

  return (
    <motion.div variants={containerVariants} initial="hidden" animate="visible">
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <div className="p-2 bg-primary/10 rounded-lg">
              <GlobeIcon className="w-5 h-5 text-primary" />
            </div>
            <div>
              <CardTitle className="text-base font-semibold">{t('settingsPage.general') || '通用设置'}</CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                {t('settingsPage.generalDesc') || '配置系统的基本信息和显示选项'}
              </p>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* 系统名称 */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <TypeIcon className="w-4 h-4 text-muted-foreground" />
              <Label htmlFor="system-name" className="text-sm font-medium">
                {t('settingsPage.systemName') || '系统名称'}
              </Label>
            </div>
            <Input
              id="system-name"
              value={systemName}
              onChange={(e) => setSystemName(e.target.value)}
              placeholder={t('settingsPage.systemNamePlaceholder') || '输入系统名称'}
            />
            <p className="text-xs text-muted-foreground">
              {t('settingsPage.systemNameDesc') || '显示在浏览器标签页和系统顶部的名称'}
            </p>
          </div>

          <Separator />

          {/* 系统描述 */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <InfoIcon className="w-4 h-4 text-muted-foreground" />
              <Label htmlFor="system-desc" className="text-sm font-medium">
                {t('settingsPage.systemDesc') || '系统描述'}
              </Label>
            </div>
            <Input
              id="system-desc"
              value={systemDesc}
              onChange={(e) => setSystemDesc(e.target.value)}
              placeholder={t('settingsPage.systemDescPlaceholder') || '输入系统描述'}
            />
            <p className="text-xs text-muted-foreground">
              {t('settingsPage.systemDescInfo') || '显示在系统标题下方的简短描述'}
            </p>
          </div>

          <Separator />

          {/* Logo 设置 */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-muted-foreground" />
              <Label htmlFor="logo-url" className="text-sm font-medium">
                {t('settingsPage.logo') || 'Logo 图片'}
              </Label>
            </div>
            <div className="flex gap-3">
              <div className="w-16 h-16 rounded-lg bg-primary/10 flex items-center justify-center border-2 border-dashed border-primary/30">
                <span className="text-primary font-bold text-lg">AI</span>
              </div>
              <div className="flex-1 space-y-2">
                <Input
                  id="logo-url"
                  value={logoUrl}
                  onChange={(e) => setLogoUrl(e.target.value)}
                  placeholder={t('settingsPage.logoPlaceholder') || '输入Logo图片URL或上传'}
                />
                <div className="flex gap-2">
                  <Button variant="outline" size="sm">
                    {t('settingsPage.uploadLogo') || '上传图片'}
                  </Button>
                  <Button variant="ghost" size="sm">
                    {t('settingsPage.restoreDefault') || '恢复默认'}
                  </Button>
                </div>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              {t('settingsPage.logoDesc') || '推荐尺寸: 128x128 像素，支持 PNG、SVG 格式'}
            </p>
          </div>

          <Separator />

          {/* 功能开关 */}
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <PaletteIcon className="w-4 h-4 text-muted-foreground" />
              <Label className="text-sm font-medium">{t('settingsPage.featureOptions') || '功能选项'}</Label>
            </div>
            
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <p className="text-sm font-medium">{t('settingsPage.systemNotification') || '系统通知'}</p>
                  <p className="text-xs text-muted-foreground">{t('settingsPage.systemNotificationDesc') || '启用后，系统将发送重要通知和提醒'}</p>
                </div>
                <Switch checked={enableNotifications} onCheckedChange={setEnableNotifications} />
              </div>
              
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <p className="text-sm font-medium">{t('settingsPage.autoSave') || '自动保存'}</p>
                  <p className="text-xs text-muted-foreground">{t('settingsPage.autoSaveDesc') || '自动保存编辑中的内容，防止数据丢失'}</p>
                </div>
                <Switch checked={enableAutoSave} onCheckedChange={setEnableAutoSave} />
              </div>
            </div>
          </div>

          <Separator />

          {/* 保存按钮 */}
          <div className="flex justify-end">
            <Button onClick={handleSave}>
              {t('settingsPage.saveSettings') || '保存设置'}
            </Button>
          </div>
        </CardContent>
      </Card>
    </motion.div>
  );
}
