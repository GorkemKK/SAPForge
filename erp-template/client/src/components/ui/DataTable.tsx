import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Download, Search } from 'lucide-react';
import { exportToCsv } from '../../api';
import { L } from '../../i18n';
import type { LanguageCode } from '../../types';

export interface ColumnDef<T> {
  key: string;
  header: string;
  render?: (row: T) => React.ReactNode;
  sortValue?: (row: T) => string | number;
  csvValue?: (row: T) => unknown;
  align?: 'left' | 'right' | 'center';
  className?: string;
}

interface DataTableProps<T> {
  data: T[];
  columns: ColumnDef<T>[];
  rowKey: (row: T) => string | number;
  lang: LanguageCode;
  loading?: boolean;
  searchPlaceholder?: string;
  searchFields?: (row: T) => Array<string | number | null | undefined>;
  exportFilename?: string;
  filterSlot?: React.ReactNode;
  toolbarActions?: React.ReactNode;
  emptyText?: string;
  onRowClick?: (row: T) => void;
}

export function DataTable<T>({
  data,
  columns,
  rowKey,
  lang,
  loading,
  searchPlaceholder,
  searchFields,
  exportFilename,
  filterSlot,
  toolbarActions,
  emptyText,
  onRowClick,
}: DataTableProps<T>) {
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = data;
    if (q) {
      list = data.filter((row) => {
        if (searchFields) {
          return searchFields(row).some((v) =>
            String(v ?? '')
              .toLowerCase()
              .includes(q)
          );
        }
        return JSON.stringify(row).toLowerCase().includes(q);
      });
    }
    if (sortKey) {
      const col = columns.find((c) => c.key === sortKey);
      if (col) {
        const getter =
          col.sortValue || ((r: T) => (r as Record<string, unknown>)[sortKey] as string | number);
        list = [...list].sort((a, b) => {
          const av = getter(a) ?? '';
          const bv = getter(b) ?? '';
          const cmp =
            typeof av === 'number' && typeof bv === 'number'
              ? av - bv
              : String(av).localeCompare(String(bv), lang === 'tr' ? 'tr' : 'en', {
                  numeric: true,
                });
          return sortDir === 'asc' ? cmp : -cmp;
        });
      }
    }
    return list;
  }, [data, query, sortKey, sortDir, columns, searchFields, lang]);

  const toggleSort = (key: string) => {
    if (sortKey === key) {
      if (sortDir === 'asc') setSortDir('desc');
      else {
        setSortKey(null);
        setSortDir('asc');
      }
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const handleExport = () => {
    const csvCols = columns.filter((c) => c.key !== 'actions');
    exportToCsv(
      exportFilename || 'export',
      csvCols.map((c) => ({
        label: c.header,
        value: (row: T) => {
          if (c.csvValue) return c.csvValue(row);
          if (c.sortValue) return c.sortValue(row);
          return (row as Record<string, unknown>)[c.key] ?? '';
        },
      })),
      filtered
    );
  };

  return (
    <div className="fiori-card overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3 border-b border-[var(--sap-border)] bg-[var(--sap-surface)]">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[200px]">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--sap-text-subtle)] pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchPlaceholder || L(lang, 'Tabloda ara...', 'Search table...')}
              className="fiori-input pl-9 py-1.5 text-sm"
            />
          </div>
          {filterSlot}
          <span className="text-xs font-medium text-[var(--sap-text-muted)] px-2 py-1 rounded-md bg-[var(--sap-surface-2)] tabular-nums">
            {filtered.length} {L(lang, 'kayıt', 'rows')}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {toolbarActions}
          {exportFilename && (
            <button
              type="button"
              onClick={handleExport}
              className="fiori-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs cursor-pointer"
              title={L(lang, 'CSV olarak dışa aktar', 'Export to CSV')}
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="bg-[var(--sap-surface-2)]/65 border-b border-[var(--sap-border)] text-[var(--sap-text-muted)]">
              {columns.map((col) => {
                const alignCls =
                  col.align === 'right'
                    ? 'text-right justify-end'
                    : col.align === 'center'
                      ? 'text-center justify-center'
                      : 'text-left justify-start';
                const sortable = col.key !== 'actions';
                return (
                  <th
                    key={col.key}
                    className={`px-4 py-2.5 text-xs font-semibold uppercase tracking-wider whitespace-nowrap ${
                      col.align === 'right'
                        ? 'text-right'
                        : col.align === 'center'
                          ? 'text-center'
                          : 'text-left'
                    }`}
                  >
                    {sortable ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(col.key)}
                        className={`inline-flex items-center gap-1 hover:text-[var(--sap-text)] transition-colors cursor-pointer ${alignCls}`}
                      >
                        {col.header}
                        {sortKey === col.key ? (
                          sortDir === 'asc' ? (
                            <ArrowUp className="w-3 h-3 text-[var(--sap-brand-text)]" />
                          ) : (
                            <ArrowDown className="w-3 h-3 text-[var(--sap-brand-text)]" />
                          )
                        ) : (
                          <ArrowUpDown className="w-3 h-3 opacity-35" />
                        )}
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--sap-border)]">
            {loading ? (
              <tr>
                <td colSpan={columns.length} className="px-4 py-12 text-center">
                  <div className="inline-flex items-center gap-2 text-sm text-[var(--sap-text-muted)]">
                    <span className="w-4 h-4 rounded-full border-2 border-[var(--sap-brand-text)] border-t-transparent animate-spin" />
                    {L(lang, 'Veriler yükleniyor...', 'Loading data...')}
                  </div>
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-4 py-12 text-center text-sm text-[var(--sap-text-muted)]"
                >
                  {emptyText || L(lang, 'Kayıt bulunamadı.', 'No records found.')}
                </td>
              </tr>
            ) : (
              filtered.map((row) => (
                <tr
                  key={rowKey(row)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={`transition-colors hover:bg-[var(--sap-surface-2)]/65 ${
                    onRowClick ? 'cursor-pointer' : ''
                  }`}
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`px-4 py-3 align-middle ${
                        col.align === 'right'
                          ? 'text-right'
                          : col.align === 'center'
                            ? 'text-center'
                            : 'text-left'
                      } ${col.className || ''}`}
                    >
                      {col.render
                        ? col.render(row)
                        : String((row as Record<string, unknown>)[col.key] ?? '—')}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
