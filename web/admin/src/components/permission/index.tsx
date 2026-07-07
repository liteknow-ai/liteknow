import React from 'react';
import { useUserRole } from '@/hooks/use-user-role';

/**
 * 权限包装组件
 *
 * 根据用户角色决定是否渲染子组件
 *
 * 使用方式:
 * <CanEdit>
 *   <Button>编辑</Button>
 * </CanEdit>
 *
 * 游客用户时，子组件不会渲染
 */

interface CanProps {
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

/** 编辑权限 - 游客不可见 */
export function CanEdit({ children, fallback }: CanProps) {
  const { canEdit } = useUserRole();
  if (!canEdit) return fallback ? <>{fallback}</> : null;
  return <>{children}</>;
}

/** 管理权限 - 只有管理员和运营可见 */
export function CanManage({ children, fallback }: CanProps) {
  const { canManage } = useUserRole();
  if (!canManage) return fallback ? <>{fallback}</> : null;
  return <>{children}</>;
}

/** 系统管理员权限 - 只有管理员可见 */
export function CanAdmin({ children, fallback }: CanProps) {
  const { isSystemAdmin } = useUserRole();
  if (!isSystemAdmin) return fallback ? <>{fallback}</> : null;
  return <>{children}</>;
}

/** 游客模式提示 - 游客可见 */
export function GuestModeNotice() {
  const { isGuest } = useUserRole();
  if (!isGuest) return null;

  return (
    <div className="px-4 py-2 bg-warning/10 border-b border-warning/20 text-warning text-sm text-center">
      您正在以游客模式浏览系统，只能查看内容，无法进行修改操作
    </div>
  );
}

/** 游客角色标识 */
export function GuestRoleBadge() {
  const { isGuest } = useUserRole();
  if (!isGuest) return null;

  return (
    <span className="px-2 py-0.5 bg-warning/10 text-warning text-xs rounded">
      游客
    </span>
  );
}