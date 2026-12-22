export default {
  id: '020_sd',
  module: 'SD',
  tables: ['sd_customers', 'sd_orders', 'sd_invoices'],
  sql(dialect) {
    const isPg = dialect === 'postgres';
    const pk = isPg ? 'SERIAL PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
    const num = isPg ? 'DOUBLE PRECISION' : 'REAL';
    return `CREATE TABLE IF NOT EXISTS sd_customers (
  id ${pk},
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  contact_name TEXT DEFAULT '',
  email TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  tax_id TEXT DEFAULT '',
  address TEXT DEFAULT '',
  custom_fields TEXT DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sd_orders (
  id ${pk},
  order_no TEXT NOT NULL UNIQUE,
  customer_id INTEGER,
  customer_name TEXT DEFAULT '',
  items_json TEXT DEFAULT '[]',
  subtotal ${num} NOT NULL DEFAULT 0,
  vat_rate ${num} NOT NULL DEFAULT 20,
  vat_amount ${num} NOT NULL DEFAULT 0,
  total_amount ${num} NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'CONFIRMED', 'SHIPPED', 'INVOICED', 'CANCELLED')),
  delivery_mat_doc_id INTEGER NULL,
  order_date TEXT NOT NULL,
  note TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sd_invoices (
  id ${pk},
  invoice_no TEXT NOT NULL UNIQUE,
  uuid TEXT,
  order_id INTEGER,
  order_no TEXT DEFAULT '',
  customer_id INTEGER,
  customer_name TEXT DEFAULT '',
  customer_tax_id TEXT DEFAULT '',
  customer_address TEXT DEFAULT '',
  items_json TEXT DEFAULT '[]',
  subtotal ${num} NOT NULL DEFAULT 0,
  vat_rate ${num} NOT NULL DEFAULT 20,
  vat_amount ${num} NOT NULL DEFAULT 0,
  total_amount ${num} NOT NULL DEFAULT 0,
  currency TEXT DEFAULT 'TRY',
  issue_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ISSUED' CHECK (status IN ('ISSUED', 'CANCELLED')),
  fi_document_id INTEGER NULL,
  reversal_fi_document_id INTEGER NULL,
  einvoice_status TEXT NOT NULL DEFAULT 'DRAFT',
  einvoice_sent_at TEXT NULL,
  cancelled_at TEXT NULL,
  cancel_reason TEXT DEFAULT '',
  created_at TEXT NOT NULL
);`;
  },
};
