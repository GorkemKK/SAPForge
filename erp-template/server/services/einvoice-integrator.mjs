import crypto from 'node:crypto';
import dns from 'node:dns';
import net from 'node:net';
import { httpError, sanitizeText } from '../http-utils.mjs';
import { buildInvoiceUblXml } from './einvoice-ubl.mjs';

export const SUPPORTED_PROVIDERS = [
  'DRY_RUN',
  'CUSTOM_REST',
  'QNB_EFINANS',
  'UYUMSOFT',
  'LOGO',
  'SOVOS_FORIBA',
  'PARASUT',
];

const VALID_MODES = ['DRY_RUN', 'WEBHOOK'];
const VALID_ENVS = ['TEST', 'PROD'];

export function maskApiKey(rawKey) {
  const key = String(rawKey || '');
  if (!key) return '';
  if (key.length <= 4) return '****';
  return `****${key.slice(-4)}`;
}

function parseIpv4Octets(ip) {
  const parts = String(ip || '').split('.');
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : NaN));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return nums;
}

function isBlockedIpv4Octets([a, b], allowLocal) {
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 127) return !allowLocal; // 127.0.0.0/8 loopback
  if (a === 10) return true; // RFC 1918
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a === 169 && b === 254) return true; // Link-local / metadata 169.254.0.0/16
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC 1918
  if (a === 192 && b === 168) return true; // RFC 1918
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

function expandIpv6ToBytes(ip) {
  let clean = String(ip || '')
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .split('%')[0];
  if (!clean.includes(':')) return null;

  // Replace trailing dotted IPv4 (e.g. ::ffff:127.0.0.1) with two 16-bit hex groups
  const lastColon = clean.lastIndexOf(':');
  const tail = clean.slice(lastColon + 1);
  if (tail.includes('.')) {
    const octets = parseIpv4Octets(tail);
    if (!octets) return null;
    const hi = ((octets[0] << 8) | octets[1]).toString(16);
    const lo = ((octets[2] << 8) | octets[3]).toString(16);
    clean = `${clean.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const sides = clean.split('::');
  if (sides.length > 2) return null;
  const left = sides[0] ? sides[0].split(':') : [];
  const right = sides.length === 2 && sides[1] ? sides[1].split(':') : [];
  const missing = sides.length === 2 ? 8 - (left.length + right.length) : 0;
  if (missing < 0 || (sides.length === 1 && left.length !== 8)) return null;
  const groups = [...left, ...Array(missing).fill('0'), ...right];
  if (groups.length !== 8) return null;

  const bytes = new Uint8Array(16);
  for (let i = 0; i < 8; i++) {
    if (!/^[0-9a-f]{1,4}$/.test(groups[i])) return null;
    const val = parseInt(groups[i], 16);
    bytes[i * 2] = (val >> 8) & 0xff;
    bytes[i * 2 + 1] = val & 0xff;
  }
  return bytes;
}

function isPrivateIpAddress(ip, allowLocal) {
  const ipVer = net.isIP(ip);
  if (ipVer === 4) {
    const octets = parseIpv4Octets(ip);
    return !octets || isBlockedIpv4Octets(octets, allowLocal);
  }
  if (ipVer === 6) {
    const b = expandIpv6ToBytes(ip);
    if (!b) return true;
    const allZeroPrefix10 = b.slice(0, 10).every((v) => v === 0);
    const allZeroPrefix12 = allZeroPrefix10 && b[10] === 0 && b[11] === 0;
    // :: unspecified
    if (allZeroPrefix12 && b[12] === 0 && b[13] === 0 && b[14] === 0 && b[15] === 0) return true;
    // ::1 loopback
    if (allZeroPrefix12 && b[12] === 0 && b[13] === 0 && b[14] === 0 && b[15] === 1) {
      return !allowLocal;
    }
    // IPv4-mapped IPv6 (::ffff:a.b.c.d or ::ffff:xxxx:xxxx)
    if (allZeroPrefix10 && b[10] === 0xff && b[11] === 0xff) {
      return isBlockedIpv4Octets([b[12], b[13], b[14], b[15]], allowLocal);
    }
    // ULA fc00::/7
    if ((b[0] & 0xfe) === 0xfc) return true;
    // Link-local fe80::/10
    if (b[0] === 0xfe && (b[1] & 0xc0) === 0x80) return true;
    // Multicast ff00::/8
    if (b[0] === 0xff) return true;
    return false;
  }
  return false;
}

function isPrivateOrSsrfHost(hostname, allowLocal) {
  const host = String(hostname || '')
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '');
  if (!host) return true;

  if (host === 'localhost' || host.endsWith('.localhost')) {
    return !allowLocal;
  }
  if (net.isIP(host) !== 0) {
    return isPrivateIpAddress(host, allowLocal);
  }
  // Reject non-dotted / decimal / hex shorthand IPv4 literals (e.g. 2130706433, 0x7f000001)
  if (/^(0x[0-9a-f]+|\d+)$/i.test(host)) {
    return true;
  }
  return false;
}

async function assertPublicDns(hostname, allowLocal) {
  const host = String(hostname || '')
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '');
  if (!host || net.isIP(host) !== 0) return;
  if ((host === 'localhost' || host.endsWith('.localhost')) && allowLocal) return;

  let records;
  try {
    records = await dns.promises.lookup(host, { all: true });
  } catch {
    throw httpError(422, 'INVALID_ENDPOINT_URL', 'Endpoint hostname could not be resolved');
  }
  if (!Array.isArray(records) || records.length === 0) {
    throw httpError(422, 'INVALID_ENDPOINT_URL', 'Endpoint hostname resolved to no addresses');
  }
  for (const rec of records) {
    if (isPrivateIpAddress(rec.address, allowLocal)) {
      throw httpError(
        422,
        'INVALID_ENDPOINT_URL',
        'Endpoint hostname resolves to a disallowed private or loopback address'
      );
    }
  }
}

export function validateIntegratorUrl(rawUrl, required = true) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    if (required) {
      throw httpError(422, 'INVALID_ENDPOINT_URL', 'Endpoint URL is required when mode is WEBHOOK');
    }
    return '';
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw httpError(422, 'INVALID_ENDPOINT_URL', 'Endpoint URL is not a valid URL');
  }

  const allowLocal = process.env.ALLOW_LOCAL_WEBHOOK === '1';
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const isLocalHost = host === 'localhost' || host === '::1' || /^127\./.test(host);

  if (parsed.protocol === 'http:') {
    if (!(allowLocal && isLocalHost)) {
      throw httpError(422, 'INVALID_ENDPOINT_URL', 'Endpoint URL must use HTTPS');
    }
  } else if (parsed.protocol !== 'https:') {
    throw httpError(422, 'INVALID_ENDPOINT_URL', 'Endpoint URL must use HTTPS');
  }

  if (isPrivateOrSsrfHost(parsed.hostname, allowLocal)) {
    throw httpError(
      422,
      'INVALID_ENDPOINT_URL',
      'Endpoint URL points to a disallowed private or loopback address'
    );
  }

  return parsed.toString();
}

export async function getIntegratorConfig(db, { maskSecret = true } = {}) {
  const row = await db.queryOne('SELECT * FROM erp_integrations WHERE key = ?', ['einvoice']);
  if (!row) {
    return {
      key: 'einvoice',
      provider: 'DRY_RUN',
      mode: 'DRY_RUN',
      endpoint_url: '',
      api_key: '',
      has_api_key: false,
      sender_alias: '',
      environment: 'TEST',
      updated_by: '',
      updated_at: null,
    };
  }

  const rawKey = String(row.api_key || '');
  return {
    key: row.key,
    provider: row.provider || 'DRY_RUN',
    mode: row.mode || 'DRY_RUN',
    endpoint_url: row.endpoint_url || '',
    api_key: maskSecret ? maskApiKey(rawKey) : rawKey,
    has_api_key: rawKey.length > 0,
    sender_alias: row.sender_alias || '',
    environment: row.environment || 'TEST',
    updated_by: row.updated_by || '',
    updated_at: row.updated_at || null,
  };
}

export async function saveIntegratorConfig(db, payload = {}, user = null) {
  const existing = await getIntegratorConfig(db, { maskSecret: false });

  const mode = String(payload.mode ?? existing.mode ?? 'DRY_RUN').toUpperCase();
  if (!VALID_MODES.includes(mode)) {
    throw httpError(422, 'INVALID_MODE', `Mode must be one of: ${VALID_MODES.join(', ')}`);
  }

  const provider = String(payload.provider ?? existing.provider ?? 'DRY_RUN').toUpperCase();
  if (!SUPPORTED_PROVIDERS.includes(provider)) {
    throw httpError(
      422,
      'INVALID_PROVIDER',
      `Provider must be one of: ${SUPPORTED_PROVIDERS.join(', ')}`
    );
  }

  const environment = String(payload.environment ?? existing.environment ?? 'TEST').toUpperCase();
  if (!VALID_ENVS.includes(environment)) {
    throw httpError(
      422,
      'INVALID_ENVIRONMENT',
      `Environment must be one of: ${VALID_ENVS.join(', ')}`
    );
  }

  const rawUrl = payload.endpoint_url ?? existing.endpoint_url ?? '';
  const endpointUrl = validateIntegratorUrl(rawUrl, mode === 'WEBHOOK');

  let apiKey = existing.api_key || '';
  if (payload.clear_api_key === true) {
    apiKey = '';
  } else if (typeof payload.api_key === 'string') {
    const candidate = payload.api_key.trim();
    if (candidate && !candidate.startsWith('****')) {
      apiKey = candidate;
    }
  }

  const senderAlias = sanitizeText(payload.sender_alias ?? existing.sender_alias ?? '', 200);
  const now = new Date().toISOString();
  const updatedBy = user?.name || user?.email || 'System';

  await db.execute(
    `INSERT INTO erp_integrations (key, provider, mode, endpoint_url, api_key, sender_alias, environment, updated_by, updated_at)
     VALUES ('einvoice', ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (key) DO UPDATE SET
       provider = excluded.provider,
       mode = excluded.mode,
       endpoint_url = excluded.endpoint_url,
       api_key = excluded.api_key,
       sender_alias = excluded.sender_alias,
       environment = excluded.environment,
       updated_by = excluded.updated_by,
       updated_at = excluded.updated_at`,
    [provider, mode, endpointUrl, apiKey, senderAlias, environment, updatedBy, now]
  );

  return getIntegratorConfig(db, { maskSecret: true });
}

export async function testIntegratorConnection(db, erpConfig = {}) {
  const settings = await getIntegratorConfig(db, { maskSecret: false });

  if (settings.mode === 'DRY_RUN') {
    return {
      ok: true,
      mode: 'DRY_RUN',
      provider: settings.provider,
      status: 200,
      message: 'Simulation mode active',
    };
  }

  const url = validateIntegratorUrl(settings.endpoint_url, true);
  const parsedUrl = new URL(url);
  await assertPublicDns(parsedUrl.hostname, process.env.ALLOW_LOCAL_WEBHOOK === '1');
  const headers = {
    'Content-Type': 'application/json',
  };
  if (settings.api_key) {
    headers.Authorization = `Bearer ${settings.api_key}`;
    headers['X-API-Key'] = settings.api_key;
  }

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      redirect: 'error',
      body: JSON.stringify({
        type: 'PING',
        provider: settings.provider,
        companyCode: erpConfig?.company?.companyCode || '1000',
        environment: settings.environment,
      }),
      signal: AbortSignal.timeout(5000),
    });
    const text = (await res.text()).slice(0, 300);
    return {
      ok: res.ok,
      mode: 'WEBHOOK',
      provider: settings.provider,
      status: res.status,
      message: res.ok ? text || 'Connection successful' : text || `HTTP ${res.status}`,
    };
  } catch (err) {
    return {
      ok: false,
      mode: 'WEBHOOK',
      provider: settings.provider,
      status: 0,
      message: err?.message || 'Connection failed',
    };
  }
}

export async function sendInvoiceToIntegrator(db, invoice, erpConfig = {}, user = null) {
  if (!invoice) {
    throw httpError(404, 'INVOICE_NOT_FOUND', 'Invoice not found');
  }
  if (invoice.status === 'CANCELLED') {
    throw httpError(409, 'INVOICE_CANCELLED', 'Cancelled invoices cannot be sent to an integrator');
  }

  const settings = await getIntegratorConfig(db, { maskSecret: false });
  const xml = buildInvoiceUblXml(invoice, erpConfig?.company || {}, erpConfig?.localization || {});
  const requestId = `REQ-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const now = new Date().toISOString();
  const createdBy = user?.name || user?.email || 'System';

  let status = 'FAILED';
  let responseCode = null;
  let responseMessage = '';
  let invoiceEinvoiceStatus = 'FAILED';

  if (settings.mode === 'DRY_RUN') {
    status = 'SIMULATED_ACCEPTED';
    responseCode = 200;
    responseMessage = 'Simulated acceptance in DRY_RUN mode (unsigned UBL-TR 1.2 draft)';
    invoiceEinvoiceStatus = 'ACCEPTED';
  } else {
    const url = validateIntegratorUrl(settings.endpoint_url, true);
    const parsedUrl = new URL(url);
    await assertPublicDns(parsedUrl.hostname, process.env.ALLOW_LOCAL_WEBHOOK === '1');
    const headers = {
      'Content-Type': 'application/json',
      'X-Request-Id': requestId,
    };
    if (settings.api_key) {
      headers.Authorization = `Bearer ${settings.api_key}`;
      headers['X-API-Key'] = settings.api_key;
    }

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers,
        redirect: 'error',
        body: JSON.stringify({
          invoice_no: invoice.invoice_no,
          uuid: invoice.uuid || '',
          profile_id: 'TEMELFATURA',
          provider: settings.provider,
          environment: settings.environment,
          sender_alias: settings.sender_alias || '',
          xml,
        }),
        signal: AbortSignal.timeout(8000),
      });
      responseCode = res.status;
      const text = (await res.text()).slice(0, 500);
      responseMessage = text || `HTTP ${res.status}`;
      if (res.ok) {
        let accepted = false;
        try {
          const parsed = JSON.parse(text);
          accepted =
            parsed?.status === 'ACCEPTED' || parsed?.accepted === true || parsed?.ok === true;
        } catch {
          accepted = false;
        }
        status = accepted ? 'ACCEPTED' : 'SENT';
        invoiceEinvoiceStatus = status;
      } else {
        status = 'FAILED';
        invoiceEinvoiceStatus = 'FAILED';
      }
    } catch (err) {
      status = 'FAILED';
      responseCode = 0;
      responseMessage = String(err?.message || 'Network error').slice(0, 500);
      invoiceEinvoiceStatus = 'FAILED';
    }
  }

  const txIns = await db.execute(
    `INSERT INTO einvoice_transmissions (
      invoice_id, invoice_no, uuid, provider, mode, status, request_id,
      response_code, response_message, created_by, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      invoice.id,
      invoice.invoice_no,
      invoice.uuid || '',
      settings.provider,
      settings.mode,
      status,
      requestId,
      responseCode,
      responseMessage,
      createdBy,
      now,
    ]
  );

  await db.execute(
    `UPDATE sd_invoices
     SET einvoice_status = ?, einvoice_sent_at = ?
     WHERE id = ?`,
    [invoiceEinvoiceStatus, now, invoice.id]
  );

  const transmission = await db.queryOne('SELECT * FROM einvoice_transmissions WHERE id = ?', [
    txIns.insertId,
  ]);
  return {
    transmission,
    einvoice_status: invoiceEinvoiceStatus,
    einvoice_sent_at: now,
  };
}
