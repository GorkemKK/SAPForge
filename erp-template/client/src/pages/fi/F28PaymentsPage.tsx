import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Banknote, RotateCcw } from 'lucide-react';
import { api, unwrapArray } from '../../api';
import { useApp } from '../../context/AppContext';
import { formatCurrency, formatDate, L } from '../../i18n';
import { DataTable, type ColumnDef } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';

interface OpenReceivable {
  id: number;
  invoice_no: string;
  order_no: string;
  customer_id: number | null;
  customer_name: string;
  issue_date: string;
  currency: string;
  total_amount: number;
  paid_amount: number;
  remaining_amount: number;
  payment_status: string;
}

interface PaymentRow {
  id: number;
  payment_no: string;
  direction: string;
  invoice_id: number | null;
  invoice_no: string;
  partner_name: string;
  payment_date: string;
  payment_account: string;
  amount: number;
  currency: string;
  reference: string;
  note: string;
  status: string;
  fi_document_no: string | null;
  reversal_fi_document_no: string | null;
  reverse_reason: string;
}

export function F28PaymentsPage() {
  const { lang, currency, notify } = useApp();
  const [receivables, setReceivables] = useState<OpenReceivable[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [collectTarget, setCollectTarget] = useState<OpenReceivable | null>(null);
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
      const [recRes, payRes] = await Promise.all([
        api.get('/api/fi/open-receivables'),
        api.get('/api/fi/payments?direction=INCOMING'),
      ]);
      setReceivables(unwrapArray<OpenReceivable>(recRes));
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

  const openCollect = (row: OpenReceivable) => {
    setCollectTarget(row);
    setAmount(String(row.remaining_amount));
    setPaymentAccount('102');
    setPaymentDate(new Date().toISOString().slice(0, 10));
    setReference(row.invoice_no);
    setNote('');
  };

  const handleCollect = async (e: FormEvent) => {
    e.preventDefault();
    if (!collectTarget) return;
    setSubmitting(true);
    try {
      await api.post('/api/fi/payments/incoming', {
        invoice_id: collectTarget.id,
        amount: Number(amount),
        payment_account: paymentAccount,
        payment_date: paymentDate,
        reference: reference.trim(),
        note: note.trim(),
      });
      notify(
        L(
          lang,
          `${collectTarget.invoice_no} için tahsilat kaydedildi (DZ).`,
          `Incoming payment posted (DZ) for ${collectTarget.invoice_no}.`
        ),
        'success'
      );
      setCollectTarget(null);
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

  const totalOpen = receivables.reduce((s, r) => s + Number(r.remaining_amount || 0), 0);

  const openColumns: ColumnDef<OpenReceivable>[] = [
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
      render: (r) => <span className="font-medium">{r.customer_name}</span>,
    },
    {
      key: 'issue_date',
      header: L(lang, 'Fatura Tarihi', 'Issue Date'),
      render: (r) => <span className="text-xs">{formatDate(r.issue_date, lang)}</span>,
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
      header: L(lang, 'Tahsil Edilen', 'Paid'),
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
          onClick={() => openCollect(r)}
          className="fiori-btn-primary inline-flex items-center gap-1 px-2.5 py-1 text-xs cursor-pointer"
        >
          <Banknote className="w-3.5 h-3.5" />
          {L(lang, 'Tahsil Et', 'Collect')}
        </button>
      ),
    },
  ];

  const paymentColumns: ColumnDef<PaymentRow>[] = [
    {
      key: 'payment_no',
      header: L(lang, 'Tahsilat No', 'Payment No'),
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
      render: (r) => <span className="font-mono text-xs">{r.invoice_no}</span>,
    },
    {
      key: 'partner_name',
      header: L(lang, 'Müşteri', 'Customer'),
      render: (r) => <span>{r.partner_name}</span>,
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
          {r.fi_document_no || '-'}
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
          title={L(lang, 'Tahsilatı Ters Kayıtla İptal Et', 'Reverse Payment')}
        >
          <RotateCcw className="w-3.5 h-3.5" />
          {L(lang, 'İptal', 'Reverse')}
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        tcode="F-28"
        title={L(lang, 'Müşteri Tahsilatı', 'Incoming Customer Payments')}
        subtitle={L(
          lang,
          'Açık müşteri faturalarından tam veya kısmi tahsilat (100/102 Borç, 120 Alacak) ve ters kayıt iptali',
          'Full or partial customer receipts (Dr 100/102, Cr 120) and payment reversals'
        )}
        actions={
          <div className="px-3 py-1.5 rounded border border-[var(--sap-border)] bg-[var(--sap-surface)] text-xs font-mono">
            {L(lang, 'Açık Alacak:', 'Open Receivables:')}{' '}
            <strong className="text-[var(--sap-brand-text)]">
              {formatCurrency(totalOpen, currency, lang)}
            </strong>
          </div>
        }
      />

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-[var(--sap-text)]">
          {L(lang, 'Açık Müşteri Faturaları', 'Open Customer Invoices')}
        </h2>
        <DataTable
          data={receivables}
          columns={openColumns}
          rowKey={(r) => r.id}
          lang={lang}
          loading={loading}
          exportFilename="f28-open-receivables"
          searchFields={(r) => [r.invoice_no, r.customer_name, r.order_no]}
        />
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-[var(--sap-text)]">
          {L(lang, 'Tahsilat Geçmişi (DZ)', 'Payment History (DZ)')}
        </h2>
        <DataTable
          data={payments}
          columns={paymentColumns}
          rowKey={(r) => r.id}
          lang={lang}
          loading={loading}
          exportFilename="f28-payments"
          searchFields={(r) => [r.payment_no, r.invoice_no, r.partner_name, r.reference]}
        />
      </section>

      <Modal
        open={Boolean(collectTarget)}
        onClose={() => setCollectTarget(null)}
        title={
          collectTarget
            ? L(
                lang,
                `Tahsilat Al — ${collectTarget.invoice_no}`,
                `Post Incoming Payment — ${collectTarget.invoice_no}`
              )
            : ''
        }
        footer={
          <>
            <button
              type="button"
              onClick={() => setCollectTarget(null)}
              className="fiori-btn-secondary px-4 py-2 text-sm cursor-pointer"
            >
              {L(lang, 'Vazgeç', 'Cancel')}
            </button>
            <button
              type="submit"
              form="f28-collect-form"
              disabled={submitting}
              className="fiori-btn-primary px-5 py-2 text-sm cursor-pointer"
            >
              {submitting
                ? L(lang, 'Kaydediliyor...', 'Posting...')
                : L(lang, 'Tahsilat Kaydet', 'Post Payment')}
            </button>
          </>
        }
      >
        {collectTarget && (
          <form id="f28-collect-form" onSubmit={handleCollect} className="space-y-3">
            <div className="text-xs bg-[var(--sap-surface-2)] border border-[var(--sap-border)] rounded-lg px-3 py-2 flex justify-between">
              <span>{collectTarget.customer_name}</span>
              <span className="font-mono font-bold">
                {L(lang, 'Kalan:', 'Remaining:')}{' '}
                {formatCurrency(collectTarget.remaining_amount, currency, lang)}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="fiori-label">
                  {L(lang, `Tahsilat Tutarı (${currency}) *`, `Amount (${currency}) *`)}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={collectTarget.remaining_amount}
                  required
                  className="fiori-input font-mono tabular-nums"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </div>
              <div>
                <label className="fiori-label">{L(lang, 'Tahsilat Hesabı *', 'Account *')}</label>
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
                <label className="fiori-label">{L(lang, 'Tahsilat Tarihi', 'Payment Date')}</label>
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
                `Tahsilat İptali — ${reverseTarget.payment_no}`,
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
              'Bu işlem bağlı FI (DZ) belgesi için RV ters kaydı oluşturur ve faturanın açık tutarını geri artırır.',
              'This posts an RV reversal for the linked DZ document and restores the invoice open balance.'
            )}
          </p>
          <div>
            <label className="fiori-label">{L(lang, 'İptal Nedeni', 'Reason')}</label>
            <input
              className="fiori-input"
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              placeholder={L(lang, 'Hatalı tahsilat kaydı', 'Entered in error')}
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
