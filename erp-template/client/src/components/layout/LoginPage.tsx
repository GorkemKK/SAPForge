import { useState } from 'react';
import { AlertCircle, ArrowRight, Check, Eye, EyeOff, Lock, Mail, Moon, Sun } from 'lucide-react';
import { ApiError, isSandboxMode } from '../../api';
import { useApp } from '../../context/AppContext';
import { formatDate, L } from '../../i18n';
import { MODULE_INFO } from '../../tcodes';
import { CompanyLogo } from '../ui/CompanyLogo';

export function LoginPage() {
  const { config, login, lang, setLang, dark, toggleDark, notify, enabledModules } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const company = config?.company;
  const slug = company?.slug || 'firma';
  const emailHint = `admin@${slug}.com`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email.trim(), password);
      notify(L(lang, 'Oturum açıldı.', 'Signed in successfully.'), 'success');
    } catch (err) {
      if (err instanceof ApiError && err.status === 423) {
        const payload = err.data as { lockedUntil?: string } | undefined;
        const untilText = payload?.lockedUntil ? formatDate(payload.lockedUntil, lang, true) : '';
        setError(
          L(
            lang,
            `Çok fazla hatalı giriş denemesi nedeniyle hesap kilitlendi.${untilText ? ` Kilit açılış: ${untilText}` : ''}`,
            `Account is temporarily locked due to repeated failed attempts.${untilText ? ` Locked until: ${untilText}` : ''}`
          )
        );
      } else if (err instanceof ApiError && err.status === 429) {
        const retry = err.retryAfter ? ` (${err.retryAfter}s)` : '';
        setError(
          L(
            lang,
            `Çok fazla giriş isteği gönderildi. Lütfen kısa süre bekleyip tekrar deneyin${retry}.`,
            `Too many sign-in attempts. Please wait and try again${retry}.`
          )
        );
      } else {
        setError(
          err instanceof Error
            ? err.message
            : L(
                lang,
                'Giriş başarısız. Bilgilerinizi kontrol edin.',
                'Login failed. Check credentials.'
              )
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[var(--sap-bg)]">
      {/* Left: Refined Editorial Brand Identity Column */}
      <aside
        className="lg:col-span-5 text-white flex flex-col justify-between p-8 sm:p-10 lg:p-14 relative overflow-hidden"
        style={{
          background:
            'linear-gradient(155deg, var(--sap-brand-panel-start) 0%, var(--sap-brand-panel-end) 100%)',
        }}
      >
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.045]"
          style={{
            backgroundImage:
              'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)',
            backgroundSize: '56px 56px',
          }}
        />

        <div className="relative z-10">
          <div className="flex items-center gap-3.5">
            <div className="rounded-xl p-0.5 bg-white/12 border border-white/20">
              <CompanyLogo company={company} size="md" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-medium uppercase tracking-[0.16em] text-white/65">
                {L(lang, 'Kurumsal ERP Sistemi', 'Enterprise ERP')}
              </div>
              <div className="text-sm font-semibold text-white truncate">
                {config?.deployment?.appTitle || `${company?.name || 'SAP'} ERP`}
              </div>
            </div>
          </div>

          <div className="mt-12 lg:mt-16">
            {company?.companyCode && (
              <span className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full text-[11px] font-mono font-medium bg-white/10 border border-white/20 text-white/90 tracking-wide">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                BUKRS {company.companyCode}
              </span>
            )}

            <h1 className="mt-5 text-3xl sm:text-4xl font-semibold tracking-[-0.03em] text-white leading-[1.12]">
              {company?.name || 'SAP ERP'}
            </h1>
            {company?.sector && (
              <p className="mt-3 text-sm text-white/75 font-medium max-w-sm leading-relaxed">
                {company.sector}
              </p>
            )}

            {enabledModules.length > 0 && (
              <div className="mt-10 pt-6 border-t border-white/14">
                <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-white/55 mb-3.5">
                  {L(lang, 'Aktif Modüller', 'Active Modules')}
                </p>
                <ul className="space-y-2.5">
                  {enabledModules.map((mod) => (
                    <li key={mod} className="flex items-center gap-2.5 text-sm text-white/88">
                      <span className="w-4 h-4 rounded-full bg-white/14 flex items-center justify-center shrink-0">
                        <Check className="w-2.5 h-2.5 text-white" />
                      </span>
                      <span className="truncate">
                        {lang === 'tr' ? MODULE_INFO[mod].labelTr : MODULE_INFO[mod].labelEn}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>

        <div className="relative z-10 mt-12 pt-5 border-t border-white/14 flex flex-wrap items-center justify-between gap-3 text-xs text-white/65">
          <div className="flex items-center gap-2">
            <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <span>{L(lang, 'Sistem Çevrimiçi', 'System Online')}</span>
          </div>
          <span className="font-mono uppercase tracking-wide text-white/75">
            {config?.localization?.currency || 'TRY'} · {config?.deployment?.dbType || 'sqlite'}
          </span>
        </div>
      </aside>

      {/* Right: Warm Archival Paper Backdrop + Pure White Editorial Card */}
      <main className="lg:col-span-7 flex flex-col bg-[var(--sap-bg)]">
        <div className="flex items-center justify-end gap-2 px-6 py-5">
          {isSandboxMode() && (
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-full border border-[var(--sap-critical-border)] bg-[var(--sap-critical-bg)] text-[var(--sap-critical)]">
              SANDBOX
            </span>
          )}
          <div
            className="inline-flex items-center rounded-lg border border-[var(--sap-border)] bg-[var(--sap-surface-2)] p-0.5 text-xs font-semibold"
            role="group"
            aria-label="Language switcher"
          >
            {(['tr', 'en'] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setLang(code)}
                className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer uppercase ${
                  lang === code
                    ? 'bg-[var(--sap-surface)] text-[var(--sap-text)] shadow-xs'
                    : 'text-[var(--sap-text-muted)] hover:text-[var(--sap-text)]'
                }`}
              >
                {code}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={toggleDark}
            className="p-2 rounded-lg border border-[var(--sap-border)] bg-[var(--sap-surface)] text-[var(--sap-text-muted)] hover:text-[var(--sap-text)] hover:bg-[var(--sap-surface-2)] transition-colors cursor-pointer"
            aria-label="Toggle theme"
          >
            {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        <div className="flex-1 flex items-center justify-center px-6 sm:px-10 pb-14">
          <div className="w-full max-w-[420px] rounded-2xl border border-[var(--sap-border)] bg-[var(--sap-surface)] p-8 sm:p-9 shadow-[var(--sap-shadow-card)]">
            <div className="mb-7">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--sap-text-subtle)]">
                {L(lang, 'Çalışma Alanı Girişi', 'Workspace Sign In')}
              </p>
              <h2 className="mt-1.5 text-2xl font-semibold tracking-[-0.03em] text-[var(--sap-text)]">
                {L(lang, 'Hesabınıza Giriş Yapın', 'Sign In')}
              </h2>
              <p className="mt-1.5 text-sm text-[var(--sap-text-muted)]">
                {L(
                  lang,
                  'Devam etmek için kurumsal kullanıcı bilgilerinizi girin.',
                  'Enter your corporate credentials to continue.'
                )}
              </p>
            </div>

            {error && (
              <div className="mb-5 flex items-start gap-2.5 p-3 rounded-lg bg-[var(--sap-negative-bg)] border border-[var(--sap-negative-border)] text-[var(--sap-negative)] text-sm">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="fiori-label" htmlFor="login-email">
                  {L(lang, 'Kurumsal E-posta', 'Work Email')}
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--sap-text-subtle)] pointer-events-none" />
                  <input
                    id="login-email"
                    type="email"
                    required
                    autoFocus
                    autoComplete="username"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={emailHint}
                    className="fiori-input pl-10 pr-3.5 py-2.5"
                  />
                </div>
              </div>

              <div>
                <label className="fiori-label" htmlFor="login-password">
                  {L(lang, 'Şifre', 'Password')}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--sap-text-subtle)] pointer-events-none" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="fiori-input pl-10 pr-10 py-2.5"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-[var(--sap-text-subtle)] hover:text-[var(--sap-text)] hover:bg-[var(--sap-surface-2)] transition-colors cursor-pointer"
                    aria-label={
                      showPassword
                        ? L(lang, 'Şifreyi gizle', 'Hide password')
                        : L(lang, 'Şifreyi göster', 'Show password')
                    }
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="fiori-btn-primary w-full py-2.5 text-sm inline-flex items-center justify-center gap-2 cursor-pointer mt-2"
              >
                {submitting ? (
                  <>
                    <span className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                    {L(lang, 'Oturum açılıyor...', 'Signing in...')}
                  </>
                ) : (
                  <>
                    {L(lang, 'Oturum Aç', 'Sign In')}
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>

            <p className="mt-6 text-xs text-[var(--sap-text-subtle)] font-mono">
              {L(lang, `Örnek: ${emailHint}`, `Example: ${emailHint}`)}
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
