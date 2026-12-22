import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Download } from 'lucide-react';
import { api, exportToCsv } from '../../api';
import { useApp } from '../../context/AppContext';
import { formatCurrency, L, statusLabel } from '../../i18n';
import type { TrialBalanceResponse } from '../../types';
import { PageHeader } from '../../components/ui/PageHeader';

export function F01TrialBalancePage() {
  const { lang, currency, notify } = useApp();
  const currentYear = new Date().getFullYear();
  const [fiscalYear, setFiscalYear] = useState(currentYear);
  const [data, setData] = useState<TrialBalanceResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<TrialBalanceResponse>(
        `/api/fi/trial-balance?fiscal_year=${fiscalYear}`
      );
      setData(res);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Load error', 'error');
    } finally {
      setLoading(false);
    }
  }, [fiscalYear, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const items = data?.items || [];
  const totalDebit = data?.totals?.debit ?? items.reduce((s, r) => s + Number(r.debit || 0), 0);
  const totalCredit = data?.totals?.credit ?? items.reduce((s, r) => s + Number(r.credit || 0), 0);
  const isBalanced = Math.abs(totalDebit - totalCredit) < 0.005;

  const handleExport = () => {
    exportToCsv(
      `f01-trial-balance-${fiscalYear}`,
      [
        {
          label: L(lang, 'Hesap Kodu', 'Account Code'),
          value: (r: (typeof items)[number]) => r.account_code,
        },
        {
          label: L(lang, 'Hesap Adı', 'Account Name'),
          value: (r: (typeof items)[number]) => r.name,
        },
        { label: L(lang, 'Hesap Türü', 'Type'), value: (r: (typeof items)[number]) => r.type },
        { label: L(lang, 'Borç', 'Debit'), value: (r: (typeof items)[number]) => r.debit },
        { label: L(lang, 'Alacak', 'Credit'), value: (r: (typeof items)[number]) => r.credit },
        { label: L(lang, 'Bakiye', 'Balance'), value: (r: (typeof items)[number]) => r.balance },
      ],
      items
    );
  };

  const years = [currentYear - 2, currentYear - 1, currentYear, currentYear + 1];

  return (
    <div className="space-y-4">
      <PageHeader
        tcode="F.01"
        title={L(lang, 'Mizan (Trial Balance)', 'Trial Balance')}
        subtitle={L(
          lang,
          'Tekdüzen Hesap Planı bazlı mali yıl borç, alacak ve bakiye doğrulaması',
          'Fiscal year debit, credit and balance verification across chart of accounts'
        )}
        actions={
          <div className="flex items-center gap-2">
            <select
              className="fiori-input w-auto py-1.5 text-xs font-mono"
              value={fiscalYear}
              onChange={(e) => setFiscalYear(Number(e.target.value))}
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {L(lang, `Mali Yıl ${y}`, `FY ${y}`)}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleExport}
              className="fiori-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
          </div>
        }
      />

      <div className="fiori-card overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--sap-border)] bg-[var(--sap-surface-2)]/60 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-[var(--sap-text-muted)]">
            {items.length} {L(lang, 'hesap satırı', 'account rows')} ·{' '}
            {L(lang, 'Para Birimi', 'Currency')}:{' '}
            <strong className="font-mono text-[var(--sap-text)]">{currency}</strong>
          </span>
          <span
            className={`inline-flex items-center gap-1.5 font-mono font-semibold ${
              isBalanced ? 'text-[var(--sap-positive)]' : 'text-[var(--sap-negative)]'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            {isBalanced
              ? L(lang, 'Mizan Dengede (Borç = Alacak)', 'Balanced (Debit = Credit)')
              : L(lang, 'Fark Tespit Edildi', 'Out of Balance')}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="bg-[var(--sap-surface-2)]/80 border-b border-[var(--sap-border)] text-xs font-semibold uppercase tracking-wider text-[var(--sap-text-muted)]">
                <th className="px-4 py-2.5 text-left">{L(lang, 'Hesap Kodu', 'Code')}</th>
                <th className="px-4 py-2.5 text-left">{L(lang, 'Hesap Adı', 'Account Name')}</th>
                <th className="px-4 py-2.5 text-left">{L(lang, 'Tür', 'Type')}</th>
                <th className="px-4 py-2.5 text-right">{L(lang, 'Borç', 'Debit')}</th>
                <th className="px-4 py-2.5 text-right">{L(lang, 'Alacak', 'Credit')}</th>
                <th className="px-4 py-2.5 text-right">{L(lang, 'Bakiye', 'Balance')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--sap-border)]">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-[var(--sap-text-muted)]">
                    {L(lang, 'Mizan yükleniyor...', 'Loading trial balance...')}
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-[var(--sap-text-muted)]">
                    {L(
                      lang,
                      'Bu mali yıl için hareket bulunmuyor.',
                      'No postings for this fiscal year.'
                    )}
                  </td>
                </tr>
              ) : (
                items.map((row) => (
                  <tr key={row.account_code} className="hover:bg-[var(--sap-surface-2)]/60">
                    <td className="px-4 py-2.5 font-mono text-xs font-bold text-[var(--sap-brand-text)]">
                      {row.account_code}
                    </td>
                    <td className="px-4 py-2.5 font-medium">{row.name}</td>
                    <td className="px-4 py-2.5 text-xs text-[var(--sap-text-muted)]">
                      {statusLabel(row.type, lang)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {formatCurrency(row.debit, currency, lang)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                      {formatCurrency(row.credit, currency, lang)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold">
                      {formatCurrency(row.balance, currency, lang)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {items.length > 0 && (
              <tfoot>
                <tr className="bg-[var(--sap-surface-2)] border-t-2 border-[var(--sap-border-strong)] font-bold">
                  <td colSpan={3} className="px-4 py-3 text-right uppercase text-xs tracking-wider">
                    {L(lang, 'Genel Toplam', 'Grand Total')}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {formatCurrency(totalDebit, currency, lang)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {formatCurrency(totalCredit, currency, lang)}
                  </td>
                  <td
                    className={`px-4 py-3 text-right font-mono tabular-nums ${
                      isBalanced ? 'text-[var(--sap-positive)]' : 'text-[var(--sap-negative)]'
                    }`}
                  >
                    {formatCurrency(totalDebit - totalCredit, currency, lang)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
