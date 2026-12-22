export default {
  id: '004_change_documents',
  module: null,
  tables: ['change_documents'],
  sql(dialect) {
    const isPg = dialect === 'postgres';
    const pk = isPg ? 'SERIAL PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
    return `CREATE TABLE IF NOT EXISTS change_documents (
  id ${pk},
  object_class TEXT NOT NULL,
  object_id TEXT NOT NULL,
  field TEXT NOT NULL,
  old_value TEXT NULL,
  new_value TEXT NULL,
  change_type TEXT NOT NULL CHECK (change_type IN ('I', 'U', 'D')),
  user_id INTEGER NULL,
  user_name TEXT DEFAULT '',
  changed_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_change_docs_object ON change_documents (object_class, object_id);`;
  },
};
