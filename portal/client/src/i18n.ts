import type { CurrencyCode, LanguageCode, ModuleId, SapForgeConfig, UserRole } from './types';
import { formatCurrency } from './data/presets';

export interface ModuleI18n {
  name: string;
  shortName: string;
  description: string;
  tcodeLabels: Record<string, { label: string; description: string }>;
  sampleKpiLabel: string;
  sampleKpiDelta: string;
  sampleSecondary: string;
}

export interface PresetI18n {
  name: string;
  description: string;
}

export interface RoleI18n {
  label: string;
  description: string;
}

export interface UiDictionary {
  meta: {
    documentTitle: string;
  };
  navbar: {
    importJson: string;
    exportJson: string;
    trySandbox: string;
    launchingSandbox: string;
    openMenu: string;
  };
  rail: {
    stepsHeading: string;
    templatesHeading: string;
    modCountSuffix: string;
    reset: string;
    nodeLabel: (version?: string) => string;
    presets: Record<string, PresetI18n>;
  };
  steps: {
    back: string;
    next: string;
    goToSummary: string;
    items: Array<{ id: number; num: string; title: string; subtitle: string; desc: string }>;
  };
  step1: {
    identitySection: string;
    companyName: string;
    companyNamePlaceholder: string;
    slugLabel: string;
    slugAuto: string;
    companyCode: string;
    sector: string;
    taxId: string;
    appTitle: string;
    appTitlePlaceholder: string;
    localizationSection: string;
    language: string;
    currency: string;
    vatRate: string;
    brandingSection: string;
    primaryColor: string;
    customColorHint: string;
    logoLabel: string;
    logoOptionalHint: string;
    logoUpload: string;
    logoChange: string;
    logoRemove: string;
    monogram: string;
    invalidImageTitle: string;
    invalidImageDesc: string;
    logoTooBigTitle: string;
    logoTooBigDesc: (kb: string) => string;
    logoAddedTitle: string;
    logoReadErrTitle: string;
    logoReadErrDesc: string;
    sectors: Record<string, string>;
    currencies: Record<CurrencyCode, string>;
  };
  step2: {
    modulesSection: string;
    selectAll: string;
    tablesSuffix: (n: number) => string;
    minModuleWarnTitle: string;
    minModuleWarnDesc: string;
    customFieldsTitle: string;
    customFieldsSub: string;
    targetCard: string;
    entityMaterial: string;
    entityCustomer: string;
    fieldLabel: string;
    fieldLabelPlaceholder: string;
    fieldKey: string;
    fieldType: string;
    typeText: string;
    typeNumber: string;
    typeSelect: string;
    selectOptionsLabel: string;
    selectOptionsPlaceholder: string;
    requiredField: string;
    addFieldBtn: string;
    noFieldsYet: string;
    requiredBadge: string;
    optionalBadge: string;
    removeFieldTitle: string;
    colEntity: string;
    colLabel: string;
    colKey: string;
    colType: string;
    colRequired: string;
    entityShortMaterial: string;
    entityShortCustomer: string;
    errLabelReqTitle: string;
    errLabelReqDesc: string;
    errDupTitle: string;
    errDupDesc: (entityLabel: string, key: string) => string;
    errOptionsTitle: string;
    errOptionsDesc: string;
    fieldAddedTitle: string;
    modules: Record<ModuleId, ModuleI18n>;
  };
  step3: {
    adminTitle: string;
    adminSub: string;
    fullName: string;
    fullNamePlaceholder: string;
    department: string;
    departmentPlaceholder: string;
    emailLogin: string;
    initialPassword: string;
    showHidePw: string;
    generatePw: string;
    pwSecurityNote: string;
    extraUsersTitle: string;
    addUser: string;
    noExtraUsers: string;
    roleLabel: string;
    removeUserTitle: string;
    userAddedTitle: string;
    userAddedDesc: string;
    defaultDept: string;
    roles: Record<UserRole, RoleI18n>;
  };
  step4: {
    dbSectionTitle: string;
    sqliteTitle: string;
    sqliteBadge: string;
    sqliteReadyBadge: (nodeVer?: string) => string;
    sqliteNoTerminalNote: string;
    sqliteDesc: string;
    sqlitePro1: string;
    sqlitePro2: string;
    sqliteReq: string;
    pgTitle: string;
    pgBadge: string;
    pgDockerReadyBadge: string;
    pgDockerMissingTitle: string;
    pgDockerMissingBody: string;
    pgDockerDownloadLink: string;
    pgDockerFallbackNote: string;
    pgDockerStoppedTitle: string;
    pgDockerStoppedBody: string;
    pgDesc: string;
    pgPro1: string;
    pgPro2: string;
    pgReq: string;
    targetOsTitle: string;
    osWindowsTitle: string;
    osWindowsSub: string;
    osUnixTitle: string;
    osUnixSub: string;
    osBothTitle: string;
    osBothSub: string;
    portTitle: string;
    portSub: string;
    demoTitle: string;
    demoDesc: string;
  };
  step5: {
    metricsModules: string;
    metricsTables: string;
    metricsTcodes: string;
    metricsUsers: string;
    serverValidationWarnings: string;
    sandboxSectionTitle: string;
    sandboxSectionDesc: string;
    sandboxBtn: string;
    sandboxLaunching: string;
    sandboxReadyTitle: (minutes: number) => string;
    sandboxOpenTab: string;
    sandboxCredentialsHint: string;
    downloadZipBtn: string;
    generatingZipBtn: string;
    downloadGuideBtn: string;
    zipDownloadedBanner: (name: string) => string;
    fileTreeTitle: string;
    filesApprox: (n: number) => string;
    guideTitle: string;
    tabWindows: string;
    tabUnix: string;
    winrarWarningTitle: string;
    winrarWarningBody: string;
    sqliteStep1: string;
    sqliteStep2Win: string;
    sqliteStep2WinVbs: string;
    sqliteStep2WinBat: string;
    sqliteStep2Unix: string;
    pwaTipTitle: string;
    pwaTipBody: string;
    sqliteNodeFreshHint: string;
    sqliteNodeLinkLabel: string;
    pgFallbackBannerTitle: string;
    pgFallbackBannerBody: string;
    pgStep1: string;
    pgStep2: string;
    pgStep2LinkLabel: string;
    pgStep3: string;
    pgStep3Hint: string;
    terminalDetailsSummary: string;
    pgOpenInFolderHint: string;
    pgStep2Label: string;
    pgHealthLabel: string;
    copy: string;
    copied: string;
    copyFailedTitle: string;
    copyFailedDesc: string;
    credentialsTitle: (url: string) => string;
    emailAdminLabel: string;
    passwordLabel: string;
    faqTitle: string;
    faqs: Array<{ q: string; a: string }>;
    treeLabels: {
      server: string;
      checkEnv: string;
      config: string;
      guide: string;
      bat: string;
      vbs: string;
      sh: string;
      compose: string;
      dockerfile: string;
      envExample: string;
      adapter: string;
      schema: string;
      schemaSql: (modCount: number, dialect: string) => string;
      seed: string;
      dashboard: string;
      admin: string;
      publicDir: string;
    };
  };
  inspector: {
    tabUi: string;
    tabSql: string;
    tabJson: string;
    openSandbox: string;
    welcome: (name: string) => string;
    welcomeSub: (sector: string, count: number) => string;
    demoBadge: string;
    emptyDataBadge: string;
    launchpad: string;
    tcodePlaceholder: string;
    customFieldsActive: (count: number) => string;
    trendTitle: string;
    trendSub: (currency: string) => string;
    backToLaunchpad: string;
    newRecord: string;
    customFieldsScreenNote: string;
    emptyTitle: string;
    emptyDesc: string;
    sqlMeta: (tables: number, dialect: string) => string;
    sqlLoading: string;
    sqlOffline: string;
    sqlRetry: string;
    tcodeMatrixTitle: string;
    showPasswords: string;
    hidePasswords: string;
    copy: string;
    copied: string;
    chartTrend: string;
    chartBreakdown: string;
    chartVolume: string;
    chartTotal: string;
    chartShare: (pct: string) => string;
    chartPrimaryLabel: string;
    chartSecondaryLabel: string;
    chartPeakTag: string;
    chartTrajectorySub: string;
    chartBreakdownSub: string;
    chartVolumeSub: string;
  };
  validation: {
    companyName: string;
    slug: string;
    companyCode: string;
    appTitle: string;
    vatRate: string;
    modulesEmpty: string;
    adminRequired: string;
    adminName: string;
    adminEmail: string;
    adminPw: string;
    userName: (idx: number) => string;
    userEmail: (idx: number) => string;
    userPw: (idx: number) => string;
    portRange: string;
  };
  toasts: {
    presetAppliedTitle: (name: string) => string;
    presetAppliedDesc: (modCount: number, dbLabel: string) => string;
    resetTitle: string;
    stepInvalidTitle: string;
    stepMissingWarning: string;
    jsonExportedTitle: string;
    jsonImportErrTitle: string;
    jsonImportErrSchema: string;
    jsonImportErrDefault: string;
    jsonImportedTitle: string;
    zipSuccessTitle: string;
    zipSuccessDesc: (filename: string) => string;
    zipErrTitle: string;
    zipErrDefault: string;
    guideSuccessTitle: string;
    guideSuccessDesc: string;
    guideErrTitle: string;
    guideErrDefault: string;
    sandboxLaunchedTitle: string;
    sandboxLaunchedDesc: (email: string) => string;
    sandboxErrTitle: string;
    sandboxErrDefault: string;
  };
}

export const DICT: Record<LanguageCode, UiDictionary> = {
  tr: {
    meta: {
      documentTitle: 'SAPForge — Kurumsal ERP Yapılandırma Çalışma Alanı',
    },
    navbar: {
      importJson: 'İçe Aktar',
      exportJson: 'Dışa Aktar',
      trySandbox: "Canlı Sandbox'ta Dene",
      launchingSandbox: 'Başlatılıyor...',
      openMenu: 'Menüyü aç',
    },
    rail: {
      stepsHeading: 'Yapılandırma',
      templatesHeading: 'Şablonlar',
      modCountSuffix: 'mod',
      reset: 'Sıfırla',
      nodeLabel: (v) => (v ? `Node ${v}` : 'Node 22.5+'),
      presets: {
        uretim: { name: 'Üretim', description: 'Stok, BOM, iş emri, satış ve muhasebe.' },
        eticaret: { name: 'E-Ticaret', description: 'Sipariş, fatura, stok ve gelir-gider.' },
        lojistik: { name: 'Lojistik', description: 'Depo, tedarikçi, sevkiyat ve personel.' },
        kurumsal: { name: 'Kurumsal', description: 'Tüm 5 modülle kullanıma hazır.' },
        hizmet: { name: 'Hizmet', description: 'Stoksuz fatura, finans ve ekip yönetimi.' },
      },
    },
    steps: {
      back: 'Geri',
      next: 'İleri',
      goToSummary: 'Çıktı & Kurulum',
      items: [
        {
          id: 1,
          num: '01',
          title: 'Şirket & Kimlik',
          subtitle: 'Kod, dil, marka',
          desc: 'Şirket kimliği, yerelleştirme, vergi oranı ve marka ayarlarını tanımlayın.',
        },
        {
          id: 2,
          num: '02',
          title: 'Modüller & Alanlar',
          subtitle: 'Kapsam ve özel alan',
          desc: 'Aktif SAP modüllerini seçin ve malzeme/müşteri kartlarına özel alan ekleyin.',
        },
        {
          id: 3,
          num: '03',
          title: 'Kullanıcılar & Roller',
          subtitle: 'RBAC yetkilendirme',
          desc: 'Birincil ADMIN hesabını ve departman bazlı kullanıcı rollerini düzenleyin.',
        },
        {
          id: 4,
          num: '04',
          title: 'Veritabanı & Dağıtım',
          subtitle: 'SQLite / PostgreSQL',
          desc: 'Veritabanı motoru, başlatıcı betikleri, port ve örnek veri tercihlerini ayarlayın.',
        },
        {
          id: 5,
          num: '05',
          title: 'Çıktı & Kurulum',
          subtitle: 'Sandbox ve ZIP',
          desc: 'Sistemi canlı sandbox oturumunda test edin veya taşınabilir paketi indirin.',
        },
      ],
    },
    step1: {
      identitySection: 'Kurumsal Kimlik',
      companyName: 'Şirket Adı',
      companyNamePlaceholder: 'Anadolu Makina Sanayi A.Ş.',
      slugLabel: 'Paket Kodu (Slug)',
      slugAuto: 'otomatik',
      companyCode: 'Şirket Kodu (BUKRS)',
      sector: 'Sektör',
      taxId: 'Vergi Kimlik No (VKN)',
      appTitle: 'Uygulama Başlığı',
      appTitlePlaceholder: 'Anadolu ERP',
      localizationSection: 'Yerelleştirme & Vergi',
      language: 'Arayüz Dili',
      currency: 'Para Birimi',
      vatRate: 'KDV Oranı (%)',
      brandingSection: 'Marka Rengi & Logo',
      primaryColor: 'Tema Rengi',
      customColorHint: 'Özel hex renk',
      logoLabel: 'Logo Görseli',
      logoOptionalHint: 'maks. 500 KB',
      logoUpload: 'Yükle',
      logoChange: 'Değiştir',
      logoRemove: 'Kaldır',
      monogram: 'Monogram',
      invalidImageTitle: 'Geçersiz dosya türü',
      invalidImageDesc: 'PNG, JPG, SVG veya WEBP formatında görsel seçin.',
      logoTooBigTitle: 'Dosya boyutu çok büyük',
      logoTooBigDesc: (kb) => `Seçilen dosya ${kb} KB. Limit 500 KB.`,
      logoAddedTitle: 'Logo güncellendi',
      logoReadErrTitle: 'Dosya okunamadı',
      logoReadErrDesc: 'Görsel işlenirken hata oluştu.',
      sectors: {
        'Üretim & İmalat': 'Üretim & İmalat',
        'E-Ticaret & Perakende': 'E-Ticaret & Perakende',
        'Lojistik & Depolama': 'Lojistik & Depolama',
        'Kurumsal Holding': 'Kurumsal Holding',
        'Hizmet & Danışmanlık': 'Hizmet & Danışmanlık',
        'Gıda & İçecek': 'Gıda & İçecek',
        'İnşaat & Taahhüt': 'İnşaat & Taahhüt',
        'Otomotiv & Yan Sanayi': 'Otomotiv & Yan Sanayi',
        'Teknoloji & Yazılım': 'Teknoloji & Yazılım',
        'Sağlık & Medikal': 'Sağlık & Medikal',
      },
      currencies: {
        TRY: 'Türk Lirası (TRY)',
        USD: 'ABD Doları (USD)',
        EUR: 'Euro (EUR)',
      },
    },
    step2: {
      modulesSection: 'İş Modülleri',
      selectAll: 'Tümünü seç',
      tablesSuffix: (n) => `${n} tablo`,
      minModuleWarnTitle: 'En az 1 modül zorunlu',
      minModuleWarnDesc: 'Sistemin çalışması için en az bir modül aktif kalmalıdır.',
      customFieldsTitle: 'Özel Alan Tanımları',
      customFieldsSub: 'MM01 (Malzeme) ve XD01 (Müşteri) şemalarına JSON tabanlı alan ekleyin.',
      targetCard: 'Hedef Tablo',
      entityMaterial: 'mm_materials (MM01)',
      entityCustomer: 'sd_customers (XD01)',
      fieldLabel: 'Etiket',
      fieldLabelPlaceholder: 'Raf Kodu',
      fieldKey: 'Anahtar',
      fieldType: 'Tip',
      typeText: 'Metin',
      typeNumber: 'Sayı',
      typeSelect: 'Seçim',
      selectOptionsLabel: 'Seçenekler (virgülle)',
      selectOptionsPlaceholder: 'A Sınıfı, B Sınıfı, İhracat',
      requiredField: 'Zorunlu',
      addFieldBtn: 'Alan Ekle',
      noFieldsYet: 'Özel alan tanımlanmadı.',
      requiredBadge: 'Zorunlu',
      optionalBadge: 'İsteğe bağlı',
      removeFieldTitle: 'Sil',
      colEntity: 'Varlık',
      colLabel: 'Etiket',
      colKey: 'Anahtar',
      colType: 'Tip',
      colRequired: 'Durum',
      entityShortMaterial: 'Malzeme',
      entityShortCustomer: 'Müşteri',
      errLabelReqTitle: 'Etiket zorunlu',
      errLabelReqDesc: 'Özel alan için bir etiket girin.',
      errDupTitle: 'Yinelenen anahtar',
      errDupDesc: (e, k) => `${e} üzerinde "${k}" zaten mevcut.`,
      errOptionsTitle: 'Seçenek eksik',
      errOptionsDesc: 'Seçim tipi için en az 2 değer girin.',
      fieldAddedTitle: 'Özel alan eklendi',
      modules: {
        MM: {
          name: 'Malzeme Yönetimi',
          shortName: 'Malzeme & Stok',
          description:
            'Malzeme kartları, MIGO hareket türleri (101/201/261/311/551/561/601), ağırlıklı ortalama maliyet (MAP), depo yeri stok görünümü ve satın alma.',
          tcodeLabels: {
            MM01: { label: 'Malzemeler', description: 'Stok ve özel alan yönetimi' },
            MIGO: { label: 'Hareketler', description: '101/201/261/311/551/561/601' },
            MB51: { label: 'Malzeme Belgeleri', description: 'Belge listesi ve iptal' },
            MMBE: { label: 'Stok Görünüm', description: 'Depo yeri bazlı stok & MAP' },
            ME21N: { label: 'Satın Alma', description: 'Tedarikçi siparişi' },
            XK01: { label: 'Tedarikçiler', description: 'Cari tedarikçi kartları' },
          },
          sampleKpiLabel: 'Stok Değeri',
          sampleKpiDelta: '+8,4%',
          sampleSecondary: '148 SKU · 3 Kritik',
        },
        SD: {
          name: 'Satış ve Dağıtım',
          shortName: 'Satış & Fatura',
          description:
            'Müşteri kartları, KDV hesaplı satış siparişleri, faturalama ve imzasız UBL-TR 1.2 e-Fatura taslak dışa aktarımı.',
          tcodeLabels: {
            XD01: { label: 'Müşteriler', description: 'Müşteri kartları' },
            VA01: { label: 'Siparişler', description: 'KDV hesaplı satış' },
            VF01: { label: 'Faturalar', description: 'Yazdırma ve UBL-TR 1.2' },
          },
          sampleKpiLabel: 'Aylık Satış',
          sampleKpiDelta: '+14,2%',
          sampleSecondary: '64 Sipariş · 18 Fatura',
        },
        FI: {
          name: 'Finansal Muhasebe',
          shortName: 'Finans & Defter',
          description:
            'Tekdüzen Hesap Planı tabanlı çift taraflı yevmiye defteri (minor unit), ters kayıt (FB03) ve mizan (F.01) raporları.',
          tcodeLabels: {
            FB50: { label: 'Yevmiye', description: 'Çift taraflı fiş girişi' },
            FB03: { label: 'Belge & Ters Kayıt', description: 'Muhasebe belgesi' },
            'F.01': { label: 'Mizan', description: 'Borç / alacak dengesi' },
          },
          sampleKpiLabel: 'Net Bakiye',
          sampleKpiDelta: '+11,6%',
          sampleSecondary: '42 Belge · Dengeli',
        },
        HR: {
          name: 'İnsan Kaynakları',
          shortName: 'Personel & İzin',
          description: 'Personel sicil kayıtları, departman takibi ve izin onay iş akışı.',
          tcodeLabels: {
            PA30: { label: 'Personel & İzin', description: 'Sicil ve izin onayı' },
          },
          sampleKpiLabel: 'Aktif Personel',
          sampleKpiDelta: '3 izin',
          sampleSecondary: '6 Departman · %96 Devam',
        },
        PP: {
          name: 'Üretim Planlama',
          shortName: 'BOM & İş Emri',
          description: 'Ürün reçeteleri (BOM), birim maliyet analizi ve iş emri aşama takibi.',
          tcodeLabels: {
            CS01: { label: 'Reçeteler', description: 'BOM bileşen ağacı' },
            CO01: { label: 'İş Emirleri', description: 'Üretim takibi' },
          },
          sampleKpiLabel: 'Açık İş Emri',
          sampleKpiDelta: '9 zamanında',
          sampleSecondary: '7 BOM · %91 OEE',
        },
      },
    },
    step3: {
      adminTitle: 'Birincil Yönetici (ADMIN)',
      adminSub: 'İlk giriş ve SU01 kullanıcı / yedekleme yönetimi için tam yetki.',
      fullName: 'Ad Soyad',
      fullNamePlaceholder: 'Ayşe Yılmaz',
      department: 'Departman',
      departmentPlaceholder: 'Bilgi İşlem',
      emailLogin: 'E-posta',
      initialPassword: 'Şifre',
      showHidePw: 'Şifreyi göster / gizle',
      generatePw: 'Rastgele şifre üret',
      pwSecurityNote:
        'Şifreler veritabanına crypto.scrypt ile tuzlanarak kaydedilir. Üretim paketinde ilk girişte şifre değişimi zorunludur; 5 hatalı denemede hesap 15 dakika kilitlenir.',
      extraUsersTitle: 'Ek Kullanıcılar & RBAC',
      addUser: 'Kullanıcı Ekle',
      noExtraUsers: 'Ek kullanıcı tanımlanmadı. Kurulum sonrası SU01 ekranından da eklenebilir.',
      roleLabel: 'Rol',
      removeUserTitle: 'Kaldır',
      userAddedTitle: 'Kullanıcı satırı eklendi',
      userAddedDesc: 'Ad, e-posta ve rol bilgilerini doldurun.',
      defaultDept: 'Operasyon',
      roles: {
        ADMIN: { label: 'ADMIN', description: 'Tam yetki ve SU01 yönetimi' },
        MM_USER: { label: 'MM_USER', description: 'MM01, MIGO, ME21N, XK01' },
        SD_USER: { label: 'SD_USER', description: 'XD01, VA01, VF01' },
        FI_USER: { label: 'FI_USER', description: 'FB50 yevmiye & rapor' },
        HR_USER: { label: 'HR_USER', description: 'PA30 personel & izin' },
        PP_USER: { label: 'PP_USER', description: 'CS01 BOM & CO01' },
        VIEWER: { label: 'VIEWER', description: 'Salt okunur izleyici' },
      },
    },
    step4: {
      dbSectionTitle: 'Veritabanı Motoru',
      sqliteTitle: 'SQLite',
      sqliteBadge: 'Önerilen · Ek Kurulum Gerekmez',
      sqliteReadyBadge: (v) => (v ? `Bu Bilgisayarda Hazır (${v})` : 'Bu Bilgisayarda Hazır'),
      sqliteNoTerminalNote: 'Ek kurulum veya terminal komutu gerekmez.',
      sqliteDesc:
        'Node.js 22.5+ yerleşik SQLite motorunu kullanır. Çift tıklayarak doğrudan başlatılır.',
      sqlitePro1: 'Tek dosya yedekleme (data/erp.db)',
      sqlitePro2: 'Harici veritabanı sunucusu gerektirmez, çevrimdışı çalışır',
      sqliteReq: 'Gereksinim: Node.js v22.5+',
      pgTitle: 'PostgreSQL + Docker',
      pgBadge: 'İleri Düzey / BT',
      pgDockerReadyBadge: 'Docker Desktop Çalışıyor',
      pgDockerMissingTitle: 'Bu bilgisayarda Docker Desktop kurulu değil',
      pgDockerMissingBody:
        'PostgreSQL modu için Docker gerekir. Başlatıcılar Docker yoksa tek tıkla SQLite seçeneği sunar.',
      pgDockerDownloadLink: 'Docker Desktop İndir',
      pgDockerFallbackNote: 'ERP-Masaustu-Baslat.vbs ve baslat.bat otomatik SQLite yedeği içerir.',
      pgDockerStoppedTitle: 'Docker Desktop kurulu ancak çalışmıyor',
      pgDockerStoppedBody: 'PostgreSQL modunu kullanmak için Docker Desktop uygulamasını başlatın.',
      pgDesc:
        'Çok kullanıcılı sunucular için PostgreSQL 16 + Docker Compose yapılandırması üretir.',
      pgPro1: 'Yüksek eşzamanlılık ve ölçeklenebilirlik',
      pgPro2: 'docker-compose.yml ve Dockerfile dahil',
      pgReq: 'Gereksinim: Docker veya PG 14+ & npm install',
      targetOsTitle: 'Hedef İşletim Sistemi Başlatıcıları',
      osWindowsTitle: 'Windows',
      osWindowsSub: 'baslat.bat + .vbs',
      osUnixTitle: 'macOS / Linux',
      osUnixSub: 'start.sh (+x)',
      osBothTitle: 'Her İkisi',
      osBothSub: 'Tüm başlatıcılar',
      portTitle: 'Sunucu Portu',
      portSub: 'Yerel erişim:',
      demoTitle: 'Örnek Demo Verilerle Başlat',
      demoDesc: 'İlk açılışta gerçekçi örnek kayıtlar otomatik yüklenir.',
    },
    step5: {
      metricsModules: 'Modül',
      metricsTables: 'Tablo',
      metricsTcodes: 'T-Code',
      metricsUsers: 'Kullanıcı',
      serverValidationWarnings: 'Doğrulama uyarıları',
      sandboxSectionTitle: 'Önce Test Edin, Sonra İndirin',
      sandboxSectionDesc:
        'Bu yapılandırmadan geçici, izole bir ERP oturumu başlatıp yeni sekmede gerçek API ve veritabanıyla deneyin.',
      sandboxBtn: "Canlı Sandbox'ta Dene",
      sandboxLaunching: 'Sandbox başlatılıyor...',
      sandboxReadyTitle: (m) => `Canlı sandbox hazır (${m} dk sonra otomatik temizlenir)`,
      sandboxOpenTab: 'Yeni Sekmede Aç',
      sandboxCredentialsHint: 'Giriş bilgileri:',
      downloadZipBtn: 'ERP Paketini İndir (.ZIP)',
      generatingZipBtn: 'Paket hazırlanıyor...',
      downloadGuideBtn: 'KURULUM.html İndir',
      zipDownloadedBanner: (name) => `${name} indirildi. Başlatmadan önce arşivi klasöre çıkartın.`,
      fileTreeTitle: 'Paket Dosya Ağacı',
      filesApprox: (n) => `${n} dosya`,
      guideTitle: 'Kurulum Rehberi',
      tabWindows: 'Windows',
      tabUnix: 'macOS / Linux',
      winrarWarningTitle: '1. Adım (Önemli): Arşivi önce bir klasöre çıkartın',
      winrarWarningBody:
        'ZIP / WinRAR dosyasına sağ tıklayıp "Tümünü Ayıkla / Klasöre Çıkart" deyin. Arşiv içinden doğrudan çalıştırılmaz.',
      sqliteStep1: 'İndirilen ZIP dosyasını bir klasöre çıkartın.',
      sqliteStep2Win: 'Klasör içindeki başlatıcıya çift tıklayın — terminal komutu gerekmez.',
      sqliteStep2WinVbs: 'ERP-Masaustu-Baslat.vbs — önerilen (sessiz sunucu + pencere)',
      sqliteStep2WinBat: 'baslat.bat — alternatif (konsol loglarıyla)',
      sqliteStep2Unix: 'Klasör içinde start.sh dosyasını çalıştırın.',
      pwaTipTitle: 'Masaüstü Uygulaması Gibi Kurun (PWA)',
      pwaTipBody:
        'Tarayıcıda ERP açıldığında adres çubuğundaki "Uygulamayı Yükle" simgesine tıklayarak bağımsız masaüstü penceresi olarak sabitleyebilirsiniz.',
      sqliteNodeFreshHint: 'Farklı bir bilgisayara kuracaksanız:',
      sqliteNodeLinkLabel: 'nodejs.org (Node.js LTS)',
      pgFallbackBannerTitle: 'Docker kurulu değilse tek tıkla SQLite',
      pgFallbackBannerBody:
        'ERP-Masaustu-Baslat.vbs veya baslat.bat Docker bulamadığında yerleşik SQLite ile açma seçeneğini otomatik sunar.',
      pgStep1: 'İndirilen ZIP dosyasını bir klasöre çıkartın.',
      pgStep2: 'Docker Desktop kurup başlatın (BT ekibi / ileri düzey).',
      pgStep2LinkLabel: 'Docker Desktop İndir',
      pgStep3: 'baslat.bat veya ERP-Masaustu-Baslat.vbs dosyasına çift tıklayın.',
      pgStep3Hint: 'Docker Compose otomatik çalışır ve masaüstü penceresi açılır.',
      terminalDetailsSummary: 'Geliştirici / Terminal Komutları — İsteğe Bağlı',
      pgOpenInFolderHint:
        'Komutları klasörün içinde açın: Shift + Sağ Tık → "PowerShell penceresini burada aç".',
      pgStep2Label: 'Manuel PostgreSQL bağlantısı:',
      pgHealthLabel: 'Sağlık kontrolü:',
      copy: 'Kopyala',
      copied: 'Kopyalandı',
      copyFailedTitle: 'Kopyalanamadı',
      copyFailedDesc: 'Tarayıcı pano erişimini reddetti.',
      credentialsTitle: (url) => `İlk Giriş Bilgileri (${url})`,
      emailAdminLabel: 'E-posta (ADMIN)',
      passwordLabel: 'Şifre',
      faqTitle: 'Sorun Giderme',
      faqs: [
        {
          q: 'Arşiv içinden çalıştırınca server.mjs bulunamadı',
          a: 'Arşivi çift tıklayıp içinden çalıştırmayın. Önce sağ tıklayıp normal bir klasöre çıkartın.',
        },
        {
          q: 'Node.js sürümü yetersiz',
          a: 'Yerleşik SQLite için Node.js v22.5+ gerekir (v24 LTS önerilir).',
        },
        {
          q: 'Port kullanımda (EADDRINUSE)',
          a: 'erp.config.json içindeki port numarasını değiştirin (ör. 4005).',
        },
        {
          q: 'Veritabanını nasıl yedeklerim?',
          a: 'ADMIN ile SU01 ekranından JSON yedek alabilir veya data/erp.db dosyasını kopyalayabilirsiniz.',
        },
      ],
      treeLabels: {
        server: '(Node.js ERP sunucusu)',
        checkEnv: '(Ortam doğrulama)',
        config: '(Şirket yapılandırması)',
        guide: '(Çevrimdışı rehber)',
        bat: '(Windows konsol başlatıcı)',
        vbs: '(Windows sessiz başlatıcı)',
        sh: '(macOS / Linux başlatıcı)',
        compose: '(PostgreSQL 16 + ERP)',
        dockerfile: '(Node 24 Alpine)',
        envExample: '(Ortam değişkenleri)',
        adapter: '(SQLite / PG katmanı)',
        schema: '(Tablo oluşturucu)',
        schemaSql: (n, d) => `(${n} modül · ${d})`,
        seed: '(Kullanıcı & demo veri)',
        dashboard: '(KPI özet API)',
        admin: '(SU01 API)',
        publicDir: '(Derlenmiş ERP arayüzü + PWA)',
      },
    },
    inspector: {
      tabUi: 'Arayüz',
      tabSql: 'SQL Şeması',
      tabJson: 'erp.config.json',
      openSandbox: "Sandbox'ta Aç",
      welcome: (name) => `Hoş geldiniz, ${name}`,
      welcomeSub: (sector, count) => `${sector} · ${count} modül`,
      demoBadge: 'Demo veri',
      emptyDataBadge: 'Temiz başlangıç',
      launchpad: 'Launchpad',
      tcodePlaceholder: 'T-Code',
      customFieldsActive: (n) => `Özel alanlar (${n})`,
      trendTitle: 'Aktivite Trendi',
      trendSub: (c) => `6 ay · ${c}`,
      backToLaunchpad: 'Launchpad',
      newRecord: '+ Yeni',
      customFieldsScreenNote: 'Özel alanlar',
      emptyTitle: 'Demo veriler kapalı',
      emptyDesc: 'İlk kurulum boş veritabanı ile başlar.',
      sqlMeta: (t, d) => `${t} tablo · ${d.toUpperCase()}`,
      sqlLoading: 'Sunucudan güncelleniyor...',
      sqlOffline:
        'Canlı şema önizlemesi için portal sunucusuna (POST /api/preview-schema) bağlanılamadı.',
      sqlRetry: 'Tekrar Dene',
      tcodeMatrixTitle: 'Aktif T-Code Matrisi',
      showPasswords: 'Şifreleri göster',
      hidePasswords: 'Şifreleri gizle',
      copy: 'Kopyala',
      copied: 'Kopyalandı',
      chartTrend: 'Trend',
      chartBreakdown: 'Dağılım',
      chartVolume: 'Hacim',
      chartTotal: 'Toplam',
      chartShare: (pct) => `%${pct} pay`,
      chartPrimaryLabel: 'Gelir',
      chartSecondaryLabel: 'Gider',
      chartPeakTag: 'Zirve',
      chartTrajectorySub: '6 Aylık Görünüm',
      chartBreakdownSub: 'Modül & Kategori Payı',
      chartVolumeSub: 'Aylık Karşılaştırma',
    },
    validation: {
      companyName: 'Geçerli bir şirket adı girin (en az 2 karakter).',
      slug: 'Paket kodu (slug) boş olamaz.',
      companyCode: 'SAP şirket kodu zorunludur.',
      appTitle: 'Uygulama başlığı boş olamaz.',
      vatRate: 'KDV oranı 0–100 arasında olmalıdır.',
      modulesEmpty: 'En az bir modül seçin.',
      adminRequired: 'En az bir ADMIN kullanıcısı zorunludur.',
      adminName: 'Yönetici adı zorunludur.',
      adminEmail: 'Geçerli bir yönetici e-postası girin.',
      adminPw: 'Yönetici şifresi en az 6 karakter olmalıdır.',
      userName: (i) => `#${i} kullanıcı adı zorunludur.`,
      userEmail: (i) => `#${i} kullanıcı e-postası geçersiz.`,
      userPw: (i) => `#${i} şifre en az 6 karakter olmalıdır.`,
      portRange: 'Port 1024–65535 arasında olmalıdır.',
    },
    toasts: {
      presetAppliedTitle: (name) => `${name} şablonu yüklendi`,
      presetAppliedDesc: (m, db) => `${m} modül · ${db}`,
      resetTitle: 'Varsayılan ayarlara dönüldü',
      stepInvalidTitle: 'Eksik veya hatalı alan',
      stepMissingWarning: 'Önce eksik alanları tamamlayın',
      jsonExportedTitle: 'JSON dışa aktarıldı',
      jsonImportErrTitle: 'JSON içe aktarılamadı',
      jsonImportErrSchema: 'Geçersiz SapForgeConfig şeması.',
      jsonImportErrDefault: 'Geçersiz JSON formatı.',
      jsonImportedTitle: 'JSON yüklendi',
      zipSuccessTitle: 'ZIP paketi indirildi',
      zipSuccessDesc: (f) => `${f} — önce arşivi klasöre çıkartın.`,
      zipErrTitle: 'Paket oluşturulamadı',
      zipErrDefault: 'ZIP üretilirken hata oluştu.',
      guideSuccessTitle: 'Kurulum rehberi indirildi',
      guideSuccessDesc: 'Tarayıcıda çevrimdışı açabilirsiniz.',
      guideErrTitle: 'Rehber oluşturulamadı',
      guideErrDefault: 'Rehber indirilemedi.',
      sandboxLaunchedTitle: 'Canlı sandbox başlatıldı',
      sandboxLaunchedDesc: (email) => `Giriş: ${email}`,
      sandboxErrTitle: 'Sandbox başlatılamadı',
      sandboxErrDefault: 'Canlı önizleme oturumu açılamadı.',
    },
  },
  en: {
    meta: {
      documentTitle: 'SAPForge — Enterprise ERP Configuration Workbench',
    },
    navbar: {
      importJson: 'Import',
      exportJson: 'Export',
      trySandbox: 'Try Live Sandbox',
      launchingSandbox: 'Starting...',
      openMenu: 'Open menu',
    },
    rail: {
      stepsHeading: 'Configuration',
      templatesHeading: 'Templates',
      modCountSuffix: 'mod',
      reset: 'Reset',
      nodeLabel: (v) => (v ? `Node ${v}` : 'Node 22.5+'),
      presets: {
        uretim: {
          name: 'Manufacturing',
          description: 'Inventory, BOM, work orders, sales & finance.',
        },
        eticaret: { name: 'E-Commerce', description: 'Orders, invoicing, stock & cashflow.' },
        lojistik: { name: 'Logistics', description: 'Warehouse, vendors, shipping & HR.' },
        kurumsal: { name: 'Enterprise', description: 'All 5 modules ready out of the box.' },
        hizmet: { name: 'Services', description: 'Inventory-free billing, finance & HR.' },
      },
    },
    steps: {
      back: 'Back',
      next: 'Next',
      goToSummary: 'Output & Setup',
      items: [
        {
          id: 1,
          num: '01',
          title: 'Company & Identity',
          subtitle: 'Code, locale, brand',
          desc: 'Configure company identity, localization, tax rate and branding.',
        },
        {
          id: 2,
          num: '02',
          title: 'Modules & Fields',
          subtitle: 'Scope and custom fields',
          desc: 'Select active SAP modules and extend material/customer schemas.',
        },
        {
          id: 3,
          num: '03',
          title: 'Users & Roles',
          subtitle: 'RBAC access control',
          desc: 'Configure the primary ADMIN account and department user roles.',
        },
        {
          id: 4,
          num: '04',
          title: 'Database & Deploy',
          subtitle: 'SQLite / PostgreSQL',
          desc: 'Set database engine, launcher scripts, port and demo seed data.',
        },
        {
          id: 5,
          num: '05',
          title: 'Output & Setup',
          subtitle: 'Sandbox and ZIP',
          desc: 'Test your system in a live ephemeral sandbox or download the package.',
        },
      ],
    },
    step1: {
      identitySection: 'Corporate Identity',
      companyName: 'Company Name',
      companyNamePlaceholder: 'Anatolia Machinery Inc.',
      slugLabel: 'Package Slug',
      slugAuto: 'auto',
      companyCode: 'Company Code (BUKRS)',
      sector: 'Industry Sector',
      taxId: 'Tax ID',
      appTitle: 'Application Title',
      appTitlePlaceholder: 'Anatolia ERP',
      localizationSection: 'Localization & Tax',
      language: 'Interface Language',
      currency: 'Currency',
      vatRate: 'VAT Rate (%)',
      brandingSection: 'Brand Color & Logo',
      primaryColor: 'Theme Color',
      customColorHint: 'Custom hex color',
      logoLabel: 'Logo Image',
      logoOptionalHint: 'max 500 KB',
      logoUpload: 'Upload',
      logoChange: 'Replace',
      logoRemove: 'Remove',
      monogram: 'Monogram',
      invalidImageTitle: 'Invalid file type',
      invalidImageDesc: 'Choose a PNG, JPG, SVG or WEBP image.',
      logoTooBigTitle: 'File too large',
      logoTooBigDesc: (kb) => `Selected file is ${kb} KB. Max limit is 500 KB.`,
      logoAddedTitle: 'Logo updated',
      logoReadErrTitle: 'Failed to read file',
      logoReadErrDesc: 'Could not process the selected image.',
      sectors: {
        'Üretim & İmalat': 'Manufacturing',
        'E-Ticaret & Perakende': 'E-Commerce & Retail',
        'Lojistik & Depolama': 'Logistics & Warehousing',
        'Kurumsal Holding': 'Enterprise Holding',
        'Hizmet & Danışmanlık': 'Services & Consulting',
        'Gıda & İçecek': 'Food & Beverage',
        'İnşaat & Taahhüt': 'Construction',
        'Otomotiv & Yan Sanayi': 'Automotive',
        'Teknoloji & Yazılım': 'Technology & Software',
        'Sağlık & Medikal': 'Healthcare & Medical',
      },
      currencies: {
        TRY: 'Turkish Lira (TRY)',
        USD: 'US Dollar (USD)',
        EUR: 'Euro (EUR)',
      },
    },
    step2: {
      modulesSection: 'Business Modules',
      selectAll: 'Select all',
      tablesSuffix: (n) => `${n} tables`,
      minModuleWarnTitle: 'At least 1 module required',
      minModuleWarnDesc: 'Keep at least one active module.',
      customFieldsTitle: 'Custom Field Definitions',
      customFieldsSub: 'Extend mm_materials (MM01) and sd_customers (XD01) with JSON fields.',
      targetCard: 'Target Table',
      entityMaterial: 'mm_materials (MM01)',
      entityCustomer: 'sd_customers (XD01)',
      fieldLabel: 'Label',
      fieldLabelPlaceholder: 'Bin Code',
      fieldKey: 'Key',
      fieldType: 'Type',
      typeText: 'Text',
      typeNumber: 'Number',
      typeSelect: 'Select',
      selectOptionsLabel: 'Options (comma-separated)',
      selectOptionsPlaceholder: 'Grade A, Grade B, Export',
      requiredField: 'Required',
      addFieldBtn: 'Add Field',
      noFieldsYet: 'No custom fields defined.',
      requiredBadge: 'Required',
      optionalBadge: 'Optional',
      removeFieldTitle: 'Delete',
      colEntity: 'Entity',
      colLabel: 'Label',
      colKey: 'Key',
      colType: 'Type',
      colRequired: 'Constraint',
      entityShortMaterial: 'Material',
      entityShortCustomer: 'Customer',
      errLabelReqTitle: 'Label required',
      errLabelReqDesc: 'Enter a label for the custom field.',
      errDupTitle: 'Duplicate key',
      errDupDesc: (e, k) => `"${k}" already exists on ${e}.`,
      errOptionsTitle: 'Missing options',
      errOptionsDesc: 'Enter at least 2 options for Select fields.',
      fieldAddedTitle: 'Custom field added',
      modules: {
        MM: {
          name: 'Materials Management',
          shortName: 'Materials & Stock',
          description:
            'Material masters, MIGO movement types (101/201/261/311/551/561/601), moving average price (MAP) valuation, storage location stock and purchasing.',
          tcodeLabels: {
            MM01: { label: 'Materials', description: 'Stock & custom fields' },
            MIGO: { label: 'Movements', description: '101/201/261/311/551/561/601' },
            MB51: { label: 'Material Docs', description: 'Document list & cancel' },
            MMBE: { label: 'Stock Overview', description: 'Storage location & MAP' },
            ME21N: { label: 'Purchasing', description: 'Purchase orders' },
            XK01: { label: 'Vendors', description: 'Supplier master' },
          },
          sampleKpiLabel: 'Stock Value',
          sampleKpiDelta: '+8.4%',
          sampleSecondary: '148 SKUs · 3 Low',
        },
        SD: {
          name: 'Sales & Distribution',
          shortName: 'Sales & Billing',
          description:
            'Customer master, VAT-calculated sales orders, invoicing and unsigned UBL-TR 1.2 e-Invoice draft export.',
          tcodeLabels: {
            XD01: { label: 'Customers', description: 'Customer master' },
            VA01: { label: 'Orders', description: 'VAT sales orders' },
            VF01: { label: 'Invoices', description: 'Print & UBL-TR 1.2 draft' },
          },
          sampleKpiLabel: 'Monthly Sales',
          sampleKpiDelta: '+14.2%',
          sampleSecondary: '64 Orders · 18 Billed',
        },
        FI: {
          name: 'Financial Accounting',
          shortName: 'Finance & Ledger',
          description:
            'Double-entry ledger on the Turkish Uniform Chart of Accounts (minor units), document reversal (FB03) and trial balance (F.01).',
          tcodeLabels: {
            FB50: { label: 'Journal Entry', description: 'Double-entry posting' },
            FB03: { label: 'Document & Reverse', description: 'Accounting document' },
            'F.01': { label: 'Trial Balance', description: 'Debit / credit balance' },
          },
          sampleKpiLabel: 'Net Balance',
          sampleKpiDelta: '+11.6%',
          sampleSecondary: '42 Docs · Balanced',
        },
        HR: {
          name: 'Human Resources',
          shortName: 'Staff & Leave',
          description: 'Employee directory, departments and leave request approvals.',
          tcodeLabels: {
            PA30: { label: 'HR & Leave', description: 'Records & approvals' },
          },
          sampleKpiLabel: 'Headcount',
          sampleKpiDelta: '3 pending',
          sampleSecondary: '6 Depts · 96% Present',
        },
        PP: {
          name: 'Production Planning',
          shortName: 'BOM & Work Orders',
          description: 'Bills of materials (BOM), unit cost rollup and work order tracking.',
          tcodeLabels: {
            CS01: { label: 'BOMs', description: 'Component tree' },
            CO01: { label: 'Work Orders', description: 'Production flow' },
          },
          sampleKpiLabel: 'Open Orders',
          sampleKpiDelta: '9 on time',
          sampleSecondary: '7 BOMs · 91% OEE',
        },
      },
    },
    step3: {
      adminTitle: 'Primary Administrator (ADMIN)',
      adminSub: 'Full access for initial sign-in and SU01 user & backup administration.',
      fullName: 'Full Name',
      fullNamePlaceholder: 'Jane Miller',
      department: 'Department',
      departmentPlaceholder: 'IT Systems',
      emailLogin: 'Email',
      initialPassword: 'Password',
      showHidePw: 'Show / hide password',
      generatePw: 'Generate password',
      pwSecurityNote:
        'Passwords are stored salted and hashed with crypto.scrypt. Generated packages enforce password change on first login and lock accounts for 15 minutes after 5 failed attempts.',
      extraUsersTitle: 'Additional Users & RBAC',
      addUser: 'Add User',
      noExtraUsers: 'No extra users defined. You can also manage users in SU01 after setup.',
      roleLabel: 'Role',
      removeUserTitle: 'Remove',
      userAddedTitle: 'User row added',
      userAddedDesc: 'Fill in name, email and role.',
      defaultDept: 'Operations',
      roles: {
        ADMIN: { label: 'ADMIN', description: 'Full access & SU01 admin' },
        MM_USER: { label: 'MM_USER', description: 'MM01, MIGO, ME21N, XK01' },
        SD_USER: { label: 'SD_USER', description: 'XD01, VA01, VF01' },
        FI_USER: { label: 'FI_USER', description: 'FB50 journal & reports' },
        HR_USER: { label: 'HR_USER', description: 'PA30 staff & leave' },
        PP_USER: { label: 'PP_USER', description: 'CS01 BOM & CO01' },
        VIEWER: { label: 'VIEWER', description: 'Read-only access' },
      },
    },
    step4: {
      dbSectionTitle: 'Database Engine',
      sqliteTitle: 'SQLite',
      sqliteBadge: 'Recommended · No Extra Setup',
      sqliteReadyBadge: (v) => (v ? `Ready on This PC (${v})` : 'Ready on This PC'),
      sqliteNoTerminalNote: 'No extra install or terminal commands required.',
      sqliteDesc: 'Uses built-in Node.js 22.5+ SQLite engine. Starts directly with a double-click.',
      sqlitePro1: 'Single-file backup (data/erp.db)',
      sqlitePro2: 'No external database server required, works offline',
      sqliteReq: 'Requires: Node.js v22.5+',
      pgTitle: 'PostgreSQL + Docker',
      pgBadge: 'Advanced / IT',
      pgDockerReadyBadge: 'Docker Desktop Running',
      pgDockerMissingTitle: 'Docker Desktop is not installed on this PC',
      pgDockerMissingBody:
        'PostgreSQL mode requires Docker. Launchers offer one-click SQLite fallback if Docker is missing.',
      pgDockerDownloadLink: 'Download Docker Desktop',
      pgDockerFallbackNote:
        'ERP-Masaustu-Baslat.vbs and baslat.bat include automatic SQLite fallback.',
      pgDockerStoppedTitle: 'Docker Desktop is installed but not running',
      pgDockerStoppedBody: 'Start Docker Desktop before launching PostgreSQL mode.',
      pgDesc: 'Generates PostgreSQL 16 + Docker Compose configuration for multi-user servers.',
      pgPro1: 'High concurrency and scalability',
      pgPro2: 'Includes docker-compose.yml and Dockerfile',
      pgReq: 'Requires: Docker or PG 14+ & npm install',
      targetOsTitle: 'Target OS Launchers',
      osWindowsTitle: 'Windows',
      osWindowsSub: 'baslat.bat + .vbs',
      osUnixTitle: 'macOS / Linux',
      osUnixSub: 'start.sh (+x)',
      osBothTitle: 'Both',
      osBothSub: 'All launchers',
      portTitle: 'Server Port',
      portSub: 'Local URL:',
      demoTitle: 'Seed Sample Demo Data',
      demoDesc: 'Loads realistic sample records on first boot.',
    },
    step5: {
      metricsModules: 'Modules',
      metricsTables: 'Tables',
      metricsTcodes: 'T-Codes',
      metricsUsers: 'Users',
      serverValidationWarnings: 'Validation warnings',
      sandboxSectionTitle: 'Test First, Download Second',
      sandboxSectionDesc:
        'Boot an isolated ephemeral ERP session from this configuration and inspect the real API and database in a new tab.',
      sandboxBtn: 'Launch Live Sandbox Now',
      sandboxLaunching: 'Starting sandbox...',
      sandboxReadyTitle: (m) => `Live sandbox ready (auto-expires in ${m} min)`,
      sandboxOpenTab: 'Open in New Tab',
      sandboxCredentialsHint: 'Sign-in:',
      downloadZipBtn: 'Download ERP Package (.ZIP)',
      generatingZipBtn: 'Building package...',
      downloadGuideBtn: 'Download KURULUM.html',
      zipDownloadedBanner: (name) => `${name} downloaded. Extract the archive before launching.`,
      fileTreeTitle: 'Package File Tree',
      filesApprox: (n) => `${n} files`,
      guideTitle: 'Setup Guide',
      tabWindows: 'Windows',
      tabUnix: 'macOS / Linux',
      winrarWarningTitle: 'Step 1 (Important): Extract the archive first',
      winrarWarningBody:
        'Right-click the ZIP / WinRAR file and choose Extract All. Do not launch directly inside the archive.',
      sqliteStep1: 'Extract the downloaded ZIP archive to a folder.',
      sqliteStep2Win: 'Double-click the launcher inside — no terminal commands required.',
      sqliteStep2WinVbs: 'ERP-Masaustu-Baslat.vbs — recommended (silent server + window)',
      sqliteStep2WinBat: 'baslat.bat — alternative (console logs)',
      sqliteStep2Unix: 'Run start.sh inside the extracted folder.',
      pwaTipTitle: 'Install as a Desktop App (PWA)',
      pwaTipBody:
        'Once opened in Edge or Chrome, click "Install App" in the address bar to pin it as a standalone desktop window.',
      sqliteNodeFreshHint: 'When moving to a fresh PC:',
      sqliteNodeLinkLabel: 'nodejs.org (Node.js LTS)',
      pgFallbackBannerTitle: 'One-click SQLite fallback without Docker',
      pgFallbackBannerBody:
        'If Docker is missing, ERP-Masaustu-Baslat.vbs or baslat.bat offers one-click startup with built-in SQLite.',
      pgStep1: 'Extract the downloaded ZIP archive to a folder.',
      pgStep2: 'Install and start Docker Desktop (IT team / advanced).',
      pgStep2LinkLabel: 'Download Docker Desktop',
      pgStep3: 'Double-click baslat.bat or ERP-Masaustu-Baslat.vbs.',
      pgStep3Hint: 'Docker Compose runs automatically and opens the app window.',
      terminalDetailsSummary: 'Developer / Terminal Commands — Optional',
      pgOpenInFolderHint:
        'Run commands inside the extracted folder: Shift + Right-click → "Open PowerShell window here".',
      pgStep2Label: 'Manual PostgreSQL connection:',
      pgHealthLabel: 'Health check:',
      copy: 'Copy',
      copied: 'Copied',
      copyFailedTitle: 'Copy failed',
      copyFailedDesc: 'Browser denied clipboard access.',
      credentialsTitle: (url) => `Initial Credentials (${url})`,
      emailAdminLabel: 'Email (ADMIN)',
      passwordLabel: 'Password',
      faqTitle: 'Troubleshooting',
      faqs: [
        {
          q: 'server.mjs not found when launching from archive',
          a: 'Extract the ZIP archive to a normal folder before running any launcher.',
        },
        {
          q: 'Node.js version too old',
          a: 'Built-in SQLite requires Node.js v22.5+ (v24 LTS recommended).',
        },
        {
          q: 'Port already in use (EADDRINUSE)',
          a: 'Update the port number inside erp.config.json (e.g. 4005).',
        },
        {
          q: 'How do I back up my database?',
          a: 'Use JSON export in SU01 as ADMIN, or copy data/erp.db in SQLite mode.',
        },
      ],
      treeLabels: {
        server: '(Node.js ERP server)',
        checkEnv: '(Env checker)',
        config: '(Company config)',
        guide: '(Offline setup guide)',
        bat: '(Windows console launcher)',
        vbs: '(Windows silent launcher)',
        sh: '(macOS / Linux launcher)',
        compose: '(PostgreSQL 16 + ERP)',
        dockerfile: '(Node 24 Alpine)',
        envExample: '(Env template)',
        adapter: '(SQLite / PG adapter)',
        schema: '(Schema initializer)',
        schemaSql: (n, d) => `(${n} mod · ${d})`,
        seed: '(Users & demo data)',
        dashboard: '(KPI summary API)',
        admin: '(SU01 API)',
        publicDir: '(Built ERP UI + PWA)',
      },
    },
    inspector: {
      tabUi: 'UI Preview',
      tabSql: 'SQL Schema',
      tabJson: 'erp.config.json',
      openSandbox: 'Open Sandbox',
      welcome: (name) => `Welcome, ${name}`,
      welcomeSub: (sector, count) => `${sector} · ${count} modules`,
      demoBadge: 'Demo data',
      emptyDataBadge: 'Clean start',
      launchpad: 'Launchpad',
      tcodePlaceholder: 'T-Code',
      customFieldsActive: (n) => `Custom fields (${n})`,
      trendTitle: 'Activity Trend',
      trendSub: (c) => `6 mo · ${c}`,
      backToLaunchpad: 'Launchpad',
      newRecord: '+ New',
      customFieldsScreenNote: 'Custom fields',
      emptyTitle: 'Demo data disabled',
      emptyDesc: 'Initial boot starts with an empty database.',
      sqlMeta: (t, d) => `${t} tables · ${d.toUpperCase()}`,
      sqlLoading: 'Refreshing from server...',
      sqlOffline:
        'Could not reach the portal server for live schema preview (POST /api/preview-schema).',
      sqlRetry: 'Retry',
      tcodeMatrixTitle: 'Active T-Code Matrix',
      showPasswords: 'Show passwords',
      hidePasswords: 'Hide passwords',
      copy: 'Copy',
      copied: 'Copied',
      chartTrend: 'Trend',
      chartBreakdown: 'Breakdown',
      chartVolume: 'Volume',
      chartTotal: 'Total',
      chartShare: (pct) => `${pct}% share`,
      chartPrimaryLabel: 'Income',
      chartSecondaryLabel: 'Expense',
      chartPeakTag: 'Peak',
      chartTrajectorySub: '6-Month Trajectory',
      chartBreakdownSub: 'Module & Category Share',
      chartVolumeSub: 'Monthly Comparison',
    },
    validation: {
      companyName: 'Enter a valid company name (min 2 chars).',
      slug: 'Package slug cannot be empty.',
      companyCode: 'SAP company code is required.',
      appTitle: 'Application title cannot be empty.',
      vatRate: 'VAT rate must be between 0 and 100.',
      modulesEmpty: 'Select at least one module.',
      adminRequired: 'At least one ADMIN user is required.',
      adminName: 'Admin name is required.',
      adminEmail: 'Enter a valid admin email.',
      adminPw: 'Admin password must be at least 6 characters.',
      userName: (i) => `User #${i} name is required.`,
      userEmail: (i) => `User #${i} email is invalid.`,
      userPw: (i) => `User #${i} password must be at least 6 chars.`,
      portRange: 'Port must be between 1024 and 65535.',
    },
    toasts: {
      presetAppliedTitle: (name) => `${name} template loaded`,
      presetAppliedDesc: (m, db) => `${m} modules · ${db}`,
      resetTitle: 'Reset to defaults',
      stepInvalidTitle: 'Invalid field',
      stepMissingWarning: 'Please fix highlighted fields first',
      jsonExportedTitle: 'JSON exported',
      jsonImportErrTitle: 'JSON import failed',
      jsonImportErrSchema: 'Invalid SapForgeConfig schema.',
      jsonImportErrDefault: 'Invalid JSON format.',
      jsonImportedTitle: 'JSON loaded',
      zipSuccessTitle: 'ZIP package downloaded',
      zipSuccessDesc: (f) => `${f} — extract the archive before launching.`,
      zipErrTitle: 'Package build failed',
      zipErrDefault: 'Failed to generate ZIP.',
      guideSuccessTitle: 'Setup guide downloaded',
      guideSuccessDesc: 'Open offline in any browser.',
      guideErrTitle: 'Guide failed',
      guideErrDefault: 'Could not download guide.',
      sandboxLaunchedTitle: 'Live sandbox started',
      sandboxLaunchedDesc: (email) => `Sign-in: ${email}`,
      sandboxErrTitle: 'Sandbox launch failed',
      sandboxErrDefault: 'Could not start live sandbox session.',
    },
  },
};

export interface PreviewMockData {
  title: string;
  columns: string[];
  rows: string[][];
}

export function getSectorAwareMockData(mod: ModuleId, config: SapForgeConfig): PreviewMockData {
  const { language: lang, currency, vatRate } = config.localization;
  const sector = config.company.sector;
  const isTr = lang === 'tr';

  const isEcom = sector.includes('E-Ticaret') || sector.includes('Perakende');
  const isLogistics = sector.includes('Lojistik') || sector.includes('Depo');
  const isServices = sector.includes('Hizmet') || sector.includes('Danışmanlık');

  if (mod === 'MM') {
    if (isEcom) {
      return {
        title: isTr ? 'MM01 — Ürün Kartları' : 'MM01 — Product Inventory',
        columns: isTr
          ? ['SKU', 'Ürün', 'Stok', 'Birim Fiyat']
          : ['SKU', 'Product', 'Stock', 'Price'],
        rows: [
          [
            'SKU-401',
            isTr ? 'Kablosuz Kulaklık Pro' : 'Wireless Headset Pro',
            isTr ? '320' : '320',
            formatCurrency(2490, currency),
          ],
          [
            'SKU-402',
            isTr ? 'Akıllı Saat Series 5' : 'Smart Watch S5',
            isTr ? '18 (düşük)' : '18 (low)',
            formatCurrency(6850, currency),
          ],
          [
            'SKU-403',
            isTr ? 'USB-C Şarj 65W' : 'USB-C Charger 65W',
            isTr ? '540' : '540',
            formatCurrency(780, currency),
          ],
        ],
      };
    }
    if (isLogistics) {
      return {
        title: isTr ? 'MM01 — Depo Malzemeleri' : 'MM01 — Warehouse Items',
        columns: isTr ? ['Kod', 'Malzeme', 'Stok', 'Değer'] : ['Code', 'Item', 'Qty', 'Value'],
        rows: [
          [
            'PAL-101',
            isTr ? 'Euro Palet 80x120' : 'Euro Pallet 80x120',
            '1,250',
            formatCurrency(420, currency),
          ],
          [
            'STR-204',
            isTr ? 'Streç Film' : 'Stretch Wrap Film',
            isTr ? '42 (düşük)' : '42 (low)',
            formatCurrency(680, currency),
          ],
          [
            'KON-309',
            isTr ? 'ISO Güvenlik Mührü' : 'ISO Security Seal',
            '4,800',
            formatCurrency(24, currency),
          ],
        ],
      };
    }
    return {
      title: isTr ? 'MM01 — Malzeme Kartları' : 'MM01 — Material Master',
      columns: isTr
        ? ['Kod', 'Malzeme', 'Stok', 'Birim Fiyat']
        : ['Code', 'Material', 'Stock', 'Price'],
      rows: [
        [
          'MAT-1001',
          isTr ? 'Paslanmaz Çelik Sac' : 'Stainless Steel Sheet',
          '240',
          formatCurrency(1850, currency),
        ],
        [
          'MAT-1002',
          isTr ? 'Hidrolik Valf V4' : 'Hydraulic Valve V4',
          isTr ? '14 (düşük)' : '14 (low)',
          formatCurrency(4200, currency),
        ],
        [
          'MAT-1003',
          isTr ? 'Rulman 6205-2RS' : 'Bearing 6205-2RS',
          '580',
          formatCurrency(310, currency),
        ],
      ],
    };
  }

  if (mod === 'SD') {
    return {
      title: isTr ? 'VA01 — Satış Siparişleri' : 'VA01 — Sales Orders',
      columns: isTr
        ? ['Sipariş', 'Müşteri', `Tutar (+%${vatRate})`, 'Durum']
        : ['Order', 'Customer', `Total (+${vatRate}%)`, 'Status'],
      rows: isServices
        ? [
            [
              'SO-11',
              'Bosphorus Tech A.Ş.',
              formatCurrency(145000, currency),
              isTr ? 'Faturalandı' : 'Invoiced',
            ],
            [
              'SO-12',
              'Akdeniz Finans',
              formatCurrency(92000, currency),
              isTr ? 'Onaylandı' : 'Confirmed',
            ],
            [
              'SO-13',
              'Nordic Advisory',
              formatCurrency(210000, currency),
              isTr ? 'Aktif' : 'Active',
            ],
          ]
        : [
            [
              'SO-041',
              isTr ? 'Kuzey Otomotiv A.Ş.' : 'North Automotive',
              formatCurrency(185000, currency),
              isTr ? 'Faturalandı' : 'Invoiced',
            ],
            [
              'SO-042',
              isTr ? 'Marmara Yapı Ltd.' : 'Marmara Build',
              formatCurrency(94500, currency),
              isTr ? 'Sevk Edildi' : 'Shipped',
            ],
            [
              'SO-043',
              isTr ? 'Ege Teknik A.Ş.' : 'Aegean Tech',
              formatCurrency(62800, currency),
              isTr ? 'Onaylandı' : 'Confirmed',
            ],
          ],
    };
  }

  if (mod === 'FI') {
    return {
      title: isTr ? 'FB50 — Yevmiye Kayıtları' : 'FB50 — Journal Entries',
      columns: isTr
        ? ['Fiş No', 'Hesap', 'Açıklama', 'Tutar']
        : ['Doc', 'Account', 'Description', 'Amount'],
      rows: [
        [
          'FI-8812',
          '600.01',
          isTr ? 'Satış Geliri' : 'Sales Revenue',
          `+${formatCurrency(185000, currency)}`,
        ],
        [
          'FI-8813',
          '150.01',
          isTr ? 'Hammadde Alımı' : 'Material Purchase',
          `-${formatCurrency(72400, currency)}`,
        ],
        [
          'FI-8814',
          '770.02',
          isTr ? 'İşletme Gideri' : 'Operating Expense',
          `-${formatCurrency(18900, currency)}`,
        ],
      ],
    };
  }

  if (mod === 'HR') {
    return {
      title: isTr ? 'PA30 — Personel & İzin' : 'PA30 — Employees & Leave',
      columns: isTr
        ? ['Sicil', 'Ad Soyad', 'Departman', 'Durum']
        : ['ID', 'Name', 'Dept', 'Status'],
      rows: [
        [
          'EMP-101',
          isTr ? 'Ayşe Yılmaz' : 'Claire Bennett',
          isTr ? 'Bilgi İşlem' : 'IT Systems',
          isTr ? 'Aktif' : 'Active',
        ],
        [
          'EMP-102',
          isTr ? 'Mehmet Kaya' : 'Daniel Hayes',
          isTr ? 'Operasyon' : 'Operations',
          isTr ? 'İzinde' : 'On Leave',
        ],
        [
          'EMP-103',
          isTr ? 'Zeynep Demir' : 'Hannah Carter',
          isTr ? 'Satış' : 'Sales',
          isTr ? 'Aktif' : 'Active',
        ],
      ],
    };
  }

  return {
    title: isTr ? 'CO01 — İş Emirleri & BOM' : 'CO01 — Work Orders & BOM',
    columns: isTr ? ['Emir No', 'Mamul', 'Adet', 'Durum'] : ['Order', 'Product', 'Qty', 'Status'],
    rows: [
      [
        'WO-401',
        isTr ? 'Pompa Ünitesi P-200' : 'Pump Unit P-200',
        '25',
        isTr ? 'Üretimde' : 'In Progress',
      ],
      [
        'WO-402',
        isTr ? 'Kontrol Panosu KP-1' : 'Control Panel KP-1',
        '12',
        isTr ? 'Tamamlandı' : 'Completed',
      ],
      [
        'WO-403',
        isTr ? 'Redüktör Gövdesi' : 'Gearbox Housing',
        '40',
        isTr ? 'Planlandı' : 'Planned',
      ],
    ],
  };
}
