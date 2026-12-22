import { hashPassword, logAudit, requireRole, toPublicUser } from '../auth.mjs';
import { getActiveTables } from '../db/schema.mjs';
import {
  getNetworkInfo,
  isUniqueError,
  matchPath,
  parsePositiveInt,
  readJsonBody,
  sanitizeText,
  sendJson,
} from '../http-utils.mjs';
import { recordChanges } from '../services/change-documents.mjs';
import {
  getIntegratorConfig,
  maskApiKey,
  saveIntegratorConfig,
  testIntegratorConnection,
} from '../services/einvoice-integrator.mjs';

const VALID_ROLES = ['ADMIN', 'MM_USER', 'SD_USER', 'FI_USER', 'HR_USER', 'PP_USER', 'VIEWER'];

export async function handleAdminRoutes({
  req,
  res,
  method,
  pathname,
  url,
  db,
  config,
  user,
  port,
}) {
  if (!pathname.startsWith('/api/admin/')) return false;

  // --- Network / Multi-User Discovery (any authenticated user) ---
  if (pathname === '/api/admin/network' && method === 'GET') {
    const effectivePort = Number(port || process.env.PORT || config?.deployment?.port || 4000);
    const info = getNetworkInfo(effectivePort);
    sendJson(res, 200, {
      ...info,
      dbType: db.dbType,
    });
    return true;
  }

  // --- Change Documents (any authenticated user) ---
  if (pathname === '/api/admin/change-documents' && method === 'GET') {
    const objectClass = url?.searchParams?.get('object_class')?.trim() || '';
    const objectId = url?.searchParams?.get('object_id')?.trim() || '';
    const conditions = [];
    const params = [];
    if (objectClass) {
      conditions.push('object_class = ?');
      params.push(objectClass);
    }
    if (objectId) {
      conditions.push('object_id = ?');
      params.push(objectId);
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = await db.queryAll(
      `SELECT id, object_class, object_id, field, old_value, new_value, change_type, user_id, user_name, changed_at
       FROM change_documents ${where} ORDER BY id DESC LIMIT 200`,
      params
    );
    sendJson(res, 200, { items: rows });
    return true;
  }

  // --- e-Fatura Integrator Settings (SU01) ---
  if (pathname === '/api/admin/integrations/einvoice' && method === 'GET') {
    if (!requireRole(user, ['ADMIN'], res)) return true;
    const item = await getIntegratorConfig(db, { maskSecret: true });
    sendJson(res, 200, { item });
    return true;
  }

  if (pathname === '/api/admin/integrations/einvoice' && method === 'PUT') {
    if (!requireRole(user, ['ADMIN'], res)) return true;
    const before = await getIntegratorConfig(db, { maskSecret: true });
    const body = await readJsonBody(req);
    const updated = await saveIntegratorConfig(db, body, user);
    await recordChanges(db, {
      objectClass: 'integration',
      objectId: 'einvoice',
      before,
      after: updated,
      fields: ['provider', 'mode', 'endpoint_url', 'sender_alias', 'environment'],
      changeType: 'U',
      user,
    });
    await logAudit(
      db,
      user,
      'UPDATE',
      'erp_integration',
      'einvoice',
      `${updated.provider} (${updated.mode}/${updated.environment})`
    );
    sendJson(res, 200, { item: updated });
    return true;
  }

  if (pathname === '/api/admin/integrations/einvoice/test' && method === 'POST') {
    if (!requireRole(user, ['ADMIN'], res)) return true;
    const result = await testIntegratorConnection(db, config);
    await logAudit(
      db,
      user,
      'TEST',
      'erp_integration',
      'einvoice',
      `${result.mode} ${result.ok ? 'OK' : 'FAIL'} (${result.status})`
    );
    sendJson(res, 200, result);
    return true;
  }

  // --- Users (SU01) ---
  if (pathname === '/api/admin/users' && method === 'GET') {
    if (!requireRole(user, ['ADMIN'], res)) return true;
    const rows = await db.queryAll(
      `SELECT id, name, email, role, department, must_change_password, password_changed_at, created_at
       FROM users ORDER BY id ASC`
    );
    sendJson(res, 200, { items: rows.map(toPublicUser) });
    return true;
  }

  if (pathname === '/api/admin/users' && method === 'POST') {
    if (!requireRole(user, ['ADMIN'], res)) return true;

    const body = await readJsonBody(req);
    const name = sanitizeText(body.name, 120);
    const email = sanitizeText(body.email, 150).toLowerCase();
    const password = String(body.password || '');
    const role = String(body.role || 'VIEWER').toUpperCase();

    if (!name || !email || !email.includes('@') || password.length < 6) {
      sendJson(res, 400, {
        error: 'VALIDATION_ERROR',
        message: 'Valid name, email, and password (min 6 chars) are required',
      });
      return true;
    }
    if (!VALID_ROLES.includes(role)) {
      sendJson(res, 400, { error: 'INVALID_ROLE', allowed: VALID_ROLES });
      return true;
    }

    const mustChange = body.must_change_password ? 1 : 0;

    try {
      const insert = await db.execute(
        `INSERT INTO users (name, email, password_hash, role, department, must_change_password, failed_attempts, locked_until, password_changed_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, NULL, NULL, ?)`,
        [
          name,
          email,
          hashPassword(password),
          role,
          sanitizeText(body.department || '', 100),
          mustChange,
          new Date().toISOString(),
        ]
      );
      const createdRow = await db.queryOne(
        `SELECT id, name, email, role, department, must_change_password, password_changed_at, created_at
         FROM users WHERE id = ?`,
        [insert.insertId]
      );
      const created = toPublicUser(createdRow);
      await recordChanges(db, {
        objectClass: 'user',
        objectId: insert.insertId,
        after: { ...created, password_hash: '[REDACTED]' },
        fields: ['name', 'email', 'role', 'department', 'password_hash'],
        changeType: 'I',
        user,
      });
      await logAudit(db, user, 'CREATE', 'user', insert.insertId, `${email} (${role})`);
      sendJson(res, 201, { item: created, ...created });
    } catch (err) {
      if (isUniqueError(err)) {
        sendJson(res, 409, { error: 'DUPLICATE_EMAIL', message: 'Email address already exists' });
      } else {
        throw err;
      }
    }
    return true;
  }

  const params = matchPath(pathname, '/api/admin/users/:id');
  if (params && method === 'DELETE') {
    if (!requireRole(user, ['ADMIN'], res)) return true;

    const id = parsePositiveInt(params.id);
    if (!id) {
      sendJson(res, 400, { error: 'INVALID_ID' });
      return true;
    }
    if (id === user.id) {
      sendJson(res, 400, {
        error: 'CANNOT_DELETE_SELF',
        message: 'You cannot delete your own account',
      });
      return true;
    }
    const existing = await db.queryOne(
      'SELECT id, name, email, role, department FROM users WHERE id = ?',
      [id]
    );
    if (!existing) {
      sendJson(res, 404, { error: 'NOT_FOUND' });
      return true;
    }
    if (existing.role === 'ADMIN') {
      const admins = await db.queryOne("SELECT COUNT(*) AS cnt FROM users WHERE role = 'ADMIN'");
      if (Number(admins?.cnt ?? 0) <= 1) {
        sendJson(res, 400, { error: 'CANNOT_DELETE_LAST_ADMIN' });
        return true;
      }
    }
    await db.execute('DELETE FROM users WHERE id = ?', [id]);
    await recordChanges(db, {
      objectClass: 'user',
      objectId: id,
      before: existing,
      fields: ['name', 'email', 'role', 'department'],
      changeType: 'D',
      user,
    });
    await logAudit(db, user, 'DELETE', 'user', id, existing.email);
    sendJson(res, 200, { deleted: true, id });
    return true;
  }

  // --- Audit Logs ---
  if (pathname === '/api/admin/audit-logs' && method === 'GET') {
    if (!requireRole(user, ['ADMIN'], res)) return true;
    const rows = await db.queryAll(
      `SELECT id, user_id, user_name, user_email, action, entity, entity_id, details, created_at
       FROM audit_logs ORDER BY id DESC LIMIT 200`
    );
    sendJson(res, 200, { items: rows });
    return true;
  }

  // --- Full JSON Export ---
  if (pathname === '/api/admin/export' && method === 'GET') {
    if (!requireRole(user, ['ADMIN'], res)) return true;

    const tables = getActiveTables(config);
    const data = {};
    for (const table of tables) {
      if (table === 'users') {
        data[table] = await db.queryAll(
          `SELECT id, name, email, role, department, must_change_password, password_changed_at, created_at
           FROM users ORDER BY id ASC`
        );
      } else if (table === 'fi_accounts' || table === 'mm_storage_locations') {
        data[table] = await db.queryAll(`SELECT * FROM ${table} ORDER BY code ASC`);
      } else if (table === 'number_ranges') {
        data[table] = await db.queryAll(
          'SELECT * FROM number_ranges ORDER BY object ASC, fiscal_year ASC'
        );
      } else if (table === 'mm_stock') {
        data[table] = await db.queryAll(
          'SELECT * FROM mm_stock ORDER BY material_id ASC, storage_location ASC'
        );
      } else if (table === 'erp_integrations') {
        const rows = await db.queryAll('SELECT * FROM erp_integrations ORDER BY key ASC');
        data[table] = rows.map((r) => ({
          ...r,
          api_key: maskApiKey(r.api_key),
          has_api_key: Boolean(r.api_key),
        }));
      } else {
        data[table] = await db.queryAll(`SELECT * FROM ${table} ORDER BY id ASC`);
      }
    }

    await logAudit(db, user, 'EXPORT', 'database', 'all', `Exported ${tables.length} tables`);

    const slug = (config?.company?.slug || 'erp').replace(/[^a-z0-9-_]/gi, '-');
    const stamp = new Date().toISOString().slice(0, 10);
    const payload = JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        company: {
          name: config?.company?.name,
          companyCode: config?.company?.companyCode,
          slug: config?.company?.slug,
        },
        dbType: db.dbType,
        modules: config?.modules || [],
        tables: data,
      },
      null,
      2
    );

    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${slug}-backup-${stamp}.json"`,
      'Cache-Control': 'no-store',
    });
    res.end(payload);
    return true;
  }

  sendJson(res, 404, { error: 'NOT_FOUND' });
  return true;
}
