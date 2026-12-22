import { useRef } from 'react';
import { AlertCircle, Check, ImagePlus, Trash2 } from 'lucide-react';
import type { CurrencyCode, LanguageCode, SapForgeConfig } from '../../types';
import { CURRENCY_META, SECTORS, THEME_COLORS } from '../../data/presets';
import { makeMonogram, slugify } from '../../lib/validation';
import type { UiDictionary } from '../../i18n';

interface StepCompanyProps {
  config: SapForgeConfig;
  t: UiDictionary;
  errors: string[];
  onChange: (updater: (prev: SapForgeConfig) => SapForgeConfig) => void;
  onNotify: (type: 'error' | 'success', title: string, description?: string) => void;
}

const MAX_LOGO_BYTES = 500 * 1024;
const INPUT_CLS =
  'w-full px-3.5 py-2.5 rounded-lg border border-[#DDD8CE] bg-[#FAF9F6] text-[13.5px] text-[#191816] placeholder:text-[#858178] focus:outline-none focus:bg-white focus:border-[#1E3A2F] focus:ring-2 focus:ring-[#1E3A2F]/10 transition-colors';

export function StepCompany({ config, t, errors, onChange, onNotify }: StepCompanyProps) {
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const handleCompanyNameChange = (name: string) => {
    onChange((prev) => ({
      ...prev,
      company: {
        ...prev.company,
        name,
        slug: slugify(name),
        logoText: makeMonogram(name),
      },
    }));
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      onNotify('error', t.step1.invalidImageTitle, t.step1.invalidImageDesc);
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      onNotify(
        'error',
        t.step1.logoTooBigTitle,
        t.step1.logoTooBigDesc((file.size / 1024).toFixed(0))
      );
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : undefined;
      if (result) {
        onChange((prev) => ({
          ...prev,
          company: { ...prev.company, logoDataUrl: result },
        }));
        onNotify('success', t.step1.logoAddedTitle, file.name);
      }
    };
    reader.onerror = () => {
      onNotify('error', t.step1.logoReadErrTitle, t.step1.logoReadErrDesc);
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-8 animate-fade-in">
      {errors.length > 0 && (
        <div className="rounded-xl border border-[#EBC7C4] bg-[#FCEEEB] px-4 py-3 flex items-start gap-2.5 text-[12.5px] text-[#8A2922]">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-[#B53D35]" />
          <div className="space-y-0.5">
            {errors.map((err, i) => (
              <p key={i} className="font-medium">
                {err}
              </p>
            ))}
          </div>
        </div>
      )}

      {/* Identity */}
      <section className="space-y-4">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#858178] pb-2.5 border-b border-[#EFECE5]">
          {t.step1.identitySection}
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-[12px] font-medium text-[#5E5B54] mb-1.5">
              {t.step1.companyName} <span className="text-[#B53D35]">*</span>
            </label>
            <input
              type="text"
              value={config.company.name}
              onChange={(e) => handleCompanyNameChange(e.target.value)}
              placeholder={t.step1.companyNamePlaceholder}
              className={`${INPUT_CLS} font-medium`}
            />
          </div>

          <div>
            <label className="block text-[12px] font-medium text-[#5E5B54] mb-1.5">
              {t.step1.slugLabel}{' '}
              <span className="text-[#858178] font-normal">({t.step1.slugAuto})</span>
            </label>
            <div className="flex items-center rounded-lg border border-[#DDD8CE] bg-[#FAF9F6] focus-within:bg-white focus-within:border-[#1E3A2F] focus-within:ring-2 focus-within:ring-[#1E3A2F]/10 overflow-hidden transition-colors">
              <input
                type="text"
                value={config.company.slug}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    company: { ...prev.company, slug: slugify(e.target.value) },
                  }))
                }
                className="w-full px-3.5 py-2.5 bg-transparent text-[12.5px] font-mono text-[#191816] focus:outline-none"
              />
              <span className="pr-3 text-[11px] font-mono text-[#858178] shrink-0">-sap-erp</span>
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-medium text-[#5E5B54] mb-1.5">
              {t.step1.companyCode}
            </label>
            <input
              type="text"
              maxLength={8}
              value={config.company.companyCode}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  company: {
                    ...prev.company,
                    companyCode: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''),
                  },
                }))
              }
              placeholder="1000"
              className={`${INPUT_CLS} font-mono font-medium`}
            />
          </div>

          <div>
            <label className="block text-[12px] font-medium text-[#5E5B54] mb-1.5">
              {t.step1.sector}
            </label>
            <select
              value={config.company.sector}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  company: { ...prev.company, sector: e.target.value },
                }))
              }
              className={INPUT_CLS}
            >
              {!SECTORS.includes(config.company.sector) && (
                <option value={config.company.sector}>{config.company.sector}</option>
              )}
              {SECTORS.map((s) => (
                <option key={s} value={s}>
                  {t.step1.sectors[s] ?? s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[12px] font-medium text-[#5E5B54] mb-1.5">
              {t.step1.taxId}
            </label>
            <input
              type="text"
              value={config.company.taxId}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  company: { ...prev.company, taxId: e.target.value.trim() },
                }))
              }
              placeholder="1234567890"
              className={`${INPUT_CLS} font-mono`}
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[12px] font-medium text-[#5E5B54] mb-1.5">
              {t.step1.appTitle}
            </label>
            <input
              type="text"
              value={config.deployment.appTitle}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  deployment: { ...prev.deployment, appTitle: e.target.value },
                }))
              }
              placeholder={t.step1.appTitlePlaceholder}
              className={INPUT_CLS}
            />
          </div>
        </div>
      </section>

      {/* Localization */}
      <section className="space-y-4">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#858178] pb-2.5 border-b border-[#EFECE5]">
          {t.step1.localizationSection}
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-[12px] font-medium text-[#5E5B54] mb-1.5">
              {t.step1.language}
            </label>
            <div className="grid grid-cols-2 p-1 bg-[#EFECE5] rounded-lg">
              {(['tr', 'en'] as LanguageCode[]).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() =>
                    onChange((prev) => ({
                      ...prev,
                      localization: { ...prev.localization, language: lang },
                    }))
                  }
                  className={`py-1.5 rounded-md text-[12px] font-semibold transition-all ${
                    config.localization.language === lang
                      ? 'bg-white text-[#191816] shadow-[0_1px_2px_rgba(24,23,21,0.06)]'
                      : 'text-[#5E5B54] hover:text-[#191816]'
                  }`}
                >
                  {lang === 'tr' ? 'TR · Türkçe' : 'EN · English'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-medium text-[#5E5B54] mb-1.5">
              {t.step1.currency}
            </label>
            <select
              value={config.localization.currency}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  localization: {
                    ...prev.localization,
                    currency: e.target.value as CurrencyCode,
                  },
                }))
              }
              className={`${INPUT_CLS} font-medium`}
            >
              {(Object.keys(CURRENCY_META) as CurrencyCode[]).map((code) => (
                <option key={code} value={code}>
                  {CURRENCY_META[code].symbol} — {t.step1.currencies[code]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[12px] font-medium text-[#5E5B54] mb-1.5">
              {t.step1.vatRate}
            </label>
            <div className="relative">
              <input
                type="number"
                min={0}
                max={100}
                step={1}
                value={config.localization.vatRate}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    localization: {
                      ...prev.localization,
                      vatRate: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                    },
                  }))
                }
                className={`${INPUT_CLS} pr-8 font-mono tabular-nums`}
              />
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-[#858178]">
                %
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Branding */}
      <section className="space-y-4">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#858178] pb-2.5 border-b border-[#EFECE5]">
          {t.step1.brandingSection}
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label className="block text-[12px] font-medium text-[#5E5B54] mb-2.5">
              {t.step1.primaryColor}
            </label>
            <div className="flex flex-wrap gap-2 mb-3">
              {THEME_COLORS.map((c) => {
                const selected = config.company.primaryColor.toLowerCase() === c.hex.toLowerCase();
                return (
                  <button
                    key={c.hex}
                    type="button"
                    title={c.name}
                    onClick={() =>
                      onChange((prev) => ({
                        ...prev,
                        company: { ...prev.company, primaryColor: c.hex },
                      }))
                    }
                    className={`w-8 h-8 rounded-lg flex items-center justify-center transition-all ${
                      selected
                        ? 'ring-2 ring-offset-2 ring-[#191816]'
                        : 'border border-black/10 hover:scale-105'
                    }`}
                    style={{ backgroundColor: c.hex }}
                  >
                    {selected && <Check className="w-3.5 h-3.5 text-white stroke-[3]" />}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-2.5">
              <label className="relative w-9 h-9 rounded-lg overflow-hidden border border-[#DDD8CE] cursor-pointer shrink-0">
                <input
                  type="color"
                  value={config.company.primaryColor}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      company: { ...prev.company, primaryColor: e.target.value },
                    }))
                  }
                  className="absolute -inset-2 w-14 h-14 cursor-pointer border-0"
                />
              </label>
              <input
                type="text"
                value={config.company.primaryColor}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    company: { ...prev.company, primaryColor: e.target.value },
                  }))
                }
                className="w-28 px-3 py-1.5 rounded-lg border border-[#DDD8CE] bg-[#FAF9F6] text-[12px] font-mono uppercase focus:outline-none focus:bg-white focus:border-[#1E3A2F]"
              />
              <span className="text-[11.5px] text-[#858178]">{t.step1.customColorHint}</span>
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-medium text-[#5E5B54] mb-2.5">
              {t.step1.logoLabel}{' '}
              <span className="text-[#858178] font-normal">({t.step1.logoOptionalHint})</span>
            </label>
            <div className="flex items-center gap-4 p-3.5 rounded-xl border border-dashed border-[#D4CEC2] bg-[#FAF9F6]">
              <div
                className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0 overflow-hidden border border-black/5"
                style={{
                  backgroundColor: config.company.logoDataUrl
                    ? '#ffffff'
                    : config.company.primaryColor,
                }}
              >
                {config.company.logoDataUrl ? (
                  <img
                    src={config.company.logoDataUrl}
                    alt="Logo"
                    className="w-full h-full object-contain p-1"
                  />
                ) : (
                  <span className="text-[15px] font-bold text-white tracking-tight font-mono">
                    {config.company.logoText || 'SF'}
                  </span>
                )}
              </div>

              <div className="space-y-2 min-w-0">
                <div className="flex items-center gap-2">
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium bg-white border border-[#D4CEC2] text-[#191816] hover:bg-[#EFECE5]/60 transition-colors"
                  >
                    <ImagePlus className="w-3.5 h-3.5 text-[#5E5B54]" />
                    {config.company.logoDataUrl ? t.step1.logoChange : t.step1.logoUpload}
                  </button>
                  {config.company.logoDataUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        onChange((prev) => ({
                          ...prev,
                          company: { ...prev.company, logoDataUrl: undefined },
                        }))
                      }
                      className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[12px] font-medium text-[#B53D35] hover:bg-[#FCEEEB] transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {t.step1.logoRemove}
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-[#858178]">{t.step1.monogram}</span>
                  <input
                    type="text"
                    maxLength={3}
                    value={config.company.logoText}
                    onChange={(e) =>
                      onChange((prev) => ({
                        ...prev,
                        company: {
                          ...prev.company,
                          logoText: e.target.value.toLocaleUpperCase('tr-TR'),
                        },
                      }))
                    }
                    className="w-14 px-2 py-0.5 rounded-md border border-[#DDD8CE] bg-white text-[12px] font-mono font-semibold text-center uppercase focus:outline-none focus:border-[#1E3A2F]"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
