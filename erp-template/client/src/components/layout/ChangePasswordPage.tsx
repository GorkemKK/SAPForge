import { useState } from 'react';
import { AlertCircle, Check, Eye, EyeOff, KeyRound, Lock, LogOut, Moon, Sun } from 'lucide-react';
import { api } from '../../api';
import { useApp } from '../../context/AppContext';
import { L } from '../../i18n';
import type { AuthUser } from '../../types';
import { CompanyLogo } from '../ui/CompanyLogo';
import { Modal } from '../ui/Modal';

export function ChangePasswordForm({
  onSuccess,
  formId = 'change-password-form',
  showInlineSubmit = false,
}: {
  onSuccess: () => void;
  formId?: string;
  showInlineSubmit?: boolean;
}) {
  const { lang, completePasswordChange, notify } = useApp();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rules = [
    {
      ok: newPassword.length >= 10,
      label: L(lang, 'En az 10 karakter', 'At least 10 characters'),
    },
    {
      ok: /[a-zA-ZçğıöşüÇĞİÖŞÜ]/.test(newPassword),
      label: L(lang, 'En az 1 harf', 'At least 1 letter'),
    },
    {
      ok: /\d/.test(newPassword),
      label: L(lang, 'En az 1 rakam', 'At least 1 digit'),
    },
    {
      ok: newPassword.length > 0 && newPassword !== currentPassword,
      label: L(lang, 'Mevcut şifreden farklı', 'Different from current password'),
    },
    {
      ok: newPassword.length > 0 && newPassword === confirmPassword,
      label: L(lang, 'Şifre tekrarı eşleşiyor', 'Password confirmation matches'),
    },
  ];

  const allValid = currentPassword.length > 0 && rules.every((r) => r.ok);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allValid) {
      setError(
        L(lang, 'Şifre kurallarının tümü karşılanmalıdır.', 'All password rules must be satisfied.')
      );
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.post<{ token: string; user: AuthUser }>('/api/auth/change-password', {
        current_password: currentPassword,
        new_password: newPassword,
      });
      completePasswordChange(res.token, res.user);
      notify(L(lang, 'Şifre güncellendi.', 'Password updated.'), 'success');
      onSuccess();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : L(lang, 'Şifre değiştirme başarısız oldu.', 'Password change failed.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form id={formId} onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="flex items-start gap-2.5 p-3 rounded bg-[var(--sap-negative-bg)] border border-[var(--sap-negative)]/25 text-[var(--sap-negative)] text-sm">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <div>
        <label className="fiori-label" htmlFor={`${formId}-current`}>
          {L(lang, 'Mevcut Şifre', 'Current Password')}
        </label>
        <div className="relative">
          <Lock className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--sap-text-subtle)] pointer-events-none" />
          <input
            id={`${formId}-current`}
            type={showCurrent ? 'text' : 'password'}
            required
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="fiori-input pl-10 pr-10"
          />
          <button
            type="button"
            onClick={() => setShowCurrent((v) => !v)}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-[var(--sap-text-subtle)] hover:text-[var(--sap-text)] cursor-pointer"
          >
            {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
      </div>

      <div>
        <label className="fiori-label" htmlFor={`${formId}-new`}>
          {L(lang, 'Yeni Şifre', 'New Password')}
        </label>
        <div className="relative">
          <KeyRound className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--sap-text-subtle)] pointer-events-none" />
          <input
            id={`${formId}-new`}
            type={showNew ? 'text' : 'password'}
            required
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="fiori-input pl-10 pr-10"
          />
          <button
            type="button"
            onClick={() => setShowNew((v) => !v)}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-[var(--sap-text-subtle)] hover:text-[var(--sap-text)] cursor-pointer"
          >
            {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
      </div>

      <div>
        <label className="fiori-label" htmlFor={`${formId}-confirm`}>
          {L(lang, 'Yeni Şifre (Tekrar)', 'Confirm New Password')}
        </label>
        <input
          id={`${formId}-confirm`}
          type={showNew ? 'text' : 'password'}
          required
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          className="fiori-input"
        />
      </div>

      <ul className="p-3 rounded border border-[var(--sap-border)] bg-[var(--sap-surface-2)]/60 space-y-1.5 text-xs">
        {rules.map((r) => (
          <li
            key={r.label}
            className={`flex items-center gap-2 ${
              r.ok ? 'text-[var(--sap-positive)] font-medium' : 'text-[var(--sap-text-muted)]'
            }`}
          >
            <span
              className={`w-3.5 h-3.5 rounded-full flex items-center justify-center border shrink-0 ${
                r.ok
                  ? 'border-[var(--sap-positive)] bg-[var(--sap-positive)] text-white'
                  : 'border-[var(--sap-border-strong)]'
              }`}
            >
              {r.ok && <Check className="w-2.5 h-2.5" />}
            </span>
            <span>{r.label}</span>
          </li>
        ))}
      </ul>

      {showInlineSubmit && (
        <button
          type="submit"
          disabled={!allValid || submitting}
          className="fiori-btn-primary w-full py-2.5 text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          {submitting
            ? L(lang, 'Güncelleniyor...', 'Updating...')
            : L(lang, 'Şifreyi Güncelle ve Devam Et', 'Update Password and Continue')}
        </button>
      )}
    </form>
  );
}

export function ChangePasswordPage() {
  const { config, user, lang, setLang, dark, toggleDark, logout } = useApp();

  return (
    <div className="min-h-screen flex flex-col bg-[var(--sap-bg)]">
      <header className="h-14 px-4 sm:px-6 border-b border-[var(--sap-border)] bg-[var(--sap-shell-bg)] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <CompanyLogo company={config?.company} size="sm" />
          <div className="min-w-0">
            <p className="text-sm font-semibold truncate">{config?.company?.name || 'SAP ERP'}</p>
            <p className="text-[11px] text-[var(--sap-text-subtle)] font-mono truncate">
              {user?.email}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center rounded border border-[var(--sap-border)] bg-[var(--sap-surface-2)] p-0.5 text-[11px] font-semibold">
            {(['tr', 'en'] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setLang(code)}
                className={`px-2 py-1 rounded transition-colors cursor-pointer uppercase leading-none ${
                  lang === code
                    ? 'bg-[var(--sap-surface)] text-[var(--sap-text)]'
                    : 'text-[var(--sap-text-muted)]'
                }`}
              >
                {code}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={toggleDark}
            className="p-2 rounded border border-[var(--sap-border)] bg-[var(--sap-surface)] text-[var(--sap-text-muted)] hover:text-[var(--sap-text)] cursor-pointer"
          >
            {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={logout}
            className="fiori-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            {L(lang, 'Çıkış', 'Sign Out')}
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="fiori-card w-full max-w-md p-6 sm:p-7 space-y-5">
          <div>
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded border border-[var(--sap-critical)]/40 bg-[var(--sap-critical-bg)] text-[var(--sap-critical)]">
              {L(lang, 'İlk Giriş Doğrulaması', 'Initial Sign-In Policy')}
            </span>
            <h1 className="mt-2.5 text-xl font-bold tracking-tight">
              {L(lang, 'Şifre Değişikliği Zorunlu', 'Password Change Required')}
            </h1>
            <p className="mt-1 text-sm text-[var(--sap-text-muted)]">
              {L(
                lang,
                'Güvenlik politikası gereği sisteme erişmeden önce başlangıç şifrenizi güncellemelisiniz.',
                'Security policy requires updating your initial password before accessing the workspace.'
              )}
            </p>
          </div>

          <ChangePasswordForm
            formId="forced-change-password"
            showInlineSubmit
            onSuccess={() => {}}
          />
        </div>
      </main>
    </div>
  );
}

export function ChangePasswordModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { lang } = useApp();

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={L(lang, 'Şifre Değiştir', 'Change Password')}
      subtitle={L(
        lang,
        'En az 10 karakter, harf ve rakam içermelidir.',
        'Must contain at least 10 characters, a letter and a digit.'
      )}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="fiori-btn-secondary px-4 py-2 text-sm cursor-pointer"
          >
            {L(lang, 'Vazgeç', 'Cancel')}
          </button>
          <button
            type="submit"
            form="modal-change-password"
            className="fiori-btn-primary px-5 py-2 text-sm cursor-pointer"
          >
            {L(lang, 'Şifreyi Kaydet', 'Save Password')}
          </button>
        </>
      }
    >
      <ChangePasswordForm formId="modal-change-password" onSuccess={onClose} />
    </Modal>
  );
}
