import React, { useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { getCurrentUser } from '@/api/auth';

export const AuthGuard: React.FC = () => {
  const location = useLocation();
  const [isChecking, setIsChecking] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  useEffect(() => {
    const checkAuth = async () => {
      // 首先检查 localStorage 中是否有 token
      const token = localStorage.getItem('__global_liteknow_token') || sessionStorage.getItem('__global_liteknow_token');
      
      if (!token) {
        setIsAuthenticated(false);
        setIsChecking(false);
        return;
      }

      // 尝试从 sessionStorage 获取用户信息（快速路径）
      const cachedUser = sessionStorage.getItem('__global_liteknow_user');
      if (cachedUser) {
        setIsAuthenticated(true);
        setIsChecking(false);
        return;
      }

      // 如果没有缓存的用户信息，调用 API 验证
      try {
        const res = await getCurrentUser();
        // 响应拦截器已解包，res 直接是用户对象
        if (res && res.id) {
          // 将用户信息缓存到 sessionStorage
          sessionStorage.setItem('__global_liteknow_user', JSON.stringify(res));
          setIsAuthenticated(true);
        } else {
          setIsAuthenticated(false);
          // 清除无效的 token
          localStorage.removeItem('__global_liteknow_token');
          sessionStorage.removeItem('__global_liteknow_token');
        }
      } catch (error) {
        setIsAuthenticated(false);
        // 清除无效的 token
        localStorage.removeItem('__global_liteknow_token');
        sessionStorage.removeItem('__global_liteknow_token');
      } finally {
        setIsChecking(false);
      }
    };

    checkAuth();
  }, []);

  if (isChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-4">
          <div className="w-10 h-10 border-4 border-primary/30 border-t-primary rounded-full animate-spin" />
          <p className="text-muted-foreground">验证登录状态...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    // 重定向到登录页，记录原本要访问的路径
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <Outlet />;
};
