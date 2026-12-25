import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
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

test('reversals & integrator: DRY_RUN, WEBHOOK mock, SSRF guard, PUT edits, PO revert, SD revert/VF11, WO reopen, HR leave revert', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-v13-'));
  const cfgPath = path.join(tmpDir, 'erp.config.json');
  const dataDir = path.join(tmpDir, 'data');
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;

  // Start mock e-Fatura webhook server
  const receivedWebhooks = [];
  const webhookSrv = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c.toString()));
    req.on('end', () => {
      const parsed = body ? JSON.parse(body) : {};
      receivedWebhooks.push({
        auth: req.headers.authorization,
        apiKey: req.headers['x-api-key'],
        body: parsed,
      });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({ ok: true, status: 'ACCEPTED', message: 'Mock integrator accepted' })
      );
    });
  });
  await new Promise((resolve) => webhookSrv.listen(0, '127.0.0.1', resolve));
  const webhookPort = webhookSrv.address().port;
  const webhookUrl = `http://127.0.0.1:${webhookPort}/einvoice`;

  fs.writeFileSync(
    cfgPath,
    JSON.stringify({
      company: {
        name: 'V13 Test A.Ş.',
        slug: 'v13-test',
        companyCode: '1300',
        sector: 'Üretim',
        taxId: '1234567890',
        primaryColor: '#1E3A2F',
        logoText: 'VT',
      },
      localization: { language: 'tr', currency: 'TRY', vatRate: 20 },
      modules: ['MM', 'SD', 'FI', 'HR', 'PP'],
      customFields: [],
      users: [
        {
          name: 'Admin',
          email: 'admin@v13.local',
          password: 'Password123',
          role: 'ADMIN',
          department: 'IT',
        },
      ],
      deployment: {
        dbType: 'sqlite',
        targetOs: 'both',
        port,
        includeDemoData: true,
        appTitle: 'V13 ERP',
      },
    })
  );

  // First test WITHOUT ALLOW_LOCAL_WEBHOOK to verify SSRF + HTTPS enforcement
  let proc = spawn(process.execPath, [SERVER_ENTRY], {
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
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@v13.local', password: 'Password123' }),
    });
    assert.equal(loginRes.status, 200);
    const { token } = await loginRes.json();
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

    // 1. SSRF / HTTPS checks
    const ssrfRes = await fetch(`${baseUrl}/api/admin/integrations/einvoice`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        mode: 'WEBHOOK',
        provider: 'CUSTOM_REST',
        endpoint_url: 'https://169.254.169.254/latest/meta-data/',
      }),
    });
    assert.equal(ssrfRes.status, 422);
    assert.equal((await ssrfRes.json()).error, 'INVALID_ENDPOINT_URL');

    const httpBlocked = await fetch(`${baseUrl}/api/admin/integrations/einvoice`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        mode: 'WEBHOOK',
        provider: 'CUSTOM_REST',
        endpoint_url: 'http://example.com/hook',
      }),
    });
    assert.equal(httpBlocked.status, 422);

    const localBlocked = await fetch(`${baseUrl}/api/admin/integrations/einvoice`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ mode: 'WEBHOOK', provider: 'CUSTOM_REST', endpoint_url: webhookUrl }),
    });
    assert.equal(localBlocked.status, 422);

    // 2. DRY_RUN test & send invoice
    const dryTest = await fetch(`${baseUrl}/api/admin/integrations/einvoice/test`, {
      method: 'POST',
      headers,
    });
    assert.equal(dryTest.status, 200);
    const dryTestBody = await dryTest.json();
    assert.equal(dryTestBody.ok, true);
    assert.equal(dryTestBody.mode, 'DRY_RUN');

    // Create SD order + ship with linked material + invoice
    const matRes = await fetch(`${baseUrl}/api/mm/materials`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        code: 'V13-MAT',
        name: 'Widget',
        unit: 'ADET',
        stock_qty: 50,
        min_stock: 5,
        unit_price: 100,
        warehouse: '0001',
      }),
    });
    assert.equal(matRes.status, 201);
    const matId = (await matRes.json()).item.id;

    // 3. Vendor PUT + change doc
    const vndCreate = await fetch(`${baseUrl}/api/mm/vendors`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ code: 'VND-V13', name: 'Old Vendor' }),
    });
    assert.equal(vndCreate.status, 201);
    const vndId = (await vndCreate.json()).item.id;
    const vndPut = await fetch(`${baseUrl}/api/mm/vendors/${vndId}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ name: 'New Vendor A.Ş.' }),
    });
    assert.equal(vndPut.status, 200);
    assert.equal((await vndPut.json()).item.name, 'New Vendor A.Ş.');
    const vndCd = await (
      await fetch(`${baseUrl}/api/admin/change-documents?object_class=vendor&object_id=${vndId}`, {
        headers,
      })
    ).json();
    assert.ok(vndCd.items.some((c) => c.field === 'name' && c.new_value === 'New Vendor A.Ş.'));

    // 4. PO PUT -> RECEIVED -> block PATCH -> revert (102 + RV)
    const poRes = await fetch(`${baseUrl}/api/mm/purchase-orders`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ vendor_id: vndId, material_id: matId, quantity: 5, unit_price: 120 }),
    });
    assert.equal(poRes.status, 201);
    const poId = (await poRes.json()).item.id;

    const poPut = await fetch(`${baseUrl}/api/mm/purchase-orders/${poId}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ quantity: 10, unit_price: 120 }),
    });
    assert.equal(poPut.status, 200);
    assert.equal((await poPut.json()).item.total_amount, 1200);

    const poRecv = await fetch(`${baseUrl}/api/mm/purchase-orders/${poId}/status`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ status: 'RECEIVED' }),
    });
    assert.equal(poRecv.status, 200);
    assert.ok((await poRecv.json()).item.receipt_mat_doc_id);

    const poBlocked = await fetch(`${baseUrl}/api/mm/purchase-orders/${poId}/status`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ status: 'ORDERED' }),
    });
    assert.equal(poBlocked.status, 409);
    assert.equal((await poBlocked.json()).error, 'USE_REVERT_ENDPOINT');

    const poRev = await fetch(`${baseUrl}/api/mm/purchase-orders/${poId}/revert`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ target_status: 'ORDERED', reason: 'Wrong batch' }),
    });
    assert.equal(poRev.status, 200);
    const poRevJson = await poRev.json();
    assert.equal(poRevJson.item.status, 'ORDERED');
    assert.equal(poRevJson.reversalDocument.movement_type, '102');

    // 5. SD order PUT -> SHIPPED (601) -> revert-shipment (602 + RV) -> SHIPPED -> INVOICED -> DRY_RUN send -> VF11 cancel
    const soRes = await fetch(`${baseUrl}/api/sd/orders`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        customer_name: 'V13 Müşteri',
        items: [
          { material_id: matId, description: 'Widget', qty: 4, unit: 'ADET', unit_price: 250 },
        ],
      }),
    });
    assert.equal(soRes.status, 201);
    const soId = (await soRes.json()).item.id;

    const soPut = await fetch(`${baseUrl}/api/sd/orders/${soId}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        items: [
          { material_id: matId, description: 'Widget', qty: 5, unit: 'ADET', unit_price: 250 },
        ],
      }),
    });
    assert.equal(soPut.status, 200);
    assert.equal((await soPut.json()).item.subtotal, 1250);

    const shipRes = await fetch(`${baseUrl}/api/sd/orders/${soId}/status`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ status: 'SHIPPED' }),
    });
    assert.equal(shipRes.status, 200);
    assert.ok((await shipRes.json()).item.delivery_mat_doc_id);

    const shipBlocked = await fetch(`${baseUrl}/api/sd/orders/${soId}/status`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ status: 'CONFIRMED' }),
    });
    assert.equal(shipBlocked.status, 409);
    assert.equal((await shipBlocked.json()).error, 'USE_REVERT_ENDPOINT');

    const revShip = await fetch(`${baseUrl}/api/sd/orders/${soId}/revert-shipment`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ reason: 'Address change' }),
    });
    assert.equal(revShip.status, 200);
    const revShipJson = await revShip.json();
    assert.equal(revShipJson.item.status, 'CONFIRMED');
    assert.equal(revShipJson.reversalDocument.movement_type, '602');

    // Stocked order cannot be invoiced before shipment (601)
    const blockedInv = await fetch(`${baseUrl}/api/sd/orders/${soId}/status`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ status: 'INVOICED' }),
    });
    assert.equal(blockedInv.status, 409);
    assert.equal((await blockedInv.json()).error, 'SHIPMENT_REQUIRED');

    // Re-ship, then invoice
    const reshipRes = await fetch(`${baseUrl}/api/sd/orders/${soId}/status`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ status: 'SHIPPED' }),
    });
    assert.equal(reshipRes.status, 200);

    const invRes = await fetch(`${baseUrl}/api/sd/orders/${soId}/status`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ status: 'INVOICED' }),
    });
    assert.equal(invRes.status, 200);
    const invId = (await invRes.json()).invoice.id;

    // DRY_RUN send
    const sendDry = await fetch(`${baseUrl}/api/sd/invoices/${invId}/send-einvoice`, {
      method: 'POST',
      headers,
    });
    assert.equal(sendDry.status, 200);
    const sendDryJson = await sendDry.json();
    assert.equal(sendDryJson.transmission.status, 'SIMULATED_ACCEPTED');
    assert.equal(sendDryJson.einvoice_status, 'ACCEPTED');

    const txList = await (
      await fetch(`${baseUrl}/api/sd/invoices/${invId}/transmissions`, { headers })
    ).json();
    assert.equal(txList.items.length, 1);

    // Block direct PATCH from INVOICED
    const soInvBlocked = await fetch(`${baseUrl}/api/sd/orders/${soId}/status`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ status: 'CANCELLED' }),
    });
    assert.equal(soInvBlocked.status, 409);
    assert.equal((await soInvBlocked.json()).error, 'USE_INVOICE_CANCEL');

    // VF11 Cancel Invoice
    const vf11Res = await fetch(`${baseUrl}/api/sd/invoices/${invId}/cancel`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ reason: 'Customer request' }),
    });
    assert.equal(vf11Res.status, 200);
    const vf11Json = await vf11Res.json();
    assert.equal(vf11Json.item.status, 'CANCELLED');
    assert.equal(vf11Json.item.einvoice_status, 'CANCELLED');
    assert.equal(vf11Json.reversalFiDocument.doc_type, 'RV');

    // Sending cancelled invoice must return 409
    const sendCancelled = await fetch(`${baseUrl}/api/sd/invoices/${invId}/send-einvoice`, {
      method: 'POST',
      headers,
    });
    assert.equal(sendCancelled.status, 409);

    // 6. PP BOM PUT, WO PUT, WO COMPLETED -> reopen
    const bomRes = await fetch(`${baseUrl}/api/pp/boms`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        code: 'BOM-V13',
        product_name: 'Old Prod',
        components: [{ code: 'C1', name: 'P1', qty: 1, unit: 'ADET', unit_cost: 50 }],
      }),
    });
    assert.equal(bomRes.status, 201);
    const bomId = (await bomRes.json()).item.id;
    const bomPut = await fetch(`${baseUrl}/api/pp/boms/${bomId}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ product_name: 'New Prod' }),
    });
    assert.equal(bomPut.status, 200);
    assert.equal((await bomPut.json()).item.product_name, 'New Prod');

    const woRes = await fetch(`${baseUrl}/api/pp/work-orders`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ bom_id: bomId, quantity: 3 }),
    });
    assert.equal(woRes.status, 201);
    const woId = (await woRes.json()).item.id;
    const woPut = await fetch(`${baseUrl}/api/pp/work-orders/${woId}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ quantity: 5 }),
    });
    assert.equal(woPut.status, 200);
    assert.equal((await woPut.json()).item.quantity, 5);
    await fetch(`${baseUrl}/api/pp/work-orders/${woId}/status`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ status: 'COMPLETED' }),
    });
    const woReopen = await fetch(`${baseUrl}/api/pp/work-orders/${woId}/reopen`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ target_status: 'IN_PROGRESS', reason: 'Rework' }),
    });
    assert.equal(woReopen.status, 200);
    assert.equal((await woReopen.json()).item.status, 'IN_PROGRESS');

    // 7. HR leave APPROVED -> PENDING -> CANCELLED
    const emps = (await (await fetch(`${baseUrl}/api/hr/employees`, { headers })).json()).items;
    const lvRes = await fetch(`${baseUrl}/api/hr/leaves`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        employee_id: emps[0].id,
        leave_type: 'ANNUAL',
        start_date: '2026-08-01',
        end_date: '2026-08-02',
      }),
    });
    assert.equal(lvRes.status, 201);
    const lvId = (await lvRes.json()).item.id;
    const lvApp = await fetch(`${baseUrl}/api/hr/leaves/${lvId}/status`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ status: 'APPROVED' }),
    });
    assert.equal(lvApp.status, 200);
    const lvPend = await fetch(`${baseUrl}/api/hr/leaves/${lvId}/status`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ status: 'PENDING', reason: 'Re-check' }),
    });
    assert.equal(lvPend.status, 200);
    const lvCan = await fetch(`${baseUrl}/api/hr/leaves/${lvId}/status`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ status: 'CANCELLED', reason: 'Withdrawn' }),
    });
    assert.equal(lvCan.status, 200);
    assert.equal((await lvCan.json()).item.status, 'CANCELLED');

    // 8. Trial balance stays equal after all reversals
    const tb = await (await fetch(`${baseUrl}/api/fi/trial-balance`, { headers })).json();
    assert.equal(tb.totals.debit, tb.totals.credit);

    // 9. Restart WITH ALLOW_LOCAL_WEBHOOK=1 to test live WEBHOOK delivery & secret masking
    await stopServer(proc);
    proc = spawn(process.execPath, [SERVER_ENTRY], {
      cwd: SERVER_DIR,
      env: {
        ...process.env,
        PORT: String(port),
        ERP_CONFIG_PATH: cfgPath,
        ERP_DATA_DIR: dataDir,
        ERP_SANDBOX: '1',
        ALLOW_LOCAL_WEBHOOK: '1',
        LOG_LEVEL: 'silent',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    await waitForHealth(baseUrl);

    const saveHook = await fetch(`${baseUrl}/api/admin/integrations/einvoice`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        mode: 'WEBHOOK',
        provider: 'CUSTOM_REST',
        endpoint_url: webhookUrl,
        api_key: 'super-secret-token-9876',
        sender_alias: 'urn:mail:defaultgb@v13.local',
        environment: 'TEST',
      }),
    });
    assert.equal(saveHook.status, 200);
    const savedCfg = (await saveHook.json()).item;
    assert.equal(savedCfg.api_key, '****9876');
    assert.equal(savedCfg.has_api_key, true);

    const getCfg = (
      await (await fetch(`${baseUrl}/api/admin/integrations/einvoice`, { headers })).json()
    ).item;
    assert.equal(getCfg.api_key, '****9876');

    const pingHook = await (
      await fetch(`${baseUrl}/api/admin/integrations/einvoice/test`, { method: 'POST', headers })
    ).json();
    assert.equal(pingHook.ok, true);
    assert.equal(pingHook.mode, 'WEBHOOK');
    assert.equal(receivedWebhooks[0].auth, 'Bearer super-secret-token-9876');

    // Create a fresh invoice and send via webhook
    const so2Id = (
      await (
        await fetch(`${baseUrl}/api/sd/orders`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            customer_name: 'Webhook Buyer',
            items: [{ description: 'Item', qty: 1, unit: 'ADET', unit_price: 500 }],
          }),
        })
      ).json()
    ).item.id;
    const inv2Id = (
      await (
        await fetch(`${baseUrl}/api/sd/orders/${so2Id}/status`, {
          method: 'PATCH',
          headers,
          body: JSON.stringify({ status: 'INVOICED' }),
        })
      ).json()
    ).invoice.id;
    const sendHook = await (
      await fetch(`${baseUrl}/api/sd/invoices/${inv2Id}/send-einvoice`, { method: 'POST', headers })
    ).json();
    assert.equal(sendHook.transmission.status, 'ACCEPTED');
    assert.equal(sendHook.einvoice_status, 'ACCEPTED');
    assert.ok(receivedWebhooks[1].body.xml.includes('TEMELFATURA'));

    // Export backup must mask api_key
    const backup = await (await fetch(`${baseUrl}/api/admin/export`, { headers })).json();
    assert.ok(!JSON.stringify(backup).includes('super-secret-token-9876'));
  } finally {
    await stopServer(proc);
    await new Promise((resolve) => webhookSrv.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
