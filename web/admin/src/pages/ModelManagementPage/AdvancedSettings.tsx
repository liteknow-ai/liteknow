import { useState } from 'react';
import { ChevronDownIcon } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

interface AdvancedSettingsProps {
  formData: any;
  onChange: React.Dispatch<React.SetStateAction<any>>;
}

export default function AdvancedSettings({ formData, onChange }: AdvancedSettingsProps) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="border border-border rounded-lg">
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center justify-between px-3 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        <span>高级设置</span>
        <ChevronDownIcon className={`w-4 h-4 transition-transform ${expanded ? 'rotate-180' : ''}`} />
      </button>
      {expanded && (
        <div className="px-3 pb-3 space-y-3 border-t border-border pt-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">最大 Tokens</Label>
              <Input type="number" value={formData.maxTokens}
                onChange={(e) => onChange(p => ({ ...p, maxTokens: parseInt(e.target.value) || 4096 }))} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">温度参数</Label>
              <Input type="number" step="0.1" min="0" max="2" value={formData.temperature}
                onChange={(e) => onChange(p => ({ ...p, temperature: parseFloat(e.target.value) || 0.7 }))} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">备注</Label>
            <Textarea placeholder="可选备注信息" value={formData.remarks}
              onChange={(e) => onChange(p => ({ ...p, remarks: e.target.value }))} rows={2} />
          </div>
        </div>
      )}
    </div>
  );
}
