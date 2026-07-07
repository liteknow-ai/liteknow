import React, { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Settings2Icon, AlertCircleIcon } from 'lucide-react';
import type { ConfigFieldDef } from '@/api/mcp';

interface McpPluginConfigDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pluginName: string;
  configSchema: ConfigFieldDef[];
  onConfirm: (name: string, config: Record<string, string>) => void;
  loading?: boolean;
  actionLabel?: string;
  /** 默认实例名称 */
  defaultName?: string;
  /** 已有的配置值（编辑时传入） */
  configValues?: Record<string, string>;
}

const McpPluginConfigDialog: React.FC<McpPluginConfigDialogProps> = ({
  open,
  onOpenChange,
  pluginName,
  configSchema,
  onConfirm,
  loading,
  actionLabel,
  defaultName,
  configValues,
}) => {
  const [instanceName, setInstanceName] = useState('');
  const [values, setValues] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [nameError, setNameError] = useState('');

  // 判断字段是否可见
  const isFieldVisible = (field: ConfigFieldDef): boolean => {
    if (!field.visibleWhen) return true;
    return values[field.visibleWhen.field] === field.visibleWhen.equals;
  };

  // 当前可见的字段列表
  const visibleFields = configSchema.filter(isFieldVisible);

  useEffect(() => {
    if (open) {
      setInstanceName(defaultName || pluginName);
      const initial: Record<string, string> = {};
      for (const field of configSchema) {
        // 将所有值转换为字符串（后端 config 可能返回 number 类型）
        const rawValue = configValues?.[field.key];
        const strValue = rawValue != null ? String(rawValue) : '';
        const defaultValue = field.default_value ?? '';
        initial[field.key] = strValue !== '' ? strValue : defaultValue;
      }
      setValues(initial);
      setErrors({});
      setNameError('');
    }
  }, [open, configSchema, pluginName, defaultName, configValues]);

  const validate = (): boolean => {
    let valid = true;
    const newErrors: Record<string, string> = {};

    if (!instanceName.trim()) {
      setNameError('实例名称不能为空');
      valid = false;
    } else {
      setNameError('');
    }

    for (const field of visibleFields) {
      if (field.required && !values[field.key]?.trim()) {
        newErrors[field.key] = `${field.label} 为必填项`;
        valid = false;
      }
    }
    setErrors(newErrors);
    return valid;
  };

  const handleConfirm = () => {
    if (!validate()) return;
    const result: Record<string, string> = {};
    for (const field of configSchema) {
      const v = values[field.key]?.trim();
      if (v) result[field.key] = v;
    }
    onConfirm(instanceName.trim(), result);
  };

  const renderField = (field: ConfigFieldDef) => {
    const id = `config-${field.key}`;
    const error = errors[field.key];
    const value = values[field.key] ?? '';

    if (field.type === 'select' && field.options?.length) {
      return (
        <div key={field.key} className="space-y-2">
          <Label htmlFor={id}>
            {field.label}
            {field.required && <span className="text-destructive ml-0.5">*</span>}
          </Label>
          <Select
            value={value}
            onValueChange={(v) => setValues((prev) => ({ ...prev, [field.key]: v }))}
          >
            <SelectTrigger id={id} className={error ? 'border-destructive' : ''}>
              <SelectValue placeholder={`请选择${field.label}`} />
            </SelectTrigger>
            <SelectContent>
              {field.options.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {error && <p className="text-xs text-destructive">{error}</p>}
          {field.description && !error && (
            <p className="text-xs text-muted-foreground">{field.description}</p>
          )}
        </div>
      );
    }

    if (field.type === 'number') {
      return (
        <div key={field.key} className="space-y-2">
          <Label htmlFor={id}>
            {field.label}
            {field.required && <span className="text-destructive ml-0.5">*</span>}
          </Label>
          <Input
            id={id}
            type="number"
            value={value}
            onChange={(e) => setValues((prev) => ({ ...prev, [field.key]: e.target.value }))}
            placeholder={`请输入${field.label}`}
            className={error ? 'border-destructive' : ''}
          />
          {error && <p className="text-xs text-destructive">{error}</p>}
          {field.description && !error && (
            <p className="text-xs text-muted-foreground">{field.description}</p>
          )}
        </div>
      );
    }

    // string | password
    return (
      <div key={field.key} className="space-y-2">
        <Label htmlFor={id}>
          {field.label}
          {field.required && <span className="text-destructive ml-0.5">*</span>}
        </Label>
        <Input
          id={id}
          type={field.type === 'password' ? 'password' : 'text'}
          value={value}
          onChange={(e) => setValues((prev) => ({ ...prev, [field.key]: e.target.value }))}
          placeholder={`请输入${field.label}`}
          className={error ? 'border-destructive' : ''}
        />
        {error && <p className="text-xs text-destructive">{error}</p>}
        {field.description && !error && (
          <p className="text-xs text-muted-foreground">{field.description}</p>
        )}
      </div>
    );
  };

  const hasConfigFields = configSchema.length > 0;
  const isAddInstance = actionLabel === "添加实例";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Settings2Icon className="w-5 h-5" />
            {isAddInstance ? `添加实例 - ${pluginName}` : `配置 ${pluginName}`}
          </DialogTitle>
          <DialogDescription>
            {isAddInstance
              ? `创建一个新的插件实例${hasConfigFields ? '，可使用不同配置' : ''}`
              : `请填写实例名称${hasConfigFields ? '和配置项' : ''}`
            }
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* 实例名称 */}
          <div className="space-y-2">
            <Label htmlFor="instance-name">
              实例名称 <span className="text-destructive">*</span>
            </Label>
            <Input
              id="instance-name"
              value={instanceName}
              onChange={(e) => { setInstanceName(e.target.value); setNameError(''); }}
              placeholder={`请输入实例名称`}
              className={nameError ? 'border-destructive' : ''}
            />
            {nameError && <p className="text-xs text-destructive">{nameError}</p>}
          </div>

          {/* 配置字段 */}
          {hasConfigFields ? (
            <div className="space-y-4">
              <div className="border-t border-border/60" />
              {visibleFields.map(renderField)}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground flex items-center gap-1">
              <AlertCircleIcon className="w-3 h-3" />
              该插件无需额外配置
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button onClick={handleConfirm} disabled={loading}>
            {loading ? '处理中...' : (actionLabel || '确认安装')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default McpPluginConfigDialog;
