export default {
  id: '050_pp',
  module: 'PP',
  tables: ['pp_boms', 'pp_work_orders'],
  sql(dialect) {
    const isPg = dialect === 'postgres';
    const pk = isPg ? 'SERIAL PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
    const num = isPg ? 'DOUBLE PRECISION' : 'REAL';
    return `CREATE TABLE IF NOT EXISTS pp_boms (
  id ${pk},
  code TEXT NOT NULL UNIQUE,
  product_name TEXT NOT NULL,
  version TEXT DEFAULT '1.0',
  components TEXT DEFAULT '[]',
  unit_cost ${num} NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pp_work_orders (
  id ${pk},
  wo_no TEXT NOT NULL UNIQUE,
  bom_id INTEGER,
  product_name TEXT NOT NULL,
  quantity ${num} NOT NULL DEFAULT 1,
  planned_start TEXT DEFAULT '',
  planned_end TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')),
  note TEXT DEFAULT '',
  created_at TEXT NOT NULL
);`;
  },
};
