export default {
  id: '030_fi_ledger',
  module: 'FI',
  tables: ['fi_accounts', 'fi_documents', 'fi_lines'],
  sql(dialect) {
    const isPg = dialect === 'postgres';
    const pk = isPg ? 'SERIAL PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
    const minor = isPg ? 'BIGINT' : 'INTEGER';
    return `CREATE TABLE IF NOT EXISTS fi_accounts (
  code TEXT PRIMARY KEY,
  name_tr TEXT NOT NULL,
  name_en TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE')),
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS fi_documents (
  id ${pk},
  doc_no TEXT NOT NULL UNIQUE,
  fiscal_year INTEGER NOT NULL,
  period INTEGER NOT NULL,
  doc_type TEXT NOT NULL CHECK (doc_type IN ('SA', 'DR', 'KR', 'WE', 'WA', 'RV')),
  posting_date TEXT NOT NULL,
  document_date TEXT NOT NULL,
  reference TEXT DEFAULT '',
  header_text TEXT DEFAULT '',
  currency TEXT DEFAULT 'TRY',
  source TEXT NOT NULL DEFAULT 'MANUAL' CHECK (source IN ('MANUAL', 'SD_INVOICE', 'MM_GOODS_MOVEMENT', 'REVERSAL')),
  source_id TEXT NULL,
  reversal_of INTEGER NULL,
  reversed_by INTEGER NULL,
  created_by TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS fi_lines (
  id ${pk},
  document_id INTEGER NOT NULL,
  line_no INTEGER NOT NULL,
  account_code TEXT NOT NULL,
  debit_minor ${minor} NOT NULL DEFAULT 0,
  credit_minor ${minor} NOT NULL DEFAULT 0,
  partner_type TEXT NULL CHECK (partner_type IS NULL OR partner_type IN ('CUSTOMER', 'VENDOR')),
  partner_id INTEGER NULL,
  text TEXT DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_fi_documents_posting_date ON fi_documents (posting_date);
CREATE INDEX IF NOT EXISTS idx_fi_documents_fiscal_year ON fi_documents (fiscal_year);
CREATE INDEX IF NOT EXISTS idx_fi_lines_document_id ON fi_lines (document_id);
CREATE INDEX IF NOT EXISTS idx_fi_lines_account_code ON fi_lines (account_code);`;
  },
};
