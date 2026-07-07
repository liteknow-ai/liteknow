import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useTranslation } from '@/hooks/use-translation';
import { login } from '@/api/auth';
import {
  UserIcon,
  LockIcon,
  EyeIcon,
  EyeOffIcon,
  DatabaseIcon,
  CpuIcon,
  ShieldIcon,
  ZapIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { toast } from 'sonner';

export default function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  // 产品特性数据
  const features = [
    {
      icon: DatabaseIcon,
      title: t('login.featureRag') || 'RAG知识库',
      description: t('login.featureRagDesc') || '智能文档解析与问答',
    },
    {
      icon: CpuIcon,
      title: t('login.featureFinetune') || '模型微调',
      description: t('login.featureFinetuneDesc') || '零代码可视化操作',
    },
    {
      icon: ShieldIcon,
      title: t('login.featurePrivate') || '私有化部署',
      description: t('login.featurePrivateDesc') || '数据完全自持',
    },
    {
      icon: ZapIcon,
      title: t('login.featureOps') || '极简运维',
      description: t('login.featureOpsDesc') || '一键部署与升级',
    },
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!username.trim()) {
      toast.error(t('login.pleaseEnterUsername') || '请输入用户名');
      return;
    }
    if (!password.trim()) {
      toast.error(t('login.pleaseEnterPassword') || '请输入密码');
      return;
    }

    setIsLoading(true);

    try {
      const result = await login({ username, password });

      // 响应拦截器已解包，result 直接是 { token, user, refreshToken }
      const { token, user, refreshToken } = result;

      // 存储token到sessionStorage
      sessionStorage.setItem('__global_liteknow_token', token);
      sessionStorage.setItem('__global_liteknow_refreshToken', refreshToken || '');
      if (user) sessionStorage.setItem('__global_liteknow_user', JSON.stringify(user));

      if (rememberMe) {
        localStorage.setItem('__global_liteknow_token', token);
        localStorage.setItem('__global_liteknow_refreshToken', refreshToken || '');
        localStorage.setItem('__global_liteknow_remember_user', username);
      }

      toast.success(t('login.loginSuccess') || '登录成功！');
      navigate('/');
    } catch (error: any) {
      const message = error.response?.data?.message || error.message || (t('login.networkError') || '网络错误，请稍后重试');
      toast.error(message);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex">
      {/* 左侧品牌展示区 */}
      <div className="hidden lg:flex lg:w-1/2 flex-col justify-between relative overflow-hidden bg-gradient-to-br from-primary via-primary to-[hsl(224,76%,48%)]">
        {/* 装饰性背景元素 */}
        <div className="absolute inset-0 overflow-hidden">
          <div className="absolute -top-40 -left-40 w-80 h-80 bg-white/5 rounded-full blur-3xl" />
          <div className="absolute top-1/3 -right-20 w-60 h-60 bg-white/5 rounded-full blur-3xl" />
          <div className="absolute bottom-20 left-1/4 w-40 h-40 bg-white/5 rounded-full blur-2xl" />
        </div>

        {/* 主内容区域 */}
        <div className="relative z-10 px-16 py-12 flex-1 flex flex-col">
          {/* Logo区域 */}
          <div className="flex items-center gap-3 mb-12">
            <div className="w-12 h-12 rounded-xl bg-white flex items-center justify-center shrink-0 overflow-hidden">
              <span className="text-primary font-bold text-lg">L</span>
            </div>
            <div>
              <h1 className="text-2xl font-bold text-white">{t('login.brandName') || '轻知'}</h1>
              <p className="text-sm text-white/70">LiteKnow</p>
            </div>
          </div>

          {/* 核心宣传语 */}
          <div className="mb-12">
            <h2 className="text-4xl font-bold text-white leading-tight mb-4">
              {t('login.brandSlogan1') || '轻量化私有化'}
              <br />
              {t('login.brandSlogan2') || 'AI中台解决方案'}
            </h2>
            <p className="text-lg text-white/80 max-w-md">
              {t('login.brandDesc') || '面向中小微企业的AI转型底座，低成本、高效率、数据自持'}
            </p>
          </div>

          {/* 产品特性卡片 */}
          <div className="grid grid-cols-2 gap-4 max-w-lg">
            {features.map((feature, index) => (
              <motion.div
                key={feature.title}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.1 + index * 0.1 }}
                className="rounded-lg p-5 bg-white/10 backdrop-blur-sm border border-white/10 hover:bg-white/15 transition-colors duration-300"
              >
                <feature.icon className="w-6 h-6 text-white/90 mb-3" />
                <h3 className="text-base font-semibold text-white mb-1">{feature.title}</h3>
                <p className="text-sm text-white/70">{feature.description}</p>
              </motion.div>
            ))}
          </div>
        </div>

        {/* 底部版权信息 */}
        <div className="relative z-10 px-16 py-6">
          <p className="text-sm text-white/60">
            {t('login.copyright') || '© 2026 轻知 LiteKnow · 开源社区版'}
          </p>
        </div>
      </div>

      {/* 右侧登录表单区 - 移动端全屏显示，桌面端占一半 */}
      <div className="w-full lg:w-1/2 flex items-center justify-center sm:p-6 p-4 bg-muted">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="w-full max-w-md"
        >
          {/* 移动端Logo - 只在lg以下显示，紧凑布局 */}
          <div className="hidden lg:flex items-center justify-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-lg bg-primary flex items-center justify-center shrink-0 overflow-hidden">
              <span className="text-primary-foreground font-bold text-base">L</span>
            </div>
            <div>
              <p className="text-lg font-semibold text-foreground">{t('login.brandName') || '轻知'}</p>
              <p className="text-xs text-muted-foreground">LiteKnow</p>
            </div>
          </div>

          {/* 登录卡片 - 移动端无边框全宽，桌面端有圆角阴影 */}
          <div className="bg-card lg:rounded-2xl sm:p-8 p-5 shadow-xl shadow-black/5">
            {/* 标题区域 */}
            <div className="mb-6 sm:mb-8">
              <h1 className="text-xl sm:text-2xl font-bold text-foreground mb-2">{t('login.welcomeBack') || '欢迎回来'}</h1>
              <p className="text-sm sm:text-base text-muted-foreground">{t('login.pleaseLogin') || '请登录您的账户'}</p>
            </div>

            {/* 登录表单 */}
            <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-6">
              {/* 用户名 */}
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">{t('login.username') || '用户名'}</label>
                <div className="relative">
                  <UserIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                  <Input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={t('login.usernamePlaceholder') || '请输入用户名'}
                    className="pl-10 h-11 sm:h-12"
                  />
                </div>
              </div>

              {/* 密码 */}
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">{t('login.password') || '密码'}</label>
                <div className="relative">
                  <LockIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
                  <Input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={t('login.passwordPlaceholder') || '请输入密码'}
                    className="pl-10 pr-10 h-11 sm:h-12"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                  >
                    {showPassword ? (
                      <EyeOffIcon className="w-5 h-5" />
                    ) : (
                      <EyeIcon className="w-5 h-5" />
                    )}
                  </button>
                </div>
              </div>

              {/* 选项行 */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="remember"
                    checked={rememberMe}
                    onCheckedChange={(checked) => setRememberMe(checked as boolean)}
                  />
                  <label htmlFor="remember" className="text-sm text-muted-foreground cursor-pointer">
                    {t('login.rememberMe') || '记住登录状态'}
                  </label>
                </div>
                <button
                  type="button"
                  className="text-sm text-primary hover:text-primary/80 transition-colors"
                >
                  {t('login.forgotPassword') || '忘记密码?'}
                </button>
              </div>

              {/* 登录按钮 */}
              <Button
                type="submit"
                disabled={isLoading}
                className="w-full h-11 sm:h-12 text-base font-medium"
              >
                {isLoading ? (
                  <div className="flex items-center gap-2">
                    <div className="w-4 h-4 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />
                    {t('login.loggingIn') || '登录中...'}
                  </div>
                ) : (
                  t('login.loginButton') || '登录'
                )}
              </Button>
            </form>

          </div>

          {/* 底部注册引导 */}
          <div className="mt-4 sm:mt-6 text-center">
            <p className="text-sm text-muted-foreground">
              {t('login.noAccount') || '还没有账户？'}{' '}
              <button className="text-primary hover:text-primary/80 font-medium transition-colors">
                {t('login.contactSales') || '联系销售'}
              </button>
            </p>
          </div>
        </motion.div>
      </div>
    </div>
  );
}