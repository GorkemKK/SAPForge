import { logAudit, requireRole } from '../auth.mjs';
import {
  isUniqueError,
  matchPath,
  parsePositiveInt,
  readJsonBody,
  requireModule,
  round2,
  safeJsonParse,
  sanitizeText,
  sendJson,
  todayIsoDate,
  toNumber,
} from '../http-utils.mjs';
import { recordChanges } from '../services/change-documents.mjs';
import {
  cancelMaterialDocument,
  getInventoryLedgerReconciliation,
  getMaterialDocumentById,
  getStockOverview,
  listMaterialDocuments,
  listMovementTypes,
  listStorageLocations,
  postMaterialDocument,
} from '../services/inventory.mjs';
import {
  cancelVendorInvoice,
  listOpenGrItems,
  listVendorInvoices,
  postVendorInvoice,
} from '../services/miro.mjs';
import { nextNumber } from '../services/number-range.mjs';

const VALID_PO_STATUSES = ['DRAFT', 'ORDERED', 'RECEIVED', 'CANCELLED'];
const ALLOWED_PO_TRANSITIONS = {
  DRAFT: ['ORDERED', 'RECEIVED', 'CANCELLED'],
  ORDERED: ['RECEIVED', 'CANCELLED', 'DRAFT'],
  CANCELLED: ['DRAFT'],
};
const VENDOR_CHANGE_FIELDS = ['code', 'name', 'contact_name', 'email', 'phone', 'tax_id'];
const PO_CHANGE_FIELDS = [
  'vendor_id',
  'vendor_name',
  'material_id',
  'material_name',
  'quantity',
  'unit_price',
  'total_amount',
  'order_date',
  'note',
];

const MATERIAL_CHANGE_FIELDS = [
  'code',
  'name',
  'category',
  'unit',
  'stock_qty',
  'min_stock',
  'unit_price',
  'warehouse',
  'custom_fields',
];

function formatMaterial(row) {
  if (!row) return null;
  return {
    ...row,
    stock_qty: toNumber(row.stock_qty, 0),
    min_stock: toNumber(row.min_stock, 0),
    unit_price: toNumber(row.unit_price, 0),
    custom_fields: safeJsonParse(row.custom_fields, {}),
  };
}

export async function handleMmRoutes({ req, res, method, pathname, url, db, config, user }) {
  if (!pathname.startsWith('/api/mm/')) return false;
  if (!requireModule(config, 'MM', res)) return true;
  const isMiroPath =
    pathname === '/api/mm/vendor-invoices' || pathname.startsWith('/api/mm/vendor-invoices/');
  if (
    method !== 'GET' &&
    !requireRole(user, isMiroPath ? ['ADMIN', 'MM_USER', 'FI_USER'] : ['ADMIN', 'MM_USER'], res)
  ) {
    return true;
  }

  // --- Movement Types & Storage Locations ---
  if (pathname === '/api/mm/movement-types' && method === 'GET') {
    sendJson(res, 200, { items: listMovementTypes(config) });
    return true;
  }

  if (pathname === '/api/mm/storage-locations' && method === 'GET') {
    const items = await listStorageLocations(db, config);
    sendJson(res, 200, { items });
    return true;
  }

  // --- Stock Overview (MMBE) ---
  if (pathname === '/api/mm/stock-overview' && method === 'GET') {
    const items = await getStockOverview(db);
    sendJson(res, 200, { items });
    return true;
  }

  if (pathname === '/api/mm/reconciliation' && method === 'GET') {
    const report = await getInventoryLedgerReconciliation(db);
    sendJson(res, 200, report);
    return true;
  }

  // --- MIRO Vendor Invoices & MR8M Cancellation ---
  if (pathname === '/api/mm/open-gr-items' && method === 'GET') {
    const items = await listOpenGrItems(db);
    sendJson(res, 200, { items });
    return true;
  }

  if (pathname === '/api/mm/vendor-invoices' && method === 'GET') {
    const items = await listVendorInvoices(db);
    sendJson(res, 200, { items });
    return true;
  }

  if (pathname === '/api/mm/vendor-invoices' && method === 'POST') {
    const body = await readJsonBody(req);
    const result = await postVendorInvoice(db, body, user, config);
    await logAudit(
      db,
      user,
      'MIRO_CREATE',
      'mm_vendor_invoice',
      result.invoice.id,
      `${result.invoice.invoice_no} (${result.invoice.vendor_invoice_no}): ${result.invoice.total_amount}`
    );
    sendJson(res, 201, { item: result.invoice, ...result });
    return true;
  }

  const miroCancelParams = matchPath(pathname, '/api/mm/vendor-invoices/:id/cancel');
  if (miroCancelParams && method === 'POST') {
    const id = parsePositiveInt(miroCancelParams.id);
    if (!id) {
      sendJson(res, 400, { error: 'INVALID_ID' });
      return true;
    }
    const body = await readJsonBody(req);
    const result = await cancelVendorInvoice(db, id, user, body.reason || '', config);
    await logAudit(
      db,
      user,
      'MR8M_CANCEL',
      'mm_vendor_invoice',
      id,
      `${result.invoice.invoice_no} cancelled${result.reversalFiDocument ? ` (FI RV ${result.reversalFiDocument.doc_no})` : ''}`
    );
    sendJson(res, 200, { item: result.invoice, ...result });
    return true;
  }

  // --- Material Documents (MIGO / MB51) ---
  if (pathname === '/api/mm/material-documents' && method === 'GET') {
    const filters = {
      movement_type: url?.searchParams?.get('movement_type') || undefined,
    };
    const items = await listMaterialDocuments(db, filters);
    sendJson(res, 200, { items });
    return true;
  }

  if (pathname === '/api/mm/material-documents' && method === 'POST') {
    const body = await readJsonBody(req);
    const created = await postMaterialDocument(db, body, user, config);
    await logAudit(
      db,
      user,
      `MM_${created.movement_type}`,
      'mm_material_document',
      created.id,
      `${created.mat_doc_no} (${created.items.length} items)${created.fi_document_no ? ` FI:${created.fi_document_no}` : ''}`
    );
    sendJson(res, 201, { item: created });
    return true;
  }

  let params = matchPath(pathname, '/api/mm/material-documents/:id/cancel');
  if (params && method === 'POST') {
    const id = parsePositiveInt(params.id);
    if (!id) {
      sendJson(res, 400, { error: 'INVALID_ID' });
      return true;
    }
    const body = await readJsonBody(req);
    const reversal = await cancelMaterialDocument(db, id, user, body.reason || '', config);
    await logAudit(
      db,
      user,
      'CANCEL',
      'mm_material_document',
      reversal.id,
      `${reversal.mat_doc_no} (${reversal.movement_type}) cancels #${id}`
    );
    sendJson(res, 201, { item: reversal });
    return true;
  }

  params = matchPath(pathname, '/api/mm/material-documents/:id');
  if (params && method === 'GET') {
    const id = parsePositiveInt(params.id);
    if (!id) {
      sendJson(res, 400, { error: 'INVALID_ID' });
      return true;
    }
    const item = await getMaterialDocumentById(db, id);
    if (!item) {
      sendJson(res, 404, { error: 'NOT_FOUND' });
      return true;
    }
    sendJson(res, 200, { item });
    return true;
  }

  // --- Materials (MM01) ---
  if (pathname === '/api/mm/materials' && method === 'GET') {
    const rows = await db.queryAll('SELECT * FROM mm_materials ORDER BY id DESC');
    sendJson(res, 200, { items: rows.map(formatMaterial) });
    return true;
  }

  if (pathname === '/api/mm/materials' && method === 'POST') {
    const body = await readJsonBody(req);
    const code = sanitizeText(body.code, 60).toUpperCase();
    const name = sanitizeText(body.name, 200);
    if (!code || !name) {
      sendJson(res, 400, { error: 'VALIDATION_ERROR', message: 'code and name are required' });
      return true;
    }

    const customFields =
      body.custom_fields && typeof body.custom_fields === 'object' ? body.custom_fields : {};
    const initialQty = Math.max(0, round2(toNumber(body.stock_qty, 0)));
    const initialPrice = Math.max(0, round2(toNumber(body.unit_price, 0)));
    const warehouse = sanitizeText(body.warehouse || '0001', 40);
    const storageLoc = ['0001', '0002', '0003'].includes(warehouse) ? warehouse : '0001';

    try {
      const created = await db.transaction(async (tx) => {
        const insert = await tx.execute(
          `INSERT INTO mm_materials (code, name, category, unit, stock_qty, min_stock, unit_price, stock_value_minor, warehouse, custom_fields, created_at)
           VALUES (?, ?, ?, ?, 0, ?, ?, 0, ?, ?, ?)`,
          [
            code,
            name,
            sanitizeText(body.category || 'Genel', 100),
            sanitizeText(body.unit || 'ADET', 20).toUpperCase(),
            Math.max(0, toNumber(body.min_stock, 0)),
            initialPrice,
            storageLoc,
            JSON.stringify(customFields),
            new Date().toISOString(),
          ]
        );
        if (initialQty > 0) {
          await postMaterialDocument(
            tx,
            {
              movement_type: '561',
              reference: code,
              header_text: `Opening stock for ${code}`,
              items: [
                {
                  material_id: insert.insertId,
                  quantity: initialQty,
                  unit_price: initialPrice,
                  storage_location: storageLoc,
                },
              ],
            },
            user,
            config
          );
        }
        return tx.queryOne('SELECT * FROM mm_materials WHERE id = ?', [insert.insertId]);
      });
      await recordChanges(db, {
        objectClass: 'material',
        objectId: created.id,
        after: created,
        fields: MATERIAL_CHANGE_FIELDS,
        changeType: 'I',
        user,
      });
      await logAudit(db, user, 'CREATE', 'mm_material', created.id, `${code} - ${name}`);
      sendJson(res, 201, { item: formatMaterial(created), ...formatMaterial(created) });
    } catch (err) {
      if (isUniqueError(err)) {
        sendJson(res, 409, { error: 'DUPLICATE_CODE', message: 'Material code already exists' });
      } else {
        throw err;
      }
    }
    return true;
  }

  params = matchPath(pathname, '/api/mm/materials/:id');
  if (params && method === 'PUT') {
    const id = parsePositiveInt(params.id);
    if (!id) {
      sendJson(res, 400, { error: 'INVALID_ID' });
      return true;
    }
    const existing = await db.queryOne('SELECT * FROM mm_materials WHERE id = ?', [id]);
    if (!existing) {
      sendJson(res, 404, { error: 'NOT_FOUND' });
      return true;
    }
    const body = await readJsonBody(req);
    const code = sanitizeText(body.code ?? existing.code, 60).toUpperCase();
    const name = sanitizeText(body.name ?? existing.name, 200);
    const existingCf = safeJsonParse(existing.custom_fields, {});
    const customFields =
      body.custom_fields && typeof body.custom_fields === 'object'
        ? body.custom_fields
        : existingCf;

    const oldQty = toNumber(existing.stock_qty, 0);
    const oldPrice = round2(toNumber(existing.unit_price, 0));
    if (body.stock_qty != null && Math.abs(toNumber(body.stock_qty, oldQty) - oldQty) > 0.0001) {
      sendJson(res, 409, {
        error: 'USE_MIGO_FOR_STOCK_CHANGES',
        message:
          'Stock quantity must be changed via MIGO goods movements to keep inventory and FI ledger reconciled',
      });
      return true;
    }
    if (
      body.unit_price != null &&
      oldQty > 0 &&
      Math.abs(round2(toNumber(body.unit_price, oldPrice)) - oldPrice) > 0.0001
    ) {
      sendJson(res, 409, {
        error: 'USE_MIGO_FOR_STOCK_CHANGES',
        message: 'Unit price of valuated stock cannot be edited directly; use MIGO movements',
      });
      return true;
    }
    const nextPrice =
      oldQty === 0 && body.unit_price != null
        ? Math.max(0, round2(toNumber(body.unit_price, oldPrice)))
        : oldPrice;

    try {
      await db.execute(
        `UPDATE mm_materials
         SET code = ?, name = ?, category = ?, unit = ?, min_stock = ?, unit_price = ?, warehouse = ?, custom_fields = ?
         WHERE id = ?`,
        [
          code,
          name,
          sanitizeText(body.category ?? existing.category, 100),
          sanitizeText(body.unit ?? existing.unit, 20).toUpperCase(),
          Math.max(0, toNumber(body.min_stock ?? existing.min_stock, 0)),
          nextPrice,
          sanitizeText(body.warehouse ?? existing.warehouse, 40),
          JSON.stringify(customFields),
          id,
        ]
      );
      const updated = await db.queryOne('SELECT * FROM mm_materials WHERE id = ?', [id]);
      await recordChanges(db, {
        objectClass: 'material',
        objectId: id,
        before: existing,
        after: updated,
        fields: MATERIAL_CHANGE_FIELDS,
        changeType: 'U',
        user,
      });
      await logAudit(db, user, 'UPDATE', 'mm_material', id, `${code} - ${name}`);
      sendJson(res, 200, { item: formatMaterial(updated), ...formatMaterial(updated) });
    } catch (err) {
      if (isUniqueError(err)) {
        sendJson(res, 409, { error: 'DUPLICATE_CODE', message: 'Material code already exists' });
      } else {
        throw err;
      }
    }
    return true;
  }

  if (params && method === 'DELETE') {
    const id = parsePositiveInt(params.id);
    if (!id) {
      sendJson(res, 400, { error: 'INVALID_ID' });
      return true;
    }
    const existing = await db.queryOne('SELECT * FROM mm_materials WHERE id = ?', [id]);
    if (!existing) {
      sendJson(res, 404, { error: 'NOT_FOUND' });
      return true;
    }
    await db.execute('DELETE FROM mm_stock WHERE material_id = ?', [id]);
    await db.execute('DELETE FROM mm_materials WHERE id = ?', [id]);
    await recordChanges(db, {
      objectClass: 'material',
      objectId: id,
      before: existing,
      fields: ['code', 'name'],
      changeType: 'D',
      user,
    });
    await logAudit(db, user, 'DELETE', 'mm_material', id, `${existing.code} - ${existing.name}`);
    sendJson(res, 200, { deleted: true, id });
    return true;
  }

  // --- Legacy Compat Adapter: /api/mm/movements ---
  if (pathname === '/api/mm/movements' && method === 'GET') {
    const docs = await listMaterialDocuments(db);
    const items = [];
    for (const d of docs) {
      const isIn = ['101', '561', '202', '262', '552', '602'].includes(d.movement_type);
      for (const it of d.items) {
        items.push({
          id: it.id,
          document_id: d.id,
          mat_doc_no: d.mat_doc_no,
          movement_type: d.movement_type,
          material_id: it.material_id,
          material_code: it.material_code,
          material_name: it.material_name,
          type: isIn ? 'IN' : 'OUT',
          quantity: it.quantity,
          reference: d.reference || d.mat_doc_no,
          note: d.header_text || '',
          created_by: d.created_by,
          created_at: d.created_at,
        });
      }
    }
    sendJson(res, 200, { items });
    return true;
  }

  if (pathname === '/api/mm/movements' && method === 'POST') {
    const body = await readJsonBody(req);
    const materialId = parsePositiveInt(body.material_id);
    const type = String(body.type || '').toUpperCase();
    const quantity = toNumber(body.quantity, 0);
    if (!materialId || !['IN', 'OUT'].includes(type) || quantity <= 0) {
      sendJson(res, 400, {
        error: 'VALIDATION_ERROR',
        message: 'material_id, type (IN|OUT), and positive quantity are required',
      });
      return true;
    }

    const movementType = type === 'IN' ? '101' : '201';
    const created = await postMaterialDocument(
      db,
      {
        movement_type: movementType,
        reference: body.reference || '',
        header_text: body.note || '',
        items: [
          {
            material_id: materialId,
            quantity,
            storage_location: body.storage_location || '0001',
            ...(type === 'OUT' ? { cost_center: body.cost_center || 'CC-GEN' } : {}),
            ...(body.unit_price != null ? { unit_price: body.unit_price } : {}),
          },
        ],
      },
      user,
      config
    );
    const mat = await db.queryOne('SELECT stock_qty FROM mm_materials WHERE id = ?', [materialId]);
    const item = created.items[0];
    await logAudit(
      db,
      user,
      `STOCK_${type}`,
      'mm_material_document',
      created.id,
      `${created.mat_doc_no} ${item?.material_code || materialId} ${type} ${quantity}`
    );
    sendJson(res, 201, {
      item: {
        id: item?.id || created.id,
        mat_doc_no: created.mat_doc_no,
        material_id: materialId,
        type,
        quantity,
        reference: created.reference,
        note: created.header_text,
        created_at: created.created_at,
      },
      stock_qty: toNumber(mat?.stock_qty, 0),
    });
    return true;
  }

  // --- Vendors (XK01) ---
  if (pathname === '/api/mm/vendors' && method === 'GET') {
    const rows = await db.queryAll('SELECT * FROM mm_vendors ORDER BY id DESC');
    sendJson(res, 200, { items: rows });
    return true;
  }

  if (pathname === '/api/mm/vendors' && method === 'POST') {
    const body = await readJsonBody(req);
    const code = sanitizeText(body.code, 60).toUpperCase();
    const name = sanitizeText(body.name, 200);
    if (!code || !name) {
      sendJson(res, 400, { error: 'VALIDATION_ERROR', message: 'code and name are required' });
      return true;
    }
    try {
      const insert = await db.execute(
        `INSERT INTO mm_vendors (code, name, contact_name, email, phone, tax_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          code,
          name,
          sanitizeText(body.contact_name || '', 150),
          sanitizeText(body.email || '', 150),
          sanitizeText(body.phone || '', 60),
          sanitizeText(body.tax_id || '', 60),
          new Date().toISOString(),
        ]
      );
      const created = await db.queryOne('SELECT * FROM mm_vendors WHERE id = ?', [insert.insertId]);
      await logAudit(db, user, 'CREATE', 'mm_vendor', insert.insertId, `${code} - ${name}`);
      sendJson(res, 201, { item: created, ...created });
    } catch (err) {
      if (isUniqueError(err)) {
        sendJson(res, 409, { error: 'DUPLICATE_CODE', message: 'Vendor code already exists' });
      } else {
        throw err;
      }
    }
    return true;
  }

  params = matchPath(pathname, '/api/mm/vendors/:id');
  if (params && method === 'PUT') {
    const id = parsePositiveInt(params.id);
    if (!id) {
      sendJson(res, 400, { error: 'INVALID_ID' });
      return true;
    }
    const existing = await db.queryOne('SELECT * FROM mm_vendors WHERE id = ?', [id]);
    if (!existing) {
      sendJson(res, 404, { error: 'NOT_FOUND' });
      return true;
    }
    const body = await readJsonBody(req);
    const code = sanitizeText(body.code ?? existing.code, 60).toUpperCase();
    const name = sanitizeText(body.name ?? existing.name, 200);
    if (!code || !name) {
      sendJson(res, 400, { error: 'VALIDATION_ERROR', message: 'code and name are required' });
      return true;
    }
    try {
      await db.execute(
        `UPDATE mm_vendors
         SET code = ?, name = ?, contact_name = ?, email = ?, phone = ?, tax_id = ?
         WHERE id = ?`,
        [
          code,
          name,
          sanitizeText(body.contact_name ?? existing.contact_name, 150),
          sanitizeText(body.email ?? existing.email, 150),
          sanitizeText(body.phone ?? existing.phone, 60),
          sanitizeText(body.tax_id ?? existing.tax_id, 60),
          id,
        ]
      );
      const updated = await db.queryOne('SELECT * FROM mm_vendors WHERE id = ?', [id]);
      await recordChanges(db, {
        objectClass: 'vendor',
        objectId: id,
        before: existing,
        after: updated,
        fields: VENDOR_CHANGE_FIELDS,
        changeType: 'U',
        user,
      });
      await logAudit(db, user, 'UPDATE', 'mm_vendor', id, `${code} - ${name}`);
      sendJson(res, 200, { item: updated, ...updated });
    } catch (err) {
      if (isUniqueError(err)) {
        sendJson(res, 409, { error: 'DUPLICATE_CODE', message: 'Vendor code already exists' });
      } else {
        throw err;
      }
    }
    return true;
  }

  if (params && method === 'DELETE') {
    const id = parsePositiveInt(params.id);
    if (!id) {
      sendJson(res, 400, { error: 'INVALID_ID' });
      return true;
    }
    const existing = await db.queryOne('SELECT id, code, name FROM mm_vendors WHERE id = ?', [id]);
    if (!existing) {
      sendJson(res, 404, { error: 'NOT_FOUND' });
      return true;
    }
    await db.execute('DELETE FROM mm_vendors WHERE id = ?', [id]);
    await logAudit(db, user, 'DELETE', 'mm_vendor', id, `${existing.code} - ${existing.name}`);
    sendJson(res, 200, { deleted: true, id });
    return true;
  }

  // --- Purchase Orders (ME21N) ---
  if (pathname === '/api/mm/purchase-orders' && method === 'GET') {
    const rows = await db.queryAll('SELECT * FROM mm_purchase_orders ORDER BY id DESC');
    sendJson(res, 200, { items: rows });
    return true;
  }

  if (pathname === '/api/mm/purchase-orders' && method === 'POST') {
    const body = await readJsonBody(req);
    const vendorId = parsePositiveInt(body.vendor_id);
    const materialId = parsePositiveInt(body.material_id);
    const quantity = Number(body.quantity ?? 1);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      sendJson(res, 422, {
        error: 'VALIDATION_ERROR',
        message: 'quantity must be a positive number',
      });
      return true;
    }

    let vendorName = sanitizeText(body.vendor_name || '', 200);
    if (vendorId) {
      const v = await db.queryOne('SELECT name FROM mm_vendors WHERE id = ?', [vendorId]);
      if (v) vendorName = v.name;
    }

    let materialName = sanitizeText(body.material_name || '', 200);
    let unitPrice = toNumber(body.unit_price, 0);
    if (materialId) {
      const m = await db.queryOne('SELECT name, unit_price FROM mm_materials WHERE id = ?', [
        materialId,
      ]);
      if (m) {
        materialName = m.name;
        if (!body.unit_price && unitPrice === 0) unitPrice = toNumber(m.unit_price, 0);
      }
    }

    if (!vendorName || !materialName) {
      sendJson(res, 400, {
        error: 'VALIDATION_ERROR',
        message: 'vendor (id or name) and material (id or name) are required',
      });
      return true;
    }

    const totalAmount = round2(quantity * unitPrice);
    const poNo = body.po_no ? sanitizeText(body.po_no, 60) : await nextNumber(db, 'PO', 0);

    try {
      const insert = await db.execute(
        `INSERT INTO mm_purchase_orders (po_no, vendor_id, vendor_name, material_id, material_name, quantity, unit_price, total_amount, status, order_date, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          poNo,
          vendorId,
          vendorName,
          materialId,
          materialName,
          quantity,
          round2(unitPrice),
          totalAmount,
          VALID_PO_STATUSES.includes(String(body.status || '').toUpperCase())
            ? String(body.status).toUpperCase()
            : 'DRAFT',
          sanitizeText(body.order_date || todayIsoDate(), 30),
          sanitizeText(body.note || '', 300),
          new Date().toISOString(),
        ]
      );
      const created = await db.queryOne('SELECT * FROM mm_purchase_orders WHERE id = ?', [
        insert.insertId,
      ]);
      await logAudit(
        db,
        user,
        'CREATE',
        'mm_purchase_order',
        insert.insertId,
        `${poNo} (${vendorName})`
      );
      sendJson(res, 201, { item: created, ...created });
    } catch (err) {
      if (isUniqueError(err)) {
        sendJson(res, 409, { error: 'DUPLICATE_PO_NO', message: 'PO number already exists' });
      } else {
        throw err;
      }
    }
    return true;
  }

  params = matchPath(pathname, '/api/mm/purchase-orders/:id');
  if (params && method === 'PUT') {
    const id = parsePositiveInt(params.id);
    if (!id) {
      sendJson(res, 400, { error: 'INVALID_ID' });
      return true;
    }
    const existing = await db.queryOne('SELECT * FROM mm_purchase_orders WHERE id = ?', [id]);
    if (!existing) {
      sendJson(res, 404, { error: 'NOT_FOUND' });
      return true;
    }
    if (!['DRAFT', 'ORDERED'].includes(existing.status)) {
      sendJson(res, 409, {
        error: 'INVALID_STATUS_TRANSITION',
        message: 'Only DRAFT or ORDERED purchase orders can be edited',
      });
      return true;
    }
    const body = await readJsonBody(req);
    const vendorId =
      body.vendor_id !== undefined ? parsePositiveInt(body.vendor_id) : existing.vendor_id;
    let vendorName = sanitizeText(body.vendor_name ?? existing.vendor_name, 200);
    if (vendorId && body.vendor_name === undefined) {
      const v = await db.queryOne('SELECT name FROM mm_vendors WHERE id = ?', [vendorId]);
      if (v) vendorName = v.name;
    }
    const materialId =
      body.material_id !== undefined ? parsePositiveInt(body.material_id) : existing.material_id;
    let materialName = sanitizeText(body.material_name ?? existing.material_name, 200);
    let unitPrice = toNumber(body.unit_price ?? existing.unit_price, 0);
    if (materialId && body.material_name === undefined) {
      const m = await db.queryOne('SELECT name, unit_price FROM mm_materials WHERE id = ?', [
        materialId,
      ]);
      if (m) {
        materialName = m.name;
        if (body.unit_price === undefined) unitPrice = toNumber(m.unit_price, 0);
      }
    }
    const quantity = Number(body.quantity ?? existing.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      sendJson(res, 422, {
        error: 'VALIDATION_ERROR',
        message: 'quantity must be a positive number',
      });
      return true;
    }
    const totalAmount = round2(quantity * unitPrice);

    await db.execute(
      `UPDATE mm_purchase_orders
       SET vendor_id = ?, vendor_name = ?, material_id = ?, material_name = ?,
           quantity = ?, unit_price = ?, total_amount = ?, order_date = ?, note = ?
       WHERE id = ?`,
      [
        vendorId,
        vendorName,
        materialId,
        materialName,
        quantity,
        round2(unitPrice),
        totalAmount,
        sanitizeText(body.order_date ?? existing.order_date, 30),
        sanitizeText(body.note ?? existing.note, 300),
        id,
      ]
    );
    const updated = await db.queryOne('SELECT * FROM mm_purchase_orders WHERE id = ?', [id]);
    await recordChanges(db, {
      objectClass: 'purchase_order',
      objectId: id,
      before: existing,
      after: updated,
      fields: PO_CHANGE_FIELDS,
      changeType: 'U',
      user,
    });
    await logAudit(db, user, 'UPDATE', 'mm_purchase_order', id, `${updated.po_no} (${vendorName})`);
    sendJson(res, 200, { item: updated, ...updated });
    return true;
  }

  params = matchPath(pathname, '/api/mm/purchase-orders/:id/revert');
  if (params && method === 'POST') {
    const id = parsePositiveInt(params.id);
    if (!id) {
      sendJson(res, 400, { error: 'INVALID_ID' });
      return true;
    }
    const body = await readJsonBody(req);
    const targetStatus = String(body.target_status || 'ORDERED').toUpperCase();
    if (!['ORDERED', 'CANCELLED'].includes(targetStatus)) {
      sendJson(res, 400, { error: 'INVALID_STATUS', allowed: ['ORDERED', 'CANCELLED'] });
      return true;
    }
    const reason = sanitizeText(body.reason || '', 250);

    const txRes = await db.transaction(async (tx) => {
      const po = await tx.queryOne('SELECT * FROM mm_purchase_orders WHERE id = ?', [id]);
      if (!po) return { errorStatus: 404, errorBody: { error: 'NOT_FOUND' } };
      if (po.status !== 'RECEIVED') {
        return {
          errorStatus: 409,
          errorBody: {
            error: 'INVALID_STATUS_TRANSITION',
            message: 'Only RECEIVED purchase orders can be reverted',
          },
        };
      }
      let reversalDoc = null;
      if (po.receipt_mat_doc_id) {
        reversalDoc = await cancelMaterialDocument(
          tx,
          po.receipt_mat_doc_id,
          user,
          reason || `Revert receipt for ${po.po_no}`,
          config
        );
      }
      await tx.execute(
        'UPDATE mm_purchase_orders SET status = ?, receipt_mat_doc_id = NULL WHERE id = ?',
        [targetStatus, id]
      );
      const updated = await tx.queryOne('SELECT * FROM mm_purchase_orders WHERE id = ?', [id]);
      return { updated, reversalDoc, prevStatus: po.status };
    });

    if (txRes.errorStatus) {
      sendJson(res, txRes.errorStatus, txRes.errorBody);
      return true;
    }

    await logAudit(
      db,
      user,
      'REVERT_RECEIPT',
      'mm_purchase_order',
      id,
      `${txRes.updated.po_no}: ${txRes.prevStatus} -> ${targetStatus}${txRes.reversalDoc ? ` (102 ${txRes.reversalDoc.mat_doc_no})` : ''}`
    );
    sendJson(res, 200, {
      item: txRes.updated,
      reversalDocument: txRes.reversalDoc,
      ...txRes.updated,
    });
    return true;
  }

  params = matchPath(pathname, '/api/mm/purchase-orders/:id/status');
  if (params && method === 'PATCH') {
    const id = parsePositiveInt(params.id);
    if (!id) {
      sendJson(res, 400, { error: 'INVALID_ID' });
      return true;
    }
    const body = await readJsonBody(req);
    const nextStatus = String(body.status || '').toUpperCase();
    if (!VALID_PO_STATUSES.includes(nextStatus)) {
      sendJson(res, 400, { error: 'INVALID_STATUS', allowed: VALID_PO_STATUSES });
      return true;
    }

    const txRes = await db.transaction(async (tx) => {
      const po = await tx.queryOne('SELECT * FROM mm_purchase_orders WHERE id = ?', [id]);
      if (!po) return { errorStatus: 404, errorBody: { error: 'NOT_FOUND' } };

      if (po.status === 'RECEIVED') {
        return {
          errorStatus: 409,
          errorBody: {
            error: 'USE_REVERT_ENDPOINT',
            message:
              'RECEIVED purchase orders must be reverted via POST /api/mm/purchase-orders/:id/revert',
          },
        };
      }

      if (po.status !== nextStatus) {
        const allowed = ALLOWED_PO_TRANSITIONS[po.status] || [];
        if (!allowed.includes(nextStatus)) {
          return {
            errorStatus: 409,
            errorBody: {
              error: 'INVALID_STATUS_TRANSITION',
              message: `Cannot transition PO from ${po.status} to ${nextStatus}`,
            },
          };
        }
      }

      let matDoc = null;
      if (nextStatus === 'RECEIVED' && po.status !== 'RECEIVED' && po.material_id) {
        const mat = await tx.queryOne('SELECT id FROM mm_materials WHERE id = ?', [po.material_id]);
        if (mat) {
          matDoc = await postMaterialDocument(
            tx,
            {
              movement_type: '101',
              reference: po.po_no,
              header_text: `PO Receipt: ${po.vendor_name}`,
              items: [
                {
                  material_id: po.material_id,
                  quantity: toNumber(po.quantity, 0),
                  unit_price: toNumber(po.unit_price, 0),
                  storage_location: '0001',
                  po_id: po.id,
                },
              ],
            },
            user,
            config
          );
        }
      }

      await tx.execute(
        'UPDATE mm_purchase_orders SET status = ?, receipt_mat_doc_id = ? WHERE id = ?',
        [nextStatus, matDoc ? matDoc.id : (po.receipt_mat_doc_id ?? null), id]
      );

      const updated = await tx.queryOne('SELECT * FROM mm_purchase_orders WHERE id = ?', [id]);
      return { updated, matDoc, prevStatus: po.status };
    });

    if (txRes.errorStatus) {
      sendJson(res, txRes.errorStatus, txRes.errorBody);
      return true;
    }

    await logAudit(
      db,
      user,
      'STATUS_CHANGE',
      'mm_purchase_order',
      id,
      `${txRes.updated.po_no}: ${txRes.prevStatus} -> ${nextStatus}${txRes.matDoc ? ` (101 ${txRes.matDoc.mat_doc_no})` : ''}`
    );
    sendJson(res, 200, {
      item: txRes.updated,
      stockUpdated: Boolean(txRes.matDoc),
      materialDocument: txRes.matDoc,
      ...txRes.updated,
    });
    return true;
  }

  sendJson(res, 404, { error: 'NOT_FOUND' });
  return true;
}
