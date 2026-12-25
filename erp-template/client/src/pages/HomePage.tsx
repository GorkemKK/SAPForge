import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  Banknote,
  BookOpen,
  Boxes,
  Building2,
  ClipboardList,
  CreditCard,
  Factory,
  FileSearch,
  FileSpreadsheet,
  FileText,
  Landmark,
  Layers,
  Scale,
  Shield,
  ShoppingBag,
  ShoppingCart,
  Users,
  Warehouse,
} from 'lucide-react';
import { api, unwrapArray } from '../api';
import { useApp } from '../context/AppContext';
import { formatCurrency, formatDate, formatNumber, L } from '../i18n';
import { MODULE_INFO, TCODE_REGISTRY } from '../tcodes';
import type { DashboardData, FiSummary, Material, ModuleId, TCodeId } from '../types';
import {
  ExecutiveTrendChart,
  GroupedVolumeBarChart,
  InteractiveDonutChart,
  SegmentedHealthBar,
  StockLevelChart,
  type DonutChartItem,
} from '../components/ui/MiniCharts';

const TILE_ICONS: Record<TCodeId, React.ComponentType<{ className?: string }>> = {
  HOME: Activity,
  MM01: Boxes,
  MIGO: ArrowLeftRight,
  MB51: FileSearch,
  MMBE: Warehouse,
  ME21N: ShoppingBag,
  XK01: Building2,
  MIRO: FileSpreadsheet,
  XD01: Users,
  VA01: ShoppingCart,
  VF01: FileText,
  FB50: Landmark,
  FB03: BookOpen,
  'F.01': Scale,
  'F-28': Banknote,
  'F-53': CreditCard,
  PA30: ClipboardList,
  CS01: Layers,
  CO01: Factory,
  SU01: Shield,
};

export function HomePage() {
  const { config, user, lang, currency, enabledModules, navigate } = useApp();
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [fiSummary, setFiSummary] = useState<FiSummary | null>(null);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeMetric, setActiveMetric] = useState<number>(0);
  const [donutTab, setDonutTab] = useState<'INCOME' | 'EXPENSE' | 'STOCK'>(
    enabledModules.includes('FI') ? 'INCOME' : 'STOCK'
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    const tasks: Promise<void>[] = [
      api
        .get<DashboardData>('/api/dashboard')
        .then((d) => {
          if (active) setDashboard(d);
        })
        .catch(() => {}),
    ];
    if (enabledModules.includes('FI')) {
      tasks.push(
        api
          .get<FiSummary>('/api/fi/summary')
          .then((s) => {
            if (active) setFiSummary(s);
          })
          .catch(() => {})
      );
    }
    if (enabledModules.includes('MM')) {
      tasks.push(
        api
          .get('/api/mm/materials')
          .then((res) => {
            if (active) setMaterials(unwrapArray<Material>(res));
          })
          .catch(() => {})
      );
    }
    Promise.all(tasks).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [enabledModules]);

  const kpis = useMemo(() => dashboard?.kpis || {}, [dashboard?.kpis]);
  const lowStockAlerts = Array.isArray(dashboard?.lowStockAlerts)
    ? dashboard.lowStockAlerts
    : materials.filter((m) => Number(m.stock_qty) <= Number(m.min_stock));
  const recentActivity = Array.isArray(dashboard?.recentActivity) ? dashboard.recentActivity : [];

  // Stock health segmentation (MM)
  const stockHealth = useMemo(() => {
    let outOfStock = 0;
    let low = 0;
    let healthy = 0;
    for (const m of materials) {
      const qty = Number(m.stock_qty || 0);
      const min = Number(m.min_stock || 0);
      if (qty <= 0) outOfStock += 1;
      else if (qty <= min) low += 1;
      else healthy += 1;
    }
    return { healthy, low, outOfStock, total: materials.length };
  }, [materials]);

  // Unified 4-cell Executive KPI Trajectory Strip
  const monthlySeries = useMemo(() => fiSummary?.monthlySeries || [], [fiSummary?.monthlySeries]);
  const trajectoryMetrics = useMemo(() => {
    const getNum = (...keys: string[]) => {
      for (const k of keys) {
        if (k in kpis && kpis[k] !== undefined && kpis[k] !== null) {
          const n = Number(kpis[k]);
          if (Number.isFinite(n)) return n;
        }
      }
      return 0;
    };
    const net = fiSummary?.netBalance ?? getNum('netBalance', 'netCashflow', 'revenue');
    const income = fiSummary?.totalIncome ?? getNum('totalIncome');
    const expense = fiSummary?.totalExpense ?? getNum('totalExpense');
    const vat = fiSummary?.totalVat ?? getNum('totalVat');

    const cells: Array<{
      id: string;
      label: string;
      value: string;
      meta: string;
      color: string;
      isCurrency: boolean;
      tcode?: TCodeId;
      series: Array<{ label: string; value: number }>;
    }> = [];

    if (enabledModules.includes('FI')) {
      cells.push({
        id: 'net',
        label: L(lang, 'Net Bakiye', 'Net Balance'),
        value: formatCurrency(net, currency, lang),
        meta: L(lang, 'Defter bazlı toplam', 'Ledger net total'),
        color: net >= 0 ? 'var(--sap-positive)' : 'var(--sap-negative)',
        isCurrency: true,
        tcode: 'FB50',
        series: monthlySeries.map((m) => ({
          label: m.month,
          value: Number(m.income || 0) - Number(m.expense || 0),
        })),
      });
      cells.push({
        id: 'income',
        label: L(lang, 'Toplam Gelir', 'Total Revenue'),
        value: formatCurrency(income, currency, lang),
        meta: L(lang, '600–619 hesap grubu', '6xx revenue accounts'),
        color: 'var(--sap-positive)',
        isCurrency: true,
        tcode: 'F.01',
        series: monthlySeries.map((m) => ({ label: m.month, value: Number(m.income || 0) })),
      });
      cells.push({
        id: 'expense',
        label: L(lang, 'Toplam Gider', 'Total Expense'),
        value: formatCurrency(expense, currency, lang),
        meta: L(lang, '621 / 689 / 7xx grubu', 'Expense accounts'),
        color: 'var(--sap-critical)',
        isCurrency: true,
        tcode: 'FB03',
        series: monthlySeries.map((m) => ({ label: m.month, value: Number(m.expense || 0) })),
      });
      cells.push({
        id: 'vat',
        label: L(lang, 'Hesaplanan KDV', 'Output VAT'),
        value: formatCurrency(vat, currency, lang),
        meta: L(lang, '391 KDV hesabı', 'Account 391 balance'),
        color: 'var(--sap-brand-text)',
        isCurrency: true,
        tcode: 'F.01',
        series: monthlySeries.map((m) => ({
          label: m.month,
          value: Math.round(
            Number(m.income || 0) * (Number(config?.localization?.vatRate ?? 20) / 100)
          ),
        })),
      });
    } else {
      if (enabledModules.includes('MM')) {
        cells.push({
          id: 'mat',
          label: L(lang, 'Toplam Malzeme', 'Total Materials'),
          value: formatNumber(
            getNum('totalMaterials', 'materialsCount', 'materials') || materials.length,
            lang
          ),
          meta: L(
            lang,
            `${lowStockAlerts.length} kritik seviye`,
            `${lowStockAlerts.length} low stock`
          ),
          color: lowStockAlerts.length > 0 ? 'var(--sap-critical)' : 'var(--sap-brand-text)',
          isCurrency: false,
          tcode: 'MM01',
          series: materials
            .slice(0, 7)
            .map((m) => ({ label: m.code, value: Number(m.stock_qty || 0) })),
        });
      }
      if (enabledModules.includes('SD')) {
        cells.push({
          id: 'so',
          label: L(lang, 'Satış Siparişleri', 'Sales Orders'),
          value: formatNumber(
            getNum('totalSalesOrders', 'salesOrders', 'ordersCount', 'openOrders'),
            lang
          ),
          meta: L(
            lang,
            `${formatNumber(getNum('totalCustomers', 'customersCount', 'customers'), lang)} müşteri`,
            `${formatNumber(getNum('totalCustomers', 'customersCount', 'customers'), lang)} customers`
          ),
          color: 'var(--sap-info)',
          isCurrency: false,
          tcode: 'VA01',
          series: [],
        });
      }
      if (enabledModules.includes('HR')) {
        cells.push({
          id: 'hr',
          label: L(lang, 'Aktif Personel', 'Employees'),
          value: formatNumber(getNum('totalEmployees', 'employeesCount', 'employees'), lang),
          meta: L(
            lang,
            `${formatNumber(getNum('pendingLeaves', 'pendingLeaveCount'), lang)} bekleyen izin`,
            `${formatNumber(getNum('pendingLeaves', 'pendingLeaveCount'), lang)} pending leaves`
          ),
          color: 'var(--sap-positive)',
          isCurrency: false,
          tcode: 'PA30',
          series: [],
        });
      }
      if (enabledModules.includes('PP')) {
        cells.push({
          id: 'pp',
          label: L(lang, 'Üretim İş Emirleri', 'Work Orders'),
          value: formatNumber(
            getNum('totalWorkOrders', 'workOrdersCount', 'activeWorkOrders', 'workOrders'),
            lang
          ),
          meta: L(
            lang,
            `${formatNumber(getNum('totalBoms', 'bomsCount', 'boms'), lang)} ürün reçetesi`,
            `${formatNumber(getNum('totalBoms', 'bomsCount', 'boms'), lang)} BOMs`
          ),
          color: 'var(--sap-critical)',
          isCurrency: false,
          tcode: 'CO01',
          series: [],
        });
      }
    }
    return cells.slice(0, 4);
  }, [
    enabledModules,
    fiSummary,
    monthlySeries,
    kpis,
    materials,
    lowStockAlerts.length,
    lang,
    currency,
    config?.localization?.vatRate,
  ]);

  const selectedCell = trajectoryMetrics[activeMetric] || trajectoryMetrics[0] || null;

  const moduleGroups: Array<{ id: ModuleId | 'ADMIN'; items: typeof TCODE_REGISTRY }> = [
    ...enabledModules.map((m) => ({
      id: m as ModuleId | 'ADMIN',
      items: TCODE_REGISTRY.filter((t) => t.module === m),
    })),
    {
      id: 'ADMIN' as const,
      items: TCODE_REGISTRY.filter((t) => t.code === 'SU01'),
    },
  ].filter((g) => g.items.length > 0);

  const stockChartItems = materials.slice(0, 7).map((m) => ({
    label: `${m.code} — ${m.name}`,
    qty: Number(m.stock_qty || 0),
    min: Number(m.min_stock || 0),
  }));

  const donutTabs = useMemo(() => {
    const t: Array<{ id: string; label: string }> = [];
    if (enabledModules.includes('FI')) {
      t.push({ id: 'INCOME', label: L(lang, 'Gelir', 'Revenue') });
      t.push({ id: 'EXPENSE', label: L(lang, 'Gider', 'Expense') });
    }
    if (enabledModules.includes('MM')) {
      t.push({ id: 'STOCK', label: L(lang, 'Stok', 'Stock') });
    }
    return t;
  }, [enabledModules, lang]);

  const activeDonutTab = useMemo(() => {
    if (donutTabs.some((t) => t.id === donutTab)) return donutTab;
    return (donutTabs[0]?.id || 'STOCK') as 'INCOME' | 'EXPENSE' | 'STOCK';
  }, [donutTabs, donutTab]);

  const donutItems = useMemo<DonutChartItem[]>(() => {
    if (activeDonutTab === 'STOCK') {
      const grouped = new Map<string, { value: number; count: number }>();
      for (const m of materials) {
        const key = m.category || L(lang, 'Genel', 'General');
        const val = Math.max(0, Number(m.stock_qty || 0) * Number(m.unit_price || 0));
        const prev = grouped.get(key) || { value: 0, count: 0 };
        grouped.set(key, { value: prev.value + val, count: prev.count + 1 });
      }
      return Array.from(grouped.entries())
        .sort((a, b) => b[1].value - a[1].value)
        .slice(0, 6)
        .map(([cat, info]) => ({
          id: cat,
          label: cat,
          sublabel: L(lang, `${info.count} kalem`, `${info.count} items`),
          value: Math.round(info.value * 100) / 100,
        }));
    }

    const byCat = fiSummary?.byCategory || [];
    return byCat
      .filter((c) => {
        const t = String(c.type || '').toUpperCase();
        if (!t) return true;
        return activeDonutTab === 'INCOME' ? t === 'INCOME' || t === 'REVENUE' : t === 'EXPENSE';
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
  }, [activeDonutTab, materials, fiSummary?.byCategory, lang]);

  const volumeSeries = useMemo(() => {
    if (enabledModules.includes('FI') && monthlySeries.length > 0) {
      return monthlySeries.map((m) => ({
        label: m.month,
        primary: Number(m.income || 0),
        secondary: Number(m.expense || 0),
      }));
    }
    return materials.slice(0, 7).map((m) => ({
      label: m.code,
      primary: Number(m.stock_qty || 0),
      secondary: Number(m.min_stock || 0),
    }));
  }, [enabledModules, monthlySeries, materials]);

  return (
    <div className="space-y-6">
      {/* Calm Editorial Greeting Header */}
      <header className="flex flex-wrap items-end justify-between gap-4 pb-1">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-medium text-[var(--sap-text-subtle)]">
            <span className="font-mono uppercase tracking-wider">
              {config?.company?.companyCode || '1000'}
            </span>
            <span>·</span>
            <span>{config?.company?.sector || L(lang, 'Kurumsal ERP', 'Enterprise ERP')}</span>
          </div>
          <h1 className="mt-1 text-2xl sm:text-[26px] font-semibold tracking-[-0.03em] text-[var(--sap-text)]">
            {L(lang, `Merhaba, ${user?.name || 'Kullanıcı'}`, `Good day, ${user?.name || 'User'}`)}
          </h1>
          <p className="mt-1 text-sm text-[var(--sap-text-muted)]">
            {config?.company?.name} —{' '}
            {L(
              lang,
              `${enabledModules.length} aktif modül. Üst çubuktan herhangi bir işlem kodunu çalıştırabilirsiniz (Ctrl+K).`,
              `${enabledModules.length} active modules. Run any transaction code from the shell bar (Ctrl+K).`
            )}
          </p>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {enabledModules.map((m) => (
            <span
              key={m}
              className="px-2.5 py-1 rounded-full text-[11px] font-mono font-semibold bg-[var(--sap-surface)] border border-[var(--sap-border)] text-[var(--sap-text-muted)]"
            >
              {m}
            </span>
          ))}
        </div>
      </header>

      {/* Low Stock Alert Strip */}
      {enabledModules.includes('MM') && lowStockAlerts.length > 0 && (
        <div className="rounded-xl p-4 bg-[var(--sap-critical-bg)] border border-[var(--sap-critical-border)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <AlertTriangle className="w-4.5 h-4.5 text-[var(--sap-critical)] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-[var(--sap-critical)]">
                {L(
                  lang,
                  `Kritik stok uyarısı: ${lowStockAlerts.length} malzeme minimum seviyenin altında`,
                  `Low stock alert: ${lowStockAlerts.length} materials below minimum threshold`
                )}
              </h3>
              <p className="text-xs font-mono text-[var(--sap-text-muted)] mt-0.5 truncate">
                {lowStockAlerts
                  .slice(0, 4)
                  .map((m) => `${m.code} (${m.stock_qty}/${m.min_stock})`)
                  .join(' · ')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('MMBE')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--sap-critical)] text-white hover:opacity-90 transition-opacity cursor-pointer"
          >
            {L(lang, 'MMBE İncele', 'Open MMBE')}
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Unified 4-Metric Executive Trajectory Card */}
      {trajectoryMetrics.length > 0 && (
        <section className="fiori-card overflow-hidden">
          <div
            className={`grid grid-cols-1 sm:grid-cols-2 ${
              trajectoryMetrics.length >= 4
                ? 'lg:grid-cols-4'
                : trajectoryMetrics.length === 3
                  ? 'lg:grid-cols-3'
                  : 'lg:grid-cols-2'
            } divide-y sm:divide-y-0 sm:divide-x divide-[var(--sap-border)]`}
          >
            {trajectoryMetrics.map((cell, idx) => {
              const isSelected = idx === activeMetric;
              return (
                <button
                  key={cell.id}
                  type="button"
                  onClick={() => setActiveMetric(idx)}
                  className={`relative p-5 text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[var(--sap-surface)]'
                      : 'bg-[var(--sap-surface)] hover:bg-[var(--sap-surface-2)]/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[var(--sap-text-muted)]">
                      {cell.label}
                    </span>
                    {cell.tcode && (
                      <span className="font-mono text-[10px] font-medium px-1.5 py-0.5 rounded bg-[var(--sap-surface-2)] text-[var(--sap-text-subtle)]">
                        {cell.tcode}
                      </span>
                    )}
                  </div>
                  <div className="mt-2.5 text-2xl sm:text-[26px] font-semibold tracking-[-0.03em] tabular-nums text-[var(--sap-text)] truncate">
                    {loading ? '—' : cell.value}
                  </div>
                  <div className="mt-1.5 flex items-center gap-1.5 text-xs text-[var(--sap-text-subtle)]">
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: cell.color }}
                    />
                    <span className="truncate">{cell.meta}</span>
                  </div>
                  {isSelected && (
                    <span
                      className="absolute bottom-0 left-0 right-0 h-[2px]"
                      style={{ backgroundColor: cell.color }}
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="p-5 sm:p-6 border-t border-[var(--sap-border)] bg-[var(--sap-surface)]">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-sm font-semibold text-[var(--sap-text)]">
                  {selectedCell?.series.length
                    ? `${selectedCell.label} — ${L(lang, 'Dönem Trendi', 'Period Trajectory')}`
                    : L(lang, 'Stok Durumu Profili', 'Inventory Profile')}
                </h2>
                <p className="text-xs text-[var(--sap-text-subtle)]">
                  {selectedCell?.series.length
                    ? L(
                        lang,
                        'Yukarıdaki metrik kartlarına tıklayarak grafiği değiştirebilirsiniz.',
                        'Click any metric cell above to switch the trend line.'
                      )
                    : L(
                        lang,
                        'İlk 7 malzemenin mevcut ve minimum stok seviyesi.',
                        'Current vs minimum stock for top 7 materials.'
                      )}
                </p>
              </div>
              {selectedCell?.tcode && (
                <button
                  type="button"
                  onClick={() => navigate(selectedCell.tcode!)}
                  className="text-xs font-semibold text-[var(--sap-brand-text)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  {selectedCell.tcode}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {selectedCell?.series && selectedCell.series.length > 0 ? (
              <ExecutiveTrendChart
                data={selectedCell.series}
                color={selectedCell.color}
                currency={currency}
                lang={lang}
                isCurrency={selectedCell.isCurrency}
              />
            ) : (
              <StockLevelChart items={stockChartItems} lang={lang} />
            )}
          </div>
        </section>
      )}

      {/* Interactive 2-Column Editorial Analytics */}
      {(donutTabs.length > 0 || volumeSeries.length > 0) && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {donutTabs.length > 0 && (
            <InteractiveDonutChart
              title={L(lang, 'Kategori Dağılımı', 'Category Breakdown')}
              subtitle={
                activeDonutTab === 'STOCK'
                  ? L(
                      lang,
                      'Malzeme kategorilerine göre stok değeri',
                      'Inventory value by material category'
                    )
                  : activeDonutTab === 'INCOME'
                    ? L(lang, 'Gelir kalemlerinin dağılımı', 'Share of revenue accounts')
                    : L(lang, 'Gider kalemlerinin dağılımı', 'Share of expense accounts')
              }
              centerLabel={
                activeDonutTab === 'STOCK'
                  ? L(lang, 'Toplam Stok', 'Total Stock')
                  : activeDonutTab === 'INCOME'
                    ? L(lang, 'Toplam Gelir', 'Total Revenue')
                    : L(lang, 'Toplam Gider', 'Total Expense')
              }
              items={donutItems}
              formatValue={(v) => formatCurrency(v, currency, lang)}
              tabs={donutTabs}
              activeTab={activeDonutTab}
              onTabChange={(id) => setDonutTab(id as 'INCOME' | 'EXPENSE' | 'STOCK')}
              emptyLabel={L(
                lang,
                'Bu görünüm için veri bulunmuyor.',
                'No data for this breakdown.'
              )}
            />
          )}

          <GroupedVolumeBarChart
            title={
              enabledModules.includes('FI') && monthlySeries.length > 0
                ? L(lang, 'Aylık Hacim Karşılaştırması', 'Monthly Volume Comparison')
                : L(lang, 'Stok Miktar Karşılaştırması', 'Stock Quantity Comparison')
            }
            subtitle={
              enabledModules.includes('FI') && monthlySeries.length > 0
                ? L(
                    lang,
                    'En yüksek gelir ayı toprak tonuyla vurgulanır',
                    'Peak revenue period highlighted in terracotta'
                  )
                : L(
                    lang,
                    'Mevcut miktar ve minimum eşik değerleri',
                    'On-hand quantity vs minimum threshold'
                  )
            }
            series={volumeSeries}
            primaryLabel={
              enabledModules.includes('FI') && monthlySeries.length > 0
                ? L(lang, 'Gelir', 'Revenue')
                : L(lang, 'Mevcut', 'On-hand')
            }
            secondaryLabel={
              enabledModules.includes('FI') && monthlySeries.length > 0
                ? L(lang, 'Gider', 'Expense')
                : L(lang, 'Min. Eşik', 'Min Level')
            }
            formatValue={(v) =>
              enabledModules.includes('FI') && monthlySeries.length > 0
                ? formatCurrency(v, currency, lang)
                : formatNumber(v, lang)
            }
            emptyLabel={L(lang, 'Grafik için veri bulunmuyor.', 'No data available.')}
          />
        </div>
      )}

      {/* Segmented Stock Health + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 fiori-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[var(--sap-text)]">
                {enabledModules.includes('MM')
                  ? L(lang, 'Stok Sağlık Dağılımı', 'Stock Health Distribution')
                  : L(lang, 'Sistem Durumu', 'System Status')}
              </h3>
              <p className="text-xs text-[var(--sap-text-subtle)] mt-0.5">
                {enabledModules.includes('MM')
                  ? L(
                      lang,
                      `${stockHealth.total} malzeme kartının eşik bazlı dağılımı`,
                      `Threshold breakdown across ${stockHealth.total} materials`
                    )
                  : L(
                      lang,
                      `${enabledModules.length} modül çalışıyor`,
                      `${enabledModules.length} modules operational`
                    )}
              </p>
            </div>
            {enabledModules.includes('MM') && (
              <button
                type="button"
                onClick={() => navigate('MM01')}
                className="text-xs font-semibold text-[var(--sap-brand-text)] hover:underline cursor-pointer"
              >
                MM01 →
              </button>
            )}
          </div>

          {enabledModules.includes('MM') && (
            <>
              <SegmentedHealthBar
                segments={[
                  {
                    key: 'healthy',
                    label: L(lang, 'Yeterli Stok', 'Healthy'),
                    count: stockHealth.healthy,
                    color: 'var(--sap-positive)',
                  },
                  {
                    key: 'low',
                    label: L(lang, 'Kritik Seviye', 'Low Stock'),
                    count: stockHealth.low,
                    color: 'var(--sap-critical)',
                  },
                  {
                    key: 'out',
                    label: L(lang, 'Tükenen', 'Out of Stock'),
                    count: stockHealth.outOfStock,
                    color: 'var(--sap-negative)',
                  },
                ]}
              />
              <div className="pt-2 border-t border-[var(--sap-border)]">
                <StockLevelChart items={stockChartItems.slice(0, 5)} lang={lang} />
              </div>
            </>
          )}
        </div>

        {/* Recent Activity */}
        <div className="fiori-card p-5 sm:p-6 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-[var(--sap-text-muted)]" />
              <h3 className="text-sm font-semibold">
                {L(lang, 'Son Hareketler', 'Recent Activity')}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => navigate('SU01')}
              className="text-xs font-mono font-medium text-[var(--sap-text-muted)] hover:text-[var(--sap-text)] cursor-pointer"
            >
              SU01
            </button>
          </div>
          {recentActivity.length === 0 ? (
            <p className="text-xs text-[var(--sap-text-muted)] py-8 text-center">
              {L(lang, 'Henüz kayıtlı işlem yok.', 'No recent activity yet.')}
            </p>
          ) : (
            <ul className="space-y-3 flex-1 overflow-y-auto max-h-[290px] pr-1">
              {recentActivity.slice(0, 8).map((log, i) => (
                <li
                  key={log.id ?? i}
                  className="flex items-start gap-2.5 text-xs pb-3 border-b border-[var(--sap-border)] last:border-0 last:pb-0"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--sap-positive)] mt-1.5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-[var(--sap-text)] truncate">
                      {log.action}{' '}
                      <span className="font-normal text-[var(--sap-text-muted)]">
                        · {log.entity}
                      </span>
                    </p>
                    {log.details && (
                      <p className="text-[var(--sap-text-muted)] truncate mt-0.5">{log.details}</p>
                    )}
                    <p className="text-[11px] font-mono text-[var(--sap-text-subtle)] mt-0.5">
                      {log.user_name || log.user_email || 'System'} ·{' '}
                      {formatDate(log.created_at, lang, true)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Editorial Module Quick-Access Grid */}
      <div className="space-y-5 pt-1">
        {moduleGroups.map((group) => {
          const info = MODULE_INFO[group.id];
          return (
            <section key={group.id}>
              <div className="flex items-center gap-2 mb-3">
                <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--sap-text-subtle)]">
                  {lang === 'tr' ? info.labelTr : info.labelEn}
                </h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {group.items.map((item) => {
                  const Icon = TILE_ICONS[item.code] || Activity;
                  return (
                    <button
                      key={item.code}
                      type="button"
                      onClick={() => navigate(item.code)}
                      className="fiori-tile p-4 text-left flex flex-col justify-between min-h-[120px] cursor-pointer group"
                    >
                      <div className="flex items-center justify-between gap-2 w-full">
                        <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-[var(--sap-surface-2)] text-[var(--sap-brand-text)]">
                          <Icon className="w-4 h-4" />
                        </div>
                        <span className="font-mono text-[11px] font-medium px-2 py-0.5 rounded bg-[var(--sap-surface-2)] text-[var(--sap-text-muted)]">
                          {item.code}
                        </span>
                      </div>
                      <div className="mt-3">
                        <h3 className="text-sm font-semibold text-[var(--sap-text)] group-hover:text-[var(--sap-brand-text)] transition-colors">
                          {lang === 'tr' ? item.labelTr : item.labelEn}
                        </h3>
                        <p className="text-xs text-[var(--sap-text-muted)] mt-0.5 line-clamp-2">
                          {lang === 'tr' ? item.descTr : item.descEn}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
