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
    <div className="grid h-screen w-screen overflow-hidden bg-white lg:grid-cols-2">
      {/* LEFT HALF — Fixed 100vh Clean Production Login Form */}
      <div className="flex h-full flex-col justify-between overflow-y-auto px-6 py-7 sm:px-14 lg:px-20">
        <div className="flex items-center justify-between">
          <button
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

        <div className="mx-auto w-full max-w-sm animate-fade-up">
          <img
            src="/qaswa-logo.png"
            alt="Qaswa Fabrications"
            className="h-10 w-auto object-contain"
          />

          <h1 className="mt-7 text-2xl font-extrabold tracking-tight text-[#112336]">
            {t('login.title')}
          </h1>
          <p className="mt-1 text-sm text-[#64788E]">{t('login.subtitle')}</p>

          <div className="silver-bar mt-5 h-[2px] w-full rounded-full opacity-70" />

          {error && (
            <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#334B63]">
                {t('login.email')}
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-3 start-3.5 h-4 w-4 text-[#79B3DB]" />
                <input
                  type="email"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@qaswafabrications.com"
                  className="font-mono-tech w-full rounded-xl border border-[#DCE5EE] bg-[#FAFBFD] py-2.5 pe-4 ps-10 text-sm text-[#112336] transition focus:border-[#4F94C4] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#334B63]">
                {t('login.password')}
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-3 start-3.5 h-4 w-4 text-[#79B3DB]" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-[#DCE5EE] bg-[#FAFBFD] py-2.5 pe-10 ps-10 text-sm text-[#112336] transition focus:border-[#4F94C4] focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute top-2.5 end-3 text-[#7A8DA1] hover:text-[#112336]"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="metallic-sheen qaswa-blue-gradient mt-2 flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold text-white shadow-sm transition hover:brightness-105 disabled:opacity-70"
            >
              {loading ? t('login.signingIn') : t('login.submit')}
              <ArrowRight className="h-4 w-4 rtl:rotate-180" />
            </button>
          </form>
        </div>

        <div className="text-[11px] text-[#8A9BAE]">
          © {new Date().getFullYear()} Qaswa Fabrications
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
