export default {
  id: '005_integrations',
  module: null,
  tables: ['erp_integrations', 'einvoice_transmissions'],
  sql(dialect) {
    const isPg = dialect === 'postgres';
    const pk = isPg ? 'SERIAL PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
    return `CREATE TABLE IF NOT EXISTS erp_integrations (
  key TEXT PRIMARY KEY,
  provider TEXT NOT NULL DEFAULT 'DRY_RUN',
  mode TEXT NOT NULL DEFAULT 'DRY_RUN' CHECK (mode IN ('DRY_RUN', 'WEBHOOK')),
  endpoint_url TEXT DEFAULT '',
  api_key TEXT DEFAULT '',
  sender_alias TEXT DEFAULT '',
  environment TEXT NOT NULL DEFAULT 'TEST' CHECK (environment IN ('TEST', 'PROD')),
  updated_by TEXT DEFAULT '',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS einvoice_transmissions (
  id ${pk},
  invoice_id INTEGER NOT NULL,
  invoice_no TEXT NOT NULL,
  uuid TEXT DEFAULT '',
  provider TEXT NOT NULL,
  mode TEXT NOT NULL,
  status TEXT NOT NULL,
  request_id TEXT DEFAULT '',
  response_code INTEGER NULL,
  response_message TEXT DEFAULT '',
  created_by TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_einvoice_transmissions_invoice ON einvoice_transmissions (invoice_id);`;
  },
};
