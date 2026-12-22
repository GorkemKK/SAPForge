export default {
  id: '010_mm',
  module: 'MM',
  tables: [
    'mm_materials',
    'mm_storage_locations',
    'mm_stock',
    'mm_material_documents',
    'mm_material_document_items',
    'mm_vendors',
    'mm_purchase_orders',
  ],
  sql(dialect) {
    const isPg = dialect === 'postgres';
    const pk = isPg ? 'SERIAL PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
    const num = isPg ? 'DOUBLE PRECISION' : 'REAL';
    const minor = isPg ? 'BIGINT' : 'INTEGER';
    return `CREATE TABLE IF NOT EXISTS mm_materials (
  id ${pk},
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT DEFAULT 'Genel',
  unit TEXT DEFAULT 'ADET',
  stock_qty ${num} NOT NULL DEFAULT 0,
  min_stock ${num} NOT NULL DEFAULT 0,
  unit_price ${num} NOT NULL DEFAULT 0,
  warehouse TEXT DEFAULT '0001',
  custom_fields TEXT DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mm_storage_locations (
  code TEXT PRIMARY KEY,
  name_tr TEXT NOT NULL,
  name_en TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mm_stock (
  material_id INTEGER NOT NULL,
  storage_location TEXT NOT NULL,
  quantity ${num} NOT NULL DEFAULT 0,
  PRIMARY KEY (material_id, storage_location)
);

CREATE TABLE IF NOT EXISTS mm_material_documents (
  id ${pk},
  mat_doc_no TEXT NOT NULL UNIQUE,
  fiscal_year INTEGER NOT NULL,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('101','102','201','202','261','262','311','312','551','552','561','562','601','602')),
  posting_date TEXT NOT NULL,
  reference TEXT DEFAULT '',
  header_text TEXT DEFAULT '',
  fi_document_id INTEGER NULL,
  cancels INTEGER NULL,
  cancelled_by INTEGER NULL,
  created_by TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mm_material_document_items (
  id ${pk},
  document_id INTEGER NOT NULL,
  line_no INTEGER NOT NULL,
  material_id INTEGER NOT NULL,
  quantity ${num} NOT NULL,
  unit TEXT DEFAULT 'ADET',
  storage_location TEXT NOT NULL,
  to_storage_location TEXT NULL,
  amount_minor ${minor} NOT NULL DEFAULT 0,
  po_id INTEGER NULL,
  cost_center TEXT NULL,
  order_ref TEXT NULL
);

CREATE TABLE IF NOT EXISTS mm_vendors (
  id ${pk},
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  contact_name TEXT DEFAULT '',
  email TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  tax_id TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mm_purchase_orders (
  id ${pk},
  po_no TEXT NOT NULL UNIQUE,
  vendor_id INTEGER,
  vendor_name TEXT DEFAULT '',
  material_id INTEGER,
  material_name TEXT DEFAULT '',
  quantity ${num} NOT NULL DEFAULT 1,
  unit_price ${num} NOT NULL DEFAULT 0,
  total_amount ${num} NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'ORDERED', 'RECEIVED', 'CANCELLED')),
  receipt_mat_doc_id INTEGER NULL,
  order_date TEXT NOT NULL,
  note TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_mm_mat_doc_items_doc ON mm_material_document_items (document_id);
CREATE INDEX IF NOT EXISTS idx_mm_mat_doc_items_mat ON mm_material_document_items (material_id);`;
  },
};
