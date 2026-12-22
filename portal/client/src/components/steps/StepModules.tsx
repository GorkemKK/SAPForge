import { useState } from 'react';
import { AlertCircle, Check, Plus, Trash2 } from 'lucide-react';
import type { CustomFieldDef, ModuleId, SapForgeConfig } from '../../types';
import { MODULES_META, MODULE_ORDER } from '../../data/presets';
import { fieldKeyify } from '../../lib/validation';
import type { UiDictionary } from '../../i18n';

interface StepModulesProps {
  config: SapForgeConfig;
  t: UiDictionary;
  errors: string[];
  onChange: (updater: (prev: SapForgeConfig) => SapForgeConfig) => void;
  onNotify: (type: 'error' | 'success' | 'warning', title: string, description?: string) => void;
}

export function StepModules({ config, t, errors, onChange, onNotify }: StepModulesProps) {
  const [entity, setEntity] = useState<'material' | 'customer'>('material');
  const [label, setLabel] = useState('');
  const [key, setKey] = useState('');
  const [keyTouched, setKeyTouched] = useState(false);
  const [type, setType] = useState<'text' | 'number' | 'select'>('text');
  const [optionsCsv, setOptionsCsv] = useState('');
  const [required, setRequired] = useState(false);

  const toggleModule = (mod: ModuleId) => {
    onChange((prev) => {
      const exists = prev.modules.includes(mod);
      if (exists && prev.modules.length === 1) {
        onNotify('warning', t.step2.minModuleWarnTitle, t.step2.minModuleWarnDesc);
        return prev;
      }
      const next = exists
        ? prev.modules.filter((m) => m !== mod)
        : MODULE_ORDER.filter((m) => prev.modules.includes(m) || m === mod);
      return { ...prev, modules: next };
    });
  };

  const handleLabelChange = (value: string) => {
    setLabel(value);
    if (!keyTouched) setKey(fieldKeyify(value));
  };

  const handleAddCustomField = () => {
    const cleanLabel = label.trim();
    const cleanKey = fieldKeyify(key || cleanLabel);
    if (!cleanLabel || !cleanKey) {
      onNotify('error', t.step2.errLabelReqTitle, t.step2.errLabelReqDesc);
      return;
    }

    const duplicate = config.customFields.some((f) => f.entity === entity && f.key === cleanKey);
    if (duplicate) {
      const entityName =
        entity === 'material' ? t.step2.entityShortMaterial : t.step2.entityShortCustomer;
      onNotify('error', t.step2.errDupTitle, t.step2.errDupDesc(entityName, cleanKey));
      return;
    }

    const parsedOptions =
      type === 'select'
        ? optionsCsv
            .split(',')
            .map((o) => o.trim())
            .filter(Boolean)
        : undefined;

    if (type === 'select' && (!parsedOptions || parsedOptions.length < 2)) {
      onNotify('error', t.step2.errOptionsTitle, t.step2.errOptionsDesc);
      return;
    }

    const newField: CustomFieldDef = {
      id: `cf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      entity,
      key: cleanKey,
      label: cleanLabel,
      type,
      required,
      ...(parsedOptions ? { options: parsedOptions } : {}),
    };

    onChange((prev) => ({
      ...prev,
      customFields: [...prev.customFields, newField],
    }));

    setLabel('');
    setKey('');
    setKeyTouched(false);
    setOptionsCsv('');
    setRequired(false);
    onNotify('success', t.step2.fieldAddedTitle, `${cleanLabel} (${cleanKey})`);
  };

  const handleRemoveField = (id: string) => {
    onChange((prev) => ({
      ...prev,
      customFields: prev.customFields.filter((f) => f.id !== id),
    }));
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

      {/* Module List */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#EFECE5]">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#858178]">
            {t.step2.modulesSection}
          </h3>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onChange((prev) => ({ ...prev, modules: [...MODULE_ORDER] }))}
              className="text-[12px] font-medium text-[#1E3A2F] hover:underline"
            >
              {t.step2.selectAll}
            </button>
            <span className="font-mono text-[11px] text-[#858178] tabular-nums">
              {config.modules.length}/5
            </span>
          </div>
        </div>

        <div className="divide-y divide-[#EFECE5] border-b border-[#EFECE5]">
          {MODULE_ORDER.map((modId) => {
            const meta = MODULES_META[modId];
            const modText = t.step2.modules[modId];
            const active = config.modules.includes(modId);

            return (
              <button
                key={modId}
                type="button"
                onClick={() => toggleModule(modId)}
                className={`w-full text-left py-4 px-3 -mx-3 rounded-xl flex items-start gap-3.5 transition-colors ${
                  active ? 'hover:bg-[#FAF9F6]' : 'opacity-60 hover:opacity-100 hover:bg-[#FAF9F6]'
                }`}
              >
                <div
                  className={`mt-0.5 w-4.5 h-4.5 rounded-md flex items-center justify-center shrink-0 transition-colors ${
                    active
                      ? 'bg-[#1E3A2F] border border-[#1E3A2F] text-white'
                      : 'bg-[#FAF9F6] border border-[#D4CEC2] text-transparent'
                  }`}
                >
                  <Check className="w-3 h-3 stroke-[3]" />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[#EFECE5] text-[#191816]">
                        {meta.code}
                      </span>
                      <span className="text-[14px] font-semibold text-[#191816]">
                        {modText.name}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-[#858178] tabular-nums">
                      {t.step2.tablesSuffix(meta.tableCount)}
                    </span>
                  </div>

                  <p className="text-[12.5px] text-[#5E5B54] mt-1.5 leading-relaxed">
                    {modText.description}
                  </p>

                  <div className="flex flex-wrap gap-1.5 mt-2.5">
                    {meta.tcodes.map((tc) => (
                      <span
                        key={tc.code}
                        className="font-mono text-[10.5px] px-2 py-0.5 rounded-md border border-[#E5E1D8] bg-[#FAF9F6] text-[#5E5B54]"
                      >
                        <strong className="text-[#191816] font-semibold">{tc.code}</strong>{' '}
                        <span className="font-sans text-[#858178]">
                          {modText.tcodeLabels[tc.code]?.label ?? tc.label}
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Custom Fields Builder */}
      <section className="space-y-3.5">
        <div className="pb-2.5 border-b border-[#EFECE5]">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#858178]">
            {t.step2.customFieldsTitle}
          </h3>
          <p className="text-[12px] text-[#858178] mt-1">{t.step2.customFieldsSub}</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end bg-[#FAF9F6] border border-[#E5E1D8] rounded-xl p-4">
          <div className="sm:col-span-3">
            <label className="block text-[11px] font-medium text-[#5E5B54] mb-1">
              {t.step2.targetCard}
            </label>
            <select
              value={entity}
              onChange={(e) => setEntity(e.target.value as 'material' | 'customer')}
              className="w-full px-2.5 py-2 rounded-lg border border-[#DDD8CE] bg-white text-[12px] font-mono text-[#191816] focus:outline-none focus:border-[#1E3A2F]"
            >
              <option value="material">{t.step2.entityMaterial}</option>
              <option value="customer">{t.step2.entityCustomer}</option>
            </select>
          </div>

          <div className="sm:col-span-3">
            <label className="block text-[11px] font-medium text-[#5E5B54] mb-1">
              {t.step2.fieldLabel}
            </label>
            <input
              type="text"
              value={label}
              onChange={(e) => handleLabelChange(e.target.value)}
              placeholder={t.step2.fieldLabelPlaceholder}
              className="w-full px-2.5 py-2 rounded-lg border border-[#DDD8CE] bg-white text-[12px] text-[#191816] focus:outline-none focus:border-[#1E3A2F]"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[11px] font-medium text-[#5E5B54] mb-1">
              {t.step2.fieldKey}
            </label>
            <input
              type="text"
              value={key}
              onChange={(e) => {
                setKeyTouched(true);
                setKey(fieldKeyify(e.target.value));
              }}
              placeholder="bin_code"
              className="w-full px-2.5 py-2 rounded-lg border border-[#DDD8CE] bg-white text-[12px] font-mono text-[#191816] focus:outline-none focus:border-[#1E3A2F]"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[11px] font-medium text-[#5E5B54] mb-1">
              {t.step2.fieldType}
            </label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as 'text' | 'number' | 'select')}
              className="w-full px-2.5 py-2 rounded-lg border border-[#DDD8CE] bg-white text-[12px] text-[#191816] focus:outline-none focus:border-[#1E3A2F]"
            >
              <option value="text">{t.step2.typeText}</option>
              <option value="number">{t.step2.typeNumber}</option>
              <option value="select">{t.step2.typeSelect}</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <button
              type="button"
              onClick={handleAddCustomField}
              className="w-full inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg text-[12px] font-semibold text-white bg-[#1E3A2F] hover:bg-[#162C24] transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              {t.step2.addFieldBtn}
            </button>
          </div>

          {type === 'select' && (
            <div className="sm:col-span-9">
              <label className="block text-[11px] font-medium text-[#5E5B54] mb-1">
                {t.step2.selectOptionsLabel}
              </label>
              <input
                type="text"
                value={optionsCsv}
                onChange={(e) => setOptionsCsv(e.target.value)}
                placeholder={t.step2.selectOptionsPlaceholder}
                className="w-full px-2.5 py-2 rounded-lg border border-[#DDD8CE] bg-white text-[12px] text-[#191816] focus:outline-none focus:border-[#1E3A2F]"
              />
            </div>
          )}

          <div className={type === 'select' ? 'sm:col-span-3' : 'sm:col-span-12'}>
            <label className="inline-flex items-center gap-2 text-[12px] font-medium text-[#5E5B54] cursor-pointer select-none pt-1">
              <input
                type="checkbox"
                checked={required}
                onChange={(e) => setRequired(e.target.checked)}
                className="w-3.5 h-3.5 rounded accent-[#1E3A2F]"
              />
              {t.step2.requiredField}
            </label>
          </div>
        </div>

        {config.customFields.length === 0 ? (
          <p className="text-[12.5px] text-[#858178] py-4 border-b border-[#EFECE5]">
            {t.step2.noFieldsYet}
          </p>
        ) : (
          <div className="overflow-x-auto border border-[#E5E1D8] rounded-xl">
            <table className="w-full text-[12px]">
              <thead className="bg-[#FAF9F6] border-b border-[#E5E1D8] text-[#5E5B54]">
                <tr>
                  <th className="text-left font-medium px-3.5 py-2.5">{t.step2.colEntity}</th>
                  <th className="text-left font-medium px-3.5 py-2.5">{t.step2.colLabel}</th>
                  <th className="text-left font-medium px-3.5 py-2.5">{t.step2.colKey}</th>
                  <th className="text-left font-medium px-3.5 py-2.5">{t.step2.colType}</th>
                  <th className="text-left font-medium px-3.5 py-2.5">{t.step2.colRequired}</th>
                  <th className="w-10 px-2 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE5] bg-white">
                {config.customFields.map((field) => (
                  <tr key={field.id} className="hover:bg-[#FAF9F6]/60">
                    <td className="px-3.5 py-2.5 font-mono text-[11px] text-[#5E5B54]">
                      {field.entity === 'material' ? 'mm_materials' : 'sd_customers'}
                    </td>
                    <td className="px-3.5 py-2.5 font-medium text-[#191816]">{field.label}</td>
                    <td className="px-3.5 py-2.5 font-mono text-[11px] text-[#5E5B54]">
                      {field.key}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-[11px] text-[#5E5B54]">
                      {field.type}
                      {field.options?.length ? ` (${field.options.length})` : ''}
                    </td>
                    <td className="px-3.5 py-2.5 text-[11px]">
                      {field.required ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-[#E8C99A] bg-[#FBF3E8] text-[#A15C1C] font-medium">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#C4832A]" />
                          {t.step2.requiredBadge}
                        </span>
                      ) : (
                        <span className="text-[#858178]">{t.step2.optionalBadge}</span>
                      )}
                    </td>
                    <td className="px-2 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleRemoveField(field.id)}
                        title={t.step2.removeFieldTitle}
                        className="p-1 rounded-md text-[#858178] hover:text-[#B53D35] hover:bg-[#FCEEEB]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
