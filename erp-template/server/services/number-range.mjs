function deriveInvoiceSeries(companySlug) {
  const cleaned = String(companySlug || 'ERP')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase();
  return (cleaned + 'XXX').slice(0, 3);
}

const RANGE_DEFS = {
  FI_DOC: (fy) => ({ fiscalYear: fy, prefix: '01', width: 8 }),
  MAT_DOC: (fy) => ({ fiscalYear: fy, prefix: '49', width: 8 }),
  PO: () => ({ fiscalYear: 0, prefix: '45', width: 8 }),
  SO: () => ({ fiscalYear: 0, prefix: '10', width: 8 }),
  WO: () => ({ fiscalYear: 0, prefix: '100', width: 5 }),
  EMP: () => ({ fiscalYear: 0, prefix: 'P', width: 5 }),
  PAYMENT: (fy) => ({ fiscalYear: fy, prefix: '14', width: 8 }),
  VENDOR_INVOICE: (fy) => ({ fiscalYear: fy, prefix: '51', width: 8 }),
  INVOICE: (fy, companySlug) => ({
    fiscalYear: fy,
    prefix: `${deriveInvoiceSeries(companySlug)}${fy}`,
    width: 9,
  }),
};

/**
 * Atomically reserves and returns the next formatted document number.
 * Must work cleanly both standalone and inside an active transaction.
 */
export async function nextNumber(db, object, fiscalYear = new Date().getFullYear(), companySlug) {
  const builder = RANGE_DEFS[object];
  if (!builder) {
    throw new Error(`Unknown number range object: ${object}`);
  }
  const fy = Number.isInteger(Number(fiscalYear)) ? Number(fiscalYear) : new Date().getFullYear();
  const def = builder(fy, companySlug);

  await db.execute(
    `INSERT INTO number_ranges (object, fiscal_year, prefix, next_value, width)
     VALUES (?, ?, ?, 1, ?)
     ON CONFLICT (object, fiscal_year) DO NOTHING`,
    [object, def.fiscalYear, def.prefix, def.width]
  );

  // Use queryOne because UPDATE ... RETURNING returns the updated row in both SQLite (3.35+) & Postgres
  const row = await db.queryOne(
    `UPDATE number_ranges
     SET next_value = next_value + 1
     WHERE object = ? AND fiscal_year = ?
     RETURNING next_value, prefix, width`,
    [object, def.fiscalYear]
  );

  if (!row) {
    throw new Error(`Failed to allocate number range for ${object}/${def.fiscalYear}`);
  }

  const allocated = Number(row.next_value) - 1;
  const prefix = String(row.prefix);
  const width = Number(row.width);
  return `${prefix}${String(allocated).padStart(width, '0')}`;
}
