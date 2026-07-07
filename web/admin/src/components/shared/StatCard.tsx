import React from "react";
import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { TrendingUp, TrendingDown } from "lucide-react";

interface StatCardProps {
  /** 统计标签 */
  label: string;
  /** 统计数值 */
  value: string | number;
  /** 趋势变化文本 */
  trend?: string;
  /** 趋势是否上升 */
  trendUp?: boolean;
  /** 右侧图标 */
  icon: React.ReactNode;
  /** 自定义类名 */
  className?: string;
}

/**
 * 统一统计卡片组件
 * - 左侧: 标签 + 数值 + 可选趋势
 * - 右侧: 图标容器
 */
export function StatCard({
  label,
  value,
  trend,
  trendUp,
  icon,
  className,
}: StatCardProps) {
  return (
    <Card className={cn("hover:shadow-md transition-shadow", className)}>
      <CardContent className="p-5">
        <div className="flex items-start justify-between gap-4">
          {/* 左侧: 标签 + 数值 + 趋势 */}
          <div className="flex flex-col min-w-0">
            <span className="text-sm text-muted-foreground truncate">{label}</span>
            <span className="text-2xl font-bold text-foreground mt-1">{value}</span>
            
            {/* 趋势显示 */}
            {trend && (
              <div className="flex items-center gap-1 mt-2">
                {trendUp ? (
                  <TrendingUp className="w-3.5 h-3.5 text-success" />
                ) : (
                  <TrendingDown className="w-3.5 h-3.5 text-destructive" />
                )}
                <span
                  className={cn(
                    "text-xs font-medium",
                    trendUp ? "text-success" : "text-destructive"
                  )}
                >
                  {trend}
                </span>
              </div>
            )}
          </div>

          {/* 右侧: 图标容器 */}
          <div className="flex items-center justify-center w-10 h-10 bg-primary/10 rounded-xl shrink-0">
            {icon}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export default StatCard;
