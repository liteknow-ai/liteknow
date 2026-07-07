import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeftIcon,
  PlayIcon,
  CopyIcon,
  CheckIcon,
  WrenchIcon,
  FileJsonIcon,
  TerminalIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ScrollArea } from '@/components/ui/scroll-area';
import { getTool } from '@/api/mcp-server';
import type { McpMyTool } from '@/types/mcp';

interface IMcpToolDetailSectionProps {
  toolId: string;
  onBack: () => void;
}

export default function McpToolDetailSection({ toolId, onBack }: IMcpToolDetailSectionProps) {
  const [tool, setTool] = useState<McpMyTool | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    getTool(toolId).then(setTool).catch(() => setTool(null));
  }, [toolId]);

  const handleCopy = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 2000);
  };

  const parseSchemaProperties = (): Record<string, { type: string; description: string }> => {
    if (!tool?.inputSchema) return {};
    try {
      const schema = typeof tool.inputSchema === 'string'
        ? JSON.parse(tool.inputSchema)
        : tool.inputSchema;
      return schema.properties || {};
    } catch {
      return {};
    }
  };

  const generateExample = () => {
    const params = parseSchemaProperties();
    const exampleParams: Record<string, unknown> = {};
    Object.entries(params).forEach(([key, value]) => {
      if (value.type === 'string') exampleParams[key] = 'example_value';
      else if (value.type === 'number') exampleParams[key] = 123;
      else if (value.type === 'boolean') exampleParams[key] = true;
      else if (value.type === 'array') exampleParams[key] = [];
      else if (value.type === 'object') exampleParams[key] = {};
      else exampleParams[key] = null;
    });
    return JSON.stringify(exampleParams, null, 2);
  };

  if (!tool) {
    return (
      <div className="w-full flex items-center justify-center py-12">
        <div className="text-center">
          <WrenchIcon className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
          <p className="text-muted-foreground">未找到工具信息</p>
          <Button variant="outline" className="mt-4" onClick={onBack}>
            <ArrowLeftIcon className="w-4 h-4 mr-2" />
            返回
          </Button>
        </div>
      </div>
    );
  }

  const params = parseSchemaProperties();
  const schemaJson = tool.inputSchema && typeof tool.inputSchema === 'string'
    ? tool.inputSchema
    : JSON.stringify(tool.inputSchema || {}, null, 2);

  return (
    <section className="w-full space-y-6">
      {/* 头部导航 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="outline" size="sm" onClick={onBack}>
            <ArrowLeftIcon className="w-4 h-4 mr-2" />
            返回
          </Button>
          <div>
            <h1 className="text-2xl font-bold text-foreground">{tool.name}</h1>
            <p className="text-sm text-muted-foreground mt-1">{tool.description}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={tool.isEnabled ? 'default' : 'secondary'}>
            {tool.isEnabled ? '已启用' : '已禁用'}
          </Badge>
          <Button size="sm">
            <PlayIcon className="w-4 h-4 mr-2" />
            测试调用
          </Button>
        </div>
      </div>

      {/* 基本信息卡片 */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
      >
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <WrenchIcon className="w-5 h-5 text-primary" />
              基本信息
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <p className="text-sm text-muted-foreground">工具名称</p>
                <p className="font-medium">{tool.name}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">来源类型</p>
                <p className="font-medium">{tool.sourceType === 'self_registered' ? '自注册' : '插件市场'}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">状态</p>
                <div className="flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${tool.isEnabled ? 'bg-success' : 'bg-muted-foreground'}`} />
                  <span>{tool.isEnabled ? '已启用' : '已禁用'}</span>
                </div>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Server ID</p>
                <p className="font-medium text-sm truncate">{tool.serverId}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* 参数Schema和调用示例 */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: 0.1 }}
      >
        <Tabs defaultValue="schema" className="w-full">
          <TabsList className="grid w-full grid-cols-2 lg:w-[300px]">
            <TabsTrigger value="schema" className="flex items-center gap-2">
              <FileJsonIcon className="w-4 h-4" />
              参数Schema
            </TabsTrigger>
            <TabsTrigger value="examples" className="flex items-center gap-2">
              <TerminalIcon className="w-4 h-4" />
              调用示例
            </TabsTrigger>
          </TabsList>

          {/* 参数Schema */}
          <TabsContent value="schema" className="mt-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">参数定义</CardTitle>
              </CardHeader>
              <CardContent>
                {Object.keys(params).length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <FileJsonIcon className="w-12 h-12 mx-auto mb-4 opacity-50" />
                    <p>该工具无需参数</p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {Object.entries(params).map(([key, value]) => (
                      <div
                        key={key}
                        className="p-4 rounded-lg border border-border bg-muted/30"
                      >
                        <div className="flex items-start justify-between">
                          <div className="flex-1">
                            <div className="flex items-center gap-3 mb-2">
                              <code className="px-2 py-1 rounded bg-primary/10 text-primary font-medium">
                                {key}
                              </code>
                              <Badge variant="outline" className="text-xs">
                                {value.type}
                              </Badge>
                            </div>
                            <p className="text-sm text-muted-foreground">
                              {value.description || '无描述'}
                            </p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                <div className="mt-6">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-medium">完整Schema (JSON)</span>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleCopy(schemaJson, 'schema')}
                    >
                      {copied === 'schema' ? (
                        <CheckIcon className="w-4 h-4 text-success" />
                      ) : (
                        <CopyIcon className="w-4 h-4" />
                      )}
                    </Button>
                  </div>
                  <ScrollArea className="h-[200px] rounded-md border bg-muted/50 p-4">
                    <pre className="text-sm">
                      <code>{schemaJson}</code>
                    </pre>
                  </ScrollArea>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* 调用示例 */}
          <TabsContent value="examples" className="mt-6 space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-lg flex items-center justify-between">
                  <span>请求参数示例 (JSON)</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleCopy(generateExample(), 'json')}
                  >
                    {copied === 'json' ? (
                      <CheckIcon className="w-4 h-4 text-success" />
                    ) : (
                      <CopyIcon className="w-4 h-4" />
                    )}
                  </Button>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ScrollArea className="h-[200px] rounded-md bg-muted/50 p-4">
                  <pre className="text-sm">
                    <code>{generateExample()}</code>
                  </pre>
                </ScrollArea>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </motion.div>
    </section>
  );
}
