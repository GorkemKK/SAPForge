import { useEffect, useMemo, useRef, useState } from 'react';
import { Command, Download, KeyRound, LogOut, Menu, Moon, Search, Sun } from 'lucide-react';
import { isSandboxMode } from '../../api';
import { useApp } from '../../context/AppContext';
import { L } from '../../i18n';
import { getActiveTCodeList } from '../../tcodes';
import { CompanyLogo } from '../ui/CompanyLogo';
import { ChangePasswordModal } from './ChangePasswordPage';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function ShellBar({ onToggleSidebar }: { onToggleSidebar: () => void }) {
  const {
    config,
    user,
    logout,
    dark,
    toggleDark,
    lang,
    setLang,
    activeTCode,
    navigate,
    enabledModules,
    notify,
  } = useApp();

  const [cmd, setCmd] = useState('');
  const [openDrop, setOpenDrop] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [pwModalOpen, setPwModalOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const sandbox = isSandboxMode();

  useEffect(() => {
    if (sandbox) return;
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setInstallPrompt(null);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, [sandbox]);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    try {
      await installPrompt.prompt();
      await installPrompt.userChoice;
    } finally {
      setInstallPrompt(null);
    }
  };

  const available = useMemo(() => getActiveTCodeList(enabledModules), [enabledModules]);

  const matches = useMemo(() => {
    const q = cmd.trim().toLowerCase();
    if (!q) return available;
    return available.filter(
      (t) =>
        t.code.toLowerCase().includes(q) ||
        t.labelTr.toLowerCase().includes(q) ||
        t.labelEn.toLowerCase().includes(q) ||
        t.module.toLowerCase().includes(q)
    );
  }, [cmd, available]);

  useEffect(() => {
    setHighlightIdx(0);
  }, [cmd]);

  useEffect(() => {
    const onGlobalKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setOpenDrop(true);
      }
    };
    const onClickOut = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpenDrop(false);
      }
    };
    window.addEventListener('keydown', onGlobalKey);
    window.addEventListener('mousedown', onClickOut);
    return () => {
      window.removeEventListener('keydown', onGlobalKey);
      window.removeEventListener('mousedown', onClickOut);
    };
  }, []);

  const execute = (code: string) => {
    const clean = code.trim().toUpperCase();
    if (!clean) return;
    const ok = navigate(clean);
    if (ok) {
      setCmd('');
      setOpenDrop(false);
      inputRef.current?.blur();
    } else {
      notify(
        L(
          lang,
          `Bilinmeyen veya devre dışı T-Code: ${clean}`,
          `Unknown or disabled T-Code: ${clean}`
        ),
        'warning'
      );
    }
  };

  return (
    <header
      className="no-print sticky top-0 z-40 h-14 px-3 sm:px-4 flex items-center justify-between gap-3 border-b border-[var(--sap-border)] bg-[var(--sap-shell-bg)]"
      style={{ boxShadow: 'var(--sap-shadow-shell)' }}
    >
      {/* Left: Hamburger + Brand */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          className="p-2 rounded-lg text-[var(--sap-text-muted)] hover:bg-[var(--sap-surface-2)] hover:text-[var(--sap-text)] transition-colors cursor-pointer"
          aria-label="Toggle navigation"
        >
          <Menu className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={() => navigate('HOME')}
          className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer group"
        >
          <CompanyLogo company={config?.company} size="sm" />
          <div className="hidden sm:block min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-sm truncate text-[var(--sap-text)] group-hover:text-[var(--sap-brand-text)] transition-colors max-w-[180px]">
                {config?.company?.name || 'SAP ERP'}
              </span>
              {config?.company?.companyCode && (
                <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-[var(--sap-surface-2)] border border-[var(--sap-border)] text-[var(--sap-text-muted)]">
                  {config.company.companyCode}
                </span>
              )}
            </div>
            <p className="text-[10px] font-medium text-[var(--sap-text-subtle)] leading-tight">
              Fiori Launchpad · {activeTCode}
            </p>
          </div>
        </button>
      </div>

      {/* Center: SAP T-Code Command Bar */}
      <div ref={wrapRef} className="relative flex-1 max-w-md mx-auto">
        <div className="relative flex items-center">
          <Search className="w-4 h-4 absolute left-3 text-[var(--sap-text-subtle)] pointer-events-none" />
          <input
            ref={inputRef}
            type="text"
            value={cmd}
            onFocus={() => setOpenDrop(true)}
            onChange={(e) => {
              setCmd(e.target.value);
              setOpenDrop(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setHighlightIdx((i) => Math.min(matches.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setHighlightIdx((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                const exact = available.find(
                  (t) => t.code.toLowerCase() === cmd.trim().toLowerCase()
                );
                if (exact) execute(exact.code);
                else if (matches[highlightIdx]) execute(matches[highlightIdx].code);
                else execute(cmd);
              } else if (e.key === 'Escape') {
                setOpenDrop(false);
                inputRef.current?.blur();
              }
            }}
            placeholder={L(
              lang,
              'T-Code çalıştır (MM01, VA01, FB50...)',
              'Run T-Code (MM01, VA01, FB50...)'
            )}
            className="w-full h-9 pl-9 pr-14 rounded-lg text-sm bg-[var(--sap-surface-2)] text-[var(--sap-text)] border border-transparent focus:border-[var(--sap-brand-text)] focus:bg-[var(--sap-surface)] focus:shadow-[0_0_0_3px_var(--sap-brand-soft-strong)] outline-none transition-all font-mono placeholder:font-sans placeholder:text-[var(--sap-text-subtle)]"
          />
          <span className="hidden md:inline-flex items-center gap-0.5 absolute right-2 text-[10px] font-semibold text-[var(--sap-text-subtle)] bg-[var(--sap-surface)] border border-[var(--sap-border)] rounded px-1.5 py-0.5 pointer-events-none">
            <Command className="w-2.5 h-2.5" />K
          </span>
        </div>

        {openDrop && (
          <div
            className="absolute left-0 right-0 mt-1.5 rounded-xl bg-[var(--sap-surface)] border border-[var(--sap-border)] overflow-hidden z-50 max-h-80 overflow-y-auto"
            style={{ boxShadow: 'var(--sap-shadow-modal)' }}
          >
            <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--sap-text-subtle)] bg-[var(--sap-surface-2)]/60 border-b border-[var(--sap-border)] flex items-center justify-between">
              <span>{L(lang, 'SAP İşlem Kodları (T-Codes)', 'SAP Transaction Codes')}</span>
              <span>{matches.length}</span>
            </div>
            {matches.length === 0 ? (
              <div className="px-3 py-4 text-xs text-center text-[var(--sap-text-muted)]">
                {L(lang, 'Eşleşen T-Code bulunamadı.', 'No matching T-Code found.')}
              </div>
            ) : (
              matches.map((item, idx) => (
                <button
                  key={item.code}
                  type="button"
                  onMouseEnter={() => setHighlightIdx(idx)}
                  onClick={() => execute(item.code)}
                  className={`w-full flex items-center gap-3 px-3 py-2 text-left text-sm transition-colors cursor-pointer ${
                    idx === highlightIdx
                      ? 'bg-[var(--sap-brand-soft)] text-[var(--sap-text)]'
                      : 'text-[var(--sap-text)] hover:bg-[var(--sap-surface-2)]'
                  }`}
                >
                  <span className="font-mono text-xs font-bold px-2 py-0.5 rounded min-w-[58px] text-center bg-[var(--sap-surface-2)] text-[var(--sap-text)] border border-[var(--sap-border)]">
                    {item.code}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="font-medium truncate text-xs sm:text-sm">
                      {lang === 'tr' ? item.labelTr : item.labelEn}
                    </div>
                  </div>
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[var(--sap-surface-2)] text-[var(--sap-text-muted)]">
                    {item.module}
                  </span>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {/* Right: Sandbox/PWA + Language + Theme + User + Logout */}
      <div className="flex items-center gap-1.5 sm:gap-2">
        {sandbox && (
          <span
            className="font-mono text-[10px] font-semibold uppercase tracking-wider px-2 py-1 rounded border border-[var(--sap-critical)]/40 bg-[var(--sap-critical-bg)] text-[var(--sap-critical)] whitespace-nowrap"
            title={L(lang, 'Geçici canlı önizleme oturumu', 'Ephemeral live preview session')}
          >
            SANDBOX
          </span>
        )}

        {!sandbox && installPrompt && (
          <button
            type="button"
            onClick={() => void handleInstallPwa()}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-[var(--sap-border-strong)] bg-[var(--sap-surface)] text-[var(--sap-text)] hover:bg-[var(--sap-surface-2)] text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
            title={L(lang, 'Masaüstü uygulaması olarak kur', 'Install as standalone desktop app')}
          >
            <Download className="w-3.5 h-3.5" />
            {L(lang, 'Uygulamayı Kur', 'Install App')}
          </button>
        )}

        <div
          className="inline-flex items-center rounded border border-[var(--sap-border)] bg-[var(--sap-surface-2)] p-0.5 text-[11px] font-semibold"
          role="group"
          aria-label="Language switcher"
        >
          {(['tr', 'en'] as const).map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => setLang(code)}
              className={`px-2 py-1 rounded-md transition-colors cursor-pointer uppercase leading-none ${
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
          className="p-2 rounded-lg text-[var(--sap-text-muted)] hover:bg-[var(--sap-surface-2)] hover:text-[var(--sap-text)] transition-colors cursor-pointer"
          title={
            dark
              ? L(lang, 'Açık Tema (Morning Horizon)', 'Light Theme')
              : L(lang, 'Koyu Tema (Evening Horizon)', 'Dark Theme')
          }
        >
          {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        {user && (
          <div className="hidden lg:flex items-center gap-2.5 pl-2 border-l border-[var(--sap-border)]">
            <div
              className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0 border border-white/15"
              style={{ backgroundColor: 'var(--sap-brand-fill)' }}
            >
              {(user.name || user.email || 'U')
                .split(' ')
                .map((p) => p[0])
                .join('')
                .slice(0, 2)
                .toUpperCase()}
            </div>
            <div className="leading-tight">
              <div className="text-xs font-semibold text-[var(--sap-text)] truncate max-w-[130px]">
                {user.name}
              </div>
              <div className="text-[10px] font-mono text-[var(--sap-text-subtle)]">{user.role}</div>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => setPwModalOpen(true)}
          className="p-2 rounded text-[var(--sap-text-muted)] hover:bg-[var(--sap-surface-2)] hover:text-[var(--sap-text)] transition-colors cursor-pointer"
          title={L(lang, 'Şifre Değiştir', 'Change Password')}
        >
          <KeyRound className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={logout}
          className="p-2 rounded text-[var(--sap-text-muted)] hover:bg-[var(--sap-negative-bg)] hover:text-[var(--sap-negative)] transition-colors cursor-pointer"
          title={L(lang, 'Çıkış Yap', 'Sign Out')}
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>

      <ChangePasswordModal open={pwModalOpen} onClose={() => setPwModalOpen(false)} />
    </header>
  );
}
