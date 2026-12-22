# SAPForge

[English](README.md) | **Türkçe**

SAPForge; bir şirketin seçtiği modüllere, para birimine, KDV oranına, özel alanlara ve kullanıcı rollerine göre özelleştirilmiş, bağımsız ve modüler bir ERP uygulaması (SAP iş akışları ve işlem kodları mantığında) üreten web tabanlı bir yapılandırma aracıdır.

Her kurulum için ayrı kod tabanı düzenlemek yerine parametreleri tarayıcıdan girer, arayüzü ve üretilecek SQL şemasını canlı inceler, yerleşik sandbox ortamında gerçek uygulamayı test eder ve çıktıyı yerel klasöre kurabilir veya taşınabilir `.zip` paketi olarak indirebilirsiniz.

## Ekran Görüntüleri

<table>
  <tr>
    <td width="50%" align="center">
      <img src="assets/screenshots/portal-configurator.png" alt="SAPForge Portal Yapılandırıcı" />
      <br /><sub>Yapılandırıcı ve Canlı Önizleme</sub>
    </td>
    <td width="50%" align="center">
      <img src="assets/screenshots/portal-sql-schema.png" alt="Canlı SQL Şeması" />
      <br /><sub>Tek Kaynak SQL Şeması</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="assets/screenshots/erp-launchpad.png" alt="ERP Ana Ekranı" />
      <br /><sub>ERP Launchpad (Sandbox)</sub>
    </td>
    <td width="50%" align="center">
      <img src="assets/screenshots/erp-fi-ledger.png" alt="FI Çift Taraflı Yevmiye Kaydı" />
      <br /><sub>Çift Taraflı Muhasebe ve Grafikler (<code>FB50</code>)</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="assets/screenshots/erp-mm-stock.png" alt="MM Stok Genel Görünümü" />
      <br /><sub>Depo Bazlı Stok Görünümü (<code>MMBE</code>)</sub>
    </td>
    <td width="50%" align="center">
      <img src="assets/screenshots/erp-sd-invoices.png" alt="SD Faturalar ve e-Fatura" />
      <br /><sub>Fatura ve e-Fatura (<code>VF01</code> / <code>VF11</code>)</sub>
    </td>
  </tr>
</table>

## Kapsam ve Sınırlar

- **Bağımsız proje:** SAPForge resmi bir SAP yazılımı değildir ve SAP SE ile bağlantısı yoktur. İşlem kodları (`MM01`, `MIGO`, `FB50` vb.) ve akışlar yaygın ERP standartları örnek alınarak geliştirilmiştir.
- **e-Fatura çıktısı:** `VF01` üzerinden indirilen UBL-TR 1.2 (`TEMELFATURA`) XML dosyaları **imzasız taslak** niteliğindedir. Yasal gönderim için Mali Mühür / e-İmza ile XAdES imzalama ve GİB lisanslı bir özel entegratör gerekir. `SU01` altında entegratör ayar ekranı (`DRY_RUN` simülasyon varsayılan veya SSRF kontrollü `WEBHOOK`) ve gönderim geçmişi bulunur.

## Özellikler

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

## Gereksinimler

- **Node.js** `>= 22.5.0` (yerleşik `node:sqlite` için Node 24 önerilir)
- **Docker Desktop** (isteğe bağlı, yalnızca PostgreSQL + Docker Compose kullanılacaksa)

## Hızlı Başlangıç

```bash
npm run setup
npm run build
npm start
```

Tarayıcıda `http://localhost:3001` adresini açın. Windows'ta derleme sonrasında `SAPForge-Baslat.bat` dosyasına çift tıklayarak da başlatabilirsiniz.

İndirilen `.zip` paketini Windows'ta çalıştırmadan önce arşivi bir klasöre çıkartın; ardından `ERP-Masaustu-Baslat.vbs` (arka plan sunucusu + uygulama penceresi) veya `baslat.bat` (konsol kayıt modu) dosyasını çalıştırın.

## Geliştirme ve Doğrulama

```bash
npm run dev:portal:server   # Portal API :3001 (watch modu)
npm run dev:portal:client   # Portal Vite arayüzü :5173
npm run dev:erp:client      # ERP arayüzü geliştirme sunucusu

npm test                    # Birim ve entegrasyon testleri (node:test + vitest)
npm run smoke               # Üretilen ERP üzerinde uçtan uca duman testi
npm run ci                  # format:check + lint + typecheck + build + test
```

## Dizin Yapısı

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

## Lisans

MIT — ayrıntılar için [LICENSE](LICENSE).
