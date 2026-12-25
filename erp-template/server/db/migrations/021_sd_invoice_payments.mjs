export default {
  id: '021_sd_invoice_payments',
  module: 'SD',
  tables: [],
  sql(dialect) {
    if (dialect === 'postgres') {
      return `ALTER TABLE sd_invoices ADD COLUMN IF NOT EXISTS paid_minor BIGINT NOT NULL DEFAULT 0;`;
    }
    return `ALTER TABLE sd_invoices ADD COLUMN paid_minor INTEGER NOT NULL DEFAULT 0;`;
  },
};
