import type { TCodeId } from '../../types';

export function PageHeader({
  tcode,
  title,
  subtitle,
  actions,
}: {
  tcode: TCodeId;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
      <div className="min-w-0">
        <div className="flex items-center gap-2.5 flex-wrap">
          <span
            className="inline-flex items-center px-2 py-0.5 rounded-md font-mono text-xs font-bold tracking-wide"
            style={{
              backgroundColor: 'var(--sap-brand-soft)',
              color: 'var(--sap-brand-text)',
              border: '1px solid var(--sap-brand-border)',
            }}
          >
            {tcode}
          </span>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-[-0.025em] text-[var(--sap-text)]">
            {title}
          </h1>
        </div>
        {subtitle && <p className="text-sm text-[var(--sap-text-muted)] mt-1">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2 flex-wrap">{actions}</div>}
    </div>
  );
}
