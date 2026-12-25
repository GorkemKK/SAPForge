export default {
  id: '032_fi_miro_source',
  module: 'FI',
  tables: [],
  sql(dialect) {
    if (dialect === 'postgres') {
      return `ALTER TABLE fi_documents DROP CONSTRAINT IF EXISTS fi_documents_source_check;
ALTER TABLE fi_documents ADD CONSTRAINT fi_documents_source_check
  CHECK (source IN ('MANUAL', 'SD_INVOICE', 'MM_GOODS_MOVEMENT', 'MM_VENDOR_INVOICE', 'FI_PAYMENT', 'REVERSAL'));`;
    }

    return `CREATE TABLE fi_documents_new (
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
  source TEXT NOT NULL DEFAULT 'MANUAL' CHECK (source IN ('MANUAL', 'SD_INVOICE', 'MM_GOODS_MOVEMENT', 'MM_VENDOR_INVOICE', 'FI_PAYMENT', 'REVERSAL')),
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
