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
import { getTrialBalance, postDocument, seedAccounts, toMinor } from '../services/ledger.mjs';
import { cancelVendorInvoice, postVendorInvoice } from '../services/miro.mjs';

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

function acctBalMinor(tb, code) {
  const row = tb.items.find((a) => a.account_code === code);
  return row ? toMinor(row.balance) : 0;
}

async function assertInvariants(baseUrl, headers, label) {
  const tb = await (await fetch(`${baseUrl}/api/fi/trial-balance`, { headers })).json();
  assert.equal(
    toMinor(tb.totals.debit),
    toMinor(tb.totals.credit),
    `${label}: trial balance must balance`
  );
  const recon = await (await fetch(`${baseUrl}/api/mm/reconciliation`, { headers })).json();
  assert.equal(recon.is_reconciled, true, `${label}: recon failed: ${JSON.stringify(recon)}`);
  assert.equal(recon.difference_minor, 0, `${label}: difference_minor must be 0`);
  const invBal = acctBalMinor(tb, '150') + acctBalMinor(tb, '153');
  assert.equal(invBal, recon.total_stock_value_minor, `${label}: 150+153 mismatch`);
  return { tb, recon };
}

test('MIRO migrations: FI-disabled install and legacy 320 backfill + paid legacy 102 guard', async () => {
  // 1. MM-only install (FI disabled) must NOT fail on fi_lines reference
  const mmDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-miro-mm-'));
  const prevDir = process.env.ERP_DATA_DIR;
  process.env.ERP_DATA_DIR = mmDir;
  const mmCfg = { modules: ['MM'], localization: { language: 'en', currency: 'TRY', vatRate: 20 } };
  const mmDb = await createDbAdapter(mmCfg);
  try {
    await ensureSchema(mmDb, mmCfg);
    await seedStorageLocations(mmDb);
    const tables = await mmDb.queryAll(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='mm_vendor_invoices'"
    );
    assert.equal(tables.length, 1);
  } finally {
    await mmDb.close();
    if (prevDir === undefined) delete process.env.ERP_DATA_DIR;
    else process.env.ERP_DATA_DIR = prevDir;
    fs.rmSync(mmDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }

  // 2. Legacy 101->320 backfill via 033 + MIRO rejection + paid legacy 102 guard
  const legDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-miro-leg-'));
  process.env.ERP_DATA_DIR = legDir;
  const legCfg = {
    modules: ['MM', 'FI'],
    localization: { language: 'en', currency: 'TRY', vatRate: 20 },
  };
  const legDb = await createDbAdapter(legCfg);
  try {
    // Run full schema first, then simulate pre-033 legacy 101->320 record
    await ensureSchema(legDb, legCfg);
    await seedAccounts(legDb);
    await seedStorageLocations(legDb);
    const vRes = await legDb.execute(
      `INSERT INTO mm_vendors (code, name, created_at) VALUES ('V-LEG', 'Legacy Vendor', '2026-01-01T00:00:00Z')`
    );
    const mRes = await legDb.execute(
      `INSERT INTO mm_materials (code, name, unit, stock_qty, unit_price, stock_value_minor, warehouse, created_at)
       VALUES ('M-LEG', 'Legacy Mat', 'ADET', 5, 100, 50000, '0001', '2026-01-01T00:00:00Z')`
    );
    await legDb.execute(
      `INSERT INTO mm_stock (material_id, storage_location, quantity) VALUES (?, '0001', 5)`,
      [mRes.insertId]
    );
    const fiDoc = await postDocument(
      legDb,
      {
        header: {
          doc_type: 'WE',
          posting_date: '2026-01-05',
          source: 'MM_GOODS_MOVEMENT',
          source_id: '4900000099',
        },
        lines: [
          { account_code: '153', debit_minor: 50000, credit_minor: 0 },
          {
            account_code: '320',
            debit_minor: 0,
            credit_minor: 50000,
            partner_type: 'VENDOR',
            partner_id: vRes.insertId,
          },
        ],
      },
      { id: null, name: 'Test' },
      legCfg
    );
    const grRes = await legDb.execute(
      `INSERT INTO mm_material_documents (mat_doc_no, fiscal_year, movement_type, posting_date, fi_document_id, gr_clearing_account, created_at)
       VALUES ('4900000099', 2026, '101', '2026-01-05', ?, NULL, '2026-01-05T00:00:00Z')`,
      [fiDoc.id]
    );
    const grItemRes = await legDb.execute(
      `INSERT INTO mm_material_document_items (document_id, line_no, material_id, quantity, unit, storage_location, amount_minor)
       VALUES (?, 1, ?, 5, 'ADET', '0001', 50000)`,
      [grRes.insertId, mRes.insertId]
    );

    // Re-run 033 backfill by deleting its schema_migrations marker
    await legDb.execute("DELETE FROM schema_migrations WHERE id = '033_mm_fi_gr_backfill'");
    await ensureSchema(legDb, legCfg);

    const backfilled = await legDb.queryOne(
      'SELECT gr_clearing_account FROM mm_material_documents WHERE id = ?',
      [grRes.insertId]
    );
    assert.equal(backfilled.gr_clearing_account, '320');

    // MIRO MUST reject legacy 320 GR
    await assert.rejects(
      () =>
        postVendorInvoice(
          legDb,
          {
            vendor_invoice_no: 'LEG-INV-1',
            items: [{ mat_doc_item_id: grItemRes.insertId, quantity: 5, unit_price: 100 }],
          },
          { id: null, name: 'Test' },
          legCfg
        ),
      (err) => err.errorCode === 'LEGACY_GR_ALREADY_POSTED_TO_AP' && err.statusCode === 409
    );

    // Pay the legacy 320 vendor via KZ document -> 102 cancel MUST be blocked with LEGACY_GR_ALREADY_PAID
    await postDocument(
      legDb,
      {
        header: {
          doc_type: 'KZ',
          posting_date: '2026-01-10',
          source: 'FI_PAYMENT',
          source_id: 'PAY-LEG-1',
        },
        lines: [
          {
            account_code: '320',
            debit_minor: 50000,
            credit_minor: 0,
            partner_type: 'VENDOR',
            partner_id: vRes.insertId,
          },
          { account_code: '102', debit_minor: 0, credit_minor: 50000 },
        ],
      },
      { id: null, name: 'Test' },
      legCfg
    );
    await assert.rejects(
      () =>
        cancelMaterialDocument(legDb, grRes.insertId, { id: null, name: 'Test' }, 'undo', legCfg),
      (err) => err.errorCode === 'LEGACY_GR_ALREADY_PAID' && err.statusCode === 409
    );
    assert.equal(typeof getTrialBalance, 'function');
    assert.equal(typeof getInventoryLedgerReconciliation, 'function');
    assert.equal(typeof postMaterialDocument, 'function');
    assert.equal(typeof cancelVendorInvoice, 'function');
  } finally {
    await legDb.close();
    if (prevDir === undefined) delete process.env.ERP_DATA_DIR;
    else process.env.ERP_DATA_DIR = prevDir;
    fs.rmSync(legDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

test('MIRO end-to-end: partial penny drain, 102 guard, aggregated variance split and MR8M after full sale', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sapforge-miro-e2e-'));
  const dataDir = path.join(tmpDir, 'data');
  const configPath = path.join(tmpDir, 'erp.config.json');
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;

  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(
    configPath,
    JSON.stringify({
      company: {
        name: 'MiroCo',
        slug: 'miro-co',
        companyCode: '1000',
        sector: 'Manufacturing',
        taxId: '1234567890',
        primaryColor: '#1E3A2F',
        logoText: 'MC',
      },
      localization: { language: 'en', currency: 'TRY', vatRate: 20 },
      modules: ['MM', 'SD', 'FI'],
      customFields: [],
      users: [
        {
          name: 'Admin',
          email: 'admin@miro.test',
          password: 'Password123!',
          role: 'ADMIN',
          department: 'MM',
        },
      ],
      deployment: {
        dbType: 'sqlite',
        targetOs: 'both',
        port,
        includeDemoData: false,
        appTitle: 'Miro ERP',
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
        body: JSON.stringify({ email: 'admin@miro.test', password: 'Password123!' }),
      })
    ).json();
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${login.token}`,
    };

    // --- Scenario A: Condition 3 (3 units totaling 100.00 -> 3 partial invoices -> 329 exact 0.00) ---
    const matA = (
      await (
        await fetch(`${baseUrl}/api/mm/materials`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            code: 'PENNY-3',
            name: 'Three Unit GR',
            unit: 'ADET',
            stock_qty: 0,
            unit_price: 0,
            warehouse: '0001',
          }),
        })
      ).json()
    ).item;
    const grA = (
      await (
        await fetch(`${baseUrl}/api/mm/material-documents`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            movement_type: '101',
            items: [
              { material_id: matA.id, quantity: 3, unit_price: 100 / 3, storage_location: '0001' },
            ],
          }),
        })
      ).json()
    ).item;
    const grAItemId = grA.items[0].id;
    assert.equal(grA.items[0].amount_minor, 10000);

    const miro1 = await fetch(`${baseUrl}/api/mm/vendor-invoices`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        vendor_invoice_no: 'P-1',
        vat_rate: 0,
        items: [{ mat_doc_item_id: grAItemId, quantity: 1, invoice_amount_minor: 3333 }],
      }),
    });
    assert.equal(miro1.status, 201);
    const miro1Json = await miro1.json();

    // 102 cancel MUST be blocked once any part is invoiced
    const blocked102 = await fetch(`${baseUrl}/api/mm/material-documents/${grA.id}/cancel`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ reason: 'Try cancel invoiced GR' }),
    });
    assert.equal(blocked102.status, 409);
    assert.equal((await blocked102.json()).error, 'GR_ALREADY_INVOICED');

    // Generic FB03 reverse on KR MUST be blocked
    const blockedFb03 = await fetch(
      `${baseUrl}/api/fi/documents/${miro1Json.fiDocument.id}/reverse`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ reason: 'Try generic reverse' }),
      }
    );
    assert.equal(blockedFb03.status, 409);
    assert.equal((await blockedFb03.json()).error, 'REVERSE_FROM_SOURCE_DOCUMENT');

    // Over-invoicing rejected
    const overInv = await fetch(`${baseUrl}/api/mm/vendor-invoices`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        vendor_invoice_no: 'P-OVER',
        vat_rate: 0,
        items: [{ mat_doc_item_id: grAItemId, quantity: 3, unit_price: 33.33 }],
      }),
    });
    assert.equal(overInv.status, 409);
    assert.equal((await overInv.json()).error, 'EXCEEDS_OPEN_GR_QTY');

    assert.equal(
      (
        await fetch(`${baseUrl}/api/mm/vendor-invoices`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            vendor_invoice_no: 'P-2',
            vat_rate: 0,
            items: [{ mat_doc_item_id: grAItemId, quantity: 1, invoice_amount_minor: 3333 }],
          }),
        })
      ).status,
      201
    );
    const miro3 = await fetch(`${baseUrl}/api/mm/vendor-invoices`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        vendor_invoice_no: 'P-3',
        vat_rate: 0,
        items: [{ mat_doc_item_id: grAItemId, quantity: 1, invoice_amount_minor: 3334 }],
      }),
    });
    assert.equal(miro3.status, 201);
    const { tb: tbA } = await assertInvariants(baseUrl, headers, 'after-3-partial-invoices');
    assert.equal(acctBalMinor(tbA, '329'), 0, '329 GR/IR must be exact 0.00 after closing line');

    // --- Scenario B: Condition 4 (2 GR lines same material aggregated; no double-counting stock) ---
    const matB = (
      await (
        await fetch(`${baseUrl}/api/mm/materials`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            code: 'AGG-VAR',
            name: 'Aggregate Variance Mat',
            unit: 'ADET',
            stock_qty: 0,
            unit_price: 100,
            warehouse: '0001',
          }),
        })
      ).json()
    ).item;
    const grB1 = (
      await (
        await fetch(`${baseUrl}/api/mm/material-documents`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            movement_type: '101',
            items: [
              { material_id: matB.id, quantity: 5, unit_price: 100, storage_location: '0001' },
            ],
          }),
        })
      ).json()
    ).item;
    const grB2 = (
      await (
        await fetch(`${baseUrl}/api/mm/material-documents`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            movement_type: '101',
            items: [
              { material_id: matB.id, quantity: 5, unit_price: 100, storage_location: '0001' },
            ],
          }),
        })
      ).json()
    ).item;
    // Sell 6 -> 4 remain in stock
    assert.equal(
      (
        await fetch(`${baseUrl}/api/mm/material-documents`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            movement_type: '601',
            items: [{ material_id: matB.id, quantity: 6, storage_location: '0001' }],
          }),
        })
      ).status,
      201
    );

    const { tb: preB } = await assertInvariants(baseUrl, headers, 'pre-agg-var');
    const pre621 = acctBalMinor(preB, '621');

    // Invoice BOTH lines @ 110 (+100 total variance). 4/10 -> 40 to 153, 6/10 -> 60 to 621.
    const miroB = await (
      await fetch(`${baseUrl}/api/mm/vendor-invoices`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          vendor_invoice_no: 'AGG-1',
          vat_rate: 0,
          items: [
            { mat_doc_item_id: grB1.items[0].id, quantity: 5, unit_price: 110 },
            { mat_doc_item_id: grB2.items[0].id, quantity: 5, unit_price: 110 },
          ],
        }),
      })
    ).json();
    const sumStockAdj = miroB.invoice.items.reduce((s, i) => s + i.stock_adj_minor, 0);
    const sumPnlAdj = miroB.invoice.items.reduce((s, i) => s + i.pnl_adj_minor, 0);
    assert.equal(sumStockAdj, 4000, '4/10 of +100 variance must go to stock (40.00)');
    assert.equal(sumPnlAdj, 6000, '6/10 of +100 variance must go to 621 (60.00)');
    const { tb: postB } = await assertInvariants(baseUrl, headers, 'post-agg-var');
    assert.equal(acctBalMinor(postB, '621') - pre621, 6000);

    // --- Scenario C: Condition 2 (MR8M after stock completely sold -> NO ghost value, NO 409) ---
    // Cheap invoice (10@90 on 10@100 GR), sell ALL 10, then MR8M cancel
    const matC = (
      await (
        await fetch(`${baseUrl}/api/mm/materials`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            code: 'MR8M-CHEAP',
            name: 'Cheap then sold',
            unit: 'ADET',
            stock_qty: 0,
            unit_price: 100,
            warehouse: '0001',
          }),
        })
      ).json()
    ).item;
    const grC = (
      await (
        await fetch(`${baseUrl}/api/mm/material-documents`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            movement_type: '101',
            items: [
              { material_id: matC.id, quantity: 10, unit_price: 100, storage_location: '0001' },
            ],
          }),
        })
      ).json()
    ).item;
    const miroC = (
      await (
        await fetch(`${baseUrl}/api/mm/vendor-invoices`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            vendor_invoice_no: 'CHEAP-1',
            vat_rate: 0,
            items: [{ mat_doc_item_id: grC.items[0].id, quantity: 10, unit_price: 90 }],
          }),
        })
      ).json()
    ).invoice;
    // Sell all 10
    assert.equal(
      (
        await fetch(`${baseUrl}/api/mm/material-documents`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            movement_type: '601',
            items: [{ material_id: matC.id, quantity: 10, storage_location: '0001' }],
          }),
        })
      ).status,
      201
    );
    const mr8mC = await fetch(`${baseUrl}/api/mm/vendor-invoices/${miroC.id}/cancel`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ reason: 'Credit memo' }),
    });
    assert.equal(mr8mC.status, 200);
    await assertInvariants(baseUrl, headers, 'after-mr8m-cheap-sold');
    const ovC = (
      await (await fetch(`${baseUrl}/api/mm/stock-overview`, { headers })).json()
    ).items.find((i) => i.material_id === matC.id);
    assert.equal(ovC.total_qty, 0);
    assert.equal(ovC.stock_value_minor, 0, 'Must NOT leave ghost value when qty is 0');

    // Expensive invoice (10@110 on 10@100 GR), sell ALL 10, then MR8M cancel (no 409 deadlock!)
    const matD = (
      await (
        await fetch(`${baseUrl}/api/mm/materials`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            code: 'MR8M-EXP',
            name: 'Expensive then sold',
            unit: 'ADET',
            stock_qty: 0,
            unit_price: 100,
            warehouse: '0001',
          }),
        })
      ).json()
    ).item;
    const grD = (
      await (
        await fetch(`${baseUrl}/api/mm/material-documents`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            movement_type: '101',
            items: [
              { material_id: matD.id, quantity: 10, unit_price: 100, storage_location: '0001' },
            ],
          }),
        })
      ).json()
    ).item;
    const miroD = (
      await (
        await fetch(`${baseUrl}/api/mm/vendor-invoices`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            vendor_invoice_no: 'EXP-1',
            vat_rate: 0,
            items: [{ mat_doc_item_id: grD.items[0].id, quantity: 10, unit_price: 110 }],
          }),
        })
      ).json()
    ).invoice;
    assert.equal(
      (
        await fetch(`${baseUrl}/api/mm/material-documents`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            movement_type: '601',
            items: [{ material_id: matD.id, quantity: 10, storage_location: '0001' }],
          }),
        })
      ).status,
      201
    );
    const mr8mD = await fetch(`${baseUrl}/api/mm/vendor-invoices/${miroD.id}/cancel`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ reason: 'Wrong vendor invoice' }),
    });
    assert.equal(mr8mD.status, 200);
    await assertInvariants(baseUrl, headers, 'after-mr8m-exp-sold');
    const ovD = (
      await (await fetch(`${baseUrl}/api/mm/stock-overview`, { headers })).json()
    ).items.find((i) => i.material_id === matD.id);
    assert.equal(ovD.total_qty, 0);
    assert.equal(ovD.stock_value_minor, 0);

    // --- Scenario D: Exact account reversal when stock is sold -> invoiced -> new GR arrives -> MR8M ---
    const matE = (
      await (
        await fetch(`${baseUrl}/api/mm/materials`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            code: 'MR8M-NEWGR',
            name: 'New GR isolation test',
            unit: 'ADET',
            stock_qty: 0,
            unit_price: 100,
            warehouse: '0001',
          }),
        })
      ).json()
    ).item;
    const { tb: preETb } = await assertInvariants(baseUrl, headers, 'pre-scenario-d');
    const preE621 = acctBalMinor(preETb, '621');
    const preE649 = acctBalMinor(preETb, '649');

    // 10@100 GR -> sell all 10 (621 +1000) -> MIRO 10@150 (621 +500, stock_adj 0) -> new 10@100 GR -> MR8M
    const grE1 = (
      await (
        await fetch(`${baseUrl}/api/mm/material-documents`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            movement_type: '101',
            items: [
              { material_id: matE.id, quantity: 10, unit_price: 100, storage_location: '0001' },
            ],
          }),
        })
      ).json()
    ).item;
    await fetch(`${baseUrl}/api/mm/material-documents`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        movement_type: '601',
        items: [{ material_id: matE.id, quantity: 10, storage_location: '0001' }],
      }),
    });
    const miroE = (
      await (
        await fetch(`${baseUrl}/api/mm/vendor-invoices`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            vendor_invoice_no: 'NEWGR-EXP-1',
            vat_rate: 0,
            items: [{ mat_doc_item_id: grE1.items[0].id, quantity: 10, unit_price: 150 }],
          }),
        })
      ).json()
    ).invoice;
    assert.equal(miroE.items[0].stock_adj_minor, 0);
    assert.equal(miroE.items[0].pnl_adj_minor, 50000);

    // Subsequent unrelated 10@100 GR arrives
    await fetch(`${baseUrl}/api/mm/material-documents`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        movement_type: '101',
        items: [{ material_id: matE.id, quantity: 10, unit_price: 100, storage_location: '0001' }],
      }),
    });

    const mr8mE = await fetch(`${baseUrl}/api/mm/vendor-invoices/${miroE.id}/cancel`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ reason: 'Reverse expensive sold invoice' }),
    });
    assert.equal(mr8mE.status, 200);
    const { tb: postETb } = await assertInvariants(baseUrl, headers, 'after-mr8m-newgr-exp');
    const ovE = (
      await (await fetch(`${baseUrl}/api/mm/stock-overview`, { headers })).json()
    ).items.find((i) => i.material_id === matE.id);
    assert.equal(ovE.total_qty, 10);
    assert.equal(ovE.stock_value_minor, 100000, 'New GR stock value must remain 1000.00');
    assert.equal(ovE.map, 100, 'New GR MAP must remain 100.00');
    assert.equal(acctBalMinor(postETb, '621') - preE621, 100000, '621 delta must be exact 1000.00');

    // Favorable sold-portion reversal (649 exact reversal without touching new GR stock)
    const grE2 = (
      await (
        await fetch(`${baseUrl}/api/mm/material-documents`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            movement_type: '101',
            items: [
              { material_id: matE.id, quantity: 10, unit_price: 100, storage_location: '0001' },
            ],
          }),
        })
      ).json()
    ).item;
    await fetch(`${baseUrl}/api/mm/material-documents`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        movement_type: '601',
        items: [{ material_id: matE.id, quantity: 20, storage_location: '0001' }],
      }),
    });
    const miroE2 = (
      await (
        await fetch(`${baseUrl}/api/mm/vendor-invoices`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            vendor_invoice_no: 'NEWGR-FAV-1',
            vat_rate: 0,
            items: [{ mat_doc_item_id: grE2.items[0].id, quantity: 10, unit_price: 80 }],
          }),
        })
      ).json()
    ).invoice;
    assert.equal(miroE2.items[0].stock_adj_minor, 0);
    assert.equal(miroE2.items[0].pnl_adj_minor, -20000);
    // New unrelated 10@100 GR arrives before MR8M
    await fetch(`${baseUrl}/api/mm/material-documents`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        movement_type: '101',
        items: [{ material_id: matE.id, quantity: 10, unit_price: 100, storage_location: '0001' }],
      }),
    });
    const mr8mE2 = await fetch(`${baseUrl}/api/mm/vendor-invoices/${miroE2.id}/cancel`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ reason: 'Reverse favorable sold invoice' }),
    });
    assert.equal(mr8mE2.status, 200);
    const { tb: postE2Tb } = await assertInvariants(baseUrl, headers, 'after-mr8m-newgr-fav');
    const ovE2 = (
      await (await fetch(`${baseUrl}/api/mm/stock-overview`, { headers })).json()
    ).items.find((i) => i.material_id === matE.id);
    assert.equal(ovE2.total_qty, 10);
    assert.equal(ovE2.stock_value_minor, 100000, 'Unrelated new GR stock must remain 1000.00');
    assert.equal(ovE2.map, 100);
    assert.equal(
      acctBalMinor(postE2Tb, '649'),
      preE649,
      '649 must return to exact pre-invoice balance'
    );

    // --- Scenario E: Single-vendor enforcement (409 MIXED_VENDORS_NOT_ALLOWED / VENDOR_MISMATCH) ---
    const v1 = (
      await (
        await fetch(`${baseUrl}/api/mm/vendors`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ code: 'VEND-1', name: 'Vendor One' }),
        })
      ).json()
    ).item;
    const v2 = (
      await (
        await fetch(`${baseUrl}/api/mm/vendors`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ code: 'VEND-2', name: 'Vendor Two' }),
        })
      ).json()
    ).item;
    const po1 = (
      await (
        await fetch(`${baseUrl}/api/mm/purchase-orders`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            vendor_id: v1.id,
            vendor_name: v1.name,
            material_id: matE.id,
            quantity: 2,
            unit_price: 100,
          }),
        })
      ).json()
    ).item;
    const po2 = (
      await (
        await fetch(`${baseUrl}/api/mm/purchase-orders`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            vendor_id: v2.id,
            vendor_name: v2.name,
            material_id: matE.id,
            quantity: 2,
            unit_price: 100,
          }),
        })
      ).json()
    ).item;
    const po1Recv = await (
      await fetch(`${baseUrl}/api/mm/purchase-orders/${po1.id}/status`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ status: 'RECEIVED' }),
      })
    ).json();
    const po2Recv = await (
      await fetch(`${baseUrl}/api/mm/purchase-orders/${po2.id}/status`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ status: 'RECEIVED' }),
      })
    ).json();
    const grV1ItemId = po1Recv.materialDocument.items[0].id;
    const grV2ItemId = po2Recv.materialDocument.items[0].id;

    const { tb: preVendorTb } = await assertInvariants(baseUrl, headers, 'pre-vendor-guards');

    const mixedRes = await fetch(`${baseUrl}/api/mm/vendor-invoices`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        vendor_invoice_no: 'MIXED-1',
        items: [
          { mat_doc_item_id: grV1ItemId, quantity: 2, unit_price: 100 },
          { mat_doc_item_id: grV2ItemId, quantity: 2, unit_price: 100 },
        ],
      }),
    });
    assert.equal(mixedRes.status, 409);
    assert.equal((await mixedRes.json()).error, 'MIXED_VENDORS_NOT_ALLOWED');

    const mismatchRes = await fetch(`${baseUrl}/api/mm/vendor-invoices`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        vendor_invoice_no: 'MISMATCH-1',
        vendor_id: v2.id,
        items: [{ mat_doc_item_id: grV1ItemId, quantity: 2, unit_price: 100 }],
      }),
    });
    assert.equal(mismatchRes.status, 409);
    assert.equal((await mismatchRes.json()).error, 'VENDOR_MISMATCH');

    const { tb: postVendorTb } = await assertInvariants(baseUrl, headers, 'post-vendor-guards');
    assert.equal(acctBalMinor(postVendorTb, '329'), acctBalMinor(preVendorTb, '329'));
    assert.equal(acctBalMinor(postVendorTb, '320'), acctBalMinor(preVendorTb, '320'));
  } finally {
    await stopServer(proc);
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
