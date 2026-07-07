import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useTranslation } from '@/hooks/use-translation';

const NotFound = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();

  return (
    <div className="min-h-screen flex items-center justify-center bg-muted/50">
      <div className="text-center">
        <h1 className="text-8xl font-bold text-primary mb-4">404</h1>
        <p className="text-xl text-muted-foreground mb-2">{t('notFound.title') || '页面未找到'}</p>
        <p className="text-sm text-muted-foreground/60 mb-8">{t('notFound.description') || '抱歉，您访问的页面不存在'}</p>
        <Button onClick={() => navigate('/')} className="px-6">
          {t('notFound.backHome') || '返回首页'}
        </Button>
      </div>
    </div>
  );
};

export default NotFound;
