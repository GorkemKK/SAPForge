import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, unwrapArray } from '../../api';
import { useApp } from '../../context/AppContext';
import { formatCurrency, formatNumber, L } from '../../i18n';
import type { StockOverviewRow } from '../../types';
import { DataTable, type ColumnDef } from '../../components/ui/DataTable';
import { PageHeader } from '../../components/ui/PageHeader';

export function MMBEStockOverviewPage() {
  const { lang, currency, notify } = useApp();
  const [rows, setRows] = useState<StockOverviewRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/api/mm/stock-overview');
      setRows(unwrapArray<StockOverviewRow>(res));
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
