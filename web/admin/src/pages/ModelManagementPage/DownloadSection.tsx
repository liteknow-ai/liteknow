import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  DownloadIcon,
  CpuIcon,
  MonitorIcon,
  HardDriveIcon,
  ChevronDownIcon,
  AlertTriangleIcon,
  Loader2Icon,
  CheckCircleIcon,
  GlobeIcon,
  SaveIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { toast } from 'sonner';
import {
  getRecommendedModels,
  getEngineStatus,
  getDownloadableModels,
  startModelDownload,
  getDownloadTaskStatus,
  installEngine as apiInstallEngine,
  getOllamaMirror,
  setOllamaMirror as apiSetOllamaMirror,
} from '@/api/models';
import { itemVariants } from './constants';
import type { DownloadableModel, DownloadTask, RecommendedModel } from '@/api/models';

/**
 * 页面级缓存：Tab 切走再回来时不重复请求
 * 模块级变量不受组件生命周期影响
 */
let pageCache: {
  downloadableModels: DownloadableModel[];
  recommendedModels: RecommendedModel[];
  hardwareInfo: any;
  engineStatus: Record<string, any>;
  mirrorUrl: string;
  mirrorInitialUrl: string;
  lastFetchTime: number;
  fetchInited: boolean; // 初始加载最多一次
} = {
  downloadableModels: [],
  recommendedModels: [],
  hardwareInfo: null,
  engineStatus: {},
  mirrorUrl: '',
  mirrorInitialUrl: '',
  lastFetchTime: 0,
  fetchInited: false,
};
const CACHE_TTL = 60000; // 60 秒内不再重新请求

interface DownloadSectionProps {
  downloadTasks: Map<string, DownloadTask>;
  setDownloadTasks: React.Dispatch<React.SetStateAction<Map<string, DownloadTask>>>;
  onDownloadComplete: () => void;
}

export default function DownloadSection({
  downloadTasks,
  setDownloadTasks,
  onDownloadComplete,
}: DownloadSectionProps) {
  const [downloadableModels, setDownloadableModels] = useState<DownloadableModel[]>(pageCache.downloadableModels);
  const [recommendedModels, setRecommendedModels] = useState<RecommendedModel[]>(pageCache.recommendedModels);
  const [recommendedLoading, setRecommendedLoading] = useState(false);
  const [hardwareInfo, setHardwareInfo] = useState<any>(pageCache.hardwareInfo);
  const [hardwareError, setHardwareError] = useState<string | null>(null);
  const [engineStatus, setEngineStatus] = useState<Record<string, any>>(pageCache.engineStatus);
  const [installingEngine, setInstallingEngine] = useState<string | null>(null);
  const [showHardwareDetail, setShowHardwareDetail] = useState(false);
  const [isDownloadDialogOpen, setIsDownloadDialogOpen] = useState(false);
  const [selectedDownloadModel, setSelectedDownloadModel] = useState<DownloadableModel | null>(null);
  const [mirrorUrl, setMirrorUrl] = useState(pageCache.mirrorUrl);
  const [mirrorInitialUrl, setMirrorInitialUrl] = useState(pageCache.mirrorInitialUrl);
  const [mirrorSaving, setMirrorSaving] = useState(false);
  const [showMirrorConfig, setShowMirrorConfig] = useState(false);

  const updateCache = () => {
    pageCache.downloadableModels = downloadableModels;
    pageCache.recommendedModels = recommendedModels;
    pageCache.hardwareInfo = hardwareInfo;
    pageCache.engineStatus = engineStatus;
    pageCache.mirrorUrl = mirrorUrl;
    pageCache.mirrorInitialUrl = mirrorInitialUrl;
  };

  useEffect(() => {
    // 页面级缓存：已在 60 秒内加载过则跳过
    const now = Date.now();
    if (pageCache.fetchInited && now - pageCache.lastFetchTime < CACHE_TTL) {
      return;
    }
    pageCache.fetchInited = true;
    pageCache.lastFetchTime = now;

    // 1. 核心数据：可下载模型列表（不受 AI 服务影响，必须成功）
    getDownloadableModels().then(list => {
      if (Array.isArray(list)) setDownloadableModels(list);
    }).catch(e => console.error('加载模型列表失败:', e));

    // 2. 可选数据：硬件信息、推荐模型、引擎状态（AI 服务不可用不阻塞）
    loadHardwareAndEngine();

    // 3. 可选数据：镜像配置
    getOllamaMirror().then(res => {
      if (res?.mirror !== undefined) {
        setMirrorUrl(res.mirror);
        setMirrorInitialUrl(res.mirror);
      }
    }).catch(e => console.error('加载镜像配置失败:', e));
  }, []);

  // 同步回缓存
  useEffect(() => { updateCache(); }, [downloadableModels, recommendedModels, hardwareInfo, engineStatus, mirrorUrl]);

  const loadHardwareAndEngine = async () => {
    pageCache.lastFetchTime = Date.now();
    setRecommendedLoading(true);
    try {
      // 使用 allSettled 确保单个接口失败不影响其他可选数据
      const results = await Promise.allSettled([
        getRecommendedModels(),
        getEngineStatus(),
      ]);

      // 处理推荐模型结果（可选）
      if (results[0].status === 'fulfilled') {
        const data = results[0].value;
        if (data?.success) {
          setRecommendedModels(Array.isArray(data.models) ? data.models : []);
          setHardwareInfo(data.hardware || null);
          setHardwareError(null);
        } else {
          setHardwareError(data?.error || '硬件检测失败');
        }
      } else {
        console.error('加载推荐模型失败:', results[0].reason);
        setHardwareError('AI 服务未连接');
      }

      // 处理引擎状态结果（可选）
      if (results[1].status === 'fulfilled') {
        const data = results[1].value;
        // 引擎状态响应格式：{ success: true, data: { ollama: {...}, vllm: {...} } }
        if (data?.success) {
          setEngineStatus(data.data || {});
        }
      } else {
        console.error('加载引擎状态失败:', results[1].reason);
      }
    } catch (error) {
      // Promise.allSettled 不会走到这里，防御性保留
      console.error('加载硬件和引擎状态失败:', error);
    } finally {
      setRecommendedLoading(false);
    }
  };

  const reloadHardware = () => {
    pageCache.lastFetchTime = 0; // 清除缓存，强制刷新
    setHardwareError(null);
    loadHardwareAndEngine();
  };

  const handleSaveMirror = async () => {
    setMirrorSaving(true);
    try {
      await apiSetOllamaMirror(mirrorUrl);
      setMirrorInitialUrl(mirrorUrl);
      toast.success('镜像地址已更新');
    } catch (error) {
      toast.error('保存镜像地址失败');
    } finally {
      setMirrorSaving(false);
    }
  };

  const handleInstallEngine = async (engine: string) => {
    setInstallingEngine(engine);
    try {
      const task = await apiInstallEngine(engine);
      if (task?.taskId) {
        setDownloadTasks((prev) => new Map(prev).set(task.taskId, task));
        pollDownloadStatus(task.taskId, `__engine_install__:${engine}`);
        toast.success(`${engine === 'ollama' ? 'Ollama' : 'vLLM'} 安装任务已启动，请等待完成`);
      } else {
        toast.error('安装启动失败');
      }
    } catch (error: any) {
      toast.error(error?.response?.data?.message || '安装请求失败');
    } finally {
      setInstallingEngine(null);
    }
  };

  const pollDownloadStatus = (taskId: string, modelId: string) => {
    const isEngineInstall = modelId?.startsWith('__engine_install__');
    const engineName = isEngineInstall ? (modelId?.includes('ollama') ? 'Ollama' : 'vLLM') : '';

    const poll = async () => {
      try {
        const status = await getDownloadTaskStatus(taskId);
        setDownloadTasks((prev) => new Map(prev).set(taskId, status));

        if ((status.status === 'running' || status.status === 'downloading') && status.progress < 100) {
          setTimeout(poll, 2000);
        } else if (status.status === 'completed') {
          toast.success(isEngineInstall ? `${engineName} 安装成功` : '下载完成');
          if (isEngineInstall) {
            setTimeout(() => loadHardwareAndEngine(), 2000);
          } else {
            onDownloadComplete();
          }
          setDownloadTasks((prev) => {
            const newMap = new Map(prev);
            newMap.delete(taskId);
            return newMap;
          });
        } else if (status.status === 'failed') {
          const errorMsg = isEngineInstall
            ? `${engineName} 安装失败: ${status.message}`
            : (status.userMessage || `下载失败: ${status.message}`);
          toast.error(errorMsg);
          setDownloadTasks((prev) => {
            const newMap = new Map(prev);
            newMap.delete(taskId);
            return newMap;
          });
        }
      } catch (error) {
        console.error('获取下载状态失败:', error);
      }
    };
    poll();
  };

  const handleStartDownload = async () => {
    if (!selectedDownloadModel) return;

    try {
      const task = await startModelDownload(selectedDownloadModel.id);
      setDownloadTasks((prev) => new Map(prev).set(task.taskId, task));
      toast.success('下载任务已启动');
      setIsDownloadDialogOpen(false);

      pollDownloadStatus(task.taskId, selectedDownloadModel.id);
    } catch (error: any) {
      console.error('启动下载失败:', error);
      const errMsg = error?.response?.data?.message || '下载启动失败';
      toast.error(errMsg);
    }
  };

  return (
    <div className="space-y-4">
      {/* Ollama 安装状态 */}
      {engineStatus?.ollama && !engineStatus.ollama.installed && (() => {
        const installTask = Array.from(downloadTasks.values()).find(
          t => t.modelId === '__engine_install__:ollama'
        );
        const isInstalling = !!installTask && (installTask.status === 'running' || installTask.status === 'downloading');
        return (
          <Card className="border-amber-200 bg-amber-50 dark:bg-amber-950/20 dark:border-amber-800">
            <CardContent className="py-4 flex items-start gap-3">
              <AlertTriangleIcon className="w-5 h-5 text-amber-500 mt-0.5 shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-amber-800 dark:text-amber-200">Ollama 未安装</p>
                <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">
                  {isInstalling ? installTask?.message : (engineStatus.ollama.guide || '模型下载需要 Ollama 引擎')}
                </p>
                {isInstalling ? (
                  <div className="mt-2 space-y-1">
                    <Progress value={installTask!.progress} className="h-2" />
                    <p className="text-xs text-amber-500">{installTask!.progress}%</p>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 mt-2">
                    <Button size="sm" className="h-7 text-xs gap-1.5"
                      onClick={() => handleInstallEngine('ollama')}
                      disabled={!!installingEngine}>
                      <DownloadIcon className="w-3 h-3" /> 一键安装 Ollama
                    </Button>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        );
      })()}

      {/* vLLM 安装状态 */}
      {engineStatus?.vllm && !engineStatus.vllm.installed && (() => {
        const installTask = Array.from(downloadTasks.values()).find(
          t => t.modelId === '__engine_install__:vllm'
        );
        const isInstalling = !!installTask && (installTask.status === 'running' || installTask.status === 'downloading');
        return (
          <Card className="border-amber-200 bg-amber-50/50 dark:bg-amber-950/10 dark:border-amber-800/50">
            <CardContent className="py-3 flex items-start gap-3">
              <CpuIcon className="w-4 h-4 text-amber-500 mt-0.5 shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium text-amber-700 dark:text-amber-300">vLLM 未安装</p>
                <p className="text-xs text-amber-500 dark:text-amber-400">
                  {isInstalling ? installTask?.message : engineStatus.vllm.guide}
                </p>
                {isInstalling ? (
                  <div className="mt-2 space-y-1">
                    <Progress value={installTask!.progress} className="h-2" />
                    <p className="text-xs text-amber-500">{installTask!.progress}%</p>
                  </div>
                ) : (
                  <Button size="sm" className="h-6 text-xs gap-1 mt-1"
                    onClick={() => handleInstallEngine('vllm')}
                    disabled={!!installingEngine}>
                    <DownloadIcon className="w-3 h-3" /> 一键安装 vLLM
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        );
      })()}

      {/* Ollama 镜像加速配置 */}
      <Card className="border-blue-200 dark:border-blue-800">
        <CardContent className="py-3">
          <button
            className="w-full flex items-center justify-between"
            onClick={() => setShowMirrorConfig(!showMirrorConfig)}
          >
            <div className="flex items-center gap-2 text-sm">
              <GlobeIcon className="w-4 h-4 text-blue-500 shrink-0" />
              <span className="font-medium">镜像加速配置</span>
              <span className="text-xs text-muted-foreground">
                {mirrorUrl ? `(${mirrorUrl})` : '(未配置，使用默认源)'}
              </span>
            </div>
            <ChevronDownIcon className={`w-4 h-4 text-muted-foreground transition-transform ${showMirrorConfig ? 'rotate-180' : ''}`} />
          </button>
          {showMirrorConfig && (
            <div className="mt-3 pt-3 border-t border-border space-y-3">
              <p className="text-xs text-muted-foreground">
                Ollama 模型下载镜像地址，国内用户可配置镜像加速下载。
                镜像须实现 <code className="text-xs bg-muted px-1 py-0.5 rounded">POST /api/pull</code> 同款 API。
                {mirrorUrl && mirrorUrl !== mirrorInitialUrl && (
                  <span className="text-amber-500 ml-1">（已修改，尚未保存）</span>
                )}
              </p>
              <div className="flex gap-2">
                <input
                  className="flex-1 h-9 px-3 rounded-md border border-border bg-background text-sm
                    focus:outline-none focus:ring-2 focus:ring-primary/50"
                  placeholder="留空使用默认源，例如: https://docker.1ms.run/proxy/ollama"
                  value={mirrorUrl}
                  onChange={(e) => setMirrorUrl(e.target.value)}
                />
                <Button
                  size="sm"
                  className="h-9 gap-1.5 shrink-0"
                  onClick={handleSaveMirror}
                  disabled={mirrorSaving}
                >
                  {mirrorSaving ? (
                    <Loader2Icon className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <SaveIcon className="w-3.5 h-3.5" />
                  )}
                  保存
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 硬件信息面板 / 硬件检测失败提示 */}
      {hardwareInfo ? (
        <Card>
          <CardContent className="py-3">
            <div className="flex items-center justify-between">
              <button
                className="flex items-center gap-2 text-sm flex-1 min-w-0"
                onClick={() => setShowHardwareDetail(!showHardwareDetail)}
              >
                <MonitorIcon className="w-4 h-4 text-muted-foreground shrink-0" />
                <span className="text-muted-foreground">硬件配置：</span>
                <span className="text-xs font-mono text-muted-foreground truncate">
                  {hardwareInfo.os_type} · {hardwareInfo.total_ram_gb?.toFixed(1)}GB RAM
                  {hardwareInfo.gpus?.length > 0 ? ` · ${hardwareInfo.gpus[0].name} (${hardwareInfo.gpus[0].vram_total_gb}GB)` : ''}
                </span>
                <ChevronDownIcon className={`w-4 h-4 text-muted-foreground shrink-0 transition-transform ${showHardwareDetail ? 'rotate-180' : ''}`} />
              </button>
              <Button
                variant="ghost"
                size="sm"
                className="gap-1 h-7 text-xs shrink-0 ml-2"
                onClick={reloadHardware}
                disabled={recommendedLoading}
              >
                {recommendedLoading ? (
                  <Loader2Icon className="w-3 h-3 animate-spin" />
                ) : (
                  <CpuIcon className="w-3 h-3" />
                )}
                重新检测
              </Button>
            </div>
            {showHardwareDetail && (
              <div className="mt-3 pt-3 border-t border-border grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                <div className="flex items-center gap-1.5">
                  <CpuIcon className="w-3 h-3 text-muted-foreground" />
                  <span className="text-muted-foreground">CPU:</span>
                  <span>{hardwareInfo.cpu_cores} 核 {hardwareInfo.cpu_model || ''}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <MonitorIcon className="w-3 h-3 text-muted-foreground" />
                  <span className="text-muted-foreground">OS:</span>
                  <span>{hardwareInfo.os_type} {hardwareInfo.arch}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <HardDriveIcon className="w-3 h-3 text-muted-foreground" />
                  <span className="text-muted-foreground">内存:</span>
                  <span>{hardwareInfo.total_ram_gb?.toFixed(1)} GB (可用 {hardwareInfo.available_ram_gb?.toFixed(1)} GB)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <HardDriveIcon className="w-3 h-3 text-muted-foreground" />
                  <span className="text-muted-foreground">磁盘:</span>
                  <span>{hardwareInfo.disk_free_gb?.toFixed(0)} GB 剩余</span>
                </div>
                {hardwareInfo.gpus?.map((gpu: any, i: number) => (
                  <div key={i} className="flex items-center gap-1.5 col-span-full">
                    <CpuIcon className="w-3 h-3 text-muted-foreground" />
                    <span className="text-muted-foreground">GPU {gpu.name}:</span>
                    <span>{gpu.vram_total_gb} GB VRAM</span>
                  </div>
                ))}
                {hardwareInfo.has_apple_silicon && (
                  <div className="flex items-center gap-1.5 col-span-full">
                    <CpuIcon className="w-3 h-3 text-green-500" />
                    <span className="text-muted-foreground">Apple Silicon</span>
                    <span>(统一内存)</span>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      ) : hardwareError ? (
        <Card className="border-amber-200 bg-amber-50/50 dark:bg-amber-950/10 dark:border-amber-800/50">
          <CardContent className="py-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm min-w-0">
                <AlertTriangleIcon className="w-4 h-4 text-amber-500 shrink-0" />
                <span className="text-amber-700 dark:text-amber-400">
                  {hardwareError === 'AI 服务未连接'
                    ? 'AI 服务未连接，无法检测硬件信息。模型推荐和兼容性检查不可用，但不影响模型下载。'
                    : '硬件检测失败，模型推荐和兼容性检查不可用，但不影响模型下载。'}
                </span>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="gap-1 h-7 text-xs shrink-0 ml-2"
                onClick={reloadHardware}
                disabled={recommendedLoading}
              >
                {recommendedLoading ? (
                  <Loader2Icon className="w-3 h-3 animate-spin" />
                ) : (
                  <CpuIcon className="w-3 h-3" />
                )}
                重新检测
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* 推荐模型列表 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4">
        {(recommendedModels.length > 0 ? recommendedModels : downloadableModels).map((model) => {
          const isRec = 'model_id' in model;
          const mid = isRec ? (model as RecommendedModel).model_id : (model as DownloadableModel).id;
          const mname = isRec ? (model as RecommendedModel).name : (model as DownloadableModel).name;
          const mdesc = isRec ? (model as RecommendedModel).description : (model as DownloadableModel).description;
          const engine = isRec ? (model as RecommendedModel).engine : (model as DownloadableModel).provider;
          const match = isRec ? (model as RecommendedModel).match : null;
          const recommendedFor = isRec ? (model as RecommendedModel).recommended_for : [];
          const vramRequired = isRec ? (model as RecommendedModel).vram_required_gb : null;
          const ramRequired = isRec ? (model as RecommendedModel).ram_required_gb : null;
          const diskSizeGb = isRec ? (model as RecommendedModel).disk_size_gb : null;
          const supportsCpu = isRec ? (model as RecommendedModel).supports_cpu : false;
          const diskSizeDisplay = isRec
            ? (model as RecommendedModel).disk_size_gb ? `${(model as RecommendedModel).disk_size_gb}GB` : ''
            : (model as DownloadableModel).diskSize || (model as DownloadableModel).size || '';

          const isAlreadyDownloaded = 'alreadyDownloaded' in model
            ? (model as DownloadableModel).alreadyDownloaded
            : downloadableModels.some(dm => dm.id === mid && dm.alreadyDownloaded);
          const downloadingTask = Array.from(downloadTasks.values()).find((t) => t.modelId === mid);
          const isDownloading = downloadingTask && (downloadingTask.status === 'running' || downloadingTask.status === 'downloading');

          const engineKey = engine?.toLowerCase() || '';
          const engineInfo = engineStatus[engineKey];
          const engineNotInstalled = engineInfo && !engineInfo.installed;

          const matchLabel = match === 'perfect' ? { text: '推荐', color: 'text-green-600 bg-green-100 dark:bg-green-900/30 dark:text-green-400' }
            : match === 'suitable' ? { text: '适合', color: 'text-blue-600 bg-blue-100 dark:bg-blue-900/30 dark:text-blue-400' }
            : match === 'low_mem' ? { text: '内存不足', color: 'text-amber-600 bg-amber-100 dark:bg-amber-900/30 dark:text-amber-400' }
            : match === 'incompatible' ? { text: '不兼容', color: 'text-red-600 bg-red-100 dark:bg-red-900/30 dark:text-red-400' }
            : null;

          return (
            <motion.div key={mid} variants={itemVariants}>
              <Card className={`hover:shadow-md transition-shadow ${match === 'incompatible' ? 'opacity-50' : ''}`}>
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <CardTitle className="text-base">{mname}</CardTitle>
                        {isAlreadyDownloaded && (
                          <span className="text-xs px-1.5 py-0.5 rounded text-green-600 bg-green-100 dark:bg-green-900/30 dark:text-green-400">
                            已下载
                          </span>
                        )}
                        {matchLabel && (
                          <span className={`text-xs px-1.5 py-0.5 rounded ${matchLabel.color}`}>
                            {matchLabel.text}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">
                        {vramRequired ? `VRAM ${vramRequired}GB · ${engine}` : engine}
                        {diskSizeDisplay ? ` · ${diskSizeDisplay}` : ''}
                      </p>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="pt-0">
                  <p className="text-sm text-muted-foreground mb-2">{mdesc}</p>
                  {/* 硬件需求标签 */}
                  {(vramRequired || ramRequired || diskSizeGb) && (
                    <div className="flex flex-wrap gap-1 mb-2">
                      {vramRequired && (
                        <span title="显存需求" className="text-xs px-1.5 py-0.5 bg-purple-100 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400 rounded whitespace-nowrap">
                          显存 ≥{vramRequired}GB
                        </span>
                      )}
                      {ramRequired && (
                        <span title="内存需求" className="text-xs px-1.5 py-0.5 bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded whitespace-nowrap">
                          内存 ≥{ramRequired}GB
                        </span>
                      )}
                      {diskSizeGb && (
                        <span title="磁盘需求" className="text-xs px-1.5 py-0.5 bg-orange-100 dark:bg-orange-900/30 text-orange-600 dark:text-orange-400 rounded whitespace-nowrap">
                          磁盘 {diskSizeGb}GB
                        </span>
                      )}
                      {supportsCpu && (
                        <span title="支持CPU运行" className="text-xs px-1.5 py-0.5 bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400 rounded whitespace-nowrap">
                          支持CPU
                        </span>
                      )}
                    </div>
                  )}
                  {recommendedFor.length > 0 && (
                    <div className="flex flex-wrap gap-1 mb-3">
                      {recommendedFor.map((tag) => (
                        <span key={tag} className="text-xs px-1.5 py-0.5 bg-primary/10 text-primary rounded">
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                  {isDownloading && downloadingTask && (
                    <div className="space-y-2 mb-3">
                      <Progress value={downloadingTask.progress} className="h-2" />
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">下载进度</span>
                        <span className="font-medium">{downloadingTask.progress}%</span>
                      </div>
                    </div>
                  )}
                  <Button
                    className="w-full gap-2"
                    onClick={() => {
                      if (isAlreadyDownloaded) return;
                      setSelectedDownloadModel({
                        id: mid,
                        name: mname,
                        description: mdesc,
                        provider: engine || 'ollama',
                        size: '',
                        diskSize: '',
                        url: '',
                        alreadyDownloaded: isAlreadyDownloaded,
                      });
                      setIsDownloadDialogOpen(true);
                    }}
                    disabled={isDownloading || isAlreadyDownloaded || match === 'incompatible' || !!engineNotInstalled}
                    variant={isAlreadyDownloaded ? 'secondary' : 'default'}
                  >
                    {isDownloading ? (
                      <>
                        <Loader2Icon className="w-4 h-4 animate-spin" />
                        下载中...
                      </>
                    ) : isAlreadyDownloaded ? (
                      <>
                        <CheckCircleIcon className="w-4 h-4" />
                        已下载 ✓
                      </>
                    ) : match === 'incompatible' ? (
                      '不兼容'
                    ) : engineNotInstalled ? (
                      `${engineKey === 'ollama' ? 'Ollama' : 'vLLM'} 未安装`
                    ) : (
                      <>
                        <DownloadIcon className="w-4 h-4" />
                        一键下载
                      </>
                    )}
                  </Button>
                </CardContent>
              </Card>
            </motion.div>
          );
        })}
        {recommendedModels.length === 0 && downloadableModels.length === 0 && (
          <Card className="col-span-full">
            <CardContent className="py-12 flex flex-col items-center">
              <DownloadIcon className="w-12 h-12 text-muted-foreground/50 mb-3" />
              <p className="text-muted-foreground">暂无可下载模型</p>
            </CardContent>
          </Card>
        )}
      </div>

      {/* 下载确认对话框 - 硬件对比 */}
      <Dialog open={isDownloadDialogOpen} onOpenChange={setIsDownloadDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>下载模型</DialogTitle>
            <DialogDescription>
              即将下载 {selectedDownloadModel?.name}，请确认硬件兼容性
            </DialogDescription>
          </DialogHeader>
          {selectedDownloadModel && (() => {
            const modelInfo = recommendedModels.find(r => r.model_id === selectedDownloadModel!.id);

            // 硬件检测中，显示加载状态
            if (recommendedLoading) {
              return (
                <div className="space-y-4">
                  <p className="text-xs text-muted-foreground">{selectedDownloadModel.description}</p>
                  <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
                    <Loader2Icon className="w-4 h-4 animate-spin" />
                    正在检测硬件兼容性…
                  </div>
                  <DialogFooter>
                    <Button variant="outline" onClick={() => setIsDownloadDialogOpen(false)}>取消</Button>
                    <Button onClick={handleStartDownload} className="gap-2">
                      <DownloadIcon className="w-4 h-4" />
                      继续下载
                    </Button>
                  </DialogFooter>
                </div>
              );
            }

            // 无硬件推荐数据（未检测到或 DownloadableModel），跳过对比
            if (!modelInfo || !hardwareInfo) {
              return (
                <div className="space-y-4">
                  <p className="text-xs text-muted-foreground">{selectedDownloadModel.description}</p>
                  <DialogFooter>
                    <Button variant="outline" onClick={() => setIsDownloadDialogOpen(false)}>取消</Button>
                    <Button onClick={handleStartDownload} className="gap-2">
                      <DownloadIcon className="w-4 h-4" />
                      开始下载
                    </Button>
                  </DialogFooter>
                </div>
              );
            }

            const hasGpu = (hardwareInfo?.gpus?.length ?? 0) > 0;
            const gpuVram = hardwareInfo?.gpus?.[0]?.vram_total_gb ?? 0;
            const totalRam = hardwareInfo?.total_ram_gb ?? 0;
            const diskFree = hardwareInfo?.disk_free_gb ?? 0;
            const items: { label: string; current: string; required: string; sufficient: boolean }[] = [];
            if (modelInfo?.vram_required_gb) {
              items.push({
                label: 'GPU 显存',
                current: hasGpu ? `${gpuVram} GB` : '无 GPU',
                required: `≥${modelInfo.vram_required_gb} GB`,
                sufficient: hasGpu && gpuVram >= modelInfo.vram_required_gb,
              });
            }
            if (modelInfo?.ram_required_gb) {
              items.push({
                label: '内存',
                current: `${totalRam.toFixed(1)} GB`,
                required: `≥${modelInfo.ram_required_gb} GB`,
                sufficient: totalRam >= modelInfo.ram_required_gb,
              });
            }
            if (modelInfo?.disk_size_gb) {
              items.push({
                label: '磁盘空间',
                current: `${diskFree.toFixed(0)} GB`,
                required: `≥${modelInfo.disk_size_gb} GB`,
                sufficient: diskFree >= modelInfo.disk_size_gb,
              });
            }
            const allSufficient = items.every(i => i.sufficient);
            return (
              <div className="space-y-4">
                <p className="text-xs text-muted-foreground">{selectedDownloadModel.description}</p>
                {items.length > 0 && (
                  <div className="border border-border rounded-lg overflow-hidden">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-muted/50 border-b border-border">
                          <th className="text-left px-3 py-2 text-xs font-medium text-muted-foreground">项目</th>
                          <th className="text-left px-3 py-2 text-xs font-medium text-muted-foreground">当前</th>
                          <th className="text-left px-3 py-2 text-xs font-medium text-muted-foreground">要求</th>
                          <th className="text-center px-3 py-2 text-xs font-medium text-muted-foreground">状态</th>
                        </tr>
                      </thead>
                      <tbody>
                        {items.map((item, idx) => (
                          <tr key={idx} className="border-b border-border/50 last:border-b-0">
                            <td className="px-3 py-2.5 text-sm">{item.label}</td>
                            <td className="px-3 py-2.5 text-sm text-muted-foreground">{item.current}</td>
                            <td className="px-3 py-2.5 text-sm text-muted-foreground">{item.required}</td>
                            <td className="px-3 py-2.5 text-center">
                              {item.sufficient ? (
                                <CheckCircleIcon className="w-4 h-4 text-success inline" />
                              ) : (
                                <AlertTriangleIcon className="w-4 h-4 text-amber-500 inline" />
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {!allSufficient && (
                  <div className="flex items-start gap-2 p-3 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 rounded-lg">
                    <AlertTriangleIcon className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                    <div className="text-xs text-amber-700 dark:text-amber-300">
                      <p className="font-medium mb-1">硬件兼容性提醒</p>
                      <p>当前硬件配置未完全满足模型要求，下载后可能无法正常运行或性能不佳。</p>
                    </div>
                  </div>
                )}
                {allSufficient && (
                  <div className="flex items-start gap-2 p-3 bg-green-50 dark:bg-green-950/20 border border-green-200 dark:border-green-800 rounded-lg">
                    <CheckCircleIcon className="w-5 h-5 text-success shrink-0 mt-0.5" />
                    <div className="text-xs text-green-700 dark:text-green-300">
                      <p className="font-medium mb-1">硬件兼容性良好</p>
                      <p>当前硬件配置满足模型要求，可正常下载运行。</p>
                    </div>
                  </div>
                )}
                <DialogFooter>
                  <Button variant="outline" onClick={() => setIsDownloadDialogOpen(false)}>
                    取消
                  </Button>
                  <Button onClick={handleStartDownload} className="gap-2">
                    <DownloadIcon className="w-4 h-4" />
                    继续下载
                  </Button>
                </DialogFooter>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}
