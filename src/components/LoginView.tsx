import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, ArrowRight, Loader2 } from 'lucide-react';
import type { PilotDesigner } from '../types';
import { api, setAuthToken } from '../api';

interface LoginViewProps {
  onLogin: (employee: PilotDesigner, remember: boolean) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({ onLogin }) => {
  const adminEntry = window.location.pathname === '/admin/login';
  const [accountInput, setAccountInput] = useState(adminEntry ? 'zhang.zj@boyun.cn' : '');
  const [password, setPassword] = useState<string>('');
  const [captchaId, setCaptchaId] = useState<string>('');
  const [captchaSvg, setCaptchaSvg] = useState<string>('');
  const [captchaInput, setCaptchaInput] = useState<string>('');
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showForgotHint, setShowForgotHint] = useState(false);

  const refreshCaptcha = async () => {
    setCaptchaInput('');
    try {
      const cap = await api.getCaptcha();
      setCaptchaId(cap.captchaId);
      setCaptchaSvg(cap.svgDataUrl);
    } catch {
      setError('无法连接后端服务，请确认 Node 服务已启动（端口 3001）');
    }
  };

  useEffect(() => {
    refreshCaptcha();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawKey = accountInput.trim();
    if (!rawKey) {
      setError('请输入邮箱或账号');
      return;
    }
    if (!password.trim()) {
      setError('请输入登录密码');
      return;
    }
    if (!captchaInput.trim()) {
      setError('请输入图形验证码');
      return;
    }

    setError('');
    setLoading(true);
    try {
      const { token, user } = await api.login({
        email: rawKey,
        password,
        captchaId,
        captchaCode: captchaInput.trim(),
        remember,
      });
      setAuthToken(token, remember);
      onLogin(user, remember);
    } catch (err) {
      setError(err instanceof Error ? err.message : '登录失败，请重试');
      refreshCaptcha();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#ECEAE4] flex items-center">
      {/* Full-Bleed Sunlit Museum Studio Photography Backdrop */}
      <img
        src="/assets/login_hero.jpg"
        alt="博韵文化文创设计空间"
        className="absolute inset-0 w-full h-full object-cover object-left"
      />

      {/* Subtle Atmospheric Scrims */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(108deg, rgba(16, 20, 19, 0.28) 0%, rgba(16, 20, 19, 0.08) 52%, rgba(244, 242, 237, 0.24) 100%)',
        }}
      />
      <div
        className="absolute inset-x-0 bottom-0 h-72 pointer-events-none"
        style={{
          background:
            'linear-gradient(to top, rgba(12, 16, 15, 0.72) 0%, rgba(12, 16, 15, 0.34) 48%, transparent 100%)',
        }}
      />

      {/* Main Content Container */}
      <div className="relative z-10 w-full max-w-[1440px] mx-auto min-h-screen px-8 lg:px-14 py-9 flex flex-col justify-between">
        {/* Top Minimalist Brand Mark */}
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#0F5F5B] text-white font-serif-cn font-bold text-base flex items-center justify-center shadow-lg shadow-black/15">
              博
            </div>
            <div>
              <div className="text-[16px] font-semibold tracking-wider text-white font-serif-cn drop-shadow-xs">
                博韵云创
              </div>
              <div className="text-[10px] tracking-[0.2em] uppercase text-white/80">
                BOYUN CULTURAL DESIGN
              </div>
            </div>
          </div>

          <div className="hidden sm:block text-xs text-[#111318]/70 bg-white/65 backdrop-blur-md px-3.5 py-1.5 rounded-full border border-white/70">
            博韵文化 · 文创 AI 设计平台
          </div>
        </header>

        {/* Center Stage: Right Floating Frosted-Glass Login Card */}
        <div className="my-auto py-6 flex items-center justify-center lg:justify-end lg:pr-4">
          <div className="w-full max-w-[400px] rounded-[24px] bg-white/92 backdrop-blur-2xl border border-white/85 shadow-[0_24px_70px_rgba(16,24,40,0.16)] p-8 sm:p-9">
            <div className="mb-7">
              <h1 className="text-[22px] font-semibold tracking-tight text-[#111318]">
                {adminEntry ? '管理员登录' : '登录工作空间'}
              </h1>
              <p className="text-xs text-[#666D7A] mt-1">
                {adminEntry ? '请使用设计主管账号登录' : '请使用账号密码登录'}
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="login-account" className="block text-xs font-medium text-[#525866] mb-1.5">
                  邮箱 / 账号
                </label>
                <input
                  id="login-account"
                  name="account"
                  type="text"
                  autoComplete="username"
                  value={accountInput}
                  onChange={(e) => {
                    setAccountInput(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="请输入邮箱或账号"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-black/[0.11] text-sm text-[#111318] placeholder:text-[#A0A6B1] focus:outline-none focus:border-[#0F5F5B] focus:ring-2 focus:ring-[#0F5F5B]/12 transition-all"
                />
              </div>

              <div>
                <label htmlFor="login-password" className="block text-xs font-medium text-[#525866] mb-1.5">
                  密码
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder="请输入登录密码"
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-white border border-black/[0.11] text-sm text-[#111318] placeholder:text-[#A0A6B1] focus:outline-none focus:border-[#0F5F5B] focus:ring-2 focus:ring-[#0F5F5B]/12 transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? '隐藏密码' : '显示密码'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#868C98] hover:text-[#111318] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="login-captcha" className="block text-xs font-medium text-[#525866] mb-1.5">
                  验证码
                </label>
                <div className="flex items-center gap-2.5">
                  <input
                    id="login-captcha"
                    name="captcha"
                    type="text"
                    maxLength={4}
                    autoComplete="off"
                    value={captchaInput}
                    onChange={(e) => {
                      setCaptchaInput(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder="请输入 4 位验证码"
                    className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-white border border-black/[0.11] text-sm tracking-widest uppercase text-[#111318] placeholder:tracking-normal placeholder:normal-case placeholder:text-[#A0A6B1] focus:outline-none focus:border-[#0F5F5B] focus:ring-2 focus:ring-[#0F5F5B]/12 transition-all"
                  />
                  <button
                    type="button"
                    onClick={refreshCaptcha}
                    title="点击刷新验证码"
                    aria-label="刷新图形验证码"
                    className="shrink-0 w-[118px] h-[42px] rounded-xl overflow-hidden border border-black/[0.1] hover:border-[#135B56]/45 transition-colors cursor-pointer bg-[#FAF8F4] flex items-center justify-center"
                  >
                    {captchaSvg ? (
                      <img
                        src={captchaSvg}
                        alt="图形验证码"
                        className="w-[118px] h-[42px] block select-none object-cover"
                      />
                    ) : (
                      <span className="text-[11px] text-[#8C877E]">加载中…</span>
                    )}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs pt-0.5">
                <label className="flex items-center gap-2 text-[#525866] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                    className="accent-[#0F5F5B] w-3.5 h-3.5"
                  />
                  <span>7 天内保持登录</span>
                </label>
                <button
                  type="button"
                  onClick={() => setShowForgotHint((v) => !v)}
                  className="text-[#666D7A] hover:text-[#0F5F5B] transition-colors cursor-pointer"
                >
                  忘记密码？
                </button>
              </div>

              {showForgotHint && (
                <div className="rounded-xl bg-[#F5F6F8] border border-black/[0.06] px-3 py-2 text-[11px] text-[#525866] leading-relaxed">
                  请联系设计部管理员在「员工管理」中重置账号密码。
                </div>
              )}

              {error && <div className="text-xs text-[#B91C1C]">{error}</div>}

              <button
                type="submit"
                disabled={loading}
                className="studio-btn-primary w-full py-3 mt-1 rounded-xl text-sm font-medium flex items-center justify-center gap-2 cursor-pointer disabled:opacity-65"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <>
                    登录
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          </div>
        </div>

        {/* Bottom Editorial Statement + Quiet Footer */}
        <footer className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="hidden lg:block max-w-[460px]">
            <div className="inline-block w-8 h-[2px] bg-[#D8B878] mb-3" />
            <h2 className="text-[32px] leading-[1.25] font-serif-cn font-normal tracking-wide text-white drop-shadow-xs">
              器物有灵，创意成章。
            </h2>
            <p className="text-xs text-white/80 mt-2 leading-relaxed">
              馆藏文物原型解析 · 多模态 AI 辅助创意 · Adobe 专业深化工作流
            </p>
          </div>

          <div className="flex items-center justify-between lg:justify-end gap-6 text-[11px] text-white/75">
            <span>馆藏灵感 · 南宋龙泉窑青瓷莲瓣纹</span>
            <span className="hidden sm:inline">© 2026 博韵文化</span>
          </div>
        </footer>
      </div>
    </div>
  );
};
