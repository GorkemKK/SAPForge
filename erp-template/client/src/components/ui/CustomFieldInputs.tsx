import { L } from '../../i18n';
import type { CustomFieldDef, LanguageCode } from '../../types';

export function CustomFieldInputs({
  fields,
  values,
  onChange,
  lang,
}: {
  fields: CustomFieldDef[];
  values: Record<string, unknown>;
  onChange: (key: string, value: string | number) => void;
  lang: LanguageCode;
}) {
  if (fields.length === 0) return null;

  return (
    <div className="pt-3 mt-2 border-t border-dashed border-[var(--sap-border)]">
      <p className="text-xs font-bold uppercase tracking-wider text-[var(--sap-brand-text)] mb-2.5">
        {L(lang, 'Özel Alanlar (Özelleştirilmiş Şema)', 'Custom Fields (Tailored Schema)')}
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {fields.map((f) => {
          const val = values[f.key] ?? '';
          return (
            <div key={f.id || f.key}>
              <label className="fiori-label">
                {f.label}
                {f.required && <span className="text-[var(--sap-negative)] ml-0.5">*</span>}
              </label>
              {f.type === 'select' ? (
                <select
                  className="fiori-input"
                  required={f.required}
                  value={String(val)}
                  onChange={(e) => onChange(f.key, e.target.value)}
                >
                  <option value="">{L(lang, 'Seçiniz...', 'Select...')}</option>
                  {(f.options || []).map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type={f.type === 'number' ? 'number' : 'text'}
                  step={f.type === 'number' ? 'any' : undefined}
                  required={f.required}
                  className="fiori-input"
                  value={String(val)}
                  onChange={(e) =>
                    onChange(
                      f.key,
                      f.type === 'number'
                        ? e.target.value === ''
                          ? ''
                          : Number(e.target.value)
                        : e.target.value
                    )
                  }
                  placeholder={f.label}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
