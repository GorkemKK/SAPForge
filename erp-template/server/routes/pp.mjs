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
import { nextNumber } from '../services/number-range.mjs';

const VALID_WO_STATUSES = ['PLANNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];
const BOM_CHANGE_FIELDS = ['code', 'product_name', 'version', 'components', 'unit_cost'];
const WO_CHANGE_FIELDS = [
  'product_name',
  'quantity',
  'planned_start',
  'planned_end',
  'status',
  'note',
];

function formatBom(row) {
  if (!row) return null;
  return {
    ...row,
    components: safeJsonParse(row.components, []),
    unit_cost: toNumber(row.unit_cost, 0),
  };
}

export async function handlePpRoutes({ req, res, method, pathname, db, config, user }) {
  if (!pathname.startsWith('/api/pp/')) return false;
  if (!requireModule(config, 'PP', res)) return true;
  if (method !== 'GET' && !requireRole(user, ['ADMIN', 'PP_USER'], res)) return true;

  // --- BOMs (CS01) ---
  if (pathname === '/api/pp/boms' && method === 'GET') {
    const rows = await db.queryAll('SELECT * FROM pp_boms ORDER BY id DESC');
    sendJson(res, 200, { items: rows.map(formatBom) });
    return true;
  }

  if (pathname === '/api/pp/boms' && method === 'POST') {
    const body = await readJsonBody(req);
    const code = sanitizeText(body.code, 60).toUpperCase();
    const productName = sanitizeText(body.product_name, 200);
    if (!code || !productName) {
      sendJson(res, 400, {
        error: 'VALIDATION_ERROR',
        message: 'code and product_name are required',
      });
      return true;
    }

    let components = [];
    if (Array.isArray(body.components)) {
      for (const c of body.components) {
        const q = Number(c.qty ?? c.quantity ?? 1);
        if (!Number.isFinite(q) || q <= 0) {
          sendJson(res, 422, {
            error: 'VALIDATION_ERROR',
            message: 'Each BOM component qty must be a positive number',
          });
          return true;
        }
      }
      components = body.components.map((c) => ({
        code: sanitizeText(c.code || '', 60),
        name: sanitizeText(c.name || '', 150),
        qty: Number(c.qty ?? c.quantity ?? 1),
        unit: sanitizeText(c.unit || 'ADET', 20),
        unit_cost: Math.max(0, round2(toNumber(c.unit_cost ?? c.cost, 0))),
      }));
    }

    const computedCost = components.reduce((s, c) => s + c.qty * c.unit_cost, 0);
    const unitCost =
      body.unit_cost != null && toNumber(body.unit_cost, 0) > 0
        ? round2(toNumber(body.unit_cost, 0))
        : round2(computedCost);

    try {
      const insert = await db.execute(
        `INSERT INTO pp_boms (code, product_name, version, components, unit_cost, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          code,
          productName,
          sanitizeText(body.version || '1.0', 20),
          JSON.stringify(components),
          unitCost,
          new Date().toISOString(),
        ]
      );
      const created = await db.queryOne('SELECT * FROM pp_boms WHERE id = ?', [insert.insertId]);
      await logAudit(db, user, 'CREATE', 'pp_bom', insert.insertId, `${code} - ${productName}`);
      sendJson(res, 201, { item: formatBom(created), ...formatBom(created) });
    } catch (err) {
      if (isUniqueError(err)) {
        sendJson(res, 409, { error: 'DUPLICATE_CODE', message: 'BOM code already exists' });
      } else {
        throw err;
      }
    }
    return true;
  }

  let params = matchPath(pathname, '/api/pp/boms/:id');
  if (params && method === 'PUT') {
    const id = parsePositiveInt(params.id);
    if (!id) {
      sendJson(res, 400, { error: 'INVALID_ID' });
      return true;
    }
    const existing = await db.queryOne('SELECT * FROM pp_boms WHERE id = ?', [id]);
    if (!existing) {
      sendJson(res, 404, { error: 'NOT_FOUND' });
      return true;
    }
    const body = await readJsonBody(req);
    const code = sanitizeText(body.code ?? existing.code, 60).toUpperCase();
    const productName = sanitizeText(body.product_name ?? existing.product_name, 200);
    if (!code || !productName) {
      sendJson(res, 400, {
        error: 'VALIDATION_ERROR',
        message: 'code and product_name are required',
      });
      return true;
    }
    const existingComps = safeJsonParse(existing.components, []);
    let components = existingComps;
    if (Array.isArray(body.components)) {
      for (const c of body.components) {
        const q = Number(c.qty ?? c.quantity ?? 1);
        if (!Number.isFinite(q) || q <= 0) {
          sendJson(res, 422, {
            error: 'VALIDATION_ERROR',
            message: 'Each BOM component qty must be a positive number',
          });
          return true;
        }
      }
      components = body.components.map((c) => ({
        code: sanitizeText(c.code || '', 60),
        name: sanitizeText(c.name || '', 150),
        qty: Number(c.qty ?? c.quantity ?? 1),
        unit: sanitizeText(c.unit || 'ADET', 20),
        unit_cost: Math.max(0, round2(toNumber(c.unit_cost ?? c.cost, 0))),
      }));
    }
    const computedCost = components.reduce((s, c) => s + c.qty * c.unit_cost, 0);
    const unitCost =
      body.unit_cost != null && toNumber(body.unit_cost, 0) > 0
        ? round2(toNumber(body.unit_cost, 0))
        : round2(computedCost);
    try {
      await db.execute(
        `UPDATE pp_boms SET code = ?, product_name = ?, version = ?, components = ?, unit_cost = ? WHERE id = ?`,
        [
          code,
          productName,
          sanitizeText(body.version ?? existing.version, 20),
          JSON.stringify(components),
          unitCost,
          id,
        ]
      );
      const updated = await db.queryOne('SELECT * FROM pp_boms WHERE id = ?', [id]);
      await recordChanges(db, {
        objectClass: 'bom',
        objectId: id,
        before: existing,
        after: updated,
        fields: BOM_CHANGE_FIELDS,
        changeType: 'U',
        user,
      });
      await logAudit(db, user, 'UPDATE', 'pp_bom', id, `${code} - ${productName}`);
      sendJson(res, 200, { item: formatBom(updated), ...formatBom(updated) });
    } catch (err) {
      if (isUniqueError(err)) {
        sendJson(res, 409, { error: 'DUPLICATE_CODE', message: 'BOM code already exists' });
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
    const existing = await db.queryOne('SELECT id, code, product_name FROM pp_boms WHERE id = ?', [
      id,
    ]);
    if (!existing) {
      sendJson(res, 404, { error: 'NOT_FOUND' });
      return true;
    }
    await db.execute('DELETE FROM pp_boms WHERE id = ?', [id]);
    await logAudit(db, user, 'DELETE', 'pp_bom', id, `${existing.code} - ${existing.product_name}`);
    sendJson(res, 200, { deleted: true, id });
    return true;
  }

  // --- Work Orders (CO01) ---
  if (pathname === '/api/pp/work-orders' && method === 'GET') {
    const rows = await db.queryAll('SELECT * FROM pp_work_orders ORDER BY id DESC');
    sendJson(res, 200, { items: rows });
    return true;
  }

  if (pathname === '/api/pp/work-orders' && method === 'POST') {
    const body = await readJsonBody(req);
    const bomId = parsePositiveInt(body.bom_id);
    let productName = sanitizeText(body.product_name || '', 200);
    if (bomId && !productName) {
      const bom = await db.queryOne('SELECT product_name FROM pp_boms WHERE id = ?', [bomId]);
      if (bom) productName = bom.product_name;
    }
    if (!productName) {
      sendJson(res, 400, {
        error: 'VALIDATION_ERROR',
        message: 'product_name or valid bom_id is required',
      });
      return true;
    }

    const quantity = Math.max(1, toNumber(body.quantity, 1));
    const woNo = body.wo_no ? sanitizeText(body.wo_no, 60) : await nextNumber(db, 'WO', 0);

    try {
      const insert = await db.execute(
        `INSERT INTO pp_work_orders (wo_no, bom_id, product_name, quantity, planned_start, planned_end, status, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          woNo,
          bomId,
          productName,
          quantity,
          sanitizeText(body.planned_start || todayIsoDate(), 30),
          sanitizeText(body.planned_end || todayIsoDate(), 30),
          VALID_WO_STATUSES.includes(String(body.status || '').toUpperCase())
            ? String(body.status).toUpperCase()
            : 'PLANNED',
          sanitizeText(body.note || '', 300),
          new Date().toISOString(),
        ]
      );
      const created = await db.queryOne('SELECT * FROM pp_work_orders WHERE id = ?', [
        insert.insertId,
      ]);
      await logAudit(
        db,
        user,
        'CREATE',
        'pp_work_order',
        insert.insertId,
        `${woNo} - ${productName} x${quantity}`
      );
      sendJson(res, 201, { item: created, ...created });
    } catch (err) {
      if (isUniqueError(err)) {
        sendJson(res, 409, {
          error: 'DUPLICATE_WO_NO',
          message: 'Work order number already exists',
        });
      } else {
        throw err;
      }
    }
    return true;
  }

  params = matchPath(pathname, '/api/pp/work-orders/:id');
  if (params && method === 'PUT') {
    const id = parsePositiveInt(params.id);
    if (!id) {
      sendJson(res, 400, { error: 'INVALID_ID' });
      return true;
    }
    const existing = await db.queryOne('SELECT * FROM pp_work_orders WHERE id = ?', [id]);
    if (!existing) {
      sendJson(res, 404, { error: 'NOT_FOUND' });
      return true;
    }
    if (!['PLANNED', 'IN_PROGRESS'].includes(existing.status)) {
      sendJson(res, 409, {
        error: 'INVALID_STATUS_TRANSITION',
        message: 'Only PLANNED or IN_PROGRESS work orders can be edited',
      });
      return true;
    }
    const body = await readJsonBody(req);
    const bomId = body.bom_id !== undefined ? parsePositiveInt(body.bom_id) : existing.bom_id;
    let productName = sanitizeText(body.product_name ?? existing.product_name, 200);
    if (bomId && body.product_name === undefined) {
      const bom = await db.queryOne('SELECT product_name FROM pp_boms WHERE id = ?', [bomId]);
      if (bom) productName = bom.product_name;
    }
    const quantity = Math.max(1, toNumber(body.quantity ?? existing.quantity, 1));
    await db.execute(
      `UPDATE pp_work_orders
       SET bom_id = ?, product_name = ?, quantity = ?, planned_start = ?, planned_end = ?, note = ?
       WHERE id = ?`,
      [
        bomId,
        productName,
        quantity,
        sanitizeText(body.planned_start ?? existing.planned_start, 30),
        sanitizeText(body.planned_end ?? existing.planned_end, 30),
        sanitizeText(body.note ?? existing.note, 300),
        id,
      ]
    );
    const updated = await db.queryOne('SELECT * FROM pp_work_orders WHERE id = ?', [id]);
    await recordChanges(db, {
      objectClass: 'work_order',
      objectId: id,
      before: existing,
      after: updated,
      fields: WO_CHANGE_FIELDS,
      changeType: 'U',
      user,
    });
    await logAudit(db, user, 'UPDATE', 'pp_work_order', id, `${updated.wo_no} - ${productName}`);
    sendJson(res, 200, { item: updated, ...updated });
    return true;
  }

  params = matchPath(pathname, '/api/pp/work-orders/:id/reopen');
  if (params && method === 'POST') {
    const id = parsePositiveInt(params.id);
    if (!id) {
      sendJson(res, 400, { error: 'INVALID_ID' });
      return true;
    }
    const existing = await db.queryOne('SELECT * FROM pp_work_orders WHERE id = ?', [id]);
    if (!existing) {
      sendJson(res, 404, { error: 'NOT_FOUND' });
      return true;
    }
    if (!['COMPLETED', 'CANCELLED'].includes(existing.status)) {
      sendJson(res, 409, {
        error: 'INVALID_STATUS_TRANSITION',
        message: 'Only COMPLETED or CANCELLED work orders can be reopened',
      });
      return true;
    }
    const body = await readJsonBody(req);
    const targetStatus = String(body.target_status || 'PLANNED').toUpperCase();
    if (!['PLANNED', 'IN_PROGRESS'].includes(targetStatus)) {
      sendJson(res, 400, { error: 'INVALID_STATUS', allowed: ['PLANNED', 'IN_PROGRESS'] });
      return true;
    }
    const reason = sanitizeText(body.reason || '', 250);
    await db.execute('UPDATE pp_work_orders SET status = ? WHERE id = ?', [targetStatus, id]);
    const updated = await db.queryOne('SELECT * FROM pp_work_orders WHERE id = ?', [id]);
    await recordChanges(db, {
      objectClass: 'work_order',
      objectId: id,
      before: existing,
      after: updated,
      fields: ['status'],
      changeType: 'U',
      user,
    });
    await logAudit(
      db,
      user,
      'REOPEN',
      'pp_work_order',
      id,
      `${existing.wo_no}: ${existing.status} -> ${targetStatus}${reason ? ` (${reason})` : ''}`
    );
    sendJson(res, 200, { item: updated, ...updated });
    return true;
  }

  params = matchPath(pathname, '/api/pp/work-orders/:id/status');
  if (params && method === 'PATCH') {
    const id = parsePositiveInt(params.id);
    if (!id) {
      sendJson(res, 400, { error: 'INVALID_ID' });
      return true;
    }
    const body = await readJsonBody(req);
    const nextStatus = String(body.status || '').toUpperCase();
    if (!VALID_WO_STATUSES.includes(nextStatus)) {
      sendJson(res, 400, { error: 'INVALID_STATUS', allowed: VALID_WO_STATUSES });
      return true;
    }
    const existing = await db.queryOne('SELECT * FROM pp_work_orders WHERE id = ?', [id]);
    if (!existing) {
      sendJson(res, 404, { error: 'NOT_FOUND' });
      return true;
    }
    if (
      ['COMPLETED', 'CANCELLED'].includes(existing.status) &&
      ['PLANNED', 'IN_PROGRESS'].includes(nextStatus)
    ) {
      sendJson(res, 409, {
        error: 'USE_REOPEN_ENDPOINT',
        message:
          'COMPLETED or CANCELLED work orders must be reopened via POST /api/pp/work-orders/:id/reopen',
      });
      return true;
    }
    await db.execute('UPDATE pp_work_orders SET status = ? WHERE id = ?', [nextStatus, id]);
    const updated = await db.queryOne('SELECT * FROM pp_work_orders WHERE id = ?', [id]);
    await logAudit(
      db,
      user,
      'STATUS_CHANGE',
      'pp_work_order',
      id,
      `${existing.wo_no}: ${existing.status} -> ${nextStatus}`
    );
    sendJson(res, 200, { item: updated, ...updated });
    return true;
  }

  sendJson(res, 404, { error: 'NOT_FOUND' });
  return true;
}
