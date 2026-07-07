import React from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import SettingsLayout from './SettingsLayout';
import { useTranslation } from '@/hooks/use-translation';

export default function NotificationSettingsPage() {
  const { t } = useTranslation();
  const handleSave = () => {
    toast.success(t('settings.notificationSaved') || '通知设置已保存');
  };

  return (
    <SettingsLayout>
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>{t('settingsPage.emailServerConfig') || '邮件服务器配置'}</CardTitle>
            <CardDescription>{t('settingsPage.emailServerConfigDesc') || '配置系统发送邮件的SMTP服务器'}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>{t('settingsPage.smtpServer') || 'SMTP服务器地址'}</Label>
                <Input defaultValue="smtp.company.com" />
              </div>
              <div className="space-y-2">
                <Label>{t('settingsPage.smtpPort') || 'SMTP端口'}</Label>
                <Input defaultValue="587" />
              </div>
            </div>
            <div className="space-y-2">
              <Label>{t('settingsPage.senderEmail') || '发件人邮箱'}</Label>
              <Input defaultValue="noreply@company.com" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t('settingsPage.notificationRules') || '通知订阅规则'}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between p-4 border rounded-lg">
              <div>
                <p className="font-medium">{t('settingsPage.systemAnnouncement') || '系统公告通知'}</p>
                <p className="text-sm text-muted-foreground">{t('settingsPage.systemAnnouncementDesc') || '接收系统更新和维护公告'}</p>
              </div>
              <Switch defaultChecked />
            </div>
            <div className="flex items-center justify-between p-4 border rounded-lg">
              <div>
                <p className="font-medium">{t('settingsPage.knowledgeUpdateNotification') || '知识库更新通知'}</p>
                <p className="text-sm text-muted-foreground">{t('settingsPage.knowledgeUpdateNotificationDesc') || '文档更新时接收通知'}</p>
              </div>
              <Switch />
            </div>
          </CardContent>
        </Card>

        <div className="flex justify-end">
          <Button onClick={handleSave}>{t('settingsPage.saveSettings') || '保存设置'}</Button>
        </div>
      </div>
    </SettingsLayout>
  );
}
