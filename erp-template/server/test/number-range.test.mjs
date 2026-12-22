import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createDbAdapter } from '../db/adapter.mjs';
import { ensureSchema } from '../db/schema.mjs';
import { nextNumber } from '../services/number-range.mjs';

test('number-range: sequential formatting and 50 concurrent calls with zero duplicates', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-nr-'));
  process.env.ERP_DATA_DIR = tmpDir;
  const config = { modules: [] };
  const db = await createDbAdapter(config);
  try {
    await ensureSchema(db, config);

    const f1 = await nextNumber(db, 'FI_DOC', 2026);
    const f2 = await nextNumber(db, 'FI_DOC', 2026);
    assert.equal(f1, '0100000001');
    assert.equal(f2, '0100000002');

    const m1 = await nextNumber(db, 'MAT_DOC', 2026);
    assert.equal(m1, '4900000001');

    const po1 = await nextNumber(db, 'PO', 0);
    assert.equal(po1, '4500000001');

    const so1 = await nextNumber(db, 'SO', 0);
    assert.equal(so1, '1000000001');

    const wo1 = await nextNumber(db, 'WO', 0);
    assert.equal(wo1, '10000001');

    const emp1 = await nextNumber(db, 'EMP', 0);
    assert.equal(emp1, 'P00001');

    const inv1 = await nextNumber(db, 'INVOICE', 2026, 'anadolu-sanayi');
    assert.equal(inv1, 'ANA2026000000001');
    assert.equal(inv1.length, 16);

    const results = await Promise.all(
      Array.from({ length: 50 }, () => nextNumber(db, 'FI_DOC', 2027))
    );
    const unique = new Set(results);
    assert.equal(unique.size, 50, 'All 50 concurrent numbers must be unique');
    assert.ok(unique.has('0100000001'));
    assert.ok(unique.has('0100000050'));
  } finally {
    await db.close();
    delete process.env.ERP_DATA_DIR;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
