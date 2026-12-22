import { TCODE_REGISTRY, type SapForgeConfig } from '../../../shared/types.js';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getModuleMeta(mod: string, isEn: boolean): { name: string; badge: string } {
  switch (mod) {
    case 'MM':
      return {
        name: isEn ? 'Materials & Inventory (MM)' : 'Malzeme & Stok Yönetimi (MM)',
        badge: 'MM',
      };
    case 'SD':
      return {
        name: isEn ? 'Sales & Distribution (SD)' : 'Satış & Dağıtım (SD)',
        badge: 'SD',
      };
    case 'FI':
      return {
        name: isEn ? 'Finance & Accounting (FI)' : 'Finans & Muhasebe (FI)',
        badge: 'FI',
      };
    case 'HR':
      return {
        name: isEn ? 'Human Resources (HR)' : 'İnsan Kaynakları (HR)',
        badge: 'HR',
      };
    case 'PP':
      return {
        name: isEn ? 'Production Planning (PP)' : 'Üretim Planlama (PP)',
        badge: 'PP',
      };
    default:
      return { name: mod, badge: mod };
  }
}

function renderCodeBlock(cmd: string, label: string, copyLabel: string): string {
  return `
    <div class="code-block">
      <div class="code-header">
        <span class="code-label">${escapeHtml(label)}</span>
        <button type="button" class="copy-btn" onclick="copyCmd(this)">${escapeHtml(copyLabel)}</button>
      </div>
      <pre><code>${escapeHtml(cmd)}</code></pre>
    </div>`;
}

export function generateGuideHtml(config: SapForgeConfig, activeTables: string[] = []): string {
  const isEn = config.localization.language === 'en';
  const copyLabel = isEn ? 'Copy' : 'Kopyala';
  const copiedLabel = isEn ? 'Copied' : 'Kopyalandı';

  const companyName = escapeHtml(config.company.name);
  const appTitle = escapeHtml(config.deployment.appTitle);
  const companyCode = escapeHtml(config.company.companyCode);
  const sector = escapeHtml(config.company.sector);
  const slug = escapeHtml(config.company.slug);
  const port = config.deployment.port;
  const isPostgres = config.deployment.dbType === 'postgres';
  const primaryColor = /^#[0-9a-fA-F]{6}$/.test(config.company.primaryColor)
    ? config.company.primaryColor
    : '#0A6ED1';
  const logoText = escapeHtml(config.company.logoText);

  const modSet = new Set<string>(config.modules);
  const activeTcodes = TCODE_REGISTRY.filter(
    (t) => t.module === 'CORE' || t.module === 'ADMIN' || modSet.has(t.module)
  );
  const primaryAdmin = config.users.find((u) => u.role === 'ADMIN') ?? config.users[0];

  const logoHtml =
    config.company.logoDataUrl && config.company.logoDataUrl.startsWith('data:image/')
      ? `<img src="${escapeHtml(config.company.logoDataUrl)}" alt="${companyName}" class="brand-logo-img" />`
      : `<div class="brand-monogram">${logoText}</div>`;

  const tcodeRows = activeTcodes
    .map(
      (t) => `
      <tr>
        <td><span class="tcode-badge">${escapeHtml(t.code)}</span></td>
        <td><span class="mod-pill">${escapeHtml(t.module)}</span></td>
        <td><strong>${escapeHtml(isEn ? t.titleEn : t.titleTr)}</strong></td>
        <td class="muted">${escapeHtml(isEn ? t.descriptionEn : t.descriptionTr)}</td>
      </tr>`
    )
    .join('\n');

  const userRows = config.users
    .map(
      (u) => `
      <tr>
        <td><strong>${escapeHtml(u.name)}</strong></td>
        <td><code>${escapeHtml(u.email)}</code></td>
        <td><code>${escapeHtml(u.password)}</code></td>
        <td><span class="role-pill">${escapeHtml(u.role)}</span></td>
        <td>${escapeHtml(u.department)}</td>
      </tr>`
    )
    .join('\n');

  const moduleBadges = config.modules
    .map((m) => `<span class="hero-chip">${escapeHtml(getModuleMeta(m, isEn).name)}</span>`)
    .join('');

  const tablePills = activeTables
    .map((t) => `<code class="table-pill">${escapeHtml(t)}</code>`)
    .join(' ');

  const firewallCmd = `netsh advfirewall firewall add rule name="SAPForge ERP" dir=in action=allow protocol=TCP localport=${port}`;

  const networkDeploySection = isEn
    ? `
    <section class="card">
      <h2>Office LAN Multi-User &amp; Cloud Deployment</h2>
      <p class="muted">Choose the deployment model that best fits your team size and network topology:</p>

      <div class="deploy-grid">
        <div class="deploy-box">
          <div class="deploy-tag">OPTION 1 · LAN / WI-FI</div>
          <h3>Office Network (Zero Client Setup)</h3>
          <p>Install the ERP on <strong>one</strong> office computer or local server. Other team members on the same Wi-Fi/LAN simply open the LAN address shown in the startup console or inside <code>SU01</code> (e.g., <code>http://192.168.1.50:${port}</code>) in their browser — no installation required on client PCs.</p>
          <p class="muted"><strong>Capacity:</strong> Built-in SQLite comfortably handles roughly <strong>10–30 concurrent office users</strong>. Switch to PostgreSQL for heavier concurrent workloads.</p>
          ${renderCodeBlock(firewallCmd, 'Windows Firewall Rule (Run as Admin)', copyLabel)}
        </div>

        <div class="deploy-box">
          <div class="deploy-tag">OPTION 2 · ON-PREMISE + VPN</div>
          <h3>Private Office Server &amp; Remote Staff</h3>
          <p>Keep the ERP server strictly inside your company network (do <strong>not</strong> expose port <code>${port}</code> directly to the public internet). Remote staff and branch offices connect securely over <strong>WireGuard</strong> or <strong>Tailscale</strong> VPN using the internal IP address.</p>
          <p class="muted">Best balance of data sovereignty, low maintenance, and encrypted remote access.</p>
        </div>

        <div class="deploy-box">
          <div class="deploy-tag">OPTION 3 · CLOUD VPS + HTTPS</div>
          <h3>Public Domain &amp; Multi-Branch Access</h3>
          <p>Deploy with <strong>PostgreSQL + Docker Compose</strong> on a VPS (Hetzner, AWS, Azure, or local datacenter) behind a reverse proxy such as <strong>Nginx</strong> or <strong>Caddy</strong> with automatic TLS/HTTPS (e.g., <code>https://erp.yourcompany.com</code>) so every branch shares the same database globally.</p>
          <p class="muted">Always change initial passwords in <code>SU01</code> and set a strong <code>APP_SECRET</code> before going live.</p>
        </div>
      </div>
    </section>`
    : `
    <section class="card">
      <h2>Ofis İçi Çoklu Kullanıcı (LAN) &amp; Sunucuya Yayınlama</h2>
      <p class="muted">Ekip büyüklüğünüze ve ağ yapınıza en uygun çalışma modelini seçebilirsiniz:</p>

      <div class="deploy-grid">
        <div class="deploy-box">
          <div class="deploy-tag">SEÇENEK 1 · OFİS AĞI (LAN / WI-FI)</div>
          <h3>Tek Kurulumla Ofis İçi Paylaşım</h3>
          <p>ERP’yi ofisteki <strong>tek bir bilgisayara veya yerel sunucuya</strong> kurun. Aynı ağdaki (Wi-Fi/Ethernet) diğer çalışanlar hiçbir kurulum yapmadan tarayıcılarından konsolda veya <code>SU01</code> panelinde görünen LAN adresini (örn. <code>http://192.168.1.50:${port}</code>) açabilir.</p>
          <p class="muted"><strong>Kapasite:</strong> Dahili SQLite yaklaşık <strong>10–30 eşzamanlı ofis kullanıcısı</strong> için uygundur. Daha yoğun kullanım için PostgreSQL önerilir.</p>
          ${renderCodeBlock(firewallCmd, 'Windows Güvenlik Duvarı Kuralı (Yönetici)', copyLabel)}
        </div>

        <div class="deploy-box">
          <div class="deploy-tag">SEÇENEK 2 · ŞİRKET İÇİ SUNUCU + VPN</div>
          <h3>Güvenli Uzaktan &amp; Şube Erişimi</h3>
          <p>ERP’yi doğrudan internete açmak yerine şirket içi ağda tutun (<code>${port}</code> portunu dış ağa yönlendirmeyin). Uzaktan çalışanlar ve şubeler <strong>WireGuard</strong> veya <strong>Tailscale</strong> VPN üzerinden iç IP adresiyle şifreli olarak bağlanır.</p>
          <p class="muted">Veri egemenliği, düşük bakım maliyeti ve yüksek güvenlik dengesi sağlar.</p>
        </div>

        <div class="deploy-box">
          <div class="deploy-tag">SEÇENEK 3 · BULUT SUNUCU + HTTPS</div>
          <h3>Alan Adı ile Dünya Çapında Erişim</h3>
          <p><strong>PostgreSQL + Docker Compose</strong> yapısını bir VPS sunucuda (Hetzner, AWS, Azure veya yerel veri merkezi) <strong>Nginx</strong> ya da <strong>Caddy</strong> ters proxy ve HTTPS (örn. <code>https://erp.sirketadi.com</code>) arkasında yayınlayın; tüm şubeler tek merkezi veritabanında çalışsın.</p>
          <p class="muted">Yayınlamadan önce <code>SU01</code> üzerinden varsayılan parolaları değiştirin ve güçlü bir <code>APP_SECRET</code> tanımlayın.</p>
        </div>
      </div>
    </section>`;

  const customFieldsSection =
    config.customFields.length > 0
      ? `
      <section class="card">
        <h2>${isEn ? `Configured Custom Fields (${config.customFields.length})` : `Tanımlı Özel Alanlar (${config.customFields.length})`}</h2>
        <table>
          <thead>
            <tr>
              <th>${isEn ? 'Entity' : 'Varlık'}</th>
              <th>${isEn ? 'Key' : 'Anahtar'}</th>
              <th>${isEn ? 'Label' : 'Etiket'}</th>
              <th>${isEn ? 'Type' : 'Tür'}</th>
              <th>${isEn ? 'Required' : 'Zorunlu'}</th>
            </tr>
          </thead>
          <tbody>
            ${config.customFields
              .map(
                (f) => `
              <tr>
                <td>${
                  f.entity === 'material'
                    ? isEn
                      ? 'Material (MM01)'
                      : 'Malzeme (MM01)'
                    : isEn
                      ? 'Customer (XD01)'
                      : 'Müşteri (XD01)'
                }</td>
                <td><code>${escapeHtml(f.key)}</code></td>
                <td>${escapeHtml(f.label)}</td>
                <td>${escapeHtml(f.type)}</td>
                <td>${f.required ? (isEn ? 'Yes' : 'Evet') : isEn ? 'No' : 'Hayır'}</td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </section>`
      : '';

  const winExtractWarning = isEn
    ? `<div class="alert-danger">
        <strong>Important — Step 1: Extract the ZIP / WinRAR Archive First</strong>
        <p>Do <strong>not</strong> double-click <code>baslat.bat</code> or <code>ERP-Masaustu-Baslat.vbs</code> directly inside WinRAR or Windows ZIP preview. First right-click the archive and choose <em>Extract All</em> / <em>Extract to Folder</em>. Running scripts inside an archive runs from a temporary folder without <code>server.mjs</code> and will fail.</p>
      </div>`
    : `<div class="alert-danger">
        <strong>Önemli — Adım 1: WinRAR / ZIP Arşivini Klasöre Çıkartın</strong>
        <p><code>baslat.bat</code> veya <code>ERP-Masaustu-Baslat.vbs</code> dosyasını WinRAR ya da Windows ZIP önizlemesi içinden <strong>doğrudan çalıştırmayın</strong>. Önce arşive sağ tıklayıp <em>Klasöre Çıkart / Tümünü Ayıkla</em> seçeneğiyle kalıcı bir klasöre çıkarın; aksi halde arşiv içinden çalışan betik <code>server.mjs</code> dosyasını bulamaz.</p>
      </div>`;

  const sqliteWindowsSteps = `
    ${winExtractWarning}
    <div class="alert-success">
      <strong>${isEn ? 'No Terminal or Database Setup Required' : 'Komut Satırı veya Veritabanı Kurulumu Gerekmez'}</strong>
      <p>${
        isEn
          ? 'This package uses Node.js built-in SQLite. Just extract the ZIP folder and double-click to start.'
          : 'Bu paket Node.js dahili SQLite veritabanını kullanır. Arşivi klasöre çıkartıp çift tıklamanız yeterlidir.'
      }</p>
    </div>
    <div class="step"><span class="step-num">1</span><div>
      <h3>${isEn ? 'Double-Click ERP-Masaustu-Baslat.vbs (Recommended)' : 'ERP-Masaustu-Baslat.vbs Dosyasına Çift Tıklayın (Önerilen)'}</h3>
      <p>${
        isEn
          ? `Inside the extracted folder, double-click <code>ERP-Masaustu-Baslat.vbs</code>. It starts the ERP server silently (no black CMD window) and opens <code>http://localhost:${port}</code> in a clean desktop window.`
          : `Çıkarttığınız klasörde <code>ERP-Masaustu-Baslat.vbs</code> dosyasına çift tıklayın. Siyah komut penceresi açmadan arka planda sunucuyu başlatır ve <code>http://localhost:${port}</code> adresini temiz bir masaüstü penceresinde açar.`
      }</p>
      <p class="muted">${
        isEn
          ? 'Prefer to see live startup logs? Double-click <code>baslat.bat</code> instead.'
          : 'Canlı başlangıç kayıtlarını görmek isterseniz bunun yerine <code>baslat.bat</code> dosyasına çift tıklayabilirsiniz.'
      }</p>
    </div></div>
    <div class="step"><span class="step-num">2</span><div>
      <h3>${isEn ? 'Install as a Standalone Desktop App (PWA)' : 'Bağımsız Masaüstü Uygulaması Olarak Kurun (PWA)'}</h3>
      <p>${
        isEn
          ? 'Once opened in Chrome or Edge, click the <strong>"Install App"</strong> button in the top bar (or the install icon inside the browser address bar) to pin this ERP as a native standalone desktop window — zero Electron overhead.'
          : 'Uygulama Chrome veya Edge\'de açıldığında üst çubuktaki <strong>"Uygulamayı Kur"</strong> butonuna (veya tarayıcı adres çubuğundaki yükleme simgesine) tıklayarak ERP\'yi Electron gerektirmeden bağımsız masaüstü uygulaması olarak sabitleyebilirsiniz.'
      }</p>
    </div></div>
    <div class="step"><span class="step-num">3</span><div>
      <h3>${isEn ? 'If the PC Does Not Have Node.js Yet' : 'Bilgisayarda Node.js Kurulu Değilse'}</h3>
      <p>${
        isEn
          ? 'Only required on a brand-new computer without Node.js: download and install the LTS version (v22.5+ or v24) from <a href="https://nodejs.org/" target="_blank" rel="noopener noreferrer">nodejs.org</a>, then double-click again.'
          : 'Yalnızca Node.js yüklü olmayan yeni bir bilgisayarda: <a href="https://nodejs.org/" target="_blank" rel="noopener noreferrer">nodejs.org</a> adresinden LTS sürümünü (v22.5+ veya v24) kurup tekrar çift tıklayın.'
      }</p>
    </div></div>
    <details class="dev-details">
      <summary>${isEn ? 'Developer / Terminal Commands (Optional)' : 'Geliştirici / Terminal Komutları (İsteğe Bağlı)'}</summary>
      <div class="dev-details-body">
        <p class="muted">${
          isEn
            ? 'Open PowerShell inside the extracted folder (hold <strong>Shift + Right Click</strong> → <em>Open PowerShell window here</em>):'
            : 'Çıkarttığınız klasörün içinde <strong>Shift + Sağ Tık</strong> → <em>PowerShell penceresini burada aç</em> seçeneğini kullanın:'
        }</p>
        ${renderCodeBlock('node -v\nnode check-env.mjs\nnode server.mjs', isEn ? 'PowerShell (Optional)' : 'PowerShell (İsteğe Bağlı)', copyLabel)}
      </div>
    </details>`;

  const sqliteMacSteps = `
    <div class="step"><span class="step-num">1</span><div>
      <h3>${isEn ? 'Verify Node.js Version (v22.5+)' : 'Node.js Sürümünü Doğrulayın (v22.5+)'}</h3>
      ${renderCodeBlock('node -v', 'Terminal', copyLabel)}
      <p class="muted">${isEn ? 'Install from <a href="https://nodejs.org/" target="_blank" rel="noopener noreferrer">nodejs.org</a> or via <code>brew install node</code>.' : '<a href="https://nodejs.org/" target="_blank" rel="noopener noreferrer">nodejs.org</a> adresinden veya <code>brew install node</code> komutuyla kurabilirsiniz.'}</p>
    </div></div>
    <div class="step"><span class="step-num">2</span><div>
      <h3>${isEn ? 'Grant Execute Permission & Start' : 'Çalıştırma İzni Verip Başlatın'}</h3>
      ${renderCodeBlock('chmod +x start.sh\n./start.sh', 'Terminal', copyLabel)}
    </div></div>`;

  const sqliteLinuxSteps = `
    <div class="step"><span class="step-num">1</span><div>
      <h3>${isEn ? 'Verify Node.js Version (v22.5+)' : 'Node.js Sürümünü Doğrulayın (v22.5+)'}</h3>
      ${renderCodeBlock('node -v', 'Bash', copyLabel)}
    </div></div>
    <div class="step"><span class="step-num">2</span><div>
      <h3>${isEn ? 'Start the Application' : 'Uygulamayı Başlatın'}</h3>
      ${renderCodeBlock('chmod +x start.sh\n./start.sh', 'Bash', copyLabel)}
    </div></div>`;

  const dbSlug = slug.replace(/-/g, '_');

  const pgWindowsSteps = `
    ${winExtractWarning}
    <div class="alert-success">
      <strong>${isEn ? 'No Docker? You Can Still Start in 1 Click!' : 'Docker Yok mu? Yine de Tek Tıkla Başlatabilirsiniz!'}</strong>
      <p>${
        isEn
          ? 'This package is configured for PostgreSQL + Docker (<strong>Advanced / IT Team Setup</strong>). If Docker Desktop is not installed on this PC, simply double-click <code>ERP-Masaustu-Baslat.vbs</code> or <code>baslat.bat</code> — it automatically offers 1-click startup using built-in SQLite.'
          : 'Bu paket PostgreSQL + Docker (<strong>İleri Düzey / BT Ekibi Kurulumu</strong>) için yapılandırılmıştır. Bilgisayarınızda Docker Desktop kurulu değilse <code>ERP-Masaustu-Baslat.vbs</code> veya <code>baslat.bat</code> dosyasına çift tıkladığınızda tek tıkla dahili SQLite ile açma seçeneği otomatik sunulur.'
      }</p>
    </div>
    <div class="step"><span class="step-num">1</span><div>
      <h3>${isEn ? 'Install & Start Docker Desktop (Required for PostgreSQL Mode)' : 'Docker Desktop Kurun ve Başlatın (PostgreSQL Modu İçin)'}</h3>
      <p>${
        isEn
          ? 'Download <a href="https://www.docker.com/products/docker-desktop/" target="_blank" rel="noopener noreferrer">Docker Desktop</a>, install it, and wait until the status says <em>Engine running</em>.'
          : '<a href="https://www.docker.com/products/docker-desktop/" target="_blank" rel="noopener noreferrer">Docker Desktop</a> uygulamasını kurup açın ve durum çubuğunda <em>Engine running</em> yazana kadar bekleyin.'
      }</p>
    </div></div>
    <div class="step"><span class="step-num">2</span><div>
      <h3>${isEn ? 'Double-Click ERP-Masaustu-Baslat.vbs or baslat.bat' : 'ERP-Masaustu-Baslat.vbs veya baslat.bat Dosyasına Çift Tıklayın'}</h3>
      <p>${
        isEn
          ? `The launcher automatically runs <code>docker compose up -d --build</code> inside the extracted folder, applies <code>db/schema.sql</code>, and opens <code>http://localhost:${port}</code> in a desktop window. Zero PowerShell commands needed!`
          : `Başlatıcı, çıkarttığınız klasörün içinde otomatik olarak <code>docker compose up -d --build</code> çalıştırır, <code>db/schema.sql</code> şemasını uygular ve <code>http://localhost:${port}</code> adresini masaüstü penceresinde açar. PowerShell yazmanıza gerek yoktur!`
      }</p>
    </div></div>
    <details class="dev-details">
      <summary>${isEn ? 'Developer / IT Team — Manual Terminal Commands (Optional)' : 'Geliştirici / BT Ekibi — Manuel Terminal Komutları (İsteğe Bağlı)'}</summary>
      <div class="dev-details-body">
        <p class="muted">${
          isEn
            ? '<strong>Important:</strong> Open PowerShell <strong>inside</strong> the extracted folder (hold <strong>Shift + Right Click</strong> inside the folder → <em>Open PowerShell window here</em>, or run <code>cd "&lt;folder-path&gt;"</code> first).'
            : '<strong>Önemli:</strong> Komutu mutlaka çıkarttığınız klasörün <strong>içinde</strong> çalıştırın (klasör içinde <strong>Shift + Sağ Tık</strong> → <em>PowerShell penceresini burada aç</em> veya önce <code>cd "&lt;klasor-yolu&gt;"</code> yazın).'
        }</p>
        ${renderCodeBlock('docker compose up -d --build\ndocker compose logs -f app', isEn ? 'Docker Compose (PowerShell)' : 'Docker Compose (PowerShell)', copyLabel)}
        ${renderCodeBlock(
          `npm install\nCopy-Item .env.example .env\n$env:DATABASE_URL="postgres://sapforge:sapforge123@localhost:5432/sapforge_${dbSlug}"\n$env:DB_TYPE="postgres"\nnode check-env.mjs\nnode server.mjs`,
          isEn ? 'Manual Existing PostgreSQL (PowerShell)' : 'Mevcut Yerel PostgreSQL (PowerShell)',
          copyLabel
        )}
      </div>
    </details>`;

  const pgMacSteps = `
    <div class="step"><span class="step-num">1</span><div>
      <h3>${isEn ? 'Recommended: Docker Compose Setup' : 'Önerilen: Docker Compose ile Kurulum'}</h3>
      ${renderCodeBlock('docker compose up -d --build', 'Terminal', copyLabel)}
      <p class="muted">${isEn ? `Open <code>http://localhost:${port}</code> once healthy.` : `Servisler hazır olduğunda <code>http://localhost:${port}</code> adresine gidin.`}</p>
    </div></div>
    <div class="step"><span class="step-num">2</span><div>
      <h3>${isEn ? 'Alternative: Local PostgreSQL (Homebrew)' : 'Alternatif: Yerel PostgreSQL (Homebrew)'}</h3>
      ${renderCodeBlock(
        `brew install postgresql@16\nbrew services start postgresql@16\ncreatedb sapforge_${dbSlug}\nnpm install\nexport DATABASE_URL="postgres://localhost:5432/sapforge_${dbSlug}"\nexport DB_TYPE="postgres"\nnode server.mjs`,
        'Terminal (macOS)',
        copyLabel
      )}
    </div></div>`;

  const pgLinuxSteps = `
    <div class="step"><span class="step-num">1</span><div>
      <h3>${isEn ? 'Recommended: Docker Compose Setup' : 'Önerilen: Docker Compose ile Kurulum'}</h3>
      ${renderCodeBlock('docker compose up -d --build', 'Bash', copyLabel)}
    </div></div>
    <div class="step"><span class="step-num">2</span><div>
      <h3>${isEn ? 'Alternative: Existing PostgreSQL' : 'Alternatif: Mevcut PostgreSQL'}</h3>
      ${renderCodeBlock(
        `psql "$DATABASE_URL" -f db/schema.sql\nnpm install\ncp .env.example .env\nDB_TYPE=postgres DATABASE_URL="postgres://sapforge:sapforge123@localhost:5432/sapforge_${dbSlug}" node server.mjs`,
        'Bash (Linux)',
        copyLabel
      )}
    </div></div>`;

  const osTabWindows = isPostgres ? pgWindowsSteps : sqliteWindowsSteps;
  const osTabMac = isPostgres ? pgMacSteps : sqliteMacSteps;
  const osTabLinux = isPostgres ? pgLinuxSteps : sqliteLinuxSteps;

  return `<!DOCTYPE html>
<html lang="${isEn ? 'en' : 'tr'}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${companyName} — ${isEn ? 'Setup Guide' : 'Kurulum Rehberi'}</title>
  <style>
    :root {
      --brand: ${primaryColor};
      --bg: #f4f6f8;
      --surface: #ffffff;
      --border: #d8dee6;
      --text: #1c2836;
      --muted: #526477;
      --code-bg: #151e28;
      --code-text: #e6edf3;
      --success: #0f766e;
      --warn-bg: #fffbeb;
      --warn-border: #d97706;
      --danger-bg: #fef2f2;
      --danger-border: #dc2626;
      --danger-text: #7f1d1d;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.55;
    }
    .topbar {
      background: #1c2836;
      border-bottom: 4px solid var(--brand);
      color: #fff;
      padding: 24px;
    }
    .topbar-inner {
      max-width: 1020px;
      margin: 0 auto;
      display: flex;
      gap: 18px;
      align-items: center;
      flex-wrap: wrap;
    }
    .brand-monogram {
      width: 56px;
      height: 56px;
      border-radius: 10px;
      background: var(--brand);
      color: #fff;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 20px;
      font-weight: 700;
      letter-spacing: 0.5px;
    }
    .brand-logo-img {
      width: 56px;
      height: 56px;
      border-radius: 10px;
      object-fit: cover;
      background: #fff;
      padding: 4px;
    }
    .topbar h1 { margin: 0 0 3px 0; font-size: 23px; font-weight: 700; }
    .topbar p { margin: 0; opacity: 0.85; font-size: 13.5px; }
    .hero-chips { margin-top: 10px; display: flex; flex-wrap: wrap; gap: 6px; }
    .hero-chip {
      background: rgba(255,255,255,0.1);
      border: 1px solid rgba(255,255,255,0.22);
      padding: 3px 9px;
      border-radius: 4px;
      font-size: 12px;
      font-weight: 500;
    }
    .container { max-width: 1020px; margin: 24px auto 56px; padding: 0 20px; }
    .grid-metrics {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
      gap: 12px;
      margin-bottom: 18px;
    }
    .metric {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 14px 16px;
    }
    .metric-label { font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.6px; font-weight: 600; }
    .metric-val { font-size: 18px; font-weight: 700; margin-top: 4px; color: var(--text); }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 20px 22px;
      margin-bottom: 18px;
    }
    .card h2 {
      margin: 0 0 14px 0;
      font-size: 16.5px;
      font-weight: 700;
      border-bottom: 1px solid #e6ebf0;
      padding-bottom: 9px;
    }
    .callout {
      background: var(--warn-bg);
      border-left: 3px solid var(--warn-border);
      padding: 11px 14px;
      border-radius: 4px;
      margin-bottom: 14px;
      font-size: 13.5px;
    }
    .alert-danger {
      background: var(--danger-bg);
      border: 1px solid #fecaca;
      border-left: 4px solid var(--danger-border);
      color: var(--danger-text);
      padding: 12px 14px;
      border-radius: 6px;
      margin-bottom: 16px;
      font-size: 13.5px;
    }
    .alert-danger p { margin: 4px 0 0 0; }
    .alert-success {
      background: #ecfdf5;
      border: 1px solid #a7f3d0;
      border-left: 4px solid #059669;
      color: #064e3b;
      padding: 12px 14px;
      border-radius: 6px;
      margin-bottom: 16px;
      font-size: 13.5px;
    }
    .alert-success p { margin: 4px 0 0 0; }
    .dev-details {
      margin-top: 14px;
      border: 1px solid var(--border);
      border-radius: 6px;
      background: #f8fafc;
    }
    .dev-details summary {
      padding: 10px 14px;
      font-size: 13px;
      font-weight: 600;
      color: var(--muted);
      cursor: pointer;
      user-select: none;
    }
    .dev-details-body {
      padding: 10px 14px 14px;
      border-top: 1px solid #e6ebf0;
      background: #fff;
      border-radius: 0 0 6px 6px;
    }
    .deploy-grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 12px;
      margin-top: 12px;
    }
    .deploy-box {
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 14px 16px;
      background: #fafbfc;
    }
    .deploy-tag {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 10.5px;
      font-weight: 700;
      letter-spacing: 0.6px;
      color: var(--brand);
      margin-bottom: 4px;
    }
    .deploy-box h3 {
      margin: 0 0 6px 0;
      font-size: 14.5px;
      color: var(--text);
    }
    .deploy-box p {
      margin: 0 0 8px 0;
      font-size: 13.5px;
    }
    .notes-list {
      margin: 0;
      padding-left: 18px;
      font-size: 13.5px;
      display: grid;
      gap: 8px;
    }
    a { color: var(--brand); }
    .tabs { display: flex; gap: 6px; margin-bottom: 16px; flex-wrap: wrap; border-bottom: 1px solid #e6ebf0; padding-bottom: 10px; }
    .tab-btn {
      padding: 7px 14px;
      border: 1px solid var(--border);
      background: #f8fafc;
      color: var(--text);
      border-radius: 6px;
      font-weight: 600;
      cursor: pointer;
      font-size: 13px;
    }
    .tab-btn.active {
      background: var(--text);
      color: #fff;
      border-color: var(--text);
    }
    .tab-panel { display: none; }
    .tab-panel.active { display: block; }
    .step { display: flex; gap: 12px; margin-bottom: 16px; align-items: flex-start; }
    .step-num {
      flex-shrink: 0;
      width: 24px;
      height: 24px;
      border-radius: 50%;
      background: var(--brand);
      color: #fff;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 12.5px;
      margin-top: 2px;
    }
    .step h3 { margin: 0 0 4px 0; font-size: 14.5px; }
    .step p { margin: 0 0 8px 0; font-size: 13.5px; }
    .step > div { flex: 1; min-width: 0; }
    .code-block {
      background: var(--code-bg);
      border-radius: 6px;
      overflow: hidden;
      margin: 8px 0;
      border: 1px solid #243342;
    }
    .code-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 5px 12px;
      background: #1e2936;
      border-bottom: 1px solid #2b3a4b;
    }
    .code-label { font-size: 11px; color: #9db0c4; text-transform: uppercase; letter-spacing: 0.4px; }
    .copy-btn {
      background: #314458;
      color: #fff;
      border: none;
      padding: 3px 9px;
      border-radius: 4px;
      font-size: 11.5px;
      cursor: pointer;
      font-weight: 600;
    }
    .copy-btn:hover { background: var(--brand); }
    .copy-btn.copied { background: var(--success); }
    pre {
      margin: 0;
      padding: 11px 13px;
      color: var(--code-text);
      overflow-x: auto;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 12.5px;
      line-height: 1.5;
    }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #eaeef2; vertical-align: top; }
    th { background: #f8fafc; font-weight: 600; color: var(--muted); font-size: 11.5px; text-transform: uppercase; }
    .tcode-badge {
      display: inline-block;
      background: #eef2f6;
      color: var(--text);
      border: 1px solid #d8dee6;
      font-family: ui-monospace, Consolas, monospace;
      font-weight: 700;
      padding: 2px 7px;
      border-radius: 4px;
      font-size: 12px;
    }
    .mod-pill, .role-pill {
      display: inline-block;
      background: #f1f5f9;
      color: #334155;
      padding: 2px 7px;
      border-radius: 4px;
      font-size: 11px;
      font-weight: 600;
    }
    .table-pill {
      display: inline-block;
      background: #f8fafc;
      border: 1px solid #d8dee6;
      padding: 3px 8px;
      border-radius: 4px;
      font-size: 12px;
      margin: 3px 4px 3px 0;
    }
    .muted { color: var(--muted); font-size: 13px; }
    .faq-item { border: 1px solid #e6ebf0; border-radius: 6px; margin-bottom: 8px; overflow: hidden; }
    .faq-q {
      width: 100%;
      text-align: left;
      background: #f8fafc;
      border: none;
      padding: 11px 14px;
      font-size: 13.5px;
      font-weight: 600;
      color: var(--text);
      cursor: pointer;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .faq-a { display: none; padding: 11px 14px; font-size: 13px; border-top: 1px solid #e6ebf0; background: #fff; }
    .faq-item.open .faq-a { display: block; }
    .faq-item.open .faq-icon { transform: rotate(45deg); }
    .faq-icon { font-size: 17px; line-height: 1; transition: transform 0.15s ease; }
    footer { text-align: center; color: var(--muted); font-size: 12px; margin-top: 28px; }
    code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.92em; }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      ${logoHtml}
      <div>
        <h1>${appTitle}</h1>
        <p>${companyName} · ${isEn ? 'Company Code' : 'Şirket Kodu'}: ${companyCode} · ${isEn ? 'Sector' : 'Sektör'}: ${sector}</p>
        <div class="hero-chips">${moduleBadges}</div>
      </div>
    </div>
  </header>

  <main class="container">
    <div class="grid-metrics">
      <div class="metric">
        <div class="metric-label">${isEn ? 'Database Mode' : 'Veritabanı Modu'}</div>
        <div class="metric-val">${isPostgres ? 'PostgreSQL 16' : isEn ? 'SQLite (Built-in)' : 'SQLite (Dahili)'}</div>
      </div>
      <div class="metric">
        <div class="metric-label">${isEn ? 'Active Modules' : 'Aktif Modül'}</div>
        <div class="metric-val">${config.modules.length} ${isEn ? 'Modules' : 'Modül'}</div>
      </div>
      <div class="metric">
        <div class="metric-label">${isEn ? 'Database Tables' : 'Veritabanı Tablosu'}</div>
        <div class="metric-val">${activeTables.length} ${isEn ? 'Tables' : 'Tablo'}</div>
      </div>
      <div class="metric">
        <div class="metric-label">${isEn ? 'Local Endpoint' : 'Uygulama Adresi'}</div>
        <div class="metric-val">localhost:${port}</div>
      </div>
    </div>

    <section class="card">
      <h2>${isEn ? 'Initial Login Credentials' : 'İlk Giriş Bilgileri (Yönetici & Kullanıcılar)'}</h2>
      <div class="callout">
        <strong>${isEn ? 'Security Policy:' : 'Güvenlik Politikası:'}</strong>
        ${
          isEn
            ? `Every initial account requires a <strong>forced password change on first login</strong> (min 10 chars, letter + digit). Accounts lock for 15 minutes after <strong>5 consecutive failed attempts</strong> (HTTP 423). Primary administrator: <strong>${escapeHtml(primaryAdmin.email)}</strong>`
            : `Tüm başlangıç hesaplarında <strong>ilk girişte zorunlu şifre değişimi</strong> uygulanır (en az 10 karakter, harf + rakam). Ardışık <strong>5 hatalı denemede</strong> hesap 15 dakika kilitlenir (HTTP 423). Birincil yönetici: <strong>${escapeHtml(primaryAdmin.email)}</strong>`
        }
      </div>
      <table>
        <thead>
          <tr>
            <th>${isEn ? 'Full Name' : 'Ad Soyad'}</th>
            <th>${isEn ? 'Email' : 'E-Posta'}</th>
            <th>${isEn ? 'Initial Password' : 'Başlangıç Parolası'}</th>
            <th>${isEn ? 'Role' : 'Rol'}</th>
            <th>${isEn ? 'Department' : 'Departman'}</th>
          </tr>
        </thead>
        <tbody>${userRows}</tbody>
      </table>
    </section>

    <section class="card">
      <h2>${
        isEn
          ? `Installation & Launch Guide (${isPostgres ? 'PostgreSQL + Docker' : 'Zero-Setup SQLite'})`
          : `Adım Adım Kurulum Rehberi (${isPostgres ? 'PostgreSQL + Docker' : 'Sıfır Kurulum SQLite'})`
      }</h2>
      <div class="tabs" role="tablist">
        <button type="button" class="tab-btn active" onclick="switchTab('windows', this)">Windows</button>
        <button type="button" class="tab-btn" onclick="switchTab('macos', this)">macOS</button>
        <button type="button" class="tab-btn" onclick="switchTab('linux', this)">Linux</button>
      </div>
      <div id="tab-windows" class="tab-panel active">${osTabWindows}</div>
      <div id="tab-macos" class="tab-panel">${osTabMac}</div>
      <div id="tab-linux" class="tab-panel">${osTabLinux}</div>
    </section>

    <section class="card">
      <h2>${isEn ? 'SAP T-Code Reference' : 'SAP T-Code Hızlı Başvuru Tablosu'}</h2>
      <p class="muted">${
        isEn
          ? 'Type any T-Code below into the top command bar and press <strong>Enter</strong> to jump directly to that screen.'
          : "Uygulama içindeki üst komut çubuğuna aşağıdaki T-Code'ları yazıp <strong>Enter</strong> tuşuna basarak doğrudan ilgili ekrana gidebilirsiniz."
      }</p>
      <table>
        <thead>
          <tr>
            <th>T-Code</th>
            <th>${isEn ? 'Module' : 'Modül'}</th>
            <th>${isEn ? 'Screen' : 'Ekran Adı'}</th>
            <th>${isEn ? 'Description' : 'Açıklama'}</th>
          </tr>
        </thead>
        <tbody>${tcodeRows}</tbody>
      </table>
    </section>

    <section class="card">
      <h2>${isEn ? `Database Tables (${activeTables.length})` : `Veritabanı Tabloları (${activeTables.length})`}</h2>
      <p class="muted">${
        isEn
          ? 'Only tables belonging to your enabled modules are generated in <code>db/schema.sql</code>.'
          : 'Bu pakette yalnızca seçtiğiniz modüllere ait tablolar <code>db/schema.sql</code> içinde oluşturulmuştur.'
      }</p>
      <div>${tablePills}</div>
    </section>

    <section class="card">
      <h2>${isEn ? 'Accounting, Inventory & e-Fatura Scope' : 'Muhasebe, Stok ve e-Fatura Kapsamı'}</h2>
      <ul class="notes-list">
        <li>
          <strong>${isEn ? 'Double-Entry FI Ledger:' : 'Çift Taraflı FI Yevmiye Defteri:'}</strong>
          ${
            isEn
              ? 'Built on the Turkish Uniform Chart of Accounts (Tekdüzen Hesap Planı). Amounts are persisted as integer minor units (kuruş/cents). Balanced documents only; posted documents are immutable and corrected via reversals (<code>FB03</code>).'
              : 'Tekdüzen Hesap Planı üzerine kuruludur. Tutarlar tam sayı alt birim (kuruş/sent) olarak saklanır. Yalnızca denk (borç = alacak) belgeler kaydedilir; kayıtlı belgeler değiştirilemez, ters kayıt (<code>FB03</code>) ile düzeltilir.'
          }
        </li>
        <li>
          <strong>${isEn ? 'MIGO Movement Types & Valuation:' : 'MIGO Hareket Türleri ve Değerleme:'}</strong>
          ${
            isEn
              ? 'Supports movement types <code>101/102</code> (PO receipt), <code>201/202</code> (cost center issue), <code>261/262</code> (production issue), <code>311/312</code> (storage transfer), <code>551/552</code> (scrap), <code>561/562</code> (opening stock), and <code>601/602</code> (sales issue) with Moving Average Price (MAP) valuation.'
              : '<code>101/102</code> (satın alma mal girişi), <code>201/202</code> (masraf yeri çıkışı), <code>261/262</code> (üretim çıkışı), <code>311/312</code> (depo yeri transferi), <code>551/552</code> (hurda/fire), <code>561/562</code> (açılış stoğu) ve <code>601/602</code> (satış çıkışı) hareket türleri ve Hareketli Ağırlıklı Ortalama Fiyat (MAP) değerlemesi içerir.'
          }
        </li>
        <li>
          <strong>${isEn ? 'e-Fatura UBL-TR 1.2 Draft Export & Integrator:' : 'e-Fatura UBL-TR 1.2 Taslak Çıktısı ve Entegratör:'}</strong>
          ${
            isEn
              ? 'Invoice XML export (<code>VF01</code>) produces an <strong>unsigned UBL-TR 1.2 TEMELFATURA draft</strong> (no XAdES signature, no XSLT attachment). Legal submission requires signing and transmission through a GİB-authorised integrator. Configure <strong>e-Invoice Integrator Settings</strong> in <code>SU01</code>: defaults to <code>DRY_RUN</code> simulation mode, or switch to <code>WEBHOOK</code> for a live HTTPS REST endpoint with connection testing, masked API key storage, and <strong>Send to Integrator</strong> + transmission log in <code>VF01</code>. API keys inside <code>erp_integrations</code> are masked in the UI and stripped from JSON backup exports.'
              : 'Fatura XML çıktısı (<code>VF01</code>) <strong>imzasız UBL-TR 1.2 TEMELFATURA taslağı</strong> üretir (XAdES imzası ve XSLT içermez). Yasal gönderim için GİB yetkili entegratör üzerinden imzalanıp iletilmesi gerekir. <code>SU01</code> içindeki <strong>e-Fatura Entegratör Ayarları</strong> varsayılan olarak <code>DRY_RUN</code> simülasyon modundadır; canlı HTTPS REST/Webhook bağlantısı için <code>WEBHOOK</code> moduna geçip bağlantı testi yapabilirsiniz. <code>VF01</code> ekranındaki <strong>Entegratöre Gönder</strong> ve gönderim geçmişi üzerinden işlemler izlenir. <code>erp_integrations</code> tablosundaki API anahtarları arayüzde maskelenir ve JSON yedek dışa aktarımlarından çıkarılır.'
          }
        </li>
        <li>
          <strong>${isEn ? 'Safe Workflow Reversals & Audit Trail:' : 'Güvenli Ters Kayıt ve Geri Alma Akışları:'}</strong>
          ${
            isEn
              ? 'Posted documents are never silently overwritten. Cancel issued invoices via <code>VF11</code> in <code>VF01</code> (creates FI <code>RV</code> reversal and reopens the sales order). Revert <code>RECEIVED</code> purchase orders in <code>ME21N</code> (posts movement <code>102</code> + FI <code>RV</code>). Revert <code>SHIPPED</code> sales orders in <code>VA01</code> (posts movement <code>602</code> + FI <code>RV</code>). Reopen <code>COMPLETED</code>/<code>CANCELLED</code> work orders in <code>CO01</code>, and revert <code>APPROVED</code>/<code>REJECTED</code> leave requests back to <code>PENDING</code> or <code>CANCELLED</code> in <code>PA30</code>.'
              : 'Kayıtlı belgeler doğrudan üzerine yazılarak değiştirilmez. Kesilmiş faturalar <code>VF01</code> içinde <code>VF11</code> ile iptal edilir (FI <code>RV</code> ters kaydı oluşturur ve satış siparişini yeniden açar). <code>ME21N</code> üzerinde teslim alınmış (<code>RECEIVED</code>) satın alma siparişleri geri alınır (<code>102</code> hareketi + FI <code>RV</code>). <code>VA01</code> üzerinde sevk edilmiş (<code>SHIPPED</code>) siparişlerde sevkiyat geri alınır (<code>602</code> hareketi + FI <code>RV</code>). <code>CO01</code> üretim iş emirleri yeniden açılabilir; <code>PA30</code> izin talepleri <code>PENDING</code> veya <code>CANCELLED</code> durumuna döndürülebilir.'
          }
        </li>
      </ul>
    </section>

    ${customFieldsSection}

    ${networkDeploySection}

    <section class="card">
      <h2>${isEn ? 'Troubleshooting (FAQ)' : 'Sorun Giderme (SSS)'}</h2>
      <div class="faq-item">
        <button type="button" class="faq-q" onclick="toggleFaq(this)">
          <span>${isEn ? `Why does baslat.bat or ERP-Masaustu-Baslat.vbs say server.mjs is missing?` : `baslat.bat veya ERP-Masaustu-Baslat.vbs "server.mjs bulunamadı" diyor.`}</span>
          <span class="faq-icon">+</span>
        </button>
        <div class="faq-a">${
          isEn
            ? 'You executed the launcher from inside WinRAR or Windows ZIP preview without extracting it first. Right-click the archive, choose <em>Extract All</em>, then run the launcher from the extracted folder.'
            : 'Başlatıcıyı WinRAR veya Windows ZIP önizlemesi içinden çıkarmadan çalıştırdınız. Arşive sağ tıklayıp <em>Klasöre Çıkart / Tümünü Ayıkla</em> dedikten sonra çıkarılan klasörden çalıştırın.'
        }</div>
      </div>
      <div class="faq-item">
        <button type="button" class="faq-q" onclick="toggleFaq(this)">
          <span>${isEn ? `Port ${port} is already in use.` : `Port ${port} zaten kullanımda hatası alıyorum.`}</span>
          <span class="faq-icon">+</span>
        </button>
        <div class="faq-a">${
          isEn
            ? `Override the port with <code>PORT</code> before starting. PowerShell: <code>$env:PORT=${port + 1}; node server.mjs</code> · macOS/Linux: <code>PORT=${port + 1} node server.mjs</code>`
            : `Başlatmadan önce <code>PORT</code> ortam değişkeni vererek farklı bir port seçebilirsiniz. PowerShell: <code>$env:PORT=${port + 1}; node server.mjs</code> · macOS/Linux: <code>PORT=${port + 1} node server.mjs</code>`
        }</div>
      </div>
      <div class="faq-item">
        <button type="button" class="faq-q" onclick="toggleFaq(this)">
          <span>${isEn ? 'node:sqlite module not found.' : 'node:sqlite bulunamadı hatası alıyorum.'}</span>
          <span class="faq-icon">+</span>
        </button>
        <div class="faq-a">${
          isEn
            ? 'SQLite mode uses Node.js built-in <code>node:sqlite</code>. Please verify <strong>Node.js v22.5.0+</strong> (v24 LTS recommended) via <code>node -v</code>.'
            : "SQLite modu Node.js'in dahili <code>node:sqlite</code> modülünü kullanır. Lütfen <strong>Node.js v22.5.0+</strong> (önerilen v24 LTS) kurulu olduğundan <code>node -v</code> ile emin olun."
        }</div>
      </div>
      <div class="faq-item">
        <button type="button" class="faq-q" onclick="toggleFaq(this)">
          <span>${isEn ? 'How do I back up my data?' : 'Verilerimi nasıl yedekleyebilirim?'}</span>
          <span class="faq-icon">+</span>
        </button>
        <div class="faq-a">${
          isEn
            ? `Open <strong>SU01</strong> and click <em>Export JSON Backup</em>. ${
                isPostgres
                  ? 'In PostgreSQL mode you can also run <code>pg_dump "$DATABASE_URL" &gt; backup.sql</code>.'
                  : 'In SQLite mode you can also copy <code>data/erp.db</code> directly.'
              }`
            : `Uygulama içinde <strong>SU01</strong> ekranındaki <em>JSON Yedek İndir</em> butonunu kullanabilirsiniz. ${
                isPostgres
                  ? 'PostgreSQL modunda ayrıca <code>pg_dump "$DATABASE_URL" &gt; yedek.sql</code> komutunu çalıştırabilirsiniz.'
                  : 'SQLite modunda <code>data/erp.db</code> dosyasını doğrudan kopyalayabilirsiniz.'
              }`
        }</div>
      </div>
      ${
        isPostgres
          ? `<div class="faq-item">
              <button type="button" class="faq-q" onclick="toggleFaq(this)">
                <span>${isEn ? 'Docker Compose cannot connect to PostgreSQL.' : "Docker Compose'ta PostgreSQL bağlantısı reddediliyor."}</span>
                <span class="faq-icon">+</span>
              </button>
              <div class="faq-a">${
                isEn
                  ? 'Check <code>docker compose ps</code> to verify the <code>db</code> container reports <em>healthy</em>. Inspect logs via <code>docker compose logs db</code>.'
                  : '<code>docker compose ps</code> ile <code>db</code> servisinin <em>healthy</em> olduğundan emin olun. Logları görmek için <code>docker compose logs db</code> komutunu çalıştırın.'
              }</div>
            </div>`
          : ''
      }
      <div class="faq-item">
        <button type="button" class="faq-q" onclick="toggleFaq(this)">
          <span>${isEn ? 'start.sh fails with Permission denied on macOS/Linux.' : "macOS / Linux'ta start.sh çalışmıyor (Permission denied)."}</span>
          <span class="faq-icon">+</span>
        </button>
        <div class="faq-a">${
          isEn
            ? 'Run <code>chmod +x start.sh</code> and then <code>./start.sh</code>.'
            : 'ZIP çıkartılırken dosya izinleri sıfırlandıysa önce <code>chmod +x start.sh</code> komutunu çalıştırıp ardından <code>./start.sh</code> ile başlatın.'
        }</div>
      </div>
    </section>

    <footer>
      ${companyName} · ${isEn ? 'Offline Setup Guide (Zero-CDN)' : 'Çevrimdışı Kurulum Rehberi (Zero-CDN)'}
    </footer>
  </main>

  <script>
    var COPY_LABEL = ${JSON.stringify(copyLabel)};
    var COPIED_LABEL = ${JSON.stringify(copiedLabel)};
    function switchTab(name, btn) {
      document.querySelectorAll('.tab-panel').forEach(function (el) { el.classList.remove('active'); });
      document.querySelectorAll('.tab-btn').forEach(function (el) { el.classList.remove('active'); });
      var target = document.getElementById('tab-' + name);
      if (target) target.classList.add('active');
      if (btn) btn.classList.add('active');
    }
    function toggleFaq(btn) {
      btn.parentElement.classList.toggle('open');
    }
    function copyCmd(btn) {
      var codeEl = btn.closest('.code-block').querySelector('code');
      var text = codeEl ? codeEl.innerText : '';
      var done = function () {
        btn.innerText = COPIED_LABEL;
        btn.classList.add('copied');
        setTimeout(function () {
          btn.innerText = COPY_LABEL;
          btn.classList.remove('copied');
        }, 1600);
      };
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(done).catch(function () { fallbackCopy(text, done); });
      } else {
        fallbackCopy(text, done);
      }
    }
    function fallbackCopy(text, done) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(ta);
      done();
    }
  </script>
</body>
</html>`;
}

export function generateZipReadme(config: SapForgeConfig, activeTables: string[] = []): string {
  const isEn = config.localization.language === 'en';
  const isPostgres = config.deployment.dbType === 'postgres';
  const port = config.deployment.port;
  const modSet = new Set<string>(config.modules);
  const activeTcodes = TCODE_REGISTRY.filter(
    (t) => t.module === 'CORE' || t.module === 'ADMIN' || modSet.has(t.module)
  );
  const admin = config.users.find((u) => u.role === 'ADMIN') ?? config.users[0];

  const tcodeTable = activeTcodes
    .map(
      (t) =>
        `| \`${t.code}\` | ${t.module} | ${isEn ? t.titleEn : t.titleTr} | ${isEn ? t.descriptionEn : t.descriptionTr} |`
    )
    .join('\n');

  if (isEn) {
    const startSection = isPostgres
      ? `### Advanced / IT Team Setup (PostgreSQL + Docker Desktop)

> **No Docker installed?** Double-clicking \`ERP-Masaustu-Baslat.vbs\` or \`baslat.bat\` automatically offers **1-click startup with built-in SQLite** — no commands required.

1. Extract this ZIP / WinRAR archive to a regular folder.
2. Install & start [Docker Desktop](https://www.docker.com/products/docker-desktop/).
3. Double-click \`ERP-Masaustu-Baslat.vbs\` (or \`baslat.bat\`) — Docker Compose runs automatically from this folder.

<details>
<summary>Developer / Manual Terminal Commands (Optional)</summary>

Open PowerShell **inside the extracted folder** (**Shift + Right Click** → *Open PowerShell window here*, or \`cd "<folder-path>"\`):

\`\`\`bash
docker compose up -d --build
\`\`\`

Or use an existing PostgreSQL server:

\`\`\`bash
npm install
cp .env.example .env
psql "$DATABASE_URL" -f db/schema.sql
node check-env.mjs
node server.mjs
\`\`\`
</details>`
      : `### Zero-Setup Start (One Double-Click)

1. Extract this ZIP / WinRAR archive to a regular folder.
2. **Windows (Recommended):** Double-click \`ERP-Masaustu-Baslat.vbs\` (silent desktop window, no CMD popup).
   - Console log mode: double-click \`baslat.bat\`.
3. **macOS / Linux:** \`chmod +x start.sh && ./start.sh\`

> SQLite mode uses Node.js built-in \`node:sqlite\` — **no \`npm install\` or terminal commands required.** If Node.js is not installed on a fresh PC, install LTS from [nodejs.org](https://nodejs.org/).`;

    return `# ${config.deployment.appTitle}

Custom SAP Fiori-style ERP system generated for **${config.company.name}** (Company Code: \`${config.company.companyCode}\`).

> **Important (Windows):** Always extract this ZIP / WinRAR archive to a regular folder before running \`ERP-Masaustu-Baslat.vbs\` or \`baslat.bat\`.

## Quick Summary

| Property | Value |
| --- | --- |
| Company | ${config.company.name} |
| Sector | ${config.company.sector} |
| Tax ID | ${config.company.taxId} |
| Language / Currency / VAT | ${config.localization.language.toUpperCase()} / ${config.localization.currency} / ${config.localization.vatRate}% |
| Database | ${isPostgres ? 'PostgreSQL 16 (Docker Compose ready)' : 'SQLite (node:sqlite — Zero Dependency)'} |
| Active Modules | ${config.modules.join(', ')} |
| Active Tables | ${activeTables.length} |
| Port | ${config.deployment.port} |
| Initial Admin Login | \`${admin.email}\` / \`${admin.password}\` |

## Installation & Launch

${startSection}

Open **http://localhost:${config.deployment.port}** once running.
For the full offline interactive guide, open **\`KURULUM.html\`** in your browser.

> **Standalone Desktop App (PWA):** Once open in Chrome or Edge, click **"Install App"** in the top bar (or the browser address-bar install icon) to run it as a dedicated desktop window with zero Electron bloat.

## Office LAN Multi-User & Cloud Deployment

1. **Option 1 — Office LAN / Wi-Fi (Zero Client Setup):** Run on one office PC or server and share the LAN address shown in the console or inside \`SU01\` (e.g., \`http://192.168.1.50:${port}\`) with teammates on the same network. SQLite comfortably supports ~10–30 concurrent office users; use PostgreSQL for heavier concurrency.
   - Windows Firewall (run as Administrator):
     \`\`\`powershell
     netsh advfirewall firewall add rule name="SAPForge ERP" dir=in action=allow protocol=TCP localport=${port}
     \`\`\`
2. **Option 2 — On-Premise Server + VPN:** Keep port \`${port}\` private (never expose directly to the internet). Connect remote staff/branches via **WireGuard** or **Tailscale** VPN.
3. **Option 3 — Cloud VPS + HTTPS:** Deploy with **PostgreSQL + Docker Compose** on a VPS (Hetzner, AWS, Azure, or local DC) behind **Nginx** / **Caddy** TLS reverse proxy (e.g., \`https://erp.yourcompany.com\`).

## Active T-Codes

| T-Code | Module | Screen | Description |
| --- | --- | --- | --- |
${tcodeTable}

## Security Notice

Please change all initial passwords after first sign-in (enforced automatically on first login; accounts lock for 15 minutes after 5 failed attempts).

## Domain Scope Notes

- **Double-Entry FI Ledger:** Built on the Turkish Uniform Chart of Accounts; amounts stored as integer minor units; reversals via \`FB03\`.
- **MIGO Movement Types:** \`101/102\`, \`201/202\`, \`261/262\`, \`311/312\`, \`551/552\`, \`561/562\`, \`601/602\` with Moving Average Price (MAP) valuation.
- **e-Fatura Export & Integrator:** \`VF01\` outputs an **unsigned UBL-TR 1.2 TEMELFATURA draft** (requires XAdES signing and a GİB-authorised integrator for legal submission). Configure \`SU01\` **e-Invoice Integrator Settings** (\`DRY_RUN\` simulation default or \`WEBHOOK\` live HTTPS REST endpoint with connection test and masked API key) and use **Send to Integrator** + transmission log in \`VF01\`. API keys in \`erp_integrations\` are masked in the UI and stripped from JSON backup exports.
- **Safe Workflow Reversals:** \`VF11\` invoice cancellation (FI \`RV\` reversal + reopens order), \`ME21N\` PO receipt revert (\`102\` + \`RV\`), \`VA01\` SD shipment revert (\`602\` + \`RV\`), \`CO01\` work-order reopen, and \`PA30\` leave revert (\`PENDING\` / \`CANCELLED\`).
`;
  }

  const startSection = isPostgres
    ? `### İleri Düzey / BT Ekibi Kurulumu (PostgreSQL + Docker Desktop)

> **Docker kurulu değil mi?** \`ERP-Masaustu-Baslat.vbs\` veya \`baslat.bat\` dosyasına çift tıkladığınızda sistem otomatik olarak **tek tıkla dahili SQLite ile açma** seçeneği sunar — komut yazmanız gerekmez.

1. ZIP / WinRAR arşivini kalıcı bir klasöre çıkartın.
2. [Docker Desktop](https://www.docker.com/products/docker-desktop/) uygulamasını kurun ve başlatın.
3. \`ERP-Masaustu-Baslat.vbs\` (veya \`baslat.bat\`) dosyasına çift tıklayın — Docker Compose bu klasör içinde otomatik çalışır.

<details>
<summary>Geliştirici / Manuel Terminal Komutları (İsteğe Bağlı)</summary>

PowerShell'i mutlaka çıkarttığınız klasörün **içinde** açın (**Shift + Sağ Tık** → *PowerShell penceresini burada aç*, veya önce \`cd "<klasor-yolu>"\` yazın):

\`\`\`bash
docker compose up -d --build
\`\`\`

Mevcut PostgreSQL sunucusu için:

\`\`\`bash
npm install
cp .env.example .env
psql "$DATABASE_URL" -f db/schema.sql
node check-env.mjs
node server.mjs
\`\`\`
</details>`
    : `### Sıfır Kurulum Başlatma (Tek Tıkla)

1. ZIP / WinRAR arşivini kalıcı bir klasöre çıkartın.
2. **Windows (Önerilen):** \`ERP-Masaustu-Baslat.vbs\` dosyasına çift tıklayın (siyah CMD penceresi olmadan temiz masaüstü penceresi).
   - Konsol kayıt modu: \`baslat.bat\` dosyasına çift tıklayın.
3. **macOS / Linux:** \`chmod +x start.sh && ./start.sh\`

> SQLite modu Node.js dahili \`node:sqlite\` motorunu kullanır — **\`npm install\` veya terminal komutu gerekmez.** Yeni bir bilgisayarda Node.js yüklü değilse [nodejs.org](https://nodejs.org/) adresinden LTS sürümünü kurun.`;

  return `# ${config.deployment.appTitle}

**${config.company.name}** (Şirket Kodu: \`${config.company.companyCode}\`) için özel olarak üretilmiş SAP Fiori tarzı ERP sistemi.

> **Önemli (Windows):** \`ERP-Masaustu-Baslat.vbs\` veya \`baslat.bat\` dosyasını çalıştırmadan önce ZIP / WinRAR arşivini mutlaka bir klasöre çıkartın (Sağ Tık → Klasöre Çıkart / Tümünü Ayıkla).

## Hızlı Bilgiler

| Özellik | Değer |
| --- | --- |
| Şirket | ${config.company.name} |
| Sektör | ${config.company.sector} |
| Vergi No | ${config.company.taxId} |
| Dil / Para Birimi / KDV | ${config.localization.language.toUpperCase()} / ${config.localization.currency} / %${config.localization.vatRate} |
| Veritabanı | ${isPostgres ? 'PostgreSQL 16 (Docker Compose hazır)' : 'SQLite (node:sqlite — Sıfır Bağımlılık)'} |
| Aktif Modüller | ${config.modules.join(', ')} |
| Aktif Tablo Sayısı | ${activeTables.length} |
| Port | ${config.deployment.port} |
| İlk Admin Girişi | \`${admin.email}\` / \`${admin.password}\` |

## Kurulum & Çalıştırma

${startSection}

Uygulama başladıktan sonra tarayıcınızda **http://localhost:${config.deployment.port}** adresini açın.
Ayrıntılı, etkileşimli ve çevrimdışı kurulum rehberi için klasördeki **\`KURULUM.html\`** dosyasını tarayıcıda açabilirsiniz.

> **Bağımsız Masaüstü Uygulaması (PWA):** Chrome veya Edge’de açıldığında üst çubuktaki **"Uygulamayı Kur"** butonuna (veya adres çubuğundaki yükleme simgesine) tıklayarak Electron gerektirmeden ayrı bir masaüstü penceresi olarak sabitleyebilirsiniz.

## Ofis İçi Çoklu Kullanıcı (LAN) & Sunucuya Yayınlama

1. **Seçenek 1 — Ofis İçi Ağ (LAN / Wi-Fi):** ERP’yi tek bir ofis bilgisayarında veya yerel sunucuda çalıştırın; aynı ağdaki diğer çalışanlar hiçbir kurulum yapmadan konsolda veya \`SU01\` panelinde görünen LAN adresini (örn. \`http://192.168.1.50:${port}\`) tarayıcılarında açabilir. SQLite yaklaşık 10–30 eşzamanlı ofis kullanıcısı için uygundur; daha yoğun kullanım için PostgreSQL önerilir.
   - Windows Güvenlik Duvarı (Yönetici PowerShell/CMD):
     \`\`\`powershell
     netsh advfirewall firewall add rule name="SAPForge ERP" dir=in action=allow protocol=TCP localport=${port}
     \`\`\`
2. **Seçenek 2 — Şirket İçi Sunucu + VPN:** \`${port}\` portunu doğrudan internete açmayın. Uzaktan çalışanlar ve şubeler **WireGuard** veya **Tailscale** VPN ile iç IP üzerinden güvenli bağlanır.
3. **Seçenek 3 — Bulut Sunucu + HTTPS:** **PostgreSQL + Docker Compose** yapısını bir VPS sunucuda (Hetzner, AWS, Azure veya yerel veri merkezi) **Nginx** / **Caddy** ters proxy ve HTTPS (örn. \`https://erp.sirketadi.com\`) arkasında yayınlayın.

## Aktif T-Code Listesi

| T-Code | Modül | Ekran | Açıklama |
| --- | --- | --- | --- |
${tcodeTable}

## Güvenlik Notu

İlk girişte tüm başlangıç hesapları için şifre değişimi zorunludur (ardışık 5 hatalı denemede 15 dakika kilit uygulanır).

## Alan Kapsamı Notları

- **Çift Taraflı FI Defteri:** Tekdüzen Hesap Planı üzerine kuruludur; tutarlar tam sayı alt birim (kuruş/sent) olarak tutulur; düzeltmeler \`FB03\` ters kayıt ile yapılır.
- **MIGO Hareket Türleri:** \`101/102\`, \`201/202\`, \`261/262\`, \`311/312\`, \`551/552\`, \`561/562\`, \`601/602\` ve MAP ağırlıklı ortalama fiyat değerlemesi.
- **e-Fatura Çıktısı ve Entegratör:** \`VF01\` çıktısı **imzasız UBL-TR 1.2 TEMELFATURA taslağıdır** (yasal gönderim için XAdES imzası ve GİB yetkili entegratör gerekir). \`SU01\` **e-Fatura Entegratör Ayarları** varsayılan olarak \`DRY_RUN\` simülasyon modundadır veya \`WEBHOOK\` ile canlı HTTPS REST/Webhook bağlantısı + test butonu kullanılabilir. \`VF01\` içinde **Entegratöre Gönder** ve gönderim geçmişi bulunur. \`erp_integrations\` API anahtarları arayüzde maskelenir ve JSON yedek dışa aktarımlarından çıkarılır.
- **Güvenli Ters Kayıt Akışları:** \`VF11\` fatura iptali (FI \`RV\` ters kaydı + siparişi yeniden açma), \`ME21N\` satın alma teslimat geri alma (\`102\` + \`RV\`), \`VA01\` sevkiyat geri alma (\`602\` + \`RV\`), \`CO01\` iş emri yeniden açma ve \`PA30\` izin geri alma (\`PENDING\` / \`CANCELLED\`).
`;
}
