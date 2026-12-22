import { statusLabel } from '../../i18n';
import type { LanguageCode } from '../../types';

type Tone = 'positive' | 'critical' | 'negative' | 'info' | 'neutral';

const STATUS_TONE: Record<string, Tone> = {
  RECEIVED: 'positive',
  INVOICED: 'positive',
  ISSUED: 'positive',
  ACCEPTED: 'positive',
  SIMULATED_ACCEPTED: 'positive',
  PAID: 'positive',
  APPROVED: 'positive',
  COMPLETED: 'positive',
  ACTIVE: 'positive',
  POSTED: 'positive',
  INCOME: 'positive',
  IN: 'positive',
  ORDERED: 'info',
  CONFIRMED: 'info',
  SHIPPED: 'info',
  SENT: 'info',
  IN_PROGRESS: 'info',
  PLANNED: 'info',
  TRANSFER: 'info',
  PENDING: 'critical',
  DRAFT: 'neutral',
  ON_LEAVE: 'critical',
  OUT: 'critical',
  CANCELLED: 'negative',
  REJECTED: 'negative',
  FAILED: 'negative',
  INACTIVE: 'negative',
  EXPENSE: 'negative',
  RV: 'critical',
};

const TONE_STYLE: Record<Tone, string> = {
  positive:
    'text-[var(--sap-positive)] bg-[var(--sap-positive-bg)] border-[var(--sap-positive-border)]',
  critical:
    'text-[var(--sap-critical)] bg-[var(--sap-critical-bg)] border-[var(--sap-critical-border)]',
  negative:
    'text-[var(--sap-negative)] bg-[var(--sap-negative-bg)] border-[var(--sap-negative-border)]',
  info: 'text-[var(--sap-info)] bg-[var(--sap-info-bg)] border-[var(--sap-info-border)]',
  neutral: 'text-[var(--sap-text-muted)] bg-[var(--sap-surface-2)] border-[var(--sap-border)]',
};

export function StatusBadge({
  status,
  lang,
  label,
}: {
  status: string;
  lang: LanguageCode;
  label?: string;
}) {
  const tone = STATUS_TONE[String(status || '').toUpperCase()] || 'neutral';
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-xs font-medium whitespace-nowrap ${TONE_STYLE[tone]}`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />
      {label ?? statusLabel(status, lang)}
    </span>
  );
}
