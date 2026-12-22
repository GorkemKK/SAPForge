import { useRef } from 'react';
import { ArrowRight, Download, Loader2, Upload } from 'lucide-react';
import type { LanguageCode, SapForgeConfig } from '../types';
import type { UiDictionary } from '../i18n';

interface NavbarProps {
  config: SapForgeConfig;
  t: UiDictionary;
  currentStep: number;
  stepErrors: Record<number, string[]>;
  launchingSandbox: boolean;
  onGoToStep: (step: number) => void;
  onLanguageChange: (lang: LanguageCode) => void;
  onImportJson: (file: File) => void;
  onExportJson: () => void;
  onLaunchSandbox: () => void;
}

const SHORT_STEP_LABELS: Record<LanguageCode, string[]> = {
  tr: ['Şirket', 'Modüller', 'Roller', 'Dağıtım', 'Çıktı'],
  en: ['Company', 'Modules', 'Roles', 'Deploy', 'Output'],
};

export function Navbar({
  config,
  t,
  currentStep,
  stepErrors,
  launchingSandbox,
  onGoToStep,
  onLanguageChange,
  onImportJson,
  onExportJson,
  onLaunchSandbox,
}: NavbarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const shortLabels = SHORT_STEP_LABELS[config.localization.language];

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onImportJson(file);
    e.target.value = '';
  };

  return (
    <header className="sticky top-0 z-40 bg-[#F6F4EF]/90 backdrop-blur-md border-b border-[#E5E1D8]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
        {/* Left: Brand + quiet company / BUKRS */}
        <div className="flex items-center gap-3 min-w-0 shrink-0">
          <div className="w-7 h-7 rounded-lg bg-[#1E3A2F] text-white flex items-center justify-center shrink-0">
            <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="currentColor">
              <path d="M5 4h14v3.2H8.6v3.4h8.6v3.2H8.6V20H5V4z" />
            </svg>
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[15px] font-semibold tracking-[-0.02em] text-[#191816]">
              SAPForge
            </span>
            <span className="hidden xl:inline text-[#D4CEC2] select-none">/</span>
            <span className="hidden xl:inline text-[12.5px] text-[#5E5B54] truncate max-w-[180px]">
              {config.company.name || 'ERP'}
            </span>
            <span className="hidden 2xl:inline font-mono text-[10.5px] text-[#858178] bg-[#EFECE5] px-1.5 py-0.5 rounded">
              {config.company.companyCode || '1000'}
            </span>
          </div>
        </div>

        {/* Center: Clean Horizontal Step Tabs (lg+) */}
        <nav
          aria-label="Configuration steps"
          className="hidden lg:flex items-center h-full gap-1 xl:gap-2"
        >
          {t.steps.items.map((step, idx) => {
            const isActive = step.id === currentStep;
            const hasErr = (stepErrors[step.id]?.length || 0) > 0;
            return (
              <button
                key={step.id}
                type="button"
                onClick={() => onGoToStep(step.id)}
                className={`relative h-full px-2.5 xl:px-3 flex items-center gap-1.5 text-[12.5px] transition-colors whitespace-nowrap ${
                  isActive
                    ? 'text-[#191816] font-semibold'
                    : 'text-[#5E5B54] font-medium hover:text-[#191816]'
                }`}
              >
                <span
                  className={`font-mono text-[10.5px] tabular-nums ${
                    isActive ? 'text-[#1E3A2F]' : 'text-[#858178]'
                  }`}
                >
                  {step.num}
                </span>
                <span>{shortLabels[idx] ?? step.title}</span>
                {hasErr && (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-[#B53D35] shrink-0"
                    title="Validation issue"
                  />
                )}
                {isActive && (
                  <span className="absolute left-1.5 right-1.5 bottom-0 h-[2px] bg-[#1E3A2F] rounded-t-full" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Right: TR | EN + JSON + Primary CTA */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div
            role="group"
            aria-label="Language"
            className="inline-flex items-center p-0.5 rounded-lg bg-[#EFECE5]"
          >
            {(['tr', 'en'] as LanguageCode[]).map((lang) => {
              const active = config.localization.language === lang;
              return (
                <button
                  key={lang}
                  type="button"
                  onClick={() => onLanguageChange(lang)}
                  className={`px-2 py-1 rounded-md text-[11px] font-semibold tracking-wide transition-all ${
                    active
                      ? 'bg-white text-[#191816] shadow-[0_1px_2px_rgba(24,23,21,0.06)]'
                      : 'text-[#5E5B54] hover:text-[#191816]'
                  }`}
                >
                  {lang.toUpperCase()}
                </button>
              );
            })}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title={t.navbar.importJson}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[12px] font-medium text-[#5E5B54] border border-transparent hover:border-[#E5E1D8] hover:bg-white hover:text-[#191816] transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            <span className="hidden md:inline">JSON</span>
          </button>

          <button
            type="button"
            onClick={onExportJson}
            title={t.navbar.exportJson}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[12px] font-medium text-[#5E5B54] border border-transparent hover:border-[#E5E1D8] hover:bg-white hover:text-[#191816] transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={launchingSandbox}
            onClick={onLaunchSandbox}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-[12.5px] font-medium text-white bg-[#1E3A2F] hover:bg-[#162C24] transition-colors disabled:opacity-65 shadow-[0_1px_2px_rgba(24,23,21,0.08)]"
          >
            {launchingSandbox ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
            <span className="whitespace-nowrap">
              {launchingSandbox
                ? t.navbar.launchingSandbox
                : config.localization.language === 'tr'
                  ? 'Canlı Sandbox'
                  : 'Live Sandbox'}
            </span>
            {!launchingSandbox && <ArrowRight className="w-3.5 h-3.5 opacity-80" />}
          </button>
        </div>
      </div>

      {/* Compact mobile/tablet step selector */}
      <div className="lg:hidden border-t border-[#E5E1D8] bg-[#FAF9F6] px-4 py-1.5 flex items-center gap-1 overflow-x-auto">
        {t.steps.items.map((step, idx) => {
          const isActive = step.id === currentStep;
          const hasErr = (stepErrors[step.id]?.length || 0) > 0;
          return (
            <button
              key={step.id}
              type="button"
              onClick={() => onGoToStep(step.id)}
              className={`shrink-0 px-2.5 py-1 rounded-md text-[11.5px] inline-flex items-center gap-1.5 transition-colors ${
                isActive
                  ? 'bg-white text-[#191816] font-semibold border border-[#E5E1D8]'
                  : 'text-[#5E5B54] font-medium'
              }`}
            >
              <span className="font-mono text-[10px] text-[#858178]">{step.num}</span>
              <span>{shortLabels[idx] ?? step.title}</span>
              {hasErr && <span className="w-1.5 h-1.5 rounded-full bg-[#B53D35]" />}
            </button>
          );
        })}
      </div>
    </header>
  );
}
