import {
  httpError,
  isModuleEnabled,
  parsePositiveInt,
  round2,
  sanitizeText,
  todayIsoDate,
  toNumber,
} from '../http-utils.mjs';
import { fromMinor, postDocument, reverseDocument, toMinor } from './ledger.mjs';
import { nextNumber } from './number-range.mjs';

export const STORAGE_LOCATIONS = [
  { code: '0001', name_tr: 'Ana Depo', name_en: 'Main Warehouse' },
  { code: '0002', name_tr: 'Üretim', name_en: 'Production' },
  { code: '0003', name_tr: 'Sevkiyat', name_en: 'Shipping' },
];

export const DIRECT_MOVEMENT_TYPES = [
  {
    code: '101',
    name_tr: 'Mal Girişi (Satın Alma)',
    name_en: 'Goods Receipt (PO)',
    direction: 'IN',
    requires: ['unit_price'],
    reversal: '102',
    fiDocType: 'WE',
    fiDebit: '153',
    fiCredit: '329',
  },
  {
    code: '201',
    name_tr: 'Masraf Yeri Mal Çıkışı',
    name_en: 'Goods Issue to Cost Center',
    direction: 'OUT',
    requires: ['cost_center'],
    reversal: '202',
    fiDocType: 'WA',
    fiDebit: '770',
    fiCredit: '153',
  },
  {
    code: '261',
    name_tr: 'Üretime Mal Çıkışı',
    name_en: 'Goods Issue to Production Order',
    direction: 'OUT',
    requires: ['order_ref'],
    reversal: '262',
    fiDocType: 'WA',
    fiDebit: '710',
    fiCredit: '153',
  },
  {
    code: '311',
    name_tr: 'Depolar Arası Transfer',
    name_en: 'Storage Location Transfer',
    direction: 'TRANSFER',
    requires: ['to_storage_location'],
    reversal: '312',
    fiDocType: null,
    fiDebit: null,
    fiCredit: null,
  },
  {
    code: '551',
    name_tr: 'Hurda / Fire Çıkışı',
    name_en: 'Scrap / Write-off',
    direction: 'OUT',
    requires: [],
    reversal: '552',
    fiDocType: 'WA',
    fiDebit: '689',
    fiCredit: '153',
  },
  {
    code: '561',
    name_tr: 'Açılış Stoku Girişi',
    name_en: 'Initial Stock Entry',
    direction: 'IN',
    requires: ['unit_price'],
    reversal: '562',
    fiDocType: 'WE',
    fiDebit: '153',
    fiCredit: '500',
  },
  {
    code: '601',
    name_tr: 'Teslimat Mal Çıkışı',
    name_en: 'Goods Issue for Delivery',
    direction: 'OUT',
    requires: [],
    reversal: '602',
    fiDocType: 'WA',
    fiDebit: '621',
    fiCredit: '153',
  },
];

const MOVEMENT_MAP = new Map(DIRECT_MOVEMENT_TYPES.map((m) => [m.code, m]));
const REVERSAL_CODES = new Set(DIRECT_MOVEMENT_TYPES.map((m) => m.reversal));

export function computeMovingAveragePrice(oldQty, oldMap, addQty, unitPrice) {
  const oq = Math.max(0, Number(oldQty || 0));
  const om = Math.max(0, Number(oldMap || 0));
  const aq = Math.max(0, Number(addQty || 0));
  const up = Math.max(0, Number(unitPrice || 0));
  const totalQty = oq + aq;
  if (totalQty <= 0) return round2(up);
  return round2((oq * om + aq * up) / totalQty);
}

export async function seedStorageLocations(db) {
  for (const sl of STORAGE_LOCATIONS) {
    await db.execute(
      `INSERT INTO mm_storage_locations (code, name_tr, name_en)
       VALUES (?, ?, ?)
       ON CONFLICT (code) DO NOTHING`,
      [sl.code, sl.name_tr, sl.name_en]
    );
  }
}

export function listMovementTypes(config) {
  const isEn = config?.localization?.language === 'en';
  return DIRECT_MOVEMENT_TYPES.map((m) => ({
    code: m.code,
    name: isEn ? m.name_en : m.name_tr,
    direction: m.direction,
    requires: m.requires,
    reversal: m.reversal,
  }));
}

export async function listStorageLocations(db, config) {
  const isEn = config?.localization?.language === 'en';
  const rows = await db.queryAll(
    'SELECT code, name_tr, name_en FROM mm_storage_locations ORDER BY code ASC'
  );
  return rows.map((r) => ({
    code: r.code,
    name: isEn ? r.name_en : r.name_tr,
  }));
}

async function getLocationStock(tx, materialId, storageLocation) {
  const row = await tx.queryOne(
    'SELECT quantity FROM mm_stock WHERE material_id = ? AND storage_location = ?',
    [materialId, storageLocation]
  );
  return toNumber(row?.quantity, 0);
}

async function setLocationStock(tx, materialId, storageLocation, quantity) {
  await tx.execute(
    `INSERT INTO mm_stock (material_id, storage_location, quantity)
     VALUES (?, ?, ?)
     ON CONFLICT (material_id, storage_location) DO UPDATE SET quantity = excluded.quantity`,
    [materialId, storageLocation, round2(quantity)]
  );
}

export async function getMaterialDocumentById(db, id) {
  const doc = await db.queryOne('SELECT * FROM mm_material_documents WHERE id = ?', [id]);
  if (!doc) return null;

  let fiDocNo = null;
  if (doc.fi_document_id) {
    const fiRow = await db.queryOne('SELECT doc_no FROM fi_documents WHERE id = ?', [
      doc.fi_document_id,
    ]);
    fiDocNo = fiRow?.doc_no || null;
  }

  const items = await db.queryAll(
    `SELECT i.*, m.code AS material_code, m.name AS material_name
     FROM mm_material_document_items i
     LEFT JOIN mm_materials m ON m.id = i.material_id
     WHERE i.document_id = ?
     ORDER BY i.line_no ASC`,
    [doc.id]
  );

  return {
    id: doc.id,
    mat_doc_no: doc.mat_doc_no,
    fiscal_year: Number(doc.fiscal_year),
    movement_type: doc.movement_type,
    posting_date: doc.posting_date,
    reference: doc.reference || '',
    header_text: doc.header_text || '',
    fi_document_id: doc.fi_document_id ?? null,
    fi_document_no: fiDocNo,
    cancels: doc.cancels ?? null,
    cancelled_by: doc.cancelled_by ?? null,
    created_by: doc.created_by || '',
    created_at: doc.created_at,
    items: items.map((it) => ({
      id: it.id,
      line_no: Number(it.line_no),
      material_id: it.material_id,
      material_code: it.material_code || '',
      material_name: it.material_name || '',
      quantity: toNumber(it.quantity, 0),
      unit: it.unit || 'ADET',
      storage_location: it.storage_location,
      to_storage_location: it.to_storage_location || null,
      amount: fromMinor(it.amount_minor),
      amount_minor: Number(it.amount_minor || 0),
      po_id: it.po_id ?? null,
      cost_center: it.cost_center || null,
      order_ref: it.order_ref || null,
    })),
  };
}

export async function listMaterialDocuments(db, filters = {}) {
  const conditions = [];
  const params = [];
  if (filters.movement_type) {
    conditions.push('movement_type = ?');
    params.push(String(filters.movement_type).trim());
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const docs = await db.queryAll(
    `SELECT * FROM mm_material_documents ${where} ORDER BY id DESC`,
    params
  );
  if (docs.length === 0) return [];

  const fiIds = docs.map((d) => d.fi_document_id).filter((id) => id != null);
  const fiMap = new Map();
  if (fiIds.length > 0) {
    const placeholders = fiIds.map(() => '?').join(',');
    const fiRows = await db.queryAll(
      `SELECT id, doc_no FROM fi_documents WHERE id IN (${placeholders})`,
      fiIds
    );
    for (const f of fiRows) fiMap.set(f.id, f.doc_no);
  }

  const docIds = docs.map((d) => d.id);
  const docPlaceholders = docIds.map(() => '?').join(',');
  const allItems = await db.queryAll(
    `SELECT i.*, m.code AS material_code, m.name AS material_name
     FROM mm_material_document_items i
     LEFT JOIN mm_materials m ON m.id = i.material_id
     WHERE i.document_id IN (${docPlaceholders})
     ORDER BY i.document_id ASC, i.line_no ASC`,
    docIds
  );

  const itemMap = new Map();
  for (const it of allItems) {
    if (!itemMap.has(it.document_id)) itemMap.set(it.document_id, []);
    itemMap.get(it.document_id).push({
      id: it.id,
      line_no: Number(it.line_no),
      material_id: it.material_id,
      material_code: it.material_code || '',
      material_name: it.material_name || '',
      quantity: toNumber(it.quantity, 0),
      unit: it.unit || 'ADET',
      storage_location: it.storage_location,
      to_storage_location: it.to_storage_location || null,
      amount: fromMinor(it.amount_minor),
      amount_minor: Number(it.amount_minor || 0),
      po_id: it.po_id ?? null,
      cost_center: it.cost_center || null,
      order_ref: it.order_ref || null,
    });
  }

  return docs.map((doc) => ({
    id: doc.id,
    mat_doc_no: doc.mat_doc_no,
    fiscal_year: Number(doc.fiscal_year),
    movement_type: doc.movement_type,
    posting_date: doc.posting_date,
    reference: doc.reference || '',
    header_text: doc.header_text || '',
    fi_document_id: doc.fi_document_id ?? null,
    fi_document_no: doc.fi_document_id ? fiMap.get(doc.fi_document_id) || null : null,
    cancels: doc.cancels ?? null,
    cancelled_by: doc.cancelled_by ?? null,
    created_by: doc.created_by || '',
    created_at: doc.created_at,
    items: itemMap.get(doc.id) || [],
  }));
}

export async function postMaterialDocument(db, payload = {}, user = null, config = {}) {
  const movementType = String(payload.movement_type || '').trim();
  if (REVERSAL_CODES.has(movementType)) {
    throw httpError(
      422,
      'REVERSAL_TYPE_NOT_ALLOWED',
      `Movement type ${movementType} can only be posted via document cancellation`
    );
  }
  const def = MOVEMENT_MAP.get(movementType);
  if (!def) {
    throw httpError(422, 'INVALID_MOVEMENT_TYPE', `Unsupported movement type: ${movementType}`);
  }

  const items = Array.isArray(payload.items) ? payload.items : [];
  if (items.length === 0) {
    throw httpError(422, 'VALIDATION_ERROR', 'At least one item is required');
  }

  const postingDate = /^\d{4}-\d{2}-\d{2}/.test(String(payload.posting_date || ''))
    ? String(payload.posting_date).slice(0, 10)
    : todayIsoDate();
  const fiscalYear = Number(postingDate.slice(0, 4));
  const fiEnabled = isModuleEnabled(config, 'FI');

  return db.transaction(async (tx) => {
    const matDocNo = await nextNumber(tx, 'MAT_DOC', fiscalYear);
    const preparedItems = [];
    const fiLines = [];

    for (let i = 0; i < items.length; i++) {
      const raw = items[i] || {};
      const materialId = parsePositiveInt(raw.material_id);
      const quantity = round2(toNumber(raw.quantity, 0));
      const storageLocation = sanitizeText(raw.storage_location || '0001', 20);
      const toStorageLocation = raw.to_storage_location
        ? sanitizeText(raw.to_storage_location, 20)
        : null;
      const costCenter = raw.cost_center ? sanitizeText(raw.cost_center, 60) : null;
      const orderRef = raw.order_ref ? sanitizeText(raw.order_ref, 60) : null;
      const poId = parsePositiveInt(raw.po_id);

      if (!materialId || quantity <= 0) {
        throw httpError(
          422,
          'VALIDATION_ERROR',
          `Item ${i + 1}: valid material_id and positive quantity are required`
        );
      }

      if (movementType === '201' && !costCenter) {
        throw httpError(
          422,
          'VALIDATION_ERROR',
          `Item ${i + 1}: cost_center is required for movement type 201`
        );
      }
      if (movementType === '261' && !orderRef) {
        throw httpError(
          422,
          'VALIDATION_ERROR',
          `Item ${i + 1}: order_ref is required for movement type 261`
        );
      }
      if (movementType === '311') {
        if (!toStorageLocation || toStorageLocation === storageLocation) {
          throw httpError(
            422,
            'VALIDATION_ERROR',
            `Item ${i + 1}: valid different to_storage_location is required for movement type 311`
          );
        }
      }

      const locExists = await tx.queryOne('SELECT code FROM mm_storage_locations WHERE code = ?', [
        storageLocation,
      ]);
      if (!locExists) {
        throw httpError(
          422,
          'INVALID_STORAGE_LOCATION',
          `Unknown storage location: ${storageLocation}`
        );
      }
      if (toStorageLocation) {
        const toExists = await tx.queryOne('SELECT code FROM mm_storage_locations WHERE code = ?', [
          toStorageLocation,
        ]);
        if (!toExists) {
          throw httpError(
            422,
            'INVALID_STORAGE_LOCATION',
            `Unknown target storage location: ${toStorageLocation}`
          );
        }
      }

      const material = await tx.queryOne('SELECT * FROM mm_materials WHERE id = ?', [materialId]);
      if (!material) {
        throw httpError(404, 'MATERIAL_NOT_FOUND', `Material ${materialId} not found`);
      }

      const oldPlantQty = toNumber(material.stock_qty, 0);
      const oldMap = toNumber(material.unit_price, 0);
      const oldValueMinor = Number(material.stock_value_minor || 0);
      const srcLocQty = await getLocationStock(tx, material.id, storageLocation);

      let amountMinor = 0;
      let vendorPartnerId = null;

      if (def.direction === 'IN') {
        const unitPrice =
          raw.unit_price != null &&
          Number.isFinite(Number(raw.unit_price)) &&
          Number(raw.unit_price) >= 0
            ? Number(raw.unit_price)
            : oldMap;
        amountMinor = toMinor(quantity * unitPrice);
        const newPlantQty = round2(oldPlantQty + quantity);
        const newValueMinor = oldValueMinor + amountMinor;
        const newMap =
          newPlantQty > 0 ? round2(newValueMinor / 100 / newPlantQty) : round2(unitPrice);
        await setLocationStock(tx, material.id, storageLocation, srcLocQty + quantity);
        await tx.execute(
          'UPDATE mm_materials SET stock_qty = ?, unit_price = ?, stock_value_minor = ? WHERE id = ?',
          [newPlantQty, newMap, newValueMinor, material.id]
        );

        if (poId && movementType === '101') {
          const po = await tx.queryOne('SELECT vendor_id FROM mm_purchase_orders WHERE id = ?', [
            poId,
          ]);
          if (po?.vendor_id) vendorPartnerId = po.vendor_id;
        }
      } else if (def.direction === 'OUT') {
        if (srcLocQty < quantity) {
          throw httpError(409, 'INSUFFICIENT_STOCK', `Insufficient stock in ${storageLocation}`, {
            material_id: material.id,
            available: srcLocQty,
          });
        }
        const newPlantQty = round2(Math.max(0, oldPlantQty - quantity));
        amountMinor =
          newPlantQty === 0 ? oldValueMinor : Math.min(oldValueMinor, toMinor(quantity * oldMap));
        const newValueMinor = Math.max(0, oldValueMinor - amountMinor);
        const newMap = newPlantQty > 0 ? round2(newValueMinor / 100 / newPlantQty) : oldMap;
        await setLocationStock(tx, material.id, storageLocation, round2(srcLocQty - quantity));
        await tx.execute(
          'UPDATE mm_materials SET stock_qty = ?, unit_price = ?, stock_value_minor = ? WHERE id = ?',
          [newPlantQty, newMap, newValueMinor, material.id]
        );
      } else if (def.direction === 'TRANSFER') {
        if (srcLocQty < quantity) {
          throw httpError(409, 'INSUFFICIENT_STOCK', `Insufficient stock in ${storageLocation}`, {
            material_id: material.id,
            available: srcLocQty,
          });
        }
        const dstLocQty = await getLocationStock(tx, material.id, toStorageLocation);
        await setLocationStock(tx, material.id, storageLocation, round2(srcLocQty - quantity));
        await setLocationStock(tx, material.id, toStorageLocation, round2(dstLocQty + quantity));
        amountMinor = toMinor(quantity * oldMap);
      }

      preparedItems.push({
        line_no: i + 1,
        material_id: material.id,
        quantity,
        unit: material.unit || 'ADET',
        storage_location: storageLocation,
        to_storage_location: toStorageLocation,
        amount_minor: amountMinor,
        po_id: poId,
        cost_center: costCenter,
        order_ref: orderRef,
      });

      if (fiEnabled && def.fiDocType && amountMinor > 0) {
        const lineText = `${matDocNo} ${movementType} ${material.code}`;
        fiLines.push({
          account_code: def.fiDebit,
          debit_minor: amountMinor,
          credit_minor: 0,
          text: lineText,
        });
        fiLines.push({
          account_code: def.fiCredit,
          debit_minor: 0,
          credit_minor: amountMinor,
          partner_type: ['320', '329'].includes(def.fiCredit) && vendorPartnerId ? 'VENDOR' : null,
          partner_id:
            ['320', '329'].includes(def.fiCredit) && vendorPartnerId ? vendorPartnerId : null,
          text: lineText,
        });
      }
    }

    let fiDocId = null;
    if (fiEnabled && def.fiDocType && fiLines.length >= 2) {
      const fiDoc = await postDocument(
        tx,
        {
          header: {
            doc_type: def.fiDocType,
            posting_date: postingDate,
            document_date: postingDate,
            reference: matDocNo,
            header_text: payload.header_text || `MM ${movementType} ${matDocNo}`,
            source: 'MM_GOODS_MOVEMENT',
            source_id: matDocNo,
          },
          lines: fiLines,
        },
        user,
        config
      );
      fiDocId = fiDoc.id;
    }

    const grClearingAccount = movementType === '101' && fiEnabled ? '329' : null;
    const insertDoc = await tx.execute(
      `INSERT INTO mm_material_documents (
        mat_doc_no, fiscal_year, movement_type, posting_date, reference, header_text,
        fi_document_id, gr_clearing_account, cancels, cancelled_by, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)`,
      [
        matDocNo,
        fiscalYear,
        movementType,
        postingDate,
        sanitizeText(payload.reference || '', 100),
        sanitizeText(payload.header_text || '', 300),
        fiDocId,
        grClearingAccount,
        user?.name || 'System',
        new Date().toISOString(),
      ]
    );

    const docId = insertDoc.insertId;
    for (const item of preparedItems) {
      await tx.execute(
        `INSERT INTO mm_material_document_items (
          document_id, line_no, material_id, quantity, unit, storage_location,
          to_storage_location, amount_minor, po_id, cost_center, order_ref
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          docId,
          item.line_no,
          item.material_id,
          item.quantity,
          item.unit,
          item.storage_location,
          item.to_storage_location,
          item.amount_minor,
          item.po_id,
          item.cost_center,
          item.order_ref,
        ]
      );
    }

    return getMaterialDocumentById(tx, docId);
  });
}

export async function cancelMaterialDocument(db, id, user = null, reason = '', config = {}) {
  const fiEnabled = isModuleEnabled(config, 'FI');

  return db.transaction(async (tx) => {
    const doc = await tx.queryOne('SELECT * FROM mm_material_documents WHERE id = ?', [id]);
    if (!doc) {
      throw httpError(404, 'DOCUMENT_NOT_FOUND', `Material document ${id} not found`);
    }
    if (doc.cancelled_by != null || doc.cancels != null) {
      throw httpError(
        409,
        'ALREADY_CANCELLED',
        `Material document ${doc.mat_doc_no} is already cancelled or is a reversal`
      );
    }

    const def = MOVEMENT_MAP.get(doc.movement_type);
    if (!def) {
      throw httpError(
        422,
        'INVALID_MOVEMENT_TYPE',
        `Cannot cancel movement type ${doc.movement_type}`
      );
    }

    const items = await tx.queryAll(
      'SELECT * FROM mm_material_document_items WHERE document_id = ? ORDER BY line_no ASC',
      [doc.id]
    );

    // Block 102 reversal if any GR line has already been invoiced via MIRO
    if (doc.movement_type === '101') {
      const hasInvoiced = items.some((it) => toNumber(it.invoiced_qty, 0) > 0.0001);
      if (hasInvoiced) {
        throw httpError(
          409,
          'GR_ALREADY_INVOICED',
          `Cannot cancel goods receipt ${doc.mat_doc_no}: invoiced via MIRO; cancel vendor invoice(s) with MR8M first`
        );
      }

      // Condition 5: Block 102 reversal if legacy 320 vendor liability has already been paid
      if (doc.gr_clearing_account === '320' && fiEnabled && doc.fi_document_id) {
        const creditLines = await tx.queryAll(
          `SELECT partner_id, credit_minor FROM fi_lines
           WHERE document_id = ? AND account_code = '320' AND credit_minor > 0 AND partner_type = 'VENDOR' AND partner_id IS NOT NULL`,
          [doc.fi_document_id]
        );
        const byVendor = new Map();
        for (const cl of creditLines) {
          byVendor.set(cl.partner_id, (byVendor.get(cl.partner_id) || 0) + Number(cl.credit_minor));
        }
        for (const [vendorId, docCreditMinor] of byVendor.entries()) {
          const apRow = await tx.queryOne(
            `SELECT COALESCE(SUM(credit_minor - debit_minor), 0) AS net_credit
             FROM fi_lines
             WHERE account_code = '320' AND partner_type = 'VENDOR' AND partner_id = ?`,
            [vendorId]
          );
          const miroRow = await tx.queryOne(
            `SELECT COALESCE(SUM(total_minor - paid_minor), 0) AS open_miro
             FROM mm_vendor_invoices
             WHERE vendor_id = ? AND status = 'POSTED'`,
            [vendorId]
          );
          const legacyOpen320 = Number(apRow?.net_credit || 0) - Number(miroRow?.open_miro || 0);
          if (legacyOpen320 < docCreditMinor) {
            throw httpError(
              409,
              'LEGACY_GR_ALREADY_PAID',
              `Cannot cancel legacy 320 goods receipt ${doc.mat_doc_no}: vendor liability has already been paid; reverse the outgoing payment first`
            );
          }
        }
      }
    }

    // Reverse stock changes cleanly inside the same transaction
    for (const it of items) {
      const mat = await tx.queryOne('SELECT * FROM mm_materials WHERE id = ?', [it.material_id]);
      if (!mat) continue;
      const qty = toNumber(it.quantity, 0);
      const plantQty = toNumber(mat.stock_qty, 0);
      const oldValueMinor = Number(mat.stock_value_minor || 0);
      const reversedAmountMinor = Number(it.amount_minor || 0);
      const srcQty = await getLocationStock(tx, mat.id, it.storage_location);

      if (def.direction === 'IN') {
        if (srcQty < qty) {
          throw httpError(
            409,
            'INSUFFICIENT_STOCK',
            `Cannot cancel receipt: only ${srcQty} available in ${it.storage_location}`,
            { material_id: mat.id, available: srcQty }
          );
        }
        const remainingQty = round2(plantQty - qty);
        if (remainingQty < 0) {
          throw httpError(
            409,
            'INSUFFICIENT_STOCK',
            `Cannot cancel receipt: remaining plant quantity would be negative (${remainingQty})`,
            { material_id: mat.id, available: plantQty }
          );
        }
        const remainingValueMinor = oldValueMinor - reversedAmountMinor;
        if (remainingValueMinor < 0) {
          throw httpError(
            409,
            'NEGATIVE_STOCK_VALUE',
            `Cannot cancel receipt: reversing ${fromMinor(reversedAmountMinor)} would result in negative stock value (${fromMinor(remainingValueMinor)})`,
            {
              material_id: mat.id,
              stock_value_minor: oldValueMinor,
              reversed_amount_minor: reversedAmountMinor,
            }
          );
        }
        if (remainingQty === 0 && remainingValueMinor > 0) {
          throw httpError(
            409,
            'STOCK_VALUE_MISMATCH_ON_ZERO_QTY',
            `Cannot cancel receipt: remaining quantity would be 0 with non-zero stock value (${fromMinor(remainingValueMinor)})`,
            {
              material_id: mat.id,
              remaining_value_minor: remainingValueMinor,
            }
          );
        }
        const newMap =
          remainingQty > 0
            ? round2(remainingValueMinor / 100 / remainingQty)
            : toNumber(mat.unit_price, 0);
        await setLocationStock(tx, mat.id, it.storage_location, round2(srcQty - qty));
        await tx.execute(
          'UPDATE mm_materials SET stock_qty = ?, unit_price = ?, stock_value_minor = ? WHERE id = ?',
          [remainingQty, newMap, remainingValueMinor, mat.id]
        );
      } else if (def.direction === 'OUT') {
        const newPlantQty = round2(plantQty + qty);
        const newValueMinor = oldValueMinor + reversedAmountMinor;
        const newMap =
          newPlantQty > 0 ? round2(newValueMinor / 100 / newPlantQty) : toNumber(mat.unit_price, 0);
        await setLocationStock(tx, mat.id, it.storage_location, round2(srcQty + qty));
        await tx.execute(
          'UPDATE mm_materials SET stock_qty = ?, unit_price = ?, stock_value_minor = ? WHERE id = ?',
          [newPlantQty, newMap, newValueMinor, mat.id]
        );
      } else if (def.direction === 'TRANSFER') {
        const dstQty = await getLocationStock(tx, mat.id, it.to_storage_location);
        if (dstQty < qty) {
          throw httpError(
            409,
            'INSUFFICIENT_STOCK',
            `Cannot cancel transfer: only ${dstQty} available in ${it.to_storage_location}`,
            { material_id: mat.id, available: dstQty }
          );
        }
        await setLocationStock(tx, mat.id, it.to_storage_location, round2(dstQty - qty));
        await setLocationStock(tx, mat.id, it.storage_location, round2(srcQty + qty));
      }
    }

    let revFiDocId = null;
    if (fiEnabled && doc.fi_document_id) {
      const revFi = await reverseDocument(
        tx,
        doc.fi_document_id,
        user,
        reason || `Cancel ${doc.mat_doc_no}`,
        config
      );
      revFiDocId = revFi.id;
    }

    const postingDate = todayIsoDate();
    const fiscalYear = Number(postingDate.slice(0, 4));
    const revMatDocNo = await nextNumber(tx, 'MAT_DOC', fiscalYear);

    const insertRev = await tx.execute(
      `INSERT INTO mm_material_documents (
        mat_doc_no, fiscal_year, movement_type, posting_date, reference, header_text,
        fi_document_id, cancels, cancelled_by, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
      [
        revMatDocNo,
        fiscalYear,
        def.reversal,
        postingDate,
        doc.mat_doc_no,
        sanitizeText(reason || `Cancellation of ${doc.mat_doc_no}`, 300),
        revFiDocId,
        doc.id,
        user?.name || 'System',
        new Date().toISOString(),
      ]
    );

    const revDocId = insertRev.insertId;
    for (const it of items) {
      await tx.execute(
        `INSERT INTO mm_material_document_items (
          document_id, line_no, material_id, quantity, unit, storage_location,
          to_storage_location, amount_minor, po_id, cost_center, order_ref
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          revDocId,
          it.line_no,
          it.material_id,
          it.quantity,
          it.unit,
          it.storage_location,
          it.to_storage_location,
          it.amount_minor,
          it.po_id,
          it.cost_center,
          it.order_ref,
        ]
      );
    }

    await tx.execute('UPDATE mm_material_documents SET cancelled_by = ? WHERE id = ?', [
      revDocId,
      doc.id,
    ]);

    return getMaterialDocumentById(tx, revDocId);
  });
}

export async function getStockOverview(db) {
  const materials = await db.queryAll('SELECT * FROM mm_materials ORDER BY code ASC');
  const stockRows = await db.queryAll(
    'SELECT material_id, storage_location, quantity FROM mm_stock ORDER BY storage_location ASC'
  );
  const byMat = new Map();
  for (const r of stockRows) {
    if (!byMat.has(r.material_id)) byMat.set(r.material_id, []);
    byMat.get(r.material_id).push({
      storage_location: r.storage_location,
      quantity: toNumber(r.quantity, 0),
    });
  }

  return materials.map((m) => {
    const locations = byMat.get(m.id) || [];
    const totalQty =
      locations.length > 0
        ? round2(locations.reduce((s, l) => s + l.quantity, 0))
        : toNumber(m.stock_qty, 0);
    const mapPrice = round2(toNumber(m.unit_price, 0));
    const stockValueMinor = Number(m.stock_value_minor || 0);
    return {
      material_id: m.id,
      code: m.code,
      name: m.name,
      unit: m.unit || 'ADET',
      map: mapPrice,
      total_qty: totalQty,
      stock_value_minor: stockValueMinor,
      total_value: fromMinor(stockValueMinor),
      locations,
    };
  });
}

export async function getInventoryLedgerReconciliation(db) {
  const materials = await db.queryAll('SELECT * FROM mm_materials ORDER BY code ASC');
  const stockRows = await db.queryAll(
    'SELECT material_id, COALESCE(SUM(quantity), 0) AS loc_qty FROM mm_stock GROUP BY material_id'
  );
  const locMap = new Map(stockRows.map((r) => [r.material_id, round2(toNumber(r.loc_qty, 0))]));

  let totalStockValueMinor = 0;
  const materialAnomalies = [];

  for (const m of materials) {
    const qty = round2(toNumber(m.stock_qty, 0));
    const locQty = round2(locMap.get(m.id) ?? 0);
    const valMinor = Number(m.stock_value_minor || 0);
    const unitPrice = round2(toNumber(m.unit_price, 0));
    totalStockValueMinor += valMinor;

    const issues = [];
    if (Math.abs(qty - locQty) > 0.0001) {
      issues.push(`stock_qty (${qty}) != sum(mm_stock) (${locQty})`);
    }
    if (qty === 0 && valMinor !== 0) {
      issues.push(`zero quantity with non-zero stock_value_minor (${valMinor})`);
    }
    if (valMinor < 0) {
      issues.push(`negative stock_value_minor (${valMinor})`);
    }
    if (qty > 0 && Math.abs(valMinor - toMinor(qty * unitPrice)) > Math.ceil(qty)) {
      issues.push(
        `stock_value_minor (${valMinor}) diverges from qty*map (${toMinor(qty * unitPrice)})`
      );
    }

    if (issues.length > 0) {
      materialAnomalies.push({
        material_id: m.id,
        code: m.code,
        name: m.name,
        stock_qty: qty,
        location_qty: locQty,
        unit_price: unitPrice,
        stock_value_minor: valMinor,
        issues,
      });
    }
  }

  let ledgerInventoryMinor = 0;
  try {
    const row = await db.queryOne(
      `SELECT COALESCE(SUM(debit_minor - credit_minor), 0) AS bal
       FROM fi_lines
       WHERE account_code IN ('150', '153')`
    );
    ledgerInventoryMinor = Number(row?.bal || 0);
  } catch (err) {
    const msg = String(err?.message || '');
    if (/no such table|does not exist/i.test(msg)) {
      ledgerInventoryMinor = 0;
    } else {
      throw err;
    }
  }

  const differenceMinor = totalStockValueMinor - ledgerInventoryMinor;
  return {
    is_reconciled: differenceMinor === 0 && materialAnomalies.length === 0,
    total_stock_value_minor: totalStockValueMinor,
    total_stock_value: fromMinor(totalStockValueMinor),
    ledger_inventory_minor: ledgerInventoryMinor,
    ledger_inventory_value: fromMinor(ledgerInventoryMinor),
    difference_minor: differenceMinor,
    difference: fromMinor(differenceMinor),
    material_anomalies: materialAnomalies,
  };
}
