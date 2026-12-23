# SAPForge

SAPForge is a web-based ERP configurator that builds and packages a standalone, modular ERP web application (inspired by SAP workflows and transaction codes) tailored to a company's selected modules, currency, VAT rate, custom fields, and initial user roles.

Instead of manually maintaining a monolithic setup for every deployment, you configure the parameters in the browser, preview the interface and generated SQL schema live, test an isolated instance in the built-in sandbox, and export either a local installation or a portable `.zip` archive.

**Live Demo:** [sapforge.onrender.com](https://sapforge.onrender.com) *(hosted on Render free tier — first load may take 30–50 seconds after inactivity)*

## Screenshots

<table>
  <tr>
    <td width="50%" align="center">
      <img src="assets/screenshots/portal-configurator.png" alt="SAPForge Portal Configurator" />
      <br /><sub>Configurator &amp; Live Preview</sub>
    </td>
    <td width="50%" align="center">
      <img src="assets/screenshots/portal-sql-schema.png" alt="Live SQL Schema Inspector" />
      <br /><sub>Single-Source SQL Schema</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="assets/screenshots/erp-launchpad.png" alt="ERP Launchpad" />
      <br /><sub>ERP Launchpad (Sandbox)</sub>
    </td>
    <td width="50%" align="center">
      <img src="assets/screenshots/erp-fi-ledger.png" alt="FI Double-Entry Journal Entry" />
      <br /><sub>FI Ledger &amp; Charts (<code>FB50</code>)</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="assets/screenshots/erp-mm-stock.png" alt="MM Stock Overview" />
      <br /><sub>Stock Overview (<code>MMBE</code>)</sub>
    </td>
    <td width="50%" align="center">
      <img src="assets/screenshots/erp-sd-invoices.png" alt="SD Billing Documents & e-Invoice" />
      <br /><sub>Billing &amp; e-Fatura (<code>VF01</code> / <code>VF11</code>)</sub>
    </td>
  </tr>
</table>

## Scope and Limitations

- **Independent project:** SAPForge is not official SAP software and is not affiliated with SAP SE. Transaction codes (`MM01`, `MIGO`, `FB50`, etc.) and workflows are modeled after common ERP conventions.
- **e-Fatura output:** `VF01` generates UBL-TR 1.2 (`TEMELFATURA`) XML files as **unsigned drafts**. Legal submission in Turkey requires XAdES signing with a Mali Mühür / e-Signature and transmission through a GİB-authorised integrator. `SU01` includes an integrator configuration panel (`DRY_RUN` simulation by default, or an HTTPS `WEBHOOK` endpoint with SSRF filtering).

## Features

- **5 selectable modules + Admin (`17` T-Codes):**
  - **MM (Materials Management):** `MM01` Materials, `MIGO` Goods Movements (`101/102`, `201/202`, `261/262`, `311/312`, `551/552`, `561/562`, `601/602`), `MB51` Material Documents, `MMBE` Stock Overview by storage location (`0001`/`0002`/`0003`) with moving-average price (MAP) valuation, `ME21N` Purchase Orders, `XK01` Vendors.
  - **SD (Sales & Distribution):** `XD01` Customers, `VA01` Sales Orders (with automatic `601` delivery GI on shipment when linked to materials), `VF01` Invoices (printable view, UBL-TR 1.2 XML export, integrator dispatch log, `VF11` cancellation with FI reversal).
  - **FI (Financial Accounting):** `FB50` double-entry journal entry grid on the Turkish Uniform Chart of Accounts (20 accounts, integer minor-unit storage), `FB03` document display & reversal (`RV`), `F.01` trial balance.
  - **HR (Human Resources):** `PA30` Employees and Leave Requests (`PENDING`, `APPROVED`, `REJECTED`, `CANCELLED` with safe revert transitions).
  - **PP (Production Planning):** `CS01` Bills of Materials (BOM) and `CO01` Work Orders (with reopen support).
  - **Admin:** `SU01` User & RBAC management, JSON backup export (secrets masked/stripped), audit logs, e-Fatura integrator settings, and LAN access addresses.
- **Atomic number ranges:** Dedicated `number_ranges` service for `FI_DOC`, `MAT_DOC`, `PO`, `SO`, `WO`, `EMP`, and 16-character `INVOICE` numbers (`<3-char series><year><9-digit sequence>`).
- **Safe workflow reversals & edits:** `PUT` editing across master and open transaction records; strict state-machine guards preventing direct overwrites of `RECEIVED` POs, `SHIPPED`/`INVOICED` sales orders, and `COMPLETED` work orders. Reversals atomically post opposite `102`/`602`/`RV` entries.
- **Single-source database schema:** Migrations under `erp-template/server/db/migrations/` drive runtime creation, `POST /api/preview-schema`, and the generated `db/schema.sql` inside exported ZIPs.
- **Zero-dependency SQLite runtime + optional PostgreSQL:** Generated ERP packages run on Node.js 22.5+ built-in `node:sqlite` without `npm install`. Selecting PostgreSQL adds `docker-compose.yml`, `Dockerfile`, and `.env.example` (launchers fall back cleanly to SQLite if Docker is not installed).
- **Live isolated sandbox:** Test your configured ERP in-browser under `/sandbox/<id>/` with an isolated temporary config and SQLite database (auto-reaped after 20 minutes idle).
- **PWA & LAN ready:** Exported ERPs expose `/manifest.webmanifest`, `/app-icon.svg`, and `/sw.js` for standalone desktop installation via Edge/Chrome, and detect/display office LAN URLs on startup and in `SU01`.
- **Security controls:** Salted `scrypt` password hashes, forced first-login password change (disabled in sandbox), 5-attempt lockout (`423`), per-IP rate limiting (`429`), strict module-role authorization (`VIEWER` is read-only), HS256 algorithm verification, security headers/CSP, same-origin CORS default (`ALLOWED_ORIGINS` opt-in), SSRF and DNS checks on integrator webhooks, loopback-only guard on local folder installs, field-level change documents, and structured JSON request logs (`X-Request-Id`).
- **API documentation:** OpenAPI 3.1 specification served at `GET /api/openapi.json` inside every generated ERP.
- **Bilingual UI:** Full Turkish and English support across the configurator, live preview, setup guides (`SETUP.html`), startup launchers, and generated ERP.

## Requirements

- **Node.js** `>= 22.5.0` (Node 24 recommended; required for built-in `node:sqlite`)
- **Docker Desktop** (optional, only if you want to run PostgreSQL + Docker Compose)

## Quick Start

```bash
npm run setup
npm run build
npm start
```

Open `http://localhost:3001` in your browser. On Windows, you can also double-click `start-sapforge.bat` after building.

For exported `.zip` packages on Windows, extract the archive to a folder first, then double-click `start-desktop.vbs` (silent background server + app window) or `start.bat` (console log mode).

## Development & Verification

```bash
npm run dev:portal:server   # Portal API on :3001 (watch mode)
npm run dev:portal:client   # Portal Vite dev server on :5173
npm run dev:erp:client      # ERP client dev server

npm test                    # Unit & integration tests (node:test + vitest)
npm run smoke               # End-to-end smoke test against generated ERP
npm run ci                  # format:check + lint + typecheck + build + test
```

## Project Layout

```text
.
├── erp-template/
│   ├── client/             # React 19 + Vite + Tailwind CSS ERP interface
│   └── server/             # Zero-dependency Node.js ERP backend, migrations, services & tests
├── portal/
│   ├── client/             # Configurator UI, live preview & schema inspector
│   └── server/             # Express 5 API, ZIP/local generator, sandbox proxy & tests
├── shared/                 # Shared TypeScript contracts & T-Code registry
├── scripts/                # End-to-end smoke test script
├── assets/screenshots/     # Application screenshots
├── Dockerfile              # Multi-stage production container build
└── start-sapforge.bat     # Windows launcher for the portal
```

## License

MIT — see [LICENSE](LICENSE).
