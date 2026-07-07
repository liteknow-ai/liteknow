import { useMemo } from 'react';

/**
 * 用户角色 hook
 *
 * 用于判断当前用户的角色类型，控制页面权限
 *
 * 角色类型:
 * - admin: 管理员，拥有全部权限
 * - operator: 运营，管理知识库和微调
 * - user: 普通用户，基本使用权限
 * - guest: 游客，只能查看，无修改权限
 *
 * 使用方式:
 * const { roleCode, isAdmin, isGuest, canEdit } = useUserRole();
 *
 * if (!canEdit) {
 *   // 隐藏编辑按钮或禁用操作
 * }
 */
export function useUserRole() {
  const roleCode = useMemo(() => {
    try {
      const userData = sessionStorage.getItem('__global_liteknow_user');
      if (userData && userData !== 'undefined') {
        const user = JSON.parse(userData);
        return user?.roleCode || 'user';
      }
    } catch {
      // 解析失败返回默认值
    }
    return 'user';
  }, []);

  const isAdmin = roleCode === 'admin';
  const isOperator = roleCode === 'operator';
  const isUser = roleCode === 'user';
  const isGuest = roleCode === 'guest';

  // 是否可以编辑：游客不能编辑
  const canEdit = !isGuest;

  // 是否可以管理：管理员和运营可以管理
  const canManage = isAdmin || isOperator;

  // 是否是系统管理员：只有管理员可以执行危险操作（删除用户、系统配置等）
  const isSystemAdmin = isAdmin;

  return {
    roleCode,
    isAdmin,
    isOperator,
    isUser,
    isGuest,
    canEdit,
    canManage,
    isSystemAdmin,
  };
}

export default useUserRole;