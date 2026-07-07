import React, { useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  GlobeIcon,
  ShieldCheckIcon,
  Settings2Icon,
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  Loader2Icon,
  TerminalIcon,
  CodeIcon,
  FileCodeIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Card, CardContent } from '@/components/ui/card';
import { toast } from 'sonner';
import { createServer, updateServer, testConnectionByConfig, syncTools } from '@/api/mcp-server';

interface Props {
  onSuccess?: () => void;
  onCancel?: () => void;
  initialData?: any;
  /** 是否为系统内置服务（禁止修改传输协议） */
  isSystem?: boolean;
}

const STEPS = ['连接配置', '认证与调控制'];

const AUTH_TYPES = [
  { value: 'none', label: '无需认证' },
  { value: 'api_key', label: 'API Key' },
  { value: 'basic', label: 'Basic Auth' },
  { value: 'bearer', label: 'Bearer Token' },
  { value: 'oauth2', label: 'OAuth2' },
];

// ==================== JSON 配置工具函数 ====================

/** 解析一行命令为 command + args（兼容 npx/uvx 生态粘贴习惯） */
function splitCommand(cmd: string): { command: string; args: string[] } {
  const parts = cmd.trim().split(/\s+/);
  return { command: parts[0], args: parts.slice(1) };
}

/** form → Claude Desktop 标准 JSON */
function serializeToJson(f: Record<string, any>): string {
  const cmd = f.command?.trim();
  const { command, args } = cmd ? splitCommand(cmd) : { command: '', args: [] };

  let env: Record<string, string> | undefined;
  if (f.envVars) {
    try {
      const p = JSON.parse(f.envVars);
      if (Object.keys(p).length > 0) env = p;
    } catch { /* ignore */ }
  }

  const server: Record<string, any> = { command };
  if (args.length > 0) server.args = args;
  if (env) server.env = env;
  if (f.timeoutMs && f.timeoutMs !== 30000) server.timeoutMs = f.timeoutMs;
  if (f.serverUrl) server.serverUrl = f.serverUrl;

  return JSON.stringify({ mcpServers: { [f.name || 'my-server']: server } }, null, 2);
}

/** Claude Desktop 标准 JSON → form（支持完整格式与简写格式） */
function deserializeFromJson(json: Record<string, any>, initialData?: any): Record<string, any> {
  // 兼容两层结构：{ mcpServers: { name: {...} } } 或直接 { command, args, ... }
  let entry: Record<string, any> = json;
  let serverName = '';

  if (json.mcpServers && typeof json.mcpServers === 'object') {
    const keys = Object.keys(json.mcpServers);
    if (keys.length > 0) {
      serverName = keys[0];
      entry = json.mcpServers[keys[0]];
    }
  }

  const command = entry.command || '';
  const args: string[] = entry.args || [];

  let envVars = '';
  if (entry.env && typeof entry.env === 'object') {
    try { envVars = JSON.stringify(entry.env, null, 2); } catch { /* ignore */ }
  }

  // 根据字段自动推断传输类型：有 command 则为 stdio，有 url/serverUrl 则为 streamable_http
  let transportType = entry.transportType || '';
  if (!transportType) {
    if (entry.command || entry.args) {
      transportType = 'stdio';
    } else if (entry.url || entry.serverUrl) {
      transportType = 'streamable_http';
    } else {
      transportType = 'stdio'; // fallback
    }
  }

  return {
    name: serverName || entry.name || initialData?.name || '',
    description: entry.description || initialData?.description || '',
    version: initialData?.version || '1.0.0',
    transportType,
    command: command + (args.length > 0 ? ' ' + args.join(' ') : ''),
    workingDir: entry.workingDir || '',
    envVars,
    serverUrl: entry.serverUrl || entry.url || '',
    healthCheckUrl: '',
    authType: entry.authType || 'none',
    authConfig: entry.authConfig || '',
    category: '',
    tags: '',
    rateLimit: 0,
    timeoutMs: entry.timeoutMs || 30000,
    retryCount: 0,
    retryInterval: 1000,
    visibility: 'private',
    icon: '',
    id: initialData?.id || undefined,
    sourceType: initialData?.sourceType || undefined,
  };
}

export default function McpAddServiceSection({ onSuccess, onCancel, initialData, isSystem }: Props) {
  const [step, setStep] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [testing, setTesting] = useState(false);
  const [tab, setTab] = useState<'wizard' | 'json'>('wizard');
  const [editorJson, setEditorJson] = useState('');
  const [jsonError, setJsonError] = useState('');

  // 传输协议选项
  const TRANSPORT_OPTIONS = [
    { value: 'sse', label: 'SSE（远程服务）', icon: GlobeIcon },
    { value: 'streamable_http', label: 'Streamable HTTP', icon: GlobeIcon },
    { value: 'stdio', label: 'stdio（本地进程 — npx/uvx/pip）', icon: TerminalIcon },
  ];

  const [form, setForm] = useState({
    name: initialData?.name || '',
    description: initialData?.description || '',
    version: initialData?.version || '1.0.0',
    transportType: initialData?.transportType || 'sse',
    command: initialData?.command || '',
    workingDir: initialData?.workingDir || '',
    envVars: initialData?.envVars || '',
    serverUrl: initialData?.serverUrl || '',
    healthCheckUrl: initialData?.healthCheckUrl || '',
    authType: initialData?.authType || 'none',
    authConfig: initialData?.authConfig || '',
    category: initialData?.category || '',
    tags: initialData?.tags || '',
    rateLimit: initialData?.rateLimit || 0,
    timeoutMs: initialData?.timeoutMs || 30000,
    retryCount: initialData?.retryCount || 0,
    retryInterval: initialData?.retryInterval || 1000,
    visibility: initialData?.visibility || 'private',
    icon: initialData?.icon || '',
    id: initialData?.id || undefined,
    sourceType: initialData?.sourceType || undefined,
  });

  const updateField = (field: string, value: any) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  // ==================== JSON 编辑器逻辑 ====================

  /** 将编辑器原始 JSON 解析并同步回 form，返回是否成功 */
  const trySyncEditorToForm = useCallback((): boolean => {
    const trimmed = editorJson.trim();
    if (!trimmed) return true; // empty is OK
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed !== 'object' || parsed === null) {
        setJsonError('根节点必须是一个 JSON 对象');
        return false;
      }
      setForm(deserializeFromJson(parsed, initialData));
      setJsonError('');
      return true;
    } catch (e: any) {
      setJsonError(e.message || 'JSON 格式错误');
      return false;
    }
  }, [editorJson, initialData]);

  /** 切换标签页时同步数据 */
  const handleTabChange = (newTab: 'wizard' | 'json') => {
    if (newTab === 'json') {
      // 表单为空时填充示例 JSON，用户可直接在其上修改
      if (!form.name && !form.command && !form.serverUrl) {
        setEditorJson([
          '{',
          '  "mcpServers": {',
          '    "server-name": {',
          '      "command": "npx",',
          '      "args": [',
          '        "-y",',
          '        "@modelcontextprotocol/server-name"',
          '      ]',
          '    }',
          '  }',
          '}',
        ].join('\n'));
      } else {
        setEditorJson(serializeToJson(form));
      }
      setJsonError('');
    } else {
      trySyncEditorToForm();
    }
    setTab(newTab);
  };

  /** 当用户离开编辑器时尝试解析同步 */
  const handleJsonBlur = () => {
    trySyncEditorToForm();
  };

  // ==================== 测试与提交 ====================

  const handleTest = async () => {
    // 如果在 JSON 标签页，先同步编辑器内容到 form
    if (tab === 'json') {
      if (!trySyncEditorToForm()) {
        return; // JSON parse 失败，错误已设置
      }
    }
    if (!form.name) {
      toast.error('请填写服务名称');
      return;
    }
    if (form.transportType === 'stdio') {
      if (!form.command) {
        toast.error('请填写启动命令');
        return;
      }
    } else if (!form.serverUrl) {
      toast.error('请填写服务地址');
      return;
    }
    setTesting(true);
    try {
      const result = await testConnectionByConfig(form as any);
      if (result.ok) {
        toast.success(`连接成功${result.toolCount ? `（发现 ${result.toolCount} 个工具）` : ''}`);
      } else {
        toast.error(result.message || '连接测试失败');
      }
    } catch (e: any) {
      toast.error(e.message || '连接测试失败');
    } finally {
      setTesting(false);
    }
  };

  const isEdit = !!form.id;

  const handleSubmit = async () => {
    // 如果在 JSON 标签页，先同步编辑器内容到 form
    if (tab === 'json') {
      if (!trySyncEditorToForm()) {
        return; // JSON parse 失败，错误已设置
      }
    }
    setSubmitting(true);
    try {
      if (isEdit) {
        await updateServer(form.id, form as any);
        toast.success('服务配置已更新');
      } else {
        const server = await createServer(form as any);
        try {
          await syncTools(server.id);
        } catch {
          // sync is optional
        }
        toast.success('服务创建成功');
      }
      onSuccess?.();
    } catch (e: any) {
      toast.error(e.message || (isEdit ? '更新失败' : '创建失败'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* ===== Tab Switcher ===== */}
      <div className="flex items-center gap-1 p-0.5 rounded-lg bg-muted/60 w-fit">
        <button
          type="button"
          onClick={() => handleTabChange('wizard')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-all
            ${tab === 'wizard' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
        >
          <Settings2Icon className="w-4 h-4" />
          向导配置
        </button>
        <button
          type="button"
          onClick={() => handleTabChange('json')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-all
            ${tab === 'json' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
        >
          <FileCodeIcon className="w-4 h-4" />
          JSON 配置
        </button>
      </div>

      {/* ===== JSON 配置标签页 ===== */}
      {tab === 'json' ? (
        <motion.div
          key="json-tab"
          initial={{ opacity: 0, x: 10 }}
          animate={{ opacity: 1, x: 0 }}
          className="space-y-4"
        >
          <Card>
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-medium flex items-center gap-2">
                    <CodeIcon className="w-4 h-4" />
                    Claude Desktop / Cline 标准格式
                  </h4>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    从任何 MCP Server 的 README 复制 JSON，或直接粘贴命令行自动识别
                  </p>
                </div>
              </div>
              <Textarea
                value={editorJson}
                onChange={(e) => { setEditorJson(e.target.value); setJsonError(''); }}
                onBlur={handleJsonBlur}
                className="font-mono text-xs min-h-[280px] leading-relaxed"
              />
              {jsonError && (
                <div className="flex items-start gap-2 p-2 rounded bg-destructive/5 border border-destructive/20">
                  <span className="text-xs text-destructive font-medium">格式错误:</span>
                  <span className="text-xs text-destructive/80">{jsonError}</span>
                </div>
              )}
            </CardContent>
          </Card>

          {/* JSON 模式预览 - 展示解析后的服务信息 */}
          {form.name && !jsonError && (
            <Card className="border-border/50">
              <CardContent className="p-3 flex items-center gap-3">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0
                  ${form.transportType === 'stdio' ? 'bg-amber-50' : 'bg-primary/10'}`}>
                  {form.transportType === 'stdio'
                    ? <TerminalIcon className="w-4 h-4 text-amber-600" />
                    : <GlobeIcon className="w-4 h-4 text-primary" />}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{form.name}</p>
                  <p className="text-xs text-muted-foreground truncate">
                    {form.transportType === 'stdio' ? form.command : form.serverUrl}
                  </p>
                </div>
              </CardContent>
            </Card>
          )}

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onCancel}>取消</Button>
            <Button variant="outline" onClick={handleTest} disabled={testing}>
              {testing && <Loader2Icon className="w-4 h-4 mr-1 animate-spin" />}
              测试连接
            </Button>
            <Button onClick={handleSubmit} disabled={submitting}>
              {submitting && <Loader2Icon className="w-4 h-4 mr-1 animate-spin" />}
              {isEdit ? '更新配置' : '创建服务'}
            </Button>
          </div>
        </motion.div>
      ) : (
        /* ===== 向导配置标签页 ===== */
        <>
          {/* Steps Indicator */}
          <div className="flex items-center gap-2">
            {STEPS.map((s, i) => (
              <React.Fragment key={s}>
                <div className="flex items-center gap-2">
                  <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-medium
                    ${i < step ? 'bg-primary text-primary-foreground' :
                      i === step ? 'bg-primary/10 text-primary border border-primary/30' :
                      'bg-muted text-muted-foreground'}`}>
                    {i < step ? <CheckIcon className="w-3.5 h-3.5" /> : i + 1}
                  </div>
                  <span className={`text-sm ${i === step ? 'text-foreground font-medium' : 'text-muted-foreground'}`}>
                    {s}
                  </span>
                </div>
                {i < STEPS.length - 1 && <div className="h-px flex-1 bg-border" />}
              </React.Fragment>
            ))}
          </div>

          {/* Step 1: Connection Config */}
          {step === 0 && (
            <motion.div
              key="step1"
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              className="space-y-5"
            >
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2 space-y-2">
                  <Label>服务名称 <span className="text-destructive">*</span></Label>
                  <Input value={form.name} onChange={(e) => updateField('name', e.target.value)}
                         placeholder="例如：生产数据库查询服务" />
                </div>
                <div className="col-span-2 space-y-2">
                  <Label>描述</Label>
                  <Textarea value={form.description} onChange={(e) => updateField('description', e.target.value)}
                            placeholder="服务功能描述，帮助智能体理解何时调用此服务" />
                </div>
                <div className="space-y-2">
                  <Label>传输协议 <span className="text-destructive">*</span></Label>
                  <Select
                    value={form.transportType}
                    onValueChange={(v) => updateField('transportType', v)}
                    disabled={isSystem}
                  >
                    <SelectTrigger className={isSystem ? 'opacity-60 cursor-not-allowed' : ''}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TRANSPORT_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          <span className="flex items-center gap-2">
                            <opt.icon className="w-4 h-4" />
                            {opt.label}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {isSystem && (
                    <p className="text-xs text-muted-foreground">系统内置服务的传输协议不可修改</p>
                  )}
                </div>
              </div>

              <Card className="border-border/50">
                <CardContent className="p-4 space-y-4">
                  <h4 className="text-sm font-medium flex items-center gap-2">
                    {form.transportType === 'stdio' ? <TerminalIcon className="w-4 h-4" /> : <GlobeIcon className="w-4 h-4" />}
                    {form.transportType === 'stdio' ? '本地进程配置' :
                     form.transportType === 'sse' ? 'SSE 远程服务配置' : 'Streamable HTTP 配置'}
                  </h4>

                  {form.transportType === 'stdio' ? (
                    <div className="space-y-4">
                      <div className="space-y-2">
                        <Label>启动命令 <span className="text-destructive">*</span></Label>
                        <Input value={form.command} onChange={(e) => updateField('command', e.target.value)}
                               placeholder="npx -y @modelcontextprotocol/server-filesystem /path" />
                        <p className="text-xs text-muted-foreground">
                          支持 npx、uvx、pip 等命令，例如：<br />
                          <code className="text-[11px] bg-muted px-1 rounded">npx -y @modelcontextprotocol/server-filesystem /tmp</code><br />
                          <code className="text-[11px] bg-muted px-1 rounded">uvx mcp-server-git --repository /path/to/repo</code>
                        </p>
                      </div>
                      <div className="space-y-2">
                        <Label>工作目录</Label>
                        <Input value={form.workingDir} onChange={(e) => updateField('workingDir', e.target.value)}
                               placeholder="/home/user/project" />
                      </div>
                      <div className="space-y-2">
                        <Label>环境变量（JSON）</Label>
                        <Textarea value={form.envVars} onChange={(e) => updateField('envVars', e.target.value)}
                                  placeholder='{"API_KEY": "sk-xxx", "NODE_ENV": "production"}'
                                  className="font-mono text-xs" />
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="space-y-2">
                        <Label>服务地址 <span className="text-destructive">*</span></Label>
                        <Input value={form.serverUrl} onChange={(e) => updateField('serverUrl', e.target.value)}
                               placeholder={form.transportType === 'streamable_http'
                                 ? "http://192.168.1.100:8000/mcp"
                                 : "http://192.168.1.100:8000/sse"} />
                      </div>
                      <div className="space-y-2">
                        <Label>健康检查地址</Label>
                        <Input value={form.healthCheckUrl} onChange={(e) => updateField('healthCheckUrl', e.target.value)}
                               placeholder="http://192.168.1.100:8000/health" />
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              <div className="flex justify-end gap-3">
                <Button variant="outline" onClick={onCancel}>取消</Button>
                <Button onClick={() => setStep(1)}>
                  下一步 <ArrowRightIcon className="w-4 h-4 ml-1" />
                </Button>
              </div>
            </motion.div>
          )}

          {/* Step 2: Auth & Governance */}
          {step === 1 && (
            <motion.div
              key="step2"
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              className="space-y-5"
            >
              <Card className="border-border/50">
                <CardContent className="p-4 space-y-4">
                  <h4 className="text-sm font-medium flex items-center gap-2">
                    <ShieldCheckIcon className="w-4 h-4" />认证配置
                  </h4>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label>认证方式</Label>
                      <Select value={form.authType} onValueChange={(v) => updateField('authType', v)}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {AUTH_TYPES.map((a) => (
                            <SelectItem key={a.value} value={a.value}>{a.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    {form.authType !== 'none' && (
                      <div className="space-y-2">
                        <Label>认证凭证（JSON）</Label>
                        <Input value={form.authConfig} onChange={(e) => updateField('authConfig', e.target.value)}
                               placeholder='{"apiKey": "sk-xxx"}' className="font-mono text-xs" />
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>

              <Card className="border-border/50">
                <CardContent className="p-4 space-y-4">
                  <h4 className="text-sm font-medium flex items-center gap-2">
                    <Settings2Icon className="w-4 h-4" />调控配置
                  </h4>
                  <div className="grid grid-cols-3 gap-4">
                    <div className="space-y-2">
                      <Label>超时（ms）</Label>
                      <Input type="number" value={form.timeoutMs}
                             onChange={(e) => updateField('timeoutMs', Number(e.target.value))} />
                    </div>
                    <div className="space-y-2">
                      <Label>频率限制（次/秒）</Label>
                      <Input type="number" value={form.rateLimit}
                             onChange={(e) => updateField('rateLimit', Number(e.target.value))} />
                    </div>
                    <div className="space-y-2">
                      <Label>重试次数</Label>
                      <Input type="number" value={form.retryCount}
                             onChange={(e) => updateField('retryCount', Number(e.target.value))} />
                    </div>
                  </div>
                </CardContent>
              </Card>

              <div className="flex justify-between gap-3">
                <Button variant="outline" onClick={() => setStep(0)}>
                  <ArrowLeftIcon className="w-4 h-4 mr-1" />上一步
                </Button>
                <div className="flex gap-2">
                  <Button variant="outline" onClick={handleTest} disabled={testing}>
                    {testing && <Loader2Icon className="w-4 h-4 mr-1 animate-spin" />}
                    测试连接
                  </Button>
                  <Button onClick={handleSubmit} disabled={submitting}>
                    {submitting && <Loader2Icon className="w-4 h-4 mr-1 animate-spin" />}
                    {isEdit ? '更新配置' : '创建服务'}
                  </Button>
                </div>
              </div>
            </motion.div>
          )}
        </>
      )}
    </div>
  );
}
