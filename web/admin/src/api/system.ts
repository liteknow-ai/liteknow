import { get, post } from './axios';

export interface SystemConfig {
  // 平台个性化
  platformName: string;
  platformSubName: string;
  logoUrl: string;
  loginBgUrl: string;
  faviconUrl: string;
  themeColor: string;
  customCss: string;
  // 界面配置
  language: string;
  timezone: string;
  sidebarCollapsed: string;
  // 企业信息
  enterpriseName: string;
  enterpriseWebsite: string;
  enterprisePhone: string;
  enterpriseEmail: string;
  enterpriseDescription: string;
  // 密码策略
  forcePasswordComplexity: string;
  minPasswordLength: string;
  passwordExpireDays: string;
  passwordHistoryCount: string;
  // 登录安全
  mfaEnabled: string;
  loginFailureLock: string;
  maxLoginAttempts: string;
  lockDurationMinutes: string;
  sessionTimeoutMinutes: string;
  allowRememberMe: string;
  // IP安全
  ipWhitelistEnabled: string;
  ipWhitelist: string;
  ipBlacklistEnabled: string;
  ipBlacklist: string;
}

/** 获取所有系统配置 */
export async function getSystemConfig(): Promise<SystemConfig> {
  return get<SystemConfig>('/system/config');
}

/** 获取指定类型的配置 */
export async function getSystemConfigByType(type: 'platform' | 'system' | 'enterprise' | 'security'): Promise<Partial<SystemConfig>> {
  return get<Partial<SystemConfig>>(`/system/config/${type}`);
}

/** 批量保存配置 */
export async function saveSystemConfig(configs: Partial<SystemConfig>): Promise<void> {
  return post<void>('/system/config', configs);
}

/** 重置配置 */
export async function resetSystemConfig(type?: 'platform' | 'system' | 'enterprise' | 'security'): Promise<SystemConfig> {
  return post<SystemConfig>('/system/config/reset', type ? { type } : {});
}