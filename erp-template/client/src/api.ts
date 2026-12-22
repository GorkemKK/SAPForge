export function getSandboxBase(): string {
  if (typeof window === 'undefined') return '';
  const m = window.location.pathname.match(/^(\/sandbox\/[^/]+)/);
  return m ? m[1] : '';
}

export function isSandboxMode(): boolean {
  return getSandboxBase().length > 0;
}

function getTokenKey(): string {
  return `sapforge_token_${getSandboxBase().replace(/\W+/g, '_') || 'local'}`;
}

function resolveApiUrl(path: string): string {
  const base = getSandboxBase();
  if (!base) return path;
  if (path.startsWith(`${base}/`)) return path;
  if (path.startsWith('/')) return `${base}${path}`;
  return `${base}/${path}`;
}

export function getToken(): string | null {
  try {
    return localStorage.getItem(getTokenKey());
  } catch {
    return null;
  }
}

export function setToken(token: string | null): void {
  try {
    const key = getTokenKey();
    if (token) localStorage.setItem(key, token);
    else localStorage.removeItem(key);
  } catch {
    // ignore storage errors
  }
}

export class ApiError extends Error {
  status: number;
  code?: string;
  data?: unknown;
  retryAfter?: string | null;
  constructor(message: string, status: number, data?: unknown, retryAfter?: string | null) {
    super(message);
    this.status = status;
    this.data = data;
    this.retryAfter = retryAfter;
    if (data && typeof data === 'object' && 'error' in data) {
      this.code = String((data as Record<string, unknown>).error);
    }
  }
}

let onUnauthorized: (() => void) | null = null;
let onPasswordChangeRequired: (() => void) | null = null;

export function registerUnauthorizedHandler(cb: () => void) {
  onUnauthorized = cb;
}

export function registerPasswordChangeRequiredHandler(cb: () => void) {
  onPasswordChangeRequired = cb;
}

export async function apiRequest<T = unknown>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const url = resolveApiUrl(path);
  const res = await fetch(url, { ...options, headers });
  const contentType = res.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const data = isJson ? await res.json().catch(() => null) : await res.text().catch(() => '');

  if (res.status === 401 && path !== '/api/auth/login' && path !== '/api/auth/change-password') {
    onUnauthorized?.();
  }

  if (
    res.status === 403 &&
    data &&
    typeof data === 'object' &&
    (data as Record<string, unknown>).error === 'PASSWORD_CHANGE_REQUIRED' &&
    path !== '/api/auth/change-password' &&
    path !== '/api/auth/login'
  ) {
    onPasswordChangeRequired?.();
  }

  if (!res.ok) {
    const msg =
      data && typeof data === 'object' && ('message' in data || 'error' in data)
        ? String(
            (data as Record<string, unknown>).message || (data as Record<string, unknown>).error
          )
        : `HTTP ${res.status}`;
    throw new ApiError(msg, res.status, data, res.headers.get('Retry-After'));
  }

  return data as T;
}

export const api = {
  get: <T = unknown>(path: string) => apiRequest<T>(path),
  post: <T = unknown>(path: string, body?: unknown) =>
    apiRequest<T>(path, {
      method: 'POST',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
  put: <T = unknown>(path: string, body?: unknown) =>
    apiRequest<T>(path, {
      method: 'PUT',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
  patch: <T = unknown>(path: string, body?: unknown) =>
    apiRequest<T>(path, {
      method: 'PATCH',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
  del: <T = unknown>(path: string) => apiRequest<T>(path, { method: 'DELETE' }),
};

/** Defensive helper to unwrap arrays whether backend returns `[...]` or `{ items: [...] }` / `{ materials: [...] }` */
export function unwrapArray<T = unknown>(payload: unknown): T[] {
  if (Array.isArray(payload)) return payload as T[];
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    if (Array.isArray(obj.items)) return obj.items as T[];
    if (Array.isArray(obj.data)) return obj.data as T[];
    for (const v of Object.values(obj)) {
      if (Array.isArray(v)) return v as T[];
    }
  }
  return [];
}

/** Export any array of objects as RFC4180 CSV with UTF-8 BOM (Excel-friendly for Turkish characters) */
export function exportToCsv(
  filename: string,
  headers: Array<{ label: string; value: (row: never) => unknown }>,
  rows: unknown[]
): void {
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v);
    if (/[",\n\r;]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const lines = [
    headers.map((h) => esc(h.label)).join(','),
    ...rows.map((r) => headers.map((h) => esc(h.value(r as never))).join(',')),
  ];
  const bom = '\uFEFF';
  const blob = new Blob([bom + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** Download authenticated JSON backup file */
export async function downloadBackupJson(filename: string): Promise<void> {
  const token = getToken();
  const res = await fetch(resolveApiUrl('/api/admin/export'), {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new ApiError(`Export failed (HTTP ${res.status})`, res.status);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** Download authenticated UBL-TR 1.2 draft XML invoice */
export async function downloadInvoiceUbl(invoiceId: number, invoiceNo: string): Promise<void> {
  const token = getToken();
  const res = await fetch(resolveApiUrl(`/api/sd/invoices/${invoiceId}/ubl`), {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    let msg = `UBL export failed (HTTP ${res.status})`;
    try {
      const parsed = JSON.parse(errText);
      if (parsed?.message || parsed?.error) msg = String(parsed.message || parsed.error);
    } catch {
      // ignore
    }
    throw new ApiError(msg, res.status);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${invoiceNo || `invoice-${invoiceId}`}.xml`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
