import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

function parseOutArg(argv) {
  const idx = argv.indexOf('--out');
  if (idx !== -1 && argv[idx + 1]) {
    return path.resolve(argv[idx + 1]);
  }
  return path.resolve(process.cwd(), 'sapforge-demo-erp.zip');
}

const outPath = parseOutArg(process.argv.slice(2));
const portalEntry = path.join(
  repoRoot,
  'portal',
  'server',
  'dist',
  'portal',
  'server',
  'src',
  'index.js'
);

if (!fs.existsSync(portalEntry)) {
  console.error(`Portal server build not found: ${portalEntry}`);
  console.error('Run "npm run build" first.');
  process.exit(1);
}

const { createApp } = await import(pathToFileURL(portalEntry).href);

const demoConfig = {
  company: {
    name: 'Anadolu Industrial',
    slug: 'anadolu-industrial',
    companyCode: '1000',
    sector: 'Manufacturing & Industrial',
    taxId: '1234567890',
    primaryColor: '#1E3A2F',
    logoText: 'AI',
  },
  localization: {
    language: 'en',
    currency: 'USD',
    vatRate: 20,
  },
  modules: ['MM', 'SD', 'FI', 'HR', 'PP'],
  customFields: [],
  users: [
    {
      name: 'Demo Administrator',
      email: 'admin@anadolu-demo.com',
      password: 'DemoUser123!',
      role: 'ADMIN',
      department: 'Operations',
    },
  ],
  deployment: {
    dbType: 'sqlite',
    targetOs: 'both',
    port: 4000,
    includeDemoData: true,
    appTitle: 'Anadolu Industrial ERP',
  },
};

const app = createApp();
const server = http.createServer(app);

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const address = server.address();
const port = typeof address === 'object' && address ? address.port : 0;

try {
  const res = await fetch(`http://127.0.0.1:${port}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(demoConfig),
  });
  const contentType = res.headers.get('content-type') || '';
  if (res.status !== 200 || !contentType.includes('application/zip')) {
    const body = await res.text();
    throw new Error(
      `Failed to generate demo ZIP (status=${res.status}, type=${contentType}): ${body}`
    );
  }
  const buf = Buffer.from(await res.arrayBuffer());
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, buf);
  console.log(`Generated ${outPath} (${buf.length} bytes)`);
} finally {
  await new Promise((resolve) => server.close(resolve));
}
