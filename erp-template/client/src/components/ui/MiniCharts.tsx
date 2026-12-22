import { useState } from 'react';
import { formatCurrency } from '../../i18n';
import type { CurrencyCode, LanguageCode } from '../../types';

export const EARTHY_CHART_PALETTE = [
  '#252F2B',
  '#6B4E3D',
  '#D98245',
  '#4E6B52',
  '#8B7B6B',
  '#1B4965',
];

export interface DonutChartItem {
  id: string;
  label: string;
  sublabel?: string;
  value: number;
  color?: string;
}

export interface GroupedVolumeDatum {
  label: string;
  primary: number;
  secondary?: number;
}

/** Interactive editorial donut chart with ring slice isolation and clickable legend */
export function InteractiveDonutChart({
  title,
  subtitle,
  centerLabel,
  items,
  formatValue,
  tabs,
  activeTab,
  onTabChange,
  emptyLabel = 'No data available.',
}: {
  title: string;
  subtitle?: string;
  centerLabel: string;
  items: DonutChartItem[];
  formatValue: (v: number) => string;
  tabs?: Array<{ id: string; label: string }>;
  activeTab?: string;
  onTabChange?: (id: string) => void;
  emptyLabel?: string;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const positiveItems = items.filter((it) => Number(it.value || 0) > 0);
  const total = positiveItems.reduce((sum, it) => sum + Number(it.value || 0), 0);
  const focusedId =
    hoveredId ?? (positiveItems.some((i) => i.id === selectedId) ? selectedId : null);
  const focusedItem = focusedId ? positiveItems.find((i) => i.id === focusedId) || null : null;

  const size = 200;
  const strokeWidth = 26;
  const radius = (size - strokeWidth) / 2 - 4;
  const circumference = 2 * Math.PI * radius;

  let cumulative = 0;
  const segments = positiveItems.map((it, idx) => {
    const val = Number(it.value || 0);
    const ratio = total > 0 ? val / total : 0;
    const dashLen = ratio * circumference;
    const dashOffset = -cumulative * circumference;
    cumulative += ratio;
    return {
      ...it,
      value: val,
      pct: total > 0 ? (val / total) * 100 : 0,
      color: it.color || EARTHY_CHART_PALETTE[idx % EARTHY_CHART_PALETTE.length],
      dashLen,
      dashOffset,
    };
  });

  const handleToggle = (id: string) => {
    setSelectedId((prev) => (prev === id ? null : id));
  };

  return (
    <section className="fiori-card p-5 sm:p-6 flex flex-col gap-5 h-full">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-[var(--sap-text)]">{title}</h3>
          {subtitle && <p className="text-xs text-[var(--sap-text-subtle)] mt-0.5">{subtitle}</p>}
        </div>
        {tabs && tabs.length > 0 && onTabChange && (
          <div className="inline-flex items-center rounded-lg bg-[var(--sap-surface-2)] p-0.5 border border-[var(--sap-border)]">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setSelectedId(null);
                  setHoveredId(null);
                  onTabChange(tab.id);
                }}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === tab.id
                    ? 'bg-[var(--sap-surface)] text-[var(--sap-text)] shadow-xs'
                    : 'text-[var(--sap-text-muted)] hover:text-[var(--sap-text)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {positiveItems.length === 0 || total <= 0 ? (
        <div className="flex-1 min-h-[210px] flex items-center justify-center text-sm text-[var(--sap-text-muted)]">
          {emptyLabel}
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row items-center gap-6 flex-1">
          {/* Thick SVG Ring */}
          <div className="relative shrink-0" style={{ width: size, height: size }}>
            <svg
              viewBox={`0 0 ${size} ${size}`}
              className="w-full h-full -rotate-90"
              role="img"
              aria-label={title}
            >
              <circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke="var(--sap-surface-2)"
                strokeWidth={strokeWidth}
              />
              {segments.map((seg) => {
                const dimmed = focusedId !== null && focusedId !== seg.id;
                return (
                  <g key={seg.id}>
                    <circle
                      cx={size / 2}
                      cy={size / 2}
                      r={radius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth={focusedId === seg.id ? strokeWidth + 3 : strokeWidth}
                      strokeDasharray={`${seg.dashLen} ${circumference}`}
                      strokeDashoffset={seg.dashOffset}
                      strokeLinecap="butt"
                      opacity={dimmed ? 0.28 : 1}
                      className="transition-all duration-200 cursor-pointer"
                      onMouseEnter={() => setHoveredId(seg.id)}
                      onMouseLeave={() => setHoveredId(null)}
                      onClick={() => handleToggle(seg.id)}
                    >
                      <title>{`${seg.label}: ${formatValue(seg.value)} (${seg.pct.toFixed(1)}%)`}</title>
                    </circle>
                    {segments.length > 1 && (
                      <circle
                        cx={size / 2}
                        cy={size / 2}
                        r={radius}
                        fill="none"
                        stroke="var(--sap-surface)"
                        strokeWidth={strokeWidth + 4}
                        strokeDasharray={`2.5 ${circumference}`}
                        strokeDashoffset={seg.dashOffset}
                        className="pointer-events-none"
                      />
                    )}
                  </g>
                );
              })}
            </svg>

            {/* Centered Dynamic Readout */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-5 text-center">
              <span className="text-[10px] font-medium uppercase tracking-wider text-[var(--sap-text-subtle)] truncate max-w-[116px]">
                {focusedItem ? focusedItem.label : centerLabel}
              </span>
              <span className="mt-0.5 text-base font-semibold tracking-[-0.02em] font-mono tabular-nums text-[var(--sap-text)] truncate max-w-[122px]">
                {formatValue(focusedItem ? focusedItem.value : total)}
              </span>
              {focusedItem && (
                <span className="mt-0.5 text-[11px] font-mono font-medium text-[var(--sap-text-muted)]">
                  {((focusedItem.value / total) * 100).toFixed(1)}%
                </span>
              )}
            </div>
          </div>

          {/* Interactive Right-Hand Legend */}
          <ul className="w-full flex-1 space-y-1.5 min-w-0">
            {segments.slice(0, 6).map((seg) => {
              const isActive = focusedId === seg.id;
              const isDimmed = focusedId !== null && !isActive;
              return (
                <li key={seg.id}>
                  <button
                    type="button"
                    onMouseEnter={() => setHoveredId(seg.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() => handleToggle(seg.id)}
                    className={`w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg text-left transition-all cursor-pointer ${
                      isActive
                        ? 'bg-[var(--sap-surface-2)] ring-1 ring-[var(--sap-border-strong)]'
                        : 'hover:bg-[var(--sap-surface-2)]/65'
                    } ${isDimmed ? 'opacity-45' : 'opacity-100'}`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0 border border-black/10 dark:border-white/20"
                        style={{ backgroundColor: seg.color }}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[var(--sap-text)] truncate">
                          {seg.label}
                        </div>
                        {seg.sublabel && (
                          <div className="text-[11px] text-[var(--sap-text-subtle)] truncate">
                            {seg.sublabel}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-mono font-semibold tabular-nums text-[var(--sap-text)]">
                        {formatValue(seg.value)}
                      </div>
                      <div className="text-[10px] font-mono text-[var(--sap-text-subtle)] tabular-nums">
                        {seg.pct.toFixed(1)}%
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

/** Pill-capped vertical grouped bar chart with terracotta peak highlight */
export function GroupedVolumeBarChart({
  title,
  subtitle,
  series,
  primaryLabel,
  secondaryLabel,
  formatValue,
  tabs,
  activeTab,
  onTabChange,
  emptyLabel = 'No data available.',
}: {
  title: string;
  subtitle?: string;
  series: GroupedVolumeDatum[];
  primaryLabel: string;
  secondaryLabel?: string;
  formatValue: (v: number) => string;
  tabs?: Array<{ id: string; label: string }>;
  activeTab?: string;
  onTabChange?: (id: string) => void;
  emptyLabel?: string;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const hasSecondary = Boolean(secondaryLabel) && series.some((d) => d.secondary !== undefined);
  const maxVal = Math.max(
    1,
    ...series.flatMap((d) => [Number(d.primary || 0), Number(d.secondary || 0)])
  );

  let peakIdx = 0;
  let peakVal = -Infinity;
  series.forEach((d, idx) => {
    const v = Number(d.primary || 0);
    if (v > peakVal) {
      peakVal = v;
      peakIdx = idx;
    }
  });

  const width = 560;
  const height = 228;
  const padLeft = 52;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 34;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const groupW = chartW / Math.max(1, series.length);
  const barW = hasSecondary
    ? Math.min(20, Math.max(8, groupW * 0.28))
    : Math.min(28, Math.max(12, groupW * 0.42));

  const ticks = [0, 0.33, 0.66, 1];
  const shortFmt = (v: number) => {
    const abs = Math.abs(v);
    if (abs >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
    if (abs >= 1_000) return `${(v / 1_000).toFixed(0)}K`;
    return `${Math.round(v)}`;
  };

  const activeDatum = hoveredIdx !== null ? series[hoveredIdx] : series[peakIdx];

  return (
    <section className="fiori-card p-5 sm:p-6 flex flex-col gap-4 h-full">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-[var(--sap-text)]">{title}</h3>
          {subtitle && <p className="text-xs text-[var(--sap-text-subtle)] mt-0.5">{subtitle}</p>}
        </div>
        {tabs && tabs.length > 0 && onTabChange ? (
          <div className="inline-flex items-center rounded-lg bg-[var(--sap-surface-2)] p-0.5 border border-[var(--sap-border)]">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-[var(--sap-surface)] text-[var(--sap-text)] shadow-xs'
                    : 'text-[var(--sap-text-muted)] hover:text-[var(--sap-text)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        ) : (
          activeDatum && (
            <div className="text-right shrink-0">
              <div className="text-[11px] font-medium text-[var(--sap-text-subtle)]">
                {activeDatum.label}
                {hoveredIdx === null && peakVal > 0 ? ' · Peak' : ''}
              </div>
              <div className="text-xs font-mono font-semibold tabular-nums text-[var(--sap-text)]">
                {formatValue(activeDatum.primary)}
                {hasSecondary && activeDatum.secondary !== undefined && (
                  <span className="text-[var(--sap-text-muted)] font-normal">
                    {' '}
                    / {formatValue(activeDatum.secondary)}
                  </span>
                )}
              </div>
            </div>
          )
        )}
      </div>

      {/* Subtle legend */}
      <div className="flex flex-wrap items-center gap-4 text-[11px] font-medium text-[var(--sap-text-muted)]">
        <span className="inline-flex items-center gap-1.5">
          <span
            className="w-2.5 h-2.5 rounded-sm"
            style={{ backgroundColor: 'var(--chart-primary)' }}
          />
          {primaryLabel}
        </span>
        {hasSecondary && secondaryLabel && (
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-sm"
              style={{ backgroundColor: 'var(--chart-secondary)' }}
            />
            {secondaryLabel}
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span
            className="w-2.5 h-2.5 rounded-sm"
            style={{ backgroundColor: 'var(--chart-peak)' }}
          />
          Peak
        </span>
      </div>

      {series.length === 0 ? (
        <div className="flex-1 min-h-[190px] flex items-center justify-center text-sm text-[var(--sap-text-muted)]">
          {emptyLabel}
        </div>
      ) : (
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto overflow-visible"
          role="img"
          aria-label={title}
        >
          {ticks.map((t) => {
            const y = padTop + chartH * (1 - t);
            return (
              <g key={t}>
                <line
                  x1={padLeft}
                  x2={width - padRight}
                  y1={y}
                  y2={y}
                  stroke="var(--sap-border)"
                  strokeDasharray={t === 0 ? undefined : '4 4'}
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="11"
                  fill="var(--sap-text-subtle)"
                  className="font-mono"
                >
                  {shortFmt(maxVal * t)}
                </text>
              </g>
            );
          })}

          {series.map((d, i) => {
            const cx = padLeft + groupW * i + groupW / 2;
            const pVal = Math.max(0, Number(d.primary || 0));
            const sVal = Math.max(0, Number(d.secondary || 0));
            const pH = (pVal / maxVal) * chartH;
            const sH = (sVal / maxVal) * chartH;
            const isPeak = i === peakIdx && pVal > 0;
            const isDimmed = hoveredIdx !== null && hoveredIdx !== i;
            const primaryFill = isPeak ? 'var(--chart-peak)' : 'var(--chart-primary)';

            return (
              <g
                key={`${d.label}-${i}`}
                opacity={isDimmed ? 0.45 : 1}
                className="transition-opacity duration-150 cursor-pointer"
                onMouseEnter={() => setHoveredIdx(i)}
                onMouseLeave={() => setHoveredIdx(null)}
              >
                <rect
                  x={cx - groupW * 0.46}
                  y={padTop}
                  width={groupW * 0.92}
                  height={chartH + 22}
                  fill="transparent"
                />
                <rect
                  x={hasSecondary ? cx - barW - 2.5 : cx - barW / 2}
                  y={padTop + chartH - pH}
                  width={barW}
                  height={Math.max(pVal > 0 ? 4 : 0, pH)}
                  rx={4}
                  fill={primaryFill}
                >
                  <title>{`${d.label} — ${primaryLabel}: ${formatValue(pVal)}`}</title>
                </rect>
                {hasSecondary && (
                  <rect
                    x={cx + 2.5}
                    y={padTop + chartH - sH}
                    width={barW}
                    height={Math.max(sVal > 0 ? 4 : 0, sH)}
                    rx={4}
                    fill="var(--chart-secondary)"
                  >
                    <title>{`${d.label} — ${secondaryLabel || ''}: ${formatValue(sVal)}`}</title>
                  </rect>
                )}
                <text
                  x={cx}
                  y={height - 10}
                  textAnchor="middle"
                  fontSize="11"
                  fill={hoveredIdx === i || isPeak ? 'var(--sap-text)' : 'var(--sap-text-subtle)'}
                  fontWeight={hoveredIdx === i || isPeak ? '600' : '500'}
                >
                  {d.label}
                </text>
              </g>
            );
          })}
        </svg>
      )}
    </section>
  );
}

export interface CashflowBarDatum {
  label: string;
  income: number;
  expense: number;
}

export interface TrendPoint {
  label: string;
  value: number;
}

/** Smooth SVG area/line trend chart inspired by executive editorial dashboards */
export function ExecutiveTrendChart({
  data,
  color = 'var(--sap-brand-text)',
  currency,
  lang,
  isCurrency = true,
  height = 210,
}: {
  data: TrendPoint[];
  color?: string;
  currency?: CurrencyCode;
  lang: LanguageCode;
  isCurrency?: boolean;
  height?: number;
}) {
  if (!data || data.length === 0) {
    return (
      <div
        className="flex items-center justify-center text-sm text-[var(--sap-text-muted)]"
        style={{ height }}
      >
        {lang === 'tr'
          ? 'Trend grafiği için yeterli veri yok.'
          : 'Not enough data for trend chart.'}
      </div>
    );
  }

  const pts = data.length === 1 ? [data[0], { ...data[0], label: data[0].label }] : data;
  const maxVal = Math.max(1, ...pts.map((d) => Number(d.value || 0)));
  const minVal = Math.min(0, ...pts.map((d) => Number(d.value || 0)));
  const span = Math.max(1, maxVal - minVal);

  const width = 760;
  const padLeft = 58;
  const padRight = 22;
  const padTop = 18;
  const padBottom = 32;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;

  const coords = pts.map((d, i) => {
    const x = padLeft + (chartW * i) / Math.max(1, pts.length - 1);
    const y = padTop + chartH - ((Number(d.value || 0) - minVal) / span) * chartH;
    return { x, y, label: d.label, value: Number(d.value || 0) };
  });

  // Smooth cubic bezier path
  const linePath = coords.reduce((acc, p, i) => {
    if (i === 0) return `M ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
    const prev = coords[i - 1];
    const cx = ((prev.x + p.x) / 2).toFixed(1);
    return `${acc} C ${cx} ${prev.y.toFixed(1)}, ${cx} ${p.y.toFixed(1)}, ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
  }, '');

  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padTop + chartH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padTop + chartH).toFixed(1)} Z`;

  const gradId = 'exec-area-grad';
  const ticks = [0, 0.33, 0.66, 1];
  const shortFmt = (v: number) => {
    const abs = Math.abs(v);
    const sign = v < 0 ? '-' : '';
    if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)}M`;
    if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(0)}K`;
    return `${sign}${Math.round(abs)}`;
  };

  const formatTip = (v: number) =>
    isCurrency && currency ? formatCurrency(v, currency, lang) : String(Math.round(v * 100) / 100);

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-auto overflow-visible"
      role="img"
      aria-label="Executive Trend Chart"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.18" />
          <stop offset="100%" stopColor={color} stopOpacity="0.01" />
        </linearGradient>
      </defs>

      {ticks.map((t) => {
        const y = padTop + chartH * (1 - t);
        const tickVal = minVal + span * t;
        return (
          <g key={t}>
            <line
              x1={padLeft}
              x2={width - padRight}
              y1={y}
              y2={y}
              stroke="var(--sap-border)"
              strokeDasharray={t === 0 ? undefined : '4 4'}
              strokeWidth="1"
            />
            <text
              x={padLeft - 10}
              y={y + 4}
              textAnchor="end"
              fontSize="11"
              fill="var(--sap-text-subtle)"
              className="font-mono"
            >
              {shortFmt(tickVal)}
            </text>
          </g>
        );
      })}

      <path d={areaPath} fill={`url(#${gradId})`} />
      <path
        d={linePath}
        fill="none"
        stroke={color}
        strokeWidth="2.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {coords.map((p, idx) => (
        <g key={`${p.label}-${idx}`}>
          <circle
            cx={p.x}
            cy={p.y}
            r="3.5"
            fill="var(--sap-surface)"
            stroke={color}
            strokeWidth="2"
          >
            <title>{`${p.label}: ${formatTip(p.value)}`}</title>
          </circle>
          <text
            x={p.x}
            y={height - 10}
            textAnchor="middle"
            fontSize="11"
            fill="var(--sap-text-subtle)"
            fontWeight="500"
          >
            {p.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

/** Refined dual-bar income vs expense chart with soft editorial tones */
export function CashflowBarChart({
  data,
  currency,
  lang,
  height = 220,
}: {
  data: CashflowBarDatum[];
  currency: CurrencyCode;
  lang: LanguageCode;
  height?: number;
}) {
  if (!data || data.length === 0) {
    return (
      <div
        className="flex items-center justify-center text-sm text-[var(--sap-text-muted)]"
        style={{ height }}
      >
        {lang === 'tr' ? 'Grafik için yeterli veri yok.' : 'Not enough data for chart.'}
      </div>
    );
  }

  const maxVal = Math.max(
    1,
    ...data.flatMap((d) => [Number(d.income || 0), Number(d.expense || 0)])
  );

  const width = 640;
  const padLeft = 60;
  const padRight = 20;
  const padTop = 18;
  const padBottom = 34;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const groupW = chartW / Math.max(1, data.length);
  const barW = Math.min(20, Math.max(8, groupW * 0.22));

  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const shortFmt = (v: number) => {
    if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
    if (v >= 1_000) return `${(v / 1_000).toFixed(0)}K`;
    return `${Math.round(v)}`;
  };

  return (
    <div className="w-full">
      <div className="flex items-center justify-end gap-4 mb-2 text-xs font-medium text-[var(--sap-text-muted)]">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[var(--sap-positive)]" />
          {lang === 'tr' ? 'Gelir' : 'Income'}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[var(--sap-critical)]" />
          {lang === 'tr' ? 'Gider' : 'Expense'}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto overflow-visible"
        role="img"
        aria-label="Income vs Expense Comparison"
      >
        {ticks.map((t) => {
          const y = padTop + chartH * (1 - t);
          return (
            <g key={t}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke="var(--sap-border)"
                strokeDasharray={t === 0 ? undefined : '4 4'}
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                fontSize="11"
                fill="var(--sap-text-subtle)"
                className="font-mono"
              >
                {shortFmt(maxVal * t)}
              </text>
            </g>
          );
        })}

        {data.map((d, i) => {
          const cx = padLeft + groupW * i + groupW / 2;
          const incH = Math.max(0, (Number(d.income || 0) / maxVal) * chartH);
          const expH = Math.max(0, (Number(d.expense || 0) / maxVal) * chartH);
          return (
            <g key={d.label + i}>
              <rect
                x={cx - barW - 2.5}
                y={padTop + chartH - incH}
                width={barW}
                height={incH}
                rx={4}
                fill="var(--sap-positive)"
                opacity={0.9}
              >
                <title>{`${d.label} — ${lang === 'tr' ? 'Gelir' : 'Income'}: ${formatCurrency(
                  d.income,
                  currency,
                  lang
                )}`}</title>
              </rect>
              <rect
                x={cx + 2.5}
                y={padTop + chartH - expH}
                width={barW}
                height={expH}
                rx={4}
                fill="var(--sap-critical)"
                opacity={0.85}
              >
                <title>{`${d.label} — ${lang === 'tr' ? 'Gider' : 'Expense'}: ${formatCurrency(
                  d.expense,
                  currency,
                  lang
                )}`}</title>
              </rect>
              <text
                x={cx}
                y={height - 10}
                textAnchor="middle"
                fontSize="11"
                fill="var(--sap-text-subtle)"
                fontWeight="500"
              >
                {d.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** Segmented 6px horizontal health distribution bar (Customer Success aesthetic) */
export function SegmentedHealthBar({
  segments,
}: {
  segments: Array<{ key: string; label: string; count: number; color: string }>;
}) {
  const total = Math.max(
    1,
    segments.reduce((s, seg) => s + seg.count, 0)
  );
  return (
    <div className="space-y-2.5">
      <div className="h-1.5 w-full rounded-full bg-[var(--sap-surface-2)] overflow-hidden flex gap-0.5">
        {segments
          .filter((seg) => seg.count > 0)
          .map((seg) => (
            <div
              key={seg.key}
              style={{
                width: `${(seg.count / total) * 100}%`,
                backgroundColor: seg.color,
              }}
              className="h-full first:rounded-l-full last:rounded-r-full transition-all"
              title={`${seg.label}: ${seg.count}`}
            />
          ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs">
        {segments.map((seg) => (
          <div key={seg.key} className="inline-flex items-center gap-1.5">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: seg.color }}
            />
            <span className="text-[var(--sap-text-muted)]">{seg.label}</span>
            <span className="font-mono font-semibold tabular-nums text-[var(--sap-text)]">
              {seg.count}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function StockLevelChart({
  items,
  lang,
  height = 210,
}: {
  items: Array<{ label: string; qty: number; min: number }>;
  lang: LanguageCode;
  height?: number;
}) {
  if (!items || items.length === 0) {
    return (
      <div
        className="flex items-center justify-center text-sm text-[var(--sap-text-muted)]"
        style={{ height }}
      >
        {lang === 'tr' ? 'Stok verisi yok.' : 'No stock data.'}
      </div>
    );
  }
  const top = items.slice(0, 7);
  const maxVal = Math.max(1, ...top.flatMap((d) => [d.qty, d.min]));

  return (
    <div className="space-y-3 py-1">
      {top.map((item) => {
        const pct = Math.min(100, Math.round((item.qty / maxVal) * 100));
        const minPct = Math.min(100, Math.round((item.min / maxVal) * 100));
        const isLow = item.qty <= item.min;
        return (
          <div key={item.label} className="space-y-1">
            <div className="flex items-center justify-between text-xs gap-2">
              <span className="font-medium truncate text-[var(--sap-text)]">{item.label}</span>
              <span
                className={`font-mono tabular-nums font-semibold shrink-0 ${
                  isLow ? 'text-[var(--sap-negative)]' : 'text-[var(--sap-text-muted)]'
                }`}
              >
                {item.qty} / {lang === 'tr' ? 'min' : 'min'} {item.min}
              </span>
            </div>
            <div className="relative h-1.5 rounded-full bg-[var(--sap-surface-2)] overflow-hidden">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${Math.max(4, pct)}%`,
                  backgroundColor: isLow ? 'var(--sap-negative)' : 'var(--sap-positive)',
                }}
              />
              {item.min > 0 && (
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-[var(--sap-critical)]"
                  style={{ left: `${minPct}%` }}
                  title={`Min: ${item.min}`}
                />
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
