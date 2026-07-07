import axios, { AxiosError, AxiosRequestConfig, AxiosResponse, InternalAxiosRequestConfig } from 'axios';

export const apiClient = axios.create({
  baseURL: '/api',
  timeout: 30000,
  headers: { 'Content-Type': 'application/json' },
});

// 后端统一返回格式
export interface ApiResponse<T = any> {
  code: number;
  msg: string;
  data: T;
  timestamp: number;
}

/**
 * @deprecated 请使用 ApiResponse 代替，ResponseResult 将在后续版本移除
 * 保留此类型以兼容现有代码，新代码请使用 ApiResponse
 */
export interface ResponseResult<T = any> {
  code: number;
  msg: string;
  data: T;
  timestamp: number;
}

// 请求拦截器：注入 token
apiClient.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    // 优先从 localStorage 读取 token（记住登录），其次从 sessionStorage
    const token = localStorage.getItem('__global_liteknow_token') || sessionStorage.getItem('__global_liteknow_token');
    if (token) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error: AxiosError) => {
    return Promise.reject(error);
  }
);

// 响应拦截器：解包后端统一返回格式 {code, msg, data, timestamp}
apiClient.interceptors.response.use(
  (response: AxiosResponse) => {
    const res = response.data as ApiResponse;

    // 如果响应数据不是标准格式（比如 blob 下载等），直接返回
    if (res === undefined || res === null || typeof res.code !== 'number') {
      return response;
    }

    // code === 200 时正常返回，将 data 层提取出来
    if (res.code === 200) {
      // 将解包后的 data 放回 response.data，使调用方能直接拿到 data
      response.data = res.data;
      return response;
    }

    // code !== 200 时视为业务错误
    const error = new Error(res.msg || '请求失败') as AxiosError & { code: number; data?: any };
    error.code = res.code;
    error.data = res.data;

    // 认证相关错误码：需要重新登录
    // 401: 未认证，请先登录
    // 1005: 登录已过期，请重新登录（TOKEN_EXPIRED）
    if (res.code === 401 || res.code === 1005) {
      clearAuthAndRedirect(res.msg || '登录已过期，请重新登录');
    }

    // 403: 没有访问权限（已认证但无权限访问该资源）
    // 不需要重新登录，只是权限不足

    return Promise.reject(error);
  },
  (error: AxiosError) => {
    // HTTP 状态码 401：未认证
    if (error.response?.status === 401) {
      clearAuthAndRedirect('未认证，请先登录');
    }
    // HTTP 状态码 403：权限不足（由Spring Security的AccessDeniedHandler处理）
    // 这里可能是Spring Security默认返回的403，需要检查响应体
    if (error.response?.status === 403) {
      const response = error.response.data as any;
      if (response && typeof response === 'object' && response.code === 403) {
        // 权限不足，不需要重新登录
        const permissionError = new Error(response.msg || '没有访问权限') as AxiosError & { code: number };
        permissionError.code = 403;
        return Promise.reject(permissionError);
      }
    }
    return Promise.reject(error);
  }
);

/** 清除 token 并跳转登录页，可选显示提示消息 */
function clearAuthAndRedirect(message?: string) {
  // 保存提示消息，登录页面会显示
  if (message) {
    sessionStorage.setItem('__global_liteknow_login_message', message);
  }

  localStorage.removeItem('__global_liteknow_token');
  localStorage.removeItem('__global_liteknow_refreshToken');
  localStorage.removeItem('__global_liteknow_remember_user');
  sessionStorage.removeItem('__global_liteknow_token');
  sessionStorage.removeItem('__global_liteknow_refreshToken');
  sessionStorage.removeItem('__global_liteknow_user');

  // 避免重复跳转
  if (window.location.pathname !== '/login') {
    window.location.href = '/login';
  }
}

/**
 * 分页查询参数
 * 前端统一使用 page/size，后端也统一接受 page/size
 */
export interface PageParams {
  page?: number;
  size?: number;
}

/**
 * 分页响应结构（对应 MyBatis-Plus IPage）
 */
export interface PageResult<T = any> {
  records: T[];
  total: number;
  size: number;
  current: number;
  pages: number;
}

/**
 * 便捷请求方法 —— 直接返回 data 层数据
 * 使用这些方法时，调用方拿到的已经是后端 ApiResponse.data 字段的内容
 */

export async function get<T = any>(url: string, params?: Record<string, any>, config?: AxiosRequestConfig): Promise<T> {
  const response = await apiClient.get<T>(url, { params, ...config });
  return response.data;
}

export async function post<T = any>(url: string, data?: any, config?: AxiosRequestConfig): Promise<T> {
  const response = await apiClient.post<T>(url, data, config);
  return response.data;
}

export async function put<T = any>(url: string, data?: any, config?: AxiosRequestConfig): Promise<T> {
  const response = await apiClient.put<T>(url, data, config);
  return response.data;
}

export async function del<T = any>(url: string, config?: AxiosRequestConfig): Promise<T> {
  const response = await apiClient.delete<T>(url, config);
  return response.data;
}
