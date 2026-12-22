import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createDbAdapter } from '../db/adapter.mjs';
import { ensureSchema } from '../db/schema.mjs';
import {
  getTrialBalance,
  postDocument,
  reverseDocument,
  seedAccounts,
} from '../services/ledger.mjs';

test('ledger: balanced post, unbalanced (422), invalid account (422), reversal & double reversal (409)', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-ledger-'));
  process.env.ERP_DATA_DIR = tmpDir;
  const config = {
    modules: ['FI'],
    localization: { language: 'tr', currency: 'TRY', vatRate: 20 },
  };
  const db = await createDbAdapter(config);
  try {
    await ensureSchema(db, config);
    await seedAccounts(db);

    const user = { id: 1, name: 'Tester' };

    const doc = await postDocument(
      db,
      {
        header: {
          doc_type: 'SA',
          posting_date: '2026-05-10',
          reference: 'REF-1',
          header_text: 'Cash in',
        },
        lines: [
          { account_code: '100', debit: 1200.5, text: 'Cash' },
          { account_code: '600', credit: 1000.42, text: 'Sales' },
          { account_code: '391', credit: 200.08, text: 'VAT' },
        ],
      },
      user,
      config
    );
    assert.equal(doc.doc_no, '0100000001');
    assert.equal(doc.period, 5);
    assert.equal(doc.total, 1200.5);

    await assert.rejects(
      () =>
        postDocument(
          db,
          {
            header: { doc_type: 'SA', posting_date: '2026-05-10' },
            lines: [
              { account_code: '100', debit: 100 },
              { account_code: '600', credit: 99 },
            ],
          },
          user,
          config
        ),
      (err) => err.statusCode === 422 && err.errorCode === 'UNBALANCED_DOCUMENT'
    );

    await assert.rejects(
      () =>
        postDocument(
          db,
          {
            header: { doc_type: 'SA', posting_date: '2026-05-10' },
            lines: [
              { account_code: '999', debit: 100 },
              { account_code: '600', credit: 100 },
            ],
          },
          user,
          config
        ),
      (err) => err.statusCode === 422 && err.errorCode === 'INVALID_ACCOUNT'
    );

    const rev = await reverseDocument(db, doc.id, user, 'Wrong amount', config);
    assert.equal(rev.doc_type, 'RV');
    assert.equal(rev.reversal_of, doc.id);

    await assert.rejects(
      () => reverseDocument(db, doc.id, user, 'Again', config),
      (err) => err.statusCode === 409 && err.errorCode === 'ALREADY_REVERSED'
    );

    await assert.rejects(
      () => reverseDocument(db, rev.id, user, 'Rev of rev', config),
      (err) => err.statusCode === 409 && err.errorCode === 'ALREADY_REVERSED'
    );

    const tb = await getTrialBalance(db, 2026, config);
    assert.equal(tb.totals.debit, tb.totals.credit);
    for (const row of tb.items) {
      assert.equal(row.balance, 0);
    }
  } finally {
    await db.close();
    delete process.env.ERP_DATA_DIR;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
