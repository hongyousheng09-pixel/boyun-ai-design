import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Loader2, ShieldCheck, Layers, Database } from 'lucide-react';
import type { PilotDesigner } from '../types';
import { api, setAuthToken } from '../api';

interface LoginViewProps {
  onLogin: (employee: PilotDesigner, remember: boolean) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({ onLogin }) => {
  const [accountInput, setAccountInput] = useState<string>('');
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
      setError('无法连接后端服务，请确认服务进程已正常启动');
    }
  };

  useEffect(() => {
    refreshCaptcha();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawKey = accountInput.trim();
    if (!rawKey) {
      setError('请输入登录账号');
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
    <div className="min-h-screen w-full bg-[#F4F5F7] flex">
      {/* Left Enterprise Brand & Architecture Column (Desktop) */}
      <div className="hidden lg:flex lg:w-[46%] xl:w-[44%] bg-[#111827] text-white flex-col justify-between p-12 relative overflow-hidden">
        <div
          className="absolute inset-0 opacity-[0.07] pointer-events-none"
          style={{
            backgroundImage:
              'linear-gradient(to right, #94A3B8 1px, transparent 1px), linear-gradient(to bottom, #94A3B8 1px, transparent 1px)',
            backgroundSize: '36px 36px',
          }}
        />

        <div className="relative z-10 flex items-center gap-3">
          <div className="w-8 h-8 rounded-md bg-[#2563EB] text-white font-bold text-sm flex items-center justify-center">
            BY
          </div>
          <div>
            <div className="text-[15px] font-semibold tracking-tight text-white">博韵云创</div>
            <div className="text-[11px] text-[#9CA3AF]">博韵文化设计协同工作台</div>
          </div>
        </div>

        <div className="relative z-10 max-w-md space-y-6">
          <div>
            <h2 className="text-[26px] font-semibold tracking-tight leading-snug text-white">
              文创研发协同与资产管理平台
            </h2>
            <p className="text-[13px] text-[#9CA3AF] mt-2.5 leading-relaxed">
              面向博物馆文创团队的内部设计生产系统，统一管理项目立项、参考素材、画布协同出图、审稿打样及企业知识资产。
            </p>
          </div>

          <div className="space-y-3 pt-4 border-t border-white/10">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-4 h-4 text-[#60A5FA] shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-medium text-white">内网部署与权限隔离</div>
                <div className="text-[11.5px] text-[#9CA3AF] mt-0.5">
                  支持按专业小组与岗位隔离数据，密钥加密托管，馆方受限原图外发前强提醒拦截。
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Layers className="w-4 h-4 text-[#60A5FA] shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-medium text-white">生产级设计链路闭环</div>
                <div className="text-[11.5px] text-[#9CA3AF] mt-0.5">
                  覆盖线稿矢量导出、多图融合、三视图与礼盒延展、正式版本比对及工厂多轮打样留痕。
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Database className="w-4 h-4 text-[#60A5FA] shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-medium text-white">数据持久化与定向恢复</div>
                <div className="text-[11.5px] text-[#9CA3AF] mt-0.5">
                  画布历史快照实时落盘，支持全量备份及指定项目定向恢复，保障研发资产可追溯。
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-[11px] text-[#6B7280] flex items-center justify-between">
          <span>© {new Date().getFullYear()} 博韵文化 · 内部系统</span>
          <span>v2.6 Enterprise</span>
        </div>
      </div>

      {/* Right Clean Authentication Form */}
      <div className="flex-1 flex flex-col justify-center items-center px-6 py-12 bg-white lg:bg-[#F7F8FA]">
        <div className="w-full max-w-[380px] bg-white lg:border lg:border-[#E5E6EB] lg:rounded-lg lg:p-8 lg:shadow-[0_2px_8px_rgba(15,23,42,0.04)]">
          <div className="flex items-center gap-2.5 mb-6 lg:hidden">
            <div className="w-7 h-7 rounded-md bg-[#2563EB] text-white font-bold text-xs flex items-center justify-center">
              BY
            </div>
            <span className="text-sm font-semibold text-[#1D2129]">博韵云创</span>
          </div>

          <div className="mb-6">
            <h1 className="text-[20px] font-semibold text-[#1D2129]">账号登录</h1>
            <p className="text-xs text-[#86909C] mt-1">请使用内部员工账号登录工作台</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-account" className="block text-xs font-medium text-[#4E5969] mb-1.5">
                登录账号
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
                placeholder="请输入账号或邮箱"
                className="w-full px-3 py-2 rounded-md bg-white border border-[#D0D5DD] text-sm text-[#1D2129] placeholder:text-[#98A2B3] focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 transition-colors"
              />
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-medium text-[#4E5969] mb-1.5">
                登录密码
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
                  placeholder="请输入密码"
                  className="w-full pl-3 pr-9 py-2 rounded-md bg-white border border-[#D0D5DD] text-sm text-[#1D2129] placeholder:text-[#98A2B3] focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? '隐藏密码' : '显示密码'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#86909C] hover:text-[#1D2129] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="login-captcha" className="block text-xs font-medium text-[#4E5969] mb-1.5">
                图形验证码
              </label>
              <div className="flex items-center gap-2">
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
                  placeholder="4 位验证码"
                  className="flex-1 min-w-0 px-3 py-2 rounded-md bg-white border border-[#D0D5DD] text-sm tracking-widest uppercase text-[#1D2129] placeholder:tracking-normal placeholder:normal-case placeholder:text-[#98A2B3] focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 transition-colors"
                />
                <button
                  type="button"
                  onClick={refreshCaptcha}
                  title="点击刷新验证码"
                  aria-label="刷新图形验证码"
                  className="shrink-0 w-[112px] h-[38px] rounded-md overflow-hidden border border-[#D0D5DD] hover:border-[#2563EB] transition-colors cursor-pointer bg-[#F7F8FA] flex items-center justify-center"
                >
                  {captchaSvg ? (
                    <img
                      src={captchaSvg}
                      alt="图形验证码"
                      className="w-[112px] h-[38px] block select-none object-cover"
                    />
                  ) : (
                    <span className="text-[11px] text-[#86909C]">加载中</span>
                  )}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs pt-0.5">
              <label className="inline-flex items-center gap-1.5 text-[#4E5969] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  className="rounded border-[#D0D5DD] accent-[#2563EB]"
                />
                <span>保持登录状态</span>
              </label>
              <button
                type="button"
                onClick={() => setShowForgotHint((v) => !v)}
                className="text-[#4E5969] hover:text-[#2563EB] cursor-pointer"
              >
                忘记密码？
              </button>
            </div>

            {showForgotHint && (
              <div className="px-3 py-2 rounded-md bg-[#F7F8FA] border border-[#E5E6EB] text-[11.5px] text-[#4E5969]">
                请联系部门主管或管理员在「团队管理」中重置账号密码。
              </div>
            )}

            {error && (
              <div className="px-3 py-2 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#DC2626]">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-medium flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-60"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              {loading ? '正在验证...' : '登录'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
