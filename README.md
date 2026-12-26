### SAPForge

<p align="center">
  <a href="https://github.com/GorkemKK/SAPForge/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/GorkemKK/SAPForge/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white">
  <img alt="React" src="https://img.shields.io/badge/React-20232A?logo=react&logoColor=61DAFB">
  <img alt="Node.js" src="https://img.shields.io/badge/Node.js-339933?logo=nodedotjs&logoColor=white">
  <img alt="SQLite / PostgreSQL" src="https://img.shields.io/badge/DB-SQLite%20%2F%20PostgreSQL-4169E1?logo=postgresql&logoColor=white">
  <br>
  <a href="https://sapforge.onrender.com"><img alt="Live Demo" src="https://img.shields.io/badge/Live-Demo-2EA44F"></a>
  <a href="LICENSE"><img alt="License MIT" src="https://img.shields.io/badge/License-MIT-brightgreen"></a>
</p>

SAPForge is a web-based ERP configurator that generates and packages a standalone, modular ERP web application inspired by SAP workflows and transaction codes. You pick the company details, modules, currency, VAT rate, custom fields, and initial user roles in the browser, preview the UI and SQL schema live, test an isolated instance in the built-in sandbox, and export either a local folder install or a portable `.zip` archive.

SAPForge is an independent open-source project and is not affiliated with SAP SE. It is built for demos, learning, and prototyping; review and harden it independently before using it in a production environment.

<table>
  <tr>
    <td width="50%" align="center">
      <img src="assets/screenshots/portal-configurator.png" alt="SAPForge Portal Configurator" />
      <br /><sub>Configurator and Live Preview</sub>
    </td>
    <td width="50%" align="center">
      <img src="assets/screenshots/portal-sql-schema.png" alt="Live SQL Schema Inspector" />
      <br /><sub>Single-Source SQL Schema</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="assets/screenshots/erp-launchpad.png" alt="ERP Launchpad" />
      <br /><sub>ERP Launchpad</sub>
    </td>
    <td width="50%" align="center">
      <img src="assets/screenshots/erp-fi-ledger.png" alt="FI Double-Entry Journal Entry" />
      <br /><sub>FI Ledger and Charts (<code>FB50</code>)</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="assets/screenshots/erp-mm-stock.png" alt="MM Stock Overview" />
      <br /><sub>Stock Overview (<code>MMBE</code>)</sub>
    </td>
    <td width="50%" align="center">
      <img src="assets/screenshots/erp-sd-invoices.png" alt="SD Billing Documents and e-Invoice" />
      <br /><sub>Billing and e-Fatura (<code>VF01</code> / <code>VF11</code>)</sub>
    </td>
  </tr>
</table>

### Live demo and download

You can try the full configurator and sandbox online at [sapforge.onrender.com](https://sapforge.onrender.com). It runs on Render's free tier, so the first request after inactivity takes around 30 to 50 seconds to wake up.

If you just want to run a pre-generated ERP locally without building the portal, grab the latest demo package (`sapforge-demo-erp-*.zip`) from the [Releases page](https://github.com/GorkemKK/SAPForge/releases). Extract the archive to a regular folder first, then run `start-desktop.vbs` or `start.bat` on Windows, or `./start.sh` on macOS and Linux. You only need Node.js 22.5 or newer.

### How it works

The configurator portal (`portal/`) lets you select any combination of five ERP modules across 20 transaction codes: Materials Management (`MM01`, `MIGO`, `MB51`, `MMBE`, `ME21N`, `XK01`, `MIRO`), Sales and Distribution (`XD01`, `VA01`, `VF01`), Financial Accounting (`FB50`, `FB03`, `F.01`, `F-28`, `F-53`), Human Resources (`PA30`), Production Planning (`CS01`, `CO01`), and Administration (`SU01`). Both the portal and the generated ERP support Turkish and English.

Database tables are generated from a single set of migration files under `erp-template/server/db/migrations/`. The same definitions drive live runtime setup, the portal's SQL schema preview, and the `db/schema.sql` file bundled inside exported packages. Exported ERPs default to Node's built-in `node:sqlite` with zero npm dependencies, or you can switch to PostgreSQL 16 with generated `docker-compose.yml` and `Dockerfile` files (Windows launchers fall back to SQLite if Docker is not installed).

Financial postings run as balanced double-entry journal entries on a 22-account Uniform Chart of Accounts using integer minor units, paired with atomic number ranges (`FI_DOC`, `MAT_DOC`, `PO`, `SO`, `WO`, `EMP`, and 16-character invoice IDs) and moving-average price inventory valuation. Goods receipts clear through account `329` into vendor invoices (`MIRO` / `MR8M`), and incoming customer payments (`F-28`) and outgoing vendor payments (`F-53`) track partial and full settlements against open balances. Completed PO receipts (`102`), SD deliveries (`602`), invoices (`VF11`), vendor invoices (`MR8M`), payments, work orders (`CO01`), and HR leave requests (`PA30`) use state-machine reversals instead of direct overwrites.

`VF01` exports unsigned UBL-TR 1.2 (`TEMELFATURA`) XML drafts. Legal e-Fatura submission in Turkey requires XAdES signing with a Mali Muhur or e-Signature and a GIB-authorized integrator. `SU01` includes an integrator panel (`DRY_RUN` simulation by default, or an HTTPS `WEBHOOK` with SSRF filtering) along with RBAC user management, JSON backups, change history, LAN access discovery, and an OpenAPI 3.1 spec at `/api/openapi.json`.

Security defaults include salted `scrypt` password hashing, forced password change on first login (skipped in sandbox mode), 5-attempt account lockout, per-IP rate limiting, role checks per module (`VIEWER` is read-only), HS256 JWT verification, same-origin CORS by default, and loopback-only protection on local folder installs.

### Building from source

You need Node.js 22.5 or newer (Node 24 recommended). Docker Desktop is optional and only needed if you want to run PostgreSQL with Docker Compose.

```bash
git clone https://github.com/GorkemKK/SAPForge.git
cd SAPForge
npm run setup
npm run build
npm start
```

Open `http://localhost:3001` in your browser, or double-click `start-sapforge.bat` on Windows after building.

Run tests:

```bash
npm test
```

Run the end-to-end smoke check against a generated ERP package:

```bash
npm run smoke
```

Run the full CI check (formatting, lint, typecheck, build, and tests):

```bash
npm run ci
```

### License

MIT. See [LICENSE](LICENSE).
