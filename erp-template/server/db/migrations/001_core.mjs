export default {
  id: '001_core',
  module: null,
  tables: ['users', 'audit_logs'],
  sql(dialect) {
    const isPg = dialect === 'postgres';
    const pk = isPg ? 'SERIAL PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
    return `CREATE TABLE IF NOT EXISTS users (
  id ${pk},
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'VIEWER',
  department TEXT DEFAULT '',
  must_change_password INTEGER NOT NULL DEFAULT 0,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT NULL,
  password_changed_at TEXT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id ${pk},
  user_id INTEGER,
  user_name TEXT,
  user_email TEXT,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT,
  details TEXT DEFAULT '',
  created_at TEXT NOT NULL
);`;
  },
};
