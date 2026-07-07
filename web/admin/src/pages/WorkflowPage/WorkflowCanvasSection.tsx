import React, { useState, useRef, useCallback } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from '@/hooks/use-translation';
import {
  MousePointer2Icon,
  MessageSquareIcon,
  DatabaseIcon,
  GitBranchIcon,
  RotateCcwIcon,
  PlayIcon,
  SaveIcon,
  SettingsIcon,
  PlusIcon,
  Trash2Icon,
  CopyIcon,
  ChevronRightIcon,
  CpuIcon,
  FileTextIcon,
  CodeIcon,
  ClockIcon,
  ZapIcon,
  LayersIcon,
  MoreVerticalIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';

// 节点类型定义
interface INode {
  id: string;
  type: 'start' | 'llm' | 'condition' | 'knowledge' | 'mcp' | 'agent' | 'end';
  position: { x: number; y: number };
  data: {
    label: string;
    description?: string;
    config?: Record<string, any>;
  };
}

// 连线类型定义
interface IEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
}

// 左侧节点面板数据
const nodeTypes = [
  {
    category: '基础节点',
    nodes: [
      { type: 'start', label: '开始', icon: <PlayIcon className="w-4 h-4" />, color: 'bg-emerald-500', description: '工作流入口节点' },
      { type: 'end', label: '结束', icon: <ChevronRightIcon className="w-4 h-4" />, color: 'bg-muted/500', description: '工作流结束节点' },
    ],
  },
  {
    category: 'AI节点',
    nodes: [
      { type: 'llm', label: '大模型推理', icon: <CpuIcon className="w-4 h-4" />, color: 'bg-violet-500', description: '调用大模型进行推理' },
      { type: 'knowledge', label: '知识库检索', icon: <DatabaseIcon className="w-4 h-4" />, color: 'bg-blue-500', description: '检索知识库内容' },
      { type: 'agent', label: '智能体调用', icon: <ZapIcon className="w-4 h-4" />, color: 'bg-amber-500', description: '调用AI智能体' },
    ],
  },
  {
    category: '逻辑节点',
    nodes: [
      { type: 'condition', label: '条件分支', icon: <GitBranchIcon className="w-4 h-4" />, color: 'bg-orange-500', description: '根据条件分流' },
    ],
  },
  {
    category: '工具节点',
    nodes: [
      { type: 'mcp', label: 'MCP工具', icon: <LayersIcon className="w-4 h-4" />, color: 'bg-cyan-500', description: '调用MCP插件工具' },
    ],
  },
];

// 模拟初始节点
const initialNodes: INode[] = [
  {
    id: 'node-1',
    type: 'start',
    position: { x: 50, y: 200 },
    data: { label: '开始', description: '工作流启动' },
  },
  {
    id: 'node-2',
    type: 'llm',
    position: { x: 250, y: 200 },
    data: { 
      label: '大模型推理', 
      description: '处理用户输入',
      config: { model: 'gpt-4', temperature: 0.7 }
    },
  },
  {
    id: 'node-3',
    type: 'knowledge',
    position: { x: 450, y: 200 },
    data: { 
      label: '知识库检索', 
      description: '检索相关文档',
      config: { kbId: 'kb-001', topK: 5 }
    },
  },
  {
    id: 'node-4',
    type: 'end',
    position: { x: 650, y: 200 },
    data: { label: '结束', description: '返回结果' },
  },
];

// 模拟初始连线
const initialEdges: IEdge[] = [
  { id: 'edge-1', source: 'node-1', target: 'node-2' },
  { id: 'edge-2', source: 'node-2', target: 'node-3' },
  { id: 'edge-3', source: 'node-3', target: 'node-4' },
];

// 节点卡片组件
const NodeCard: React.FC<{
  node: INode;
  isSelected: boolean;
  onClick: () => void;
  onDragStart: (e: React.DragEvent, nodeId: string) => void;
}> = ({ node, isSelected, onClick, onDragStart }) => {
  const nodeType = nodeTypes
    .flatMap((c) => c.nodes)
    .find((n) => n.type === node.type);

  return (
    <motion.div
      drag
      dragMomentum={false}
      onDragStart={(e) => onDragStart(e as unknown as React.DragEvent, node.id)}
      onClick={onClick}
      className={`absolute cursor-pointer transition-all duration-200 ${
        isSelected ? 'z-20' : 'z-10'
      }`}
      style={{ left: node.position.x, top: node.position.y }}
      whileHover={{ scale: 1.02 }}
      whileDrag={{ scale: 1.05, zIndex: 30 }}
    >
      <Card
        className={`w-44 shadow-lg transition-all ${
          isSelected
            ? 'ring-2 ring-primary shadow-primary/20'
            : 'hover:shadow-xl'
        }`}
      >
        <CardContent className="p-3">
          <div className="flex items-center gap-2">
            <div className={`w-8 h-8 rounded-lg ${nodeType?.color || 'bg-gray-500'} flex items-center justify-center text-white`}>
              {nodeType?.icon}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{node.data.label}</p>
              <p className="text-xs text-muted-foreground truncate">{node.data.description}</p>
            </div>
          </div>
        </CardContent>
      </Card>
      {/* 连接点 */}
      <div className="absolute -left-1.5 top-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-primary border-2 border-white shadow" />
      <div className="absolute -right-1.5 top-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-primary border-2 border-white shadow" />
    </motion.div>
  );
};

// 连线组件
const EdgeLine: React.FC<{
  edge: IEdge;
  nodes: INode[];
}> = ({ edge, nodes }) => {
  const sourceNode = nodes.find((n) => n.id === edge.source);
  const targetNode = nodes.find((n) => n.id === edge.target);

  if (!sourceNode || !targetNode) return null;

  const startX = sourceNode.position.x + 176; // 卡片宽度 + 连接点偏移
  const startY = sourceNode.position.y + 40; // 卡片高度的一半
  const endX = targetNode.position.x;
  const endY = targetNode.position.y + 40;

  // 贝塞尔曲线控制点
  const controlPoint1X = startX + (endX - startX) / 2;
  const controlPoint1Y = startY;
  const controlPoint2X = startX + (endX - startX) / 2;
  const controlPoint2Y = endY;

  const path = `M ${startX} ${startY} C ${controlPoint1X} ${controlPoint1Y}, ${controlPoint2X} ${controlPoint2Y}, ${endX} ${endY}`;

  return (
    <svg className="absolute inset-0 w-full h-full pointer-events-none" style={{ zIndex: 1 }}>
      <defs>
        <marker id="arrowhead" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
          <polygon points="0 0, 10 3.5, 0 7" fill="#94a3b8" />
        </marker>
      </defs>
      <path
        d={path}
        stroke="#94a3b8"
        strokeWidth="2"
        fill="none"
        markerEnd="url(#arrowhead)"
      />
    </svg>
  );
};

export default function WorkflowCanvasSection() {
  const { t } = useTranslation();
  const [nodes, setNodes] = useState<INode[]>(initialNodes);
  const [edges, setEdges] = useState<IEdge[]>(initialEdges);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [showTestDialog, setShowTestDialog] = useState(false);
  const canvasRef = useRef<HTMLDivElement>(null);

  const selectedNode = nodes.find((n) => n.id === selectedNodeId);

  // 处理节点拖拽
  const handleDragStart = useCallback((e: React.DragEvent, nodeId: string) => {
    e.dataTransfer.setData('nodeId', nodeId);
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      const nodeId = e.dataTransfer.getData('nodeId');
      if (!nodeId || !canvasRef.current) return;

      const rect = canvasRef.current.getBoundingClientRect();
      const x = e.clientX - rect.left - 88; // 减去卡片宽度的一半
      const y = e.clientY - rect.top - 40; // 减去卡片高度的一半

      setNodes((prev) =>
        prev.map((node) =>
          node.id === nodeId ? { ...node, position: { x, y } } : node
        )
      );
    },
    []
  );

  // 添加新节点
  const handleAddNode = (type: string) => {
    const nodeType = nodeTypes
      .flatMap((c) => c.nodes)
      .find((n) => n.type === type);
    
    if (!nodeType) return;

    const newNode: INode = {
      id: `node-${Date.now()}`,
      type: type as INode['type'],
      position: { x: 100 + nodes.length * 50, y: 100 + nodes.length * 30 },
      data: {
        label: nodeType.label,
        description: nodeType.description,
      },
    };

    setNodes((prev) => [...prev, newNode]);
    toast.success(`${t('common.added') || '已添加'} ${nodeType.label} ${t('workflow.node') || '节点'}`);
  };

  // 删除节点
  const handleDeleteNode = (nodeId: string) => {
    setNodes((prev) => prev.filter((n) => n.id !== nodeId));
    setEdges((prev) => prev.filter((e) => e.source !== nodeId && e.target !== nodeId));
    setSelectedNodeId(null);
    toast.success(t('workflow.nodeDeleted') || '节点已删除');
  };

  // 运行工作流
  const handleRunWorkflow = () => {
    setIsRunning(true);
    toast.info(t('workflow.running') || '工作流运行中...');
    setTimeout(() => {
      setIsRunning(false);
      toast.success(t('workflow.executionComplete') || '工作流执行完成');
      setShowTestDialog(true);
    }, 3000);
  };

  // 保存工作流
  const handleSaveWorkflow = () => {
    toast.success(t('workflow.saved') || '工作流已保存');
  };

  return (
    <div className="w-full h-[calc(100vh-280px)] flex gap-4">
      {/* 左侧节点面板 */}
      <Card className="w-64 flex-shrink-0 flex flex-col">
        <CardContent className="p-4 flex-1 overflow-auto">
          <div className="flex items-center gap-2 mb-4">
            <MousePointer2Icon className="w-4 h-4 text-muted-foreground" />
            <span className="text-sm font-medium">{t('workflow.nodeComponents') || '节点组件'}</span>
          </div>
          
          <div className="space-y-4">
            {nodeTypes.map((category) => (
              <div key={category.category}>
                <p className="text-xs text-muted-foreground mb-2">{category.category}</p>
                <div className="space-y-1.5">
                  {category.nodes.map((node) => (
                    <button
                      key={node.type}
                      onClick={() => handleAddNode(node.type)}
                      className="w-full flex items-center gap-2 p-2 rounded-lg hover:bg-muted transition-colors text-left group"
                    >
                      <div className={`w-7 h-7 rounded-md ${node.color} flex items-center justify-center text-white shrink-0`}>
                        {node.icon}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{node.label}</p>
                        <p className="text-xs text-muted-foreground truncate">{node.description}</p>
                      </div>
                      <PlusIcon className="w-4 h-4 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* 中间画布区域 */}
      <Card className="flex-1 flex flex-col relative overflow-hidden">
        {/* 画布工具栏 */}
        <div className="h-12 border-b border-border flex items-center justify-between px-4 bg-muted/30">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="gap-1.5">
              <div className="w-2 h-2 rounded-full bg-emerald-500" />
              {t('workflow.saved') || '已保存'}
            </Badge>
            <span className="text-xs text-muted-foreground">
              {nodes.length} {t('workflow.nodes') || '个节点'} · {edges.length} {t('workflow.edges') || '条连线'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={handleSaveWorkflow} className="gap-1.5">
              <SaveIcon className="w-4 h-4" />
              {t('common.save') || '保存'}
            </Button>
            <Button
              size="sm"
              onClick={handleRunWorkflow}
              disabled={isRunning}
              className="gap-1.5"
            >
              {isRunning ? (
                <RotateCcwIcon className="w-4 h-4 animate-spin" />
              ) : (
                <PlayIcon className="w-4 h-4" />
              )}
              {isRunning ? t('common.running') || '运行中' : t('common.run') || '运行'}
            </Button>
          </div>
        </div>

        {/* 画布 */}
        <div
          ref={canvasRef}
          className="flex-1 relative overflow-auto bg-muted/50/50"
          onDragOver={handleDragOver}
          onDrop={handleDrop}
          onClick={() => setSelectedNodeId(null)}
        >
          {/* 网格背景 */}
          <div
            className="absolute inset-0"
            style={{
              backgroundImage: `
                linear-gradient(to right, #e2e8f0 1px, transparent 1px),
                linear-gradient(to bottom, #e2e8f0 1px, transparent 1px)
              `,
              backgroundSize: '20px 20px',
            }}
          />

          {/* 连线层 */}
          <div className="absolute inset-0 pointer-events-none">
            {edges.map((edge) => (
              <EdgeLine key={edge.id} edge={edge} nodes={nodes} />
            ))}
          </div>

          {/* 节点层 */}
          {nodes.map((node) => (
            <NodeCard
              key={node.id}
              node={node}
              isSelected={node.id === selectedNodeId}
              onClick={() => setSelectedNodeId(node.id)}
              onDragStart={handleDragStart}
            />
          ))}
        </div>
      </Card>

      {/* 右侧属性面板 */}
      <Card className="w-80 flex-shrink-0 flex flex-col">
        <CardContent className="p-4 flex-1 overflow-auto">
          {selectedNode ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {(() => {
                    const nodeType = nodeTypes
                      .flatMap((c) => c.nodes)
                      .find((n) => n.type === selectedNode.type);
                    return (
                      <div className={`w-8 h-8 rounded-lg ${nodeType?.color || 'bg-gray-500'} flex items-center justify-center text-white`}>
                        {nodeType?.icon}
                      </div>
                    );
                  })()}
                  <div>
                    <p className="font-medium">{selectedNode.data.label}</p>
                    <p className="text-xs text-muted-foreground">ID: {selectedNode.id}</p>
                  </div>
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                      <MoreVerticalIcon className="w-4 h-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => handleDeleteNode(selectedNode.id)}>
                      <Trash2Icon className="w-4 h-4 mr-2" />
                      {t('workflow.deleteNode') || '删除节点'}
                    </DropdownMenuItem>
                    <DropdownMenuItem>
                      <CopyIcon className="w-4 h-4 mr-2" />
                      {t('workflow.copyNode') || '复制节点'}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>

              <div className="space-y-3">
                <div>
                  <Label className="text-xs">{t('workflow.nodeName') || '节点名称'}</Label>
                  <Input
                    value={selectedNode.data.label}
                    onChange={(e) => {
                      setNodes((prev) =>
                        prev.map((n) =>
                          n.id === selectedNode.id
                            ? { ...n, data: { ...n.data, label: e.target.value } }
                            : n
                        )
                      );
                    }}
                    className="mt-1"
                  />
                </div>

                <div>
                  <Label className="text-xs">{t('common.description') || '描述'}</Label>
                  <Textarea
                    value={selectedNode.data.description || ''}
                    onChange={(e) => {
                      setNodes((prev) =>
                        prev.map((n) =>
                          n.id === selectedNode.id
                            ? { ...n, data: { ...n.data, description: e.target.value } }
                            : n
                        )
                      );
                    }}
                    className="mt-1 h-20"
                  />
                </div>

                {selectedNode.type === 'llm' && (
                  <>
                    <div>
                      <Label className="text-xs">{t('workflow.modelSelect') || '模型选择'}</Label>
                      <Select defaultValue="gpt-4">
                        <SelectTrigger className="mt-1">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="gpt-4">GPT-4</SelectItem>
                          <SelectItem value="gpt-3.5">GPT-3.5</SelectItem>
                          <SelectItem value="claude">Claude 3</SelectItem>
                          <SelectItem value="local">{t('workflow.localModel') || '本地模型'}</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label className="text-xs">Temperature</Label>
                      <Input type="number" defaultValue="0.7" min="0" max="2" step="0.1" className="mt-1" />
                    </div>
                  </>
                )}

                {selectedNode.type === 'knowledge' && (
                  <>
                    <div>
                      <Label className="text-xs">{t('workflow.selectKnowledgeBase') || '选择知识库'}</Label>
                      <Select defaultValue="kb-001">
                        <SelectTrigger className="mt-1">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="kb-001">{t('workflow.productKnowledgeBase') || '产品知识库'}</SelectItem>
                          <SelectItem value="kb-002">{t('workflow.customerKnowledgeBase') || '客服知识库'}</SelectItem>
                          <SelectItem value="kb-003">{t('workflow.techDocLibrary') || '技术文档库'}</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label className="text-xs">{t('workflow.topK') || '召回数量 (Top K)'}</Label>
                      <Input type="number" defaultValue="5" min="1" max="20" className="mt-1" />
                    </div>
                  </>
                )}

                {selectedNode.type === 'condition' && (
                  <>
                    <div>
                      <Label className="text-xs">{t('workflow.conditionExpression') || '条件表达式'}</Label>
                      <Textarea
                        placeholder="例如: {{input.score}} > 80"
                        className="mt-1 h-20"
                      />
                    </div>
                  </>
                )}

                <div className="pt-2 border-t border-border">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs">{t('workflow.enableNode') || '启用节点'}</Label>
                    <Switch defaultChecked />
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center h-full text-muted-foreground">
              <MousePointer2Icon className="w-12 h-12 mb-3 opacity-50" />
              <p className="text-sm">{t('workflow.selectNode') || '选择节点查看属性'}</p>
              <p className="text-xs mt-1">{t('workflow.clickToEdit') || '点击画布中的节点进行编辑'}</p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 测试运行结果弹窗 */}
      <Dialog open={showTestDialog} onOpenChange={setShowTestDialog}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t('workflow.executionResult') || '工作流执行结果'}</DialogTitle>
            <DialogDescription>{t('workflow.executionDescription') || '本次工作流执行耗时 2.3s，所有节点执行成功'}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 max-h-96 overflow-auto">
            {nodes.map((node, index) => (
              <div key={node.id} className="flex items-start gap-3 p-3 rounded-lg bg-muted/50">
                <div className="w-6 h-6 rounded-full bg-emerald-500 flex items-center justify-center text-white text-xs shrink-0">
                  {index + 1}
                </div>
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-sm">{node.data.label}</span>
                    <Badge variant="outline" className="text-xs">{t('common.success') || '成功'}</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {t('workflow.executionTime') || '执行时间'}: {(Math.random() * 0.5 + 0.1).toFixed(2)}s
                  </p>
                  {node.type === 'llm' && (
                    <div className="mt-2 p-2 rounded bg-background text-xs">
                      {t('common.output') || '输出'}: {t('workflow.llmOutputSample') || '根据用户输入，我已分析了相关问题并提供了解决方案...'}
                    </div>
                  )}
                  {node.type === 'knowledge' && (
                    <div className="mt-2 p-2 rounded bg-background text-xs">
                      {t('workflow.retrievedDocs') || '检索到 5 条相关文档片段'}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button onClick={() => setShowTestDialog(false)}>{t('common.close') || '关闭'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
