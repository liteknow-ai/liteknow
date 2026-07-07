import React from 'react';
import ReactECharts from 'echarts-for-react';
import type { EChartsOption } from 'echarts';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { TrendingUpIcon, TargetIcon, ActivityIcon, BrainCircuitIcon } from 'lucide-react';
import type { ITrainedModel } from '@/data/mock-data';

interface IModelEvaluationSectionProps {
  model?: ITrainedModel;
}

const ModelEvaluationSection: React.FC<IModelEvaluationSectionProps> = ({ model }) => {
  const defaultCurves = {
    steps: [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000],
    loss: [0.85, 0.72, 0.61, 0.52, 0.45, 0.38, 0.32, 0.27, 0.24, 0.23],
    accuracy: [0.45, 0.52, 0.61, 0.68, 0.74, 0.79, 0.83, 0.87, 0.89, 0.91],
  };

  const curves = model?.evaluationCurves || defaultCurves;
  const metrics = model?.metrics || { accuracy: 0.91, loss: 0.23, perplexity: 1.26 };

  const lossOption: EChartsOption = {
    tooltip: {
      trigger: 'axis',
      formatter: (params: any) => {
        const step = params[0].axisValue;
        const loss = params[0].value;
        return `Step: ${step}<br/>Loss: ${loss.toFixed(4)}`;
      },
    },
    legend: {
      type: 'scroll',
      bottom: 0,
      data: ['训练损失'],
    },
    grid: {
      left: '3%',
      right: '4%',
      bottom: '15%',
      top: '10%',
      containLabel: true,
    },
    xAxis: {
      type: 'category',
      name: '训练步数',
      nameLocation: 'middle',
      nameGap: 30,
      data: curves.steps.map(String),
      boundaryGap: false,
    },
    yAxis: {
      type: 'value',
      name: 'Loss',
      min: 0,
      splitLine: {
        lineStyle: {
          color: '#f0f0f0',
        },
      },
    },
    series: [
      {
        name: '训练损失',
        type: 'line',
        data: curves.loss,
        smooth: true,
        symbol: 'circle',
        symbolSize: 6,
        lineStyle: {
          width: 3,
          color: '#ef4444',
        },
        itemStyle: {
          color: '#ef4444',
        },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: 'rgba(239, 68, 68, 0.3)' },
              { offset: 1, color: 'rgba(239, 68, 68, 0.05)' },
            ],
          },
        },
      },
    ],
  };

  const accuracyOption: EChartsOption = {
    tooltip: {
      trigger: 'axis',
      formatter: (params: any) => {
        const step = params[0].axisValue;
        const acc = params[0].value;
        return `Step: ${step}<br/>Accuracy: ${(acc * 100).toFixed(2)}%`;
      },
    },
    legend: {
      type: 'scroll',
      bottom: 0,
      data: ['准确率'],
    },
    grid: {
      left: '3%',
      right: '4%',
      bottom: '15%',
      top: '10%',
      containLabel: true,
    },
    xAxis: {
      type: 'category',
      name: '训练步数',
      nameLocation: 'middle',
      nameGap: 30,
      data: curves.steps.map(String),
      boundaryGap: false,
    },
    yAxis: {
      type: 'value',
      name: 'Accuracy',
      min: 0,
      max: 1,
      axisLabel: {
        formatter: (value: number) => `${(value * 100).toFixed(0)}%`,
      },
      splitLine: {
        lineStyle: {
          color: '#f0f0f0',
        },
      },
    },
    series: [
      {
        name: '准确率',
        type: 'line',
        data: curves.accuracy,
        smooth: true,
        symbol: 'circle',
        symbolSize: 6,
        lineStyle: {
          width: 3,
          color: '#22c55e',
        },
        itemStyle: {
          color: '#22c55e',
        },
        areaStyle: {
          color: {
            type: 'linear',
            x: 0,
            y: 0,
            x2: 0,
            y2: 1,
            colorStops: [
              { offset: 0, color: 'rgba(34, 197, 94, 0.3)' },
              { offset: 1, color: 'rgba(34, 197, 94, 0.05)' },
            ],
          },
        },
      },
    ],
  };

  const combinedOption: EChartsOption = {
    tooltip: {
      trigger: 'axis',
      formatter: (params: any) => {
        const step = params[0].axisValue;
        let result = `Step: ${step}<br/>`;
        params.forEach((param: any) => {
          const value = param.seriesName === '准确率' ? `${(param.value * 100).toFixed(2)}%` : param.value.toFixed(4);
          result += `${param.marker} ${param.seriesName}: ${value}<br/>`;
        });
        return result;
      },
    },
    legend: {
      type: 'scroll',
      bottom: 0,
      data: ['训练损失', '准确率'],
    },
    grid: {
      left: '3%',
      right: '4%',
      bottom: '15%',
      top: '15%',
      containLabel: true,
    },
    xAxis: {
      type: 'category',
      name: '训练步数',
      nameLocation: 'middle',
      nameGap: 30,
      data: curves.steps.map(String),
      boundaryGap: false,
    },
    yAxis: [
      {
        type: 'value',
        name: 'Loss',
        min: 0,
        position: 'left',
        axisLine: {
          lineStyle: {
            color: '#ef4444',
          },
        },
        splitLine: {
          lineStyle: {
            color: '#f0f0f0',
          },
        },
      },
      {
        type: 'value',
        name: 'Accuracy',
        min: 0,
        max: 1,
        position: 'right',
        axisLabel: {
          formatter: (value: number) => `${(value * 100).toFixed(0)}%`,
        },
        axisLine: {
          lineStyle: {
            color: '#22c55e',
          },
        },
      },
    ],
    series: [
      {
        name: '训练损失',
        type: 'line',
        data: curves.loss,
        smooth: true,
        symbol: 'circle',
        symbolSize: 6,
        lineStyle: {
          width: 3,
          color: '#ef4444',
        },
        itemStyle: {
          color: '#ef4444',
        },
      },
      {
        name: '准确率',
        type: 'line',
        yAxisIndex: 1,
        data: curves.accuracy,
        smooth: true,
        symbol: 'circle',
        symbolSize: 6,
        lineStyle: {
          width: 3,
          color: '#22c55e',
        },
        itemStyle: {
          color: '#22c55e',
        },
      },
    ],
  };

  return (
    <div className="w-full space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">最终准确率</p>
                <p className="text-2xl font-bold mt-1">{(metrics.accuracy * 100).toFixed(2)}%</p>
              </div>
              <div className="w-12 h-12 rounded-lg bg-green-100 flex items-center justify-center">
                <TargetIcon className="w-6 h-6 text-green-600" />
              </div>
            </div>
            <div className="mt-4 flex items-center gap-2">
              <Badge className="text-xs bg-green-100 text-green-700 hover:bg-green-100">
                <TrendingUpIcon className="w-3 h-3 mr-1" />
                优秀
              </Badge>
              <span className="text-xs text-muted-foreground">超过 90% 基准线</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">最终损失</p>
                <p className="text-2xl font-bold mt-1">{metrics.loss.toFixed(4)}</p>
              </div>
              <div className="w-12 h-12 rounded-lg bg-red-100 flex items-center justify-center">
                <ActivityIcon className="w-6 h-6 text-red-600" />
              </div>
            </div>
            <div className="mt-4 flex items-center gap-2">
              <Badge className="text-xs bg-green-100 text-green-700 hover:bg-green-100">
                <TrendingUpIcon className="w-3 h-3 mr-1" />
                收敛良好
              </Badge>
              <span className="text-xs text-muted-foreground">损失持续下降</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">困惑度 (PPL)</p>
                <p className="text-2xl font-bold mt-1">{metrics.perplexity.toFixed(2)}</p>
              </div>
              <div className="w-12 h-12 rounded-lg bg-blue-100 flex items-center justify-center">
                <BrainCircuitIcon className="w-6 h-6 text-blue-600" />
              </div>
            </div>
            <div className="mt-4 flex items-center gap-2">
              <Badge variant="secondary" className="text-xs">
                正常范围
              </Badge>
              <span className="text-xs text-muted-foreground">模型表现稳定</span>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">训练曲线对比</CardTitle>
        </CardHeader>
        <CardContent>
          <ReactECharts
            option={combinedOption}
            theme="ud"
            className="h-[350px]"
          />
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">损失曲线 (Loss)</CardTitle>
          </CardHeader>
          <CardContent>
            <ReactECharts
              option={lossOption}
              theme="ud"
              className="h-[300px]"
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">准确率曲线 (Accuracy)</CardTitle>
          </CardHeader>
          <CardContent>
            <ReactECharts
              option={accuracyOption}
              theme="ud"
              className="h-[300px]"
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default ModelEvaluationSection;
