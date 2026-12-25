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
import { cancelMaterialDocument, seedStorageLocations } from '../services/inventory.mjs';
import { postDocument, seedAccounts, toMinor } from '../services/ledger.mjs';
import { listOpenPayables, postOutgoingPayment, reversePayment } from '../services/payments.mjs';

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

test('F-53 full P2P cycle: PO -> 101 -> MIRO -> partial & concurrent KZ payments -> reversals -> zero 329/320', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sapforge-f53-'));
  const dataDir = path.join(tmpDir, 'data');
  const configPath = path.join(tmpDir, 'erp.config.json');
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;

  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(
    configPath,
    JSON.stringify({
      company: {
        name: 'F53Co',
        slug: 'f53-co',
        companyCode: '1000',
        sector: 'Manufacturing',
        taxId: '1234567890',
        primaryColor: '#1E3A2F',
        logoText: 'F5',
      },
      localization: { language: 'en', currency: 'TRY', vatRate: 20 },
      modules: ['MM', 'SD', 'FI'],
      customFields: [],
      users: [
        {
          name: 'Admin',
          email: 'admin@f53.test',
          password: 'Password123!',
          role: 'ADMIN',
          department: 'FI',
        },
      ],
      deployment: {
        dbType: 'sqlite',
        targetOs: 'both',
        port,
        includeDemoData: false,
        appTitle: 'F53 ERP',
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
        body: JSON.stringify({ email: 'admin@f53.test', password: 'Password123!' }),
      })
    ).json();
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${login.token}`,
    };

    const vendor = (
      await (
        await fetch(`${baseUrl}/api/mm/vendors`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ code: 'V-P2P', name: 'P2P Vendor' }),
        })
      ).json()
    ).item;
    const mat = (
      await (
        await fetch(`${baseUrl}/api/mm/materials`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            code: 'P2P-MAT',
            name: 'P2P Material',
            unit: 'ADET',
            stock_qty: 0,
            unit_price: 100,
            warehouse: '0001',
          }),
        })
      ).json()
    ).item;
    const po = (
      await (
        await fetch(`${baseUrl}/api/mm/purchase-orders`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            vendor_id: vendor.id,
            vendor_name: vendor.name,
            material_id: mat.id,
            quantity: 10,
            unit_price: 100,
          }),
        })
      ).json()
    ).item;
    const recv = await (
      await fetch(`${baseUrl}/api/mm/purchase-orders/${po.id}/status`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ status: 'RECEIVED' }),
      })
    ).json();
    const grItemId = recv.materialDocument.items[0].id;

    // MIRO: 10@100 + 20% VAT = 1200.00 -> 329 = 0, 320 = -1200
    const miro = await (
      await fetch(`${baseUrl}/api/mm/vendor-invoices`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          vendor_invoice_no: 'VINV-1',
          vat_rate: 20,
          items: [{ mat_doc_item_id: grItemId, quantity: 10, unit_price: 100 }],
        }),
      })
    ).json();
    const invId = miro.invoice.id;
    const { tb: postMiroTb } = await assertInvariants(baseUrl, headers, 'post-miro');
    assert.equal(acctBalMinor(postMiroTb, '329'), 0);
    assert.equal(acctBalMinor(postMiroTb, '320'), -120000);

    // Partial payment #1: 500.00 via 102
    const p1Res = await fetch(`${baseUrl}/api/fi/payments/outgoing`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ invoice_id: invId, amount: 500, payment_account: '102' }),
    });
    assert.equal(p1Res.status, 201);
    const p1 = await p1Res.json();
    assert.equal(p1.fiDocument.doc_type, 'KZ');
    assert.equal(p1.fiDocument.source, 'FI_PAYMENT');
    assert.equal(p1.invoice.payment_status, 'PARTIAL');
    assert.equal(p1.invoice.remaining_minor, 70000);

    // Overpayment rejected
    const overRes = await fetch(`${baseUrl}/api/fi/payments/outgoing`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ invoice_id: invId, amount: 800, payment_account: '102' }),
    });
    assert.equal(overRes.status, 409);
    assert.equal((await overRes.json()).error, 'OVERPAYMENT_NOT_ALLOWED');

    // MR8M blocked while payment exists
    const mr8mBlocked = await fetch(`${baseUrl}/api/mm/vendor-invoices/${invId}/cancel`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ reason: 'Try cancel paid invoice' }),
    });
    assert.equal(mr8mBlocked.status, 409);
    assert.equal((await mr8mBlocked.json()).error, 'INVOICE_HAS_PAYMENTS');

    // Generic FB03 reverse on KZ blocked
    const kzFb03 = await fetch(`${baseUrl}/api/fi/documents/${p1.fiDocument.id}/reverse`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ reason: 'Try generic reverse KZ' }),
    });
    assert.equal(kzFb03.status, 409);
    assert.equal((await kzFb03.json()).error, 'REVERSE_FROM_SOURCE_DOCUMENT');

    // Concurrent final payment burst (two simultaneous 700.00 requests -> exactly 1 succeeds)
    const [c1, c2] = await Promise.all([
      fetch(`${baseUrl}/api/fi/payments/outgoing`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ invoice_id: invId, amount: 700, payment_account: '100' }),
      }),
      fetch(`${baseUrl}/api/fi/payments/outgoing`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ invoice_id: invId, amount: 700, payment_account: '100' }),
      }),
    ]);
    assert.deepEqual([c1.status, c2.status].sort(), [201, 409]);
    const p2 = c1.status === 201 ? await c1.json() : await c2.json();
    assert.equal(p2.invoice.payment_status, 'PAID');
    assert.equal(p2.invoice.paid_minor, 120000);

    const { tb: paidTb } = await assertInvariants(baseUrl, headers, 'fully-paid');
    assert.equal(acctBalMinor(paidTb, '329'), 0);
    assert.equal(acctBalMinor(paidTb, '320'), 0);

    // Reverse p2 -> PARTIAL -> MR8M still blocked
    const rev2 = await fetch(`${baseUrl}/api/fi/payments/${p2.payment.id}/reverse`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ reason: 'Undo p2' }),
    });
    assert.equal(rev2.status, 200);
    assert.equal((await rev2.json()).invoice.payment_status, 'PARTIAL');
    assert.equal(
      (
        await fetch(`${baseUrl}/api/mm/vendor-invoices/${invId}/cancel`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ reason: 'Still has p1' }),
        })
      ).status,
      409
    );

    // Reverse p1 -> OPEN -> MR8M succeeds -> PO revert (102) succeeds -> all zeroed cleanly
    assert.equal(
      (
        await fetch(`${baseUrl}/api/fi/payments/${p1.payment.id}/reverse`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ reason: 'Undo p1' }),
        })
      ).status,
      200
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/mm/vendor-invoices/${invId}/cancel`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ reason: 'MR8M allowed now' }),
        })
      ).status,
      200
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/mm/purchase-orders/${po.id}/revert`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ target_status: 'CANCELLED', reason: '102 allowed now' }),
        })
      ).status,
      200
    );

    const { tb: finalTb, recon: finalRecon } = await assertInvariants(
      baseUrl,
      headers,
      'final-zero'
    );
    assert.equal(acctBalMinor(finalTb, '329'), 0);
    assert.equal(acctBalMinor(finalTb, '320'), 0);
    assert.equal(finalRecon.total_stock_value_minor, 0);
  } finally {
    await stopServer(proc);
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

test('F-53 legacy 320: concurrent payment burst serialized inside tx and 102 guard enforced', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sapforge-f53-leg-'));
  const prevDir = process.env.ERP_DATA_DIR;
  process.env.ERP_DATA_DIR = tmpDir;
  const cfg = {
    modules: ['MM', 'FI'],
    localization: { language: 'en', currency: 'TRY', vatRate: 20 },
  };
  const db = await createDbAdapter(cfg);
  try {
    await ensureSchema(db, cfg);
    await seedAccounts(db);
    await seedStorageLocations(db);

    const vRes = await db.execute(
      `INSERT INTO mm_vendors (code, name, created_at) VALUES ('V-L320', 'Legacy 320 Vendor', '2026-01-01T00:00:00Z')`
    );
    const mRes = await db.execute(
      `INSERT INTO mm_materials (code, name, unit, stock_qty, unit_price, stock_value_minor, warehouse, created_at)
       VALUES ('M-L320', 'Legacy 320 Mat', 'ADET', 5, 100, 50000, '0001', '2026-01-01T00:00:00Z')`
    );
    await db.execute(
      `INSERT INTO mm_stock (material_id, storage_location, quantity) VALUES (?, '0001', 5)`,
      [mRes.insertId]
    );
    const fiDoc = await postDocument(
      db,
      {
        header: {
          doc_type: 'WE',
          posting_date: '2026-01-05',
          source: 'MM_GOODS_MOVEMENT',
          source_id: '4900000888',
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
      cfg
    );
    const grRes = await db.execute(
      `INSERT INTO mm_material_documents (mat_doc_no, fiscal_year, movement_type, posting_date, fi_document_id, gr_clearing_account, created_at)
       VALUES ('4900000888', 2026, '101', '2026-01-05', ?, '320', '2026-01-05T00:00:00Z')`,
      [fiDoc.id]
    );
    await db.execute(
      `INSERT INTO mm_material_document_items (document_id, line_no, material_id, quantity, unit, storage_location, amount_minor)
       VALUES (?, 1, ?, 5, 'ADET', '0001', 50000)`,
      [grRes.insertId, mRes.insertId]
    );

    const openBefore = await listOpenPayables(db, cfg);
    assert.equal(openBefore.legacyVendors.length, 1);
    assert.equal(openBefore.legacyVendors[0].legacy_open_minor, 50000);

    // Concurrent legacy 320 payments: exactly ONE must succeed, the other rejected with OVERPAYMENT_NOT_ALLOWED
    const results = await Promise.allSettled([
      postOutgoingPayment(
        db,
        { vendor_id: vRes.insertId, amount: 500, payment_account: '102' },
        { id: null, name: 'Test' },
        cfg
      ),
      postOutgoingPayment(
        db,
        { vendor_id: vRes.insertId, amount: 500, payment_account: '102' },
        { id: null, name: 'Test' },
        cfg
      ),
    ]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    assert.equal(rejected[0].reason.errorCode, 'OVERPAYMENT_NOT_ALLOWED');

    // Paid legacy 320 GR cannot be cancelled via 102
    await assert.rejects(
      () => cancelMaterialDocument(db, grRes.insertId, { id: null, name: 'Test' }, 'undo', cfg),
      (err) => err.errorCode === 'LEGACY_GR_ALREADY_PAID' && err.statusCode === 409
    );

    // Reverse payment -> 102 cancel now succeeds
    await reversePayment(
      db,
      fulfilled[0].value.payment.id,
      { id: null, name: 'Test' },
      'undo legacy pay',
      cfg
    );
    const revGr = await cancelMaterialDocument(
      db,
      grRes.insertId,
      { id: null, name: 'Test' },
      'undo gr',
      cfg
    );
    assert.equal(revGr.movement_type, '102');
  } finally {
    await db.close();
    if (prevDir === undefined) delete process.env.ERP_DATA_DIR;
    else process.env.ERP_DATA_DIR = prevDir;
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
