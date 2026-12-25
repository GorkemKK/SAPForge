import m001Core from './migrations/001_core.mjs';
import m002NumberRanges from './migrations/002_number_ranges.mjs';
import m003AuthHardening from './migrations/003_auth_hardening.mjs';
import m004ChangeDocuments from './migrations/004_change_documents.mjs';
import m005Integrations from './migrations/005_integrations.mjs';
import m010Mm from './migrations/010_mm.mjs';
import m011MmStockValuation from './migrations/011_mm_stock_valuation.mjs';
import m012MmMiro from './migrations/012_mm_miro.mjs';
import m020Sd from './migrations/020_sd.mjs';
import m021SdInvoicePayments from './migrations/021_sd_invoice_payments.mjs';
import m030FiLedger from './migrations/030_fi_ledger.mjs';
import m031FiPayments from './migrations/031_fi_payments.mjs';
import m032FiMiroSource from './migrations/032_fi_miro_source.mjs';
import m033MmFiGrBackfill from './migrations/033_mm_fi_gr_backfill.mjs';
import m040Hr from './migrations/040_hr.mjs';
import m050Pp from './migrations/050_pp.mjs';

export const MIGRATIONS = [
  m001Core,
  m002NumberRanges,
  m003AuthHardening,
  m004ChangeDocuments,
  m005Integrations,
  m010Mm,
  m011MmStockValuation,
  m012MmMiro,
  m020Sd,
  m021SdInvoicePayments,
  m030FiLedger,
  m031FiPayments,
  m032FiMiroSource,
  m033MmFiGrBackfill,
  m040Hr,
  m050Pp,
];

function isMigrationEnabled(migration, modulesSet) {
  if (Array.isArray(migration.modules)) {
    return migration.modules.every((m) => modulesSet.has(m));
  }
  return migration.module === null || modulesSet.has(migration.module);
}

export function getActiveTables(config) {
  const modulesSet = new Set(Array.isArray(config?.modules) ? config.modules : []);
  const tables = [];
  for (const migration of MIGRATIONS) {
    if (isMigrationEnabled(migration, modulesSet) && Array.isArray(migration.tables)) {
      tables.push(...migration.tables);
    }
  }
  return tables;
}

export function generateSqlDdl(config, dialect = 'sqlite') {
  const safeDialect = dialect === 'postgres' ? 'postgres' : 'sqlite';
  const modules = Array.isArray(config?.modules) ? config.modules : [];
  const modulesSet = new Set(modules);

  const chunks = [
    `-- SAPForge Generated ERP Schema (${safeDialect.toUpperCase()})
-- Company: ${config?.company?.name || 'ERP'} (${config?.company?.companyCode || '1000'})
-- Active Modules: ${modules.join(', ') || 'CORE ONLY'}`,
  ];

  for (const migration of MIGRATIONS) {
    if (isMigrationEnabled(migration, modulesSet)) {
      chunks.push(`-- Migration: ${migration.id}\n${migration.sql(safeDialect)}`);
    }
  }

  return chunks.join('\n\n') + '\n';
}

export async function ensureSchema(db, config) {
  const modulesSet = new Set(Array.isArray(config?.modules) ? config.modules : []);

  await db.execRaw(`CREATE TABLE IF NOT EXISTS schema_migrations (
  id TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
);`);

  const appliedRows = await db.queryAll('SELECT id FROM schema_migrations');
  const applied = new Set(appliedRows.map((r) => r.id));

  for (const migration of MIGRATIONS) {
    if (!isMigrationEnabled(migration, modulesSet)) continue;
    if (applied.has(migration.id)) continue;

    await db.transaction(async (tx) => {
      await tx.execRaw(migration.sql(db.dbType));
      await tx.execute(
        'INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?) ON CONFLICT (id) DO NOTHING',
        [migration.id, new Date().toISOString()]
      );
    });
  }
}
