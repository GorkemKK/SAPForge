export default {
  id: '031_fi_payments',
  module: 'FI',
  tables: ['fi_payments'],
  sql(dialect) {
    const isPg = dialect === 'postgres';
    const pk = isPg ? 'SERIAL PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
    const minor = isPg ? 'BIGINT' : 'INTEGER';

    const createPayments = `CREATE TABLE IF NOT EXISTS fi_payments (
  id ${pk},
  payment_no TEXT NOT NULL UNIQUE,
  direction TEXT NOT NULL CHECK (direction IN ('INCOMING', 'OUTGOING')),
  invoice_id INTEGER NULL,
  invoice_no TEXT DEFAULT '',
  partner_type TEXT NOT NULL CHECK (partner_type IN ('CUSTOMER', 'VENDOR')),
  partner_id INTEGER NULL,
  partner_name TEXT DEFAULT '',
  payment_date TEXT NOT NULL,
  payment_account TEXT NOT NULL CHECK (payment_account IN ('100', '102')),
  amount_minor ${minor} NOT NULL,
  currency TEXT DEFAULT 'TRY',
  reference TEXT DEFAULT '',
  note TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'POSTED' CHECK (status IN ('POSTED', 'REVERSED')),
  fi_document_id INTEGER NULL,
  reversal_fi_document_id INTEGER NULL,
  reversed_at TEXT NULL,
  reverse_reason TEXT DEFAULT '',
  created_by TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_fi_payments_dir_inv ON fi_payments (direction, invoice_id);
CREATE INDEX IF NOT EXISTS idx_fi_payments_date ON fi_payments (payment_date);`;

    if (isPg) {
      return `${createPayments}

ALTER TABLE fi_documents DROP CONSTRAINT IF EXISTS fi_documents_doc_type_check;
ALTER TABLE fi_documents ADD CONSTRAINT fi_documents_doc_type_check
  CHECK (doc_type IN ('SA', 'DR', 'KR', 'WE', 'WA', 'RV', 'DZ', 'KZ'));

ALTER TABLE fi_documents DROP CONSTRAINT IF EXISTS fi_documents_source_check;
ALTER TABLE fi_documents ADD CONSTRAINT fi_documents_source_check
  CHECK (source IN ('MANUAL', 'SD_INVOICE', 'MM_GOODS_MOVEMENT', 'FI_PAYMENT', 'REVERSAL'));`;
    }

    return `${createPayments}

CREATE TABLE fi_documents_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  doc_no TEXT NOT NULL UNIQUE,
  fiscal_year INTEGER NOT NULL,
  period INTEGER NOT NULL,
  doc_type TEXT NOT NULL CHECK (doc_type IN ('SA', 'DR', 'KR', 'WE', 'WA', 'RV', 'DZ', 'KZ')),
  posting_date TEXT NOT NULL,
  document_date TEXT NOT NULL,
  reference TEXT DEFAULT '',
  header_text TEXT DEFAULT '',
  currency TEXT DEFAULT 'TRY',
  source TEXT NOT NULL DEFAULT 'MANUAL' CHECK (source IN ('MANUAL', 'SD_INVOICE', 'MM_GOODS_MOVEMENT', 'FI_PAYMENT', 'REVERSAL')),
  source_id TEXT NULL,
  reversal_of INTEGER NULL,
  reversed_by INTEGER NULL,
  created_by TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

INSERT INTO fi_documents_new (
  id, doc_no, fiscal_year, period, doc_type, posting_date, document_date,
  reference, header_text, currency, source, source_id, reversal_of, reversed_by, created_by, created_at
)
SELECT
  id, doc_no, fiscal_year, period, doc_type, posting_date, document_date,
  reference, header_text, currency, source, source_id, reversal_of, reversed_by, created_by, created_at
FROM fi_documents;

DROP TABLE fi_documents;
ALTER TABLE fi_documents_new RENAME TO fi_documents;

CREATE INDEX IF NOT EXISTS idx_fi_documents_posting_date ON fi_documents (posting_date);
CREATE INDEX IF NOT EXISTS idx_fi_documents_fiscal_year ON fi_documents (fiscal_year);`;
  },
};
