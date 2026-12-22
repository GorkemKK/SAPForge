import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  DatabaseBackup,
  FileCode2,
  History,
  Network,
  Plug,
  Plus,
  ShieldCheck,
  Terminal,
  Trash2,
  Users,
} from 'lucide-react';
import { api, downloadBackupJson, isSandboxMode, unwrapArray } from '../../api';
import { useApp } from '../../context/AppContext';
import { formatDate, L } from '../../i18n';
import type {
  AuditLog,
  AuthUser,
  EinvoiceEnvironment,
  EinvoiceIntegratorConfig,
  EinvoiceMode,
  EinvoiceProvider,
  EinvoiceTestResult,
  NetworkInfo,
  UserRole,
} from '../../types';
import { DataTable, type ColumnDef } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';

const ROLES: UserRole[] = [
  'ADMIN',
  'MM_USER',
  'SD_USER',
  'FI_USER',
  'HR_USER',
  'PP_USER',
  'VIEWER',
];

const PROVIDERS: EinvoiceProvider[] = [
  'DRY_RUN',
  'CUSTOM_REST',
  'QNB_EFINANS',
  'UYUMSOFT',
  'LOGO',
  'SOVOS_FORIBA',
  'PARASUT',
];

export function SU01AdminPage() {
  const { config, user: currentUser, lang, notify } = useApp();
  const [tab, setTab] = useState<'users' | 'audit' | 'einvoice'>('users');
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [networkInfo, setNetworkInfo] = useState<NetworkInfo | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [backingUp, setBackingUp] = useState(false);

  const [integrator, setIntegrator] = useState<EinvoiceIntegratorConfig>({
    provider: 'DRY_RUN',
    mode: 'DRY_RUN',
    endpoint_url: '',
    api_key: '',
    has_api_key: false,
    sender_alias: '',
    environment: 'TEST',
  });
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [clearApiKey, setClearApiKey] = useState(false);
  const [savingIntegrator, setSavingIntegrator] = useState(false);
  const [testingIntegrator, setTestingIntegrator] = useState(false);
  const [testResult, setTestResult] = useState<EinvoiceTestResult | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'VIEWER' as UserRole,
    department: '',
  });
  const [saving, setSaving] = useState(false);

  const isAdmin = currentUser?.role === 'ADMIN';
  const sandbox = isSandboxMode();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [uRes, aRes] = await Promise.all([
        api.get('/api/admin/users'),
        api.get('/api/admin/audit-logs'),
      ]);
      setUsers(unwrapArray<AuthUser>(uRes));
      setLogs(unwrapArray<AuditLog>(aRes));
      if (!sandbox) {
        api
          .get<NetworkInfo>('/api/admin/network')
          .then((net) => {
            if (net && net.localUrl) setNetworkInfo(net);
          })
          .catch(() => {
            // ignore if older server does not expose /api/admin/network
          });
      }
      api
        .get<{ item?: EinvoiceIntegratorConfig } & EinvoiceIntegratorConfig>(
          '/api/admin/integrations/einvoice'
        )
        .then((res) => {
          const item = (
            res && 'item' in res && res.item ? res.item : res
          ) as EinvoiceIntegratorConfig;
          if (item && item.provider) {
            setIntegrator(item);
          }
        })
        .catch(() => {
          // ignore if unavailable
        });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Load error', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify, sandbox]);

  useEffect(() => {
    void load();
  }, [load]);

  const copyText = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
      notify(L(lang, 'Panoya kopyalandı.', 'Copied to clipboard.'), 'info');
    } catch {
      notify(L(lang, 'Kopyalanamadı.', 'Copy failed.'), 'error');
    }
  };

  const handleBackup = async () => {
    setBackingUp(true);
    try {
      const slug = config?.company?.slug || 'erp';
      const dateStr = new Date().toISOString().slice(0, 10);
      await downloadBackupJson(`${slug}-backup-${dateStr}.json`);
      notify(L(lang, 'Tam JSON yedeği indirildi.', 'Full JSON backup downloaded.'));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Backup error', 'error');
    } finally {
      setBackingUp(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post('/api/admin/users', form);
      notify(L(lang, 'Kullanıcı oluşturuldu.', 'User created.'));
      setModalOpen(false);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save error', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (u: AuthUser) => {
    if (!window.confirm(L(lang, `${u.email} silinsin mi?`, `Delete ${u.email}?`))) return;
    try {
      await api.del(`/api/admin/users/${u.id}`);
      notify(L(lang, 'Kullanıcı silindi.', 'User deleted.'));
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete error', 'error');
    }
  };

  const handleSaveIntegrator = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingIntegrator(true);
    setTestResult(null);
    try {
      const payload: Record<string, unknown> = {
        provider: integrator.provider,
        mode: integrator.mode,
        environment: integrator.environment,
        endpoint_url: integrator.endpoint_url.trim(),
        sender_alias: integrator.sender_alias.trim(),
      };
      if (clearApiKey) {
        payload.clear_api_key = true;
      } else if (apiKeyInput.trim()) {
        payload.api_key = apiKeyInput.trim();
      }
      const res = await api.put<{ item?: EinvoiceIntegratorConfig } & EinvoiceIntegratorConfig>(
        '/api/admin/integrations/einvoice',
        payload
      );
      const saved = (res && 'item' in res && res.item ? res.item : res) as EinvoiceIntegratorConfig;
      if (saved && saved.provider) setIntegrator(saved);
      setApiKeyInput('');
      setClearApiKey(false);
      notify(
        L(lang, 'e-Fatura entegratör ayarları kaydedildi.', 'e-Invoice integrator settings saved.'),
        'success'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save error', 'error');
    } finally {
      setSavingIntegrator(false);
    }
  };

  const handleTestIntegrator = async () => {
    setTestingIntegrator(true);
    setTestResult(null);
    try {
      const res = await api.post<EinvoiceTestResult>('/api/admin/integrations/einvoice/test');
      setTestResult(res);
      notify(
        res.ok
          ? L(lang, 'Bağlantı testi başarılı.', 'Connection test succeeded.')
          : L(lang, 'Bağlantı testi başarısız.', 'Connection test failed.'),
        res.ok ? 'success' : 'warning'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Test error';
      setTestResult({ ok: false, mode: integrator.mode, status: 0, message: msg });
      notify(msg, 'error');
    } finally {
      setTestingIntegrator(false);
    }
  };

  const port = networkInfo?.port || config?.deployment?.port || 4000;
  const firewallCmd = `netsh advfirewall firewall add rule name="SAPForge ERP" dir=in action=allow protocol=TCP localport=${port}`;

  const userCols: ColumnDef<AuthUser>[] = [
    {
      key: 'name',
      header: L(lang, 'Ad Soyad', 'Name'),
      render: (r) => <span className="font-semibold">{r.name}</span>,
    },
    {
      key: 'email',
      header: L(lang, 'E-posta', 'Email'),
      render: (r) => <span className="font-mono text-xs">{r.email}</span>,
    },
    {
      key: 'role',
      header: L(lang, 'Rol', 'Role'),
      render: (r) => (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-xs font-mono font-bold bg-[var(--sap-brand-soft)] text-[var(--sap-brand-text)]">
          <ShieldCheck className="w-3 h-3" />
          {r.role}
        </span>
      ),
    },
    { key: 'department', header: L(lang, 'Departman', 'Department') },
    {
      key: 'created_at',
      header: L(lang, 'Oluşturulma', 'Created'),
      render: (r) => (
        <span className="text-xs text-[var(--sap-text-muted)]">
          {formatDate(r.created_at, lang)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: L(lang, 'Sil', 'Delete'),
      align: 'right',
      render: (r) =>
        isAdmin && r.id !== currentUser?.id ? (
          <button
            type="button"
            onClick={() => void handleDelete(r)}
            className="p-1.5 rounded text-[var(--sap-text-muted)] hover:bg-[var(--sap-negative-bg)] hover:text-[var(--sap-negative)] cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        ) : (
          <span className="text-xs text-[var(--sap-text-subtle)]">—</span>
        ),
    },
  ];

  const logCols: ColumnDef<AuditLog>[] = [
    {
      key: 'created_at',
      header: L(lang, 'Zaman', 'Timestamp'),
      render: (r) => (
        <span className="text-xs font-mono text-[var(--sap-text-muted)]">
          {formatDate(r.created_at, lang, true)}
        </span>
      ),
    },
    {
      key: 'user_email',
      header: L(lang, 'Kullanıcı', 'User'),
      render: (r) => (
        <span className="text-xs font-medium">{r.user_name || r.user_email || 'System'}</span>
      ),
    },
    {
      key: 'action',
      header: L(lang, 'İşlem', 'Action'),
      render: (r) => (
        <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-[var(--sap-surface-2)]">
          {r.action}
        </span>
      ),
    },
    { key: 'entity', header: L(lang, 'Modül / Tablo', 'Entity') },
    { key: 'details', header: L(lang, 'Detay', 'Details') },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        tcode="SU01"
        title={L(lang, 'Kullanıcılar, Roller & Yedekleme', 'Users, Roles & Backup')}
        subtitle={L(
          lang,
          'RBAC yetkilendirme yönetimi, işlem denetim kayıtları ve tek tıkla veritabanı yedekleme',
          'RBAC user management, audit log trail and one-click JSON backup'
        )}
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => void handleBackup()}
                  disabled={backingUp}
                  className="fiori-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-sm cursor-pointer"
                >
                  <DatabaseBackup className="w-4 h-4 text-[var(--sap-brand-text)]" />
                  {backingUp
                    ? L(lang, 'Hazırlanıyor...', 'Exporting...')
                    : L(lang, 'JSON Yedek İndir', 'Download JSON Backup')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setForm({ name: '', email: '', password: '', role: 'VIEWER', department: '' });
                    setModalOpen(true);
                  }}
                  className="fiori-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-sm cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  {L(lang, 'Yeni Kullanıcı', 'New User')}
                </button>
              </>
            )}
          </div>
        }
      />

      {/* Network & Multi-User Access Panel */}
      <section className="fiori-card p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Network className="w-4 h-4 text-[var(--sap-brand-text)] shrink-0" />
            <h2 className="text-sm font-semibold text-[var(--sap-text)]">
              {L(lang, 'Ağ & Çoklu Kullanıcı Erişimi', 'Network & Multi-User Access')}
            </h2>
          </div>
          <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-[var(--sap-surface-2)] border border-[var(--sap-border)] text-[var(--sap-text-muted)]">
            {L(lang, `Port ${port}`, `Port ${port}`)} ·{' '}
            {(networkInfo?.dbType || config?.deployment?.dbType || 'sqlite').toUpperCase()}
          </span>
        </div>

        {sandbox ? (
          <p className="text-xs text-[var(--sap-text-muted)] leading-relaxed">
            {L(
              lang,
              'Bu geçici bir canlı önizleme (SANDBOX) oturumudur. Ofis içi ağ (LAN) ve çoklu kullanıcı erişimi, ERP paketini indirip bir ofis bilgisayarı veya sunucuda çalıştırdığınızda otomatik olarak etkinleşir.',
              'This is an ephemeral live preview (SANDBOX) session. Office LAN and multi-user access become available after downloading and running the ERP package on an office computer or server.'
            )}
          </p>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* Local URL */}
              <div className="p-3 rounded border border-[var(--sap-border)] bg-[var(--sap-surface-2)]/55 space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--sap-text-subtle)]">
                  {L(lang, 'Yerel Adres (Bu Bilgisayar)', 'Local URL (This Machine)')}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <code className="font-mono text-xs sm:text-sm text-[var(--sap-text)] truncate">
                    {networkInfo?.localUrl || `http://localhost:${port}`}
                  </code>
                  <button
                    type="button"
                    onClick={() =>
                      void copyText(networkInfo?.localUrl || `http://localhost:${port}`, 'local')
                    }
                    className="fiori-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px] shrink-0 cursor-pointer"
                  >
                    {copiedKey === 'local' ? (
                      <Check className="w-3 h-3 text-[var(--sap-positive)]" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    {copiedKey === 'local'
                      ? L(lang, 'Kopyalandı', 'Copied')
                      : L(lang, 'Kopyala', 'Copy')}
                  </button>
                </div>
              </div>

              {/* Office LAN URLs */}
              <div className="p-3 rounded border border-[var(--sap-border)] bg-[var(--sap-surface-2)]/55 space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--sap-text-subtle)]">
                  {L(lang, 'Ofis İçi Ağ (LAN URL)', 'Office LAN URL(s)')}
                </div>
                {networkInfo && networkInfo.lanUrls.length > 0 ? (
                  <div className="space-y-1.5">
                    {networkInfo.lanUrls.map((url, idx) => (
                      <div key={url} className="flex items-center justify-between gap-2">
                        <code className="font-mono text-xs sm:text-sm font-medium text-[var(--sap-brand-text)] truncate">
                          {url}
                        </code>
                        <button
                          type="button"
                          onClick={() => void copyText(url, `lan-${idx}`)}
                          className="fiori-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px] shrink-0 cursor-pointer"
                        >
                          {copiedKey === `lan-${idx}` ? (
                            <Check className="w-3 h-3 text-[var(--sap-positive)]" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          {copiedKey === `lan-${idx}`
                            ? L(lang, 'Kopyalandı', 'Copied')
                            : L(lang, 'Kopyala', 'Copy')}
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[var(--sap-text-muted)]">
                    {L(
                      lang,
                      'Harici IPv4 ağ arayüzü tespit edilemedi.',
                      'No external IPv4 LAN interface detected.'
                    )}
                  </p>
                )}
              </div>
            </div>

            <p className="text-xs text-[var(--sap-text-muted)]">
              {L(
                lang,
                'Aynı Wi-Fi veya ofis ağındaki kullanıcılar, bilgisayarlarına herhangi bir program kurmadan yukarıdaki LAN adresini tarayıcılarında açarak giriş yapabilir.',
                'Users on the same Wi-Fi or office network can open the LAN address above in their browser and sign in without installing anything.'
              )}
            </p>

            {/* Collapsible Windows Firewall command */}
            <details className="rounded border border-[var(--sap-border)] bg-[var(--sap-surface)]">
              <summary className="px-3 py-2 text-xs font-medium text-[var(--sap-text-muted)] hover:text-[var(--sap-text)] cursor-pointer flex items-center gap-2 select-none">
                <Terminal className="w-3.5 h-3.5 shrink-0" />
                {L(
                  lang,
                  `Diğer bilgisayarlar bağlanamıyorsa: Windows Güvenlik Duvarı (Port ${port})`,
                  `Cannot connect from other PCs? Windows Firewall rule (Port ${port})`
                )}
              </summary>
              <div className="px-3 pb-3 pt-1 border-t border-[var(--sap-border)] space-y-2">
                <p className="text-[11px] text-[var(--sap-text-muted)]">
                  {L(
                    lang,
                    'Yönetici olarak Komut İstemi (CMD) veya PowerShell açıp aşağıdaki komutu çalıştırın:',
                    'Open Command Prompt or PowerShell as Administrator and run:'
                  )}
                </p>
                <div className="flex items-center gap-2 p-2 rounded border border-[var(--sap-border)] bg-[var(--sap-surface-2)]">
                  <code className="font-mono text-[11px] text-[var(--sap-text)] flex-1 overflow-x-auto whitespace-nowrap">
                    {firewallCmd}
                  </code>
                  <button
                    type="button"
                    onClick={() => void copyText(firewallCmd, 'fw')}
                    className="fiori-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px] shrink-0 cursor-pointer"
                  >
                    {copiedKey === 'fw' ? (
                      <Check className="w-3 h-3 text-[var(--sap-positive)]" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    {copiedKey === 'fw'
                      ? L(lang, 'Kopyalandı', 'Copied')
                      : L(lang, 'Kopyala', 'Copy')}
                  </button>
                </div>
              </div>
            </details>
          </div>
        )}
      </section>

      <div className="inline-flex flex-wrap p-1 rounded-lg bg-[var(--sap-surface-2)] border border-[var(--sap-border)]">
        <button
          type="button"
          onClick={() => setTab('users')}
          className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-md text-sm font-semibold transition-colors cursor-pointer ${
            tab === 'users'
              ? 'bg-[var(--sap-surface)] text-[var(--sap-brand-text)] shadow-xs'
              : 'text-[var(--sap-text-muted)]'
          }`}
        >
          <Users className="w-4 h-4" />
          {L(lang, `Kullanıcılar (${users.length})`, `Users (${users.length})`)}
        </button>
        <button
          type="button"
          onClick={() => setTab('audit')}
          className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-md text-sm font-semibold transition-colors cursor-pointer ${
            tab === 'audit'
              ? 'bg-[var(--sap-surface)] text-[var(--sap-brand-text)] shadow-xs'
              : 'text-[var(--sap-text-muted)]'
          }`}
        >
          <History className="w-4 h-4" />
          {L(lang, `Denetim Logları (${logs.length})`, `Audit Logs (${logs.length})`)}
        </button>
        <button
          type="button"
          onClick={() => setTab('einvoice')}
          className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-md text-sm font-semibold transition-colors cursor-pointer ${
            tab === 'einvoice'
              ? 'bg-[var(--sap-surface)] text-[var(--sap-brand-text)] shadow-xs'
              : 'text-[var(--sap-text-muted)]'
          }`}
        >
          <FileCode2 className="w-4 h-4" />
          {L(lang, 'e-Fatura Entegratör', 'e-Invoice Integrator')}
        </button>
      </div>

      {tab === 'users' ? (
        <DataTable
          data={users}
          columns={userCols}
          rowKey={(r) => r.id}
          lang={lang}
          loading={loading}
          exportFilename="su01-users"
        />
      ) : tab === 'audit' ? (
        <DataTable
          data={logs}
          columns={logCols}
          rowKey={(r) => r.id}
          lang={lang}
          loading={loading}
          exportFilename="su01-audit-logs"
        />
      ) : (
        <form onSubmit={handleSaveIntegrator} className="fiori-card p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Plug className="w-4 h-4 text-[var(--sap-brand-text)]" />
                <h2 className="text-base font-semibold">
                  {L(lang, 'e-Fatura Entegratör Ayarları', 'e-Invoice Integrator Settings')}
                </h2>
              </div>
              <p className="text-xs text-[var(--sap-text-muted)] mt-1">
                {L(
                  lang,
                  'DRY_RUN modunda faturalar simülasyon olarak kaydedilir. Gerçek gönderim için HTTPS tabanlı özel entegratör webhook adresi tanımlayın.',
                  'In DRY_RUN mode invoices are simulated locally. Configure an HTTPS integrator webhook endpoint for live transmission.'
                )}
              </p>
            </div>
            {!isAdmin && (
              <span className="text-xs font-mono px-2.5 py-1 rounded-full border border-[var(--sap-border)] bg-[var(--sap-surface-2)] text-[var(--sap-text-muted)]">
                {L(lang, 'Salt Okunur (ADMIN gerekir)', 'Read-only (ADMIN required)')}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="fiori-label">{L(lang, 'Çalışma Modu', 'Mode')}</label>
              <select
                className="fiori-input font-mono"
                disabled={!isAdmin}
                value={integrator.mode}
                onChange={(e) =>
                  setIntegrator({ ...integrator, mode: e.target.value as EinvoiceMode })
                }
              >
                <option value="DRY_RUN">DRY_RUN ({L(lang, 'Simülasyon', 'Simulation')})</option>
                <option value="WEBHOOK">
                  WEBHOOK ({L(lang, 'Canlı REST/Webhook', 'Live REST/Webhook')})
                </option>
              </select>
            </div>

            <div>
              <label className="fiori-label">{L(lang, 'Sağlayıcı / Entegratör', 'Provider')}</label>
              <select
                className="fiori-input font-mono"
                disabled={!isAdmin}
                value={integrator.provider}
                onChange={(e) =>
                  setIntegrator({ ...integrator, provider: e.target.value as EinvoiceProvider })
                }
              >
                {PROVIDERS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="fiori-label">{L(lang, 'Ortam', 'Environment')}</label>
              <select
                className="fiori-input font-mono"
                disabled={!isAdmin}
                value={integrator.environment}
                onChange={(e) =>
                  setIntegrator({
                    ...integrator,
                    environment: e.target.value as EinvoiceEnvironment,
                  })
                }
              >
                <option value="TEST">TEST ({L(lang, 'Sandbox / Test', 'Sandbox / Test')})</option>
                <option value="PROD">PROD ({L(lang, 'Üretim', 'Production')})</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="fiori-label">
                {L(lang, 'Endpoint URL (HTTPS)', 'Endpoint URL (HTTPS)')}
              </label>
              <input
                type="url"
                disabled={!isAdmin}
                className="fiori-input font-mono text-xs"
                value={integrator.endpoint_url}
                onChange={(e) => setIntegrator({ ...integrator, endpoint_url: e.target.value })}
                placeholder="https://integrator.example.com/api/einvoice"
              />
            </div>

            <div>
              <label className="fiori-label">
                {L(lang, 'Gönderici Etiketi (Sender Alias)', 'Sender Alias')}
              </label>
              <input
                disabled={!isAdmin}
                className="fiori-input font-mono text-xs"
                value={integrator.sender_alias}
                onChange={(e) => setIntegrator({ ...integrator, sender_alias: e.target.value })}
                placeholder="urn:mail:defaultgb@firma.com"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="fiori-label mb-0">
                {L(lang, 'API Anahtarı / Bearer Token', 'API Key / Bearer Token')}
              </label>
              {isAdmin && integrator.has_api_key && !clearApiKey && (
                <button
                  type="button"
                  onClick={() => {
                    setClearApiKey(true);
                    setApiKeyInput('');
                  }}
                  className="text-xs text-[var(--sap-negative)] hover:underline cursor-pointer"
                >
                  {L(lang, 'Mevcut anahtarı temizle', 'Clear saved key')}
                </button>
              )}
            </div>
            <input
              type="password"
              disabled={!isAdmin || clearApiKey}
              autoComplete="new-password"
              className="fiori-input font-mono text-xs"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder={
                clearApiKey
                  ? L(lang, 'Kayıt sonrası anahtar temizlenecek', 'Key will be cleared on save')
                  : integrator.has_api_key
                    ? `${L(lang, 'Kayıtlı', 'Saved')}: ${integrator.api_key || '••••••••'}`
                    : L(lang, 'Yeni API anahtarı girin', 'Enter API key')
              }
            />
          </div>

          {testResult && (
            <div
              className={`p-3 rounded-lg border text-xs font-mono ${
                testResult.ok
                  ? 'bg-[var(--sap-positive-bg)] border-[var(--sap-positive-border)] text-[var(--sap-positive)]'
                  : 'bg-[var(--sap-negative-bg)] border-[var(--sap-negative-border)] text-[var(--sap-negative)]'
              }`}
            >
              [{testResult.mode}] HTTP {testResult.status} — {testResult.message}
            </div>
          )}

          {isAdmin && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--sap-border)]">
              <button
                type="button"
                disabled={testingIntegrator}
                onClick={() => void handleTestIntegrator()}
                className="fiori-btn-secondary inline-flex items-center gap-1.5 px-4 py-2 text-sm cursor-pointer"
              >
                <Plug className="w-4 h-4" />
                {testingIntegrator
                  ? L(lang, 'Test ediliyor...', 'Testing...')
                  : L(lang, 'Bağlantıyı Test Et', 'Test Connection')}
              </button>

              <button
                type="submit"
                disabled={savingIntegrator}
                className="fiori-btn-primary px-5 py-2 text-sm cursor-pointer"
              >
                {savingIntegrator
                  ? L(lang, 'Kaydediliyor...', 'Saving...')
                  : L(lang, 'Ayarları Kaydet', 'Save Settings')}
              </button>
            </div>
          )}
        </form>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={L(lang, 'Yeni Kullanıcı (SU01)', 'New User (SU01)')}
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="fiori-btn-secondary px-4 py-2 text-sm cursor-pointer"
            >
              {L(lang, 'Vazgeç', 'Cancel')}
            </button>
            <button
              type="submit"
              form="su01-form"
              disabled={saving}
              className="fiori-btn-primary px-5 py-2 text-sm cursor-pointer"
            >
              {saving ? L(lang, 'Kaydediliyor...', 'Saving...') : L(lang, 'Oluştur', 'Create')}
            </button>
          </>
        }
      >
        <form id="su01-form" onSubmit={handleSave} className="space-y-3">
          <div>
            <label className="fiori-label">{L(lang, 'Ad Soyad *', 'Full Name *')}</label>
            <input
              className="fiori-input"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div>
            <label className="fiori-label">{L(lang, 'E-posta *', 'Email *')}</label>
            <input
              type="email"
              className="fiori-input"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>
          <div>
            <label className="fiori-label">{L(lang, 'Şifre *', 'Password *')}</label>
            <input
              type="password"
              minLength={4}
              className="fiori-input"
              required
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="fiori-label">{L(lang, 'Rol', 'Role')}</label>
              <select
                className="fiori-input font-mono"
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="fiori-label">{L(lang, 'Departman', 'Department')}</label>
              <input
                className="fiori-input"
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
              />
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
