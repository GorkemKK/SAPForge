import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { FilePlus2, RotateCcw } from 'lucide-react';
import { api, unwrapArray } from '../../api';
import { useApp } from '../../context/AppContext';
import { formatCurrency, formatDate, formatNumber, L } from '../../i18n';
import { DataTable, type ColumnDef } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';

interface OpenGrItem {
  mat_doc_item_id: number;
  mat_doc_id: number;
  mat_doc_no: string;
  posting_date: string;
  material_id: number;
  material_code: string;
  material_name: string;
  unit: string;
  gr_qty: number;
  invoiced_qty: number;
  open_qty: number;
  open_gr_amount: number;
  gr_unit_price: number;
  po_no: string;
  vendor_id: number | null;
  vendor_name: string;
}

interface VendorInvoiceRow {
  id: number;
  invoice_no: string;
  vendor_invoice_no: string;
  vendor_name: string;
  invoice_date: string;
  subtotal: number;
  vat_rate: number;
  vat_amount: number;
  total_amount: number;
  paid_amount: number;
  remaining_amount: number;
  status: string;
  payment_status: string;
  fi_document_no: string | null;
  reversal_fi_document_no: string | null;
}

export function MIROVendorInvoicesPage() {
  const { lang, currency, vatRate, notify } = useApp();
  const [openItems, setOpenItems] = useState<OpenGrItem[]>([]);
  const [invoices, setInvoices] = useState<VendorInvoiceRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [target, setTarget] = useState<OpenGrItem | null>(null);
  const [vendorInvoiceNo, setVendorInvoiceNo] = useState('');
  const [vendorName, setVendorName] = useState('');
  const [qty, setQty] = useState('');
  const [unitPrice, setUnitPrice] = useState('');
  const [vat, setVat] = useState(String(vatRate ?? 20));
  const [invoiceDate, setInvoiceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [submitting, setSubmitting] = useState(false);

  const [cancelTarget, setCancelTarget] = useState<VendorInvoiceRow | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [grRes, invRes] = await Promise.all([
        api.get('/api/mm/open-gr-items'),
        api.get('/api/mm/vendor-invoices'),
      ]);
      setOpenItems(unwrapArray<OpenGrItem>(grRes));
      setInvoices(unwrapArray<VendorInvoiceRow>(invRes));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Load error', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const openModal = (item: OpenGrItem) => {
    setTarget(item);
    setVendorInvoiceNo('');
    setVendorName(item.vendor_name || '');
    setQty(String(item.open_qty));
    setUnitPrice(String(item.gr_unit_price));
    setVat(String(vatRate ?? 20));
    setInvoiceDate(new Date().toISOString().slice(0, 10));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!target) return;
    setSubmitting(true);
    try {
      await api.post('/api/mm/vendor-invoices', {
        vendor_invoice_no: vendorInvoiceNo.trim(),
        vendor_id: target.vendor_id,
        vendor_name: vendorName.trim(),
        invoice_date: invoiceDate,
        vat_rate: Number(vat),
        items: [
          {
            mat_doc_item_id: target.mat_doc_item_id,
            quantity: Number(qty),
            unit_price: Number(unitPrice),
          },
        ],
      });
      notify(
        L(
          lang,
          `${vendorInvoiceNo.trim()} tedarikçi faturası kaydedildi (KR).`,
          `Vendor invoice ${vendorInvoiceNo.trim()} posted (KR).`
        ),
        'success'
      );
      setTarget(null);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Invoice error', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      await api.post(`/api/mm/vendor-invoices/${cancelTarget.id}/cancel`, {
        reason: cancelReason.trim() || undefined,
      });
      notify(
        L(
          lang,
          `${cancelTarget.invoice_no} MR8M ile iptal edildi.`,
          `${cancelTarget.invoice_no} cancelled via MR8M.`
        ),
        'success'
      );
      setCancelTarget(null);
      setCancelReason('');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Cancel error', 'error');
    } finally {
      setCancelling(false);
    }
  };

  const grColumns: ColumnDef<OpenGrItem>[] = [
    {
      key: 'mat_doc_no',
      header: L(lang, 'Mal Kabul Belge', 'GR Doc'),
      render: (r) => <span className="font-mono text-xs font-bold">{r.mat_doc_no}</span>,
    },
    {
      key: 'material_code',
      header: L(lang, 'Malzeme', 'Material'),
      render: (r) => (
        <div>
          <span className="font-mono text-xs font-semibold mr-1.5">{r.material_code}</span>
          <span className="text-xs text-[var(--sap-text-muted)]">{r.material_name}</span>
        </div>
      ),
    },
    {
      key: 'vendor_name',
      header: L(lang, 'Tedarikçi / PO', 'Vendor / PO'),
      render: (r) => (
        <div className="text-xs">
          <div>{r.vendor_name || '—'}</div>
          {r.po_no && (
            <div className="font-mono text-[10px] text-[var(--sap-text-subtle)]">{r.po_no}</div>
          )}
        </div>
      ),
    },
    {
      key: 'open_qty',
      header: L(lang, 'Açık Miktar', 'Open Qty'),
      align: 'right',
      render: (r) => (
        <span className="font-mono tabular-nums font-bold">
          {formatNumber(r.open_qty, lang)}{' '}
          <span className="text-[10px] font-normal text-[var(--sap-text-subtle)]">{r.unit}</span>
        </span>
      ),
    },
    {
      key: 'gr_unit_price',
      header: L(lang, 'GR Birim Fiyat', 'GR Unit Price'),
      align: 'right',
      render: (r) => (
        <span className="font-mono tabular-nums text-xs">
          {formatCurrency(r.gr_unit_price, currency, lang)}
        </span>
      ),
    },
    {
      key: 'open_gr_amount',
      header: L(lang, 'Açık GR/IR (329)', 'Open GR/IR (329)'),
      align: 'right',
      render: (r) => (
        <span className="font-mono tabular-nums font-semibold">
          {formatCurrency(r.open_gr_amount, currency, lang)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: L(lang, 'İşlem', 'Action'),
      align: 'right',
      render: (r) => (
        <button
          type="button"
          onClick={() => openModal(r)}
          className="fiori-btn-primary inline-flex items-center gap-1 px-2.5 py-1 text-xs cursor-pointer"
        >
          <FilePlus2 className="w-3.5 h-3.5" />
          {L(lang, 'Faturala', 'Invoice')}
        </button>
      ),
    },
  ];

  const invColumns: ColumnDef<VendorInvoiceRow>[] = [
    {
      key: 'invoice_no',
      header: L(lang, 'MIRO No', 'MIRO No'),
      render: (r) => <span className="font-mono text-xs font-bold">{r.invoice_no}</span>,
    },
    {
      key: 'vendor_invoice_no',
      header: L(lang, 'Tedarikçi Fatura No', 'Vendor Inv No'),
      render: (r) => <span className="font-mono text-xs">{r.vendor_invoice_no}</span>,
    },
    {
      key: 'vendor_name',
      header: L(lang, 'Tedarikçi', 'Vendor'),
      render: (r) => <span>{r.vendor_name || '—'}</span>,
    },
    {
      key: 'invoice_date',
      header: L(lang, 'Tarih', 'Date'),
      render: (r) => <span className="text-xs">{formatDate(r.invoice_date, lang)}</span>,
    },
    {
      key: 'total_amount',
      header: L(lang, 'Brüt Toplam', 'Gross Total'),
      align: 'right',
      render: (r) => (
        <span className="font-mono tabular-nums font-semibold">
          {formatCurrency(r.total_amount, currency, lang)}
        </span>
      ),
    },
    {
      key: 'fi_document_no',
      header: L(lang, 'FI Belge', 'FI Doc'),
      render: (r) => (
        <span className="font-mono text-xs text-[var(--sap-text-muted)]">
          {r.fi_document_no || '—'}
          {r.reversal_fi_document_no ? ` / RV ${r.reversal_fi_document_no}` : ''}
        </span>
      ),
    },
    {
      key: 'status',
      header: L(lang, 'Durum', 'Status'),
      render: (r) => <StatusBadge status={r.status} lang={lang} />,
    },
    {
      key: 'payment_status',
      header: L(lang, 'Ödeme', 'Payment'),
      render: (r) => (
        <div className="flex flex-col items-start gap-0.5">
          <StatusBadge status={r.payment_status || 'OPEN'} lang={lang} />
          {r.status === 'POSTED' && Number(r.remaining_amount ?? 0) > 0 && (
            <span className="font-mono text-[10px] text-[var(--sap-text-muted)] tabular-nums">
              {L(lang, 'Kalan:', 'Rem:')} {formatCurrency(r.remaining_amount, currency, lang)}
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      header: L(lang, 'İşlem', 'Action'),
      align: 'right',
      render: (r) => (
        <button
          type="button"
          disabled={r.status === 'CANCELLED'}
          onClick={() => {
            setCancelTarget(r);
            setCancelReason('');
          }}
          className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs text-[var(--sap-negative)] hover:bg-[var(--sap-negative-bg)] cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
          title={L(lang, 'Faturayı MR8M ile İptal Et', 'Cancel Invoice (MR8M)')}
        >
          <RotateCcw className="w-3.5 h-3.5" />
          MR8M
        </button>
      ),
    },
  ];

  const variancePreview =
    target && Number(qty) > 0 && Number(unitPrice) >= 0
      ? (Number(unitPrice) - target.gr_unit_price) * Number(qty)
      : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        tcode="MIRO"
        title={L(lang, 'Tedarikçi Faturaları (GR/IR)', 'Vendor Invoices (MIRO)')}
        subtitle={L(
          lang,
          'Mal kabul (329 GR/IR) satırlarını tedarikçi faturasıyla (KR) eşleştirin ve MR8M ile iptal edin',
          'Match open goods receipt lines (329 GR/IR) to vendor invoices (KR) and reverse via MR8M'
        )}
      />

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-[var(--sap-text)]">
          {L(lang, 'Faturalanmamış Mal Kabuller (329)', 'Open Goods Receipts (329)')}
        </h2>
        <DataTable
          data={openItems}
          columns={grColumns}
          rowKey={(r) => r.mat_doc_item_id}
          lang={lang}
          loading={loading}
          exportFilename="miro-open-gr"
          searchFields={(r) => [r.mat_doc_no, r.material_code, r.vendor_name, r.po_no]}
        />
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-[var(--sap-text)]">
          {L(lang, 'Kayıtlı Tedarikçi Faturaları (KR)', 'Posted Vendor Invoices (KR)')}
        </h2>
        <DataTable
          data={invoices}
          columns={invColumns}
          rowKey={(r) => r.id}
          lang={lang}
          loading={loading}
          exportFilename="miro-vendor-invoices"
          searchFields={(r) => [r.invoice_no, r.vendor_invoice_no, r.vendor_name]}
        />
      </section>

      <Modal
        open={Boolean(target)}
        onClose={() => setTarget(null)}
        title={
          target
            ? L(
                lang,
                `Tedarikçi Faturası — ${target.mat_doc_no}`,
                `Vendor Invoice — ${target.mat_doc_no}`
              )
            : ''
        }
        footer={
          <>
            <button
              type="button"
              onClick={() => setTarget(null)}
              className="fiori-btn-secondary px-4 py-2 text-sm cursor-pointer"
            >
              {L(lang, 'Vazgeç', 'Cancel')}
            </button>
            <button
              type="submit"
              form="miro-form"
              disabled={submitting}
              className="fiori-btn-primary px-5 py-2 text-sm cursor-pointer"
            >
              {submitting
                ? L(lang, 'Kaydediliyor...', 'Posting...')
                : L(lang, 'Faturayı Kaydet', 'Post Invoice')}
            </button>
          </>
        }
      >
        {target && (
          <form id="miro-form" onSubmit={handleSubmit} className="space-y-3">
            <div className="text-xs bg-[var(--sap-surface-2)] border border-[var(--sap-border)] rounded-lg px-3 py-2 flex justify-between">
              <span>
                {target.material_code} — {target.material_name}
              </span>
              <span className="font-mono font-semibold">
                {L(lang, 'Açık:', 'Open:')} {formatNumber(target.open_qty, lang)} {target.unit}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="fiori-label">
                  {L(lang, 'Tedarikçi Fatura No *', 'Vendor Invoice No *')}
                </label>
                <input
                  className="fiori-input font-mono"
                  required
                  value={vendorInvoiceNo}
                  onChange={(e) => setVendorInvoiceNo(e.target.value)}
                  placeholder="GIB2026000000123"
                />
              </div>
              <div>
                <label className="fiori-label">{L(lang, 'Tedarikçi', 'Vendor')}</label>
                <input
                  className="fiori-input"
                  value={vendorName}
                  onChange={(e) => setVendorName(e.target.value)}
                />
              </div>
              <div>
                <label className="fiori-label">{L(lang, 'Fatura Miktarı *', 'Quantity *')}</label>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  max={target.open_qty}
                  required
                  className="fiori-input font-mono tabular-nums"
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                />
              </div>
              <div>
                <label className="fiori-label">
                  {L(lang, `Birim Fiyat (${currency}) *`, `Unit Price (${currency}) *`)}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  className="fiori-input font-mono tabular-nums"
                  value={unitPrice}
                  onChange={(e) => setUnitPrice(e.target.value)}
                />
              </div>
              <div>
                <label className="fiori-label">{L(lang, 'KDV Oranı (%)', 'VAT Rate (%)')}</label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  max="100"
                  className="fiori-input font-mono tabular-nums"
                  value={vat}
                  onChange={(e) => setVat(e.target.value)}
                />
              </div>
              <div>
                <label className="fiori-label">{L(lang, 'Fatura Tarihi', 'Invoice Date')}</label>
                <input
                  type="date"
                  className="fiori-input"
                  value={invoiceDate}
                  onChange={(e) => setInvoiceDate(e.target.value)}
                />
              </div>
            </div>
            {Math.abs(variancePreview) > 0.005 && (
              <p className="text-xs px-3 py-2 rounded border border-amber-500/40 bg-amber-500/10 font-mono">
                {L(lang, 'Fiyat Farkı:', 'Price Variance:')}{' '}
                {formatCurrency(variancePreview, currency, lang)}{' '}
                {L(
                  lang,
                  '(stokta kalan 153, satılan kısım 621/649)',
                  '(in-stock portion to 153, sold portion to 621/649)'
                )}
              </p>
            )}
          </form>
        )}
      </Modal>

      <Modal
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title={
          cancelTarget
            ? L(
                lang,
                `MR8M İptal — ${cancelTarget.invoice_no}`,
                `MR8M Cancel — ${cancelTarget.invoice_no}`
              )
            : ''
        }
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
              onClick={() => void handleCancel()}
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-[var(--sap-negative)] text-white cursor-pointer disabled:opacity-50"
            >
              {cancelling
                ? L(lang, 'İptal ediliyor...', 'Cancelling...')
                : L(lang, 'İptal Et (MR8M)', 'Cancel (MR8M)')}
            </button>
          </>
        }
      >
        <div className="space-y-3 text-sm">
          <p className="text-[var(--sap-text-muted)]">
            {L(
              lang,
              'Bu işlem KR belgesini RV ile ters çevirir, GR/IR (329) bakiyesini tekrar açar ve stoka dönemeyen fiyat farkını 621/649 hesabına yazar.',
              'This reverses the KR document with RV, reopens GR/IR (329), and posts any non-stock variance to 621/649.'
            )}
          </p>
          <div>
            <label className="fiori-label">{L(lang, 'İptal Nedeni', 'Reason')}</label>
            <input
              className="fiori-input"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
