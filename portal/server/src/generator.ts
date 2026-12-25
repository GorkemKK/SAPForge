import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ZipArchive } from 'archiver';
import type { Response } from 'express';
import type { SapForgeConfig } from '../../../shared/types.js';
import {
  REPO_ROOT,
  generateSchemaSql,
  getActiveTableList,
  getErpServerDir,
  isErpBuilt,
} from './erpSchema.js';
import { generateGuideHtml, generateZipReadme } from './guideTemplate.js';

export { REPO_ROOT, generateSchemaSql, getActiveTableList, getErpServerDir, isErpBuilt };

function generatePackageJson(config: SapForgeConfig): string {
  const pkg: Record<string, unknown> = {
    name: `${config.company.slug}-sap-erp`,
    version: '1.0.0',
    private: true,
    type: 'module',
    description: `${config.company.name} — SAPForge Generated ERP System`,
    scripts: {
      start: 'node server.mjs',
      check: 'node check-env.mjs',
    },
    engines: {
      node: '>=22.5.0',
    },
  };

  if (config.deployment.dbType === 'postgres') {
    pkg.dependencies = {
      pg: '^8.13.1',
    };
  }

  return JSON.stringify(pkg, null, 2) + '\n';
}

function generateWindowsBat(config: SapForgeConfig): string {
  const isEn = config.localization.language === 'en';
  const isPostgres = config.deployment.dbType === 'postgres';
  const port = config.deployment.port;
  const safeTitle = config.deployment.appTitle.replace(/[&|<>^%"]/g, ' ');
  const safeCompany = config.company.name.replace(/[&|<>^%"]/g, ' ');

  const t = isEn
    ? {
        missingServer1: '[ERROR] server.mjs was not found next to start.bat.',
        missingServer2:
          'You likely opened this script directly inside WinRAR / Windows ZIP preview.',
        missingServer3:
          'Please EXTRACT the archive to a regular folder first (Right Click -> Extract All),',
        missingServer4: 'then run start.bat or start-desktop.vbs from the extracted folder.',
        missingNode:
          '[ERROR] Node.js was not found. Please install Node.js v22.5+: https://nodejs.org',
        step1: '[1/2] Checking runtime environment...',
        envFail: '[ERROR] Environment check failed. Review the messages above.',
        step2: `[2/2] Starting ERP server at http://localhost:${port}`,
        stopped: '[ERROR] Server stopped unexpectedly.',
        dockerFound: '[Docker] Docker Desktop detected. Starting PostgreSQL + ERP containers...',
        dockerFail: '[ERROR] Docker Compose failed to start.',
        dockerWait: '[Docker] Waiting for application health check...',
        dockerReady: `[Docker] Opened desktop window at http://localhost:${port}`,
        noDockerTitle: 'Docker Desktop is not installed or not running.',
        noDockerOpt1: '[1] Start immediately with built-in SQLite (no Docker required)',
        noDockerOpt2: '[2] Open Docker Desktop download page',
        noDockerOpt3: '[3] Exit',
        noDockerPrompt: 'Choose an option [1/2/3]: ',
        sqliteFallback: '[Info] Starting in built-in SQLite mode (DB_TYPE=sqlite)...',
      }
    : {
        missingServer1: '[HATA] start.bat yaninda server.mjs bulunamadi.',
        missingServer2:
          'Buyuk olasilikla dosyayi WinRAR veya Windows ZIP onizlemesi icinden dogrudan calistirdiniz.',
        missingServer3:
          'Lutfen arsivi once bir klasore CIKARTIN (Sag Tik -> Klasore Cikart / Tumunu Ayikla),',
        missingServer4:
          'ardindan cikardiginiz klasorden start.bat veya start-desktop.vbs dosyasini acin.',
        missingNode: '[HATA] Node.js bulunamadi. Lutfen Node.js v22.5+ kurun: https://nodejs.org',
        step1: '[1/2] Calisma ortami kontrol ediliyor...',
        envFail: '[HATA] Ortam kontrolu basarisiz oldu. Yukaridaki mesajlari inceleyin.',
        step2: `[2/2] ERP sunucusu baslatiliyor: http://localhost:${port}`,
        stopped: '[HATA] Sunucu beklenmedik sekilde durdu.',
        dockerFound: '[Docker] Docker Desktop hazir. PostgreSQL + ERP servisleri baslatiliyor...',
        dockerFail: '[HATA] Docker Compose baslatilamadi.',
        dockerWait: '[Docker] Uygulama hazir olana kadar bekleniyor...',
        dockerReady: `[Docker] Masaustu penceresi acildi: http://localhost:${port}`,
        noDockerTitle: 'Docker Desktop bu bilgisayarda kurulu degil veya calismiyor.',
        noDockerOpt1: '[1] Hemen dahili SQLite ile baslat (Docker gerekmez)',
        noDockerOpt2: '[2] Docker Desktop indirme sayfasini ac',
        noDockerOpt3: '[3] Cikis',
        noDockerPrompt: 'Seciminiz [1/2/3]: ',
        sqliteFallback: '[Bilgi] Dahili SQLite modunda baslatiliyor (DB_TYPE=sqlite)...',
      };

  const openAppHelper = [
    ':OPEN_APP_WINDOW',
    'set "EDGE_EXE="',
    'if exist "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" set "EDGE_EXE=%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe"',
    'if not defined EDGE_EXE if exist "%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe" set "EDGE_EXE=%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe"',
    'set "CHROME_EXE="',
    'if exist "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" set "CHROME_EXE=%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe"',
    'if not defined CHROME_EXE if exist "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe" set "CHROME_EXE=%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe"',
    'if not defined CHROME_EXE if exist "%LocalAppData%\\Google\\Chrome\\Application\\chrome.exe" set "CHROME_EXE=%LocalAppData%\\Google\\Chrome\\Application\\chrome.exe"',
    'if defined EDGE_EXE start "" "%EDGE_EXE%" --app=%ERP_URL% & goto :EOF',
    'if defined CHROME_EXE start "" "%CHROME_EXE%" --app=%ERP_URL% & goto :EOF',
    'start "" "%ERP_URL%"',
    'goto :EOF',
  ];

  const nodeLaunchClean = [
    ':START_NODE',
    'where node >nul 2>nul',
    'if %ERRORLEVEL% NEQ 0 goto :NO_NODE',
    `echo ${t.step1}`,
    'node "%~dp0check-env.mjs"',
    'if %ERRORLEVEL% NEQ 0 goto :ENV_FAIL',
    `echo ${t.step2}`,
    'set "EDGE_EXE="',
    'if exist "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" set "EDGE_EXE=%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe"',
    'if not defined EDGE_EXE if exist "%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe" set "EDGE_EXE=%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe"',
    'set "CHROME_EXE="',
    'if exist "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" set "CHROME_EXE=%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe"',
    'if not defined CHROME_EXE if exist "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe" set "CHROME_EXE=%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe"',
    'if not defined CHROME_EXE if exist "%LocalAppData%\\Google\\Chrome\\Application\\chrome.exe" set "CHROME_EXE=%LocalAppData%\\Google\\Chrome\\Application\\chrome.exe"',
    'if defined EDGE_EXE start "" cmd /c "timeout /t 2 /nobreak >nul & start "" "%EDGE_EXE%" --app=%ERP_URL%"',
    'if not defined EDGE_EXE if defined CHROME_EXE start "" cmd /c "timeout /t 2 /nobreak >nul & start "" "%CHROME_EXE%" --app=%ERP_URL%"',
    'if not defined EDGE_EXE if not defined CHROME_EXE start "" cmd /c "timeout /t 2 /nobreak >nul & start "" "%ERP_URL%"',
    'node "%~dp0server.mjs"',
    'if %ERRORLEVEL% NEQ 0 goto :SRV_FAIL',
    'exit /b 0',
    '',
    ':NO_NODE',
    `echo ${t.missingNode}`,
    'pause',
    'exit /b 1',
    '',
    ':ENV_FAIL',
    'echo.',
    `echo ${t.envFail}`,
    'pause',
    'exit /b 1',
    '',
    ':SRV_FAIL',
    'echo.',
    `echo ${t.stopped}`,
    'pause',
    'exit /b 1',
  ];

  const headerLines = [
    '@echo off',
    'chcp 65001 >nul',
    `title ${safeTitle}`,
    'if not exist "%~dp0server.mjs" goto :MISSING_SERVER',
    'cd /d "%~dp0"',
    `set "ERP_URL=http://localhost:${port}"`,
    'echo ========================================================',
    `echo   ${safeTitle}`,
    `echo   ${safeCompany} - ${config.company.companyCode}`,
    'echo ========================================================',
    'echo.',
  ];

  const missingServerBlock = [
    ':MISSING_SERVER',
    'echo ========================================================',
    `echo   ${t.missingServer1}`,
    'echo.',
    `echo   ${t.missingServer2}`,
    `echo   ${t.missingServer3}`,
    `echo   ${t.missingServer4}`,
    'echo ========================================================',
    'pause',
    'exit /b 1',
  ];

  if (!isPostgres) {
    return [
      ...headerLines,
      'goto :START_NODE',
      '',
      ...missingServerBlock,
      '',
      ...nodeLaunchClean,
      '',
    ].join('\r\n');
  }

  const pgBlock = [
    'where docker >nul 2>nul',
    'if %ERRORLEVEL% NEQ 0 goto :NO_DOCKER',
    'docker info >nul 2>nul',
    'if %ERRORLEVEL% NEQ 0 goto :NO_DOCKER',
    `echo ${t.dockerFound}`,
    'docker compose up -d --build',
    'if %ERRORLEVEL% NEQ 0 goto :DOCKER_FAIL',
    `echo ${t.dockerWait}`,
    'timeout /t 5 /nobreak >nul',
    'call :OPEN_APP_WINDOW',
    `echo ${t.dockerReady}`,
    'echo.',
    'pause',
    'exit /b 0',
    '',
    ':DOCKER_FAIL',
    'echo.',
    `echo ${t.dockerFail}`,
    'pause',
    'exit /b 1',
    '',
    ':NO_DOCKER',
    `echo ${t.noDockerTitle}`,
    'echo.',
    `echo   ${t.noDockerOpt1}`,
    `echo   ${t.noDockerOpt2}`,
    `echo   ${t.noDockerOpt3}`,
    'echo.',
    `set /p "USER_CHOICE=${t.noDockerPrompt}"`,
    'if "%USER_CHOICE%"=="1" goto :FALLBACK_SQLITE',
    'if "%USER_CHOICE%"=="2" start "" "https://www.docker.com/products/docker-desktop/" & exit /b 0',
    'exit /b 0',
    '',
    ':FALLBACK_SQLITE',
    'echo.',
    `echo ${t.sqliteFallback}`,
    'set "DB_TYPE=sqlite"',
    'goto :START_NODE',
    '',
    ...openAppHelper,
    '',
    ...missingServerBlock,
    '',
    ...nodeLaunchClean,
    '',
  ];

  return [...headerLines, ...pgBlock].join('\r\n');
}

function escapeVbsString(value: string): string {
  return value.replace(/"/g, '""').replace(/\r?\n/g, ' ');
}

function generateDesktopVbs(config: SapForgeConfig): Buffer {
  const isEn = config.localization.language === 'en';
  const isPostgres = config.deployment.dbType === 'postgres';
  const port = config.deployment.port;
  const appTitle = escapeVbsString(config.deployment.appTitle);

  const missingServerMsg = isEn
    ? 'server.mjs was not found. Please extract the ZIP / WinRAR archive to a regular folder first (Right Click -> Extract All), then run start-desktop.vbs again.'
    : 'server.mjs bulunamadı. Lütfen ZIP / WinRAR arşivini önce bir klasöre çıkartın (Sağ Tık -> Klasöre Çıkart / Tümünü Ayıkla), ardından start-desktop.vbs dosyasını tekrar çalıştırın.';

  const missingNodeMsg = isEn
    ? 'Node.js was not found on this computer. Please install Node.js v22.5+ from https://nodejs.org'
    : 'Bu bilgisayarda Node.js bulunamadı. Lütfen https://nodejs.org adresinden Node.js v22.5+ sürümünü kurun.';

  const askSqliteMsg = isEn
    ? 'Docker Desktop is not installed or not running on this computer.\n\nWould you like to start immediately using built-in SQLite (no Docker required)?'
    : 'Docker Desktop bu bilgisayarda kurulu değil veya çalışmıyor.\n\nDocker gerektirmeden hemen dahili SQLite ile başlatmak ister misiniz?';

  const askDockerDlMsg = isEn
    ? 'Would you like to open the Docker Desktop download page?'
    : 'Docker Desktop indirme sayfasını tarayıcıda açmak ister misiniz?';

  const dockerFailMsg = isEn
    ? 'Docker Compose failed to start. Try running start.bat to view detailed logs.'
    : 'Docker Compose başlatılamadı. Ayrıntılı kayıtları görmek için start.bat dosyasını çalıştırın.';

  const commonOpenAppSub = [
    'Sub OpenDesktopWindow(url)',
    '  Dim pf, pf86, localApp, edgePath, chromePath',
    '  pf = sh.ExpandEnvironmentStrings("%ProgramFiles%")',
    '  pf86 = sh.ExpandEnvironmentStrings("%ProgramFiles(x86)%")',
    '  localApp = sh.ExpandEnvironmentStrings("%LocalAppData%")',
    '  edgePath = ""',
    '  If fso.FileExists(pf86 & "\\Microsoft\\Edge\\Application\\msedge.exe") Then',
    '    edgePath = pf86 & "\\Microsoft\\Edge\\Application\\msedge.exe"',
    '  ElseIf fso.FileExists(pf & "\\Microsoft\\Edge\\Application\\msedge.exe") Then',
    '    edgePath = pf & "\\Microsoft\\Edge\\Application\\msedge.exe"',
    '  End If',
    '  chromePath = ""',
    '  If fso.FileExists(pf & "\\Google\\Chrome\\Application\\chrome.exe") Then',
    '    chromePath = pf & "\\Google\\Chrome\\Application\\chrome.exe"',
    '  ElseIf fso.FileExists(pf86 & "\\Google\\Chrome\\Application\\chrome.exe") Then',
    '    chromePath = pf86 & "\\Google\\Chrome\\Application\\chrome.exe"',
    '  ElseIf fso.FileExists(localApp & "\\Google\\Chrome\\Application\\chrome.exe") Then',
    '    chromePath = localApp & "\\Google\\Chrome\\Application\\chrome.exe"',
    '  End If',
    '  If edgePath <> "" Then',
    '    sh.Run """" & edgePath & """ --app=" & url, 1, False',
    '  ElseIf chromePath <> "" Then',
    '    sh.Run """" & chromePath & """ --app=" & url, 1, False',
    '  Else',
    '    sh.Run url, 1, False',
    '  End If',
    'End Sub',
  ];

  const lines = [
    'Option Explicit',
    'Dim fso, sh, scriptDir, serverPath, erpUrl, ans, dockerRc',
    'Set fso = CreateObject("Scripting.FileSystemObject")',
    'Set sh = CreateObject("WScript.Shell")',
    'scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)',
    'serverPath = fso.BuildPath(scriptDir, "server.mjs")',
    `erpUrl = "http://localhost:${port}"`,
    '',
    'If Not fso.FileExists(serverPath) Then',
    `  MsgBox "${escapeVbsString(missingServerMsg)}", 48, "${appTitle}"`,
    '  WScript.Quit 1',
    'End If',
    '',
    'sh.CurrentDirectory = scriptDir',
  ];

  if (isPostgres) {
    lines.push(
      'dockerRc = sh.Run("cmd /c docker info >nul 2>nul", 0, True)',
      'If dockerRc = 0 Then',
      '  dockerRc = sh.Run("cmd /c docker compose up -d --build", 0, True)',
      '  If dockerRc <> 0 Then',
      `    MsgBox "${escapeVbsString(dockerFailMsg)}", 16, "${appTitle}"`,
      '    WScript.Quit 1',
      '  End If',
      '  WScript.Sleep 5000',
      '  OpenDesktopWindow erpUrl',
      '  WScript.Quit 0',
      'Else',
      `  ans = MsgBox("${escapeVbsString(askSqliteMsg)}", 36, "${appTitle}")`,
      '  If ans = 6 Then',
      '    sh.Environment("PROCESS")("DB_TYPE") = "sqlite"',
      '  Else',
      `    ans = MsgBox("${escapeVbsString(askDockerDlMsg)}", 68, "${appTitle}")`,
      '    If ans = 6 Then',
      '      sh.Run "https://www.docker.com/products/docker-desktop/", 1, False',
      '    End If',
      '    WScript.Quit 0',
      '  End If',
      'End If',
      ''
    );
  }

  lines.push(
    'If sh.Run("cmd /c where node >nul 2>nul", 0, True) <> 0 Then',
    `  MsgBox "${escapeVbsString(missingNodeMsg)}", 16, "${appTitle}"`,
    '  WScript.Quit 1',
    'End If',
    '',
    "' Start ERP server silently (no black CMD window)",
    'sh.Run "node """ & serverPath & """", 0, False',
    'WScript.Sleep 2000',
    'OpenDesktopWindow erpUrl',
    '',
    ...commonOpenAppSub,
    ''
  );

  return Buffer.from('\uFEFF' + lines.join('\r\n'), 'utf16le');
}

function generateStartSh(config: SapForgeConfig): string {
  const isEn = config.localization.language === 'en';
  const port = config.deployment.port;
  const lines = [
    '#!/usr/bin/env bash',
    'set -e',
    'cd "$(dirname "$0")"',
    '',
    'echo "========================================================"',
    `echo "  ${config.deployment.appTitle.replace(/"/g, '\\"')}"`,
    `echo "  ${config.company.name.replace(/"/g, '\\"')} (${config.company.companyCode})"`,
    'echo "========================================================"',
    '',
    'if ! command -v node >/dev/null 2>&1; then',
    `  echo "${isEn ? '[ERROR] Node.js not found. Please install Node.js v22.5+.' : '[HATA] Node.js bulunamadi. Lutfen Node.js v22.5+ kurun.'}"`,
    '  exit 1',
    'fi',
    '',
    `echo "${isEn ? '[1/2] Checking environment...' : '[1/2] Ortam kontrol ediliyor...'}"`,
    'node ./check-env.mjs',
    '',
    `echo "${isEn ? `[2/2] Starting server: http://localhost:${port}` : `[2/2] Sunucu baslatiliyor: http://localhost:${port}`}"`,
    'if command -v open >/dev/null 2>&1; then',
    `  (sleep 2 && open "http://localhost:${port}") &`,
    'elif command -v xdg-open >/dev/null 2>&1; then',
    `  (sleep 2 && xdg-open "http://localhost:${port}") &`,
    'fi',
    '',
    'exec node ./server.mjs',
    '',
  ];
  return lines.join('\n');
}

function generateDockerCompose(config: SapForgeConfig): string {
  const dbName = `sapforge_${config.company.slug.replace(/[^a-z0-9]/g, '_')}`;
  const port = config.deployment.port;
  return `services:
  db:
    image: postgres:16-alpine
    container_name: ${config.company.slug}-postgres
    restart: unless-stopped
    environment:
      POSTGRES_USER: \${POSTGRES_USER:-sapforge}
      POSTGRES_PASSWORD: \${POSTGRES_PASSWORD:-sapforge123}
      POSTGRES_DB: \${POSTGRES_DB:-${dbName}}
    ports:
      - "5432:5432"
    volumes:
      - pgdata:/var/lib/postgresql/data
      - ./db/schema.sql:/docker-entrypoint-initdb.d/01-schema.sql:ro
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U \${POSTGRES_USER:-sapforge} -d \${POSTGRES_DB:-${dbName}}"]
      interval: 5s
      timeout: 5s
      retries: 10

  app:
    build: .
    container_name: ${config.company.slug}-erp
    restart: unless-stopped
    depends_on:
      db:
        condition: service_healthy
    environment:
      NODE_ENV: production
      PORT: ${port}
      DB_TYPE: postgres
      DATABASE_URL: postgres://\${POSTGRES_USER:-sapforge}:\${POSTGRES_PASSWORD:-sapforge123}@db:5432/\${POSTGRES_DB:-${dbName}}
      APP_SECRET: \${APP_SECRET:-change-this-secret-in-production}
    ports:
      - "${port}:${port}"

volumes:
  pgdata:
`;
}

function generateDockerfile(config: SapForgeConfig): string {
  const port = config.deployment.port;
  return `FROM node:24-alpine

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev

COPY . .

ENV NODE_ENV=production
ENV PORT=${port}

EXPOSE ${port}

CMD ["node", "server.mjs"]
`;
}

function generateEnvExample(config: SapForgeConfig): string {
  const dbName = `sapforge_${config.company.slug.replace(/[^a-z0-9]/g, '_')}`;
  return `# ${config.company.name} — Environment Variables Example
PORT=${config.deployment.port}
DB_TYPE=postgres
POSTGRES_USER=sapforge
POSTGRES_PASSWORD=sapforge123
POSTGRES_DB=${dbName}
DATABASE_URL=postgres://sapforge:sapforge123@localhost:5432/${dbName}
APP_SECRET=change-this-secret-in-production
`;
}

export interface GeneratedVirtualFile {
  name: string;
  content: string | Buffer;
  mode?: number;
}

function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function sanitizeConfigForExport(config: SapForgeConfig) {
  return {
    ...config,
    users: config.users.map((u) => ({
      name: u.name,
      email: u.email,
      passwordHash: hashPasswordScrypt(u.password),
      role: u.role,
      department: u.department,
    })),
  };
}

export async function buildGeneratedFiles(config: SapForgeConfig): Promise<GeneratedVirtualFile[]> {
  const [schemaSql, activeTables] = await Promise.all([
    generateSchemaSql(config),
    getActiveTableList(config),
  ]);

  const files: GeneratedVirtualFile[] = [
    {
      name: 'erp.config.json',
      content: JSON.stringify(sanitizeConfigForExport(config), null, 2) + '\n',
    },
    { name: 'db/schema.sql', content: schemaSql },
    { name: 'package.json', content: generatePackageJson(config) },
    { name: 'start.bat', content: generateWindowsBat(config) },
    { name: 'start-desktop.vbs', content: generateDesktopVbs(config) },
    { name: 'start.sh', content: generateStartSh(config), mode: 0o755 },
    { name: 'SETUP.html', content: generateGuideHtml(config, activeTables) },
    { name: 'README.md', content: generateZipReadme(config, activeTables) },
  ];

  if (config.deployment.dbType === 'postgres') {
    files.push(
      { name: 'docker-compose.yml', content: generateDockerCompose(config) },
      { name: 'Dockerfile', content: generateDockerfile(config) },
      { name: '.env.example', content: generateEnvExample(config) },
      { name: '.dockerignore', content: 'node_modules\ndata\n*.db\n*.db-*\n.env\n.secret\n' }
    );
  }

  return files;
}

export function shouldSkipRelativePath(relPosix: string): boolean {
  if (!relPosix) return false;
  const parts = relPosix.split('/');
  if (parts.includes('node_modules')) return true;
  if (relPosix === 'test' || relPosix.startsWith('test/')) return true;
  if (relPosix === 'erp.config.json') return true;
  if (relPosix === 'package.json') return true;
  if (relPosix === 'package-lock.json') return true;
  if (relPosix === 'data/.secret') return true;
  if (relPosix.startsWith('data/') && (relPosix.endsWith('.db') || /\.db-/.test(relPosix))) {
    return true;
  }
  return false;
}

export function collectTemplateFiles(
  baseDir: string,
  currentDir: string = baseDir,
  results: Array<{ fullPath: string; relPosix: string }> = []
): Array<{ fullPath: string; relPosix: string }> {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(currentDir, entry.name);
    const relPosix = path.relative(baseDir, fullPath).split(path.sep).join('/');
    if (shouldSkipRelativePath(relPosix)) {
      continue;
    }
    if (entry.isDirectory()) {
      collectTemplateFiles(baseDir, fullPath, results);
    } else if (entry.isFile()) {
      results.push({ fullPath, relPosix });
    }
  }
  return results;
}

const POSIX_FORBIDDEN_DIRS = [
  '/etc',
  '/usr',
  '/bin',
  '/sbin',
  '/boot',
  '/sys',
  '/proc',
  '/dev',
  '/lib',
  '/lib64',
  '/var/run',
];

const WIN_FORBIDDEN_SEGMENTS = [
  '\\windows',
  '\\program files',
  '\\program files (x86)',
  '\\programdata',
  '\\system volume information',
];

export function validateInstallTargetDir(targetDir: string): string {
  const trimmedTarget = targetDir.trim();
  if (!trimmedTarget) {
    const err = new Error('Hedef kurulum klasörü boş olamaz.') as Error & {
      status?: number;
      code?: string;
    };
    err.status = 400;
    err.code = 'INVALID_TARGET_DIR';
    throw err;
  }

  if (trimmedTarget.includes('\0') || /(^|[\\/])\.\.([\\/]|$)/.test(trimmedTarget)) {
    const err = new Error(
      'Hedef kurulum klasörü geçersiz yol karakteri veya ".." üst dizin referansı içeremez.'
    ) as Error & { status?: number; code?: string };
    err.status = 400;
    err.code = 'INVALID_TARGET_DIR';
    throw err;
  }

  if (
    /^[a-z]:[\\/]*$/i.test(trimmedTarget) ||
    /^[a-z]:[\\/](windows|program files|program files \(x86\)|programdata)([\\/]|$)/i.test(
      trimmedTarget
    )
  ) {
    const err = new Error('Sistem dizinlerine veya kök dizine kurulum yapılamaz.') as Error & {
      status?: number;
      code?: string;
    };
    err.status = 400;
    err.code = 'INVALID_TARGET_DIR';
    throw err;
  }

  const resolvedTarget = path.resolve(trimmedTarget);
  const parsedRoot = path.parse(resolvedTarget).root;
  if (resolvedTarget === parsedRoot) {
    const err = new Error('Doğrudan kök dizine kurulum yapılamaz.') as Error & {
      status?: number;
      code?: string;
    };
    err.status = 400;
    err.code = 'INVALID_TARGET_DIR';
    throw err;
  }

  const normPosix = resolvedTarget.replace(/\\/g, '/').toLowerCase();
  const posixDriveStripped = normPosix.replace(/^[a-z]:/, '');
  for (const dir of POSIX_FORBIDDEN_DIRS) {
    if (
      normPosix === dir ||
      normPosix.startsWith(dir + '/') ||
      posixDriveStripped === dir ||
      posixDriveStripped.startsWith(dir + '/')
    ) {
      const err = new Error('Sistem dizinlerine kurulum yapılmasına izin verilmez.') as Error & {
        status?: number;
        code?: string;
      };
      err.status = 400;
      err.code = 'INVALID_TARGET_DIR';
      throw err;
    }
  }

  const normWin = resolvedTarget.replace(/\//g, '\\').toLowerCase();
  const winDriveStripped = normWin.replace(/^[a-z]:/, '');
  for (const seg of WIN_FORBIDDEN_SEGMENTS) {
    if (winDriveStripped === seg || winDriveStripped.startsWith(seg + '\\')) {
      const err = new Error('Sistem dizinlerine kurulum yapılmasına izin verilmez.') as Error & {
        status?: number;
        code?: string;
      };
      err.status = 400;
      err.code = 'INVALID_TARGET_DIR';
      throw err;
    }
  }

  return resolvedTarget;
}

export async function installErpToDirectory(
  config: SapForgeConfig,
  targetDir: string
): Promise<{ installedPath: string; port: number; appTitle: string; fileCount: number }> {
  const resolvedTarget = validateInstallTargetDir(targetDir);
  if (!isErpBuilt()) {
    const err = new Error(
      'ERP istemci derlemesi bulunamadı (erp-template/server/public/index.html eksik). Lütfen önce "npm run build:erp" komutunu çalıştırın.'
    ) as Error & { status?: number; code?: string };
    err.status = 503;
    err.code = 'ERP_NOT_BUILT';
    throw err;
  }
  if (fs.existsSync(resolvedTarget) && !fs.statSync(resolvedTarget).isDirectory()) {
    const err = new Error('Seçilen hedef yol bir klasör değil.') as Error & {
      status?: number;
      code?: string;
    };
    err.status = 400;
    err.code = 'INVALID_TARGET_DIR';
    throw err;
  }

  fs.mkdirSync(resolvedTarget, { recursive: true });

  const installedPath = path.join(resolvedTarget, `${config.company.slug}-sap-erp`);
  fs.mkdirSync(installedPath, { recursive: true });

  const erpServerDir = getErpServerDir();
  const templateFiles = collectTemplateFiles(erpServerDir, erpServerDir);
  const generatedFiles = await buildGeneratedFiles(config);

  let fileCount = 0;

  for (const tf of templateFiles) {
    const dest = path.join(installedPath, ...tf.relPosix.split('/'));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(tf.fullPath, dest);
    fileCount++;
  }

  for (const gf of generatedFiles) {
    const dest = path.join(installedPath, ...gf.name.split('/'));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, gf.content);
    if (gf.mode && process.platform !== 'win32') {
      fs.chmodSync(dest, gf.mode);
    }
    fileCount++;
  }

  return {
    installedPath,
    port: config.deployment.port,
    appTitle: config.deployment.appTitle,
    fileCount,
  };
}

export async function streamErpZip(config: SapForgeConfig, res: Response): Promise<void> {
  if (!isErpBuilt()) {
    res.status(503).json({
      error: 'ERP_NOT_BUILT',
      message:
        'ERP istemci derlemesi bulunamadı (erp-template/server/public/index.html eksik). Lütfen önce proje kök dizininde "npm run build:erp" komutunu çalıştırın.',
    });
    return;
  }

  const erpServerDir = getErpServerDir();
  const templateFiles = collectTemplateFiles(erpServerDir, erpServerDir);
  const generatedFiles = await buildGeneratedFiles(config);

  const filename = `${config.company.slug}-sap-erp.zip`;
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Cache-Control', 'no-store');

  const archive = new ZipArchive({ zlib: { level: 9 } });

  await new Promise<void>((resolve, reject) => {
    archive.on('warning', (err) => {
      if (err.code === 'ENOENT') {
        console.warn('[archiver warning]', err.message);
      } else {
        reject(err);
      }
    });
    archive.on('error', (err) => reject(err));
    res.on('close', () => resolve());
    res.on('error', (err) => reject(err));

    archive.pipe(res);

    for (const tf of templateFiles) {
      archive.file(tf.fullPath, { name: tf.relPosix });
    }

    for (const gf of generatedFiles) {
      archive.append(gf.content, gf.mode ? { name: gf.name, mode: gf.mode } : { name: gf.name });
    }

    archive.finalize().catch(reject);
  });
}
