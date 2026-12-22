import { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Terminal,
} from 'lucide-react';
import type { ModuleId, SapForgeConfig, ValidationResponse } from '../../types';
import { MODULES_META, computeEstimatedFileTree } from '../../data/presets';
import {
  fetchGuideHtml,
  generateAndDownloadZip,
  triggerTextDownload,
  type SandboxLaunchResult,
} from '../../api';
import type { UiDictionary } from '../../i18n';

interface StepSummaryProps {
  config: SapForgeConfig;
  t: UiDictionary;
  validation: ValidationResponse | null;
  launchingSandbox: boolean;
  lastSandbox: SandboxLaunchResult | null;
  onLaunchSandbox: () => void;
  onNotify: (
    type: 'success' | 'error' | 'info' | 'warning',
    title: string,
    description?: string
  ) => void;
}

interface CommandBlockProps {
  label?: string;
  command: string;
  copiedKey: string | null;
  idKey: string;
  copyLabel: string;
  copiedLabel: string;
  onCopy: (text: string, idKey: string) => void;
}

function CommandBlock({
  label,
  command,
  copiedKey,
  idKey,
  copyLabel,
  copiedLabel,
  onCopy,
}: CommandBlockProps) {
  const isCopied = copiedKey === idKey;
  return (
    <div className="space-y-1">
      {label && <p className="text-[11px] font-medium text-[#5E5B54]">{label}</p>}
      <div className="flex items-center justify-between gap-2 rounded-lg bg-[#191816] text-[#F6F4EF] px-3.5 py-2.5 font-mono text-[11.5px]">
        <code className="overflow-x-auto whitespace-pre">{command}</code>
        <button
          type="button"
          onClick={() => onCopy(command, idKey)}
          className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-sans font-semibold bg-white/10 text-[#F6F4EF] hover:bg-white/20"
        >
          {isCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
          {isCopied ? copiedLabel : copyLabel}
        </button>
      </div>
    </div>
  );
}

export function StepSummary({
  config,
  t,
  validation,
  launchingSandbox,
  lastSandbox,
  onLaunchSandbox,
  onNotify,
}: StepSummaryProps) {
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [downloadingGuide, setDownloadingGuide] = useState(false);
  const [lastZipName, setLastZipName] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [guideOs, setGuideOs] = useState<'windows' | 'unix'>(
    config.deployment.targetOs === 'unix' ? 'unix' : 'windows'
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  const moduleShortNames = {
    MM: t.step2.modules.MM.shortName,
    SD: t.step2.modules.SD.shortName,
    FI: t.step2.modules.FI.shortName,
    HR: t.step2.modules.HR.shortName,
    PP: t.step2.modules.PP.shortName,
  } as Record<ModuleId, string>;

  const fileTree = computeEstimatedFileTree(config, t.step5.treeLabels, moduleShortNames);
  const activeTcodes = [
    'HOME',
    ...config.modules.flatMap((m) => MODULES_META[m].tcodes.map((tc) => tc.code)),
    'SU01',
  ];
  const tableCount =
    validation?.summary?.tableCount ??
    5 + config.modules.reduce((acc, m) => acc + MODULES_META[m].tableCount, 0);
  const adminUser = config.users[0];
  const appUrl = `http://localhost:${config.deployment.port}`;
  const isPostgres = config.deployment.dbType === 'postgres';

  const handleCopy = async (text: string, idKey: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(idKey);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      onNotify('error', t.step5.copyFailedTitle, t.step5.copyFailedDesc);
    }
  };

  const handleDownloadZip = async () => {
    setActionError(null);
    setDownloadingZip(true);
    try {
      const filename = await generateAndDownloadZip(config);
      setLastZipName(filename);
      onNotify('success', t.toasts.zipSuccessTitle, t.toasts.zipSuccessDesc(filename));
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.toasts.zipErrDefault;
      setActionError(msg);
      onNotify('error', t.toasts.zipErrTitle, msg);
    } finally {
      setDownloadingZip(false);
    }
  };

  const handleDownloadGuide = async () => {
    setDownloadingGuide(true);
    try {
      const guide = await fetchGuideHtml(config);
      triggerTextDownload(
        guide.html,
        `KURULUM-${config.company.slug || 'sapforge'}.html`,
        'text/html;charset=utf-8'
      );
      onNotify('success', t.toasts.guideSuccessTitle, t.toasts.guideSuccessDesc);
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.toasts.guideErrDefault;
      onNotify('error', t.toasts.guideErrTitle, msg);
    } finally {
      setDownloadingGuide(false);
    }
  };

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Unified 4-cell Metric Strip */}
      <section className="grid grid-cols-2 sm:grid-cols-4 border border-[#E5E1D8] rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-[#EFECE5] bg-[#FAF9F6]">
        {[
          { label: t.step5.metricsModules, value: `${config.modules.length}/5` },
          { label: t.step5.metricsTables, value: String(tableCount) },
          { label: t.step5.metricsTcodes, value: String(activeTcodes.length) },
          { label: t.step5.metricsUsers, value: String(config.users.length) },
        ].map((item) => (
          <div key={item.label} className="px-4 py-3.5">
            <p className="text-[11px] font-medium text-[#858178]">{item.label}</p>
            <p className="font-mono text-[22px] font-semibold tracking-[-0.02em] text-[#191816] tabular-nums mt-0.5">
              {item.value}
            </p>
          </div>
        ))}
      </section>

      {validation && !validation.valid && validation.errors && validation.errors.length > 0 && (
        <div className="rounded-xl border border-[#E8C99A] bg-[#FBF3E8] px-4 py-3 flex items-start gap-2.5 text-[12px] text-[#784514]">
          <AlertCircle className="w-4 h-4 text-[#A15C1C] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">{t.step5.serverValidationWarnings}</p>
            <ul className="list-disc pl-4 space-y-0.5">
              {validation.errors.map((e, i) => (
                <li key={i}>
                  <code className="font-mono text-[11px]">{e.path}</code>: {e.message}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Dual CTA Area */}
      <section className="space-y-4">
        <div className="pb-2.5 border-b border-[#EFECE5]">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#858178]">
            {t.step5.sandboxSectionTitle}
          </h3>
          <p className="text-[13px] text-[#5E5B54] mt-1.5 leading-relaxed">
            {t.step5.sandboxSectionDesc}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <button
            type="button"
            disabled={launchingSandbox}
            onClick={onLaunchSandbox}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-[13px] font-medium text-white bg-[#1E3A2F] hover:bg-[#162C24] transition-colors disabled:opacity-65 shadow-[0_1px_2px_rgba(24,23,21,0.08)]"
          >
            {launchingSandbox ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{t.step5.sandboxLaunching}</span>
              </>
            ) : (
              <>
                <span>{t.step5.sandboxBtn}</span>
                <ArrowRight className="w-4 h-4 opacity-80" />
              </>
            )}
          </button>

          <button
            type="button"
            disabled={downloadingZip}
            onClick={handleDownloadZip}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-[13px] font-medium text-[#191816] bg-white border border-[#D4CEC2] hover:bg-[#FAF9F6] transition-colors disabled:opacity-65"
          >
            {downloadingZip ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4 text-[#5E5B54]" />
            )}
            <span>{downloadingZip ? t.step5.generatingZipBtn : t.step5.downloadZipBtn}</span>
          </button>

          <button
            type="button"
            disabled={downloadingGuide}
            onClick={handleDownloadGuide}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg text-[12.5px] font-medium text-[#5E5B54] hover:text-[#191816] hover:bg-[#FAF9F6] transition-colors disabled:opacity-60"
          >
            {downloadingGuide ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <BookOpen className="w-3.5 h-3.5" />
            )}
            <span>{t.step5.downloadGuideBtn}</span>
          </button>
        </div>

        {lastSandbox && (
          <div className="rounded-xl border border-[#D3E3D9] bg-[#EDF5F0] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[12px] text-[#1E3A2F]">
            <div className="flex items-start gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-[#2F6F4E] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="font-semibold">
                  {t.step5.sandboxReadyTitle(lastSandbox.expiresInMinutes)}
                </p>
                <p className="text-[11.5px] font-mono opacity-85 truncate">
                  {t.step5.sandboxCredentialsHint} {lastSandbox.adminEmail}
                </p>
              </div>
            </div>
            <a
              href={lastSandbox.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-white border border-[#C1D8C9] text-[11.5px] font-semibold text-[#1E3A2F] hover:bg-[#F6FAF7] shrink-0"
            >
              {t.step5.sandboxOpenTab}
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        )}

        {lastZipName && (
          <div className="rounded-xl border border-[#E5E1D8] bg-[#FAF9F6] px-4 py-2.5 flex items-center gap-2 text-[12px] text-[#191816]">
            <CheckCircle2 className="w-4 h-4 text-[#2F6F4E] shrink-0" />
            <span>{t.step5.zipDownloadedBanner(lastZipName)}</span>
          </div>
        )}

        {actionError && (
          <div className="rounded-xl border border-[#EBC7C4] bg-[#FCEEEB] px-4 py-2.5 flex items-start gap-2 text-[12px] text-[#8A2922]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{actionError}</span>
          </div>
        )}

        {adminUser && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="flex items-center justify-between gap-2 border border-[#E5E1D8] rounded-xl px-3.5 py-2.5 bg-[#FAF9F6]">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#858178]">
                  {t.step5.emailAdminLabel}
                </p>
                <p className="font-mono text-[12px] font-medium text-[#191816] truncate mt-0.5">
                  {adminUser.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleCopy(adminUser.email, 'cred-email')}
                className="p-1.5 rounded-md text-[#858178] hover:text-[#191816] hover:bg-[#EFECE5]"
              >
                {copiedKey === 'cred-email' ? (
                  <Check className="w-3.5 h-3.5 text-[#2F6F4E]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
            <div className="flex items-center justify-between gap-2 border border-[#E5E1D8] rounded-xl px-3.5 py-2.5 bg-[#FAF9F6]">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[#858178]">
                  {t.step5.passwordLabel}
                </p>
                <p className="font-mono text-[12px] font-medium text-[#191816] truncate mt-0.5">
                  {adminUser.password}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleCopy(adminUser.password, 'cred-pw')}
                className="p-1.5 rounded-md text-[#858178] hover:text-[#191816] hover:bg-[#EFECE5]"
              >
                {copiedKey === 'cred-pw' ? (
                  <Check className="w-3.5 h-3.5 text-[#2F6F4E]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Setup Guide */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3 pb-2.5 border-b border-[#EFECE5]">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#858178]">
            {t.step5.guideTitle}
          </h3>
          <div className="inline-flex p-0.5 rounded-lg bg-[#EFECE5]">
            <button
              type="button"
              onClick={() => setGuideOs('windows')}
              className={`px-3 py-1 rounded-md text-[11px] font-semibold transition-all ${
                guideOs === 'windows'
                  ? 'bg-white text-[#191816] shadow-[0_1px_2px_rgba(24,23,21,0.06)]'
                  : 'text-[#5E5B54] hover:text-[#191816]'
              }`}
            >
              {t.step5.tabWindows}
            </button>
            <button
              type="button"
              onClick={() => setGuideOs('unix')}
              className={`px-3 py-1 rounded-md text-[11px] font-semibold transition-all ${
                guideOs === 'unix'
                  ? 'bg-white text-[#191816] shadow-[0_1px_2px_rgba(24,23,21,0.06)]'
                  : 'text-[#5E5B54] hover:text-[#191816]'
              }`}
            >
              {t.step5.tabUnix}
            </button>
          </div>
        </div>

        {guideOs === 'windows' && (
          <div className="rounded-xl border border-[#E8C99A] bg-[#FBF3E8] px-4 py-3 flex items-start gap-2.5 text-[12px] text-[#784514]">
            <AlertTriangle className="w-4 h-4 text-[#A15C1C] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">{t.step5.winrarWarningTitle}</p>
              <p className="mt-0.5 opacity-90">{t.step5.winrarWarningBody}</p>
            </div>
          </div>
        )}

        {!isPostgres ? (
          <div className="space-y-3 text-[13px] text-[#191816]">
            <div className="flex items-start gap-3">
              <span className="font-mono text-[11px] font-semibold text-[#858178] pt-0.5">01</span>
              <p className="font-medium">{t.step5.sqliteStep1}</p>
            </div>
            <div className="flex items-start gap-3">
              <span className="font-mono text-[11px] font-semibold text-[#858178] pt-0.5">02</span>
              <div className="space-y-1">
                <p className="font-medium">
                  {guideOs === 'windows' ? t.step5.sqliteStep2Win : t.step5.sqliteStep2Unix}
                </p>
                {guideOs === 'windows' && (
                  <ul className="text-[12px] text-[#5E5B54] space-y-0.5 list-disc pl-4">
                    <li>{t.step5.sqliteStep2WinVbs}</li>
                    <li>{t.step5.sqliteStep2WinBat}</li>
                  </ul>
                )}
              </div>
            </div>
            <div className="rounded-xl border border-[#E5E1D8] bg-[#FAF9F6] px-4 py-3 text-[12px] text-[#5E5B54]">
              <strong className="text-[#191816]">{t.step5.pwaTipTitle}:</strong>{' '}
              {t.step5.pwaTipBody}
            </div>
            <p className="text-[11.5px] text-[#858178]">
              {t.step5.sqliteNodeFreshHint}{' '}
              <a
                href="https://nodejs.org/"
                target="_blank"
                rel="noreferrer"
                className="font-medium text-[#1E3A2F] hover:underline"
              >
                {t.step5.sqliteNodeLinkLabel}
              </a>
            </p>
          </div>
        ) : (
          <div className="space-y-3 text-[13px] text-[#191816]">
            <div className="rounded-xl border border-[#D3E3D9] bg-[#EDF5F0] px-4 py-3 text-[12px] text-[#1E3A2F]">
              <strong className="font-semibold">{t.step5.pgFallbackBannerTitle}:</strong>{' '}
              {t.step5.pgFallbackBannerBody}
            </div>
            <div className="flex items-start gap-3">
              <span className="font-mono text-[11px] font-semibold text-[#858178] pt-0.5">01</span>
              <p className="font-medium">{t.step5.pgStep1}</p>
            </div>
            <div className="flex items-start gap-3">
              <span className="font-mono text-[11px] font-semibold text-[#858178] pt-0.5">02</span>
              <div>
                <p className="font-medium">{t.step5.pgStep2}</p>
                <a
                  href="https://www.docker.com/products/docker-desktop/"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[12px] font-medium text-[#1E3A2F] hover:underline mt-0.5"
                >
                  {t.step5.pgStep2LinkLabel}
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <span className="font-mono text-[11px] font-semibold text-[#858178] pt-0.5">03</span>
              <div>
                <p className="font-medium">{t.step5.pgStep3}</p>
                <p className="text-[12px] text-[#5E5B54] mt-0.5">{t.step5.pgStep3Hint}</p>
              </div>
            </div>

            <details className="rounded-xl border border-[#E5E1D8] bg-[#FAF9F6] group">
              <summary className="px-4 py-2.5 text-[12px] font-medium text-[#5E5B54] cursor-pointer flex items-center justify-between list-none">
                <span className="inline-flex items-center gap-1.5">
                  <Terminal className="w-3.5 h-3.5" />
                  {t.step5.terminalDetailsSummary}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-[#858178] group-open:rotate-180 transition-transform" />
              </summary>
              <div className="px-4 pb-4 pt-3 border-t border-[#EFECE5] space-y-2.5">
                <p className="text-[11.5px] text-[#784514] bg-[#FBF3E8] border border-[#E8C99A] rounded-lg px-3 py-2">
                  {t.step5.pgOpenInFolderHint}
                </p>
                <CommandBlock
                  command="docker compose up -d --build"
                  idKey="pg-docker"
                  copiedKey={copiedKey}
                  copyLabel={t.step5.copy}
                  copiedLabel={t.step5.copied}
                  onCopy={handleCopy}
                />
                <CommandBlock
                  label={t.step5.pgStep2Label}
                  command={
                    guideOs === 'windows'
                      ? 'Copy-Item .env.example .env; npm install; node server.mjs'
                      : 'cp .env.example .env && npm install && node server.mjs'
                  }
                  idKey="pg-manual"
                  copiedKey={copiedKey}
                  copyLabel={t.step5.copy}
                  copiedLabel={t.step5.copied}
                  onCopy={handleCopy}
                />
                <CommandBlock
                  label={t.step5.pgHealthLabel}
                  command={`curl ${appUrl}/api/health`}
                  idKey="pg-health"
                  copiedKey={copiedKey}
                  copyLabel={t.step5.copy}
                  copiedLabel={t.step5.copied}
                  onCopy={handleCopy}
                />
              </div>
            </details>
          </div>
        )}
      </section>

      {/* Collapsible File Tree */}
      <details className="rounded-xl border border-[#E5E1D8] bg-[#FAF9F6] group">
        <summary className="px-4 py-3 text-[12.5px] font-semibold text-[#191816] cursor-pointer flex items-center justify-between list-none">
          <span>
            {t.step5.fileTreeTitle}{' '}
            <span className="font-mono font-normal text-[11px] text-[#858178]">
              ({t.step5.filesApprox(validation?.summary?.estimatedFiles ?? fileTree.length + 8)})
            </span>
          </span>
          <ChevronDown className="w-4 h-4 text-[#858178] group-open:rotate-180 transition-transform" />
        </summary>
        <div className="px-4 pb-4 border-t border-[#EFECE5] pt-3">
          <pre className="rounded-lg bg-[#191816] text-[#F6F4EF] p-3.5 text-[11px] font-mono leading-relaxed overflow-x-auto">
            {fileTree.join('\n')}
          </pre>
        </div>
      </details>

      {/* FAQ */}
      <section className="space-y-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#858178] pb-2.5 border-b border-[#EFECE5]">
          {t.step5.faqTitle}
        </h3>
        <div className="divide-y divide-[#EFECE5] border-b border-[#EFECE5]">
          {t.step5.faqs.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={idx}>
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="w-full py-3 flex items-center justify-between gap-2 text-left text-[13px] font-medium text-[#191816] hover:text-[#1E3A2F]"
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-[#858178] shrink-0 transition-transform ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <p className="pb-3.5 text-[12.5px] text-[#5E5B54] leading-relaxed">{item.a}</p>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
