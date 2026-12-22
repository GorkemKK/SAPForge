import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createDbAdapter } from '../db/adapter.mjs';
import { ensureSchema } from '../db/schema.mjs';
import {
  cancelMaterialDocument,
  computeMovingAveragePrice,
  getStockOverview,
  postMaterialDocument,
  seedStorageLocations,
} from '../services/inventory.mjs';
import { seedAccounts } from '../services/ledger.mjs';

test('inventory: MAP calculation, 101/311/201 posting, insufficient stock (409), cancel (102 + RV)', async () => {
  assert.equal(computeMovingAveragePrice(10, 100, 10, 200), 150);
  assert.equal(computeMovingAveragePrice(0, 0, 5, 42.5), 42.5);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-inv-'));
  process.env.ERP_DATA_DIR = tmpDir;
  const config = {
    modules: ['MM', 'FI'],
    localization: { language: 'tr', currency: 'TRY', vatRate: 20 },
  };
  const db = await createDbAdapter(config);
  try {
    await ensureSchema(db, config);
    await seedAccounts(db);
    await seedStorageLocations(db);

    const matIns = await db.execute(
      `INSERT INTO mm_materials (code, name, unit, stock_qty, min_stock, unit_price, warehouse, created_at)
       VALUES ('M-1', 'Test Part', 'ADET', 0, 5, 0, '0001', ?)`,
      [new Date().toISOString()]
    );
    const matId = matIns.insertId;
    const user = { id: 1, name: 'Tester' };

    // 101 GR: 10 @ 100
    const gr1 = await postMaterialDocument(
      db,
      {
        movement_type: '101',
        items: [{ material_id: matId, quantity: 10, unit_price: 100, storage_location: '0001' }],
      },
      user,
      config
    );
    assert.ok(gr1.mat_doc_no.startsWith('49'));
    assert.ok(gr1.fi_document_no.startsWith('01'));

    // 101 GR: 10 @ 200 -> MAP becomes 150, qty = 20
    const gr2 = await postMaterialDocument(
      db,
      {
        movement_type: '101',
        items: [{ material_id: matId, quantity: 10, unit_price: 200, storage_location: '0001' }],
      },
      user,
      config
    );
    let mat = await db.queryOne('SELECT stock_qty, unit_price FROM mm_materials WHERE id = ?', [
      matId,
    ]);
    assert.equal(mat.stock_qty, 20);
    assert.equal(mat.unit_price, 150);

    // 311 Transfer: 5 from 0001 to 0002 -> NO FI document
    const tr = await postMaterialDocument(
      db,
      {
        movement_type: '311',
        items: [
          {
            material_id: matId,
            quantity: 5,
            storage_location: '0001',
            to_storage_location: '0002',
          },
        ],
      },
      user,
      config
    );
    assert.equal(tr.fi_document_id, null);

    // Insufficient stock in 0002 (only 5) -> 409
    await assert.rejects(
      () =>
        postMaterialDocument(
          db,
          {
            movement_type: '201',
            items: [
              { material_id: matId, quantity: 8, storage_location: '0002', cost_center: 'CC-1' },
            ],
          },
          user,
          config
        ),
      (err) => err.statusCode === 409 && err.errorCode === 'INSUFFICIENT_STOCK'
    );

    // Direct reversal movement code rejected -> 422
    await assert.rejects(
      () =>
        postMaterialDocument(
          db,
          {
            movement_type: '102',
            items: [{ material_id: matId, quantity: 1, storage_location: '0001' }],
          },
          user,
          config
        ),
      (err) => err.statusCode === 422
    );

    // Cancel gr2 -> posts 102 + FI RV, qty 20 -> 10
    const rev = await cancelMaterialDocument(db, gr2.id, user, 'Wrong delivery', config);
    assert.equal(rev.movement_type, '102');
    assert.ok(rev.fi_document_id != null);

    const overview = await getStockOverview(db);
    const entry = overview.find((o) => o.material_id === matId);
    assert.equal(entry.total_qty, 10);
    assert.equal(entry.locations.find((l) => l.storage_location === '0001').quantity, 5);
    assert.equal(entry.locations.find((l) => l.storage_location === '0002').quantity, 5);
  } finally {
    await db.close();
    delete process.env.ERP_DATA_DIR;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
