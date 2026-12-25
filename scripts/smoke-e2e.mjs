import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const PORTAL_ENTRY = path.join(
  REPO_ROOT,
  'portal',
  'server',
  'dist',
  'portal',
  'server',
  'src',
  'index.js'
);

const ADMIN_EMAIL = 'admin@smoke.example';
const INITIAL_PASSWORD = 'InitialPass1!';
const NEW_PASSWORD = 'NewStrongPass9!';

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (!addr || typeof addr === 'string') {
        srv.close(() => reject(new Error('Could not allocate free port')));
        return;
      }
      const { port } = addr;
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForHealth(baseUrl, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  let lastErr = null;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return await res.json();
      lastErr = new Error(`HTTP ${res.status}`);
    } catch (err) {
      lastErr = err;
    }
    await delay(200);
  }
  throw new Error(`Timed out waiting for ${baseUrl}/api/health (${lastErr?.message || 'unknown'})`);
}

function stopProcessTree(child) {
  if (!child || child.exitCode !== null || child.killed) return;
  const pid = child.pid;
  if (!pid) return;

  if (process.platform === 'win32') {
    try {
      execFileSync('taskkill', ['/pid', String(pid), '/T', '/F'], {
        stdio: 'ignore',
        windowsHide: true,
      });
    } catch {
      try {
        child.kill();
      } catch {
        // already stopped
      }
    }
    return;
  }

  try {
    child.kill('SIGTERM');
  } catch {
    // ignore
  }
}

async function requestJson(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, ok: res.ok, json, text };
}

function removeDirSafe(dir) {
  if (!dir || !fs.existsSync(dir)) return;
  for (let i = 0; i < 5; i++) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
      return;
    } catch {
      // Brief pause on Windows while file handles release
      const waitUntil = Date.now() + 200;
      while (Date.now() < waitUntil) {
        // spin briefly
      }
    }
  }
}

async function main() {
  if (!fs.existsSync(PORTAL_ENTRY)) {
    throw new Error(`Portal build missing at ${PORTAL_ENTRY}. Run "npm run build" first.`);
  }

  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'sapforge-smoke-'));
  const installTarget = path.join(tempRoot, 'install');
  const erpDataDir = path.join(tempRoot, 'erp-data');
  fs.mkdirSync(installTarget, { recursive: true });
  fs.mkdirSync(erpDataDir, { recursive: true });

  let portalProc = null;
  let erpProc = null;
  const portalLogs = [];
  const erpLogs = [];
  const steps = [];

  const pass = (label) => {
    steps.push(label);
    console.log(`[PASS] ${label}`);
  };

  try {
    const portalPort = await getFreePort();
    const erpPort = await getFreePort();
    const portalUrl = `http://127.0.0.1:${portalPort}`;
    const erpUrl = `http://127.0.0.1:${erpPort}`;

    portalProc = spawn(process.execPath, [PORTAL_ENTRY], {
      cwd: REPO_ROOT,
      env: {
        ...process.env,
        PORT: String(portalPort),
        LOG_LEVEL: process.env.LOG_LEVEL || 'error',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    portalProc.stdout.on('data', (chunk) => portalLogs.push(chunk.toString()));
    portalProc.stderr.on('data', (chunk) => portalLogs.push(chunk.toString()));

    await waitForHealth(portalUrl);
    pass(`Portal server healthy at ${portalUrl}`);

    const smokeConfig = {
      company: {
        name: 'Smoke Test A.S.',
        slug: 'smoke-co',
        companyCode: 'SMK1',
        sector: 'Manufacturing',
        taxId: '1234567890',
        primaryColor: '#0066cc',
        logoText: 'SM',
      },
      localization: {
        language: 'tr',
        currency: 'TRY',
        vatRate: 20,
      },
      modules: ['MM', 'SD', 'FI', 'HR', 'PP'],
      customFields: [],
      users: [
        {
          name: 'Smoke Admin',
          email: ADMIN_EMAIL,
          password: INITIAL_PASSWORD,
          role: 'ADMIN',
          department: 'IT',
        },
      ],
      deployment: {
        dbType: 'sqlite',
        targetOs: 'both',
        port: erpPort,
        includeDemoData: true,
        appTitle: 'Smoke Test ERP',
      },
    };

    const installRes = await requestJson(`${portalUrl}/api/install-local`, {
      method: 'POST',
      body: JSON.stringify({ config: smokeConfig, targetDir: installTarget }),
    });
    assert.equal(installRes.status, 200, `install-local failed: ${installRes.text}`);
    assert.equal(installRes.json?.ok, true, 'install-local did not return ok:true');
    const installedPath = installRes.json?.installedPath;
    assert.ok(
      installedPath && fs.existsSync(path.join(installedPath, 'server.mjs')),
      'server.mjs missing in installed path'
    );
    pass(`Installed zero-dependency ERP package to ${installedPath}`);

    erpProc = spawn(process.execPath, [path.join(installedPath, 'server.mjs')], {
      cwd: installedPath,
      env: {
        ...process.env,
        PORT: String(erpPort),
        ERP_DATA_DIR: erpDataDir,
        LOG_LEVEL: process.env.LOG_LEVEL || 'error',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    erpProc.stdout.on('data', (chunk) => erpLogs.push(chunk.toString()));
    erpProc.stderr.on('data', (chunk) => erpLogs.push(chunk.toString()));

    await waitForHealth(erpUrl);
    pass(`Installed ERP started without npm install at ${erpUrl}`);

    // 1. Login and verify forced password change flag
    const loginRes = await requestJson(`${erpUrl}/api/auth/login`, {
      method: 'POST',
      body: JSON.stringify({ email: ADMIN_EMAIL, password: INITIAL_PASSWORD }),
    });
    assert.equal(loginRes.status, 200, `login failed: ${loginRes.text}`);
    assert.equal(
      loginRes.json?.user?.must_change_password,
      true,
      `expected user.must_change_password === true, got ${JSON.stringify(loginRes.json?.user)}`
    );
    const initialToken = loginRes.json?.token;
    assert.ok(initialToken, 'missing login token');
    pass('Login succeeded with must_change_password === true');

    // 2. Change password and use fresh token
    const changePwRes = await requestJson(`${erpUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${initialToken}` },
      body: JSON.stringify({
        current_password: INITIAL_PASSWORD,
        new_password: NEW_PASSWORD,
      }),
    });
    assert.equal(changePwRes.status, 200, `change-password failed: ${changePwRes.text}`);
    const token = changePwRes.json?.token;
    assert.ok(token, 'missing fresh token after password change');
    const authHeaders = { Authorization: `Bearer ${token}` };
    pass('Forced password change succeeded and returned fresh token');

    // 3. Pick or create material, then post MIGO 101 material document
    let materialsRes = await requestJson(`${erpUrl}/api/mm/materials`, { headers: authHeaders });
    assert.equal(materialsRes.status, 200, `GET materials failed: ${materialsRes.text}`);
    let materialId = materialsRes.json?.items?.[0]?.id;
    if (!materialId) {
      const createMatRes = await requestJson(`${erpUrl}/api/mm/materials`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          code: 'SMK-MAT-001',
          name: 'Smoke Test Material',
          category: 'RAW',
          unit: 'ADET',
          stock_qty: 0,
          min_stock: 5,
          unit_price: 50,
          warehouse: '0001',
        }),
      });
      assert.equal(createMatRes.status, 201, `create material failed: ${createMatRes.text}`);
      materialId = createMatRes.json?.item?.id ?? createMatRes.json?.id;
    }
    assert.ok(materialId, 'could not resolve material_id');

    const migoRes = await requestJson(`${erpUrl}/api/mm/material-documents`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        movement_type: '101',
        reference: 'SMOKE-GR-1',
        header_text: 'Smoke test goods receipt',
        items: [
          {
            material_id: materialId,
            quantity: 10,
            unit_price: 50,
            storage_location: '0001',
          },
        ],
      }),
    });
    assert.equal(migoRes.status, 201, `MIGO 101 failed: ${migoRes.text}`);
    const migoItem = migoRes.json?.item || migoRes.json;
    assert.ok(
      migoItem?.fi_document_no,
      `expected fi_document_no from MIGO 101, got ${migoRes.text}`
    );
    pass(
      `MIGO 101 posted (mat_doc_no=${migoItem.mat_doc_no}, fi_document_no=${migoItem.fi_document_no})`
    );

    // 4. Create SD order and mark INVOICED
    const customersRes = await requestJson(`${erpUrl}/api/sd/customers`, { headers: authHeaders });
    assert.equal(customersRes.status, 200, `GET customers failed: ${customersRes.text}`);
    let customerId = customersRes.json?.items?.[0]?.id;
    if (!customerId) {
      const createCustRes = await requestJson(`${erpUrl}/api/sd/customers`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          code: 'SMK-CUST-001',
          name: 'Smoke Customer & Co',
          tax_id: '9876543210',
        }),
      });
      assert.equal(createCustRes.status, 201, `create customer failed: ${createCustRes.text}`);
      customerId = createCustRes.json?.item?.id ?? createCustRes.json?.id;
    }

    const orderRes = await requestJson(`${erpUrl}/api/sd/orders`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        customer_id: customerId,
        items: [
          {
            material_id: materialId,
            description: 'Smoke Test Finished Good',
            qty: 2,
            unit_price: 100,
          },
        ],
        note: 'Smoke E2E order',
      }),
    });
    assert.equal(orderRes.status, 201, `create SD order failed: ${orderRes.text}`);
    const orderId = orderRes.json?.item?.id ?? orderRes.json?.id;
    assert.ok(orderId, 'missing created order id');

    const shipStatusRes = await requestJson(`${erpUrl}/api/sd/orders/${orderId}/status`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ status: 'SHIPPED' }),
    });
    assert.equal(shipStatusRes.status, 200, `PATCH order SHIPPED failed: ${shipStatusRes.text}`);

    const invoiceStatusRes = await requestJson(`${erpUrl}/api/sd/orders/${orderId}/status`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ status: 'INVOICED' }),
    });
    assert.equal(
      invoiceStatusRes.status,
      200,
      `PATCH order INVOICED failed: ${invoiceStatusRes.text}`
    );
    pass(`SD order #${orderId} created and transitioned to INVOICED`);

    // 5. Verify FI trial balance totals match and > 0
    const tbRes = await requestJson(`${erpUrl}/api/fi/trial-balance`, { headers: authHeaders });
    assert.equal(tbRes.status, 200, `trial balance failed: ${tbRes.text}`);
    const debitTotal = Number(tbRes.json?.totals?.debit ?? 0);
    const creditTotal = Number(tbRes.json?.totals?.credit ?? 0);
    assert.ok(debitTotal > 0, `expected trial balance totals.debit > 0, got ${debitTotal}`);
    assert.ok(
      Math.abs(debitTotal - creditTotal) < 0.001,
      `trial balance mismatch: debit=${debitTotal}, credit=${creditTotal}`
    );
    pass(
      `FI trial balance balanced (debit=${debitTotal.toFixed(2)}, credit=${creditTotal.toFixed(2)})`
    );

    // 6. Verify UBL-TR 1.2 draft XML export
    const invoicesRes = await requestJson(`${erpUrl}/api/sd/invoices`, { headers: authHeaders });
    assert.equal(invoicesRes.status, 200, `GET invoices failed: ${invoicesRes.text}`);
    const invoiceId = invoicesRes.json?.items?.[0]?.id;
    assert.ok(invoiceId, 'expected at least one invoice');

    const ublRes = await fetch(`${erpUrl}/api/sd/invoices/${invoiceId}/ubl`, {
      headers: authHeaders,
    });
    assert.equal(ublRes.status, 200, `GET invoice UBL failed with ${ublRes.status}`);
    const ublXml = await ublRes.text();
    assert.ok(ublXml.includes('TR1.2'), 'UBL XML missing TR1.2');
    assert.ok(ublXml.includes('TEMELFATURA'), 'UBL XML missing TEMELFATURA');
    assert.ok(ublXml.includes('0015'), 'UBL XML missing tax type code 0015');
    const idMatch = ublXml.match(/<cbc:ID>([^<]+)<\/cbc:ID>/);
    assert.ok(idMatch, 'UBL XML missing <cbc:ID>');
    assert.equal(idMatch[1].length, 16, `expected 16-char <cbc:ID>, got "${idMatch[1]}"`);
    pass(`e-Fatura UBL-TR 1.2 export valid (ID=${idMatch[1]})`);

    console.log(`\nSmoke E2E passed (${steps.length}/${steps.length} checks).`);
  } catch (err) {
    console.error('\n[FAIL] Smoke E2E failed:', err?.message || err);
    if (portalLogs.length > 0) {
      console.error('--- portal logs ---\n' + portalLogs.join('').slice(-2000));
    }
    if (erpLogs.length > 0) {
      console.error('--- erp logs ---\n' + erpLogs.join('').slice(-2000));
    }
    process.exitCode = 1;
  } finally {
    stopProcessTree(erpProc);
    stopProcessTree(portalProc);
    await delay(300);
    removeDirSafe(tempRoot);
  }
}

main();
