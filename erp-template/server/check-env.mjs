import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function checkNodeVersion() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  const ok = major > 22 || (major === 22 && minor >= 5);
  return { ok, version: process.versions.node };
}

function loadConfigFile() {
  const customCfg = process.env.ERP_CONFIG_PATH?.trim();
  if (customCfg) {
    const resolved = path.resolve(customCfg);
    if (!fs.existsSync(resolved)) {
      return { ok: false, filePath: resolved, error: `ERP_CONFIG_PATH not found: ${resolved}` };
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(resolved, 'utf8'));
      if (!parsed?.company?.name) {
        return { ok: false, filePath: resolved, error: 'company.name is missing' };
      }
      if (!Array.isArray(parsed?.modules)) {
        return { ok: false, filePath: resolved, error: 'modules must be an array' };
      }
      const port = Number(process.env.PORT || parsed?.deployment?.port || 4000);
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
        return { ok: false, filePath: resolved, error: `Invalid port: ${port}` };
      }
      return { ok: true, filePath: resolved, config: parsed, port };
    } catch (err) {
      return { ok: false, filePath: resolved, error: err?.message || 'Invalid JSON' };
    }
  }

  const primary = path.join(__dirname, 'erp.config.json');
  const fallback = path.join(__dirname, 'erp.config.default.json');
  const filePath = fs.existsSync(primary) ? primary : fs.existsSync(fallback) ? fallback : null;
  if (!filePath) return { ok: false, error: 'erp.config.json not found' };

  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (!parsed?.company?.name) {
      return { ok: false, filePath, error: 'company.name is missing' };
    }
    if (!Array.isArray(parsed?.modules)) {
      return { ok: false, filePath, error: 'modules must be an array' };
    }
    const port = Number(process.env.PORT || parsed?.deployment?.port || 4000);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      return { ok: false, filePath, error: `Invalid port: ${port}` };
    }
    return { ok: true, filePath, config: parsed, port };
  } catch (err) {
    return { ok: false, filePath, error: err?.message || 'Invalid JSON' };
  }
}

function checkPortAvailable(port) {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once('error', (err) => {
      resolve({ ok: false, code: err?.code || 'UNKNOWN' });
    });
    tester.once('listening', () => {
      tester.close(() => resolve({ ok: true }));
    });
    tester.listen(port, '0.0.0.0');
  });
}

async function main() {
  const nodeCheck = checkNodeVersion();
  const cfgCheck = loadConfigFile();
  const isTr = cfgCheck.config?.localization?.language !== 'en';
  let hasError = false;

  console.log(
    isTr ? '\n--- SAPForge ERP Ortam Kontrolü ---' : '\n--- SAPForge ERP Environment Check ---'
  );

  if (nodeCheck.ok) {
    console.log(`[OK] Node.js v${nodeCheck.version} (>= 22.5)`);
  } else {
    hasError = true;
    console.error(
      isTr
        ? `[HATA] Node.js v${nodeCheck.version} tespit edildi. En az Node.js v22.5 gereklidir (node:sqlite desteği için).`
        : `[ERROR] Node.js v${nodeCheck.version} detected. Node.js >= 22.5 is required for built-in node:sqlite.`
    );
  }

  if (cfgCheck.ok) {
    const envDbType = (process.env.DB_TYPE || '').toLowerCase();
    const cfgDbType = (cfgCheck.config?.deployment?.dbType || 'sqlite').toLowerCase();
    const dbType =
      envDbType === 'sqlite' || envDbType === 'postgres'
        ? envDbType
        : cfgDbType === 'postgres'
          ? 'postgres'
          : 'sqlite';
    console.log(
      isTr
        ? `[OK] Yapılandırma dosyası geçerli: ${path.basename(cfgCheck.filePath)} (${cfgCheck.config.company.name})`
        : `[OK] Configuration valid: ${path.basename(cfgCheck.filePath)} (${cfgCheck.config.company.name})`
    );
    console.log(
      `[OK] ${isTr ? 'Aktif modüller' : 'Active modules'}: ${cfgCheck.config.modules.join(', ') || 'CORE'}`
    );

    if (dbType === 'postgres') {
      if (!process.env.DATABASE_URL) {
        hasError = true;
        console.error(
          isTr
            ? '[HATA] PostgreSQL seçili ancak DATABASE_URL ortam değişkeni tanımlı değil.'
            : '[ERROR] PostgreSQL selected but DATABASE_URL is not set.'
        );
      } else {
        console.log('[OK] DATABASE_URL set');
      }
      try {
        await import('pg');
        console.log('[OK] PostgreSQL driver ("pg") available');
      } catch {
        hasError = true;
        console.error(
          isTr
            ? '[HATA] PostgreSQL için "pg" paketi kurulu değil. "npm install pg" çalıştırın.'
            : '[ERROR] "pg" package is missing for PostgreSQL mode. Run "npm install pg".'
        );
      }
    } else {
      try {
        await import('node:sqlite');
        console.log(
          isTr
            ? '[OK] Yerleşik SQLite (node:sqlite) hazır — ekstra kurulum gerekmez!'
            : '[OK] Built-in SQLite (node:sqlite) ready — zero npm install required!'
        );
      } catch {
        hasError = true;
        console.error('[ERROR] Built-in node:sqlite module is unavailable in this Node runtime.');
      }
    }

    const portCheck = await checkPortAvailable(cfgCheck.port);
    if (portCheck.ok) {
      console.log(
        isTr
          ? `[OK] Port ${cfgCheck.port} kullanılabilir.`
          : `[OK] Port ${cfgCheck.port} is available.`
      );
    } else {
      hasError = true;
      console.error(
        isTr
          ? `[HATA] Port ${cfgCheck.port} şu anda kullanımda (${portCheck.code}). Farklı bir PORT belirleyin.`
          : `[ERROR] Port ${cfgCheck.port} is already in use (${portCheck.code}). Set another PORT.`
      );
    }
  } else {
    hasError = true;
    console.error(
      isTr
        ? `[HATA] Yapılandırma hatası: ${cfgCheck.error}`
        : `[ERROR] Configuration error: ${cfgCheck.error}`
    );
  }

  console.log('-----------------------------------\n');
  if (hasError) {
    process.exit(1);
  }
  console.log(isTr ? 'Sistem başlatılmaya hazır!' : 'System is ready to start!');
  process.exit(0);
}

main();
