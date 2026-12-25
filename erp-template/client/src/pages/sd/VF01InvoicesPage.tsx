import { useCallback, useEffect, useState } from 'react';
import { Download, Eye, History, Printer, Send, XCircle } from 'lucide-react';
import { api, downloadInvoiceUbl, unwrapArray } from '../../api';
import { useApp } from '../../context/AppContext';
import { formatCurrency, formatDate, L, parseJsonArray } from '../../i18n';
import type { EinvoiceTransmission, Invoice } from '../../types';
import { CompanyLogo } from '../../components/ui/CompanyLogo';
import { DataTable, type ColumnDef } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';

export function VF01InvoicesPage() {
  const { config, lang, currency, vatRate, notify } = useApp();
  const [rows, setRows] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Invoice | null>(null);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const [sendingId, setSendingId] = useState<number | null>(null);

  const [txInvoice, setTxInvoice] = useState<Invoice | null>(null);
  const [txItems, setTxItems] = useState<EinvoiceTransmission[]>([]);
  const [txLoading, setTxLoading] = useState(false);

  const [cancelTarget, setCancelTarget] = useState<Invoice | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/api/sd/invoices');
      setRows(unwrapArray<Invoice>(res));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Load error', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleDownloadUbl = async (inv: Invoice) => {
    setDownloadingId(inv.id);
    try {
      await downloadInvoiceUbl(inv.id, inv.invoice_no);
      notify(
        L(
          lang,
          `${inv.invoice_no}.xml indirildi (imzasız taslak).`,
          `${inv.invoice_no}.xml downloaded (unsigned draft).`
        ),
        'info'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'UBL export error', 'error');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleSendEinvoice = async (inv: Invoice) => {
    setSendingId(inv.id);
    try {
      await api.post(`/api/sd/invoices/${inv.id}/send-einvoice`);
      notify(
        L(
          lang,
          `${inv.invoice_no} entegratöre iletildi.`,
          `${inv.invoice_no} transmitted to integrator.`
        ),
        'success'
      );
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Transmission error', 'error');
    } finally {
      setSendingId(null);
    }
  };

  const openTransmissions = async (inv: Invoice) => {
    setTxInvoice(inv);
    setTxItems([]);
    setTxLoading(true);
    try {
      const res = await api.get(`/api/sd/invoices/${inv.id}/transmissions`);
      setTxItems(unwrapArray<EinvoiceTransmission>(res));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Load error', 'error');
    } finally {
      setTxLoading(false);
    }
  };

  const handleCancelInvoice = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      await api.post(`/api/sd/invoices/${cancelTarget.id}/cancel`, {
        reason: cancelReason.trim() || undefined,
      });
      notify(
        L(
          lang,
          `${cancelTarget.invoice_no} iptal edildi (VF11), FI ters kaydı oluşturuldu.`,
          `${cancelTarget.invoice_no} cancelled (VF11) and FI reversal posted.`
        ),
        'success'
      );
      setCancelTarget(null);
      setCancelReason('');
      setSelected(null);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Cancel error', 'error');
    } finally {
      setCancelling(false);
    }
  };

  const openInvoice = async (inv: Invoice) => {
    setSelected(inv);
    try {
      const detail = await api.get<Invoice | { invoice: Invoice }>(`/api/sd/invoices/${inv.id}`);
      if (detail && 'invoice' in detail && detail.invoice) setSelected(detail.invoice);
      else if (detail && 'invoice_no' in detail) setSelected(detail as Invoice);
    } catch {
      // keep summary row
    }
  };

  const columns: ColumnDef<Invoice>[] = [
    {
      key: 'invoice_no',
      header: L(lang, 'Fatura No', 'Invoice No'),
      render: (r) => (
        <span className="font-mono text-xs font-bold text-[var(--sap-brand-text)]">
          {r.invoice_no}
        </span>
      ),
    },
    {
      key: 'customer_name',
      header: L(lang, 'Müşteri', 'Customer'),
      render: (r) => <span className="font-semibold">{r.customer_name || '—'}</span>,
    },
    {
      key: 'issue_date',
      header: L(lang, 'Tarih', 'Issue Date'),
      render: (r) => (
        <span className="text-xs font-mono text-[var(--sap-text-muted)]">
          {formatDate(r.issue_date || r.created_at, lang)}
        </span>
      ),
    },
    {
      key: 'total_amount',
      header: L(lang, 'Genel Toplam', 'Total'),
      align: 'right',
      sortValue: (r) => Number(r.total_amount || 0),
      render: (r) => (
        <span className="font-mono tabular-nums font-bold">
          {formatCurrency(r.total_amount, currency, lang)}
        </span>
      ),
    },
    {
      key: 'status',
      header: L(lang, 'Fatura Durumu', 'Status'),
      render: (r) => <StatusBadge status={r.status || 'ISSUED'} lang={lang} />,
    },
    {
      key: 'payment_status',
      header: L(lang, 'Tahsilat', 'Payment'),
      render: (r) => (
        <div className="flex flex-col items-start gap-0.5">
          <StatusBadge status={r.payment_status || 'OPEN'} lang={lang} />
          {r.status === 'ISSUED' && Number(r.remaining_amount ?? 0) > 0 && (
            <span className="font-mono text-[10px] text-[var(--sap-text-muted)] tabular-nums">
              {L(lang, 'Kalan:', 'Rem:')} {formatCurrency(r.remaining_amount ?? 0, currency, lang)}
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'einvoice_status',
      header: L(lang, 'e-Fatura', 'e-Invoice'),
      render: (r) => <StatusBadge status={r.einvoice_status || 'DRAFT'} lang={lang} />,
    },
    {
      key: 'actions',
      header: L(lang, 'İşlemler', 'Actions'),
      align: 'right',
      render: (r) => {
        const isCancelled = String(r.status).toUpperCase() === 'CANCELLED';
        return (
          <div className="inline-flex items-center gap-1 justify-end">
            <button
              type="button"
              disabled={isCancelled || sendingId === r.id}
              onClick={() => void handleSendEinvoice(r)}
              className="p-1.5 rounded text-[var(--sap-text-muted)] hover:bg-[var(--sap-positive-bg)] hover:text-[var(--sap-positive)] cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
              title={L(lang, 'Entegratöre Gönder', 'Send to Integrator')}
            >
              <Send className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void openTransmissions(r)}
              className="p-1.5 rounded text-[var(--sap-text-muted)] hover:bg-[var(--sap-surface-2)] hover:text-[var(--sap-text)] cursor-pointer"
              title={L(lang, 'Gönderim Geçmişi', 'Transmissions')}
            >
              <History className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={downloadingId === r.id}
              onClick={() => void handleDownloadUbl(r)}
              className="p-1.5 rounded text-[var(--sap-text-muted)] hover:bg-[var(--sap-surface-2)] hover:text-[var(--sap-text)] cursor-pointer disabled:opacity-40"
              title={L(lang, 'UBL-TR 1.2 XML indir', 'Download UBL-TR 1.2 XML')}
            >
              <Download className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void openInvoice(r)}
              className="p-1.5 rounded text-[var(--sap-brand-text)] hover:bg-[var(--sap-brand-soft)] cursor-pointer"
              title={L(lang, 'Görüntüle / Yazdır', 'View / Print')}
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={isCancelled}
              onClick={() => {
                setCancelTarget(r);
                setCancelReason('');
              }}
              className="p-1.5 rounded text-[var(--sap-negative)] hover:bg-[var(--sap-negative-bg)] cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
              title={L(lang, 'Faturayı İptal Et (VF11)', 'Cancel Invoice (VF11)')}
            >
              <XCircle className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      },
    },
  ];

  const items = parseJsonArray<{
    description?: string;
    material_name?: string;
    quantity?: number;
    unit_price?: number;
    total?: number;
  }>(selected?.items);

  return (
    <div>
      <PageHeader
        tcode="VF01"
        title={L(lang, 'Faturalar & e-Fatura', 'Billing Documents & e-Invoice')}
        subtitle={L(
          lang,
          'A4 yazdırma, UBL-TR 1.2 XML dışa aktarım, entegratör gönderimi ve VF11 fatura iptali',
          'A4 print, UBL-TR 1.2 XML export, integrator transmission and VF11 invoice cancellation'
        )}
      />

      <p className="mb-3 text-xs text-[var(--sap-text-muted)] px-3.5 py-2.5 rounded-xl border border-[var(--sap-border)] bg-[var(--sap-surface)]">
        {L(
          lang,
          'Not: İndirilen UBL-TR 1.2 XML dosyası imzasız taslak niteliğindedir. Gönderim için SU01 > e-Fatura Entegratör ayarlarını yapılandırın.',
          'Note: Exported UBL-TR 1.2 XML is an unsigned draft. Configure SU01 > e-Invoice Integrator settings for transmission.'
        )}
      </p>

      <DataTable
        data={rows}
        columns={columns}
        rowKey={(r) => r.id}
        lang={lang}
        loading={loading}
        exportFilename="vf01-invoices"
      />

      {/* Printable Invoice Modal */}
      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        size="xl"
        title={`${L(lang, 'Fatura Önizleme', 'Invoice Preview')} — ${selected?.invoice_no || ''}`}
        footer={
          <div className="flex flex-wrap items-center gap-2 w-full justify-between">
            <div className="flex items-center gap-2 flex-wrap">
              {selected && (
                <>
                  <button
                    type="button"
                    disabled={downloadingId === selected.id}
                    onClick={() => void handleDownloadUbl(selected)}
                    className="fiori-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    UBL-TR XML
                  </button>
                  <button
                    type="button"
                    disabled={
                      String(selected.status).toUpperCase() === 'CANCELLED' ||
                      sendingId === selected.id
                    }
                    onClick={() => void handleSendEinvoice(selected)}
                    className="fiori-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs cursor-pointer disabled:opacity-40"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {L(lang, 'Entegratöre Gönder', 'Send to Integrator')}
                  </button>
                </>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="fiori-btn-secondary px-4 py-2 text-sm cursor-pointer"
              >
                {L(lang, 'Kapat', 'Close')}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="fiori-btn-primary inline-flex items-center gap-2 px-5 py-2 text-sm cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                {L(lang, 'Yazdır / PDF', 'Print / PDF')}
              </button>
            </div>
          </div>
        }
      >
        {selected && (
          <div
            id="printable-invoice"
            className="bg-white text-slate-900 rounded-lg p-6 sm:p-8 border border-slate-200 space-y-6"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-5">
              <div className="flex items-center gap-3">
                <CompanyLogo company={config?.company} size="lg" />
                <div>
                  <h2 className="text-xl font-bold text-slate-900">{config?.company?.name}</h2>
                  <p className="text-xs text-slate-600">{config?.company?.sector}</p>
                  {config?.company?.taxId && (
                    <p className="text-xs font-mono text-slate-600 mt-0.5">
                      {L(lang, 'VKN', 'Tax ID')}: {config.company.taxId}
                    </p>
                  )}
                </div>
              </div>
              <div className="text-right">
                <p className="text-xs font-bold uppercase tracking-widest text-slate-500">
                  {String(selected.status).toUpperCase() === 'CANCELLED'
                    ? L(lang, 'İPTAL EDİLDİ (VF11)', 'CANCELLED (VF11)')
                    : L(lang, 'TİCARİ FATURA', 'COMMERCIAL INVOICE')}
                </p>
                <p
                  className="text-xl font-mono font-bold mt-1"
                  style={{ color: 'var(--sap-brand)' }}
                >
                  {selected.invoice_no}
                </p>
                <p className="text-xs text-slate-600 mt-1">
                  {L(lang, 'Tarih', 'Date')}:{' '}
                  {formatDate(selected.issue_date || selected.created_at, lang)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  {L(lang, 'SAYIN / MÜŞTERİ', 'BILL TO')}
                </p>
                <p className="font-bold text-slate-900">{selected.customer_name || '—'}</p>
                {selected.customer_address && (
                  <p className="text-xs text-slate-600 mt-1">{selected.customer_address}</p>
                )}
                {selected.customer_tax_id && (
                  <p className="text-xs font-mono text-slate-600 mt-1">
                    {L(lang, 'VKN', 'Tax ID')}: {selected.customer_tax_id}
                  </p>
                )}
                {selected.customer_email && (
                  <p className="text-xs text-slate-600 mt-0.5">{selected.customer_email}</p>
                )}
              </div>
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-right sm:text-left">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  {L(lang, 'BELGE BİLGİLERİ', 'DOCUMENT INFO')}
                </p>
                <p className="text-xs text-slate-700">
                  <span className="font-semibold">{L(lang, 'Şirket Kodu', 'Company Code')}:</span>{' '}
                  {config?.company?.companyCode || '1000'}
                </p>
                <p className="text-xs text-slate-700 mt-1">
                  <span className="font-semibold">{L(lang, 'Para Birimi', 'Currency')}:</span>{' '}
                  {currency}
                </p>
                {selected.order_no && (
                  <p className="text-xs text-slate-700 mt-1">
                    <span className="font-semibold">{L(lang, 'Sipariş Ref', 'Order Ref')}:</span>{' '}
                    {selected.order_no}
                  </p>
                )}
                <p className="text-xs text-slate-700 mt-1">
                  <span className="font-semibold">{L(lang, 'KDV Oranı', 'VAT Rate')}:</span> %
                  {selected.vat_rate ?? vatRate}
                </p>
              </div>
            </div>

            <table className="w-full text-sm border border-slate-200 rounded-lg overflow-hidden">
              <thead className="bg-slate-100 text-slate-600 text-xs uppercase">
                <tr>
                  <th className="text-left px-4 py-2.5">{L(lang, 'Açıklama', 'Description')}</th>
                  <th className="text-right px-4 py-2.5">{L(lang, 'Miktar', 'Qty')}</th>
                  <th className="text-right px-4 py-2.5">{L(lang, 'Birim Fiyat', 'Unit Price')}</th>
                  <th className="text-right px-4 py-2.5">{L(lang, 'Tutar', 'Amount')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {items.length > 0 ? (
                  items.map((it, idx) => (
                    <tr key={idx}>
                      <td className="px-4 py-3">{it.description || it.material_name || '—'}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{it.quantity ?? 1}</td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {formatCurrency(it.unit_price ?? 0, currency, lang)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-semibold">
                        {formatCurrency(it.total ?? selected.subtotal, currency, lang)}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td className="px-4 py-3">
                      {L(lang, 'Satış Siparişi Bedeli', 'Sales Order Charge')}{' '}
                      {selected.order_no ? `(${selected.order_no})` : ''}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">1</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatCurrency(selected.subtotal, currency, lang)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-semibold">
                      {formatCurrency(selected.subtotal, currency, lang)}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>

            <div className="flex justify-end">
              <div className="w-full max-w-xs space-y-2 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>{L(lang, 'Ara Toplam', 'Subtotal')}</span>
                  <span className="tabular-nums">
                    {formatCurrency(selected.subtotal, currency, lang)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>
                    {L(lang, 'KDV', 'VAT')} (%{selected.vat_rate ?? vatRate})
                  </span>
                  <span className="tabular-nums">
                    {formatCurrency(selected.vat_amount, currency, lang)}
                  </span>
                </div>
                <div className="flex justify-between text-base font-bold pt-2 border-t-2 border-slate-900 text-slate-900">
                  <span>{L(lang, 'GENEL TOPLAM', 'GRAND TOTAL')}</span>
                  <span className="tabular-nums">
                    {formatCurrency(selected.total_amount, currency, lang)}
                  </span>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 text-center text-xs text-slate-500">
              {L(
                lang,
                `Bu belge ${config?.company?.name} ERP sistemi tarafından elektronik olarak düzenlenmiştir.`,
                `This document was electronically generated by ${config?.company?.name} ERP.`
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Transmission History Modal */}
      <Modal
        open={Boolean(txInvoice)}
        onClose={() => setTxInvoice(null)}
        size="lg"
        title={`${L(lang, 'e-Fatura Gönderim Geçmişi', 'e-Invoice Transmissions')} — ${txInvoice?.invoice_no || ''}`}
        footer={
          <button
            type="button"
            onClick={() => setTxInvoice(null)}
            className="fiori-btn-secondary px-4 py-2 text-sm cursor-pointer"
          >
            {L(lang, 'Kapat', 'Close')}
          </button>
        }
      >
        {txLoading ? (
          <p className="py-8 text-center text-sm text-[var(--sap-text-muted)]">
            {L(lang, 'Kayıtlar yükleniyor...', 'Loading transmissions...')}
          </p>
        ) : txItems.length === 0 ? (
          <p className="py-8 text-center text-sm text-[var(--sap-text-muted)]">
            {L(lang, 'Henüz gönderim kaydı yok.', 'No transmissions recorded yet.')}
          </p>
        ) : (
          <div className="space-y-2.5">
            {txItems.map((tx) => (
              <div
                key={tx.id}
                className="p-3 rounded-lg border border-[var(--sap-border)] bg-[var(--sap-surface-2)]/40 text-xs space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <StatusBadge status={tx.status} lang={lang} />
                    <span className="font-mono font-semibold">{tx.provider}</span>
                    <span className="font-mono text-[var(--sap-text-subtle)]">({tx.mode})</span>
                  </div>
                  <span className="font-mono text-[var(--sap-text-subtle)]">
                    {formatDate(tx.created_at, lang, true)}
                  </span>
                </div>
                {tx.response_message && (
                  <p className="text-[var(--sap-text-muted)]">
                    {tx.response_code ? `HTTP ${tx.response_code} · ` : ''}
                    {tx.response_message}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* VF11 Cancel Invoice Modal */}
      <Modal
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title={`VF11 — ${L(lang, 'Fatura İptali', 'Cancel Invoice')} (${cancelTarget?.invoice_no || ''})`}
        footer={
          <>
            <button
              type="button"
              onClick={() => setCancelTarget(null)}
              className="fiori-btn-secondary px-4 py-2 text-sm cursor-pointer"
            >
              {L(lang, 'Vazgeç', 'Cancel')}
            </button>
            <button
              type="button"
              disabled={cancelling}
              onClick={() => void handleCancelInvoice()}
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-[var(--sap-negative)] text-white hover:opacity-90 cursor-pointer disabled:opacity-50"
            >
              {cancelling
                ? L(lang, 'İptal ediliyor...', 'Cancelling...')
                : L(lang, 'Faturayı İptal Et', 'Confirm Cancel')}
            </button>
          </>
        }
      >
        <div className="space-y-3 text-sm">
          <p className="text-[var(--sap-text-muted)] leading-relaxed">
            {L(
              lang,
              'Bu işlem bağlı FI muhasebe belgesi (DR) için otomatik bir ters kayıt (RV) oluşturur ve kaynak satış siparişini yeniden açık duruma getirir.',
              'This action posts an offsetting FI reversal (RV) for the linked DR document and reopens the parent sales order.'
            )}
          </p>
          <div>
            <label className="fiori-label">
              {L(lang, 'İptal Gerekçesi', 'Cancellation Reason')}
            </label>
            <input
              className="fiori-input"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder={L(lang, 'Hatalı fatura tutarı vb.', 'Incorrect billing amount, etc.')}
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
