import { useCallback, useEffect, useState } from 'react';
import { Eye, RotateCcw } from 'lucide-react';
import { api, unwrapArray } from '../../api';
import { useApp } from '../../context/AppContext';
import { formatCurrency, formatDate, L } from '../../i18n';
import type { FiAccount, FiDocument } from '../../types';
import { DataTable, type ColumnDef } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';

export function FB03DocumentsPage() {
  const { lang, currency, navigate, notify } = useApp();
  const [rows, setRows] = useState<FiDocument[]>([]);
  const [accounts, setAccounts] = useState<FiAccount[]>([]);
  const [loading, setLoading] = useState(true);

  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [accountFilter, setAccountFilter] = useState('');

  const [selected, setSelected] = useState<FiDocument | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [reversing, setReversing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (fromDate) qs.set('from', fromDate);
      if (toDate) qs.set('to', toDate);
      if (accountFilter) qs.set('account', accountFilter);
      const query = qs.toString() ? `?${qs.toString()}` : '';

      const [docRes, accRes] = await Promise.all([
        api.get(`/api/fi/documents${query}`),
        api.get('/api/fi/accounts').catch(() => []),
      ]);
      setRows(unwrapArray<FiDocument>(docRes));
      setAccounts(unwrapArray<FiAccount>(accRes));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Load error', 'error');
    } finally {
      setLoading(false);
    }
  }, [fromDate, toDate, accountFilter, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const openDetail = async (doc: FiDocument) => {
    setSelected(doc);
    setReverseReason('');
    try {
      const res = await api.get<{ item?: FiDocument } & FiDocument>(`/api/fi/documents/${doc.id}`);
      if (res && 'item' in res && res.item) setSelected(res.item);
      else if (res && 'doc_no' in res) setSelected(res as FiDocument);
    } catch {
      // keep row data
    }
  };

  const handleReverse = async () => {
    if (!selected) return;
    setReversing(true);
    try {
      const res = await api.post<{ item?: FiDocument } & FiDocument>(
        `/api/fi/documents/${selected.id}/reverse`,
        { reason: reverseReason.trim() || undefined }
      );
      const rv = res && 'item' in res && res.item ? res.item : res;
      notify(
        L(
          lang,
          `Ters kayıt oluşturuldu: ${rv.doc_no || ''}`,
          `Reversal posted: ${rv.doc_no || ''}`
        ),
        'success'
      );
      setSelected(null);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Reverse error', 'error');
    } finally {
      setReversing(false);
    }
  };

  const columns: ColumnDef<FiDocument>[] = [
    {
      key: 'doc_no',
      header: L(lang, 'Belge No', 'Doc No'),
      render: (r) => (
        <span className="font-mono text-xs font-bold text-[var(--sap-brand-text)]">{r.doc_no}</span>
      ),
    },
    {
      key: 'doc_type',
      header: L(lang, 'Tür', 'Type'),
      render: (r) => (
        <span className="font-mono text-xs px-2 py-0.5 rounded bg-[var(--sap-surface-2)] border border-[var(--sap-border)]">
          {r.doc_type}
        </span>
      ),
    },
    {
      key: 'posting_date',
      header: L(lang, 'Kayıt Tarihi', 'Posting Date'),
      render: (r) => (
        <span className="text-xs font-mono text-[var(--sap-text-muted)]">
          {formatDate(r.posting_date, lang)}
        </span>
      ),
    },
    {
      key: 'source',
      header: L(lang, 'Kaynak', 'Source'),
      render: (r) => (
        <span className="font-mono text-xs text-[var(--sap-text-muted)]">
          {r.source || 'MANUAL'}
        </span>
      ),
    },
    {
      key: 'header_text',
      header: L(lang, 'Başlık / Referans', 'Text / Ref'),
      render: (r) => (
        <div className="min-w-0">
          <div className="truncate max-w-[240px]">{r.header_text || '—'}</div>
          {r.reference && (
            <div className="font-mono text-[10px] text-[var(--sap-text-subtle)]">{r.reference}</div>
          )}
        </div>
      ),
    },
    {
      key: 'total',
      header: L(lang, 'Tutar', 'Total'),
      align: 'right',
      sortValue: (r) => Number(r.total || 0),
      render: (r) => (
        <span className="font-mono tabular-nums font-semibold">
          {formatCurrency(
            r.total ?? (r.lines || []).reduce((s, l) => s + Number(l.debit || 0), 0),
            currency,
            lang
          )}
        </span>
      ),
    },
    {
      key: 'status',
      header: L(lang, 'Durum', 'Status'),
      render: (r) =>
        r.reversed_by ? (
          <StatusBadge status="CANCELLED" lang={lang} label={L(lang, 'Ters Kayıtlı', 'Reversed')} />
        ) : r.reversal_of ? (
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

  const canReverse = Boolean(
    selected &&
    !selected.reversed_by &&
    !selected.reversal_of &&
    (selected.source || 'MANUAL') === 'MANUAL'
  );
  const isSourceManagedDoc = Boolean(
    selected &&
    !selected.reversed_by &&
    !selected.reversal_of &&
    (selected.source || 'MANUAL') !== 'MANUAL'
  );
  const lineDebitTotal = (selected?.lines || []).reduce((s, l) => s + Number(l.debit || 0), 0);
  const lineCreditTotal = (selected?.lines || []).reduce((s, l) => s + Number(l.credit || 0), 0);

  return (
    <div className="space-y-4">
      <PageHeader
        tcode="FB03"
        title={L(lang, 'Muhasebe Belgeleri & Ters Kayıt', 'Accounting Documents & Reversal')}
        subtitle={L(
          lang,
          'Deftere işlenmiş çift taraflı belgeleri filtreleyin, satırları inceleyin veya ters kayıt (RV) oluşturun',
          'Inspect posted double-entry documents and create offsetting reversal (RV) postings'
        )}
        actions={
          <button
            type="button"
            onClick={() => navigate('FB50')}
            className="fiori-btn-primary px-3.5 py-2 text-xs font-mono cursor-pointer"
          >
            FB50 · {L(lang, 'Yeni Yevmiye', 'New Entry')}
          </button>
        }
      />

      <DataTable
        data={rows}
        columns={columns}
        rowKey={(r) => r.id}
        lang={lang}
        loading={loading}
        exportFilename="fb03-fi-documents"
        searchFields={(r) => [r.doc_no, r.doc_type, r.reference, r.header_text, r.source]}
        filterSlot={
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              className="fiori-input w-auto py-1.5 text-xs font-mono"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              title={L(lang, 'Başlangıç Tarihi', 'From Date')}
            />
            <input
              type="date"
              className="fiori-input w-auto py-1.5 text-xs font-mono"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              title={L(lang, 'Bitiş Tarihi', 'To Date')}
            />
            <select
              className="fiori-input w-auto py-1.5 text-xs font-mono max-w-[200px]"
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value)}
            >
              <option value="">{L(lang, 'Tüm Hesaplar', 'All Accounts')}</option>
              {accounts.map((a) => (
                <option key={a.code} value={a.code}>
                  {a.code} — {a.name}
                </option>
              ))}
            </select>
          </div>
        }
      />

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        size="lg"
        title={`FB03 — ${selected?.doc_no || ''}`}
        subtitle={
          selected
            ? `${selected.doc_type} · ${formatDate(selected.posting_date, lang)} · ${selected.source || 'MANUAL'}`
            : ''
        }
        footer={
          <button
            type="button"
            onClick={() => setSelected(null)}
            className="fiori-btn-secondary px-4 py-2 text-sm cursor-pointer"
          >
            {L(lang, 'Kapat', 'Close')}
          </button>
        }
      >
        {selected && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs p-3 rounded border border-[var(--sap-border)] bg-[var(--sap-surface-2)]/50">
              <div>
                <span className="text-[var(--sap-text-subtle)] block">
                  {L(lang, 'Belge No', 'Doc No')}
                </span>
                <span className="font-mono font-bold">{selected.doc_no}</span>
              </div>
              <div>
                <span className="text-[var(--sap-text-subtle)] block">
                  {L(lang, 'Dönem / Yıl', 'Period / FY')}
                </span>
                <span className="font-mono font-semibold">
                  {String(selected.period).padStart(2, '0')} / {selected.fiscal_year}
                </span>
              </div>
              <div>
                <span className="text-[var(--sap-text-subtle)] block">
                  {L(lang, 'Referans', 'Reference')}
                </span>
                <span className="font-mono">{selected.reference || '—'}</span>
              </div>
              <div>
                <span className="text-[var(--sap-text-subtle)] block">
                  {L(lang, 'Kaynak', 'Source')}
                </span>
                <span className="font-mono">{selected.source || 'MANUAL'}</span>
              </div>
            </div>

            {(selected.reversal_of || selected.reversed_by) && (
              <div className="p-2.5 rounded border border-[var(--sap-critical)]/30 bg-[var(--sap-critical-bg)] text-xs text-[var(--sap-critical)]">
                {selected.reversal_of
                  ? L(
                      lang,
                      `Bu belge #${selected.reversal_of} numaralı belgenin ters kaydıdır.`,
                      `This document reverses document #${selected.reversal_of}.`
                    )
                  : L(
                      lang,
                      `Bu belge #${selected.reversed_by} numaralı belge ile ters kayıt edilmiştir.`,
                      `This document was reversed by document #${selected.reversed_by}.`
                    )}
              </div>
            )}

            <div className="border border-[var(--sap-border)] rounded overflow-hidden">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-[var(--sap-surface-2)] border-b border-[var(--sap-border)] text-[var(--sap-text-muted)] uppercase">
                    <th className="px-3 py-2 text-left">#</th>
                    <th className="px-3 py-2 text-left">{L(lang, 'Hesap', 'Account')}</th>
                    <th className="px-3 py-2 text-left">{L(lang, 'Metin', 'Text')}</th>
                    <th className="px-3 py-2 text-right">{L(lang, 'Borç', 'Debit')}</th>
                    <th className="px-3 py-2 text-right">{L(lang, 'Alacak', 'Credit')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--sap-border)]">
                  {(selected.lines || []).map((ln, idx) => (
                    <tr key={ln.id ?? idx}>
                      <td className="px-3 py-2 font-mono text-[var(--sap-text-subtle)]">
                        {ln.line_no ?? idx + 1}
                      </td>
                      <td className="px-3 py-2">
                        <span className="font-mono font-bold mr-1.5">{ln.account_code}</span>
                        <span className="text-[var(--sap-text-muted)]">
                          {ln.account_name || ''}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-[var(--sap-text-muted)]">{ln.text || '—'}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">
                        {ln.debit > 0 ? formatCurrency(ln.debit, currency, lang) : '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">
                        {ln.credit > 0 ? formatCurrency(ln.credit, currency, lang) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-[var(--sap-surface-2)]/70 border-t border-[var(--sap-border)] font-semibold">
                    <td colSpan={3} className="px-3 py-2 text-right">
                      {L(lang, 'Toplam', 'Totals')}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                      {formatCurrency(lineDebitTotal, currency, lang)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                      {formatCurrency(lineCreditTotal, currency, lang)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {canReverse && (
              <div className="p-3.5 rounded border border-[var(--sap-border)] bg-[var(--sap-surface-2)]/40 space-y-2.5">
                <label className="fiori-label mb-0">
                  {L(lang, 'Ters Kayıt Oluştur (RV)', 'Create Reversal Document (RV)')}
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    className="fiori-input text-xs flex-1"
                    value={reverseReason}
                    onChange={(e) => setReverseReason(e.target.value)}
                    placeholder={L(
                      lang,
                      'Ters kayıt gerekçesi (opsiyonel)',
                      'Reversal reason (optional)'
                    )}
                  />
                  <button
                    type="button"
                    disabled={reversing}
                    onClick={() => void handleReverse()}
                    className="fiori-btn-secondary inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[var(--sap-negative)] border-[var(--sap-negative)]/40 hover:bg-[var(--sap-negative-bg)] cursor-pointer shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    {reversing
                      ? L(lang, 'İşleniyor...', 'Reversing...')
                      : L(lang, 'Ters Kayıt Oluştur', 'Reverse Document')}
                  </button>
                </div>
              </div>
            )}
            {isSourceManagedDoc && (
              <p className="text-xs text-[var(--sap-text-muted)] bg-[var(--sap-surface-2)] border border-[var(--sap-border)] rounded px-3 py-2">
                {L(
                  lang,
                  'Bu fiş kaynak işleminden (F-28, VF11 veya MB51) iptal edilmelidir.',
                  'Reverse this document from its source transaction (F-28, VF11, or MB51).'
                )}
              </p>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
