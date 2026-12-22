import type {
  CurrencyCode,
  ModuleId,
  PresetItem,
  SapForgeConfig,
  UserRole,
} from '../types';

export interface TCodeMeta {
  code: string;
  label: string;
  description: string;
}

export interface ModuleMeta {
  id: ModuleId;
  code: string;
  name: string;
  shortName: string;
  description: string;
  accent: string;
  softBg: string;
  borderColor: string;
  tableCount: number;
  tables: string[];
  tcodes: TCodeMeta[];
  features: string[];
  sampleKpiLabel: string;
  sampleKpiValue: (currency: CurrencyCode) => string;
  sampleKpiDelta: string;
  sampleSecondary: string;
}

export const MODULE_ORDER: ModuleId[] = ['MM', 'SD', 'FI', 'HR', 'PP'];

export const CURRENCY_META: Record<
  CurrencyCode,
  { symbol: string; label: string; locale: string; factor: number }
> = {
  TRY: { symbol: '₺', label: 'Türk Lirası (TRY)', locale: 'tr-TR', factor: 1 },
  USD: { symbol: '$', label: 'Amerikan Doları (USD)', locale: 'en-US', factor: 0.029 },
  EUR: { symbol: '€', label: 'Euro (EUR)', locale: 'de-DE', factor: 0.027 },
};

export function formatCurrency(amountTry: number, currency: CurrencyCode): string {
  const meta = CURRENCY_META[currency];
  const converted = Math.round(amountTry * meta.factor);
  return new Intl.NumberFormat(meta.locale, {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(converted);
}

export { slugify, fieldKeyify, makeMonogram } from '../lib/validation';

export const MODULES_META: Record<ModuleId, ModuleMeta> = {
  MM: {
    id: 'MM',
    code: 'MM',
    name: 'Malzeme Yönetimi',
    shortName: 'Malzeme & Stok',
    description:
      'Malzeme kartları, çoklu depo stok görünümü, MIGO hareket türleri, ağırlıklı ortalama maliyet (MAP), tedarikçiler ve satın alma.',
    accent: '#0070f2',
    softBg: '#ebf4ff',
    borderColor: '#b8d8fc',
    tableCount: 6,
    tables: [
      'mm_materials',
      'mm_stock',
      'mm_material_documents',
      'mm_material_document_items',
      'mm_vendors',
      'mm_purchase_orders',
    ],
    tcodes: [
      { code: 'MM01', label: 'Malzeme Kartları', description: 'Stok ve özel alan yönetimi' },
      { code: 'MIGO', label: 'Malzeme Hareketleri', description: '101/201/261/311/551/561/601' },
      { code: 'MB51', label: 'Malzeme Belgeleri', description: 'Belge listesi ve ters kayıt' },
      { code: 'MMBE', label: 'Stok Genel Görünüm', description: 'Depo yeri bazlı stok & MAP' },
      { code: 'ME21N', label: 'Satın Alma', description: 'Tedarikçi sipariş akışı' },
      { code: 'XK01', label: 'Tedarikçiler', description: 'Cari tedarikçi kartları' },
    ],
    features: [
      'MIGO hareket türleri (101/201/261/311/551/561/601) ve iptal belgeleri',
      'Ağırlıklı ortalama maliyet (MAP) değerlemesi ve depo yeri bazlı stok',
      'Malzeme kartlarına özel JSON alan desteği',
    ],
    sampleKpiLabel: 'Toplam Stok Değeri',
    sampleKpiValue: (c) => formatCurrency(1842500, c),
    sampleKpiDelta: '+8,4% bu ay',
    sampleSecondary: '148 Aktif SKU · 3 Kritik Uyarı',
  },
  SD: {
    id: 'SD',
    code: 'SD',
    name: 'Satış ve Dağıtım',
    shortName: 'Satış & Fatura',
    description:
      'Müşteri kartları, KDV hesaplı satış siparişleri, faturalama ve imzasız UBL-TR 1.2 e-Fatura taslak dışa aktarımı.',
    accent: '#0b7b5f',
    softBg: '#eaf8f3',
    borderColor: '#aee4d0',
    tableCount: 3,
    tables: ['sd_customers', 'sd_orders', 'sd_invoices'],
    tcodes: [
      { code: 'XD01', label: 'Müşteriler', description: 'Müşteri kartları ve özel alanlar' },
      { code: 'VA01', label: 'Satış Siparişleri', description: 'KDV hesaplı sipariş' },
      { code: 'VF01', label: 'Faturalar & e-Fatura', description: 'Yazdırma ve UBL-TR 1.2 taslak' },
    ],
    features: [
      'Siparişten fatura oluşturma ve imzasız UBL-TR 1.2 (TEMELFATURA) XML taslağı',
      'FI modülü aktifse otomatik DR muhasebe belgesi (120/600/391)',
      'Müşteri kartlarına özel JSON alan desteği',
    ],
    sampleKpiLabel: 'Aylık Satış Hacmi',
    sampleKpiDelta: '+14,2% geçen aya göre',
    sampleKpiValue: (c) => formatCurrency(2460000, c),
    sampleSecondary: '64 Sipariş · 18 Faturalandı',
  },
  FI: {
    id: 'FI',
    code: 'FI',
    name: 'Finansal Muhasebe',
    shortName: 'Finans & Defter',
    description:
      'Tekdüzen Hesap Planı tabanlı çift taraflı yevmiye defteri, ters kayıt (FB03) ve mizan (F.01) raporları.',
    accent: '#6c3fd9',
    softBg: '#f3efff',
    borderColor: '#d4c4fb',
    tableCount: 3,
    tables: ['fi_accounts', 'fi_documents', 'fi_lines'],
    tcodes: [
      { code: 'FB50', label: 'Yevmiye Girişi', description: 'Çift taraflı muhasebe fişi' },
      { code: 'FB03', label: 'Belge & Ters Kayıt', description: 'Muhasebe belgesi görüntüleme' },
      { code: 'F.01', label: 'Mizan', description: 'Hesap bazlı borç / alacak dengesi' },
    ],
    features: [
      'Tekdüzen Hesap Planı (20 hesap) ile kuruş hassasiyetli (minor unit) kayıt',
      'SA/DR/KR/WE/WA/RV belge türleri ve atomik ters kayıt desteği',
      'MM malzeme belgeleri ve SD faturalarıyla otomatik entegrasyon',
    ],
    sampleKpiLabel: 'Net Nakit Bakiye',
    sampleKpiValue: (c) => formatCurrency(924800, c),
    sampleKpiDelta: '+11,6% kâr marjı',
    sampleSecondary: '42 Yevmiye Fişi · KDV Dengeli',
  },
  HR: {
    id: 'HR',
    code: 'HR',
    name: 'İnsan Kaynakları',
    shortName: 'Personel & İzin',
    description:
      'Personel sicil kartları, departman ve maaş takibi, izin talepleri ve yönetici onay iş akışı.',
    accent: '#d05b00',
    softBg: '#fff3e8',
    borderColor: '#f8cfa9',
    tableCount: 2,
    tables: ['hr_employees', 'hr_leaves'],
    tcodes: [
      { code: 'PA30', label: 'Personel & İzin', description: 'Sicil kartı ve izin onayları' },
    ],
    features: [
      'Departman bazlı çalışan envanteri ve görev tanımları',
      'Bekleyen izin talepleri için tek tıkla onay / ret akışı',
      'Başlangıç tarihi ve aktif/pasif durum takibi',
    ],
    sampleKpiLabel: 'Aktif Personel',
    sampleKpiValue: () => '48 Kişi',
    sampleKpiDelta: '3 bekleyen izin',
    sampleSecondary: '6 Departman · %96 Devam Oranı',
  },
  PP: {
    id: 'PP',
    code: 'PP',
    name: 'Üretim Planlama',
    shortName: 'Reçete & Üretim',
    description:
      'Çok bileşenli ürün reçeteleri (BOM), birim maliyet analizi ve üretim iş emri aşama takibi.',
    accent: '#b4235e',
    softBg: '#fdf0f5',
    borderColor: '#f1bdd2',
    tableCount: 2,
    tables: ['pp_boms', 'pp_work_orders'],
    tcodes: [
      { code: 'CS01', label: 'Ürün Reçeteleri', description: 'BOM bileşen ve maliyet ağacı' },
      { code: 'CO01', label: 'İş Emirleri', description: 'Planlı / üretimde / tamamlandı' },
    ],
    features: [
      'Dinamik bileşen satırlarıyla versiyonlu ürün reçeteleri (BOM)',
      'Planlandı → Üretimde → Tamamlandı iş emri akışı',
      'Otomatik birim maliyet özet hesaplaması',
    ],
    sampleKpiLabel: 'Açık İş Emirleri',
    sampleKpiValue: () => '12 Emir',
    sampleKpiDelta: '9 zamanında teslim',
    sampleSecondary: '7 Aktif Reçete (BOM) · %91 OEE',
  },
};

export interface RoleMeta {
  value: UserRole;
  label: string;
  description: string;
  badgeColor: string;
}

export const ROLES_META: RoleMeta[] = [
  {
    value: 'ADMIN',
    label: 'Sistem Yöneticisi (ADMIN)',
    description: 'Tüm modüller, kullanıcı yönetimi (SU01) ve tam yedekleme yetkisi.',
    badgeColor: 'bg-[#1d2d3e] text-white',
  },
  {
    value: 'MM_USER',
    label: 'Malzeme & Satın Alma (MM)',
    description: 'MM01, MIGO, ME21N ve XK01 ekranlarına tam erişim.',
    badgeColor: 'bg-blue-100 text-blue-800',
  },
  {
    value: 'SD_USER',
    label: 'Satış & Dağıtım (SD)',
    description: 'XD01, VA01 ve VF01 ekranlarında müşteri/sipariş/fatura yönetimi.',
    badgeColor: 'bg-emerald-100 text-emerald-800',
  },
  {
    value: 'FI_USER',
    label: 'Finans Uzmanı (FI)',
    description: 'FB50 yevmiye kayıtları ve finansal rapor görüntüleme yetkisi.',
    badgeColor: 'bg-violet-100 text-violet-800',
  },
  {
    value: 'HR_USER',
    label: 'İK Uzmanı (HR)',
    description: 'PA30 personel kartları ve izin talebi onay yetkisi.',
    badgeColor: 'bg-orange-100 text-orange-800',
  },
  {
    value: 'PP_USER',
    label: 'Üretim Planlama (PP)',
    description: 'CS01 ürün reçeteleri ve CO01 iş emri yönetim yetkisi.',
    badgeColor: 'bg-rose-100 text-rose-800',
  },
  {
    value: 'VIEWER',
    label: 'İzleyici (Salt Okunur)',
    description: 'Dashboard ve raporları görüntüler, değişiklik yapamaz.',
    badgeColor: 'bg-slate-200 text-slate-700',
  },
];

export const THEME_COLORS = [
  { name: 'Orman Yeşili', hex: '#1E3A2F' },
  { name: 'Bakır', hex: '#A15C1C' },
  { name: 'Kurumsal Lacivert', hex: '#1B4965' },
  { name: 'Arduvaz', hex: '#263238' },
  { name: 'Mürdüm', hex: '#3B2854' },
  { name: 'Kiremit', hex: '#9E3B33' },
  { name: 'Zeytin', hex: '#4A5D3F' },
  { name: 'Antrasit', hex: '#1F1F1D' },
];

export const SECTORS = [
  'Üretim & İmalat',
  'E-Ticaret & Perakende',
  'Lojistik & Depolama',
  'Kurumsal Holding',
  'Hizmet & Danışmanlık',
  'Gıda & İçecek',
  'İnşaat & Taahhüt',
  'Otomotiv & Yan Sanayi',
  'Teknoloji & Yazılım',
  'Sağlık & Medikal',
];

export const FALLBACK_PRESETS: PresetItem[] = [
  {
    id: 'uretim',
    name: 'Üretim & Fabrika',
    description: 'Stok, BOM reçeteleri, iş emirleri, satış ve tam muhasebe entegrasyonu.',
    badge: 'Tüm 5 Modül',
    config: {
      company: {
        name: 'Anadolu Makina Sanayi A.Ş.',
        slug: 'anadolu-makina',
        companyCode: '1000',
        sector: 'Üretim & İmalat',
        taxId: '1234567890',
        primaryColor: '#1E3A2F',
        logoText: 'AM',
      },
      localization: {
        language: 'tr',
        currency: 'TRY',
        vatRate: 20,
      },
      modules: ['MM', 'SD', 'FI', 'HR', 'PP'],
      customFields: [
        {
          id: 'cf_lot_no',
          entity: 'material',
          key: 'lot_numarasi',
          label: 'Lot / Parti No',
          type: 'text',
          required: true,
        },
        {
          id: 'cf_kalite',
          entity: 'material',
          key: 'kalite_sinifi',
          label: 'Kalite Sınıfı',
          type: 'select',
          required: false,
          options: ['A Sınıfı', 'B Sınıfı', 'İhracat'],
        },
      ],
      users: [
        {
          name: 'Ayşe Yılmaz',
          email: 'admin@anadolumakina.com.tr',
          password: 'ChangeMe!2025',
          role: 'ADMIN',
          department: 'Bilgi İşlem',
        },
        {
          name: 'Mehmet Kaya',
          email: 'uretim@anadolumakina.com.tr',
          password: 'User!2025',
          role: 'PP_USER',
          department: 'Üretim Planlama',
        },
        {
          name: 'Zeynep Demir',
          email: 'depo@anadolumakina.com.tr',
          password: 'User!2025',
          role: 'MM_USER',
          department: 'Depo & Lojistik',
        },
      ],
      deployment: {
        dbType: 'sqlite',
        targetOs: 'both',
        port: 4000,
        includeDemoData: true,
        appTitle: 'Anadolu ERP Platformu',
      },
    },
  },
  {
    id: 'eticaret',
    name: 'E-Ticaret & Perakende',
    description: 'Hızlı sipariş, fatura, stok takibi ve gelir-gider analizi için optimize.',
    badge: 'MM + SD + FI',
    config: {
      company: {
        name: 'Bosphorus Ticaret Ltd. Şti.',
        slug: 'bosphorus-ticaret',
        companyCode: '2100',
        sector: 'E-Ticaret & Perakende',
        taxId: '9876543210',
        primaryColor: '#A15C1C',
        logoText: 'BT',
      },
      localization: {
        language: 'tr',
        currency: 'TRY',
        vatRate: 20,
      },
      modules: ['MM', 'SD', 'FI'],
      customFields: [
        {
          id: 'cf_barcode',
          entity: 'material',
          key: 'ean_barkod',
          label: 'EAN Barkod',
          type: 'text',
          required: true,
        },
        {
          id: 'cf_channel',
          entity: 'customer',
          key: 'satis_kanali',
          label: 'Satış Kanalı',
          type: 'select',
          required: false,
          options: ['Web Mağaza', 'Pazaryeri', 'Toptan B2B'],
        },
      ],
      users: [
        {
          name: 'Deniz Aksoy',
          email: 'admin@bosphorusticaret.com',
          password: 'ChangeMe!2025',
          role: 'ADMIN',
          department: 'Yönetim',
        },
        {
          name: 'Selin Arslan',
          email: 'satis@bosphorusticaret.com',
          password: 'User!2025',
          role: 'SD_USER',
          department: 'Satış & Operasyon',
        },
      ],
      deployment: {
        dbType: 'sqlite',
        targetOs: 'both',
        port: 4000,
        includeDemoData: true,
        appTitle: 'Bosphorus E-Ticaret ERP',
      },
    },
  },
  {
    id: 'lojistik',
    name: 'Lojistik & Dağıtım',
    description: 'Depo stok hareketleri, tedarikçiler, sevkiyat ve müşteri teslimatları.',
    badge: 'MM + SD + HR',
    config: {
      company: {
        name: 'Marmara Lojistik A.Ş.',
        slug: 'marmara-lojistik',
        companyCode: '3000',
        sector: 'Lojistik & Depolama',
        taxId: '4561237890',
        primaryColor: '#1B4965',
        logoText: 'ML',
      },
      localization: {
        language: 'tr',
        currency: 'EUR',
        vatRate: 20,
      },
      modules: ['MM', 'SD', 'HR'],
      customFields: [
        {
          id: 'cf_raf',
          entity: 'material',
          key: 'depo_raf_kodu',
          label: 'Depo Raf Kodu',
          type: 'text',
          required: false,
        },
        {
          id: 'cf_region',
          entity: 'customer',
          key: 'teslimat_bolgesi',
          label: 'Teslimat Bölgesi',
          type: 'select',
          required: true,
          options: ['Marmara', 'Ege', 'İç Anadolu', 'Avrupa'],
        },
      ],
      users: [
        {
          name: 'Murat Özkan',
          email: 'admin@marmaralojistik.com',
          password: 'ChangeMe!2025',
          role: 'ADMIN',
          department: 'Operasyon Direktörlüğü',
        },
      ],
      deployment: {
        dbType: 'postgres',
        targetOs: 'unix',
        port: 4000,
        includeDemoData: true,
        appTitle: 'Marmara Lojistik Kokpiti',
      },
    },
  },
  {
    id: 'kurumsal',
    name: 'Kurumsal',
    description: 'Tüm 5 modülle kullanıma hazır. İsteğe bağlı PostgreSQL / Docker (Adım 4).',
    badge: 'Kurumsal · 5 Modül',
    config: {
      company: {
        name: 'Ege Kurumsal Holding A.Ş.',
        slug: 'ege-holding',
        companyCode: '1000',
        sector: 'Kurumsal Holding',
        taxId: '7418529630',
        primaryColor: '#263238',
        logoText: 'EH',
      },
      localization: {
        language: 'tr',
        currency: 'TRY',
        vatRate: 20,
      },
      modules: ['MM', 'SD', 'FI', 'HR', 'PP'],
      customFields: [
        {
          id: 'cf_cost_center',
          entity: 'customer',
          key: 'musteri_segmenti',
          label: 'Müşteri Segmenti',
          type: 'select',
          required: true,
          options: ['Kurumsal A', 'Kurumsal B', 'Kamu'],
        },
      ],
      users: [
        {
          name: 'Kaan Yıldız',
          email: 'admin@egeholding.com.tr',
          password: 'ChangeMe!2025',
          role: 'ADMIN',
          department: 'BT & Dijital Dönüşüm',
        },
        {
          name: 'Elif Şahin',
          email: 'finans@egeholding.com.tr',
          password: 'User!2025',
          role: 'FI_USER',
          department: 'Mali İşler',
        },
        {
          name: 'Burak Çelik',
          email: 'ik@egeholding.com.tr',
          password: 'User!2025',
          role: 'HR_USER',
          department: 'İnsan Kaynakları',
        },
      ],
      deployment: {
        dbType: 'sqlite',
        targetOs: 'both',
        port: 4000,
        includeDemoData: true,
        appTitle: 'Ege Holding S/4 ERP',
      },
    },
  },
  {
    id: 'hizmet',
    name: 'Hizmet & Danışmanlık',
    description: 'Stoksuz hizmet işletmeleri için fatura, finans ve ekip yönetimi.',
    badge: 'SD + FI + HR',
    config: {
      company: {
        name: 'Kuzey Danışmanlık A.Ş.',
        slug: 'kuzey-danismanlik',
        companyCode: '5000',
        sector: 'Hizmet & Danışmanlık',
        taxId: '3216549870',
        primaryColor: '#4A5D3F',
        logoText: 'KD',
      },
      localization: {
        language: 'tr',
        currency: 'USD',
        vatRate: 20,
      },
      modules: ['SD', 'FI', 'HR'],
      customFields: [
        {
          id: 'cf_contract',
          entity: 'customer',
          key: 'sozlesme_tipi',
          label: 'Sözleşme Tipi',
          type: 'select',
          required: false,
          options: ['Aylık Retainer', 'Proje Bazlı', 'Saatlik'],
        },
      ],
      users: [
        {
          name: 'Cemre Aydın',
          email: 'admin@kuzeydanismanlik.com',
          password: 'ChangeMe!2025',
          role: 'ADMIN',
          department: 'Yönetici Ortak',
        },
      ],
      deployment: {
        dbType: 'sqlite',
        targetOs: 'both',
        port: 4000,
        includeDemoData: true,
        appTitle: 'Kuzey Hizmet Portalı',
      },
    },
  },
];

export const DEFAULT_CONFIG: SapForgeConfig = structuredClone(FALLBACK_PRESETS[0].config);

export interface TreeLabels {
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
}

export function computeEstimatedFileTree(
  config: SapForgeConfig,
  labels: TreeLabels,
  moduleShortNames: Record<ModuleId, string>
): string[] {
  const files = [
    `${config.company.slug}-sap-erp/`,
    `├── server.mjs               ${labels.server}`,
    `├── check-env.mjs            ${labels.checkEnv}`,
    `├── erp.config.json          ${labels.config}`,
    '├── package.json',
    `├── KURULUM.html             ${labels.guide}`,
    '├── README.md',
  ];

  if (config.deployment.targetOs === 'windows' || config.deployment.targetOs === 'both') {
    files.push(`├── ERP-Masaustu-Baslat.vbs  ${labels.vbs}`);
    files.push(`├── baslat.bat               ${labels.bat}`);
  }
  if (config.deployment.targetOs === 'unix' || config.deployment.targetOs === 'both') {
    files.push(`├── start.sh                 ${labels.sh}`);
  }

  if (config.deployment.dbType === 'postgres') {
    files.push(`├── docker-compose.yml       ${labels.compose}`);
    files.push(`├── Dockerfile               ${labels.dockerfile}`);
    files.push(`├── .env.example             ${labels.envExample}`);
  }

  files.push('├── db/');
  files.push(`│   ├── adapter.mjs          ${labels.adapter}`);
  files.push(`│   ├── schema.mjs           ${labels.schema}`);
  files.push(
    `│   ├── schema.sql           ${labels.schemaSql(
      config.modules.length,
      config.deployment.dbType === 'postgres' ? 'PostgreSQL' : 'SQLite'
    )}`
  );
  files.push(`│   └── seed.mjs             ${labels.seed}`);
  files.push('├── routes/');
  files.push(`│   ├── dashboard.mjs        ${labels.dashboard}`);
  files.push(`│   ├── admin.mjs            ${labels.admin}`);
  config.modules.forEach((m) => {
    files.push(`│   ├── ${m.toLowerCase()}.mjs               (${moduleShortNames[m]})`);
  });
  files.push(`└── public/                  ${labels.publicDir}`);
  return files;
}
