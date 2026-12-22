import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { SapForgeConfig } from '../../../shared/types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveRepoRoot(): string {
  const candidates = [
    path.resolve(__dirname, '../../..'),
    path.resolve(__dirname, '../../../../..'),
    process.cwd(),
    path.resolve(process.cwd(), '../..'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'erp-template', 'server'))) {
      return dir;
    }
  }
  return path.resolve(__dirname, '../../..');
}

export const REPO_ROOT = resolveRepoRoot();

export function getErpServerDir(): string {
  const envDir = process.env.ERP_SERVER_DIR?.trim();
  if (envDir) {
    return path.resolve(envDir);
  }
  return path.join(REPO_ROOT, 'erp-template', 'server');
}

export function isErpBuilt(): boolean {
  return fs.existsSync(path.join(getErpServerDir(), 'public', 'index.html'));
}

interface ErpSchemaModule {
  generateSqlDdl: (config: SapForgeConfig, dialect: 'sqlite' | 'postgres') => string;
  getActiveTables: (config: SapForgeConfig) => string[];
}

const schemaCache = new Map<string, ErpSchemaModule>();

export async function loadErpSchemaModule(): Promise<ErpSchemaModule> {
  const schemaPath = path.join(getErpServerDir(), 'db', 'schema.mjs');
  if (!fs.existsSync(schemaPath)) {
    throw new Error(`ERP schema modülü bulunamadı: ${schemaPath}`);
  }
  const url = pathToFileURL(schemaPath).href;
  const cached = schemaCache.get(url);
  if (cached) return cached;

  const mod = (await import(url)) as Partial<ErpSchemaModule>;
  if (typeof mod.generateSqlDdl !== 'function' || typeof mod.getActiveTables !== 'function') {
    throw new Error(
      'ERP schema.mjs geçerli generateSqlDdl / getActiveTables dışa aktarımlarına sahip değil.'
    );
  }
  const validated: ErpSchemaModule = {
    generateSqlDdl: mod.generateSqlDdl,
    getActiveTables: mod.getActiveTables,
  };
  schemaCache.set(url, validated);
  return validated;
}

export async function generateSchemaSql(config: SapForgeConfig): Promise<string> {
  const schema = await loadErpSchemaModule();
  return schema.generateSqlDdl(config, config.deployment.dbType);
}

export async function getActiveTableList(config: SapForgeConfig): Promise<string[]> {
  const schema = await loadErpSchemaModule();
  return schema.getActiveTables(config);
}
