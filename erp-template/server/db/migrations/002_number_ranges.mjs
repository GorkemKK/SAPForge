export default {
  id: '002_number_ranges',
  module: null,
  tables: ['number_ranges'],
  sql() {
    return `CREATE TABLE IF NOT EXISTS number_ranges (
  object TEXT NOT NULL,
  fiscal_year INTEGER NOT NULL,
  prefix TEXT NOT NULL,
  next_value INTEGER NOT NULL DEFAULT 1,
  width INTEGER NOT NULL DEFAULT 8,
  PRIMARY KEY (object, fiscal_year)
);`;
  },
};
