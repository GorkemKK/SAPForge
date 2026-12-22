import { logAudit, requireRole } from '../auth.mjs';
import {
  isUniqueError,
  matchPath,
  parsePositiveInt,
  readJsonBody,
  requireModule,
  round2,
  sanitizeText,
  sendJson,
  todayIsoDate,
  toNumber,
} from '../http-utils.mjs';
import { recordChanges } from '../services/change-documents.mjs';
import { nextNumber } from '../services/number-range.mjs';

const VALID_LEAVE_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'];

const EMPLOYEE_CHANGE_FIELDS = [
  'emp_no',
  'full_name',
  'email',
  'department',
  'position',
  'salary',
  'start_date',
  'status',
];

export async function handleHrRoutes({ req, res, method, pathname, db, config, user }) {
  if (!pathname.startsWith('/api/hr/')) return false;
  if (!requireModule(config, 'HR', res)) return true;
  if (method !== 'GET' && !requireRole(user, ['ADMIN', 'HR_USER'], res)) return true;

  // --- Employees (PA30) ---
  if (pathname === '/api/hr/employees' && method === 'GET') {
    const rows = await db.queryAll('SELECT * FROM hr_employees ORDER BY id DESC');
    sendJson(res, 200, { items: rows });
    return true;
  }

  if (pathname === '/api/hr/employees' && method === 'POST') {
    const body = await readJsonBody(req);
    const fullName = sanitizeText(body.full_name, 150);
    if (!fullName) {
      sendJson(res, 400, { error: 'VALIDATION_ERROR', message: 'full_name is required' });
      return true;
    }
    const empNo = body.emp_no
      ? sanitizeText(body.emp_no, 40).toUpperCase()
      : await nextNumber(db, 'EMP', 0);

    try {
      const insert = await db.execute(
        `INSERT INTO hr_employees (emp_no, full_name, email, department, position, salary, start_date, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          empNo,
          fullName,
          sanitizeText(body.email || '', 150),
          sanitizeText(body.department || '', 100),
          sanitizeText(body.position || '', 100),
          Math.max(0, round2(toNumber(body.salary, 0))),
          sanitizeText(body.start_date || todayIsoDate(), 30),
          sanitizeText(body.status || 'ACTIVE', 30).toUpperCase(),
          new Date().toISOString(),
        ]
      );
      const created = await db.queryOne('SELECT * FROM hr_employees WHERE id = ?', [
        insert.insertId,
      ]);
      await recordChanges(db, {
        objectClass: 'employee',
        objectId: insert.insertId,
        after: created,
        fields: EMPLOYEE_CHANGE_FIELDS,
        changeType: 'I',
        user,
      });
      await logAudit(db, user, 'CREATE', 'hr_employee', insert.insertId, `${empNo} - ${fullName}`);
      sendJson(res, 201, { item: created, ...created });
    } catch (err) {
      if (isUniqueError(err)) {
        sendJson(res, 409, {
          error: 'DUPLICATE_EMP_NO',
          message: 'Employee number already exists',
        });
      } else {
        throw err;
      }
    }
    return true;
  }

  let params = matchPath(pathname, '/api/hr/employees/:id');
  if (params && method === 'PUT') {
    const id = parsePositiveInt(params.id);
    if (!id) {
      sendJson(res, 400, { error: 'INVALID_ID' });
      return true;
    }
    const existing = await db.queryOne('SELECT * FROM hr_employees WHERE id = ?', [id]);
    if (!existing) {
      sendJson(res, 404, { error: 'NOT_FOUND' });
      return true;
    }
    const body = await readJsonBody(req);
    const empNo = sanitizeText(body.emp_no ?? existing.emp_no, 40).toUpperCase();
    const fullName = sanitizeText(body.full_name ?? existing.full_name, 150);

    try {
      await db.execute(
        `UPDATE hr_employees
         SET emp_no = ?, full_name = ?, email = ?, department = ?, position = ?, salary = ?, start_date = ?, status = ?
         WHERE id = ?`,
        [
          empNo,
          fullName,
          sanitizeText(body.email ?? existing.email, 150),
          sanitizeText(body.department ?? existing.department, 100),
          sanitizeText(body.position ?? existing.position, 100),
          Math.max(0, round2(toNumber(body.salary ?? existing.salary, 0))),
          sanitizeText(body.start_date ?? existing.start_date, 30),
          sanitizeText(body.status ?? existing.status, 30).toUpperCase(),
          id,
        ]
      );
      const updated = await db.queryOne('SELECT * FROM hr_employees WHERE id = ?', [id]);
      await recordChanges(db, {
        objectClass: 'employee',
        objectId: id,
        before: existing,
        after: updated,
        fields: EMPLOYEE_CHANGE_FIELDS,
        changeType: 'U',
        user,
      });
      await logAudit(db, user, 'UPDATE', 'hr_employee', id, `${empNo} - ${fullName}`);
      sendJson(res, 200, { item: updated, ...updated });
    } catch (err) {
      if (isUniqueError(err)) {
        sendJson(res, 409, {
          error: 'DUPLICATE_EMP_NO',
          message: 'Employee number already exists',
        });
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
    const existing = await db.queryOne('SELECT * FROM hr_employees WHERE id = ?', [id]);
    if (!existing) {
      sendJson(res, 404, { error: 'NOT_FOUND' });
      return true;
    }
    await db.execute('DELETE FROM hr_employees WHERE id = ?', [id]);
    await recordChanges(db, {
      objectClass: 'employee',
      objectId: id,
      before: existing,
      fields: ['emp_no', 'full_name'],
      changeType: 'D',
      user,
    });
    await logAudit(
      db,
      user,
      'DELETE',
      'hr_employee',
      id,
      `${existing.emp_no} - ${existing.full_name}`
    );
    sendJson(res, 200, { deleted: true, id });
    return true;
  }

  // --- Leaves ---
  if (pathname === '/api/hr/leaves' && method === 'GET') {
    const rows = await db.queryAll('SELECT * FROM hr_leaves ORDER BY id DESC');
    sendJson(res, 200, { items: rows });
    return true;
  }

  if (pathname === '/api/hr/leaves' && method === 'POST') {
    const body = await readJsonBody(req);
    const employeeId = parsePositiveInt(body.employee_id);
    const startDate = sanitizeText(body.start_date || todayIsoDate(), 30);
    const endDate = sanitizeText(body.end_date || startDate, 30);

    if (!employeeId) {
      sendJson(res, 400, { error: 'VALIDATION_ERROR', message: 'employee_id is required' });
      return true;
    }
    const emp = await db.queryOne('SELECT id, full_name FROM hr_employees WHERE id = ?', [
      employeeId,
    ]);
    if (!emp) {
      sendJson(res, 404, { error: 'EMPLOYEE_NOT_FOUND' });
      return true;
    }

    let days = toNumber(body.days, 0);
    if (days <= 0) {
      const s = Date.parse(startDate);
      const e = Date.parse(endDate);
      days =
        Number.isFinite(s) && Number.isFinite(e) && e >= s
          ? Math.max(1, Math.round((e - s) / 86400000) + 1)
          : 1;
    }

    const insert = await db.execute(
      `INSERT INTO hr_leaves (employee_id, employee_name, leave_type, start_date, end_date, days, reason, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING', ?)`,
      [
        emp.id,
        emp.full_name,
        sanitizeText(body.leave_type || 'ANNUAL', 40).toUpperCase(),
        startDate,
        endDate,
        days,
        sanitizeText(body.reason || '', 300),
        new Date().toISOString(),
      ]
    );
    const created = await db.queryOne('SELECT * FROM hr_leaves WHERE id = ?', [insert.insertId]);
    await logAudit(db, user, 'CREATE', 'hr_leave', insert.insertId, `${emp.full_name} (${days}d)`);
    sendJson(res, 201, { item: created, ...created });
    return true;
  }

  params = matchPath(pathname, '/api/hr/leaves/:id/status');
  if (params && method === 'PATCH') {
    const id = parsePositiveInt(params.id);
    if (!id) {
      sendJson(res, 400, { error: 'INVALID_ID' });
      return true;
    }
    const body = await readJsonBody(req);
    const nextStatus = String(body.status || '').toUpperCase();
    if (!VALID_LEAVE_STATUSES.includes(nextStatus)) {
      sendJson(res, 400, { error: 'INVALID_STATUS', allowed: VALID_LEAVE_STATUSES });
      return true;
    }
    const existing = await db.queryOne('SELECT * FROM hr_leaves WHERE id = ?', [id]);
    if (!existing) {
      sendJson(res, 404, { error: 'NOT_FOUND' });
      return true;
    }
    const reason = sanitizeText(body.reason || '', 250);
    await db.execute('UPDATE hr_leaves SET status = ? WHERE id = ?', [nextStatus, id]);
    const updated = await db.queryOne('SELECT * FROM hr_leaves WHERE id = ?', [id]);
    await recordChanges(db, {
      objectClass: 'leave',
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
      'STATUS_CHANGE',
      'hr_leave',
      id,
      `${existing.employee_name}: ${existing.status} -> ${nextStatus}${reason ? ` (${reason})` : ''}`
    );
    sendJson(res, 200, { item: updated, ...updated });
    return true;
  }

  sendJson(res, 404, { error: 'NOT_FOUND' });
  return true;
}
