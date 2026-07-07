import { get, PageParams } from './axios';

// 后端返回的分页结构（与 PageResult 不同）
export interface AuditPageResult<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AuditLog {
  id: string;
  operationType: string;
  operation: string;
  details?: string;
  targetType: string;
  targetName: string;
  operator: {
    id: string;
    name: string;
    role: string;
  };
  timestamp: string;
  ip: string;
  status: string;
}

export interface AuditQueryParams extends PageParams {
  searchQuery?: string;
  filterType?: string;
  filterStatus?: string;
  startTime?: string;
  endTime?: string;
}

export interface ExportResult {
  url: string;
  fileName: string;
}

/** 获取审计日志列表 */
export async function getAuditLogs(params: AuditQueryParams): Promise<AuditPageResult<AuditLog>> {
  return get<AuditPageResult<AuditLog>>('/audit/logs', params);
}

/** 获取审计日志详情 */
export async function getAuditLogDetail(logId: string): Promise<AuditLog> {
  return get<AuditLog>(`/audit/logs/${logId}`);
}

/** 导出审计日志 */
export async function exportAuditLogs(params: AuditQueryParams): Promise<ExportResult> {
  return get<ExportResult>('/audit/export', params);
}
