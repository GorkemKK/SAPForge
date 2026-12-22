import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Eye,
  EyeOff,
  Inbox,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import type { ModuleId, SapForgeConfig } from '../types';
import { MODULES_META, formatCurrency } from '../data/presets';
import { getSectorAwareMockData, type UiDictionary } from '../i18n';
import { fetchPreviewSchema } from '../api';

type InspectorTab = 'ui' | 'sql' | 'json';
type ChartMode = 'trend' | 'breakdown' | 'volume';

interface LivePreviewProps {
  config: SapForgeConfig;
  t: UiDictionary;
  launchingSandbox: boolean;
  onLaunchSandbox: () => void;
}

interface KpiSeries {
  id: string;
  label: string;
  value: string;
  delta: string;
  positive: boolean;
  months: string[];
  points: number[];
  unitFormatter: (v: number) => string;
}

interface DonutSlice {
  id: string;
  label: string;
  value: number;
  color: string;
}

interface VolumeDatum {
  label: string;
  primary: number;
  secondary: number;
}

const MODULE_SEGMENT_COLORS: Record<ModuleId, string> = {
  MM: '#1E3A2F',
  SD: '#2F6F4E',
  FI: '#A15C1C',
  HR: '#C4832A',
  PP: '#1B4965',
};

const EARTHY_DONUT_PALETTE = ['#252F2B', '#6B4E3D', '#D98245', '#4E6B52', '#8B7B6B'];

function buildSmoothPath(coords: Array<{ x: number; y: number }>): string {
  if (coords.length === 0) return '';
  if (coords.length === 1) return `M ${coords[0].x} ${coords[0].y}`;
  let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  for (let i = 1; i < coords.length; i++) {
    const prev = coords[i - 1];
    const curr = coords[i];
    const midX = ((prev.x + curr.x) / 2).toFixed(1);
    d += ` C ${midX} ${prev.y.toFixed(1)}, ${midX} ${curr.y.toFixed(1)}, ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}`;
  }
  return d;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function describeArcSlice(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startAngle: number,
  endAngle: number
): string {
  const safeEnd = endAngle - startAngle >= 359.9 ? startAngle + 359.9 : endAngle;
  const outerStart = polarToCartesian(cx, cy, outerR, safeEnd);
  const outerEnd = polarToCartesian(cx, cy, outerR, startAngle);
  const innerStart = polarToCartesian(cx, cy, innerR, startAngle);
  const innerEnd = polarToCartesian(cx, cy, innerR, safeEnd);
  const largeArc = safeEnd - startAngle <= 180 ? 0 : 1;

  return [
    `M ${outerStart.x.toFixed(2)} ${outerStart.y.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 0 ${outerEnd.x.toFixed(2)} ${outerEnd.y.toFixed(2)}`,
    `L ${innerStart.x.toFixed(2)} ${innerStart.y.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 1 ${innerEnd.x.toFixed(2)} ${innerEnd.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

export function LivePreview({ config, t, launchingSandbox, onLaunchSandbox }: LivePreviewProps) {
  const [tab, setTab] = useState<InspectorTab>('ui');
  const [chartMode, setChartMode] = useState<ChartMode>('trend');
  const [activeKpiIdx, setActiveKpiIdx] = useState<number>(0);
  const [selectedModule, setSelectedModule] = useState<ModuleId | null>(null);
  const [hoveredSliceId, setHoveredSliceId] = useState<string | null>(null);
  const [lockedSliceId, setLockedSliceId] = useState<string | null>(null);
  const [hoveredBarIdx, setHoveredBarIdx] = useState<number | null>(null);
  const [showPasswords, setShowPasswords] = useState(false);
  const [copiedTab, setCopiedTab] = useState<InspectorTab | null>(null);

  // Live server-side SQL schema preview state
  const [sqlText, setSqlText] = useState<string>('');
  const [sqlTables, setSqlTables] = useState<string[]>([]);
  const [sqlLoading, setSqlLoading] = useState<boolean>(false);
  const [sqlError, setSqlError] = useState<string | null>(null);
  const [sqlRetryTick, setSqlRetryTick] = useState<number>(0);

  const brandColor = config.company.primaryColor || '#1E3A2F';
  const activeSelected =
    selectedModule && config.modules.includes(selectedModule) ? selectedModule : null;
  const hasDemo = config.deployment.includeDemoData;
  const isTr = config.localization.language === 'tr';
  const currency = config.localization.currency;

  const matCustomFields = config.customFields.filter((f) => f.entity === 'material');
  const custCustomFields = config.customFields.filter((f) => f.entity === 'customer');

  const sqlLines = useMemo(() => (sqlText ? sqlText.split('\n') : []), [sqlText]);

  const jsonText = useMemo(() => {
    const cloned = showPasswords
      ? config
      : {
          ...config,
          users: config.users.map((u) => ({
            ...u,
            password: '••••••••',
          })),
        };
    return JSON.stringify(cloned, null, 2);
  }, [config, showPasswords]);

  const totalTables = useMemo(
    () => 5 + config.modules.reduce((acc, m) => acc + MODULES_META[m].tableCount, 0),
    [config.modules]
  );

  const months = useMemo(
    () =>
      isTr
        ? ['Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara']
        : ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    [isTr]
  );

  const kpiSeries: KpiSeries[] = useMemo(() => {
    return [
      {
        id: 'revenue',
        label: isTr ? 'Aylık Hacim' : 'Monthly Volume',
        value: hasDemo ? formatCurrency(2460000, currency) : formatCurrency(0, currency),
        delta: hasDemo ? '+14.2%' : '0.0%',
        positive: true,
        months,
        points: hasDemo
          ? [1680000, 1890000, 1820000, 2150000, 2290000, 2460000]
          : [0, 0, 0, 0, 0, 0],
        unitFormatter: (v) => formatCurrency(v, currency),
      },
      {
        id: 'inventory',
        label: isTr ? 'Stok Değeri' : 'Stock Value',
        value:
          hasDemo && config.modules.includes('MM')
            ? formatCurrency(1842500, currency)
            : formatCurrency(0, currency),
        delta: hasDemo && config.modules.includes('MM') ? '+8.4%' : '—',
        positive: true,
        months,
        points:
          hasDemo && config.modules.includes('MM')
            ? [1410000, 1520000, 1490000, 1660000, 1750000, 1842500]
            : [0, 0, 0, 0, 0, 0],
        unitFormatter: (v) => formatCurrency(v, currency),
      },
      {
        id: 'balance',
        label: isTr ? 'Net Bakiye' : 'Net Balance',
        value:
          hasDemo && config.modules.includes('FI')
            ? formatCurrency(924800, currency)
            : formatCurrency(0, currency),
        delta: hasDemo && config.modules.includes('FI') ? '+11.6%' : '—',
        positive: true,
        months,
        points:
          hasDemo && config.modules.includes('FI')
            ? [540000, 620000, 585000, 740000, 815000, 924800]
            : [0, 0, 0, 0, 0, 0],
        unitFormatter: (v) => formatCurrency(v, currency),
      },
      {
        id: 'schema',
        label: isTr ? 'Aktif Tablo' : 'Active Tables',
        value: String(totalTables),
        delta: `${config.modules.length}/5`,
        positive: true,
        months,
        points: [
          5,
          5 + (config.modules.includes('MM') ? 6 : 0),
          5 + (config.modules.includes('MM') ? 6 : 0) + (config.modules.includes('SD') ? 3 : 0),
          5 +
            (config.modules.includes('MM') ? 6 : 0) +
            (config.modules.includes('SD') ? 3 : 0) +
            (config.modules.includes('FI') ? 3 : 0),
          5 +
            (config.modules.includes('MM') ? 6 : 0) +
            (config.modules.includes('SD') ? 3 : 0) +
            (config.modules.includes('FI') ? 3 : 0) +
            (config.modules.includes('HR') ? 2 : 0),
          totalTables,
        ],
        unitFormatter: (v) => `${Math.round(v)}`,
      },
    ];
  }, [config.modules, currency, hasDemo, isTr, months, totalTables]);

  const activeSeries = kpiSeries[activeKpiIdx] ?? kpiSeries[0];

  // Sector-aware Interactive Donut slices
  const donutSlices: DonutSlice[] = useMemo(() => {
    const sector = config.company.sector;
    const isEcom = sector.includes('E-Ticaret') || sector.includes('Perakende');
    const isLogistics = sector.includes('Lojistik') || sector.includes('Depo');
    const isServices = sector.includes('Hizmet') || sector.includes('Danışmanlık');

    const baseWeights: Record<ModuleId, number> = isEcom
      ? { MM: 980000, SD: 1620000, FI: 540000, HR: 210000, PP: 180000 }
      : isLogistics
        ? { MM: 1120000, SD: 940000, FI: 480000, HR: 390000, PP: 210000 }
        : isServices
          ? { MM: 180000, SD: 1380000, FI: 820000, HR: 640000, PP: 120000 }
          : { MM: 1350000, SD: 1180000, FI: 690000, HR: 360000, PP: 820000 };

    return config.modules.map((modId, idx) => ({
      id: modId,
      label: t.step2.modules[modId].shortName,
      value: hasDemo ? baseWeights[modId] : MODULES_META[modId].tableCount,
      color: EARTHY_DONUT_PALETTE[idx % EARTHY_DONUT_PALETTE.length],
    }));
  }, [config.company.sector, config.modules, hasDemo, t.step2.modules]);

  const donutTotal = useMemo(() => donutSlices.reduce((sum, s) => sum + s.value, 0), [donutSlices]);

  const donutPaths = useMemo(() => {
    const result: Array<DonutSlice & { d: string; pct: number }> = [];
    if (donutTotal <= 0) return result;
    let cursor = 0;
    for (const s of donutSlices) {
      const span = (s.value / donutTotal) * 360;
      const d = describeArcSlice(68, 68, 56, 36, cursor, cursor + span);
      result.push({ ...s, d, pct: (s.value / donutTotal) * 100 });
      cursor += span;
    }
    return result;
  }, [donutSlices, donutTotal]);

  const focusedSliceId = hoveredSliceId ?? lockedSliceId;
  const focusedSlice = focusedSliceId
    ? (donutPaths.find((s) => s.id === focusedSliceId) ?? null)
    : null;

  // Grouped Volume Bar Chart data
  const volumeData: VolumeDatum[] = useMemo(() => {
    if (!hasDemo) {
      return months.map((label) => ({ label, primary: 0, secondary: 0 }));
    }
    const baseIncome = [1680000, 1890000, 1820000, 2460000, 2190000, 2290000];
    const baseExpense = [1120000, 1280000, 1340000, 1480000, 1390000, 1410000];
    return months.map((label, i) => ({
      label,
      primary: baseIncome[i],
      secondary: baseExpense[i],
    }));
  }, [hasDemo, months]);

  const peakBarIdx = useMemo(() => {
    if (!hasDemo) return -1;
    let best = 0;
    for (let i = 1; i < volumeData.length; i++) {
      if (volumeData[i].primary > volumeData[best].primary) best = i;
    }
    return best;
  }, [hasDemo, volumeData]);

  const volumeMax = useMemo(
    () => Math.max(...volumeData.flatMap((d) => [d.primary, d.secondary]), 1),
    [volumeData]
  );

  // Line Chart coordinates
  const chartGeometry = useMemo(() => {
    const W = 440;
    const H = 132;
    const padX = 16;
    const padTop = 16;
    const padBottom = 22;
    const innerW = W - padX * 2;
    const innerH = H - padTop - padBottom;
    const pts = activeSeries.points;
    const max = Math.max(...pts, 1);
    const min = Math.min(...pts, 0);
    const span = max - min || 1;
    const coords = pts.map((v, i) => ({
      x: padX + (i / Math.max(pts.length - 1, 1)) * innerW,
      y: padTop + innerH - ((v - min) / span) * innerH * 0.85,
      value: v,
      label: activeSeries.months[i],
    }));
    const line = buildSmoothPath(coords);
    const last = coords[coords.length - 1];
    const first = coords[0];
    const baseline = padTop + innerH;
    const area =
      coords.length > 0
        ? `${line} L ${last.x.toFixed(1)} ${baseline} L ${first.x.toFixed(1)} ${baseline} Z`
        : '';
    return { W, H, padX, baseline, padTop, coords, line, area };
  }, [activeSeries]);

  // Debounced 250ms live SQL schema fetch from POST /api/preview-schema
  useEffect(() => {
    if (tab !== 'sql') return;
    const controller = new AbortController();
    setSqlLoading(true);
    const timer = window.setTimeout(() => {
      fetchPreviewSchema(config, controller.signal)
        .then((res) => {
          setSqlText(res.sql);
          setSqlTables(res.tables);
          setSqlError(null);
        })
        .catch((err) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setSqlError(err instanceof Error ? err.message : t.inspector.sqlOffline);
        })
        .finally(() => {
          if (!controller.signal.aborted) setSqlLoading(false);
        });
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [tab, config, sqlRetryTick, t.inspector.sqlOffline]);

  const handleRetrySql = useCallback(() => {
    setSqlError(null);
    setSqlRetryTick((n) => n + 1);
  }, []);

  const handleCopy = async (content: string, which: InspectorTab) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedTab(which);
      window.setTimeout(() => setCopiedTab(null), 1500);
    } catch {
      // ignore clipboard errors silently
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-[#E5E1D8] shadow-[0_1px_2px_rgba(24,23,21,0.04)] overflow-hidden">
      {/* Header with Segmented Pill Control */}
      <div className="px-4 py-3 border-b border-[#EFECE5] flex items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Inspector view"
          className="inline-flex items-center p-0.5 rounded-lg bg-[#EFECE5]"
        >
          {(
            [
              { id: 'ui', label: isTr ? 'Önizleme' : 'Preview' },
              { id: 'sql', label: isTr ? 'SQL Şeması' : 'SQL Schema' },
              { id: 'json', label: 'Config' },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => setTab(item.id)}
                className={`px-3 py-1 rounded-md text-[12px] font-medium transition-all whitespace-nowrap ${
                  active
                    ? 'bg-white text-[#191816] font-semibold shadow-[0_1px_2px_rgba(24,23,21,0.06)]'
                    : 'text-[#5E5B54] hover:text-[#191816]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#5E5B54] px-2 py-0.5 rounded-full border border-[#E5E1D8] bg-[#FAF9F6] shrink-0">
          <span
            className="w-1.5 h-1.5 rounded-full"
            style={{ backgroundColor: hasDemo ? '#2F6F4E' : '#858178' }}
          />
          {hasDemo ? t.inspector.demoBadge : t.inspector.emptyDataBadge}
        </span>
      </div>

      {/* Tab Content */}
      {tab === 'ui' && (
        <div className="animate-fade-in">
          {/* Brand Strip */}
          <div className="px-5 py-3.5 border-b border-[#EFECE5] flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 overflow-hidden border border-black/5"
                style={{
                  backgroundColor: config.company.logoDataUrl ? '#ffffff' : brandColor,
                }}
              >
                {config.company.logoDataUrl ? (
                  <img
                    src={config.company.logoDataUrl}
                    alt="Logo"
                    className="w-full h-full object-contain p-0.5"
                  />
                ) : (
                  <span className="font-mono text-[11px] font-semibold text-white">
                    {config.company.logoText || 'SF'}
                  </span>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-[#191816] truncate leading-tight">
                  {config.deployment.appTitle || 'ERP'}
                </p>
                <p className="text-[11px] text-[#858178] truncate">
                  {config.company.name} ·{' '}
                  <span className="font-mono">{config.company.companyCode || '1000'}</span>
                </p>
              </div>
            </div>
            <span className="font-mono text-[10.5px] text-[#5E5B54] bg-[#FAF9F6] border border-[#E5E1D8] px-2 py-0.5 rounded-md shrink-0">
              {currency} · {config.localization.vatRate}%
            </span>
          </div>

          {!activeSelected ? (
            <>
              {/* Unified 4-Cell Clickable KPI Trajectory Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 border-b border-[#EFECE5] divide-y sm:divide-y-0 divide-[#EFECE5]">
                {kpiSeries.map((kpi, idx) => {
                  const isActive = idx === activeKpiIdx;
                  return (
                    <button
                      key={kpi.id}
                      type="button"
                      onClick={() => {
                        setActiveKpiIdx(idx);
                        if (chartMode !== 'trend') setChartMode('trend');
                      }}
                      className={`relative text-left px-3.5 py-3 transition-colors ${
                        idx % 2 === 1 ? 'border-l border-[#EFECE5]' : ''
                      } ${idx >= 2 ? 'sm:border-l sm:border-[#EFECE5]' : ''} ${
                        isActive ? 'bg-[#FAF9F6]' : 'bg-white hover:bg-[#FAF9F6]/60'
                      }`}
                    >
                      <p className="text-[10.5px] font-medium text-[#858178] truncate">
                        {kpi.label}
                      </p>
                      <p className="text-[15px] font-semibold tracking-[-0.02em] text-[#191816] tabular-nums mt-0.5 truncate">
                        {kpi.value}
                      </p>
                      <span
                        className="inline-flex items-center gap-1 mt-1 text-[10px] font-medium font-mono"
                        style={{ color: kpi.positive ? '#2F6F4E' : '#B53D35' }}
                      >
                        <span
                          className="w-1 h-1 rounded-full"
                          style={{ backgroundColor: kpi.positive ? '#2F6F4E' : '#B53D35' }}
                        />
                        {kpi.delta}
                      </span>
                      {isActive && (
                        <span
                          className="absolute left-0 right-0 bottom-0 h-[2px]"
                          style={{ backgroundColor: brandColor }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Chart Section with Segmented Mode Pill: Trend | Dağılım | Hacim */}
              <div className="px-5 pt-4 pb-3.5 border-b border-[#EFECE5]">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="min-w-0">
                    <p className="text-[11.5px] font-medium text-[#191816] truncate">
                      {chartMode === 'trend'
                        ? activeSeries.label
                        : chartMode === 'breakdown'
                          ? t.inspector.chartBreakdownSub
                          : t.inspector.chartVolumeSub}
                    </p>
                    <p className="text-[10.5px] text-[#858178] truncate">
                      {chartMode === 'trend'
                        ? `${t.inspector.chartTrajectorySub} · ${activeSeries.unitFormatter(
                            activeSeries.points[activeSeries.points.length - 1]
                          )}`
                        : chartMode === 'breakdown'
                          ? hasDemo
                            ? formatCurrency(donutTotal, currency)
                            : `${donutTotal} ${isTr ? 'tablo' : 'tables'}`
                          : hoveredBarIdx !== null && hasDemo
                            ? `${volumeData[hoveredBarIdx].label}: ${formatCurrency(
                                volumeData[hoveredBarIdx].primary,
                                currency
                              )} / ${formatCurrency(volumeData[hoveredBarIdx].secondary, currency)}`
                            : `${t.inspector.chartPrimaryLabel} vs ${t.inspector.chartSecondaryLabel}`}
                    </p>
                  </div>

                  <div
                    role="group"
                    aria-label="Chart mode"
                    className="inline-flex items-center p-0.5 rounded-lg bg-[#EFECE5] shrink-0"
                  >
                    {(
                      [
                        { id: 'trend', label: t.inspector.chartTrend },
                        { id: 'breakdown', label: t.inspector.chartBreakdown },
                        { id: 'volume', label: t.inspector.chartVolume },
                      ] as const
                    ).map((m) => {
                      const active = chartMode === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setChartMode(m.id);
                            setLockedSliceId(null);
                            setHoveredSliceId(null);
                            setHoveredBarIdx(null);
                          }}
                          className={`px-2 py-0.5 rounded-md text-[10.5px] font-medium transition-all ${
                            active
                              ? 'bg-white text-[#191816] font-semibold shadow-[0_1px_2px_rgba(24,23,21,0.06)]'
                              : 'text-[#5E5B54] hover:text-[#191816]'
                          }`}
                        >
                          {m.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* MODE 1: Smooth SVG Line + Area Trend Chart */}
                {chartMode === 'trend' && (
                  <svg
                    viewBox={`0 0 ${chartGeometry.W} ${chartGeometry.H}`}
                    className="w-full h-[136px] overflow-visible animate-fade-in"
                  >
                    <defs>
                      <linearGradient id="editorialAreaGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={brandColor} stopOpacity="0.16" />
                        <stop offset="100%" stopColor={brandColor} stopOpacity="0.01" />
                      </linearGradient>
                    </defs>

                    {[0.2, 0.55, 0.9].map((ratio) => {
                      const y =
                        chartGeometry.padTop +
                        (chartGeometry.baseline - chartGeometry.padTop) * ratio;
                      return (
                        <line
                          key={ratio}
                          x1={chartGeometry.padX}
                          x2={chartGeometry.W - chartGeometry.padX}
                          y1={y}
                          y2={y}
                          stroke="#E5E1D8"
                          strokeWidth="1"
                          strokeDasharray="3 4"
                        />
                      );
                    })}

                    <path d={chartGeometry.area} fill="url(#editorialAreaGrad)" />
                    <path
                      d={chartGeometry.line}
                      fill="none"
                      stroke={brandColor}
                      strokeWidth="2"
                      strokeLinecap="round"
                    />

                    {chartGeometry.coords.map((pt, i) => (
                      <g key={i}>
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={i === chartGeometry.coords.length - 1 ? 3.8 : 2.4}
                          fill={i === chartGeometry.coords.length - 1 ? brandColor : '#FFFFFF'}
                          stroke={brandColor}
                          strokeWidth="1.6"
                        />
                        <text
                          x={pt.x}
                          y={chartGeometry.H - 4}
                          textAnchor="middle"
                          className="fill-[#858178] text-[9.5px]"
                          style={{ fontFamily: 'JetBrains Mono, monospace' }}
                        >
                          {pt.label}
                        </text>
                      </g>
                    ))}
                  </svg>
                )}

                {/* MODE 2: Interactive Thick-Ring Donut Chart */}
                {chartMode === 'breakdown' && (
                  <div className="flex flex-col sm:flex-row items-center gap-4 min-h-[136px] animate-fade-in">
                    <div className="relative w-[136px] h-[136px] shrink-0">
                      <svg viewBox="0 0 136 136" className="w-full h-full">
                        {donutPaths.map((slice) => {
                          const faded = focusedSliceId !== null && focusedSliceId !== slice.id;
                          return (
                            <path
                              key={slice.id}
                              d={slice.d}
                              fill={slice.color}
                              stroke="#FFFFFF"
                              strokeWidth="2"
                              className="cursor-pointer transition-opacity duration-150"
                              style={{ opacity: faded ? 0.28 : 1 }}
                              onMouseEnter={() => setHoveredSliceId(slice.id)}
                              onMouseLeave={() => setHoveredSliceId(null)}
                              onClick={() =>
                                setLockedSliceId((prev) => (prev === slice.id ? null : slice.id))
                              }
                            />
                          );
                        })}
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-4 text-center">
                        <span className="font-mono text-[11px] font-semibold text-[#191816] tabular-nums leading-tight">
                          {focusedSlice
                            ? hasDemo
                              ? formatCurrency(focusedSlice.value, currency)
                              : `${focusedSlice.value}`
                            : hasDemo
                              ? formatCurrency(donutTotal, currency)
                              : `${donutTotal}`}
                        </span>
                        <span className="text-[9.5px] text-[#858178] mt-0.5 truncate max-w-full">
                          {focusedSlice
                            ? t.inspector.chartShare(focusedSlice.pct.toFixed(0))
                            : t.inspector.chartTotal}
                        </span>
                      </div>
                    </div>

                    <div className="flex-1 w-full space-y-1">
                      {donutPaths.map((slice) => {
                        const isSelected = focusedSliceId === slice.id;
                        const faded = focusedSliceId !== null && !isSelected;
                        return (
                          <button
                            key={slice.id}
                            type="button"
                            onMouseEnter={() => setHoveredSliceId(slice.id)}
                            onMouseLeave={() => setHoveredSliceId(null)}
                            onClick={() =>
                              setLockedSliceId((prev) => (prev === slice.id ? null : slice.id))
                            }
                            className={`w-full flex items-center justify-between gap-2 px-2 py-1 rounded-md text-left transition-all ${
                              isSelected ? 'bg-[#FAF9F6]' : 'hover:bg-[#FAF9F6]/70'
                            }`}
                            style={{ opacity: faded ? 0.45 : 1 }}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-sm shrink-0"
                                style={{ backgroundColor: slice.color }}
                              />
                              <span className="text-[11px] font-medium text-[#191816] truncate">
                                <span className="font-mono text-[#858178] mr-1">{slice.id}</span>
                                {slice.label}
                              </span>
                            </span>
                            <span className="font-mono text-[10.5px] text-[#5E5B54] tabular-nums shrink-0">
                              {slice.pct.toFixed(0)}%
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* MODE 3: Pill-Capped Grouped Bar Chart */}
                {chartMode === 'volume' && (
                  <div className="animate-fade-in">
                    <svg viewBox="0 0 440 120" className="w-full h-[118px] overflow-visible">
                      {[0.18, 0.52, 0.86].map((ratio) => {
                        const y = 10 + 86 * ratio;
                        return (
                          <line
                            key={ratio}
                            x1="12"
                            x2="428"
                            y1={y}
                            y2={y}
                            stroke="#E5E1D8"
                            strokeWidth="1"
                            strokeDasharray="3 4"
                          />
                        );
                      })}

                      {volumeData.map((d, i) => {
                        const groupW = 416 / volumeData.length;
                        const cx = 12 + groupW * i + groupW / 2;
                        const barW = 14;
                        const gap = 4;
                        const maxH = 82;
                        const pH = hasDemo ? Math.max(6, (d.primary / volumeMax) * maxH) : 4;
                        const sH = hasDemo ? Math.max(6, (d.secondary / volumeMax) * maxH) : 4;
                        const isPeak = i === peakBarIdx;
                        const faded = hoveredBarIdx !== null && hoveredBarIdx !== i;

                        return (
                          <g
                            key={d.label}
                            className="cursor-pointer transition-opacity duration-150"
                            style={{ opacity: faded ? 0.45 : 1 }}
                            onMouseEnter={() => setHoveredBarIdx(i)}
                            onMouseLeave={() => setHoveredBarIdx(null)}
                          >
                            <rect
                              x={cx - barW - gap / 2}
                              y={96 - pH}
                              width={barW}
                              height={pH}
                              rx="4"
                              fill={hasDemo ? (isPeak ? '#D98245' : '#252F2B') : '#E5E1D8'}
                            />
                            <rect
                              x={cx + gap / 2}
                              y={96 - sH}
                              width={barW}
                              height={sH}
                              rx="4"
                              fill={hasDemo ? '#8B7B6B' : '#EFECE5'}
                            />
                            <text
                              x={cx}
                              y="113"
                              textAnchor="middle"
                              className={
                                isPeak && hasDemo
                                  ? 'fill-[#A15C1C] text-[9.5px] font-semibold'
                                  : 'fill-[#858178] text-[9.5px]'
                              }
                              style={{ fontFamily: 'JetBrains Mono, monospace' }}
                            >
                              {d.label}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                    <div className="flex items-center justify-end gap-3.5 mt-1 text-[10px] text-[#5E5B54]">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-sm bg-[#252F2B]" />
                        {t.inspector.chartPrimaryLabel}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-sm bg-[#8B7B6B]" />
                        {t.inspector.chartSecondaryLabel}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-sm bg-[#D98245]" />
                        {t.inspector.chartPeakTag}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Segmented Module / Table Distribution Bar */}
              <div className="px-5 py-3.5 border-b border-[#EFECE5] space-y-2.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-[#5E5B54]">
                    {isTr ? 'Modül Dağılımı (Tablo Payı)' : 'Module Distribution (Tables)'}
                  </span>
                  <span className="font-mono text-[#858178] tabular-nums">
                    {config.modules.length}/5 · {totalTables} {isTr ? 'tablo' : 'tables'}
                  </span>
                </div>
                <div className="flex h-1.5 w-full rounded-full overflow-hidden bg-[#EFECE5] gap-[2px]">
                  {config.modules.map((modId) => {
                    const weight = MODULES_META[modId].tableCount;
                    return (
                      <div
                        key={modId}
                        title={`${modId}: ${weight}`}
                        style={{
                          flexGrow: weight,
                          backgroundColor: MODULE_SEGMENT_COLORS[modId],
                        }}
                      />
                    );
                  })}
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1">
                  {config.modules.map((modId) => (
                    <span
                      key={modId}
                      className="inline-flex items-center gap-1.5 text-[10.5px] text-[#5E5B54]"
                    >
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: MODULE_SEGMENT_COLORS[modId] }}
                      />
                      <span className="font-mono font-medium text-[#191816]">{modId}</span>
                      <span className="text-[#858178] tabular-nums">
                        {MODULES_META[modId].tableCount}
                      </span>
                    </span>
                  ))}
                </div>
              </div>

              {/* Interactive Module List with dot-status pills */}
              <div className="divide-y divide-[#EFECE5]">
                {config.modules.map((modId) => {
                  const meta = MODULES_META[modId];
                  const modText = t.step2.modules[modId];
                  return (
                    <button
                      key={modId}
                      type="button"
                      onClick={() => setSelectedModule(modId)}
                      className="w-full px-5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#FAF9F6] transition-colors group"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="font-mono text-[10.5px] font-semibold px-1.5 py-0.5 rounded bg-[#EFECE5] text-[#191816] shrink-0">
                          {modId}
                        </span>
                        <span className="text-[12.5px] font-medium text-[#191816] truncate">
                          {modText.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="font-mono text-[11px] text-[#5E5B54] tabular-nums hidden sm:inline">
                          {hasDemo ? meta.sampleKpiValue(currency) : '—'}
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border border-[#D3E3D9] bg-[#EDF5F0] text-[#2F6F4E]">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#2F6F4E]" />
                          {isTr ? 'Aktif' : 'Active'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            /* Interactive Module Drilldown Table */
            (() => {
              const mock = getSectorAwareMockData(activeSelected, config);
              const modText = t.step2.modules[activeSelected];
              const relevantCustom =
                activeSelected === 'MM'
                  ? matCustomFields
                  : activeSelected === 'SD'
                    ? custCustomFields
                    : [];

              return (
                <div className="p-5 space-y-3.5 animate-fade-in">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedModule(null)}
                      className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#1E3A2F] hover:underline"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      {isTr ? 'Genel Görünüm' : 'Overview'}
                    </button>
                    <span
                      className="text-[10.5px] font-medium px-2.5 py-1 rounded-md text-white"
                      style={{ backgroundColor: brandColor }}
                    >
                      {t.inspector.newRecord}
                    </span>
                  </div>

                  <div>
                    <p className="text-[14px] font-semibold text-[#191816]">{mock.title}</p>
                    <p className="text-[11.5px] text-[#858178]">
                      {hasDemo ? modText.sampleSecondary : t.inspector.emptyDataBadge}
                    </p>
                  </div>

                  {hasDemo ? (
                    <div className="overflow-x-auto border border-[#E5E1D8] rounded-xl">
                      <table className="w-full text-[11.5px]">
                        <thead className="bg-[#FAF9F6] text-[#5E5B54] border-b border-[#E5E1D8]">
                          <tr>
                            {mock.columns.map((col) => (
                              <th
                                key={col}
                                className="text-left font-medium px-3 py-2 whitespace-nowrap"
                              >
                                {col}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EFECE5] bg-white">
                          {mock.rows.map((row, ri) => (
                            <tr key={ri}>
                              {row.map((cell, ci) => (
                                <td
                                  key={ci}
                                  className={`px-3 py-2 whitespace-nowrap ${
                                    ci === 0
                                      ? 'font-mono font-medium text-[#191816]'
                                      : ci === 3
                                        ? 'font-mono text-[#191816] tabular-nums'
                                        : 'text-[#5E5B54]'
                                  }`}
                                >
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="py-10 text-center border border-dashed border-[#D4CEC2] rounded-xl bg-[#FAF9F6] space-y-1">
                      <Inbox className="w-5 h-5 text-[#858178] mx-auto" />
                      <p className="text-[12px] font-medium text-[#191816]">
                        {t.inspector.emptyTitle}
                      </p>
                      <p className="text-[11px] text-[#858178]">{t.inspector.emptyDesc}</p>
                    </div>
                  )}

                  {relevantCustom.length > 0 && (
                    <div className="pt-2 border-t border-[#EFECE5]">
                      <p className="text-[10.5px] font-medium text-[#858178] mb-1.5">
                        {t.inspector.customFieldsScreenNote}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {relevantCustom.map((cf) => (
                          <span
                            key={cf.id}
                            className="font-mono text-[10.5px] px-2 py-0.5 rounded-md border border-[#E5E1D8] bg-[#FAF9F6] text-[#191816]"
                          >
                            {cf.key}
                            {cf.required ? '*' : ''}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()
          )}

          {/* Quiet Footer CTA */}
          <div className="px-5 py-3 bg-[#FAF9F6] border-t border-[#EFECE5] flex items-center justify-between gap-2">
            <span className="font-mono text-[10.5px] text-[#858178]">
              {config.deployment.dbType === 'postgres' ? 'PostgreSQL 16' : 'SQLite'} ·{' '}
              {config.users.length} {isTr ? 'kullanıcı' : 'users'}
            </span>
            <button
              type="button"
              disabled={launchingSandbox}
              onClick={onLaunchSandbox}
              className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#1E3A2F] hover:text-[#162C24] disabled:opacity-60"
            >
              <span>{t.inspector.openSandbox}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {tab === 'sql' && (
        <div className="animate-fade-in">
          <div className="px-4 py-2.5 border-b border-[#EFECE5] bg-[#FAF9F6] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-mono text-[11px] text-[#5E5B54] tabular-nums truncate">
                {t.inspector.sqlMeta(sqlTables.length, config.deployment.dbType)}
              </span>
              {sqlLoading && (
                <span className="inline-flex items-center gap-1 text-[10.5px] text-[#858178] shrink-0">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>{t.inspector.sqlLoading}</span>
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={!sqlText}
              onClick={() => handleCopy(sqlText, 'sql')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#E5E1D8] bg-white text-[11px] font-medium text-[#191816] hover:bg-[#EFECE5]/60 disabled:opacity-45 shrink-0"
            >
              {copiedTab === 'sql' ? (
                <Check className="w-3 h-3 text-[#2F6F4E]" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
              {copiedTab === 'sql' ? t.inspector.copied : t.inspector.copy}
            </button>
          </div>

          {sqlError ? (
            <div className="p-4 m-4 rounded-xl border border-[#E8C99A] bg-[#FBF3E8] text-[12px] text-[#784514] space-y-2.5">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-[#A15C1C] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-medium">{t.inspector.sqlOffline}</p>
                  <p className="font-mono text-[10.5px] opacity-80">{sqlError}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleRetrySql}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-[#D4B07A] bg-white text-[11.5px] font-semibold text-[#784514] hover:bg-[#FAF3E6]"
              >
                <RefreshCw className="w-3 h-3" />
                {t.inspector.sqlRetry}
              </button>
            </div>
          ) : sqlLines.length === 0 && sqlLoading ? (
            <div className="h-[420px] flex items-center justify-center p-6 text-[12px] text-[#858178] gap-2 bg-[#FAF9F6]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{t.inspector.sqlLoading}</span>
            </div>
          ) : (
            <div
              className={`max-h-[540px] overflow-auto p-4 bg-[#FAF9F6] transition-opacity ${
                sqlLoading ? 'opacity-65' : 'opacity-100'
              }`}
            >
              <table className="w-full font-mono text-[11px] leading-[1.65] border-collapse">
                <tbody>
                  {sqlLines.map((line, idx) => {
                    const isComment = line.trim().startsWith('--');
                    return (
                      <tr key={idx}>
                        <td className="pr-3 text-right select-none text-[#858178] align-top tabular-nums w-8">
                          {idx + 1}
                        </td>
                        <td
                          className={`whitespace-pre ${
                            isComment ? 'text-[#858178]' : 'text-[#191816]'
                          }`}
                        >
                          {line || ' '}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'json' && (
        <div className="animate-fade-in">
          <div className="px-4 py-2.5 border-b border-[#EFECE5] bg-[#FAF9F6] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowPasswords((v) => !v)}
              className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#5E5B54] hover:text-[#191816]"
            >
              {showPasswords ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {showPasswords ? t.inspector.hidePasswords : t.inspector.showPasswords}
            </button>
            <button
              type="button"
              onClick={() => handleCopy(jsonText, 'json')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#E5E1D8] bg-white text-[11px] font-medium text-[#191816] hover:bg-[#EFECE5]/60"
            >
              {copiedTab === 'json' ? (
                <Check className="w-3 h-3 text-[#2F6F4E]" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
              {copiedTab === 'json' ? t.inspector.copied : t.inspector.copy}
            </button>
          </div>
          <pre className="max-h-[540px] overflow-auto p-4 bg-[#FAF9F6] font-mono text-[11px] leading-[1.65] text-[#191816]">
            {jsonText}
          </pre>
        </div>
      )}
    </div>
  );
}
