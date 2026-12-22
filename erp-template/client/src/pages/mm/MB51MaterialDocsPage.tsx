import { useCallback, useEffect, useState } from 'react';
import { Eye, RotateCcw } from 'lucide-react';
import { api, unwrapArray } from '../../api';
import { useApp } from '../../context/AppContext';
import { formatCurrency, formatDate, formatNumber, L } from '../../i18n';
import type { MaterialDocument } from '../../types';
import { DataTable, type ColumnDef } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';

export function MB51MaterialDocsPage() {
  const { lang, currency, navigate, notify } = useApp();
  const [rows, setRows] = useState<MaterialDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<MaterialDocument | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/api/mm/material-documents');
      setRows(unwrapArray<MaterialDocument>(res));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Load error', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const openDetail = async (doc: MaterialDocument) => {
    setSelected(doc);
    try {
      const res = await api.get<{ item?: MaterialDocument } & MaterialDocument>(
        `/api/mm/material-documents/${doc.id}`
      );
      if (res && 'item' in res && res.item) setSelected(res.item);
      else if (res && 'mat_doc_no' in res) setSelected(res as MaterialDocument);
    } catch {
      // keep row data
    }
  };

  const handleCancel = async () => {
    if (!selected) return;
    if (
      !window.confirm(
        L(
          lang,
          `${selected.mat_doc_no} numaralı belge ters kayıt ile iptal edilsin mi?`,
          `Cancel material document ${selected.mat_doc_no} with a reversal document?`
        )
      )
    ) {
      return;
    }
    setCancelling(true);
    try {
      const res = await api.post<{ item?: MaterialDocument } & MaterialDocument>(
        `/api/mm/material-documents/${selected.id}/cancel`
      );
      const rev = res && 'item' in res && res.item ? res.item : res;
      notify(
        L(
          lang,
          `Ters malzeme belgesi oluşturuldu: ${rev.mat_doc_no || ''}`,
          `Reversal material document posted: ${rev.mat_doc_no || ''}`
        ),
        'success'
      );
      setSelected(null);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Cancel error', 'error');
    } finally {
      setCancelling(false);
    }
  };

  const columns: ColumnDef<MaterialDocument>[] = [
    {
      key: 'mat_doc_no',
      header: L(lang, 'Malzeme Belge No', 'Mat. Doc No'),
      render: (r) => (
        <span className="font-mono text-xs font-bold text-[var(--sap-brand-text)]">
          {r.mat_doc_no}
        </span>
      ),
    },
    {
      key: 'movement_type',
      header: L(lang, 'Hareket Türü', 'Mvt Type'),
      render: (r) => (
        <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-[var(--sap-surface-2)] border border-[var(--sap-border)]">
          {r.movement_type}
        </span>
      ),
    },
    {
      key: 'posting_date',
      header: L(lang, 'Kayıt Tarihi', 'Posting Date'),
      render: (r) => (
        <span className="font-mono text-xs text-[var(--sap-text-muted)]">
          {formatDate(r.posting_date, lang)}
        </span>
      ),
    },
    {
      key: 'items',
      header: L(lang, 'Kalem Sayısı', 'Items'),
      align: 'right',
      sortValue: (r) => r.items?.length || 0,
      render: (r) => <span className="font-mono tabular-nums">{r.items?.length || 0}</span>,
    },
    {
      key: 'reference',
      header: L(lang, 'Referans', 'Reference'),
      render: (r) => <span className="font-mono text-xs">{r.reference || '—'}</span>,
    },
    {
      key: 'fi_document_no',
      header: L(lang, 'FI Belgesi', 'FI Doc'),
      render: (r) =>
        r.fi_document_no ? (
          <span className="font-mono text-xs text-[var(--sap-positive)]">{r.fi_document_no}</span>
        ) : (
          <span className="text-xs text-[var(--sap-text-subtle)]">—</span>
        ),
    },
    {
      key: 'status',
      header: L(lang, 'Durum', 'Status'),
      render: (r) =>
        r.cancelled_by ? (
          <StatusBadge
            status="CANCELLED"
            lang={lang}
            label={L(lang, 'İptal Edildi', 'Cancelled')}
          />
        ) : r.cancels ? (
          <StatusBadge status="RV" lang={lang} label={L(lang, 'Ters Kayıt', 'Reversal')} />
        ) : (
          <StatusBadge status="POSTED" lang={lang} />
        ),
    },
    {
      key: 'actions',
      header: L(lang, 'Detay', 'View'),
      align: 'right',
      render: (r) => (
        <button
          type="button"
          onClick={() => void openDetail(r)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium bg-[var(--sap-brand-soft)] text-[var(--sap-brand-text)] hover:opacity-85 cursor-pointer"
        >
          <Eye className="w-3.5 h-3.5" />
          {L(lang, 'Görüntüle', 'Display')}
        </button>
      ),
    },
  ];

  const canCancel = selected && !selected.cancelled_by && !selected.cancels;

  return (
    <div className="space-y-4">
      <PageHeader
        tcode="MB51"
        title={L(lang, 'Malzeme Belgeleri', 'Material Documents')}
        subtitle={L(
          lang,
          'Kaydedilmiş depo belgelerini inceleyin, bağlı FI muhasebe belgelerini takip edin veya iptal edin',
          'Browse posted material documents, trace linked FI postings and reverse movements'
        )}
        actions={
          <button
            type="button"
            onClick={() => navigate('MIGO')}
            className="fiori-btn-primary px-3.5 py-2 text-xs font-mono cursor-pointer"
          >
            MIGO · {L(lang, 'Yeni Hareket', 'New Movement')}
          </button>
        }
      />

      <DataTable
        data={rows}
        columns={columns}
        rowKey={(r) => r.id}
        lang={lang}
        loading={loading}
        exportFilename="mb51-material-documents"
        searchFields={(r) => [
          r.mat_doc_no,
          r.movement_type,
          r.reference,
          r.header_text,
          r.fi_document_no,
        ]}
      />

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        size="lg"
        title={`MB51 — ${selected?.mat_doc_no || ''}`}
        subtitle={
          selected
            ? `${L(lang, 'Hareket', 'Mvt')} ${selected.movement_type} · ${formatDate(selected.posting_date, lang)}`
            : ''
        }
        footer={
          <div className="flex items-center justify-between w-full gap-2">
            <div>
              {canCancel && (
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={() => void handleCancel()}
                  className="fiori-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--sap-negative)] border-[var(--sap-negative)]/40 hover:bg-[var(--sap-negative-bg)] cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {cancelling
                    ? L(lang, 'İptal ediliyor...', 'Cancelling...')
                    : L(lang, 'İptal Et (Ters Kayıt)', 'Cancel (Reversal)')}
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="fiori-btn-secondary px-4 py-2 text-sm cursor-pointer"
            >
              {L(lang, 'Kapat', 'Close')}
            </button>
          </div>
        }
      >
        {selected && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs p-3 rounded border border-[var(--sap-border)] bg-[var(--sap-surface-2)]/50">
              <div>
                <span className="text-[var(--sap-text-subtle)] block">
                  {L(lang, 'Belge No', 'Doc No')}
                </span>
                <span className="font-mono font-bold">{selected.mat_doc_no}</span>
              </div>
              <div>
                <span className="text-[var(--sap-text-subtle)] block">
                  {L(lang, 'Hareket Türü', 'Mvt Type')}
                </span>
                <span className="font-mono font-semibold">{selected.movement_type}</span>
              </div>
              <div>
                <span className="text-[var(--sap-text-subtle)] block">
                  {L(lang, 'Referans', 'Reference')}
                </span>
                <span className="font-mono">{selected.reference || '—'}</span>
              </div>
              <div>
                <span className="text-[var(--sap-text-subtle)] block">
                  {L(lang, 'Bağlı FI Belgesi', 'FI Doc')}
                </span>
                <span className="font-mono font-semibold text-[var(--sap-positive)]">
                  {selected.fi_document_no || '—'}
                </span>
              </div>
            </div>

            <div className="border border-[var(--sap-border)] rounded overflow-hidden">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-[var(--sap-surface-2)] border-b border-[var(--sap-border)] text-[var(--sap-text-muted)] uppercase">
                    <th className="px-3 py-2 text-left">#</th>
                    <th className="px-3 py-2 text-left">{L(lang, 'Malzeme', 'Material')}</th>
                    <th className="px-3 py-2 text-left">{L(lang, 'Depo', 'SLoc')}</th>
                    <th className="px-3 py-2 text-right">{L(lang, 'Miktar', 'Qty')}</th>
                    <th className="px-3 py-2 text-right">{L(lang, 'Tutar', 'Amount')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--sap-border)]">
                  {(selected.items || []).map((it, idx) => (
                    <tr key={it.id ?? idx}>
                      <td className="px-3 py-2 font-mono text-[var(--sap-text-subtle)]">
                        {it.line_no ?? idx + 1}
                      </td>
                      <td className="px-3 py-2">
                        <span className="font-mono font-bold mr-1.5">
                          {it.material_code || `#${it.material_id}`}
                        </span>
                        <span className="text-[var(--sap-text-muted)]">
                          {it.material_name || ''}
                        </span>
                      </td>
                      <td className="px-3 py-2 font-mono">
                        {it.storage_location}
                        {it.to_storage_location ? ` → ${it.to_storage_location}` : ''}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">
                        {formatNumber(it.quantity, lang)} {it.unit || ''}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">
                        {it.amount !== undefined
                          ? formatCurrency(it.amount, currency, lang)
                          : it.amount_minor !== undefined
                            ? formatCurrency(it.amount_minor / 100, currency, lang)
                            : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
