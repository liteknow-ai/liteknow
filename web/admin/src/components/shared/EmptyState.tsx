import React from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { FileQuestion } from "lucide-react";

interface EmptyStateProps {
  /** 空状态图标 */
  icon?: React.ReactNode;
  /** 空状态标题 */
  title: string;
  /** 空状态描述 */
  description?: string;
  /** 操作按钮 */
  action?: {
    label: string;
    onClick: () => void;
  };
  /** 自定义类名 */
  className?: string;
}

/**
 * 统一空状态组件
 * - 垂直居中显示
 * - 包含图标、标题、描述、操作按钮
 */
export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center py-12 px-4 text-center",
        className
      )}
    >
      {/* 图标容器 */}
      <div className="flex items-center justify-center w-16 h-16 bg-muted rounded-2xl mb-4">
        {icon || <FileQuestion className="w-8 h-8 text-muted-foreground" />}
      </div>

      {/* 标题 */}
      <h3 className="text-base font-medium text-foreground mb-1">{title}</h3>

      {/* 描述 */}
      {description && (
        <p className="text-sm text-muted-foreground max-w-sm">{description}</p>
      )}

      {/* 操作按钮 */}
      {action && (
        <Button onClick={action.onClick} className="mt-4">
          {action.label}
        </Button>
      )}
    </div>
  );
}

export default EmptyState;
