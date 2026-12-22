import { useEffect, useState } from 'react';
import { ArrowRight, History, X } from 'lucide-react';
import { api, unwrapArray } from '../../api';
import { useApp } from '../../context/AppContext';
import { formatDate, L } from '../../i18n';
import type { ChangeDocument } from '../../types';

const CHANGE_TYPE_META: Record<'I' | 'U' | 'D', { tr: string; en: string; cls: string }> = {
  I: {
    tr: 'Ekleme',
    en: 'Insert',
    cls: 'text-[var(--sap-positive)] bg-[var(--sap-positive-bg)]',
  },
  U: {
    tr: 'Güncelleme',
    en: 'Update',
    cls: 'text-[var(--sap-info)] bg-[var(--sap-info-bg)]',
  },
  D: {
    tr: 'Silme',
    en: 'Delete',
    cls: 'text-[var(--sap-negative)] bg-[var(--sap-negative-bg)]',
  },
};

export function ChangeHistoryDrawer({
  open,
  onClose,
  objectClass,
  objectId,
  title,
}: {
  open: boolean;
  onClose: () => void;
  objectClass: string;
  objectId: string | number | null;
  title?: string;
}) {
  const { lang } = useApp();
  const [items, setItems] = useState<ChangeDocument[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || objectId === null || objectId === '') return;
    let active = true;
    setLoading(true);
    setError(null);
    const qs = new URLSearchParams({
      object_class: objectClass,
      object_id: String(objectId),
    }).toString();
    api
      .get(`/api/admin/change-documents?${qs}`)
      .then((res) => {
        if (active) setItems(unwrapArray<ChangeDocument>(res));
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Load error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, objectClass, objectId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/45 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="w-full max-w-lg h-full bg-[var(--sap-surface)] border-l border-[var(--sap-border)] flex flex-col shadow-xl">
        <div className="px-5 py-4 border-b border-[var(--sap-border)] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-[var(--sap-brand-text)] shrink-0" />
              <h3 className="text-base font-semibold truncate">
                {L(lang, 'Değişiklik Geçmişi', 'Change History')}
              </h3>
            </div>
            <p className="text-xs text-[var(--sap-text-muted)] mt-0.5 font-mono truncate">
              {title ? `${title} · ` : ''}
              {objectClass} #{objectId}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded text-[var(--sap-text-muted)] hover:bg-[var(--sap-surface-2)] hover:text-[var(--sap-text)] cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {loading ? (
            <div className="py-12 text-center text-sm text-[var(--sap-text-muted)]">
              {L(lang, 'Kayıtlar yükleniyor...', 'Loading change records...')}
            </div>
          ) : error ? (
            <div className="p-3 rounded bg-[var(--sap-negative-bg)] text-[var(--sap-negative)] text-sm">
              {error}
            </div>
          ) : items.length === 0 ? (
            <div className="py-12 text-center text-sm text-[var(--sap-text-muted)]">
              {L(
                lang,
                'Bu kayıt için değişiklik belgesi bulunmuyor.',
                'No change documents recorded for this object.'
              )}
            </div>
          ) : (
            <ol className="space-y-2.5">
              {items.map((cd) => {
                const meta = CHANGE_TYPE_META[cd.change_type] || CHANGE_TYPE_META.U;
                return (
                  <li
                    key={cd.id}
                    className="p-3 rounded border border-[var(--sap-border)] bg-[var(--sap-surface-2)]/40 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${meta.cls}`}
                        >
                          {cd.change_type} · {lang === 'tr' ? meta.tr : meta.en}
                        </span>
                        <span className="font-mono text-xs font-semibold text-[var(--sap-text)] truncate">
                          {cd.field}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-[var(--sap-text-subtle)] shrink-0">
                        {formatDate(cd.changed_at, lang, true)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-xs break-all">
                      <span className="px-1.5 py-0.5 rounded bg-[var(--sap-surface)] border border-[var(--sap-border)] text-[var(--sap-text-muted)] font-mono">
                        {cd.old_value === null || cd.old_value === '' ? '—' : cd.old_value}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-[var(--sap-text-subtle)] shrink-0" />
                      <span className="px-1.5 py-0.5 rounded bg-[var(--sap-surface)] border border-[var(--sap-brand-border)] text-[var(--sap-text)] font-mono font-medium">
                        {cd.new_value === null || cd.new_value === '' ? '—' : cd.new_value}
                      </span>
                    </div>

                    <div className="text-[11px] text-[var(--sap-text-subtle)]">
                      {L(lang, 'Kullanıcı', 'User')}: {cd.user_name || 'System'}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </aside>
    </div>
  );
}
