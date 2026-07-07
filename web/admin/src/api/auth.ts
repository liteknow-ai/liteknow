import { apiClient } from './axios';

export interface User {
  id: string;
  username: string;
  email: string;
  phone?: string;
  nickname: string;
  avatar?: string;
  roleId: string;
  roleName?: string;
  roleCode?: string;
  permissionCodes?: string[];
  department?: string;
  position?: string;
  bio?: string;
  status: number;
  needPwdChange?: number;
  createTime: string;
  updateTime: string;
}

export interface Role {
  id: string;
  name: string;  // 对应后端 roleName
  code: string;  // 对应后端 roleCode
  description: string;
  status: number;
  createTime: string;
  updateTime?: string;
}

export interface Permission {
  id: string;
  name: string;
  code: string;
  parentId: string | null;
  type: string;
  path?: string;
  icon?: string;
  sortOrder: number;
  status?: number;
}

export interface LoginDTO {
  username: string;
  password: string;
}

export interface LoginResult {
  token: string;
  refreshToken?: string;
  user: User;
  expiresIn?: number;
}

export interface PasswordUpdateDTO {
  oldPassword: string;
  newPassword: string;
}

export interface PageResponse<T> {
  records: T[];
  total: number;
  size: number;
  current: number;
  pages: number;
}

export async function login(data: LoginDTO): Promise<LoginResult> {
  const response = await apiClient.post<LoginResult>('/auth/login', data);
  return response.data;
}

export async function logout(): Promise<void> {
  const response = await apiClient.post<void>('/auth/logout');
  return response.data;
}

export async function refreshToken(refreshToken: string): Promise<{ token: string; refreshToken: string; expiresIn: number }> {
  const response = await apiClient.post<{ token: string; refreshToken: string; expiresIn: number }>('/auth/refresh', { refreshToken });
  return response.data;
}

export async function getCurrentUser(): Promise<User> {
  const response = await apiClient.get<User>('/auth/info');
  return response.data;
}

export async function getUsers(page: number = 1, size: number = 10, keyword?: string): Promise<User[]> {
  const params: Record<string, any> = { page, size };
  if (keyword) params.keyword = keyword;
  const response = await apiClient.get<PageResponse<User>>('/user', { params });
  return response.data.records;
}

export async function getUser(userId: string): Promise<User> {
  const response = await apiClient.get<User>(`/user/${userId}`);
  return response.data;
}

export async function createUser(data: Omit<User, 'id' | 'createTime' | 'updateTime'> & { password?: string }): Promise<User> {
  const response = await apiClient.post<User>('/user', data);
  return response.data;
}

export async function updateUser(userId: string, data: Partial<User>): Promise<User> {
  const response = await apiClient.put<User>(`/user/${userId}`, data);
  return response.data;
}

export async function deleteUser(userId: string): Promise<void> {
  const response = await apiClient.delete<void>(`/user/${userId}`);
  return response.data;
}

export async function updateUserStatus(userId: string, status: number): Promise<void> {
  const response = await apiClient.put<void>(`/user/${userId}/status`, undefined, { params: { status } });
  return response.data;
}

export async function updatePassword(userId: string, data: PasswordUpdateDTO): Promise<void> {
  const response = await apiClient.put<void>(`/user/${userId}/password`, data);
  return response.data;
}

export async function resetPassword(userId: string, newPassword: string): Promise<void> {
  const response = await apiClient.put<void>(`/user/${userId}/reset-password`, { newPassword });
  return response.data;
}

export async function getRoles(page: number = 1, size: number = 10, keyword?: string): Promise<Role[]> {
  const params: Record<string, any> = { page, size };
  if (keyword) params.keyword = keyword;
  const response = await apiClient.get<Role[]>('/role', { params });
  return response.data;
}

export async function getAllRoles(): Promise<Role[]> {
  const response = await apiClient.get<any[]>('/role/all');
  // 映射后端字段到前端格式
  return response.data.map(r => ({
    id: String(r.id),
    name: r.roleName || r.name || '',
    code: r.roleCode || r.code || '',
    description: r.description || '',
    status: r.status || 1,
    createTime: r.createdAt || '',
    updateTime: r.updatedAt || '',
  }));
}

export async function getRole(roleId: string): Promise<Role> {
  const response = await apiClient.get<Role>(`/role/${roleId}`);
  return response.data;
}

export async function createRole(data: { name: string; code: string; description?: string }): Promise<Role> {
  const response = await apiClient.post<any>('/role', {
    roleName: data.name,
    roleCode: data.code,
    description: data.description,
  });
  return {
    id: String(response.data.id),
    name: response.data.roleName || data.name,
    code: response.data.roleCode || data.code,
    description: response.data.description || data.description || '',
    status: response.data.status || 1,
    createTime: response.data.createdAt || '',
    updateTime: response.data.updatedAt || '',
  };
}

export async function updateRole(roleId: string, data: Partial<Role>): Promise<Role> {
  const response = await apiClient.put<any>(`/role/${roleId}`, {
    roleName: data.name,
    roleCode: data.code,
    description: data.description,
  });
  return {
    id: String(response.data.id),
    name: response.data.roleName || data.name || '',
    code: response.data.roleCode || data.code || '',
    description: response.data.description || data.description || '',
    status: response.data.status || 1,
    createTime: response.data.createdAt || '',
    updateTime: response.data.updatedAt || '',
  };
}

export async function deleteRole(roleId: string): Promise<void> {
  const response = await apiClient.delete<void>(`/role/${roleId}`);
  return response.data;
}

export async function getRolePermissions(roleId: string): Promise<Permission[]> {
  const response = await apiClient.get<any[]>(`/role/${roleId}/permissions`);
  return response.data.map(p => ({
    id: String(p.id),
    name: p.name || '',
    code: p.code || '',
    parentId: p.parentId ? String(p.parentId) : null,
    type: p.type || '',
    path: p.path || '',
    icon: p.icon || '',
    sortOrder: p.sortOrder || 0,
    status: p.status || 1,
  }));
}

export async function assignPermissions(roleId: string, permissionIds: string[]): Promise<void> {
  const response = await apiClient.post<void>(`/role/${roleId}/permissions`, {
    permissionIds: permissionIds.map(id => Number(id)),
  });
  return response.data;
}

export async function getAllPermissions(): Promise<Permission[]> {
  const response = await apiClient.get<any[]>('/permission');
  return response.data.map(p => ({
    id: String(p.id),
    name: p.name || '',
    code: p.code || '',
    parentId: p.parentId ? String(p.parentId) : null,
    type: p.type || '',
    path: p.path || '',
    icon: p.icon || '',
    sortOrder: p.sortOrder || 0,
    status: p.status || 1,
  }));
}
