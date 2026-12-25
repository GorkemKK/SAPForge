export default {
  id: '011_mm_stock_valuation',
  module: 'MM',
  tables: [],
  sql(dialect) {
    const isPg = dialect === 'postgres';
    if (isPg) {
      return `ALTER TABLE mm_materials ADD COLUMN IF NOT EXISTS stock_value_minor BIGINT NOT NULL DEFAULT 0;

UPDATE mm_materials
SET stock_value_minor = CAST(ROUND(stock_qty * unit_price * 100) AS BIGINT)
WHERE stock_qty > 0 AND stock_value_minor = 0;`;
    }
    return `ALTER TABLE mm_materials ADD COLUMN stock_value_minor INTEGER NOT NULL DEFAULT 0;

UPDATE mm_materials
SET stock_value_minor = CAST(ROUND(stock_qty * unit_price * 100) AS INTEGER)
WHERE stock_qty > 0 AND stock_value_minor = 0;`;
  },
};
