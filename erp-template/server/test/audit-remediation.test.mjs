import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { getAppSecret, verifyToken } from '../auth.mjs';
import { buildInvoiceUblXml } from '../services/einvoice-ubl.mjs';
import { validateIntegratorUrl } from '../services/einvoice-integrator.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_DIR = path.resolve(__dirname, '..');
const SERVER_ENTRY = path.join(SERVER_DIR, 'server.mjs');

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close(() => resolve(addr.port));
    });
  });
}

async function waitForHealth(baseUrl, timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(`${baseUrl}/api/health`);
      if (r.ok) return await r.json();
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Server at ${baseUrl} did not become healthy`);
}

async function stopServer(proc) {
  if (!proc || proc.exitCode !== null) return;
  proc.kill('SIGTERM');
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch {
        // ignore
      }
      resolve();
    }, 3000);
    proc.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

test('audit unit: verifyToken rejects non-HS256 alg even with valid HMAC', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-alg-'));
  process.env.ERP_DATA_DIR = tmpDir;
  try {
    const secret = getAppSecret();
    const header = Buffer.from(JSON.stringify({ alg: 'HS512', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({ sub: 1, exp: Math.floor(Date.now() / 1000) + 3600 })
    ).toString('base64url');
    const sig = crypto
      .createHmac('sha256', secret)
      .update(`${header}.${payload}`)
      .digest('base64url');
    assert.equal(verifyToken(`${header}.${payload}.${sig}`), null);
  } finally {
    delete process.env.ERP_DATA_DIR;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('audit unit: SSRF blocks IPv4-mapped IPv6, hex, ULA, link-local, CGNAT, and shorthand IPs', () => {
  const prev = process.env.ALLOW_LOCAL_WEBHOOK;
  delete process.env.ALLOW_LOCAL_WEBHOOK;
  try {
    const blocked = [
      'https://[::ffff:127.0.0.1]/',
      'https://[::ffff:7f00:1]/',
      'https://[::ffff:169.254.169.254]/',
      'https://[::ffff:a9fe:a9fe]/',
      'https://[::ffff:10.0.0.1]/',
      'https://[fc00::1]/',
      'https://[fd12:3456::1]/',
      'https://[fe80::1]/',
      'https://[ff02::1]/',
      'https://100.64.0.1/',
      'https://0.0.0.0/',
      'https://[::1]/',
      'https://[::]/',
      'https://2130706433/',
      'https://0x7f000001/',
      'http://127.0.0.1:3001/',
      'file:///etc/passwd',
    ];
    for (const url of blocked) {
      assert.throws(
        () => validateIntegratorUrl(url, true),
        (err) => err.statusCode === 422 && err.errorCode === 'INVALID_ENDPOINT_URL',
        `Expected SSRF block for ${url}`
      );
    }
    assert.equal(
      validateIntegratorUrl('https://api.example.com/einvoice', true),
      'https://api.example.com/einvoice'
    );
  } finally {
    if (prev !== undefined) process.env.ALLOW_LOCAL_WEBHOOK = prev;
  }
});

test('audit unit: multi-line UBL-TR 1.2 VAT totals reconcile 0.01 residue with invoice & FI DR', () => {
  const xml = buildInvoiceUblXml(
    {
      invoice_no: 'TST2026000000001',
      uuid: '123e4567-e89b-12d3-a456-426614174000',
      issue_date: '2026-12-22',
      created_at: '2026-12-22T10:00:00.000Z',
      currency: 'TRY',
      vat_rate: 20,
      subtotal: 30.06,
      vat_amount: 6.01,
      total_amount: 36.07,
      customer_name: 'Test Buyer',
      customer_tax_id: '1234567890',
      items: [
        { description: 'L1', qty: 1, unit: 'ADET', unit_price: 10.02 },
        { description: 'L2', qty: 1, unit: 'ADET', unit_price: 10.02 },
        { description: 'L3', qty: 1, unit: 'ADET', unit_price: 10.02 },
      ],
    },
    { name: 'Seller', taxId: '1234567890' },
    { currency: 'TRY', vatRate: 20 }
  );

  assert.ok(
    xml.includes('<cbc:LineExtensionAmount currencyID="TRY">30.06</cbc:LineExtensionAmount>')
  );
  assert.ok(xml.includes('<cbc:TaxAmount currencyID="TRY">6.01</cbc:TaxAmount>'));
  assert.ok(xml.includes('<cbc:PayableAmount currencyID="TRY">36.07</cbc:PayableAmount>'));

  const lineTaxes = [
    ...xml.matchAll(
      /<cac:InvoiceLine>[\s\S]*?<cbc:TaxAmount currencyID="TRY">([\d.]+)<\/cbc:TaxAmount>/g
    ),
  ].map((m) => Number(m[1]));
  assert.equal(lineTaxes.length, 3);
  const sumLineTaxes = Math.round(lineTaxes.reduce((a, b) => a + b, 0) * 100) / 100;
  assert.equal(sumLineTaxes, 6.01);
});

test('audit integration: RBAC, 413 body limit, XFF ignored, qty validation, WO status guard, MMBE sync', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-aud-'));
  const cfgPath = path.join(tmpDir, 'erp.config.json');
  const dataDir = path.join(tmpDir, 'data');
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;

  fs.writeFileSync(
    cfgPath,
    JSON.stringify({
      company: {
        name: 'Audit Test A.Ş.',
        slug: 'audit-test',
        companyCode: '9000',
        sector: 'Üretim',
        taxId: '1234567890',
        primaryColor: '#1E3A2F',
        logoText: 'AT',
      },
      localization: { language: 'tr', currency: 'TRY', vatRate: 20 },
      modules: ['MM', 'SD', 'FI', 'HR', 'PP'],
      customFields: [],
      users: [
        {
          name: 'Admin',
          email: 'admin@aud.local',
          password: 'Password123',
          role: 'ADMIN',
          department: 'IT',
        },
        {
          name: 'Viewer',
          email: 'viewer@aud.local',
          password: 'Password123',
          role: 'VIEWER',
          department: 'Audit',
        },
        {
          name: 'MM User',
          email: 'mm@aud.local',
          password: 'Password123',
          role: 'MM_USER',
          department: 'Warehouse',
        },
      ],
      deployment: {
        dbType: 'sqlite',
        targetOs: 'both',
        port,
        includeDemoData: true,
        appTitle: 'Audit ERP',
      },
    })
  );

  const proc = spawn(process.execPath, [SERVER_ENTRY], {
    cwd: SERVER_DIR,
    env: {
      ...process.env,
      PORT: String(port),
      ERP_CONFIG_PATH: cfgPath,
      ERP_DATA_DIR: dataDir,
      ERP_SANDBOX: '1',
      LOG_LEVEL: 'silent',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    await waitForHealth(baseUrl);

    const login = async (email) => {
      const r = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: 'Password123' }),
      });
      assert.equal(r.status, 200);
      return (await r.json()).token;
    };

    const adminToken = await login('admin@aud.local');
    const viewerToken = await login('viewer@aud.local');
    const mmToken = await login('mm@aud.local');

    const adminH = { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` };
    const viewerH = { 'Content-Type': 'application/json', Authorization: `Bearer ${viewerToken}` };
    const mmH = { 'Content-Type': 'application/json', Authorization: `Bearer ${mmToken}` };

    // 1. RBAC: VIEWER strictly read-only on modules & denied admin GETs
    for (const ep of [
      '/api/mm/materials',
      '/api/sd/customers',
      '/api/fi/documents',
      '/api/hr/employees',
      '/api/pp/boms',
    ]) {
      const r = await fetch(`${baseUrl}${ep}`, { method: 'POST', headers: viewerH, body: '{}' });
      assert.equal(r.status, 403, `VIEWER POST ${ep} should be 403`);
    }
    for (const ep of [
      '/api/admin/users',
      '/api/admin/audit-logs',
      '/api/admin/integrations/einvoice',
    ]) {
      const r = await fetch(`${baseUrl}${ep}`, { headers: viewerH });
      assert.equal(r.status, 403, `VIEWER GET ${ep} should be 403`);
    }
    // VIEWER can still read module lists, network info, and change documents
    assert.equal((await fetch(`${baseUrl}/api/mm/materials`, { headers: viewerH })).status, 200);
    assert.equal((await fetch(`${baseUrl}/api/admin/network`, { headers: viewerH })).status, 200);
    assert.equal(
      (await fetch(`${baseUrl}/api/admin/change-documents`, { headers: viewerH })).status,
      200
    );

    // MM_USER denied on FI/HR/SD/PP mutations, allowed on MM
    assert.equal(
      (await fetch(`${baseUrl}/api/fi/documents`, { method: 'POST', headers: mmH, body: '{}' }))
        .status,
      403
    );
    const matRes = await fetch(`${baseUrl}/api/mm/materials`, {
      method: 'POST',
      headers: mmH,
      body: JSON.stringify({
        code: 'AUD-MAT',
        name: 'Audit Part',
        unit: 'ADET',
        stock_qty: 10,
        min_stock: 2,
        unit_price: 50,
        warehouse: '0001',
      }),
    });
    assert.equal(matRes.status, 201);
    const matId = (await matRes.json()).item.id;

    // 2. MM01 PUT stock_qty edit is blocked (must use MIGO to keep ledger reconciled)
    const matPut = await fetch(`${baseUrl}/api/mm/materials/${matId}`, {
      method: 'PUT',
      headers: mmH,
      body: JSON.stringify({ stock_qty: 25 }),
    });
    assert.equal(matPut.status, 409);
    assert.equal((await matPut.json()).error, 'USE_MIGO_FOR_STOCK_CHANGES');
    const overview = await (
      await fetch(`${baseUrl}/api/mm/stock-overview`, { headers: mmH })
    ).json();
    const ovItem = overview.items.find((i) => i.material_id === matId);
    assert.equal(ovItem.total_qty, 10);

    // 3. Reject zero/negative quantities on PO, SO, BOM (422)
    assert.equal(
      (
        await fetch(`${baseUrl}/api/mm/purchase-orders`, {
          method: 'POST',
          headers: mmH,
          body: JSON.stringify({ vendor_name: 'V', material_id: matId, quantity: 0 }),
        })
      ).status,
      422
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/mm/purchase-orders`, {
          method: 'POST',
          headers: mmH,
          body: JSON.stringify({ vendor_name: 'V', material_id: matId, quantity: -5 }),
        })
      ).status,
      422
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/sd/orders`, {
          method: 'POST',
          headers: adminH,
          body: JSON.stringify({
            customer_name: 'C',
            items: [{ description: 'Bad', qty: 0, unit_price: 100 }],
          }),
        })
      ).status,
      422
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/pp/boms`, {
          method: 'POST',
          headers: adminH,
          body: JSON.stringify({
            code: 'B-BAD',
            product_name: 'Bad',
            components: [{ code: 'C', name: 'C', qty: -2, unit: 'ADET', unit_cost: 10 }],
          }),
        })
      ).status,
      422
    );

    // 4. PP work order PATCH blocks direct COMPLETED -> PLANNED (409 USE_REOPEN_ENDPOINT)
    const woId = (
      await (
        await fetch(`${baseUrl}/api/pp/work-orders`, {
          method: 'POST',
          headers: adminH,
          body: JSON.stringify({ product_name: 'Prod', quantity: 2 }),
        })
      ).json()
    ).item.id;
    assert.equal(
      (
        await fetch(`${baseUrl}/api/pp/work-orders/${woId}/status`, {
          method: 'PATCH',
          headers: adminH,
          body: JSON.stringify({ status: 'COMPLETED' }),
        })
      ).status,
      200
    );
    const woBypass = await fetch(`${baseUrl}/api/pp/work-orders/${woId}/status`, {
      method: 'PATCH',
      headers: adminH,
      body: JSON.stringify({ status: 'PLANNED' }),
    });
    assert.equal(woBypass.status, 409);
    assert.equal((await woBypass.json()).error, 'USE_REOPEN_ENDPOINT');

    // 5. >1 MB JSON body returns clean HTTP 413 (no ECONNRESET)
    const bigBody = JSON.stringify({ pad: 'x'.repeat(1100 * 1024) });
    const bigRes = await fetch(`${baseUrl}/api/mm/materials`, {
      method: 'POST',
      headers: adminH,
      body: bigBody,
    });
    assert.equal(bigRes.status, 413);
    assert.equal((await bigRes.json()).error, 'PAYLOAD_TOO_LARGE');

    // 6. X-Forwarded-For ignored when TRUST_PROXY is not '1' (rate limiter still triggers 429)
    let got429 = false;
    for (let i = 0; i < 25; i++) {
      const r = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': `203.0.113.${i + 1}`,
        },
        body: JSON.stringify({ email: 'missing@aud.local', password: 'wrong' }),
      });
      if (r.status === 429) {
        got429 = true;
        break;
      }
    }
    assert.ok(got429, 'X-Forwarded-For must not bypass rate limiter when TRUST_PROXY != 1');
  } finally {
    await stopServer(proc);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
