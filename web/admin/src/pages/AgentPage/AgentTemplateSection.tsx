import React, { useEffect, useState } from 'react';
import { listPositions, AiPosition } from '@/api/position';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useTranslation } from '@/hooks/use-translation';
import {
  Building2,
  BookOpen,
  Headphones,
  BarChart3,
  Server,
  Users,
  TrendingUp,
  FileText,
  Code2,
  Receipt,
  Kanban,
  Shield,
  Bot,
} from 'lucide-react';
import logger from '@/lib/logger';

const iconMap: Record<string, React.ReactNode> = {
  Building2: <Building2 className="w-6 h-6" />,
  BookOpen: <BookOpen className="w-6 h-6" />,
  HeadphonesIcon: <Headphones className="w-6 h-6" />,
  Headphones: <Headphones className="w-6 h-6" />,
  BarChart3: <BarChart3 className="w-6 h-6" />,
  Server: <Server className="w-6 h-6" />,
  Users: <Users className="w-6 h-6" />,
  TrendingUp: <TrendingUp className="w-6 h-6" />,
  FileText: <FileText className="w-6 h-6" />,
  Code: <Code2 className="w-6 h-6" />,
  Code2: <Code2 className="w-6 h-6" />,
  Receipt: <Receipt className="w-6 h-6" />,
  Kanban: <Kanban className="w-6 h-6" />,
  Shield: <Shield className="w-6 h-6" />,
  Bot: <Bot className="w-6 h-6" />,
};

export default function AiPositionSection() {
  const { t } = useTranslation();
  const [templates, setTemplates] = useState<AiPosition[]>([]);
  const [loading, setLoading] = useState(true);

  const translateCategory = (cat: string) => {
    const key = `agent.category.${cat}`;
    return t(key) || cat;
  };

  useEffect(() => {
    listPositions()
      .then(setTemplates)
      .catch((err) => {
        logger.error('获取模板列表失败:', err);
      })
      .finally(() => setLoading(false));
  }, []);

  const handleUseTemplate = (templateId: string) => {
    logger.info('使用模板:', String(templateId));
  };

  if (loading) {
    return (
      <section className="w-full">
        <div className="flex items-center justify-center py-12">
          <span className="text-muted-foreground">加载中...</span>
        </div>
      </section>
    );
  }

  if (templates.length === 0) {
    return (
      <section className="w-full">
        <div className="flex items-center justify-center py-12">
          <span className="text-muted-foreground">暂无模板</span>
        </div>
      </section>
    );
  }

  return (
    <section className="w-full">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {templates.map((template) => (
          <Card
            key={template.id}
            className="group hover:shadow-md transition-all duration-200 cursor-pointer"
          >
            <CardHeader className="pb-3">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center text-primary group-hover:bg-primary group-hover:text-primary-foreground transition-colors duration-200">
                    {iconMap[template.icon] || <Bot className="w-6 h-6" />}
                  </div>
                  <div>
                    <h3 className="font-semibold text-foreground">{template.name}</h3>
                    <Badge variant="secondary" className="mt-1 text-xs">
                      {translateCategory(template.category)}
                    </Badge>
                  </div>
                </div>
              </div>
            </CardHeader>
            <CardContent className="pt-0">
              <p className="text-sm text-muted-foreground line-clamp-2 mb-4">
                {template.description}
              </p>
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">
                  使用 {template.usageCount ?? 0} 次
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleUseTemplate(template.id)}
                >
                  使用模板
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </section>
  );
}
