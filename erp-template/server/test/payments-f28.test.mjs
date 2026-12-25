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
import { toMinor } from '../services/ledger.mjs';
import { postIncomingPayment, reversePayment } from '../services/payments.mjs';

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

test('F-28 incoming payments: partial receipts, overpayment guard, reversal and VF11 payment guard', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sapforge-f28-'));
  const dataDir = path.join(tmpDir, 'data');
  const configPath = path.join(tmpDir, 'erp.config.json');
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;

  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(
    configPath,
    JSON.stringify({
      company: {
        name: 'PayTestCo',
        slug: 'pay-test',
        companyCode: '1000',
        sector: 'Services',
        taxId: '1234567890',
        primaryColor: '#1E3A2F',
        logoText: 'PT',
      },
      localization: { language: 'en', currency: 'TRY', vatRate: 20 },
      modules: ['MM', 'SD', 'FI'],
      customFields: [],
      users: [
        {
          name: 'Admin',
          email: 'admin@pay.test',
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
        appTitle: 'Pay Test ERP',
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
        body: JSON.stringify({ email: 'admin@pay.test', password: 'Password123!' }),
      })
    ).json();
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${login.token}`,
    };

    const preTb = await (await fetch(`${baseUrl}/api/fi/trial-balance`, { headers })).json();
    const pre100 = acctBalMinor(preTb, '100');
    const pre102 = acctBalMinor(preTb, '102');
    const pre120 = acctBalMinor(preTb, '120');

    // Create a service sales order (1000 net + 20% VAT = 1200 total) and invoice it
    const soRes = await fetch(`${baseUrl}/api/sd/orders`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        customer_name: 'F28 Customer',
        items: [{ description: 'Consulting Service', qty: 1, unit_price: 1000 }],
      }),
    });
    assert.equal(soRes.status, 201);
    const soId = (await soRes.json()).item.id;

    const invRes = await fetch(`${baseUrl}/api/sd/orders/${soId}/status`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ status: 'INVOICED' }),
    });
    assert.equal(invRes.status, 200);
    const inv = (await invRes.json()).invoice;
    assert.equal(inv.total_amount, 1200);
    assert.equal(inv.payment_status, 'OPEN');

    // 1. Partial payment #1: 500.00 to 102 Banks
    const p1Res = await fetch(`${baseUrl}/api/fi/payments/incoming`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ invoice_id: inv.id, amount: 500, payment_account: '102' }),
    });
    assert.equal(p1Res.status, 201);
    const p1 = await p1Res.json();
    assert.equal(p1.fiDocument.doc_type, 'DZ');
    assert.equal(p1.fiDocument.source, 'FI_PAYMENT');
    assert.equal(p1.invoice.payment_status, 'PARTIAL');
    assert.equal(p1.invoice.paid_minor, 50000);
    assert.equal(p1.invoice.remaining_minor, 70000);

    // 2. Overpayment rejected (800 > 700 remaining)
    const overRes = await fetch(`${baseUrl}/api/fi/payments/incoming`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ invoice_id: inv.id, amount: 800, payment_account: '102' }),
    });
    assert.equal(overRes.status, 409);
    assert.equal((await overRes.json()).error, 'OVERPAYMENT_NOT_ALLOWED');

    // 3. VF11 invoice cancellation blocked while payment exists
    const vf11Blocked = await fetch(`${baseUrl}/api/sd/invoices/${inv.id}/cancel`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ reason: 'Try cancel with partial payment' }),
    });
    assert.equal(vf11Blocked.status, 409);
    assert.equal((await vf11Blocked.json()).error, 'INVOICE_HAS_PAYMENTS');

    // 4. Partial payment #2: 700.00 to 100 Cash -> PAID
    const p2Res = await fetch(`${baseUrl}/api/fi/payments/incoming`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ invoice_id: inv.id, amount: 700, payment_account: '100' }),
    });
    assert.equal(p2Res.status, 201);
    const p2 = await p2Res.json();
    assert.equal(p2.invoice.payment_status, 'PAID');
    assert.equal(p2.invoice.paid_minor, 120000);
    assert.equal(p2.invoice.remaining_minor, 0);

    const paidTb = await (await fetch(`${baseUrl}/api/fi/trial-balance`, { headers })).json();
    assert.equal(toMinor(paidTb.totals.debit), toMinor(paidTb.totals.credit));
    assert.equal(acctBalMinor(paidTb, '120'), pre120);
    assert.equal(acctBalMinor(paidTb, '102') - pre102, 50000);
    assert.equal(acctBalMinor(paidTb, '100') - pre100, 70000);

    // 5. Reverse payment #2 -> back to PARTIAL; double reverse blocked
    const rev2Res = await fetch(`${baseUrl}/api/fi/payments/${p2.payment.id}/reverse`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ reason: 'Cash returned' }),
    });
    assert.equal(rev2Res.status, 200);
    const rev2 = await rev2Res.json();
    assert.equal(rev2.reversalFiDocument.doc_type, 'RV');
    assert.equal(rev2.invoice.payment_status, 'PARTIAL');
    assert.equal(rev2.invoice.remaining_minor, 70000);

    const doubleRev = await fetch(`${baseUrl}/api/fi/payments/${p2.payment.id}/reverse`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ reason: 'Second reverse' }),
    });
    assert.equal(doubleRev.status, 409);
    assert.equal((await doubleRev.json()).error, 'ALREADY_REVERSED');

    // 6. VF11 still blocked while payment #1 remains
    const vf11StillBlocked = await fetch(`${baseUrl}/api/sd/invoices/${inv.id}/cancel`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ reason: 'Still has p1' }),
    });
    assert.equal(vf11StillBlocked.status, 409);
    assert.equal((await vf11StillBlocked.json()).error, 'INVOICE_HAS_PAYMENTS');

    // 7. Reverse payment #1 -> OPEN -> VF11 now succeeds and all balances return
    const rev1Res = await fetch(`${baseUrl}/api/fi/payments/${p1.payment.id}/reverse`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ reason: 'Bank reversal' }),
    });
    assert.equal(rev1Res.status, 200);
    assert.equal((await rev1Res.json()).invoice.payment_status, 'OPEN');

    const vf11Ok = await fetch(`${baseUrl}/api/sd/invoices/${inv.id}/cancel`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ reason: 'Now allowed' }),
    });
    assert.equal(vf11Ok.status, 200);

    const finalTb = await (await fetch(`${baseUrl}/api/fi/trial-balance`, { headers })).json();
    assert.equal(toMinor(finalTb.totals.debit), toMinor(finalTb.totals.credit));
    assert.equal(acctBalMinor(finalTb, '100'), pre100);
    assert.equal(acctBalMinor(finalTb, '102'), pre102);
    assert.equal(acctBalMinor(finalTb, '120'), pre120);
  } finally {
    await stopServer(proc);
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

test('F-28 migration: upgrading pre-031 SQLite DB expands fi_documents CHECK and supports DZ payments', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-f28-mig-'));
  const prevDataDir = process.env.ERP_DATA_DIR;
  process.env.ERP_DATA_DIR = tmpDir;
  const cfg = {
    company: { name: 'MigCo', slug: 'mig-co', companyCode: '1000', sector: 'Test' },
    localization: { language: 'en', currency: 'TRY', vatRate: 20 },
    modules: ['MM', 'SD', 'FI'],
  };
  const db = await createDbAdapter(cfg);
  try {
    // Create pre-021/031 fi_documents and sd_invoices tables manually, then run ensureSchema
    await db.execRaw(`
      CREATE TABLE schema_migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL);
      INSERT INTO schema_migrations (id, applied_at) VALUES ('030_fi_ledger', '2026-01-01T00:00:00Z');
      INSERT INTO schema_migrations (id, applied_at) VALUES ('020_sd', '2026-01-01T00:00:00Z');
      CREATE TABLE fi_accounts (
        code TEXT PRIMARY KEY, name_tr TEXT NOT NULL, name_en TEXT NOT NULL,
        type TEXT NOT NULL, is_active INTEGER NOT NULL DEFAULT 1
      );
      INSERT INTO fi_accounts VALUES ('102','Bankalar','Banks','ASSET',1), ('120','Alıcılar','AR','ASSET',1);
      CREATE TABLE fi_documents (
        id INTEGER PRIMARY KEY AUTOINCREMENT, doc_no TEXT NOT NULL UNIQUE,
        fiscal_year INTEGER NOT NULL, period INTEGER NOT NULL,
        doc_type TEXT NOT NULL CHECK (doc_type IN ('SA','DR','KR','WE','WA','RV')),
        posting_date TEXT NOT NULL, document_date TEXT NOT NULL,
        reference TEXT DEFAULT '', header_text TEXT DEFAULT '', currency TEXT DEFAULT 'TRY',
        source TEXT NOT NULL DEFAULT 'MANUAL' CHECK (source IN ('MANUAL','SD_INVOICE','MM_GOODS_MOVEMENT','REVERSAL')),
        source_id TEXT NULL, reversal_of INTEGER NULL, reversed_by INTEGER NULL,
        created_by TEXT DEFAULT '', created_at TEXT NOT NULL
      );
      CREATE TABLE fi_lines (
        id INTEGER PRIMARY KEY AUTOINCREMENT, document_id INTEGER NOT NULL, line_no INTEGER NOT NULL,
        account_code TEXT NOT NULL, debit_minor INTEGER NOT NULL DEFAULT 0, credit_minor INTEGER NOT NULL DEFAULT 0,
        partner_type TEXT NULL, partner_id INTEGER NULL, text TEXT DEFAULT ''
      );
      CREATE TABLE sd_invoices (
        id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_no TEXT NOT NULL UNIQUE, uuid TEXT NOT NULL,
        order_id INTEGER NULL, order_no TEXT DEFAULT '', customer_id INTEGER NULL,
        customer_name TEXT NOT NULL, customer_tax_id TEXT DEFAULT '', customer_address TEXT DEFAULT '',
        items_json TEXT DEFAULT '[]', subtotal REAL DEFAULT 0, vat_rate REAL DEFAULT 20,
        vat_amount REAL DEFAULT 0, total_amount REAL DEFAULT 0, currency TEXT DEFAULT 'TRY',
        issue_date TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'ISSUED',
        fi_document_id INTEGER NULL, reversal_fi_document_id INTEGER NULL,
        einvoice_status TEXT DEFAULT 'DRAFT', einvoice_sent_at TEXT NULL,
        cancelled_at TEXT NULL, cancel_reason TEXT DEFAULT '', created_at TEXT NOT NULL
      );
      INSERT INTO sd_invoices (invoice_no, uuid, customer_name, total_amount, issue_date, status, created_at)
      VALUES ('MIG2026000000001', 'u-1', 'Legacy Buyer', 100, '2026-01-10', 'ISSUED', '2026-01-10T00:00:00Z');
    `);

    await ensureSchema(db, cfg);
    const inv = await db.queryOne('SELECT id FROM sd_invoices WHERE invoice_no = ?', [
      'MIG2026000000001',
    ]);
    const paid = await postIncomingPayment(
      db,
      { invoice_id: inv.id, amount: 40, payment_account: '102' },
      { id: null, name: 'Test' },
      cfg
    );
    assert.equal(paid.fiDocument.doc_type, 'DZ');
    assert.equal(paid.invoice.payment_status, 'PARTIAL');
    const rev = await reversePayment(db, paid.payment.id, { id: null, name: 'Test' }, 'undo', cfg);
    assert.equal(rev.invoice.payment_status, 'OPEN');
  } finally {
    await db.close();
    if (prevDataDir === undefined) delete process.env.ERP_DATA_DIR;
    else process.env.ERP_DATA_DIR = prevDataDir;
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

test('FB03 reverse guard blocks DZ/DR/WE/WA, allows MANUAL, and F-28 guards concurrent payments', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sapforge-fb03-guard-'));
  const dataDir = path.join(tmpDir, 'data');
  const configPath = path.join(tmpDir, 'erp.config.json');
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;

  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(
    configPath,
    JSON.stringify({
      company: {
        name: 'GuardCo',
        slug: 'guard-co',
        companyCode: '1000',
        sector: 'Manufacturing',
        taxId: '1234567890',
        primaryColor: '#1E3A2F',
        logoText: 'GC',
      },
      localization: { language: 'en', currency: 'TRY', vatRate: 20 },
      modules: ['MM', 'SD', 'FI'],
      customFields: [],
      users: [
        {
          name: 'Admin',
          email: 'admin@guard.test',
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
        appTitle: 'Guard ERP',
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
        body: JSON.stringify({ email: 'admin@guard.test', password: 'Password123!' }),
      })
    ).json();
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${login.token}`,
    };

    // WE (101 goods receipt)
    const mat = (
      await (
        await fetch(`${baseUrl}/api/mm/materials`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            code: 'GRD-1',
            name: 'Guard Material',
            unit: 'ADET',
            stock_qty: 0,
            unit_price: 50,
            warehouse: '0001',
          }),
        })
      ).json()
    ).item;
    const grDoc = (
      await (
        await fetch(`${baseUrl}/api/mm/material-documents`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            movement_type: '101',
            items: [{ material_id: mat.id, quantity: 5, unit_price: 50, storage_location: '0001' }],
          }),
        })
      ).json()
    ).item;
    assert.ok(grDoc.fi_document_id);

    // WA (601 delivery goods issue) via SD order + DR (VF01 invoice)
    const so = (
      await (
        await fetch(`${baseUrl}/api/sd/orders`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            customer_name: 'Guard Buyer',
            items: [
              { material_id: mat.id, description: 'Guard Material', qty: 2, unit_price: 100 },
            ],
          }),
        })
      ).json()
    ).item;
    const ship = await (
      await fetch(`${baseUrl}/api/sd/orders/${so.id}/status`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ status: 'SHIPPED' }),
      })
    ).json();
    const waFiId = ship.deliveryDocument.fi_document_id;
    assert.ok(waFiId);

    const invResp = await (
      await fetch(`${baseUrl}/api/sd/orders/${so.id}/status`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ status: 'INVOICED' }),
      })
    ).json();
    const drFiId = invResp.fiDocument.id;
    const invId = invResp.invoice.id;
    const invTotal = invResp.invoice.total_amount;

    // Concurrent F-28 payments (two simultaneous full-amount requests -> exactly 1 succeeds)
    const [c1, c2] = await Promise.all([
      fetch(`${baseUrl}/api/fi/payments/incoming`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ invoice_id: invId, amount: invTotal, payment_account: '102' }),
      }),
      fetch(`${baseUrl}/api/fi/payments/incoming`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ invoice_id: invId, amount: invTotal, payment_account: '102' }),
      }),
    ]);
    const statuses = [c1.status, c2.status].sort();
    assert.deepEqual(statuses, [201, 409]);
    const successBody = c1.status === 201 ? await c1.json() : await c2.json();
    const dzFiId = successBody.fiDocument.id;
    const paymentId = successBody.payment.id;

    // Confirm invoice is PAID and not overpaid
    const invCheck = (
      await (await fetch(`${baseUrl}/api/sd/invoices`, { headers })).json()
    ).items.find((i) => i.id === invId);
    assert.equal(invCheck.paid_minor, toMinor(invTotal));
    assert.equal(invCheck.payment_status, 'PAID');

    // Capture trial balance before blocked reversal attempts
    const tbBefore = await (await fetch(`${baseUrl}/api/fi/trial-balance`, { headers })).json();

    // Generic /api/fi/documents/:id/reverse MUST return 409 for WE, WA, DR, and DZ
    for (const [label, fiId] of [
      ['WE', grDoc.fi_document_id],
      ['WA', waFiId],
      ['DR', drFiId],
      ['DZ', dzFiId],
    ]) {
      const r = await fetch(`${baseUrl}/api/fi/documents/${fiId}/reverse`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ reason: `Attempt reverse ${label}` }),
      });
      assert.equal(r.status, 409, `Expected 409 for ${label}, got ${r.status}`);
      assert.equal((await r.json()).error, 'REVERSE_FROM_SOURCE_DOCUMENT');
    }

    // Verify trial balance, invoice, and payment status are unchanged
    const tbAfter = await (await fetch(`${baseUrl}/api/fi/trial-balance`, { headers })).json();
    assert.deepEqual(tbAfter.totals, tbBefore.totals);
    const payCheck = (
      await (await fetch(`${baseUrl}/api/fi/payments?direction=INCOMING`, { headers })).json()
    ).items.find((p) => p.id === paymentId);
    assert.equal(payCheck.status, 'POSTED');

    // MANUAL SA document CAN still be reversed via /api/fi/documents/:id/reverse
    const manualRes = await fetch(`${baseUrl}/api/fi/documents`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        doc_type: 'SA',
        posting_date: new Date().toISOString().slice(0, 10),
        header_text: 'Manual adjustment',
        lines: [
          { account_code: '770', debit: 100, credit: 0, text: 'Expense' },
          { account_code: '100', debit: 0, credit: 100, text: 'Cash' },
        ],
      }),
    });
    assert.equal(manualRes.status, 201);
    const manualId = (await manualRes.json()).item.id;

    const revManual = await fetch(`${baseUrl}/api/fi/documents/${manualId}/reverse`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ reason: 'Manual fix' }),
    });
    assert.equal(revManual.status, 201);
    assert.equal((await revManual.json()).item.doc_type, 'RV');
  } finally {
    await stopServer(proc);
    fs.rmSync(tmpDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
