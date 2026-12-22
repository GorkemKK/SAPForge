# SAPForge

[English](#english) | [Türkçe](#türkçe)

### Screenshots / Ekran Görüntüleri

<table>
  <tr>
    <td width="50%" align="center">
      <img src="assets/screenshots/portal-configurator.png" alt="SAPForge Portal Configurator" />
      <br /><sub>Configurator &amp; Live Preview / Yapılandırıcı ve Canlı Önizleme</sub>
    </td>
    <td width="50%" align="center">
      <img src="assets/screenshots/portal-sql-schema.png" alt="Live SQL Schema Inspector" />
      <br /><sub>Single-Source SQL Schema / Tek Kaynak SQL Şeması</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="assets/screenshots/erp-launchpad.png" alt="ERP Launchpad" />
      <br /><sub>ERP Launchpad (Sandbox) / ERP Ana Ekranı</sub>
    </td>
    <td width="50%" align="center">
      <img src="assets/screenshots/erp-fi-ledger.png" alt="FI Double-Entry Journal Entry" />
      <br /><sub>FI Ledger &amp; Charts (<code>FB50</code>) / Çift Taraflı Muhasebe ve Grafikler</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="assets/screenshots/erp-mm-stock.png" alt="MM Stock Overview" />
      <br /><sub>Stock Overview (<code>MMBE</code>) / Depo Bazlı Stok Görünümü</sub>
    </td>
    <td width="50%" align="center">
      <img src="assets/screenshots/erp-sd-invoices.png" alt="SD Billing Documents & e-Invoice" />
      <br /><sub>Billing &amp; e-Fatura (<code>VF01</code> / <code>VF11</code>) / Fatura ve e-Fatura</sub>
    </td>
  </tr>
</table>

---

## English

SAPForge is a web-based ERP configurator that builds and packages a standalone, modular ERP web application (inspired by SAP workflows and transaction codes) tailored to a company's selected modules, currency, VAT rate, custom fields, and initial user roles.

Instead of manually maintaining a monolithic setup for every deployment, you configure the parameters in the browser, preview the interface and generated SQL schema live, test an isolated instance in the built-in sandbox, and export either a local installation or a portable `.zip` archive.

### Scope and Limitations

- **Independent project:** SAPForge is not official SAP software and is not affiliated with SAP SE. Transaction codes (`MM01`, `MIGO`, `FB50`, etc.) and workflows are modeled after common ERP conventions.
- **e-Fatura output:** `VF01` generates UBL-TR 1.2 (`TEMELFATURA`) XML files as **unsigned drafts**. Legal submission in Turkey requires XAdES signing with a Mali Mühür / e-Signature and transmission through a GİB-authorised integrator. `SU01` includes an integrator configuration panel (`DRY_RUN` simulation by default, or an HTTPS `WEBHOOK` endpoint with SSRF filtering).

### Features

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
- **Bilingual UI:** Full Turkish and English support across the configurator, live preview, setup guides (`KURULUM.html`), startup launchers, and generated ERP.

### Requirements

- **Node.js** `>= 22.5.0` (Node 24 recommended; required for built-in `node:sqlite`)
- **Docker Desktop** (optional, only if you want to run PostgreSQL + Docker Compose)

### Quick Start

```bash
npm run setup
npm run build
npm start
```

Open `http://localhost:3001` in your browser. On Windows, you can also double-click `SAPForge-Baslat.bat` after building.

For exported `.zip` packages on Windows, extract the archive to a folder first, then double-click `ERP-Masaustu-Baslat.vbs` (silent background server + app window) or `baslat.bat` (console log mode).

### Development & Verification

```bash
npm run dev:portal:server   # Portal API on :3001 (watch mode)
npm run dev:portal:client   # Portal Vite dev server on :5173
npm run dev:erp:client      # ERP client dev server

npm test                    # Unit & integration tests (node:test + vitest)
npm run smoke               # End-to-end smoke test against generated ERP
npm run ci                  # format:check + lint + typecheck + test + build
```

### Project Layout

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
└── SAPForge-Baslat.bat     # Windows launcher for the portal
```

### License

MIT — see [LICENSE](LICENSE).

---

## Türkçe

SAPForge; bir şirketin seçtiği modüllere, para birimine, KDV oranına, özel alanlara ve kullanıcı rollerine göre özelleştirilmiş, bağımsız ve modüler bir ERP uygulaması (SAP iş akışları ve işlem kodları mantığında) üreten web tabanlı bir yapılandırma aracıdır.

Her kurulum için ayrı kod tabanı düzenlemek yerine parametreleri tarayıcıdan girer, arayüzü ve üretilecek SQL şemasını canlı inceler, yerleşik sandbox ortamında gerçek uygulamayı test eder ve çıktıyı yerel klasöre kurabilir veya taşınabilir `.zip` paketi olarak indirebilirsiniz.

### Kapsam ve Sınırlar

- **Bağımsız proje:** SAPForge resmi bir SAP yazılımı değildir ve SAP SE ile bağlantısı yoktur. İşlem kodları (`MM01`, `MIGO`, `FB50` vb.) ve akışlar yaygın ERP standartları örnek alınarak geliştirilmiştir.
- **e-Fatura çıktısı:** `VF01` üzerinden indirilen UBL-TR 1.2 (`TEMELFATURA`) XML dosyaları **imzasız taslak** niteliğindedir. Yasal gönderim için Mali Mühür / e-İmza ile XAdES imzalama ve GİB lisanslı bir özel entegratör gerekir. `SU01` altında entegratör ayar ekranı (`DRY_RUN` simülasyon varsayılan veya SSRF kontrollü `WEBHOOK`) ve gönderim geçmişi bulunur.

### Özellikler

- **5 seçilebilir modül + Yönetim (`17` işlem kodu):**
  - **MM (Malzeme Yönetimi):** `MM01` Malzemeler, `MIGO` Hareket Türleri (`101/102`, `201/202`, `261/262`, `311/312`, `551/552`, `561/562`, `601/602`), `MB51` Malzeme Belgeleri, `MMBE` Depo Yeri Bazlı Stok (`0001`/`0002`/`0003`) ve ağırlıklı ortalama fiyat (MAP) değerlemesi, `ME21N` Satın Alma Siparişleri, `XK01` Tedarikçiler.
  - **SD (Satış ve Dağıtım):** `XD01` Müşteriler, `VA01` Satış Siparişleri (malzemeli sevkiyatta otomatik `601` çıkış), `VF01` Faturalar (yazdırılabilir görünüm, UBL-TR 1.2 XML indirme, entegratör gönderim kaydı, `VF11` fatura iptali ve FI ters kayıt).
  - **FI (Finansal Muhasebe):** Tekdüzen Hesap Planı (20 hesap, tam sayı kuruş saklama) üzerinde `FB50` çift taraflı yevmiye ekranı, `FB03` belge görüntüleme ve ters kayıt (`RV`), `F.01` mizan.
  - **HR (İnsan Kaynakları):** `PA30` Personel ve İzin Yönetimi (`PENDING`, `APPROVED`, `REJECTED`, `CANCELLED` ve geri alma desteği).
  - **PP (Üretim Planlama):** `CS01` Ürün Reçeteleri (BOM) ve `CO01` İş Emirleri (yeniden açma desteğiyle).
  - **Yönetim:** `SU01` Kullanıcı ve rol (RBAC) yönetimi, anahtarları maskelenmiş JSON yedekleme, denetim kayıtları, e-Fatura entegratör ayarları ve ofis ağı (LAN) erişim adresleri.
- **Atomik numara aralıkları:** `FI_DOC`, `MAT_DOC`, `PO`, `SO`, `WO`, `EMP` ve 16 haneli `INVOICE` (`<3 hane seri><yıl><9 hane sıra>`) için `number_ranges` servisi.
- **Güvenli düzenleme ve ters kayıt:** Açık kayıtlarda `PUT` düzenleme; `RECEIVED` satın alma, `SHIPPED`/`INVOICED` satış siparişi ve `COMPLETED` iş emirlerinin doğrudan üzerine yazılmasını engelleyen durum makinesi koruması. Geri alma işlemleri ilgili `102`/`602`/`RV` kayıtlarını atomik olarak oluşturur.
- **Tek kaynak veritabanı şeması:** `erp-template/server/db/migrations/` altındaki migrasyonlar hem çalışma zamanında, hem `POST /api/preview-schema` önizlemesinde hem de üretilen ZIP içindeki `db/schema.sql` dosyasında doğrudan kullanılır.
- **Bağımlılıksız SQLite + opsiyonel PostgreSQL:** İndirilen ERP paketi Node.js 22.5+ yerleşik `node:sqlite` modülüyle `npm install` gerektirmeden çalışır. PostgreSQL seçilirse `docker-compose.yml`, `Dockerfile` ve `.env.example` eklenir (Docker kurulu değilse başlatıcılar SQLite ile açılma seçeneği sunar).
- **Canlı izole sandbox:** Yapılandırılan ERP `/sandbox/<id>/` altında geçici ayar ve SQLite veritabanıyla tarayıcıda denenebilir (20 dakika boşta kaldığında otomatik temizlenir).
- **PWA ve ofis içi LAN erişimi:** Üretilen ERP `/manifest.webmanifest`, `/app-icon.svg` ve `/sw.js` uçlarıyla Edge/Chrome üzerinden bağımsız masaüstü uygulaması olarak kurulabilir; açılışta ve `SU01` ekranında yerel ağ adreslerini gösterir.
- **Güvenlik kontrolleri:** Tuzlanmış `scrypt` şifre özetleme, ilk girişte zorunlu şifre değişimi (sandbox hariç), 5 hatalı denemede hesap kilidi (`423`), IP bazlı hız sınırı (`429`), modül bazlı rol yetkilendirmesi (`VIEWER` salt okunur), HS256 algoritma doğrulaması, güvenlik başlıkları/CSP, varsayılan same-origin CORS (`ALLOWED_ORIGINS`), webhook için SSRF ve DNS kontrolü, yerel klasör kurulumunda loopback kısıtlaması, alan bazlı değişiklik belgeleri ve yapılandırılmış JSON istek logları (`X-Request-Id`).
- **API dokümantasyonu:** Her ERP örneğinde `GET /api/openapi.json` adresinde OpenAPI 3.1 tanımı sunulur.
- **Çift dil desteği:** Yapılandırıcı, canlı önizleme, kurulum rehberi (`KURULUM.html`), başlatıcılar ve üretilen ERP Türkçe ve İngilizce çalışır.

### Gereksinimler

- **Node.js** `>= 22.5.0` (yerleşik `node:sqlite` için Node 24 önerilir)
- **Docker Desktop** (isteğe bağlı, yalnızca PostgreSQL + Docker Compose kullanılacaksa)

### Hızlı Başlangıç

```bash
npm run setup
npm run build
npm start
```

Tarayıcıda `http://localhost:3001` adresini açın. Windows'ta derleme sonrasında `SAPForge-Baslat.bat` dosyasına çift tıklayarak da başlatabilirsiniz.

İndirilen `.zip` paketini Windows'ta çalıştırmadan önce arşivi bir klasöre çıkartın; ardından `ERP-Masaustu-Baslat.vbs` (arka plan sunucusu + uygulama penceresi) veya `baslat.bat` (konsol kayıt modu) dosyasını çalıştırın.

### Geliştirme ve Doğrulama

```bash
npm run dev:portal:server   # Portal API :3001 (watch modu)
npm run dev:portal:client   # Portal Vite arayüzü :5173
npm run dev:erp:client      # ERP arayüzü geliştirme sunucusu

npm test                    # Birim ve entegrasyon testleri (node:test + vitest)
npm run smoke               # Üretilen ERP üzerinde uçtan uca duman testi
npm run ci                  # format:check + lint + typecheck + test + build
```

### Dizin Yapısı

```text
.
├── erp-template/
│   ├── client/             # React 19 + Vite + Tailwind CSS ERP arayüzü
│   └── server/             # Bağımlılıksız Node.js ERP sunucusu, migrasyonlar, servisler ve testler
├── portal/
│   ├── client/             # Yapılandırıcı arayüz, canlı önizleme ve şema denetleyicisi
│   └── server/             # Express 5 API, ZIP/yerel kurulum üreteci, sandbox vekili ve testler
├── shared/                 # Ortak TypeScript tipleri ve T-Code kayıt listesi
├── scripts/                # Uçtan uca duman testi betiği
├── assets/screenshots/     # Uygulama ekran görüntüleri
├── Dockerfile              # Çok aşamalı konteyner derlemesi
└── SAPForge-Baslat.bat     # Windows portal başlatıcısı
```

### Lisans

MIT — ayrıntılar için [LICENSE](LICENSE).
