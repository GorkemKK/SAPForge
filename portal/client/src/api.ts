import type { GuideHtmlResponse, PresetItem, SapForgeConfig, ValidationResponse } from './types';

export interface SystemCheckResult {
  nodeVersion: string;
  nodeReady: boolean;
  sqliteReady: boolean;
  dockerInstalled: boolean;
  dockerRunning: boolean;
}

export interface SandboxLaunchResult {
  ok: boolean;
  id: string;
  url: string;
  adminEmail: string;
  expiresInMinutes: number;
}

export interface PreviewSchemaResult {
  sql: string;
  tables: string[];
}

async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = await res.json();
      if (typeof data?.message === 'string' && data.message.trim()) return data.message;
      if (typeof data?.error === 'string' && data.error.trim()) return data.error;
      if (Array.isArray(data?.errors) && data.errors.length > 0) {
        return data.errors
          .map((e: { message?: string }) => e.message)
          .filter(Boolean)
          .join(' · ');
      }
    } else {
      const text = await res.text();
      if (text.trim()) return text.slice(0, 220);
    }
  } catch {
    // ignore parse errors
  }
  return fallback;
}

export async function fetchSystemCheck(): Promise<SystemCheckResult | null> {
  try {
    const res = await fetch('/api/system-check');
    if (!res.ok) return null;
    const data = await res.json();
    if (typeof data?.sqliteReady !== 'boolean') return null;
    return data as SystemCheckResult;
  } catch {
    return null;
  }
}

export async function fetchPresets(): Promise<PresetItem[]> {
  const res = await fetch('/api/presets');
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to fetch presets.'));
  }
  const data = await res.json();
  if (!Array.isArray(data?.presets)) {
    throw new Error('Invalid preset response.');
  }
  return data.presets as PresetItem[];
}

export async function validateConfig(config: SapForgeConfig): Promise<ValidationResponse> {
  const res = await fetch('/api/validate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(config),
  });
  if (res.status === 400 || res.ok) {
    const data = await res.json();
    if (typeof data?.valid === 'boolean') {
      return data as ValidationResponse;
    }
  }
  const message = await parseErrorMessage(res, 'Validation endpoint unavailable.');
  throw new Error(message);
}

export async function launchSandbox(config: SapForgeConfig): Promise<SandboxLaunchResult> {
  const res = await fetch('/api/sandbox', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(config),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to launch live sandbox.'));
  }
  return (await res.json()) as SandboxLaunchResult;
}

export async function fetchPreviewSchema(
  config: SapForgeConfig,
  signal?: AbortSignal
): Promise<PreviewSchemaResult> {
  const res = await fetch('/api/preview-schema', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(config),
    signal,
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Schema preview service unavailable.'));
  }
  const data = await res.json();
  if (typeof data?.sql !== 'string') {
    throw new Error('Invalid schema preview response.');
  }
  return {
    sql: data.sql,
    tables: Array.isArray(data.tables) ? data.tables : [],
  };
}

export async function fetchGuideHtml(config: SapForgeConfig): Promise<GuideHtmlResponse> {
  const res = await fetch('/api/guide-html', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(config),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to generate setup guide.'));
  }
  return (await res.json()) as GuideHtmlResponse;
}

export async function generateAndDownloadZip(config: SapForgeConfig): Promise<string> {
  const res = await fetch('/api/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(config),
  });

  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to generate the SAP ERP package.'));
  }

  const blob = await res.blob();
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="?([^";]+)"?/i);
  const filename = match?.[1] || `${config.company.slug || 'sapforge'}-sap-erp.zip`;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);

  return filename;
}

export function triggerTextDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
