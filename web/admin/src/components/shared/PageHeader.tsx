import React from "react";
import { cn } from "@/lib/utils";
import { ArrowLeft } from "lucide-react";

interface PageHeaderProps {
  /** 返回按钮点击事件 */
  onBack?: () => void;
  /** 左侧图标 */
  icon?: React.ReactNode;
  /** 页面标题 */
  title: string;
  /** 页面描述 */
  description?: string;
  /** 右侧操作按钮区域 */
  actions?: React.ReactNode;
  /** 是否显示分隔线 */
  showDivider?: boolean;
  /** 自定义类名 */
  className?: string;
}

/**
 * 统一页面头部组件
 * - 左侧: 可选返回按钮 + 图标 + 标题 + 描述
 * - 右侧: 操作按钮区域（统一靠右对齐）
 * - 响应式布局
 */
export function PageHeader({
  onBack,
  icon,
  title,
  description,
  actions,
  showDivider = false,
  className,
}: PageHeaderProps) {
  return (
    <div
      className={cn(
        "w-full flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4",
        showDivider && "pb-4 border-b border-border",
        className
      )}
    >
      {/* 左侧区域 */}
      <div className="flex items-center gap-3">
        {/* 返回按钮 - 固定在最左侧 */}
        {onBack && (
          <button
            onClick={onBack}
            className="flex items-center justify-center w-9 h-9 rounded-lg bg-muted hover:bg-muted/80 transition-colors"
            title="返回"
          >
            <ArrowLeft className="w-4 h-4 text-muted-foreground" />
          </button>
        )}

        {/* 图标容器 - 在返回按钮右侧 */}
        {icon && (
          <div className="flex items-center justify-center w-12 h-12 rounded-xl bg-gradient-to-br from-primary/80 to-primary shadow-lg shadow-primary/20 shrink-0">
            {icon}
          </div>
        )}

        {/* 标题和描述 - 在图标右侧 */}
        <div className="flex flex-col min-w-0">
          <h1 className="text-2xl font-bold text-foreground">{title}</h1>
          {description && (
            <p className="text-sm text-muted-foreground mt-0.5">{description}</p>
          )}
        </div>
      </div>

      {/* 右侧操作区域 - 统一靠右对齐 */}
      {actions && (
        <div className="flex items-center justify-end gap-2">
          {actions}
        </div>
      )}
    </div>
  );
}

export default PageHeader;