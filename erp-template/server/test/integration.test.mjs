import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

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

function startServer(port, cfgPath, dataDir, extraEnv = {}) {
  const proc = spawn(process.execPath, [SERVER_ENTRY], {
    cwd: SERVER_DIR,
    env: {
      ...process.env,
      PORT: String(port),
      ERP_CONFIG_PATH: cfgPath,
      ERP_DATA_DIR: dataDir,
      LOG_LEVEL: 'silent',
      ...extraEnv,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return proc;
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

test('integration: full SAPForge 1.0 lifecycle, security, MM/FI/SD integration, restart idempotency', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-int-'));
  const cfgPath = path.join(tmpDir, 'erp.config.json');
  const dataDir = path.join(tmpDir, 'data');
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;

  const config = {
    company: {
      name: 'Integration Test A.Ş.',
      slug: 'int-test',
      companyCode: '5000',
      sector: 'Üretim',
      taxId: '1234567890',
      primaryColor: '#0066cc',
      logoText: 'IT',
    },
    localization: { language: 'tr', currency: 'TRY', vatRate: 20 },
    modules: ['MM', 'SD', 'FI', 'HR', 'PP'],
    customFields: [],
    users: [
      {
        name: 'Admin',
        email: 'admin@int.local',
        password: 'InitialPass1',
        role: 'ADMIN',
        department: 'IT',
      },
      {
        name: 'Lock User',
        email: 'lock@int.local',
        password: 'LockPass123',
        role: 'VIEWER',
        department: 'QA',
      },
    ],
    deployment: {
      dbType: 'sqlite',
      targetOs: 'both',
      port,
      includeDemoData: true,
      appTitle: 'Int ERP',
    },
  };
  fs.writeFileSync(cfgPath, JSON.stringify(config, null, 2));

  let proc = startServer(port, cfgPath, dataDir, { ERP_SANDBOX: '0' });
  try {
    await waitForHealth(baseUrl);

    // 1. Security headers + no wildcard CORS + OpenAPI endpoint
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(healthRes.headers.get('x-frame-options'), 'DENY');
    assert.equal(healthRes.headers.get('referrer-policy'), 'no-referrer');
    assert.ok(healthRes.headers.get('content-security-policy'));
    assert.ok(healthRes.headers.get('x-request-id'));
    assert.notEqual(healthRes.headers.get('access-control-allow-origin'), '*');

    const oaRes = await fetch(`${baseUrl}/api/openapi.json`);
    assert.equal(oaRes.status, 200);
    const oa = await oaRes.json();
    assert.equal(oa.openapi, '3.1.0');

    // 2. Forced password change flow
    const login1 = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@int.local', password: 'InitialPass1' }),
    });
    assert.equal(login1.status, 200);
    const l1 = await login1.json();
    assert.equal(l1.user.must_change_password, true);

    const blocked = await fetch(`${baseUrl}/api/dashboard`, {
      headers: { Authorization: `Bearer ${l1.token}` },
    });
    assert.equal(blocked.status, 403);
    const blockedBody = await blocked.json();
    assert.equal(blockedBody.error, 'PASSWORD_CHANGE_REQUIRED');

    const weakPwd = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${l1.token}` },
      body: JSON.stringify({ current_password: 'InitialPass1', new_password: 'short' }),
    });
    assert.equal(weakPwd.status, 422);

    const changed = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${l1.token}` },
      body: JSON.stringify({ current_password: 'InitialPass1', new_password: 'StrongPassword99' }),
    });
    assert.equal(changed.status, 200);
    const { token, user } = await changed.json();
    assert.equal(user.must_change_password, false);

    const authHeaders = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

    // 3. Legacy /api/fi/entries removed -> 404
    const legacyFi = await fetch(`${baseUrl}/api/fi/entries`, { headers: authHeaders });
    assert.equal(legacyFi.status, 404);

    // 4. MIGO 101 -> FI WE doc, 311 -> no FI doc, cancel 101 -> 102 + RV
    const matRes = await fetch(`${baseUrl}/api/mm/materials`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        code: 'INT-M1',
        name: 'Integration Part',
        unit: 'ADET',
        stock_qty: 0,
        min_stock: 2,
        unit_price: 0,
        warehouse: '0001',
      }),
    });
    assert.equal(matRes.status, 201);
    const matId = (await matRes.json()).item.id;

    const grRes = await fetch(`${baseUrl}/api/mm/material-documents`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        movement_type: '101',
        items: [{ material_id: matId, quantity: 10, unit_price: 200, storage_location: '0001' }],
      }),
    });
    assert.equal(grRes.status, 201);
    const grDoc = (await grRes.json()).item;
    assert.ok(grDoc.mat_doc_no.startsWith('49'));
    assert.ok(grDoc.fi_document_no.startsWith('01'));

    const trRes = await fetch(`${baseUrl}/api/mm/material-documents`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        movement_type: '311',
        items: [
          {
            material_id: matId,
            quantity: 3,
            storage_location: '0001',
            to_storage_location: '0002',
          },
        ],
      }),
    });
    assert.equal(trRes.status, 201);
    const trDoc = (await trRes.json()).item;
    assert.equal(trDoc.fi_document_id, null);

    // Cancel grDoc (first transfer back 3 from 0002 -> 0001 so cancel 101 succeeds cleanly)
    await fetch(`${baseUrl}/api/mm/material-documents`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        movement_type: '311',
        items: [
          {
            material_id: matId,
            quantity: 3,
            storage_location: '0002',
            to_storage_location: '0001',
          },
        ],
      }),
    });
    const cancelRes = await fetch(`${baseUrl}/api/mm/material-documents/${grDoc.id}/cancel`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ reason: 'Test cancel' }),
    });
    assert.equal(cancelRes.status, 201);
    const revDoc = (await cancelRes.json()).item;
    assert.equal(revDoc.movement_type, '102');
    assert.ok(revDoc.fi_document_no.startsWith('01'));

    // 5. SD Order -> INVOICED -> DR doc (120/600/391) + UBL-TR endpoint
    const ordRes = await fetch(`${baseUrl}/api/sd/orders`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        customer_name: 'Acme & Co',
        items: [{ description: 'Controller', qty: 1, unit: 'ADET', unit_price: 1000 }],
      }),
    });
    assert.equal(ordRes.status, 201);
    const ordId = (await ordRes.json()).item.id;

    const invTransition = await fetch(`${baseUrl}/api/sd/orders/${ordId}/status`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ status: 'INVOICED' }),
    });
    assert.equal(invTransition.status, 200);
    const invData = await invTransition.json();
    assert.equal(invData.invoice.invoice_no.length, 16);
    assert.equal(invData.fiDocument.doc_type, 'DR');
    const lineAccounts = invData.fiDocument.lines.map((l) => l.account_code).sort();
    assert.deepEqual(lineAccounts, ['120', '391', '600']);

    const ublRes = await fetch(`${baseUrl}/api/sd/invoices/${invData.invoice.id}/ubl`, {
      headers: authHeaders,
    });
    assert.equal(ublRes.status, 200);
    assert.ok((ublRes.headers.get('content-type') || '').includes('application/xml'));
    const ublXml = await ublRes.text();
    assert.ok(
      ublXml.includes('TR1.2') && ublXml.includes('TEMELFATURA') && ublXml.includes('Acme &amp; Co')
    );

    // 6. Trial balance strictly balanced
    const tbRes = await fetch(`${baseUrl}/api/fi/trial-balance`, { headers: authHeaders });
    assert.equal(tbRes.status, 200);
    const tb = await tbRes.json();
    assert.equal(tb.totals.debit, tb.totals.credit);

    // 7. Account lockout after 5 failed attempts (423)
    for (let i = 0; i < 4; i++) {
      const r = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'lock@int.local', password: 'wrong' }),
      });
      assert.equal(r.status, 401);
    }
    const locked = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'lock@int.local', password: 'wrong' }),
    });
    assert.equal(locked.status, 423);
    const lockedJson = await locked.json();
    assert.equal(lockedJson.error, 'ACCOUNT_LOCKED');

    // 8. Rate limit (20 req/min per IP -> 429)
    // We already issued 7 login requests above; loop up to 25 expecting 429
    let got429 = false;
    for (let i = 0; i < 20; i++) {
      const r = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'nouser@int.local', password: 'x' }),
      });
      if (r.status === 429) {
        assert.ok(r.headers.get('retry-after'));
        got429 = true;
        break;
      }
    }
    assert.ok(got429, 'Expected 429 RATE_LIMITED response');

    // 9. Restart idempotency
    const beforeDocs = (
      await (await fetch(`${baseUrl}/api/fi/documents`, { headers: authHeaders })).json()
    ).items.length;
    await stopServer(proc);
    proc = startServer(port, cfgPath, dataDir, { ERP_SANDBOX: '0' });
    await waitForHealth(baseUrl);
    const afterDocs = (
      await (await fetch(`${baseUrl}/api/fi/documents`, { headers: authHeaders })).json()
    ).items.length;
    assert.equal(afterDocs, beforeDocs, 'Restart must be strictly idempotent');
  } finally {
    await stopServer(proc);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('integration: MODULE_DISABLED returns 403 for disabled modules', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-mod-'));
  const cfgPath = path.join(tmpDir, 'erp.config.json');
  const dataDir = path.join(tmpDir, 'data');
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;

  fs.writeFileSync(
    cfgPath,
    JSON.stringify({
      company: {
        name: 'MM Only Co',
        slug: 'mmo',
        companyCode: '2000',
        sector: 'Trade',
        taxId: '1234567890',
        primaryColor: '#0066cc',
        logoText: 'MM',
      },
      localization: { language: 'en', currency: 'USD', vatRate: 10 },
      modules: ['MM'],
      customFields: [],
      users: [
        {
          name: 'Admin',
          email: 'a@mmo.local',
          password: 'Password123',
          role: 'ADMIN',
          department: 'IT',
        },
      ],
      deployment: {
        dbType: 'sqlite',
        targetOs: 'both',
        port,
        includeDemoData: false,
        appTitle: 'MM ERP',
      },
    })
  );

  const proc = startServer(port, cfgPath, dataDir, { ERP_SANDBOX: '1' });
  try {
    await waitForHealth(baseUrl);
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'a@mmo.local', password: 'Password123' }),
    });
    assert.equal(loginRes.status, 200);
    const { token } = await loginRes.json();

    const fiRes = await fetch(`${baseUrl}/api/fi/documents`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(fiRes.status, 403);
    assert.equal((await fiRes.json()).error, 'MODULE_DISABLED');
  } finally {
    await stopServer(proc);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
