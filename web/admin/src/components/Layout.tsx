import React from 'react';
import { NavLink, Outlet, useLocation, useNavigate, Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  LayoutDashboardIcon,
  DatabaseIcon,
  BotIcon,
  PuzzleIcon,
  BrainIcon,
  Settings2Icon,
  LogOutIcon,
  PanelLeftIcon,
  GlobeIcon,
  BellIcon,
  ChevronDownIcon,
  BarChart3Icon,
  PlugIcon,
  Globe2Icon,
  UsersIcon,
  CpuIcon,
  ListTodoIcon,
  LayersIcon,
  ShieldCheckIcon,
} from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { getCurrentUser } from '@/api/auth';
import { useTranslation, TranslationProvider } from '@/hooks/use-translation';
import { useIsMobile } from '@/hooks/use-mobile';

// 侧边栏菜单（permCode 对应后端 sys_permission.permission_code，用于 RBAC 过滤）
const mainNavItems: { path: string; labelKey: string; label: string; icon: React.ComponentType<{ className?: string }>; permCode?: string }[] = [
  { path: '/', labelKey: 'nav.dashboard', label: '工作台', icon: LayoutDashboardIcon, permCode: 'dashboard' },
  { path: '/knowledge', labelKey: 'nav.knowledge', label: '知识库', icon: DatabaseIcon, permCode: 'knowledge' },
  { path: '/expert', labelKey: 'nav.expert', label: '专家', icon: BotIcon },
  { path: '/tasks', labelKey: 'nav.tasks', label: '任务管理', icon: ListTodoIcon },

  // 技能与集成
  { path: '/skill', labelKey: 'nav.skill', label: 'Skill管理', icon: LayersIcon, permCode: 'skill' },
  { path: '/skill-review', labelKey: 'nav.skillReview', label: '技能升级审核', icon: ShieldCheckIcon },
  { path: '/mcp', labelKey: 'nav.mcp', label: 'MCP插件', icon: PuzzleIcon, permCode: 'plugin:manage' },
  { path: '/connector', labelKey: 'nav.connector', label: '联接器', icon: PlugIcon, permCode: 'connector:manage' },

  // 模型中心
  { path: '/models', labelKey: 'nav.models', label: '模型管理', icon: CpuIcon },
  { path: '/training', labelKey: 'nav.training', label: '模型训练', icon: BrainIcon, permCode: 'finetune' },
  { path: '/evaluation', labelKey: 'nav.evaluation', label: '模型评测', icon: BarChart3Icon },

  // 开放平台
  { path: '/open-platform', labelKey: 'nav.openPlatform', label: '开放平台', icon: Globe2Icon },

  // 系统
  { path: '/users', labelKey: 'nav.users', label: '用户管理', icon: UsersIcon, permCode: 'user:manage' },
  { path: '/approval', labelKey: 'nav.approval', label: '审批管理', icon: ShieldCheckIcon, permCode: 'approval:manage' },
  { path: '/settings', labelKey: 'nav.settings', label: '设置中心', icon: Settings2Icon, permCode: 'sys:config' },
];

// 初始化模拟数据 - 已禁用，避免干扰 API 调用
// if (typeof window !== 'undefined') {
//   initMockData();
// }

// 系统版本组件
type SystemEdition = 'community' | 'professional' | 'enterprise';

const SystemVersionBadge = () => {
  const { t } = useTranslation();
  const [edition, setEdition] = React.useState<SystemEdition>('community');

  React.useEffect(() => {
    const storedEdition = sessionStorage.getItem('__global_liteknow_edition') as SystemEdition;
    if (storedEdition && ['community', 'professional', 'enterprise'].includes(storedEdition)) {
      setEdition(storedEdition);
    }
  }, []);

  const editionConfig: Record<SystemEdition, { labelKey: string; fallback: string; variant: 'default' | 'secondary' | 'outline'; className?: string }> = {
    community: { labelKey: 'settings.edition.community', fallback: '开源版', variant: 'secondary', className: 'bg-slate-100 text-slate-700 hover:bg-slate-200' },
    professional: { labelKey: 'settings.edition.professional', fallback: '专业版', variant: 'default', className: 'bg-blue-600 hover:bg-blue-700' },
    enterprise: { labelKey: 'settings.edition.enterprise', fallback: '企业版', variant: 'outline', className: 'border-emerald-500 text-emerald-600 bg-emerald-50/50 hover:bg-emerald-100' },
  };

  const config = editionConfig[edition];

  return (
    <Badge variant={config.variant} className={`text-sm font-medium px-3 py-1 h-7 ${config.className || ''}`}>
      {t(config.labelKey) || config.fallback}
    </Badge>
  );
};

// 系统时间组件 - 精确到秒，方便用户截图反馈问题时定位
const SystemTime = () => {
  const [time, setTime] = React.useState(new Date());
  const { language } = useTranslation();

  React.useEffect(() => {
    const timer = setInterval(() => {
      setTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const formatTime = (date: Date) => {
    const options: Intl.DateTimeFormatOptions = {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    };
    return date.toLocaleString(language === 'zh-CN' ? 'zh-CN' : 'en-US', options);
  };

  return (
    <span className="text-sm text-muted-foreground font-mono tabular-nums">
      {formatTime(time)}
    </span>
  );
};

const Layout = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { t, language, setLanguage } = useTranslation();
  const isMobile = useIsMobile();
  const [user, setUser] = React.useState<any>(null);
  
  // 小屏时默认收起侧边栏，大屏时默认展开
  const [isSidebarCollapsed, setIsSidebarCollapsed] = React.useState(() => {
    if (typeof window !== 'undefined') {
      return window.innerWidth < 768;
    }
    return false;
  });

  React.useEffect(() => {
    const userData = sessionStorage.getItem('__global_liteknow_user');
    if (userData && userData !== 'undefined') {
      try {
        setUser(JSON.parse(userData));
      } catch {
        sessionStorage.removeItem('__global_liteknow_user');
      }
    } else if (!location.pathname.includes('/login')) {
      // session 中没有用户信息且不在登录页，尝试调用 API
      getCurrentUser()
        .then(res => {
          // 响应拦截器已解包，res 直接是用户对象
          if (res && res.id) {
            setUser(res);
            sessionStorage.setItem('__global_liteknow_user', JSON.stringify(res));
          }
        })
        .catch(() => {
          // API 也失败，不跳转，保持当前状态
        });
    }
  }, [location.pathname]);

  const handleLogout = () => {
    navigate('/login');
  };

  const toggleLanguage = () => {
    setLanguage(language === 'zh-CN' ? 'en-US' : 'zh-CN');
  };

  const isSettingsActive = location.pathname.startsWith('/settings');
  const sidebarWidth = isSidebarCollapsed ? 'w-[72px]' : 'w-[240px]';
  // 小屏时收起状态不占空间，展开时覆盖在内容上
  const contentMargin = isMobile ? 'ml-0' : (isSidebarCollapsed ? 'ml-[72px]' : 'ml-[240px]');

  // 判断当前导航是否激活
  const isNavActive = (path: string) => {
    return location.pathname === path || 
           (path === '/settings' && location.pathname.startsWith('/settings')) ||
           (path !== '/' && path !== '/settings' && location.pathname.startsWith(path));
  };

  return (
    <div className="min-h-screen bg-background">
      {/* 侧边栏 - 小屏时覆盖式 */}
      <aside 
        className={`fixed left-0 top-0 z-40 h-screen ${sidebarWidth} bg-sidebar border-r border-sidebar-border flex flex-col transition-all duration-300 ease-out ${
          isMobile
            ? (isSidebarCollapsed ? '-translate-x-full' : 'translate-x-0 shadow-xl')
            : ''
        }`}
      >
        {/* Logo */}
        <div className={`flex items-center gap-3 px-4 h-14 border-b border-sidebar-border shrink-0 ${isSidebarCollapsed ? 'justify-center' : ''}`}>
          <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center shrink-0 overflow-hidden">
            <span className="text-primary-foreground font-bold text-sm">L</span>
          </div>
          {!isSidebarCollapsed && (
            <div className="overflow-hidden">
              <p className="text-sm font-semibold text-sidebar-foreground leading-tight">轻知</p>
              <p className="text-xs text-muted-foreground leading-tight">LiteKnow</p>
            </div>
          )}
        </div>

        {/* 导航菜单 — RBAC 权限过滤 */}
        <nav className="flex-1 overflow-y-auto p-3 space-y-1">
          {mainNavItems.filter(item => {
            if (!item.permCode) return true;
            return user?.permissionCodes?.includes(item.permCode) ?? false;
          }).map((item) => {
            const Icon = item.icon;
            const isActive = isNavActive(item.path);
            
            return (
              <NavLink
                key={item.path}
                to={item.path}
                title={isSidebarCollapsed ? t(item.labelKey) || item.label : undefined}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-200 relative ${
                  isActive
                    ? 'text-sidebar-primary bg-sidebar-primary/10'
                    : 'text-muted-foreground hover:text-sidebar-foreground hover:bg-sidebar-accent'
                } ${isSidebarCollapsed ? 'justify-center' : ''}`}
              >
                {(isActive) && (
                  <motion.div
                    layoutId="sidebar-indicator"
                    className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-6 bg-sidebar-primary rounded-r-full"
                    transition={{ type: 'spring', stiffness: 300, damping: 30 }}
                  />
                )}
                <Icon className="w-5 h-5 shrink-0" />
                {!isSidebarCollapsed && <span className="truncate">{t(item.labelKey) || item.label}</span>}
              </NavLink>
            );
          })}
        </nav>

        {/* 侧边栏收起按钮 */}
        <div className="p-3 border-t border-sidebar-border shrink-0">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
            className={`w-full ${isSidebarCollapsed ? 'justify-center px-2' : 'justify-start'}`}
          >
            <PanelLeftIcon className={`w-4 h-4 transition-transform duration-300 ${isSidebarCollapsed ? 'rotate-180' : ''}`} />
            {!isSidebarCollapsed && <span className="ml-2">{t('sidebar.collapse') || '收起菜单'}</span>}
          </Button>
        </div>
      </aside>

      {/* 小屏遮罩层 - 侧边栏展开时显示 */}
      <AnimatePresence>
        {isMobile && !isSidebarCollapsed && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-30 bg-black/40"
            onClick={() => setIsSidebarCollapsed(true)}
          />
        )}
      </AnimatePresence>

      {/* 主内容区 */}
      <motion.div 
        className={`min-h-screen ${contentMargin} transition-all duration-300 ease-out`}
        animate={{ marginLeft: isMobile ? 0 : (isSidebarCollapsed ? '72px' : '240px') }}
      >
        {/* 顶部栏 */}
        <header className="h-14 bg-background border-b border-border flex items-center justify-between px-4 sticky top-0 z-30">
          {/* 左侧：菜单按钮(小屏) + 面包屑 */}
          <div className="flex items-center gap-3">
            {/* 小屏菜单按钮 */}
            {isMobile && (
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={() => setIsSidebarCollapsed(false)}
              >
                <PanelLeftIcon className="w-4 h-4" />
              </Button>
            )}
            
            {/* 面包屑导航 */}
            <nav className="flex items-center text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{t('breadcrumb.home') || '首页'}</span>
              <span className="mx-1.5">/</span>
              {(() => {
                const currentNav = mainNavItems.find((item) => isNavActive(item.path));
                return (
                  <span className="text-foreground font-medium">
                    {currentNav ? (t(currentNav.labelKey) || currentNav.label) : (t('nav.dashboard') || '工作台')}
                  </span>
                );
              })()}
            </nav>
          </div>

          {/* 右侧操作区 */}
          <div className="flex items-center gap-1.5">
            {/* 系统版本 + 时间 组合卡片 */}
            <div className="hidden sm:flex items-center gap-1.5 px-2 py-[3px] rounded-md bg-muted/80 border border-border/60 text-muted-foreground">
              <SystemVersionBadge />
              <span className="text-slate-300 text-[10px]">|</span>
              <SystemTime />
            </div>

            {/* 语言切换 */}
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleLanguage}
              className="h-7 w-7 rounded-md hover:bg-accent"
              title={language === 'zh-CN' ? 'Switch to English' : '切换为中文'}
            >
              <GlobeIcon className="w-3.5 h-3.5" />
            </Button>

            {/* 通知按钮 */}
            <Button variant="ghost" size="icon" className="h-7 w-7 rounded-md hover:bg-accent relative">
              <BellIcon className="w-3.5 h-3.5" />
              <span className="absolute top-1 right-1 w-2 h-2 bg-destructive rounded-full ring-2 ring-background" />
            </Button>

            {/* 内部分隔线 */}
            <div className="h-4 w-px bg-border mx-0.5" />

            {/* 用户信息 */}
            {user && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button className="flex items-center gap-2 pl-1 pr-2 py-[2px] rounded-lg hover:bg-accent transition-colors cursor-pointer border border-transparent hover:border-border/50">
                    <Avatar className="w-6 h-6 ring-2 ring-primary/10">
                      <AvatarImage src={user.avatar} />
                      <AvatarFallback className="text-[10px] font-semibold">{user.username?.[0] || 'U'}</AvatarFallback>
                    </Avatar>
                    <div className="text-left hidden md:block">
                      <p className="text-[13px] font-medium leading-tight text-foreground">{user.username}</p>
                      <p className="text-[10px] leading-none mt-[2px] text-muted-foreground/80">
                        {user.role === 'admin' ? (t('role.admin') || '管理员') : user.role === 'operator' ? (t('role.operator') || '运营') : (t('role.user') || '用户')}
                      </p>
                    </div>
                    <ChevronDownIcon className="w-3 h-3 text-muted-foreground/60 hidden md:block" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-44">
                  <DropdownMenuLabel className="text-[11px] text-muted-foreground pb-1">{t('user.myAccount') || '我的账户'}</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild className="text-xs py-2">
                    <Link to="/profile">{t('user.profile') || '个人资料'}</Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild className="text-xs py-2">
                    <Link to="/change-password">{t('user.changePassword') || '修改密码'}</Link>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={handleLogout} className="text-destructive focus:text-destructive text-xs py-2">
                    <LogOutIcon className="w-3.5 h-3.5 mr-2" />
                    {t('user.logout') || '退出登录'}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </header>

        {/* 页面内容 */}
        <main className="p-6">
          <Outlet />
        </main>
      </motion.div>
    </div>
  );
};

// 包装组件，提供 TranslationProvider
export const WrappedLayout = () => {
  return (
    <TranslationProvider>
      <Layout />
    </TranslationProvider>
  );
};

export default Layout;