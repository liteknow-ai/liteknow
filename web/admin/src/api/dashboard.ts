import { get } from './axios';

/** 仪表盘总览统计 */
export interface DashboardOverview {
  agentCount: number;
  knowledgeCount: number;
  workflowCount: number;
  connectorCount: number;
  userCount: number;
  todayChatCount: number;
  activeAgentCount: number;
  documentCount: number;
}

/** 最近活动 */
export interface RecentActivity {
  id: string;
  type: 'agent' | 'knowledge' | 'workflow' | 'connector' | 'model' | 'system';
  action: string;
  description: string;
  operator: string;
  timestamp: string;
}

/** 系统状态 */
export interface SystemStatus {
  cpuUsage: number;
  memoryUsage: number;
  diskUsage: number;
  gpuUsage?: number;
  gpuMemory?: number;
  uptime: number;
  version: string;
  status: 'normal' | 'warning' | 'error';
  services: Array<{
    name: string;
    status: 'running' | 'stopped' | 'error';
    uptime?: number;
    message?: string;
  }>;
}

/** 获取仪表盘总览统计 */
export async function getDashboardOverview(): Promise<DashboardOverview> {
  return get<DashboardOverview>('/dashboard/overview');
}

/** 获取最近活动 */
export async function getRecentActivities(limit: number = 10): Promise<RecentActivity[]> {
  return get<RecentActivity[]>('/dashboard/recent-activities', { limit });
}

/** 获取系统状态 */
export async function getSystemStatus(): Promise<SystemStatus> {
  return get<SystemStatus>('/dashboard/system-status');
}
