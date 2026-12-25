import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDbAdapter } from '../db/adapter.mjs';

const SCHEMA_RE = /^[a-z_][a-z0-9_]*$/i;

export function isPostgresTest() {
  return (process.env.DB_TYPE || '').toLowerCase() === 'postgres';
}

function removeDirSafe(dir) {
  if (!dir) return;
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}

export async function createIsolatedPgSchema() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('PostgreSQL test selected but DATABASE_URL environment variable is not set.');
  }

  const pgModule = await import('pg');
  const pgDefault = pgModule.default || pgModule;
  const Client = pgDefault.Client || pgModule.Client;

  const schema = `sf_test_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  if (!SCHEMA_RE.test(schema)) {
    throw new Error(`Generated invalid schema name: "${schema}"`);
  }

  const client = new Client({ connectionString });
  await client.connect();
  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
  } finally {
    await client.end();
  }

  return {
    schema,
    drop: async () => {
      const dropClient = new Client({ connectionString });
      await dropClient.connect();
      try {
        await dropClient.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      } finally {
        await dropClient.end();
      }
    },
  };
}

export async function createTestDb(cfg = {}) {
  if (isPostgresTest()) {
    const pgSchema = await createIsolatedPgSchema();
    const prevSchema = process.env.PG_SCHEMA;
    process.env.PG_SCHEMA = pgSchema.schema;
    let db;
    try {
      db = await createDbAdapter({
        ...cfg,
        deployment: { ...(cfg?.deployment || {}), dbType: 'postgres' },
      });
    } catch (err) {
      await pgSchema.drop().catch(() => {});
      throw err;
    } finally {
      if (prevSchema === undefined) delete process.env.PG_SCHEMA;
      else process.env.PG_SCHEMA = prevSchema;
    }

    return {
      db,
      dbType: 'postgres',
      schema: pgSchema.schema,
      cleanup: async () => {
        try {
          await db.close();
        } finally {
          await pgSchema.drop();
        }
      },
    };
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-db-'));
  const prevDataDir = process.env.ERP_DATA_DIR;
  process.env.ERP_DATA_DIR = tmpDir;
  let db;
  try {
    db = await createDbAdapter({
      ...cfg,
      deployment: { ...(cfg?.deployment || {}), dbType: 'sqlite' },
    });
  } catch (err) {
    removeDirSafe(tmpDir);
    throw err;
  } finally {
    if (prevDataDir === undefined) delete process.env.ERP_DATA_DIR;
    else process.env.ERP_DATA_DIR = prevDataDir;
  }

  return {
    db,
    dbType: 'sqlite',
    tmpDir,
    cleanup: async () => {
      try {
        await db.close();
      } finally {
        removeDirSafe(tmpDir);
      }
    },
  };
}

export async function createTestServerContext(baseConfig, options = {}) {
  const {
    prefix = 'sapforge-test-',
    port = baseConfig?.deployment?.port,
    env: extraEnv = {},
  } = options;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const dataDir = path.join(tmpDir, 'data');
  const configPath = path.join(tmpDir, 'erp.config.json');
  fs.mkdirSync(dataDir, { recursive: true });

  const usePg = isPostgresTest();
  const dbType = usePg ? 'postgres' : 'sqlite';

  if (baseConfig !== undefined && baseConfig !== null) {
    const resolvedConfig = {
      ...baseConfig,
      deployment: {
        ...(baseConfig.deployment || {}),
        dbType,
        ...(port !== undefined ? { port } : {}),
      },
    };
    fs.writeFileSync(configPath, JSON.stringify(resolvedConfig, null, 2));
  }

  if (usePg) {
    let pgSchema;
    try {
      pgSchema = await createIsolatedPgSchema();
    } catch (err) {
      removeDirSafe(tmpDir);
      throw err;
    }

    const env = {
      ...process.env,
      ...(port !== undefined ? { PORT: String(port) } : {}),
      DB_TYPE: 'postgres',
      DATABASE_URL: process.env.DATABASE_URL,
      PG_SCHEMA: pgSchema.schema,
      ERP_SANDBOX: '1',
      ERP_CONFIG_PATH: configPath,
      ERP_DATA_DIR: dataDir,
      ...extraEnv,
    };

    return {
      tmpDir,
      dataDir,
      configPath,
      dbType: 'postgres',
      schema: pgSchema.schema,
      env,
      cleanup: async () => {
        try {
          await pgSchema.drop();
        } finally {
          removeDirSafe(tmpDir);
        }
      },
    };
  }

  const env = {
    ...process.env,
    ...(port !== undefined ? { PORT: String(port) } : {}),
    DB_TYPE: 'sqlite',
    ERP_SANDBOX: '1',
    ERP_CONFIG_PATH: configPath,
    ERP_DATA_DIR: dataDir,
    ...extraEnv,
  };

  return {
    tmpDir,
    dataDir,
    configPath,
    dbType: 'sqlite',
    env,
    cleanup: async () => {
      removeDirSafe(tmpDir);
    },
  };
}
