import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { api, unwrapArray } from '../../api';
import { useApp } from '../../context/AppContext';
import { formatCurrency, L } from '../../i18n';
import type { FiAccount, FiDocument, FiSummary } from '../../types';
import {
  GroupedVolumeBarChart,
  InteractiveDonutChart,
  type DonutChartItem,
} from '../../components/ui/MiniCharts';
import { PageHeader } from '../../components/ui/PageHeader';

interface DraftLine {
  id: number;
  account_code: string;
  debit: string;
  credit: string;
  text: string;
}

const makeLine = (id: number, account_code = ''): DraftLine => ({
  id,
  account_code,
  debit: '',
  credit: '',
  text: '',
});

const parseAmount = (v: string): number => {
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
};

export function FB50FinancePage() {
  const { lang, currency, navigate, notify } = useApp();
  const [accounts, setAccounts] = useState<FiAccount[]>([]);
  const [summary, setSummary] = useState<FiSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const [docType, setDocType] = useState<'SA' | 'DR' | 'KR'>('SA');
  const [postingDate, setPostingDate] = useState(new Date().toISOString().slice(0, 10));
  const [reference, setReference] = useState('');
  const [headerText, setHeaderText] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([makeLine(1, '770'), makeLine(2, '102')]);
  const [nextId, setNextId] = useState(3);
  const [saving, setSaving] = useState(false);
  const [lastPosted, setLastPosted] = useState<FiDocument | null>(null);
  const [donutMode, setDonutMode] = useState<'INCOME' | 'EXPENSE'>('EXPENSE');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [accRes, sumRes] = await Promise.all([
        api.get('/api/fi/accounts'),
        api.get<FiSummary>('/api/fi/summary').catch(() => null),
      ]);
      const accList = unwrapArray<FiAccount>(accRes);
      setAccounts(accList);
      setSummary(sumRes);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Load error', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const totals = useMemo(() => {
    let debitMinor = 0;
    let creditMinor = 0;
    let validLines = 0;
    let invalidSide = false;

    for (const l of lines) {
      const d = Math.round(parseAmount(l.debit) * 100);
      const c = Math.round(parseAmount(l.credit) * 100);
      if (d > 0 && c > 0) invalidSide = true;
      if (l.account_code && ((d > 0 && c === 0) || (c > 0 && d === 0))) {
        validLines += 1;
      }
      debitMinor += d;
      creditMinor += c;
    }

    const diffMinor = debitMinor - creditMinor;
    return {
      debit: debitMinor / 100,
      credit: creditMinor / 100,
      diff: diffMinor / 100,
      balanced: diffMinor === 0 && debitMinor > 0 && validLines >= 2 && !invalidSide,
      validLines,
      invalidSide,
    };
  }, [lines]);

  const updateLine = (id: number, patch: Partial<DraftLine>) => {
    setLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const addLine = () => {
    setLines((prev) => [...prev, makeLine(nextId, accounts[0]?.code || '')]);
    setNextId((n) => n + 1);
  };

  const removeLine = (id: number) => {
    setLines((prev) => (prev.length > 2 ? prev.filter((l) => l.id !== id) : prev));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!totals.balanced) return;
    setSaving(true);
    try {
      const payloadLines = lines
        .map((l) => {
          const debit = parseAmount(l.debit);
          const credit = parseAmount(l.credit);
          if (!l.account_code || (debit === 0 && credit === 0)) return null;
          return {
            account_code: l.account_code,
            debit,
            credit,
            text: l.text.trim() || undefined,
          };
        })
        .filter(Boolean);

      const res = await api.post<{ item?: FiDocument } & FiDocument>('/api/fi/documents', {
        doc_type: docType,
        posting_date: postingDate,
        reference: reference.trim() || undefined,
        header_text: headerText.trim() || undefined,
        lines: payloadLines,
      });

      const doc = (res && 'item' in res && res.item ? res.item : res) as FiDocument;
      setLastPosted(doc);
      setReference('');
      setHeaderText('');
      setLines([makeLine(nextId, '770'), makeLine(nextId + 1, '102')]);
      setNextId((n) => n + 2);
      notify(
        L(
          lang,
          `Muhasebe belgesi kaydedildi: ${doc.doc_no}`,
          `Accounting document posted: ${doc.doc_no}`
        ),
        'success'
      );
      void load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Post error', 'error');
    } finally {
      setSaving(false);
    }
  };

  const totalIncome = summary?.totalIncome ?? 0;
  const totalExpense = summary?.totalExpense ?? 0;
  const netBalance = summary?.netBalance ?? totalIncome - totalExpense;
  const totalVat = summary?.totalVat ?? 0;
  const monthlySeries = (summary?.monthlySeries || []).map((m) => ({
    label: m.month,
    primary: Number(m.income || 0),
    secondary: Number(m.expense || 0),
  }));

  const categoryItems: DonutChartItem[] = (summary?.byCategory || [])
    .filter((c) => {
      const t = String(c.type || '').toUpperCase();
      if (!t) return true;
      return donutMode === 'INCOME' ? t === 'INCOME' || t === 'REVENUE' : t === 'EXPENSE';
    })
    .sort(
      (a, b) =>
        Math.abs(Number(b.amount ?? b.total ?? 0)) - Math.abs(Number(a.amount ?? a.total ?? 0))
    )
    .slice(0, 6)
    .map((c, idx) => ({
      id: `${c.category}-${idx}`,
      label: c.category || L(lang, 'Diğer', 'Other'),
      value: Math.abs(Number(c.amount ?? c.total ?? 0)),
    }));

  return (
    <div className="space-y-5">
      <PageHeader
        tcode="FB50"
        title={L(lang, 'Yevmiye Kaydı (Çift Taraflı Defter)', 'Journal Entry (Double-Entry)')}
        subtitle={L(
          lang,
          'Tekdüzen Hesap Planı bazlı borç/alacak dengeli muhasebe belgesi girişi',
          'Post balanced debit/credit accounting documents using the chart of accounts'
        )}
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('FB03')}
              className="fiori-btn-secondary px-3 py-1.5 text-xs font-mono cursor-pointer"
            >
              FB03 · {L(lang, 'Belgeler', 'Documents')}
            </button>
            <button
              type="button"
              onClick={() => navigate('F.01')}
              className="fiori-btn-secondary px-3 py-1.5 text-xs font-mono cursor-pointer"
            >
              F.01 · {L(lang, 'Mizan', 'Trial Balance')}
            </button>
          </div>
        }
      />

      {/* Compact KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="fiori-card p-4">
          <p className="text-xs font-semibold text-[var(--sap-text-muted)]">
            {L(lang, 'Toplam Gelir (6xx)', 'Total Revenue (6xx)')}
          </p>
          <p className="text-xl font-bold tabular-nums text-[var(--sap-positive)] mt-1">
            {formatCurrency(totalIncome, currency, lang)}
          </p>
        </div>
        <div className="fiori-card p-4">
          <p className="text-xs font-semibold text-[var(--sap-text-muted)]">
            {L(lang, 'Toplam Gider (621/689/7xx)', 'Total Expense')}
          </p>
          <p className="text-xl font-bold tabular-nums text-[var(--sap-negative)] mt-1">
            {formatCurrency(totalExpense, currency, lang)}
          </p>
        </div>
        <div className="fiori-card p-4">
          <p className="text-xs font-semibold text-[var(--sap-text-muted)]">
            {L(lang, 'Net Sonuç', 'Net Balance')}
          </p>
          <p
            className={`text-xl font-bold tabular-nums mt-1 ${
              netBalance >= 0 ? 'text-[var(--sap-brand-text)]' : 'text-[var(--sap-negative)]'
            }`}
          >
            {formatCurrency(netBalance, currency, lang)}
          </p>
        </div>
        <div className="fiori-card p-4">
          <p className="text-xs font-semibold text-[var(--sap-text-muted)]">
            {L(lang, 'Hesaplanan KDV (391)', 'Output VAT (391)')}
          </p>
          <p className="text-xl font-bold tabular-nums text-[var(--sap-text)] mt-1">
            {formatCurrency(totalVat, currency, lang)}
          </p>
        </div>
      </div>

      {/* 2-Column Editorial Visualizations */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <InteractiveDonutChart
          title={L(lang, 'Hesap / Kategori Dağılımı', 'Account / Category Breakdown')}
          subtitle={
            donutMode === 'INCOME'
              ? L(lang, 'Gelir hesaplarının oransal dağılımı', 'Share across revenue categories')
              : L(lang, 'Gider hesaplarının oransal dağılımı', 'Share across expense categories')
          }
          centerLabel={
            donutMode === 'INCOME'
              ? L(lang, 'Toplam Gelir', 'Total Revenue')
              : L(lang, 'Toplam Gider', 'Total Expense')
          }
          items={categoryItems}
          formatValue={(v) => formatCurrency(v, currency, lang)}
          tabs={[
            { id: 'INCOME', label: L(lang, 'Gelir', 'Revenue') },
            { id: 'EXPENSE', label: L(lang, 'Gider', 'Expense') },
          ]}
          activeTab={donutMode}
          onTabChange={(id) => setDonutMode(id as 'INCOME' | 'EXPENSE')}
          emptyLabel={L(lang, 'Bu türde kayıtlı hareket yok.', 'No ledger entries for this type.')}
        />

        <GroupedVolumeBarChart
          title={L(lang, 'Aylık Gelir / Gider Hacmi', 'Monthly Revenue vs Expense')}
          subtitle={L(
            lang,
            'Zirve gelir dönemi toprak tonuyla vurgulanır',
            'Peak revenue period highlighted in terracotta'
          )}
          series={
            monthlySeries.length > 0
              ? monthlySeries
              : [
                  {
                    label: L(lang, 'Toplam', 'Total'),
                    primary: totalIncome,
                    secondary: totalExpense,
                  },
                ]
          }
          primaryLabel={L(lang, 'Gelir', 'Revenue')}
          secondaryLabel={L(lang, 'Gider', 'Expense')}
          formatValue={(v) => formatCurrency(v, currency, lang)}
          emptyLabel={L(lang, 'Grafik için veri yok.', 'No data available.')}
        />
      </div>

      {/* Confirmation Banner */}
      {lastPosted && (
        <div className="p-3.5 rounded-md border border-[var(--sap-positive)]/35 bg-[var(--sap-positive-bg)] flex flex-wrap items-center justify-between gap-2 text-sm">
          <div className="flex items-center gap-2 text-[var(--sap-positive)]">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              {L(lang, 'Belge deftere işlendi:', 'Document posted to ledger:')}{' '}
              <strong className="font-mono">{lastPosted.doc_no}</strong> ({lastPosted.doc_type})
            </span>
          </div>
          <button
            type="button"
            onClick={() => navigate('FB03')}
            className="text-xs font-semibold underline text-[var(--sap-positive)] cursor-pointer"
          >
            {L(lang, 'FB03 üzerinde görüntüle', 'Display in FB03')}
          </button>
        </div>
      )}

      {/* Double-Entry Document Form */}
      <form onSubmit={handleSubmit} className="fiori-card overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--sap-border)] bg-[var(--sap-surface-2)]/60 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">
            {L(lang, 'Belge Başlığı ve Satır Kalemleri', 'Document Header & Line Items')}
          </h2>
          <span className="font-mono text-[11px] text-[var(--sap-text-subtle)]">
            {accounts.length} {L(lang, 'aktif hesap', 'active accounts')}
          </span>
        </div>

        <div className="p-4 sm:p-5 space-y-5">
          {/* Header Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="fiori-label">{L(lang, 'Belge Türü', 'Doc Type')}</label>
              <select
                className="fiori-input font-mono"
                value={docType}
                onChange={(e) => setDocType(e.target.value as 'SA' | 'DR' | 'KR')}
              >
                <option value="SA">SA — {L(lang, 'Genel Yevmiye', 'G/L Document')}</option>
                <option value="DR">DR — {L(lang, 'Müşteri Faturası', 'Customer Invoice')}</option>
                <option value="KR">KR — {L(lang, 'Satıcı Faturası', 'Vendor Invoice')}</option>
              </select>
            </div>
            <div>
              <label className="fiori-label">{L(lang, 'Kayıt Tarihi', 'Posting Date')}</label>
              <input
                type="date"
                required
                className="fiori-input font-mono"
                value={postingDate}
                onChange={(e) => setPostingDate(e.target.value)}
              />
            </div>
            <div>
              <label className="fiori-label">{L(lang, 'Referans', 'Reference')}</label>
              <input
                className="fiori-input font-mono"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="REF-2026-001"
              />
            </div>
            <div>
              <label className="fiori-label">{L(lang, 'Başlık Metni', 'Header Text')}</label>
              <input
                className="fiori-input"
                value={headerText}
                onChange={(e) => setHeaderText(e.target.value)}
                placeholder={L(lang, 'Kısa açıklama', 'Short description')}
              />
            </div>
          </div>

          {/* Line Grid */}
          <div className="border border-[var(--sap-border)] rounded overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="bg-[var(--sap-surface-2)]/80 border-b border-[var(--sap-border)] text-xs font-semibold uppercase text-[var(--sap-text-muted)]">
                    <th className="px-3 py-2 text-left w-10">#</th>
                    <th className="px-3 py-2 text-left min-w-[240px]">
                      {L(lang, 'Hesap (TDHP)', 'Account')}
                    </th>
                    <th className="px-3 py-2 text-right w-36">
                      {L(lang, 'Borç (Debit)', 'Debit')}
                    </th>
                    <th className="px-3 py-2 text-right w-36">
                      {L(lang, 'Alacak (Credit)', 'Credit')}
                    </th>
                    <th className="px-3 py-2 text-left min-w-[180px]">
                      {L(lang, 'Satır Metni', 'Line Text')}
                    </th>
                    <th className="px-3 py-2 w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--sap-border)]">
                  {lines.map((line, idx) => (
                    <tr key={line.id}>
                      <td className="px-3 py-2 font-mono text-xs text-[var(--sap-text-subtle)]">
                        {idx + 1}
                      </td>
                      <td className="px-3 py-2">
                        <select
                          className="fiori-input py-1.5 text-xs font-mono"
                          value={line.account_code}
                          onChange={(e) => updateLine(line.id, { account_code: e.target.value })}
                          disabled={loading && accounts.length === 0}
                        >
                          <option value="">{L(lang, 'Hesap seçin...', 'Select account...')}</option>
                          {accounts.map((acc) => (
                            <option key={acc.code} value={acc.code}>
                              {acc.code} — {acc.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="0.00"
                          className="fiori-input py-1.5 text-xs text-right tabular-nums font-mono"
                          value={line.debit}
                          onChange={(e) =>
                            updateLine(line.id, {
                              debit: e.target.value,
                              credit:
                                e.target.value && Number(e.target.value) > 0 ? '' : line.credit,
                            })
                          }
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="0.00"
                          className="fiori-input py-1.5 text-xs text-right tabular-nums font-mono"
                          value={line.credit}
                          onChange={(e) =>
                            updateLine(line.id, {
                              credit: e.target.value,
                              debit: e.target.value && Number(e.target.value) > 0 ? '' : line.debit,
                            })
                          }
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          className="fiori-input py-1.5 text-xs"
                          value={line.text}
                          onChange={(e) => updateLine(line.id, { text: e.target.value })}
                          placeholder={L(lang, 'Açıklama', 'Text')}
                        />
                      </td>
                      <td className="px-2 py-2 text-center">
                        <button
                          type="button"
                          disabled={lines.length <= 2}
                          onClick={() => removeLine(line.id)}
                          className="p-1 rounded text-[var(--sap-text-muted)] hover:bg-[var(--sap-negative-bg)] hover:text-[var(--sap-negative)] disabled:opacity-30 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="px-3 py-2 bg-[var(--sap-surface-2)]/50 border-t border-[var(--sap-border)]">
              <button
                type="button"
                onClick={addLine}
                className="text-xs font-semibold text-[var(--sap-brand-text)] inline-flex items-center gap-1 hover:underline cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                {L(lang, 'Satır Ekle', 'Add Line')}
              </button>
            </div>
          </div>

          {/* Live Debit / Credit / Difference Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 p-3.5 rounded border border-[var(--sap-border)] bg-[var(--sap-surface-2)]/60">
            <div className="flex flex-wrap items-center gap-5 text-sm">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--sap-text-subtle)] block">
                  {L(lang, 'Σ Borç', 'Σ Debit')}
                </span>
                <span className="font-mono font-bold tabular-nums">
                  {formatCurrency(totals.debit, currency, lang)}
                </span>
              </div>
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--sap-text-subtle)] block">
                  {L(lang, 'Σ Alacak', 'Σ Credit')}
                </span>
                <span className="font-mono font-bold tabular-nums">
                  {formatCurrency(totals.credit, currency, lang)}
                </span>
              </div>
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--sap-text-subtle)] block">
                  {L(lang, 'Fark', 'Balance')}
                </span>
                <span
                  className={`font-mono font-bold tabular-nums ${
                    totals.balanced ? 'text-[var(--sap-positive)]' : 'text-[var(--sap-negative)]'
                  }`}
                >
                  {formatCurrency(totals.diff, currency, lang)}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {totals.invalidSide && (
                <span className="text-xs text-[var(--sap-negative)]">
                  {L(
                    lang,
                    'Her satırda yalnız borç veya alacak girilmelidir.',
                    'Each line must have only debit or credit.'
                  )}
                </span>
              )}
              <button
                type="submit"
                disabled={!totals.balanced || saving}
                className="fiori-btn-primary px-5 py-2 text-sm cursor-pointer"
              >
                {saving
                  ? L(lang, 'Kaydediliyor...', 'Posting...')
                  : L(lang, 'Belgeyi Kaydet', 'Post Document')}
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
