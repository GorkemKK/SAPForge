import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { api, unwrapArray } from '../../api';
import { useApp } from '../../context/AppContext';
import { formatCurrency, formatNumber, L } from '../../i18n';
import type { StockOverviewRow } from '../../types';
import { DataTable, type ColumnDef } from '../../components/ui/DataTable';
import { PageHeader } from '../../components/ui/PageHeader';

interface ReconciliationReport {
  is_reconciled: boolean;
  total_stock_value: number;
  ledger_inventory_value: number;
  difference: number;
  difference_minor: number;
  material_anomalies: Array<{ code: string; issues: string[] }>;
}

export function MMBEStockOverviewPage() {
  const { lang, currency, notify } = useApp();
  const [rows, setRows] = useState<StockOverviewRow[]>([]);
  const [recon, setRecon] = useState<ReconciliationReport | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [stockRes, reconRes] = await Promise.all([
        api.get('/api/mm/stock-overview'),
        api.get('/api/mm/reconciliation').catch(() => null),
      ]);
      setRows(unwrapArray<StockOverviewRow>(stockRes));
      if (reconRes && typeof reconRes === 'object' && 'is_reconciled' in reconRes) {
        setRecon(reconRes as ReconciliationReport);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Load error', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const locationCodes = useMemo(() => {
    const set = new Set<string>(['0001', '0002', '0003']);
    for (const r of rows) {
      for (const l of r.locations || []) {
        if (l.storage_location) set.add(l.storage_location);
      }
    }
    return Array.from(set).sort();
  }, [rows]);

  const totalValue = rows.reduce((s, r) => s + Number(r.total_value || 0), 0);

  const columns: ColumnDef<StockOverviewRow>[] = [
    {
      key: 'code',
      header: L(lang, 'Malzeme Kodu', 'Code'),
      render: (r) => (
        <span className="font-mono text-xs font-bold text-[var(--sap-brand-text)]">{r.code}</span>
      ),
    },
    {
      key: 'name',
      header: L(lang, 'Malzeme Adı', 'Name'),
      render: (r) => <span className="font-medium">{r.name}</span>,
    },
    {
      key: 'map',
      header: L(lang, 'HOF (MAP)', 'MAP'),
      align: 'right',
      sortValue: (r) => Number(r.map ?? r.unit_price ?? 0),
      render: (r) => (
        <span className="font-mono tabular-nums text-xs">
          {formatCurrency(r.map ?? r.unit_price ?? 0, currency, lang)}
        </span>
      ),
    },
    ...locationCodes.map((loc) => ({
      key: `loc_${loc}`,
      header: `${L(lang, 'Depo', 'SLoc')} ${loc}`,
      align: 'right' as const,
      sortValue: (r: StockOverviewRow) =>
        Number((r.locations || []).find((l) => l.storage_location === loc)?.quantity || 0),
      render: (r: StockOverviewRow) => {
        const q = Number(
          (r.locations || []).find((l) => l.storage_location === loc)?.quantity || 0
        );
        return (
          <span
            className={`font-mono tabular-nums text-xs ${
              q > 0 ? 'text-[var(--sap-text)] font-medium' : 'text-[var(--sap-text-subtle)]'
            }`}
          >
            {formatNumber(q, lang)}
          </span>
        );
      },
    })),
    {
      key: 'total_qty',
      header: L(lang, 'Toplam Miktar', 'Total Qty'),
      align: 'right',
      sortValue: (r) => Number(r.total_qty || 0),
      render: (r) => (
        <span className="font-mono tabular-nums font-bold">
          {formatNumber(r.total_qty, lang)}{' '}
          <span className="text-[11px] font-normal text-[var(--sap-text-subtle)]">{r.unit}</span>
        </span>
      ),
    },
    {
      key: 'total_value',
      header: L(lang, 'Toplam Değer', 'Total Value'),
      align: 'right',
      sortValue: (r) => Number(r.total_value || 0),
      render: (r) => (
        <span className="font-mono tabular-nums font-semibold">
          {formatCurrency(r.total_value, currency, lang)}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        tcode="MMBE"
        title={L(lang, 'Stok Genel Görünüm', 'Stock Overview')}
        subtitle={L(
          lang,
          'Depo yeri bazlı stok miktarları, hareketli ortalama fiyat (MAP) ve toplam envanter değeri',
          'Storage location stock quantities, moving average price (MAP) and total valuation'
        )}
        actions={
          <div className="px-3 py-1.5 rounded border border-[var(--sap-border)] bg-[var(--sap-surface)] text-xs font-mono">
            {L(lang, 'Toplam Değer:', 'Total Value:')}{' '}
            <strong className="text-[var(--sap-brand-text)]">
              {formatCurrency(totalValue, currency, lang)}
            </strong>
          </div>
        }
      />

      {recon &&
        (recon.is_reconciled ? (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-lg border border-[var(--sap-positive)]/30 bg-[var(--sap-positive-bg)] text-xs text-[var(--sap-positive)]">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <CheckCircle2 className="w-4 h-4" />
              {L(
                lang,
                'Envanter–Defter Uzlaştırması Tam (150 + 153 = MMBE)',
                'Inventory–Ledger Reconciled (150 + 153 = MMBE)'
              )}
            </span>
            <span className="font-mono tabular-nums">
              {L(lang, 'Defter:', 'Ledger:')}{' '}
              {formatCurrency(recon.ledger_inventory_value, currency, lang)} ·{' '}
              {L(lang, 'Fark:', 'Diff:')} {formatCurrency(recon.difference, currency, lang)}
            </span>
          </div>
        ) : (
          <div className="px-4 py-3 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-amber-800 dark:text-amber-300">
              <span className="inline-flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" />
                {L(
                  lang,
                  'Stok ve FI Defter Bakiyesi Arasında Fark Var',
                  'Mismatch Between Stock Valuation and FI Ledger'
                )}
              </span>
              <span className="font-mono tabular-nums">
                {L(lang, 'MMBE:', 'MMBE:')}{' '}
                {formatCurrency(recon.total_stock_value, currency, lang)} ·{' '}
                {L(lang, '150+153:', '150+153:')}{' '}
                {formatCurrency(recon.ledger_inventory_value, currency, lang)} ·{' '}
                {L(lang, 'Fark:', 'Diff:')} {formatCurrency(recon.difference, currency, lang)}
              </span>
            </div>
            <p className="text-[var(--sap-text-muted)]">
              {L(
                lang,
                'Farkı kapatmak için muhasebeci onayıyla FB50 ekranından düzeltme fişi kaydedin. Sistem bu farkı otomatik düzeltmez.',
                "To close this difference, post an adjusting journal entry in FB50 with your accountant's approval. The system does not auto-adjust mismatches."
              )}
            </p>
            {recon.material_anomalies.length > 0 && (
              <p className="font-mono text-[11px] text-[var(--sap-text-muted)]">
                {L(lang, 'Etkilenen malzemeler:', 'Affected materials:')}{' '}
                {recon.material_anomalies.map((m) => m.code).join(', ')}
              </p>
            )}
          </div>
        ))}

      <DataTable
        data={rows}
        columns={columns}
        rowKey={(r) => r.material_id}
        lang={lang}
        loading={loading}
        exportFilename="mmbe-stock-overview"
        searchFields={(r) => [r.code, r.name]}
      />
    </div>
  );
}
