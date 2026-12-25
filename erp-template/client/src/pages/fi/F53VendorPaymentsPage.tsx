import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CreditCard, RotateCcw } from 'lucide-react';
import { api, unwrapArray } from '../../api';
import { useApp } from '../../context/AppContext';
import { formatCurrency, formatDate, L } from '../../i18n';
import { DataTable, type ColumnDef } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';

interface OpenPayableInvoice {
  id: number;
  invoice_no: string;
  vendor_invoice_no: string;
  vendor_id: number | null;
  vendor_name: string;
  invoice_date: string;
  total_amount: number;
  paid_amount: number;
  remaining_amount: number;
  payment_status: string;
}

interface LegacyVendorBalance {
  vendor_id: number;
  vendor_code: string;
  vendor_name: string;
  legacy_open_amount: number;
  currency: string;
}

interface PaymentRow {
  id: number;
  payment_no: string;
  invoice_no: string;
  partner_name: string;
  payment_date: string;
  payment_account: string;
  amount: number;
  status: string;
  fi_document_no: string | null;
  reversal_fi_document_no: string | null;
}

type PayTarget =
  { kind: 'invoice'; row: OpenPayableInvoice } | { kind: 'legacy'; row: LegacyVendorBalance };

export function F53VendorPaymentsPage() {
  const { lang, currency, notify } = useApp();
  const [invoices, setInvoices] = useState<OpenPayableInvoice[]>([]);
  const [legacyVendors, setLegacyVendors] = useState<LegacyVendorBalance[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [target, setTarget] = useState<PayTarget | null>(null);
  const [amount, setAmount] = useState('');
  const [paymentAccount, setPaymentAccount] = useState<'102' | '100'>('102');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [reverseTarget, setReverseTarget] = useState<PaymentRow | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [reversing, setReversing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [payablesRes, payRes] = await Promise.all([
        api.get<{ invoices?: OpenPayableInvoice[]; legacyVendors?: LegacyVendorBalance[] }>(
          '/api/fi/open-payables'
        ),
        api.get('/api/fi/payments?direction=OUTGOING'),
      ]);
      setInvoices(Array.isArray(payablesRes?.invoices) ? payablesRes.invoices : []);
      setLegacyVendors(Array.isArray(payablesRes?.legacyVendors) ? payablesRes.legacyVendors : []);
      setPayments(unwrapArray<PaymentRow>(payRes));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Load error', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const openPayInvoice = (row: OpenPayableInvoice) => {
    setTarget({ kind: 'invoice', row });
    setAmount(String(row.remaining_amount));
    setPaymentAccount('102');
    setPaymentDate(new Date().toISOString().slice(0, 10));
    setReference(row.vendor_invoice_no || row.invoice_no);
    setNote('');
  };

  const openPayLegacy = (row: LegacyVendorBalance) => {
    setTarget({ kind: 'legacy', row });
    setAmount(String(row.legacy_open_amount));
    setPaymentAccount('102');
    setPaymentDate(new Date().toISOString().slice(0, 10));
    setReference(`LEGACY-${row.vendor_code}`);
    setNote('');
  };

  const handlePay = async (e: FormEvent) => {
    e.preventDefault();
    if (!target) return;
    setSubmitting(true);
    try {
      const payload =
        target.kind === 'invoice'
          ? {
              invoice_id: target.row.id,
              amount: Number(amount),
              payment_account: paymentAccount,
              payment_date: paymentDate,
              reference: reference.trim(),
              note: note.trim(),
            }
          : {
              vendor_id: target.row.vendor_id,
              amount: Number(amount),
              payment_account: paymentAccount,
              payment_date: paymentDate,
              reference: reference.trim(),
              note: note.trim(),
            };
      await api.post('/api/fi/payments/outgoing', payload);
      notify(
        L(lang, 'Tedarikçi ödemesi kaydedildi (KZ).', 'Outgoing vendor payment posted (KZ).'),
        'success'
      );
      setTarget(null);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Payment error', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReverse = async () => {
    if (!reverseTarget) return;
    setReversing(true);
    try {
      await api.post(`/api/fi/payments/${reverseTarget.id}/reverse`, {
        reason: reverseReason.trim() || undefined,
      });
      notify(
        L(
          lang,
          `${reverseTarget.payment_no} ters kayıt (RV) ile iptal edildi.`,
          `${reverseTarget.payment_no} reversed with FI RV document.`
        ),
        'success'
      );
      setReverseTarget(null);
      setReverseReason('');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Reverse error', 'error');
    } finally {
      setReversing(false);
    }
  };

  const totalOpen =
    invoices.reduce((s, r) => s + Number(r.remaining_amount || 0), 0) +
    legacyVendors.reduce((s, r) => s + Number(r.legacy_open_amount || 0), 0);

  const invoiceColumns: ColumnDef<OpenPayableInvoice>[] = [
    {
      key: 'invoice_no',
      header: L(lang, 'MIRO No', 'MIRO No'),
      render: (r) => <span className="font-mono text-xs font-bold">{r.invoice_no}</span>,
    },
    {
      key: 'vendor_invoice_no',
      header: L(lang, 'Tedarikçi Fat.', 'Vendor Inv.'),
      render: (r) => <span className="font-mono text-xs">{r.vendor_invoice_no}</span>,
    },
    {
      key: 'vendor_name',
      header: L(lang, 'Tedarikçi', 'Vendor'),
      render: (r) => <span className="font-medium">{r.vendor_name || '—'}</span>,
    },
    {
      key: 'total_amount',
      header: L(lang, 'Toplam', 'Total'),
      align: 'right',
      render: (r) => (
        <span className="font-mono tabular-nums text-xs">
          {formatCurrency(r.total_amount, currency, lang)}
        </span>
      ),
    },
    {
      key: 'paid_amount',
      header: L(lang, 'Ödenen', 'Paid'),
      align: 'right',
      render: (r) => (
        <span className="font-mono tabular-nums text-xs text-[var(--sap-text-muted)]">
          {formatCurrency(r.paid_amount, currency, lang)}
        </span>
      ),
    },
    {
      key: 'remaining_amount',
      header: L(lang, 'Kalan', 'Remaining'),
      align: 'right',
      render: (r) => (
        <span className="font-mono tabular-nums font-bold">
          {formatCurrency(r.remaining_amount, currency, lang)}
        </span>
      ),
    },
    {
      key: 'payment_status',
      header: L(lang, 'Durum', 'Status'),
      render: (r) => <StatusBadge status={r.payment_status} lang={lang} />,
    },
    {
      key: 'actions',
      header: L(lang, 'İşlem', 'Action'),
      align: 'right',
      render: (r) => (
        <button
          type="button"
          onClick={() => openPayInvoice(r)}
          className="fiori-btn-primary inline-flex items-center gap-1 px-2.5 py-1 text-xs cursor-pointer"
        >
          <CreditCard className="w-3.5 h-3.5" />
          {L(lang, 'Öde', 'Pay')}
        </button>
      ),
    },
  ];

  const legacyColumns: ColumnDef<LegacyVendorBalance>[] = [
    {
      key: 'vendor_code',
      header: L(lang, 'Satıcı Kodu', 'Vendor Code'),
      render: (r) => <span className="font-mono text-xs font-bold">{r.vendor_code}</span>,
    },
    {
      key: 'vendor_name',
      header: L(lang, 'Tedarikçi', 'Vendor'),
      render: (r) => <span className="font-medium">{r.vendor_name}</span>,
    },
    {
      key: 'legacy_open_amount',
      header: L(lang, 'Açık Eski 320', 'Open Legacy 320'),
      align: 'right',
      render: (r) => (
        <span className="font-mono tabular-nums font-bold">
          {formatCurrency(r.legacy_open_amount, currency, lang)}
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
          onClick={() => openPayLegacy(r)}
          className="fiori-btn-secondary inline-flex items-center gap-1 px-2.5 py-1 text-xs cursor-pointer"
        >
          <CreditCard className="w-3.5 h-3.5" />
          {L(lang, 'Eski 320 Öde', 'Pay Legacy 320')}
        </button>
      ),
    },
  ];

  const paymentColumns: ColumnDef<PaymentRow>[] = [
    {
      key: 'payment_no',
      header: L(lang, 'Ödeme No', 'Payment No'),
      render: (r) => <span className="font-mono text-xs font-bold">{r.payment_no}</span>,
    },
    {
      key: 'payment_date',
      header: L(lang, 'Tarih', 'Date'),
      render: (r) => <span className="text-xs">{formatDate(r.payment_date, lang)}</span>,
    },
    {
      key: 'invoice_no',
      header: L(lang, 'Fatura', 'Invoice'),
      render: (r) => (
        <span className="font-mono text-xs">
          {r.invoice_no || L(lang, 'Eski 320', 'Legacy 320')}
        </span>
      ),
    },
    {
      key: 'partner_name',
      header: L(lang, 'Tedarikçi', 'Vendor'),
      render: (r) => <span>{r.partner_name || '—'}</span>,
    },
    {
      key: 'payment_account',
      header: L(lang, 'Hesap', 'Account'),
      render: (r) => (
        <span className="font-mono text-xs">
          {r.payment_account}{' '}
          {r.payment_account === '100' ? L(lang, 'Kasa', 'Cash') : L(lang, 'Banka', 'Bank')}
        </span>
      ),
    },
    {
      key: 'amount',
      header: L(lang, 'Tutar', 'Amount'),
      align: 'right',
      render: (r) => (
        <span className="font-mono tabular-nums font-semibold">
          {formatCurrency(r.amount, currency, lang)}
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
      key: 'actions',
      header: L(lang, 'İşlem', 'Action'),
      align: 'right',
      render: (r) => (
        <button
          type="button"
          disabled={r.status === 'REVERSED'}
          onClick={() => {
            setReverseTarget(r);
            setReverseReason('');
          }}
          className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs text-[var(--sap-negative)] hover:bg-[var(--sap-negative-bg)] cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          {L(lang, 'İptal', 'Reverse')}
        </button>
      ),
    },
  ];

  const maxAmount =
    target?.kind === 'invoice'
      ? target.row.remaining_amount
      : target?.kind === 'legacy'
        ? target.row.legacy_open_amount
        : undefined;

  return (
    <div className="space-y-6">
      <PageHeader
        tcode="F-53"
        title={L(lang, 'Tedarikçi Ödemesi', 'Outgoing Vendor Payments')}
        subtitle={L(
          lang,
          'MIRO faturaları ve eski 320 satıcı borçları için tam/kısmi ödeme (320 Borç, 100/102 Alacak) ve iptal',
          'Full or partial vendor payments (Dr 320, Cr 100/102) for MIRO invoices and legacy 320 balances'
        )}
        actions={
          <div className="px-3 py-1.5 rounded border border-[var(--sap-border)] bg-[var(--sap-surface)] text-xs font-mono">
            {L(lang, 'Açık Borç:', 'Open Payables:')}{' '}
            <strong className="text-[var(--sap-brand-text)]">
              {formatCurrency(totalOpen, currency, lang)}
            </strong>
          </div>
        }
      />

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-[var(--sap-text)]">
          {L(lang, 'Açık Tedarikçi Faturaları (MIRO)', 'Open Vendor Invoices (MIRO)')}
        </h2>
        <DataTable
          data={invoices}
          columns={invoiceColumns}
          rowKey={(r) => r.id}
          lang={lang}
          loading={loading}
          exportFilename="f53-open-payables"
          searchFields={(r) => [r.invoice_no, r.vendor_invoice_no, r.vendor_name]}
        />
      </section>

      {legacyVendors.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-[var(--sap-text)]">
            {L(lang, 'Eski / Faturasız Satıcı Borçları (320)', 'Legacy Open Vendor Balances (320)')}
          </h2>
          <DataTable
            data={legacyVendors}
            columns={legacyColumns}
            rowKey={(r) => r.vendor_id}
            lang={lang}
            loading={loading}
            exportFilename="f53-legacy-payables"
            searchFields={(r) => [r.vendor_code, r.vendor_name]}
          />
        </section>
      )}

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-[var(--sap-text)]">
          {L(lang, 'Ödeme Geçmişi (KZ)', 'Outgoing Payment History (KZ)')}
        </h2>
        <DataTable
          data={payments}
          columns={paymentColumns}
          rowKey={(r) => r.id}
          lang={lang}
          loading={loading}
          exportFilename="f53-payments"
          searchFields={(r) => [r.payment_no, r.invoice_no, r.partner_name]}
        />
      </section>

      <Modal
        open={Boolean(target)}
        onClose={() => setTarget(null)}
        title={
          target?.kind === 'invoice'
            ? L(
                lang,
                `Ödeme Yap — ${target.row.invoice_no}`,
                `Post Outgoing Payment — ${target.row.invoice_no}`
              )
            : target?.kind === 'legacy'
              ? L(
                  lang,
                  `Eski 320 Ödeme — ${target.row.vendor_name}`,
                  `Pay Legacy 320 — ${target.row.vendor_name}`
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
              form="f53-pay-form"
              disabled={submitting}
              className="fiori-btn-primary px-5 py-2 text-sm cursor-pointer"
            >
              {submitting
                ? L(lang, 'Kaydediliyor...', 'Posting...')
                : L(lang, 'Ödeme Kaydet', 'Post Payment')}
            </button>
          </>
        }
      >
        {target && (
          <form id="f53-pay-form" onSubmit={handlePay} className="space-y-3">
            <div className="text-xs bg-[var(--sap-surface-2)] border border-[var(--sap-border)] rounded-lg px-3 py-2 flex justify-between">
              <span>{target.row.vendor_name}</span>
              <span className="font-mono font-bold">
                {L(lang, 'Kalan:', 'Remaining:')} {formatCurrency(maxAmount ?? 0, currency, lang)}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="fiori-label">
                  {L(lang, `Ödeme Tutarı (${currency}) *`, `Amount (${currency}) *`)}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={maxAmount}
                  required
                  className="fiori-input font-mono tabular-nums"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </div>
              <div>
                <label className="fiori-label">{L(lang, 'Ödeme Hesabı *', 'Account *')}</label>
                <select
                  className="fiori-input"
                  value={paymentAccount}
                  onChange={(e) => setPaymentAccount(e.target.value as '102' | '100')}
                >
                  <option value="102">102 — {L(lang, 'Bankalar', 'Banks')}</option>
                  <option value="100">100 — {L(lang, 'Kasa', 'Cash')}</option>
                </select>
              </div>
              <div>
                <label className="fiori-label">{L(lang, 'Ödeme Tarihi', 'Payment Date')}</label>
                <input
                  type="date"
                  className="fiori-input"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                />
              </div>
              <div>
                <label className="fiori-label">{L(lang, 'Referans / Dekont', 'Reference')}</label>
                <input
                  className="fiori-input"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                />
              </div>
            </div>
            <div>
              <label className="fiori-label">{L(lang, 'Açıklama', 'Note')}</label>
              <input
                className="fiori-input"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={Boolean(reverseTarget)}
        onClose={() => setReverseTarget(null)}
        title={
          reverseTarget
            ? L(
                lang,
                `Ödeme İptali — ${reverseTarget.payment_no}`,
                `Reverse Payment — ${reverseTarget.payment_no}`
              )
            : ''
        }
        footer={
          <>
            <button
              type="button"
              onClick={() => setReverseTarget(null)}
              className="fiori-btn-secondary px-4 py-2 text-sm cursor-pointer"
            >
              {L(lang, 'Vazgeç', 'Cancel')}
            </button>
            <button
              type="button"
              disabled={reversing}
              onClick={() => void handleReverse()}
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-[var(--sap-negative)] text-white cursor-pointer disabled:opacity-50"
            >
              {reversing
                ? L(lang, 'İptal ediliyor...', 'Reversing...')
                : L(lang, 'Ters Kayıt Oluştur', 'Reverse Payment')}
            </button>
          </>
        }
      >
        <div className="space-y-3 text-sm">
          <p className="text-[var(--sap-text-muted)]">
            {L(
              lang,
              'Bu işlem KZ belgesi için RV ters kaydı oluşturur ve tedarikçi borcunu geri açar.',
              'This posts an RV reversal for the KZ document and reopens the vendor payable.'
            )}
          </p>
          <div>
            <label className="fiori-label">{L(lang, 'İptal Nedeni', 'Reason')}</label>
            <input
              className="fiori-input"
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
