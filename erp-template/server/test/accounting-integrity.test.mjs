import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createDbAdapter } from '../db/adapter.mjs';
import { ensureSchema } from '../db/schema.mjs';
import {
  cancelMaterialDocument,
  getInventoryLedgerReconciliation,
  postMaterialDocument,
  seedStorageLocations,
} from '../services/inventory.mjs';
import { getTrialBalance, seedAccounts, toMinor } from '../services/ledger.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_SCRIPT = path.resolve(__dirname, '../server.mjs');

function getFreePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
    s.on('error', reject);
  });
}

async function waitForHealth(baseUrl, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`${baseUrl}/api/health`);
      if (r.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Server did not become healthy at ${baseUrl}`);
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

function accountBalanceMinor(trialBalance, code) {
  const row = trialBalance.items.find((a) => a.account_code === code);
  if (!row) return 0;
  return toMinor(row.balance);
}

async function assertLedgerAndStockMatch(baseUrl, headers, label) {
  const tb = await (await fetch(`${baseUrl}/api/fi/trial-balance`, { headers })).json();
  assert.equal(
    toMinor(tb.totals.debit),
    toMinor(tb.totals.credit),
    `${label}: trial balance must be balanced (debit=${tb.totals.debit}, credit=${tb.totals.credit})`
  );
  const recon = await (await fetch(`${baseUrl}/api/mm/reconciliation`, { headers })).json();
  assert.equal(
    recon.is_reconciled,
    true,
    `${label}: inventory vs ledger mismatch: ${JSON.stringify(recon)}`
  );
  assert.equal(recon.difference_minor, 0, `${label}: difference_minor must be 0`);
  const invBal = accountBalanceMinor(tb, '150') + accountBalanceMinor(tb, '153');
  assert.equal(
    invBal,
    recon.total_stock_value_minor,
    `${label}: 150+153 (${invBal}) must equal total_stock_value_minor (${recon.total_stock_value_minor})`
  );
  return { tb, recon };
}

test('accounting integrity: full P2P/O2C cycles, MAP reversals, penny drain, 102 guards and reconciliation', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sapforge-acct-'));
  const dataDir = path.join(tmpDir, 'data');
  const configPath = path.join(tmpDir, 'erp.config.json');
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;

  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(
    configPath,
    JSON.stringify({
      company: {
        name: 'AcctTestCo',
        slug: 'acct-test',
        companyCode: '1000',
        sector: 'Manufacturing',
        taxId: '1234567890',
        primaryColor: '#1E3A2F',
        logoText: 'AT',
      },
      localization: { language: 'en', currency: 'TRY', vatRate: 20 },
      modules: ['MM', 'SD', 'FI', 'HR', 'PP'],
      customFields: [],
      users: [
        {
          name: 'Admin',
          email: 'admin@acct.test',
          password: 'Password123!',
          role: 'ADMIN',
          department: 'FI',
        },
      ],
      deployment: {
        dbType: 'sqlite',
        targetOs: 'both',
        port,
        includeDemoData: true,
        appTitle: 'Acct Test ERP',
      },
    })
  );

  const proc = spawn(process.execPath, [SERVER_SCRIPT], {
    env: {
      ...process.env,
      PORT: String(port),
      DB_TYPE: 'sqlite',
      ERP_SANDBOX: '1',
      ERP_CONFIG_PATH: configPath,
      ERP_DATA_DIR: dataDir,
    },
    stdio: 'ignore',
  });

  try {
    await waitForHealth(baseUrl);
    const login = await (
      await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'admin@acct.test', password: 'Password123!' }),
      })
    ).json();
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${login.token}`,
    };

    // 1. Seeded initial state reconciles to the exact penny
    await assertLedgerAndStockMatch(baseUrl, headers, 'seeded');

    // 2. MM01 opening stock creates 561 + FI 153/500; PUT blocks direct stock/price changes
    const matRes = await fetch(`${baseUrl}/api/mm/materials`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        code: 'MAP-TEST-1',
        name: 'Precision Gear',
        unit: 'ADET',
        stock_qty: 10,
        unit_price: 100,
        warehouse: '0001',
      }),
    });
    assert.equal(matRes.status, 201);
    const matId = (await matRes.json()).item.id;
    await assertLedgerAndStockMatch(baseUrl, headers, 'after-mm01-create');

    const blockedQty = await fetch(`${baseUrl}/api/mm/materials/${matId}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ stock_qty: 99 }),
    });
    assert.equal(blockedQty.status, 409);
    assert.equal((await blockedQty.json()).error, 'USE_MIGO_FOR_STOCK_CHANGES');

    const blockedPrice = await fetch(`${baseUrl}/api/mm/materials/${matId}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ unit_price: 999 }),
    });
    assert.equal(blockedPrice.status, 409);
    assert.equal((await blockedPrice.json()).error, 'USE_MIGO_FOR_STOCK_CHANGES');

    const okMeta = await fetch(`${baseUrl}/api/mm/materials/${matId}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ name: 'Precision Gear v2', min_stock: 5 }),
    });
    assert.equal(okMeta.status, 200);

    // 3. P2P: 10 @ 100 + PO 10 @ 200 -> MAP 150, value 3000 -> 102 revert -> MAP back to 100, value 1000
    const poRes = await fetch(`${baseUrl}/api/mm/purchase-orders`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        vendor_name: 'Steel Vendor',
        material_id: matId,
        quantity: 10,
        unit_price: 200,
      }),
    });
    assert.equal(poRes.status, 201);
    const poId = (await poRes.json()).item.id;

    const poRecv = await fetch(`${baseUrl}/api/mm/purchase-orders/${poId}/status`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ status: 'RECEIVED' }),
    });
    assert.equal(poRecv.status, 200);
    await assertLedgerAndStockMatch(baseUrl, headers, 'after-po-101');

    let ov = (
      await (await fetch(`${baseUrl}/api/mm/stock-overview`, { headers })).json()
    ).items.find((i) => i.material_id === matId);
    assert.equal(ov.total_qty, 20);
    assert.equal(ov.map, 150);
    assert.equal(ov.stock_value_minor, 300000);

    const poRev = await fetch(`${baseUrl}/api/mm/purchase-orders/${poId}/revert`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ target_status: 'CANCELLED', reason: 'Wrong price' }),
    });
    assert.equal(poRev.status, 200);
    await assertLedgerAndStockMatch(baseUrl, headers, 'after-po-102-revert');

    ov = (await (await fetch(`${baseUrl}/api/mm/stock-overview`, { headers })).json()).items.find(
      (i) => i.material_id === matId
    );
    assert.equal(ov.total_qty, 10);
    assert.equal(ov.map, 100);
    assert.equal(ov.stock_value_minor, 100000);

    // 4. O2C: block DRAFT -> INVOICED on stocked order, then SHIP -> INVOICE -> VF11 -> 602 revert
    const { tb: preO2cTb } = await assertLedgerAndStockMatch(baseUrl, headers, 'pre-o2c');
    const pre120 = accountBalanceMinor(preO2cTb, '120');
    const pre600 = accountBalanceMinor(preO2cTb, '600');
    const pre391 = accountBalanceMinor(preO2cTb, '391');
    const pre621 = accountBalanceMinor(preO2cTb, '621');
    const pre153 = accountBalanceMinor(preO2cTb, '153');

    const soRes = await fetch(`${baseUrl}/api/sd/orders`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        customer_name: 'Buyer Co',
        items: [{ material_id: matId, description: 'Precision Gear', qty: 4, unit_price: 250 }],
      }),
    });
    assert.equal(soRes.status, 201);
    const soId = (await soRes.json()).item.id;

    const blockedInv = await fetch(`${baseUrl}/api/sd/orders/${soId}/status`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ status: 'INVOICED' }),
    });
    assert.equal(blockedInv.status, 409);
    assert.equal((await blockedInv.json()).error, 'SHIPMENT_REQUIRED');

    const shipRes = await fetch(`${baseUrl}/api/sd/orders/${soId}/status`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ status: 'SHIPPED' }),
    });
    assert.equal(shipRes.status, 200);
    await assertLedgerAndStockMatch(baseUrl, headers, 'after-sd-601');

    const invRes = await fetch(`${baseUrl}/api/sd/orders/${soId}/status`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ status: 'INVOICED' }),
    });
    assert.equal(invRes.status, 200);
    const invId = (await invRes.json()).invoice.id;
    const { tb: midO2cTb } = await assertLedgerAndStockMatch(baseUrl, headers, 'after-vf01');
    assert.equal(accountBalanceMinor(midO2cTb, '621') - pre621, 40000);
    assert.equal(pre153 - accountBalanceMinor(midO2cTb, '153'), 40000);
    assert.equal(accountBalanceMinor(midO2cTb, '120') - pre120, 120000);
    assert.equal(pre600 - accountBalanceMinor(midO2cTb, '600'), 100000);
    assert.equal(pre391 - accountBalanceMinor(midO2cTb, '391'), 20000);

    const vf11Res = await fetch(`${baseUrl}/api/sd/invoices/${invId}/cancel`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ reason: 'Customer cancelled' }),
    });
    assert.equal(vf11Res.status, 200);
    await assertLedgerAndStockMatch(baseUrl, headers, 'after-vf11');

    const revShipRes = await fetch(`${baseUrl}/api/sd/orders/${soId}/revert-shipment`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ reason: 'Returned goods' }),
    });
    assert.equal(revShipRes.status, 200);
    const { tb: postO2cTb } = await assertLedgerAndStockMatch(baseUrl, headers, 'after-602-revert');
    assert.equal(accountBalanceMinor(postO2cTb, '120'), pre120);
    assert.equal(accountBalanceMinor(postO2cTb, '600'), pre600);
    assert.equal(accountBalanceMinor(postO2cTb, '391'), pre391);
    assert.equal(accountBalanceMinor(postO2cTb, '621'), pre621);
    assert.equal(accountBalanceMinor(postO2cTb, '153'), pre153);

    // 5. Penny rounding residue: 2@10 + 1@11 = 31.00 (MAP 10.33), issue all 3 -> value=0, 153 delta=0
    const { tb: preRoundTb } = await assertLedgerAndStockMatch(baseUrl, headers, 'pre-rounding');
    const preRound153 = accountBalanceMinor(preRoundTb, '153');

    const rMatRes = await fetch(`${baseUrl}/api/mm/materials`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        code: 'ROUND-1',
        name: 'Penny Test Item',
        unit: 'ADET',
        stock_qty: 2,
        unit_price: 10,
        warehouse: '0001',
      }),
    });
    assert.equal(rMatRes.status, 201);
    const rMatId = (await rMatRes.json()).item.id;

    const rIn = await fetch(`${baseUrl}/api/mm/material-documents`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        movement_type: '101',
        items: [{ material_id: rMatId, quantity: 1, unit_price: 11, storage_location: '0001' }],
      }),
    });
    assert.equal(rIn.status, 201);

    let rOv = (
      await (await fetch(`${baseUrl}/api/mm/stock-overview`, { headers })).json()
    ).items.find((i) => i.material_id === rMatId);
    assert.equal(rOv.total_qty, 3);
    assert.equal(rOv.stock_value_minor, 3100);
    assert.equal(rOv.map, 10.33);

    const rOut = await fetch(`${baseUrl}/api/mm/material-documents`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        movement_type: '601',
        items: [{ material_id: rMatId, quantity: 3, storage_location: '0001' }],
      }),
    });
    assert.equal(rOut.status, 201);
    const { tb: postRoundTb } = await assertLedgerAndStockMatch(
      baseUrl,
      headers,
      'after-penny-drain'
    );

    rOv = (await (await fetch(`${baseUrl}/api/mm/stock-overview`, { headers })).json()).items.find(
      (i) => i.material_id === rMatId
    );
    assert.equal(rOv.total_qty, 0);
    assert.equal(rOv.stock_value_minor, 0);
    assert.equal(accountBalanceMinor(postRoundTb, '153'), preRound153);

    // 6. Consumed-stock 102 edge case: NEGATIVE_STOCK_VALUE (10@100 + 10@200, sell 10, cancel 10@200)
    const negMatId = (
      await (
        await fetch(`${baseUrl}/api/mm/materials`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            code: 'NEG-102',
            name: 'Negative Value Guard',
            unit: 'ADET',
            stock_qty: 10,
            unit_price: 100,
            warehouse: '0001',
          }),
        })
      ).json()
    ).item.id;
    const negGrDocId = (
      await (
        await fetch(`${baseUrl}/api/mm/material-documents`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            movement_type: '101',
            items: [
              { material_id: negMatId, quantity: 10, unit_price: 200, storage_location: '0001' },
            ],
          }),
        })
      ).json()
    ).item.id;
    assert.equal(
      (
        await fetch(`${baseUrl}/api/mm/material-documents`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            movement_type: '601',
            items: [{ material_id: negMatId, quantity: 10, storage_location: '0001' }],
          }),
        })
      ).status,
      201
    );
    const negCancel = await fetch(`${baseUrl}/api/mm/material-documents/${negGrDocId}/cancel`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ reason: 'Should fail negative value' }),
    });
    assert.equal(negCancel.status, 409);
    assert.equal((await negCancel.json()).error, 'NEGATIVE_STOCK_VALUE');
    await assertLedgerAndStockMatch(baseUrl, headers, 'after-neg-102-guard');

    // 7. Consumed-stock 102 edge case: STOCK_VALUE_MISMATCH_ON_ZERO_QTY (10@200 + 10@100, sell 10, cancel 10@100)
    const zeroMatId = (
      await (
        await fetch(`${baseUrl}/api/mm/materials`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            code: 'ZERO-102',
            name: 'Zero Qty Value Guard',
            unit: 'ADET',
            stock_qty: 10,
            unit_price: 200,
            warehouse: '0001',
          }),
        })
      ).json()
    ).item.id;
    const zeroGrDocId = (
      await (
        await fetch(`${baseUrl}/api/mm/material-documents`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            movement_type: '101',
            items: [
              { material_id: zeroMatId, quantity: 10, unit_price: 100, storage_location: '0001' },
            ],
          }),
        })
      ).json()
    ).item.id;
    assert.equal(
      (
        await fetch(`${baseUrl}/api/mm/material-documents`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            movement_type: '601',
            items: [{ material_id: zeroMatId, quantity: 10, storage_location: '0001' }],
          }),
        })
      ).status,
      201
    );
    const zeroCancel = await fetch(`${baseUrl}/api/mm/material-documents/${zeroGrDocId}/cancel`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ reason: 'Should fail zero qty with value' }),
    });
    assert.equal(zeroCancel.status, 409);
    assert.equal((await zeroCancel.json()).error, 'STOCK_VALUE_MISMATCH_ON_ZERO_QTY');
    await assertLedgerAndStockMatch(baseUrl, headers, 'after-zero-102-guard');
  } finally {
    await stopServer(proc);
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

test('accounting integrity: legacy stock_value_minor backfill & read-only mismatch report', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-acct-legacy-'));
  const prevDataDir = process.env.ERP_DATA_DIR;
  process.env.ERP_DATA_DIR = tmpDir;
  const cfg = {
    company: { name: 'LegacyTest', slug: 'legacy-test', companyCode: '1000', sector: 'Test' },
    localization: { language: 'en', currency: 'TRY', vatRate: 20 },
    modules: ['MM', 'FI'],
    users: [{ name: 'Admin', email: 'a@b.c', password: 'Password123!', role: 'ADMIN' }],
    deployment: { dbType: 'sqlite', includeDemoData: false },
  };
  const db = await createDbAdapter(cfg);
  try {
    await ensureSchema(db, cfg);
    await seedAccounts(db);
    await seedStorageLocations(db);

    // Simulate a legacy un-reconciled row written directly to mm_materials (no 153 FI entry)
    const ins = await db.execute(
      `INSERT INTO mm_materials (code, name, unit, stock_qty, unit_price, stock_value_minor, warehouse, created_at)
       VALUES ('LEGACY-1', 'Unreconciled Item', 'ADET', 5, 100, 50000, '0001', ?)`,
      [new Date().toISOString()]
    );
    await db.execute(
      `INSERT INTO mm_stock (material_id, storage_location, quantity) VALUES (?, '0001', 5)`,
      [ins.insertId]
    );

    const recon = await getInventoryLedgerReconciliation(db);
    assert.equal(recon.is_reconciled, false);
    assert.equal(recon.difference_minor, 50000);

    // Must not silently alter the row
    const rowAfter = await db.queryOne('SELECT stock_value_minor FROM mm_materials WHERE id = ?', [
      ins.insertId,
    ]);
    assert.equal(Number(rowAfter.stock_value_minor), 50000);

    // Still verify balanced trial balance after a real 561 posting + manual cancel
    const mat2 = await db.execute(
      `INSERT INTO mm_materials (code, name, unit, stock_qty, unit_price, stock_value_minor, warehouse, created_at)
       VALUES ('DIR-1', 'Direct', 'ADET', 0, 50, 0, '0001', ?)`,
      [new Date().toISOString()]
    );
    const doc = await postMaterialDocument(
      db,
      {
        movement_type: '561',
        items: [
          { material_id: mat2.insertId, quantity: 4, unit_price: 50, storage_location: '0001' },
        ],
      },
      { id: null, name: 'Test' },
      cfg
    );
    await cancelMaterialDocument(db, doc.id, { id: null, name: 'Test' }, 'revert', cfg);
    const tb = await getTrialBalance(db, cfg);
    assert.equal(tb.totals.debit_minor, tb.totals.credit_minor);
    assert.equal(toMinor(500), 50000);
  } finally {
    await db.close();
    if (prevDataDir === undefined) delete process.env.ERP_DATA_DIR;
    else process.env.ERP_DATA_DIR = prevDataDir;
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
