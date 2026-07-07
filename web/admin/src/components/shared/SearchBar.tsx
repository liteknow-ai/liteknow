import React from "react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Search } from "lucide-react";

interface SearchBarProps {
  /** 搜索值 */
  value?: string;
  /** 搜索值变化回调 */
  onChange?: (value: string) => void;
  /** 搜索 placeholder */
  placeholder?: string;
  /** 搜索事件回调 */
  onSearch?: (value: string) => void;
  /** 筛选区域 */
  filters?: React.ReactNode;
  /** 自定义类名 */
  className?: string;
}

/**
 * 统一搜索栏组件
 * - 相对定位搜索图标
 * - Input 组件
 * - 可选筛选区域
 * - 自适应布局
 */
export function SearchBar({
  value,
  onChange,
  placeholder = "搜索...",
  onSearch,
  filters,
  className,
}: SearchBarProps) {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onChange?.(e.target.value);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && onSearch) {
      onSearch(value || "");
    }
  };

  return (
    <div className={cn("flex flex-col sm:flex-row gap-3", className)}>
      {/* 搜索输入区域 - 自适应填充剩余空间 */}
      <div className="relative flex-1 min-w-0">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
        <Input
          value={value}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="h-9 pl-9 pr-4 w-full"
        />
      </div>

      {/* 筛选区域 */}
      {filters && (
        <div className="flex items-center gap-2 flex-shrink-0">{filters}</div>
      )}
    </div>
  );
}

export default SearchBar;
