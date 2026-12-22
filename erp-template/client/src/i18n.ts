import type { CurrencyCode, LanguageCode } from './types';

export function formatCurrency(
  amount: number | string | null | undefined,
  currency: CurrencyCode,
  lang: LanguageCode
): string {
  const num = Number(amount ?? 0);
  const safe = Number.isFinite(num) ? num : 0;
  const locale = lang === 'tr' ? 'tr-TR' : 'en-US';
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(safe);
  } catch {
    return `${safe.toFixed(2)} ${currency}`;
  }
}

export function formatNumber(
  value: number | string | null | undefined,
  lang: LanguageCode,
  decimals = 0
): string {
  const num = Number(value ?? 0);
  const safe = Number.isFinite(num) ? num : 0;
  const locale = lang === 'tr' ? 'tr-TR' : 'en-US';
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe);
}

export function formatDate(
  value: string | null | undefined,
  lang: LanguageCode,
  withTime = false
): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  const locale = lang === 'tr' ? 'tr-TR' : 'en-US';
  if (withTime) {
    return d.toLocaleString(locale, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return d.toLocaleDateString(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function parseJsonObject(val: unknown): Record<string, unknown> {
  if (!val) return {};
  if (typeof val === 'object' && !Array.isArray(val)) return val as Record<string, unknown>;
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

export function parseJsonArray<T = unknown>(val: unknown): T[] {
  if (Array.isArray(val)) return val as T[];
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

export const STATUS_LABELS: Record<string, { tr: string; en: string }> = {
  DRAFT: { tr: 'Taslak', en: 'Draft' },
  ORDERED: { tr: 'Sipariş Verildi', en: 'Ordered' },
  RECEIVED: { tr: 'Teslim Alındı', en: 'Received' },
  CONFIRMED: { tr: 'Onaylandı', en: 'Confirmed' },
  SHIPPED: { tr: 'Sevk Edildi', en: 'Shipped' },
  INVOICED: { tr: 'Faturalandı', en: 'Invoiced' },
  ISSUED: { tr: 'Düzenlendi', en: 'Issued' },
  ACCEPTED: { tr: 'Kabul Edildi', en: 'Accepted' },
  SIMULATED_ACCEPTED: { tr: 'Simülasyon Kabul', en: 'Simulated Accepted' },
  SENT: { tr: 'Gönderildi', en: 'Sent' },
  FAILED: { tr: 'Başarısız', en: 'Failed' },
  PAID: { tr: 'Ödendi', en: 'Paid' },
  CANCELLED: { tr: 'İptal', en: 'Cancelled' },
  PENDING: { tr: 'Beklemede', en: 'Pending' },
  APPROVED: { tr: 'Onaylandı', en: 'Approved' },
  REJECTED: { tr: 'Reddedildi', en: 'Rejected' },
  PLANNED: { tr: 'Planlandı', en: 'Planned' },
  IN_PROGRESS: { tr: 'Üretimde', en: 'In Progress' },
  COMPLETED: { tr: 'Tamamlandı', en: 'Completed' },
  POSTED: { tr: 'İşlendi', en: 'Posted' },
  ACTIVE: { tr: 'Aktif', en: 'Active' },
  INACTIVE: { tr: 'Pasif', en: 'Inactive' },
  ON_LEAVE: { tr: 'İzinde', en: 'On Leave' },
  INCOME: { tr: 'Gelir', en: 'Income' },
  EXPENSE: { tr: 'Gider', en: 'Expense' },
  IN: { tr: 'Giriş', en: 'IN' },
  OUT: { tr: 'Çıkış', en: 'OUT' },
  TRANSFER: { tr: 'Transfer', en: 'Transfer' },
  ASSET: { tr: 'Varlık', en: 'Asset' },
  LIABILITY: { tr: 'Borç / Yükümlülük', en: 'Liability' },
  EQUITY: { tr: 'Öz Kaynak', en: 'Equity' },
  REVENUE: { tr: 'Gelir', en: 'Revenue' },
  SA: { tr: 'SA — Yevmiye', en: 'SA — Journal' },
  DR: { tr: 'DR — Müşteri Fatura', en: 'DR — Customer Inv.' },
  KR: { tr: 'KR — Satıcı Fatura', en: 'KR — Vendor Inv.' },
  WE: { tr: 'WE — Mal Girişi', en: 'WE — Goods Receipt' },
  WA: { tr: 'WA — Mal Çıkışı', en: 'WA — Goods Issue' },
  RV: { tr: 'RV — Ters Kayıt', en: 'RV — Reversal' },
};

export function statusLabel(status: string, lang: LanguageCode): string {
  const key = String(status || '').toUpperCase();
  return STATUS_LABELS[key]?.[lang] || status || '—';
}

export const L = (lang: LanguageCode, tr: string, en: string): string => (lang === 'tr' ? tr : en);
