import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { useI18n } from '../lib/i18n';

interface Props {
  onLogin: (email: string, password: string) => Promise<string | null>;
  onBackToWebsite: () => void;
}

export const LoginView: React.FC<Props> = ({ onLogin, onBackToWebsite }) => {
  const { lang, setLang, t } = useI18n();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) return;
    setLoading(true);
    setError(null);
    const errMsg = await onLogin(email.trim(), password);
    setLoading(false);
    if (errMsg) setError(errMsg);
  };

  return (
    <div className="grid min-h-dvh w-full bg-white lg:h-screen lg:grid-cols-2 lg:overflow-hidden">
      {/* LEFT HALF — Clean Production Login Form */}
      <div className="flex min-h-dvh flex-col justify-between overflow-y-auto lg:h-full lg:min-h-0">
        {/* Mobile-only Branded Workshop Header Strip */}
        <div className="relative h-32 w-full overflow-hidden bg-[#102740] sm:h-40 lg:hidden">
          <img
            src="/images/workshop-hero.jpg"
            alt="Qaswa Fabrications Workshop"
            className="h-full w-full object-cover opacity-80"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#102740]/90 via-[#102740]/35 to-transparent" />
          <div className="safe-pt absolute inset-x-0 top-0 flex items-center justify-between px-4 py-3 sm:px-8">
            <button
              type="button"
              onClick={onBackToWebsite}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white/90 px-3 text-xs font-semibold text-[#112336] shadow-xs backdrop-blur-xs transition active:bg-white"
            >
              <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />
              {t('login.back')}
            </button>

            <div className="inline-flex overflow-hidden rounded-lg border border-white/25 bg-white/90 p-0.5 text-[11px] font-bold shadow-xs backdrop-blur-xs">
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`rounded-md px-2.5 py-1 transition ${
                  lang === 'en' ? 'bg-[#2E6FA3] text-white' : 'text-[#475D73]'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLang('ur')}
                className={`rounded-md px-2.5 py-1 transition ${
                  lang === 'ur' ? 'bg-[#2E6FA3] text-white' : 'text-[#475D73]'
                }`}
              >
                اردو
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-1 flex-col justify-between px-5 py-6 sm:px-14 sm:py-8 lg:px-20 lg:py-7">
          {/* Desktop Top Bar */}
          <div className="hidden items-center justify-between lg:flex">
            <button
              type="button"
              onClick={onBackToWebsite}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#546A80] transition hover:text-[#2E6FA3]"
            >
              <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />
              {t('login.back')}
            </button>

            <div className="inline-flex overflow-hidden rounded-lg border border-[#DCE5EE] bg-[#FAFBFD] text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-2.5 py-1 transition ${
                  lang === 'en' ? 'bg-[#2E6FA3] text-white' : 'text-[#546A80]'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLang('ur')}
                className={`px-2.5 py-1 transition ${
                  lang === 'ur' ? 'bg-[#2E6FA3] text-white' : 'text-[#546A80]'
                }`}
              >
                اردو
              </button>
            </div>
          </div>

          <div className="mx-auto my-auto w-full max-w-sm py-4 animate-fade-up">
            <img
              src="/qaswa-logo.png"
              alt="Qaswa Fabrications"
              className="h-9 w-auto object-contain sm:h-10"
            />

            <h1 className="mt-5 text-2xl font-extrabold tracking-tight text-[#112336] sm:mt-7">
              {t('login.title')}
            </h1>
            <p className="mt-1 text-sm text-[#64788E]">{t('login.subtitle')}</p>

            <div className="silver-bar mt-4 h-[2px] w-full rounded-full opacity-70 sm:mt-5" />

            {error && (
              <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4 sm:mt-6">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#334B63]">
                  {t('login.email')}
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute top-3.5 start-3.5 h-4 w-4 text-[#79B3DB]" />
                  <input
                    type="email"
                    autoComplete="username"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@qaswafabrications.com"
                    className="font-mono-tech min-h-[46px] w-full rounded-xl border border-[#DCE5EE] bg-[#FAFBFD] py-2.5 pe-4 ps-10 text-sm text-[#112336] transition focus:border-[#4F94C4] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#334B63]">
                  {t('login.password')}
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-3.5 start-3.5 h-4 w-4 text-[#79B3DB]" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="min-h-[46px] w-full rounded-xl border border-[#DCE5EE] bg-[#FAFBFD] py-2.5 pe-11 ps-10 text-sm text-[#112336] transition focus:border-[#4F94C4] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute top-1.5 end-1.5 flex h-9 w-9 items-center justify-center rounded-lg text-[#7A8DA1] hover:text-[#112336]"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="metallic-sheen qaswa-blue-gradient mt-2 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold text-white shadow-sm transition hover:brightness-105 disabled:opacity-70"
              >
                {loading ? t('login.signingIn') : t('login.submit')}
                <ArrowRight className="h-4 w-4 rtl:rotate-180" />
              </button>
            </form>
          </div>

          <div className="safe-pb pt-4 text-center text-[11px] text-[#8A9BAE] lg:text-start">
            © {new Date().getFullYear()} Qaswa Fabrications
          </div>
        </div>
      </div>

      {/* RIGHT HALF — Fixed 100vh Clean Unobstructed Image */}
      <div className="relative hidden h-screen overflow-hidden bg-[#EEF4FA] lg:block">
        <img
          src="/images/senfeng-portrait.jpg"
          alt="Qaswa Fabrications SENFENG CNC Press Brake"
          className="h-full w-full object-cover object-center"
        />
      </div>
    </div>
  );
};
