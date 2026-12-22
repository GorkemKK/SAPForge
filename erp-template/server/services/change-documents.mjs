const SENSITIVE_FIELDS = new Set(['password', 'password_hash', 'secret', 'token']);

function formatVal(field, value) {
  if (value === undefined || value === null) return null;
  if (SENSITIVE_FIELDS.has(field)) return '[REDACTED]';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

export async function recordChanges(
  db,
  { objectClass, objectId, before = null, after = null, fields = [], changeType = 'U', user = null }
) {
  const now = new Date().toISOString();
  const oid = String(objectId);
  const uid = user?.id ?? null;
  const uname = user?.name || 'System';

  if (changeType === 'I') {
    const keys = fields.length > 0 ? fields : Object.keys(after || {});
    for (const field of keys) {
      const nv = formatVal(field, after?.[field]);
      if (nv === null || nv === '') continue;
      await db.execute(
        `INSERT INTO change_documents (object_class, object_id, field, old_value, new_value, change_type, user_id, user_name, changed_at)
         VALUES (?, ?, ?, NULL, ?, 'I', ?, ?, ?)`,
        [objectClass, oid, field, nv, uid, uname, now]
      );
    }
    return;
  }

  if (changeType === 'D') {
    const keys = fields.length > 0 ? fields : Object.keys(before || {});
    for (const field of keys) {
      const ov = formatVal(field, before?.[field]);
      if (ov === null || ov === '') continue;
      await db.execute(
        `INSERT INTO change_documents (object_class, object_id, field, old_value, new_value, change_type, user_id, user_name, changed_at)
         VALUES (?, ?, ?, ?, NULL, 'D', ?, ?, ?)`,
        [objectClass, oid, field, ov, uid, uname, now]
      );
    }
    return;
  }

  // Update ('U')
  const keys =
    fields.length > 0
      ? fields
      : Array.from(new Set([...Object.keys(before || {}), ...Object.keys(after || {})]));

  for (const field of keys) {
    const ov = formatVal(field, before?.[field]);
    const nv = formatVal(field, after?.[field]);
    if (ov === nv) continue;
    await db.execute(
      `INSERT INTO change_documents (object_class, object_id, field, old_value, new_value, change_type, user_id, user_name, changed_at)
       VALUES (?, ?, ?, ?, ?, 'U', ?, ?, ?)`,
      [objectClass, oid, field, ov, nv, uid, uname, now]
    );
  }
}
