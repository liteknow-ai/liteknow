import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Building2Icon,
  ShieldIcon,
  BellIcon,
  HardDriveIcon,
  PlugIcon,
  ScrollTextIcon,
  Settings2Icon,
} from 'lucide-react';
import { useTranslation } from '@/hooks/use-translation';
import { PageHeader } from '@/components/shared';

// 设置中心子菜单
const settingsNavItems = [
  { path: '/settings/enterprise', labelKey: 'settings.enterprise', label: '企业设置', icon: Building2Icon },
  { path: '/settings/security', labelKey: 'settings.security', label: '安全设置', icon: ShieldIcon },
  { path: '/settings/notification', labelKey: 'settings.notification', label: '通知设置', icon: BellIcon },
  { path: '/settings/storage', labelKey: 'settings.storage', label: '存储与备份', icon: HardDriveIcon },
  { path: '/settings/integration', labelKey: 'settings.integration', label: '集成对接', icon: PlugIcon },
  { path: '/settings/audit', labelKey: 'settings.audit', label: '日志审计', icon: ScrollTextIcon },
  { path: '/settings/system', labelKey: 'settings.system', label: '系统信息', icon: Settings2Icon },
];

interface ISettingsLayoutProps {
  children: React.ReactNode;
}

const SettingsLayout: React.FC<ISettingsLayoutProps> = ({ children }) => {
  const location = useLocation();
  const { t } = useTranslation();

  // 获取当前页面标题
  const currentNav = settingsNavItems.find(
    (item) => location.pathname === item.path
  );

  return (
    <div className="w-full">
      {/* 页面头部 - 使用统一的 PageHeader 组件 */}
      <PageHeader
        title={currentNav ? (t(currentNav.labelKey) || currentNav.label) : (t('nav.settings') || '设置')}
        description={t('settings.description') || '配置和管理系统参数'}
        icon={<Settings2Icon className="w-6 h-6 text-primary-foreground" />}
        showDivider
      />

      {/* 主体内容区 */}
      <div className="flex gap-6 mt-6">
        {/* 左侧子菜单 */}
        <aside className="w-44 shrink-0">
          <nav className="sticky top-6 space-y-1">
            {settingsNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = location.pathname === item.path;
              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm font-medium transition-all duration-200 relative ${
                      isActive
                        ? 'text-primary bg-primary/10'
                        : 'text-muted-foreground hover:text-foreground hover:bg-accent'
                    }`
                  }
                >
                  {isActive && (
                    <motion.div
                      layoutId="settings-submenu-indicator"
                      className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-5 bg-primary rounded-r-full"
                      transition={{ type: 'spring', stiffness: 300, damping: 30 }}
                    />
                  )}
                  <Icon className="w-4 h-4" />
                  <span>{t(item.labelKey) || item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        </aside>

        {/* 右侧内容区 */}
        <div className="flex-1 min-w-0">
          <div className="space-y-6">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
};

export default SettingsLayout;