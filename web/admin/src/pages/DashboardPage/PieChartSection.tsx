import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { PieChartIcon } from 'lucide-react';
import { useTranslation } from '@/hooks/use-translation';

interface IKbUsageItem {
  name: string;
  value: number;
}

export default function PieChartSection() {
  const { t } = useTranslation();
  const [data, setData] = useState<IKbUsageItem[]>([]);

  useEffect(() => {
    const statsData = sessionStorage.getItem('__global_liteknow_dashboardStats');
    if (statsData) {
      const stats = JSON.parse(statsData);
      setData(stats.kbUsageDistribution || []);
    }
  }, []);

  const option: EChartsOption = {
    tooltip: {
      trigger: 'item',
      formatter: (params: any) => {
        return `${params.name}<br/>${t('dashboard.usageCount') || '使用次数'}: ${params.value}<br/>${t('dashboard.proportion') || '占比'}: ${params.percent}%`;
      },
    },
    legend: {
      type: 'scroll',
      bottom: 0,
      left: 'center',
      itemWidth: 10,
      itemHeight: 10,
      textStyle: {
        fontSize: 12,
        color: '#64748b',
      },
    },
    color: ['#2563eb', '#22c55e', '#f59e0b', '#ef4444', '#8b5cf6'],
    series: [
      {
        type: 'pie',
        radius: ['45%', '70%'],
        center: ['50%', '45%'],
        avoidLabelOverlap: true,
        itemStyle: {
          borderRadius: 6,
          borderColor: '#fff',
          borderWidth: 2,
        },
        label: {
          show: false,
        },
        emphasis: {
          label: {
            show: false,
          },
          itemStyle: {
            shadowBlur: 10,
            shadowOffsetX: 0,
            shadowColor: 'rgba(0, 0, 0, 0.2)',
          },
        },
        labelLine: {
          show: false,
        },
        data: data,
      },
    ],
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.2 }}
    >
      <Card className="h-full">
        <CardHeader className="pb-2">
          <CardTitle className="text-base font-semibold flex items-center gap-2">
            <PieChartIcon className="w-4 h-4 text-primary" />
            {t('dashboard.kbUsage') || '知识库使用占比'}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ReactECharts
            option={option}
            theme="ud"
            className="h-[300px]"
            style={{ height: 300 }}
          />
        </CardContent>
      </Card>
    </motion.div>
  );
}
