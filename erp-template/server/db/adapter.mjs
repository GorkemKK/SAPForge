import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, '..', 'data');

/**
 * Convert SQLite-style `?` parameter placeholders to PostgreSQL `$1, $2, ...`
 * while ignoring `?` inside single-quoted string literals and SQL comments.
 */
export function convertPlaceholdersToPg(sql) {
  let out = '';
  let idx = 1;
  let inSingleQuote = false;
  let inLineComment = false;

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (inLineComment) {
      out += ch;
      if (ch === '\n') inLineComment = false;
      continue;
    }

    if (!inSingleQuote && ch === '-' && next === '-') {
      inLineComment = true;
      out += ch;
      continue;
    }

    if (ch === "'") {
      out += ch;
      if (inSingleQuote && next === "'") {
        out += next;
        i++;
      } else {
        inSingleQuote = !inSingleQuote;
      }
      continue;
    }

    if (!inSingleQuote && ch === '?') {
      out += `$${idx++}`;
    } else {
      out += ch;
    }
  }

  return out;
}

function normalizeRow(row) {
  if (!row) return null;
  return { ...row };
}

function normalizeRows(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.map((r) => ({ ...r }));
}

function normalizeParams(params) {
  return (Array.isArray(params) ? params : []).map((v) => (v === undefined ? null : v));
}

function ensureReturningId(sql) {
  const trimmed = sql.trim();
  const isInsert = /^INSERT\s+INTO\s+/i.test(trimmed);
  if (!isInsert) return trimmed;
  if (/\bRETURNING\b/i.test(trimmed)) return trimmed;
  if (/\bON\s+CONFLICT\b/i.test(trimmed) && /\bDO\s+NOTHING\b/i.test(trimmed)) return trimmed;
  return trimmed.replace(/;\s*$/, '') + ' RETURNING *';
}

function makePgClientAdapter(client, depth = 1) {
  return {
    dbType: 'postgres',

    async queryAll(sql, params = []) {
      const res = await client.query(convertPlaceholdersToPg(sql), normalizeParams(params));
      return normalizeRows(res.rows);
    },

    async queryOne(sql, params = []) {
      const res = await client.query(convertPlaceholdersToPg(sql), normalizeParams(params));
      return normalizeRow(res.rows[0] || null);
    },

    async execute(sql, params = []) {
      const res = await client.query(
        convertPlaceholdersToPg(ensureReturningId(sql)),
        normalizeParams(params)
      );
      const rawId = res.rows?.[0]?.id;
      return {
        insertId: rawId != null ? Number(rawId) : null,
        changes: Number(res.rowCount ?? 0),
        row: normalizeRow(res.rows?.[0] || null),
      };
    },

    async execRaw(sql) {
      await client.query(sql);
    },

    async transaction(fn) {
      const sp = `sp_${depth}`;
      await client.query(`SAVEPOINT ${sp}`);
      try {
        const result = await fn(makePgClientAdapter(client, depth + 1));
        await client.query(`RELEASE SAVEPOINT ${sp}`);
        return result;
      } catch (err) {
        await client.query(`ROLLBACK TO SAVEPOINT ${sp}`);
        throw err;
      }
    },
  };
}

export async function createDbAdapter(config) {
  const envDbType = (process.env.DB_TYPE || '').toLowerCase();
  const cfgDbType = (config?.deployment?.dbType || 'sqlite').toLowerCase();
  const dbType =
    envDbType === 'sqlite' || envDbType === 'postgres'
      ? envDbType
      : cfgDbType === 'postgres'
        ? 'postgres'
        : 'sqlite';

  if (dbType === 'postgres') {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('PostgreSQL selected but DATABASE_URL environment variable is not set.');
    }

    const pgSchema = (process.env.PG_SCHEMA || '').trim();
    if (pgSchema && !/^[a-z_][a-z0-9_]*$/i.test(pgSchema)) {
      throw new Error(`Invalid PG_SCHEMA identifier: "${pgSchema}"`);
    }

    let pgModule;
    try {
      pgModule = await import('pg');
    } catch {
      throw new Error(
        'PostgreSQL selected but "pg" package is not installed. Run "npm install pg" first.'
      );
    }

    const pgDefault = pgModule.default || pgModule;
    const types = pgDefault.types || pgModule.types;
    if (types?.setTypeParser) {
      // Parse PostgreSQL BIGINT (OID 20) as JS integer so *_minor amounts stay numeric
      types.setTypeParser(20, (v) => (v === null ? null : parseInt(v, 10)));
    }

    const Pool = pgDefault.Pool || pgModule.Pool;
    const pool = new Pool({
      connectionString,
      ...(pgSchema ? { options: `-c search_path=${pgSchema}` } : {}),
    });
    await pool.query('SELECT 1');

    return {
      dbType: 'postgres',

      async queryAll(sql, params = []) {
        const res = await pool.query(convertPlaceholdersToPg(sql), normalizeParams(params));
        return normalizeRows(res.rows);
      },

      async queryOne(sql, params = []) {
        const res = await pool.query(convertPlaceholdersToPg(sql), normalizeParams(params));
        return normalizeRow(res.rows[0] || null);
      },

      async execute(sql, params = []) {
        const res = await pool.query(
          convertPlaceholdersToPg(ensureReturningId(sql)),
          normalizeParams(params)
        );
        const rawId = res.rows?.[0]?.id;
        return {
          insertId: rawId != null ? Number(rawId) : null,
          changes: Number(res.rowCount ?? 0),
          row: normalizeRow(res.rows?.[0] || null),
        };
      },

      async execRaw(sql) {
        await pool.query(sql);
      },

      async transaction(fn) {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const result = await fn(makePgClientAdapter(client, 1));
          await client.query('COMMIT');
          return result;
        } catch (err) {
          try {
            await client.query('ROLLBACK');
          } catch {
            // ignore rollback errors
          }
          throw err;
        } finally {
          client.release();
        }
      },

      async close() {
        await pool.end();
      },
    };
  }

  // Default: zero-dependency SQLite via built-in node:sqlite DatabaseSync
  const { DatabaseSync } = await import('node:sqlite');
  const customDataDir = process.env.ERP_DATA_DIR?.trim();
  const dataDir = customDataDir ? path.resolve(customDataDir) : DATA_DIR;
  fs.mkdirSync(dataDir, { recursive: true });
  const dbPath = process.env.SQLITE_DB_PATH
    ? path.resolve(process.env.SQLITE_DB_PATH)
    : path.join(dataDir, 'erp.db');
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const rawDb = new DatabaseSync(dbPath);
  rawDb.exec('PRAGMA journal_mode = WAL;');
  rawDb.exec('PRAGMA foreign_keys = ON;');

  let outerTxChain = Promise.resolve();

  function makeSqliteTxAdapter(depth) {
    const adapter = {
      dbType: 'sqlite',
      dbPath,

      async queryAll(sql, params = []) {
        const stmt = rawDb.prepare(sql);
        const rows = stmt.all(...normalizeParams(params));
        return normalizeRows(rows);
      },

      async queryOne(sql, params = []) {
        const stmt = rawDb.prepare(sql);
        const row = stmt.get(...normalizeParams(params));
        return normalizeRow(row || null);
      },

      async execute(sql, params = []) {
        const stmt = rawDb.prepare(sql);
        const info = stmt.run(...normalizeParams(params));
        return {
          insertId: info?.lastInsertRowid != null ? Number(info.lastInsertRowid) : null,
          changes: Number(info?.changes ?? 0),
          row: null,
        };
      },

      async execRaw(sql) {
        rawDb.exec(sql);
      },

      async transaction(fn) {
        if (depth > 0) {
          const sp = `sp_${depth}`;
          rawDb.exec(`SAVEPOINT ${sp};`);
          try {
            const result = await fn(makeSqliteTxAdapter(depth + 1));
            rawDb.exec(`RELEASE SAVEPOINT ${sp};`);
            return result;
          } catch (err) {
            try {
              rawDb.exec(`ROLLBACK TO SAVEPOINT ${sp};`);
            } catch {
              // ignore rollback error
            }
            throw err;
          }
        }

        // Serialize concurrent top-level transactions so they never collide on the single SQLite connection
        const runOuter = async () => {
          rawDb.exec('BEGIN IMMEDIATE;');
          try {
            const result = await fn(makeSqliteTxAdapter(1));
            rawDb.exec('COMMIT;');
            return result;
          } catch (err) {
            try {
              rawDb.exec('ROLLBACK;');
            } catch {
              // ignore rollback error
            }
            throw err;
          }
        };

        const next = outerTxChain.then(runOuter, runOuter);
        outerTxChain = next.catch(() => {});
        return next;
      },

      async close() {
        rawDb.close();
      },
    };
    return adapter;
  }

  return makeSqliteTxAdapter(0);
}
