import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, RotateCcw } from 'lucide-react';
import type {
  LanguageCode,
  PresetItem,
  SapForgeConfig,
  ToastMessage,
  ValidationResponse,
} from './types';
import { DEFAULT_CONFIG, FALLBACK_PRESETS } from './data/presets';
import { slugify, validateStepLocal } from './lib/validation';
import { DICT } from './i18n';
import {
  fetchPresets,
  fetchSystemCheck,
  launchSandbox,
  triggerTextDownload,
  validateConfig,
  type SandboxLaunchResult,
  type SystemCheckResult,
} from './api';
import { Navbar } from './components/Navbar';
import { StepCompany } from './components/steps/StepCompany';
import { StepModules } from './components/steps/StepModules';
import { StepUsers } from './components/steps/StepUsers';
import { StepDeployment } from './components/steps/StepDeployment';
import { StepSummary } from './components/steps/StepSummary';
import { LivePreview } from './components/LivePreview';
import { ToastContainer } from './components/Toast';

export function App() {
  const [config, setConfig] = useState<SapForgeConfig>(() => structuredClone(DEFAULT_CONFIG));
  const [presets, setPresets] = useState<PresetItem[]>(FALLBACK_PRESETS);
  const [activePresetId, setActivePresetId] = useState<string | null>('uretim');
  const [systemCheck, setSystemCheck] = useState<SystemCheckResult | null>(null);
  const [currentStep, setCurrentStep] = useState<number>(1);
  const [stepErrors, setStepErrors] = useState<Record<number, string[]>>({});
  const [validation, setValidation] = useState<ValidationResponse | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [launchingSandbox, setLaunchingSandbox] = useState(false);
  const [lastSandbox, setLastSandbox] = useState<SandboxLaunchResult | null>(null);
  const topRef = useRef<HTMLDivElement | null>(null);

  const t = DICT[config.localization.language];

  useEffect(() => {
    document.title = t.meta.documentTitle;
    document.documentElement.lang = config.localization.language;
  }, [config.localization.language, t.meta.documentTitle]);

  const notify = useCallback((type: ToastMessage['type'], title: string, description?: string) => {
    const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, title, description }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  useEffect(() => {
    let active = true;
    fetchSystemCheck().then((res) => {
      if (active && res) setSystemCheck(res);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetchPresets()
      .then((list) => {
        if (active && list.length > 0) setPresets(list);
      })
      .catch(() => {
        // keep fallback presets silently
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      validateConfig(config)
        .then((res) => {
          if (!cancelled) setValidation(res);
        })
        .catch(() => {
          if (!cancelled) setValidation(null);
        });
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [config]);

  const handleConfigChange = useCallback((updater: (prev: SapForgeConfig) => SapForgeConfig) => {
    setConfig((prev) => updater(prev));
    setActivePresetId(null);
  }, []);

  const handleLanguageChange = useCallback((lang: LanguageCode) => {
    setConfig((prev) => ({
      ...prev,
      localization: { ...prev.localization, language: lang },
    }));
    setStepErrors({});
  }, []);

  const scrollTop = () => {
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSelectPreset = (preset: PresetItem) => {
    const keepLang = config.localization.language;
    const nextConfig = structuredClone(preset.config);
    if (keepLang === 'en') nextConfig.localization.language = 'en';
    setConfig(nextConfig);
    setActivePresetId(preset.id);
    setStepErrors({});
    const nextT = DICT[nextConfig.localization.language];
    const presetName = nextT.rail.presets[preset.id]?.name ?? preset.name;
    notify(
      'info',
      nextT.toasts.presetAppliedTitle(presetName),
      nextT.toasts.presetAppliedDesc(
        nextConfig.modules.length,
        nextConfig.deployment.dbType === 'postgres' ? 'PostgreSQL' : 'SQLite'
      )
    );
  };

  const handleReset = () => {
    const first = presets[0] ?? FALLBACK_PRESETS[0];
    setConfig(structuredClone(first.config));
    setActivePresetId(first.id);
    setCurrentStep(1);
    setStepErrors({});
    setLastSandbox(null);
    const resetT = DICT[first.config.localization.language];
    notify('info', resetT.toasts.resetTitle, resetT.rail.presets[first.id]?.name ?? first.name);
  };

  const handleGoToStep = (targetStep: number) => {
    if (targetStep === currentStep) return;
    if (targetStep > currentStep) {
      const errs = validateStepLocal(currentStep, config, t);
      setStepErrors((prev) => ({ ...prev, [currentStep]: errs }));
      if (errs.length > 0 && targetStep === 5) {
        notify('warning', t.toasts.stepMissingWarning, errs[0]);
        return;
      }
    }
    setCurrentStep(targetStep);
    scrollTop();
  };

  const handleNext = () => {
    const errs = validateStepLocal(currentStep, config, t);
    setStepErrors((prev) => ({ ...prev, [currentStep]: errs }));
    if (errs.length > 0) {
      notify('error', t.toasts.stepInvalidTitle, errs[0]);
      return;
    }
    if (currentStep < t.steps.items.length) {
      setCurrentStep((s) => s + 1);
      scrollTop();
    }
  };

  const handleBack = () => {
    if (currentStep > 1) {
      setCurrentStep((s) => s - 1);
      scrollTop();
    }
  };

  const handleLaunchSandbox = async () => {
    setLaunchingSandbox(true);
    try {
      const res = await launchSandbox(config);
      setLastSandbox(res);
      notify(
        'success',
        t.toasts.sandboxLaunchedTitle,
        t.toasts.sandboxLaunchedDesc(res.adminEmail)
      );
      window.open(res.url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      notify(
        'error',
        t.toasts.sandboxErrTitle,
        err instanceof Error ? err.message : t.toasts.sandboxErrDefault
      );
    } finally {
      setLaunchingSandbox(false);
    }
  };

  const handleExportJson = () => {
    const filename = `${slugify(config.company.slug || config.company.name)}-sapforge.json`;
    triggerTextDownload(JSON.stringify(config, null, 2), filename, 'application/json');
    notify('success', t.toasts.jsonExportedTitle, filename);
  };

  const handleImportJson = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<SapForgeConfig>;
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        !parsed.company ||
        !parsed.localization ||
        !Array.isArray(parsed.modules) ||
        !Array.isArray(parsed.users) ||
        !parsed.deployment
      ) {
        throw new Error(t.toasts.jsonImportErrSchema);
      }

      const merged: SapForgeConfig = {
        company: { ...DEFAULT_CONFIG.company, ...parsed.company },
        localization: { ...DEFAULT_CONFIG.localization, ...parsed.localization },
        modules: parsed.modules.length > 0 ? parsed.modules : DEFAULT_CONFIG.modules,
        customFields: Array.isArray(parsed.customFields) ? parsed.customFields : [],
        users: parsed.users.length > 0 ? parsed.users : DEFAULT_CONFIG.users,
        deployment: { ...DEFAULT_CONFIG.deployment, ...parsed.deployment },
      };

      setConfig(merged);
      setActivePresetId(null);
      setStepErrors({});
      notify('success', DICT[merged.localization.language].toasts.jsonImportedTitle, file.name);
    } catch (err) {
      notify(
        'error',
        t.toasts.jsonImportErrTitle,
        err instanceof Error ? err.message : t.toasts.jsonImportErrDefault
      );
    }
  };

  const currentStepItem = t.steps.items[currentStep - 1];

  return (
    <div ref={topRef} className="min-h-screen flex flex-col bg-[#F6F4EF] text-[#191816]">
      <Navbar
        config={config}
        t={t}
        currentStep={currentStep}
        stepErrors={stepErrors}
        launchingSandbox={launchingSandbox}
        onGoToStep={handleGoToStep}
        onLanguageChange={handleLanguageChange}
        onImportJson={handleImportJson}
        onExportJson={handleExportJson}
        onLaunchSandbox={handleLaunchSandbox}
      />

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Calm Editorial Header Strip + Segmented Sector Presets */}
        <div className="mb-6 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="font-mono text-[11px] font-medium text-[#858178]">
                {currentStepItem.num} / 05
              </span>
              <span className="text-[#D4CEC2]">·</span>
              <span className="font-mono text-[11px] text-[#858178]">
                {config.modules.length}/5 {t.rail.modCountSuffix} ·{' '}
                {config.deployment.dbType === 'postgres' ? 'PostgreSQL' : 'SQLite'}
                {systemCheck?.nodeVersion ? ` · ${systemCheck.nodeVersion.split('.')[0]}` : ''}
              </span>
            </div>
            <h1 className="text-2xl font-semibold tracking-[-0.03em] text-[#191816]">
              {currentStepItem.title}
            </h1>
            <p className="text-[13.5px] text-[#5E5B54]">{currentStepItem.desc}</p>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
            <div
              role="group"
              aria-label={t.rail.templatesHeading}
              className="inline-flex items-center p-1 rounded-xl bg-[#EFECE5] shrink-0"
            >
              {presets.map((preset) => {
                const isActive = activePresetId === preset.id;
                const localized = t.rail.presets[preset.id];
                const name = localized?.name ?? preset.name;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset)}
                    className={`px-3 py-1.5 rounded-lg text-[12px] whitespace-nowrap transition-all ${
                      isActive
                        ? 'bg-white text-[#191816] font-semibold shadow-[0_1px_2px_rgba(24,23,21,0.06)]'
                        : 'text-[#5E5B54] font-medium hover:text-[#191816]'
                    }`}
                  >
                    {name}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleReset}
              title={t.rail.reset}
              className="p-2 rounded-lg text-[#858178] hover:text-[#191816] hover:bg-[#EFECE5] transition-colors shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Airy 2-Column Editorial SaaS Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_500px] xl:grid-cols-[minmax(0,1fr)_540px] gap-6 items-start">
          {/* Left: Spacious White Configuration Sheet */}
          <section className="bg-white rounded-2xl border border-[#E5E1D8] shadow-[0_1px_2px_rgba(24,23,21,0.04)] overflow-hidden">
            <div className="p-6 sm:p-8">
              {currentStep === 1 && (
                <StepCompany
                  config={config}
                  t={t}
                  errors={stepErrors[1] || []}
                  onChange={handleConfigChange}
                  onNotify={notify}
                />
              )}
              {currentStep === 2 && (
                <StepModules
                  config={config}
                  t={t}
                  errors={stepErrors[2] || []}
                  onChange={handleConfigChange}
                  onNotify={notify}
                />
              )}
              {currentStep === 3 && (
                <StepUsers
                  config={config}
                  t={t}
                  errors={stepErrors[3] || []}
                  onChange={handleConfigChange}
                  onNotify={notify}
                />
              )}
              {currentStep === 4 && (
                <StepDeployment
                  config={config}
                  t={t}
                  systemCheck={systemCheck}
                  errors={stepErrors[4] || []}
                  onChange={handleConfigChange}
                />
              )}
              {currentStep === 5 && (
                <StepSummary
                  config={config}
                  t={t}
                  validation={validation}
                  launchingSandbox={launchingSandbox}
                  lastSandbox={lastSandbox}
                  onLaunchSandbox={handleLaunchSandbox}
                  onNotify={notify}
                />
              )}
            </div>

            {/* Warm Footer Controls */}
            <div className="px-6 sm:px-8 py-4 border-t border-[#EFECE5] bg-[#FAF9F6] flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleBack}
                disabled={currentStep === 1}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[12.5px] font-medium text-[#5E5B54] bg-white border border-[#E5E1D8] hover:bg-[#EFECE5]/60 hover:text-[#191816] disabled:opacity-40 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                {t.steps.back}
              </button>

              <span className="font-mono text-[11px] text-[#858178] tabular-nums">
                {currentStepItem.num} / 05
              </span>

              {currentStep < t.steps.items.length ? (
                <button
                  type="button"
                  onClick={handleNext}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-[12.5px] font-medium text-white bg-[#1E3A2F] hover:bg-[#162C24] transition-colors"
                >
                  <span>{currentStep === 4 ? t.steps.goToSummary : t.steps.next}</span>
                  <ArrowRight className="w-3.5 h-3.5 opacity-80" />
                </button>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border border-[#D3E3D9] bg-[#EDF5F0] text-[#2F6F4E]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#2F6F4E]" />
                  {config.localization.language === 'tr' ? 'Hazır' : 'Ready'}
                </span>
              )}
            </div>
          </section>

          {/* Right: Sticky Executive Live Preview & Schema Inspector */}
          <aside className="lg:sticky lg:top-20">
            <LivePreview
              config={config}
              t={t}
              launchingSandbox={launchingSandbox}
              onLaunchSandbox={handleLaunchSandbox}
            />
          </aside>
        </div>
      </main>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default App;
