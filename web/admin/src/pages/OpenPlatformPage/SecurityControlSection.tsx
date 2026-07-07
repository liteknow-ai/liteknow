import React, { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  ShieldIcon,
  EyeOffIcon,
  BookOpenIcon,
  ToggleLeftIcon,
  PlusIcon,
  Trash2Icon,
  SearchIcon,
  AlertTriangleIcon,
  CheckCircleIcon,
  XCircleIcon,
  SaveIcon,
  RefreshCwIcon,
  Loader2Icon,
  LockIcon,
  UnlockIcon,
  SettingsIcon,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { toast } from 'sonner';
import {
  getAllPlatformConfigs,
  updatePlatformConfig,
  type OpenPlatformConfig,
  type OpenPlatformConfigDTO,
} from '@/api/open-platform';

// 脱敏规则（UI 展示，暂无后端 API）
interface IDesensitizationRule {
  id: string;
  name: string;
  type: 'keyword' | 'regex' | 'field' | 'pattern';
  pattern: string;
  replacement: string;
  description: string;
  isEnabled: boolean;
  scope: string[];
}

// 知识库白名单（UI 展示，暂无后端 API）
interface IKnowledgeWhitelist {
  id: string;
  knowledgeBaseId: string;
  knowledgeBaseName: string;
  folderPath: string;
  allowedChannels: string[];
  isEnabled: boolean;
}

// 渠道安全配置 — 映射到 OpenPlatformConfig
interface IChannelSecurity {
  platformType: string;
  name: string;
  enabled: number;
  securityLevel: string;
  requireAudit: number;
  maxResponseLength: number;
  allowedContentTypes: string;
}

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.05 },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { type: 'spring', stiffness: 300, damping: 24 },
  },
};

const platformNames: Record<string, string> = {
  feishu: '飞书',
  dingtalk: '钉钉',
  wecom: '企业微信',
  wechat: '微信',
};

const mockRules: IDesensitizationRule[] = [
  { id: 'rule-001', name: '手机号脱敏', type: 'pattern', pattern: '(\\d{3})\\d{4}(\\d{4})', replacement: '$1****$2', description: '将手机号中间4位替换为*', isEnabled: true, scope: ['feishu', 'wecom', 'wechat'] },
  { id: 'rule-002', name: '身份证号脱敏', type: 'pattern', pattern: '(\\d{6})\\d{8}(\\d{4})', replacement: '$1********$2', description: '将身份证号中间8位替换为*', isEnabled: true, scope: ['feishu', 'wecom', 'wechat'] },
  { id: 'rule-003', name: '银行卡号脱敏', type: 'pattern', pattern: '(\\d{4})\\d+(\\d{4})', replacement: '$1 **** **** $2', description: '只保留银行卡号前4位和后4位', isEnabled: true, scope: ['wecom', 'wechat'] },
  { id: 'rule-004', name: '敏感词过滤', type: 'keyword', pattern: '内部机密|核心工艺|财务报表|客户名单', replacement: '***', description: '过滤敏感关键词', isEnabled: true, scope: ['wechat'] },
  { id: 'rule-005', name: '价格信息屏蔽', type: 'regex', pattern: '\\d+\\.\\d{2}元|\\d+元', replacement: '[价格信息已隐藏]', description: '屏蔽具体价格信息', isEnabled: false, scope: ['wechat'] },
];

const mockWhitelist: IKnowledgeWhitelist[] = [
  { id: 'kw-001', knowledgeBaseId: 'kb-001', knowledgeBaseName: '产品使用手册', folderPath: '/对外公开/', allowedChannels: ['feishu', 'wecom', 'wechat'], isEnabled: true },
  { id: 'kw-002', knowledgeBaseId: 'kb-001', knowledgeBaseName: '产品使用手册', folderPath: '/常见问题/', allowedChannels: ['wecom', 'wechat'], isEnabled: true },
  { id: 'kw-003', knowledgeBaseId: 'kb-002', knowledgeBaseName: '售后服务指南', folderPath: '/售后政策/', allowedChannels: ['feishu', 'wecom', 'wechat'], isEnabled: true },
  { id: 'kw-004', knowledgeBaseId: 'kb-003', knowledgeBaseName: '内部管理制度', folderPath: '/对外可公开/', allowedChannels: ['feishu'], isEnabled: false },
];

export default function SecurityControlSection() {
  const [rules, setRules] = useState<IDesensitizationRule[]>(mockRules);
  const [whitelist, setWhitelist] = useState<IKnowledgeWhitelist[]>(mockWhitelist);
  const [activeTab, setActiveTab] = useState('desensitization');
  const [searchQuery, setSearchQuery] = useState('');

  // 渠道安全配置从平台配置加载
  const [channelConfigs, setChannelConfigs] = useState<IChannelSecurity[]>([]);
  const [platforms, setPlatforms] = useState<OpenPlatformConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadPlatforms = useCallback(async () => {
    setLoading(true);
    try {
      const configs = await getAllPlatformConfigs();
      setPlatforms(configs);
      setChannelConfigs(configs.map((cfg) => ({
        platformType: cfg.platformType,
        name: platformNames[cfg.platformType] || cfg.platformType,
        enabled: cfg.enabled,
        securityLevel: cfg.securityLevel || 'medium',
        requireAudit: cfg.requireAudit || 0,
        maxResponseLength: cfg.maxResponseLength || 2000,
        allowedContentTypes: cfg.allowedContentTypes || 'text,image',
      })));
    } catch (e: any) {
      toast.error(e.message || '加载平台配置失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPlatforms();
  }, [loadPlatforms]);

  const updateChannel = (platformType: string, updates: Partial<IChannelSecurity>) => {
    setChannelConfigs((prev) =>
      prev.map((c) => (c.platformType === platformType ? { ...c, ...updates } : c))
    );
  };

  const handleSaveChannel = async (platformType: string) => {
    const cfg = channelConfigs.find((c) => c.platformType === platformType);
    if (!cfg) return;
    setSaving(true);
    try {
      await updatePlatformConfig(platformType, {
        securityLevel: cfg.securityLevel,
        requireAudit: cfg.requireAudit,
        maxResponseLength: cfg.maxResponseLength,
        allowedContentTypes: cfg.allowedContentTypes,
        enabled: cfg.enabled,
      } as OpenPlatformConfigDTO);
      toast.success(`${cfg.name} 安全配置已保存`);
      await loadPlatforms();
    } catch (e: any) {
      toast.error(e.message || '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAll = async () => {
    setSaving(true);
    try {
      for (const cfg of channelConfigs) {
        await updatePlatformConfig(cfg.platformType, {
          securityLevel: cfg.securityLevel,
          requireAudit: cfg.requireAudit,
          maxResponseLength: cfg.maxResponseLength,
          allowedContentTypes: cfg.allowedContentTypes,
          enabled: cfg.enabled,
        } as OpenPlatformConfigDTO);
      }
      toast.success('所有渠道安全配置已保存');
      await loadPlatforms();
    } catch (e: any) {
      toast.error(e.message || '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const filteredRules = rules.filter((rule) =>
    rule.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    rule.description.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const getTypeLabel = (type: string) => {
    switch (type) {
      case 'keyword': return '关键词';
      case 'regex': return '正则表达式';
      case 'field': return '字段匹配';
      case 'pattern': return '模式匹配';
      default: return type;
    }
  };

  const getTypeColor = (type: string) => {
    switch (type) {
      case 'keyword': return 'bg-blue-100 text-blue-700';
      case 'regex': return 'bg-purple-100 text-purple-700';
      case 'field': return 'bg-green-100 text-green-700';
      case 'pattern': return 'bg-orange-100 text-orange-700';
      default: return 'bg-gray-100 text-gray-700';
    }
  };

  const getSecurityLevelColor = (level: string) => {
    switch (level) {
      case 'low': return 'bg-green-100 text-green-700 border-green-200';
      case 'medium': return 'bg-yellow-100 text-yellow-700 border-yellow-200';
      case 'high': return 'bg-red-100 text-red-700 border-red-200';
      default: return 'bg-gray-100 text-gray-700';
    }
  };

  const contentTypesList = (raw: string) => raw.split(',').map((s) => s.trim()).filter(Boolean);

  const contentTypeLabel = (t: string) => {
    switch (t) {
      case 'text': return '文本';
      case 'image': return '图片';
      case 'file': return '文件';
      default: return t;
    }
  };

  return (
    <motion.div
      className="w-full space-y-6"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      {/* 安全概览卡片 */}
      <motion.div variants={itemVariants} className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="border-border/50">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-emerald-500/10 flex items-center justify-center">
                <ShieldIcon className="w-5 h-5 text-emerald-500" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">脱敏规则</p>
                <p className="text-2xl font-bold">{rules.filter((r) => r.isEnabled).length}/{rules.length}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="border-border/50">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-blue-500/10 flex items-center justify-center">
                <BookOpenIcon className="w-5 h-5 text-blue-500" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">知识库白名单</p>
                <p className="text-2xl font-bold">{whitelist.filter((w) => w.isEnabled).length}/{whitelist.length}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="border-border/50">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-amber-500/10 flex items-center justify-center">
                <ToggleLeftIcon className="w-5 h-5 text-amber-500" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">启用渠道</p>
                <p className="text-2xl font-bold">
                  {loading ? '-' : `${channelConfigs.filter((c) => c.enabled === 1).length}/${channelConfigs.length}`}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* 主内容区 */}
      <motion.div variants={itemVariants}>
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="grid w-full grid-cols-3 lg:w-auto lg:inline-flex">
            <TabsTrigger value="desensitization" className="gap-2">
              <EyeOffIcon className="w-4 h-4" />内容脱敏
            </TabsTrigger>
            <TabsTrigger value="whitelist" className="gap-2">
              <BookOpenIcon className="w-4 h-4" />知识库白名单
            </TabsTrigger>
            <TabsTrigger value="channels" className="gap-2">
              <ToggleLeftIcon className="w-4 h-4" />渠道安全
            </TabsTrigger>
          </TabsList>

          {/* 内容脱敏（UI 展示，暂无后端 API） */}
          <TabsContent value="desensitization" className="mt-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="relative w-full max-w-md">
                <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  placeholder="搜索脱敏规则..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4">
              {filteredRules.map((rule) => (
                <Card key={rule.id} className="border-border/50">
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between">
                      <div className="space-y-2">
                        <div className="flex items-center gap-2">
                          <h3 className="font-semibold">{rule.name}</h3>
                          <Badge className={getTypeColor(rule.type)}>{getTypeLabel(rule.type)}</Badge>
                          {rule.isEnabled ? (
                            <Badge variant="outline" className="text-emerald-600 border-emerald-200">
                              <CheckCircleIcon className="w-3 h-3 mr-1" />已启用
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-muted-foreground">
                              <XCircleIcon className="w-3 h-3 mr-1" />已禁用
                            </Badge>
                          )}
                        </div>
                        <p className="text-sm text-muted-foreground">{rule.description}</p>
                        <div className="flex items-center gap-4 text-sm">
                          <span className="text-muted-foreground">
                            匹配: <code className="bg-muted px-1.5 py-0.5 rounded text-xs">{rule.pattern}</code>
                          </span>
                          <span className="text-muted-foreground">
                            替换: <code className="bg-muted px-1.5 py-0.5 rounded text-xs">{rule.replacement}</code>
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-muted-foreground">应用渠道:</span>
                          {rule.scope.map((ch) => (
                            <Badge key={ch} variant="secondary" className="text-xs">{platformNames[ch] || ch}</Badge>
                          ))}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Switch
                          checked={rule.isEnabled}
                          onCheckedChange={() => {
                            setRules(rules.map((r) => r.id === rule.id ? { ...r, isEnabled: !r.isEnabled } : r));
                            toast.success('规则状态已更新');
                          }}
                        />
                        <Button variant="ghost" size="icon" onClick={() => {
                          setRules(rules.filter((r) => r.id !== rule.id));
                          toast.success('规则已删除');
                        }}>
                          <Trash2Icon className="w-4 h-4 text-destructive" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </TabsContent>

          {/* 知识库白名单（UI 展示，暂无后端 API） */}
          <TabsContent value="whitelist" className="mt-6 space-y-4">
            <p className="text-sm text-muted-foreground">配置允许对外公开的知识库目录，未授权内容不会通过外部渠道输出</p>
            <div className="grid grid-cols-1 gap-4">
              {whitelist.map((item) => (
                <Card key={item.id} className="border-border/50">
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between">
                      <div className="space-y-2">
                        <div className="flex items-center gap-2">
                          <h3 className="font-semibold">{item.knowledgeBaseName}</h3>
                          {item.isEnabled ? (
                            <Badge variant="outline" className="text-emerald-600 border-emerald-200">
                              <UnlockIcon className="w-3 h-3 mr-1" />已开放
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-muted-foreground">
                              <LockIcon className="w-3 h-3 mr-1" />已禁用
                            </Badge>
                          )}
                        </div>
                        <p className="text-sm text-muted-foreground">路径: {item.folderPath}</p>
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-muted-foreground">允许渠道:</span>
                          {item.allowedChannels.map((ch) => (
                            <Badge key={ch} variant="secondary" className="text-xs">{platformNames[ch] || ch}</Badge>
                          ))}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Switch
                          checked={item.isEnabled}
                          onCheckedChange={() => {
                            setWhitelist(whitelist.map((w) => w.id === item.id ? { ...w, isEnabled: !w.isEnabled } : w));
                            toast.success('白名单状态已更新');
                          }}
                        />
                        <Button variant="ghost" size="icon" onClick={() => {
                          setWhitelist(whitelist.filter((w) => w.id !== item.id));
                          toast.success('白名单已删除');
                        }}>
                          <Trash2Icon className="w-4 h-4 text-destructive" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </TabsContent>

          {/* 渠道安全 — 连接后端平台配置 API */}
          <TabsContent value="channels" className="mt-6 space-y-4">
            {loading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2Icon className="w-5 h-5 animate-spin text-muted-foreground" />
                <span className="ml-2 text-sm text-muted-foreground">加载中...</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4">
                {channelConfigs.map((channel) => (
                  <Card key={channel.platformType} className="border-border/50">
                    <CardContent className="p-4">
                      <div className="flex items-start justify-between">
                        <div className="space-y-3 flex-1">
                          <div className="flex items-center gap-3">
                            <div>
                              <h3 className="font-semibold">{channel.name}</h3>
                              <div className="flex items-center gap-2 mt-1">
                                {channel.enabled === 1 ? (
                                  <Badge className="bg-emerald-100 text-emerald-700">
                                    <CheckCircleIcon className="w-3 h-3 mr-1" />已启用
                                  </Badge>
                                ) : (
                                  <Badge variant="outline" className="text-muted-foreground">
                                    <XCircleIcon className="w-3 h-3 mr-1" />已禁用
                                  </Badge>
                                )}
                                <Badge className={getSecurityLevelColor(channel.securityLevel)}>
                                  {channel.securityLevel === 'low' ? '低' : channel.securityLevel === 'medium' ? '中' : '高'}安全级别
                                </Badge>
                              </div>
                            </div>
                          </div>

                          {channel.enabled === 1 && (
                            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 pt-3 border-t border-border">
                              <div>
                                <Label className="text-xs text-muted-foreground">安全级别</Label>
                                <Select
                                  value={channel.securityLevel}
                                  onValueChange={(v) => updateChannel(channel.platformType, { securityLevel: v })}
                                >
                                  <SelectTrigger className="mt-1">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="low">低 - 基础脱敏</SelectItem>
                                    <SelectItem value="medium">中 - 标准脱敏</SelectItem>
                                    <SelectItem value="high">高 - 严格脱敏</SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>
                              <div>
                                <Label className="text-xs text-muted-foreground">需要审计</Label>
                                <div className="flex items-center mt-2">
                                  <Switch
                                    checked={channel.requireAudit === 1}
                                    onCheckedChange={(v) => updateChannel(channel.platformType, { requireAudit: v ? 1 : 0 })}
                                  />
                                  <span className="ml-2 text-sm">{channel.requireAudit === 1 ? '是' : '否'}</span>
                                </div>
                              </div>
                              <div>
                                <Label className="text-xs text-muted-foreground">最大响应长度</Label>
                                <Input
                                  type="number"
                                  value={channel.maxResponseLength}
                                  onChange={(e) => updateChannel(channel.platformType, { maxResponseLength: parseInt(e.target.value, 10) || 2000 })}
                                  className="mt-1 h-9"
                                />
                              </div>
                              <div>
                                <Label className="text-xs text-muted-foreground">允许内容类型</Label>
                                <div className="flex flex-wrap gap-1 mt-2">
                                  {contentTypesList(channel.allowedContentTypes).map((type) => (
                                    <Badge key={type} variant="secondary" className="text-xs">{contentTypeLabel(type)}</Badge>
                                  ))}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                        <Switch
                          checked={channel.enabled === 1}
                          onCheckedChange={(v) => {
                            updateChannel(channel.platformType, { enabled: v ? 1 : 0 });
                            toast.success(`${channel.name} 状态已更新`);
                          }}
                        />
                      </div>
                      <div className="flex justify-end mt-3 pt-3 border-t border-border">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={saving}
                          onClick={() => handleSaveChannel(channel.platformType)}
                        >
                          {saving ? <Loader2Icon className="w-3 h-3 animate-spin mr-1" /> : <SaveIcon className="w-3 h-3 mr-1" />}
                          保存
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}

            <div className="flex justify-end gap-3">
              <Button variant="outline" onClick={loadPlatforms}>
                <RefreshCwIcon className="w-4 h-4 mr-2" />刷新
              </Button>
              <Button onClick={handleSaveAll} disabled={saving || loading}>
                {saving ? <Loader2Icon className="w-4 h-4 animate-spin mr-2" /> : <SaveIcon className="w-4 h-4 mr-2" />}
                保存全部配置
              </Button>
            </div>
          </TabsContent>
        </Tabs>
      </motion.div>
    </motion.div>
  );
}
