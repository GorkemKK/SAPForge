import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  api,
  getToken,
  registerPasswordChangeRequiredHandler,
  registerUnauthorizedHandler,
  setToken,
} from '../api';
import { getActiveTCodeList } from '../tcodes';
import type {
  AuthUser,
  CurrencyCode,
  LanguageCode,
  ModuleId,
  PublicAppConfig,
  TCodeId,
} from '../types';

export interface ToastItem {
  id: number;
  type: 'success' | 'error' | 'info' | 'warning';
  message: string;
}

interface AppContextValue {
  config: PublicAppConfig | null;
  configError: string | null;
  loadingConfig: boolean;
  user: AuthUser | null;
  loadingAuth: boolean;
  activeTCode: TCodeId;
  navigate: (code: TCodeId | string) => boolean;
  dark: boolean;
  toggleDark: () => void;
  lang: LanguageCode;
  setLang: (next: LanguageCode) => void;
  currency: CurrencyCode;
  vatRate: number;
  enabledModules: ModuleId[];
  login: (email: string, password: string) => Promise<void>;
  completePasswordChange: (token: string, nextUser: AuthUser) => void;
  logout: () => void;
  toasts: ToastItem[];
  notify: (message: string, type?: ToastItem['type']) => void;
  dismissToast: (id: number) => void;
  reloadConfig: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

const THEME_KEY = 'sapforge_erp_theme';
const LANG_KEY = 'sapforge_erp_lang';

function readStoredLang(): LanguageCode | null {
  try {
    const v = localStorage.getItem(LANG_KEY);
    return v === 'tr' || v === 'en' ? v : null;
  } catch {
    return null;
  }
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [config, setConfig] = useState<PublicAppConfig | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [loadingConfig, setLoadingConfig] = useState(true);

  const [user, setUser] = useState<AuthUser | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);

  const [activeTCode, setActiveTCode] = useState<TCodeId>('HOME');
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [langOverride, setLangOverride] = useState<LanguageCode | null>(() => readStoredLang());

  // Default to crisp Light Morning Horizon theme unless user explicitly chose dark
  const [dark, setDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem(THEME_KEY) === 'dark';
    } catch {
      return false;
    }
  });

  const notify = useCallback((message: string, type: ToastItem['type'] = 'success') => {
    const id = Date.now() + Math.floor(Math.random() * 10000);
    setToasts((prev) => [...prev.slice(-4), { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (dark) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [dark]);

  const toggleDark = useCallback(() => setDark((d) => !d), []);

  const setLang = useCallback((next: LanguageCode) => {
    setLangOverride(next);
    try {
      localStorage.setItem(LANG_KEY, next);
    } catch {
      // ignore
    }
  }, []);

  const applyBranding = useCallback((cfg: PublicAppConfig) => {
    if (cfg.company?.primaryColor) {
      document.documentElement.style.setProperty('--sap-brand', cfg.company.primaryColor);
      const themeMeta = document.querySelector('meta[name="theme-color"]');
      if (themeMeta) {
        themeMeta.setAttribute('content', cfg.company.primaryColor);
      }
    }
    const title = cfg.deployment?.appTitle || `${cfg.company?.name || 'SAP'} ERP`;
    document.title = title;
  }, []);

  const reloadConfig = useCallback(async () => {
    setLoadingConfig(true);
    setConfigError(null);
    try {
      const cfg = await api.get<PublicAppConfig>('/api/config');
      setConfig(cfg);
      applyBranding(cfg);
    } catch (err) {
      setConfigError(err instanceof Error ? err.message : 'Config yüklenemedi');
    } finally {
      setLoadingConfig(false);
    }
  }, [applyBranding]);

  useEffect(() => {
    void reloadConfig();
  }, [reloadConfig]);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    setActiveTCode('HOME');
  }, []);

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      setToken(null);
      setUser(null);
    });
    registerPasswordChangeRequiredHandler(() => {
      setUser((prev) => (prev ? { ...prev, must_change_password: true } : prev));
    });
  }, []);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setLoadingAuth(false);
      return;
    }
    api
      .get<{ user: AuthUser }>('/api/auth/me')
      .then((res) => {
        setUser(res.user);
      })
      .catch(() => {
        setToken(null);
        setUser(null);
      })
      .finally(() => setLoadingAuth(false));
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.post<{ token: string; user: AuthUser }>('/api/auth/login', {
      email,
      password,
    });
    setToken(res.token);
    setUser(res.user);
    setActiveTCode('HOME');
  }, []);

  const completePasswordChange = useCallback((token: string, nextUser: AuthUser) => {
    setToken(token);
    setUser({ ...nextUser, must_change_password: false });
  }, []);

  const lang: LanguageCode =
    langOverride ?? (config?.localization?.language === 'en' ? 'en' : 'tr');

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const currency: CurrencyCode = config?.localization?.currency || 'TRY';
  const vatRate: number = Number(config?.localization?.vatRate ?? 20);
  const enabledModules: ModuleId[] = useMemo(
    () => (Array.isArray(config?.modules) ? config.modules : []),
    [config?.modules]
  );

  const navigate = useCallback(
    (rawCode: TCodeId | string): boolean => {
      const upper = String(rawCode || '')
        .trim()
        .toUpperCase();
      const allowed = getActiveTCodeList(enabledModules);
      const found = allowed.find((t) => t.code === upper);
      if (found) {
        setActiveTCode(found.code);
        return true;
      }
      return false;
    },
    [enabledModules]
  );

  const value = useMemo<AppContextValue>(
    () => ({
      config,
      configError,
      loadingConfig,
      user,
      loadingAuth,
      activeTCode,
      navigate,
      dark,
      toggleDark,
      lang,
      setLang,
      currency,
      vatRate,
      enabledModules,
      login,
      completePasswordChange,
      logout,
      toasts,
      notify,
      dismissToast,
      reloadConfig,
    }),
    [
      config,
      configError,
      loadingConfig,
      user,
      loadingAuth,
      activeTCode,
      navigate,
      dark,
      toggleDark,
      lang,
      setLang,
      currency,
      vatRate,
      enabledModules,
      login,
      completePasswordChange,
      logout,
      toasts,
      notify,
      dismissToast,
      reloadConfig,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
