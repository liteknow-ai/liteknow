import React, { useState, useEffect } from 'react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { TrendingUpIcon, Loader2 } from 'lucide-react';
import { useTranslation } from '@/hooks/use-translation';

interface DailyQaTrend {
  date: string;
  count: number;
}

export default function TrendChartSection() {
  const { t } = useTranslation();
  const [dailyQaTrend, setDailyQaTrend] = useState<DailyQaTrend[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // TODO: 接入真实仪表盘 API
    setLoading(false);
  }, []);

  const option: EChartsOption = {
    tooltip: {
      trigger: 'axis',
      backgroundColor: '#ffffff',
      borderColor: '#e2e8f0',
      borderWidth: 1,
      textStyle: {
        color: '#1e293b',
      },
      formatter: (params: any) => {
        const data = params[0];
        return `<div style="font-weight: 500;">${data.name}</div><div style="color: #2563eb;">${t('dashboard.qaVolume') || '问答量'}: ${data.value} ${t('dashboard.qaSessions') || '次'}</div>`;
      },
    },
    grid: {
      left: '3%',
      right: '4%',
      bottom: '3%',
      top: '10%',
      containLabel: true,
    },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: dailyQaTrend.map((item) => item.date),
      axisLine: {
        lineStyle: {
          color: '#e2e8f0',
        },
      },
      axisLabel: {
        color: '#64748b',
        fontSize: 12,
      },
    },
    yAxis: {
      type: 'value',
      axisLine: {
        show: false,
      },
      axisTick: {
        show: false,
      },
      splitLine: {
        lineStyle: {
          color: '#f1f5f9',
          type: 'dashed',
        },
      },
      axisLabel: {
        color: '#64748b',
        fontSize: 12,
      },
    },
    series: [
      {
        name: t('dashboard.qaVolume') || '问答量',
        type: 'line',
        smooth: true,
        symbol: 'circle',
        symbolSize: 8,
        sampling: 'average',
        itemStyle: {
          color: '#2563eb',
        },
        lineStyle: {
          width: 3,
          color: '#2563eb',
        },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: 'rgba(37, 99, 235, 0.3)' },
              { offset: 1, color: 'rgba(37, 99, 235, 0.05)' },
            ],
          },
        },
        data: dailyQaTrend.map((item) => item.count),
      },
    ],
  };

  // 计算增长率
  const todayCount = dailyQaTrend[dailyQaTrend.length - 1]?.count || 0;
  const yesterdayCount = dailyQaTrend[dailyQaTrend.length - 2]?.count || 0;
  const growthRate = yesterdayCount > 0 
    ? ((todayCount - yesterdayCount) / yesterdayCount * 100).toFixed(1)
    : '0';
  const isPositive = Number(growthRate) >= 0;

  return (
    <Card className="w-full">
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <div className="flex items-center gap-2">
          <div className="p-2 bg-primary/10 rounded-lg">
            <TrendingUpIcon className="w-5 h-5 text-primary" />
          </div>
          <div>
            <CardTitle className="text-base font-semibold">{t('dashboard.qaTrend') || '近7天问答趋势'}</CardTitle>
            <p className="text-xs text-muted-foreground mt-0.5">
              {t('dashboard.todayQa') || '今日'}: <span className="font-medium text-foreground">{todayCount}</span> {t('dashboard.qaSessions') || '次问答'}
            </p>
          </div>
        </div>
        <div className={`flex items-center gap-1 text-sm font-medium ${isPositive ? 'text-success' : 'text-destructive'}`}>
          <span>{isPositive ? '+' : ''}{growthRate}%</span>
          <span className="text-xs text-muted-foreground">{t('dashboard.vsYesterday') || '较昨日'}</span>
        </div>
      </CardHeader>
      <CardContent>
        <ReactECharts option={option} theme="ud" className="h-[300px]" />
      </CardContent>
    </Card>
  );
}
