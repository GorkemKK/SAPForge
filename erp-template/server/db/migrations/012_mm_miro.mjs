export default {
  id: '012_mm_miro',
  module: 'MM',
  tables: ['mm_vendor_invoices', 'mm_vendor_invoice_items'],
  sql(dialect) {
    const isPg = dialect === 'postgres';
    const pk = isPg ? 'SERIAL PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
    const num = isPg ? 'DOUBLE PRECISION' : 'REAL';
    const minor = isPg ? 'BIGINT' : 'INTEGER';

    const alterDocs = isPg
      ? `ALTER TABLE mm_material_documents ADD COLUMN IF NOT EXISTS gr_clearing_account TEXT NULL;
ALTER TABLE mm_material_document_items ADD COLUMN IF NOT EXISTS invoiced_qty ${num} NOT NULL DEFAULT 0;
ALTER TABLE mm_material_document_items ADD COLUMN IF NOT EXISTS invoiced_gr_minor ${minor} NOT NULL DEFAULT 0;`
      : `ALTER TABLE mm_material_documents ADD COLUMN gr_clearing_account TEXT NULL;
ALTER TABLE mm_material_document_items ADD COLUMN invoiced_qty ${num} NOT NULL DEFAULT 0;
ALTER TABLE mm_material_document_items ADD COLUMN invoiced_gr_minor ${minor} NOT NULL DEFAULT 0;`;

    return `${alterDocs}

CREATE TABLE IF NOT EXISTS mm_vendor_invoices (
  id ${pk},
  invoice_no TEXT NOT NULL UNIQUE,
  vendor_invoice_no TEXT NOT NULL,
  vendor_id INTEGER NULL,
  vendor_name TEXT DEFAULT '',
  po_id INTEGER NULL,
  invoice_date TEXT NOT NULL,
  currency TEXT DEFAULT 'TRY',
  subtotal_minor ${minor} NOT NULL DEFAULT 0,
  vat_rate ${num} NOT NULL DEFAULT 0,
  vat_minor ${minor} NOT NULL DEFAULT 0,
  total_minor ${minor} NOT NULL DEFAULT 0,
  paid_minor ${minor} NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'POSTED' CHECK (status IN ('POSTED', 'CANCELLED')),
  fi_document_id INTEGER NULL,
  reversal_fi_document_id INTEGER NULL,
  cancelled_at TEXT NULL,
  cancel_reason TEXT DEFAULT '',
  created_by TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS mm_vendor_invoice_items (
  id ${pk},
  vendor_invoice_id INTEGER NOT NULL,
  line_no INTEGER NOT NULL,
  mat_doc_id INTEGER NOT NULL,
  mat_doc_item_id INTEGER NOT NULL,
  material_id INTEGER NOT NULL,
  quantity ${num} NOT NULL,
  gr_amount_minor ${minor} NOT NULL DEFAULT 0,
  invoice_amount_minor ${minor} NOT NULL DEFAULT 0,
  price_variance_minor ${minor} NOT NULL DEFAULT 0,
  stock_adj_minor ${minor} NOT NULL DEFAULT 0,
  pnl_adj_minor ${minor} NOT NULL DEFAULT 0,
  vat_minor ${minor} NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_mm_vendor_invoices_vendor ON mm_vendor_invoices (vendor_id, status);
CREATE INDEX IF NOT EXISTS idx_mm_vendor_invoice_items_inv ON mm_vendor_invoice_items (vendor_invoice_id);
CREATE INDEX IF NOT EXISTS idx_mm_vendor_invoice_items_gr ON mm_vendor_invoice_items (mat_doc_item_id);`;
  },
};
