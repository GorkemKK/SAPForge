import { z } from 'zod';
import {
  TCODE_REGISTRY,
  type ModuleId,
  type PresetDefinition,
  type SapForgeConfig,
  type ValidationSummary,
} from '../../../shared/types.js';

export const MODULE_IDS = ['MM', 'SD', 'FI', 'HR', 'PP'] as const;
export const DB_TYPES = ['sqlite', 'postgres'] as const;
export const CURRENCY_CODES = ['TRY', 'USD', 'EUR'] as const;
export const LANGUAGE_CODES = ['tr', 'en'] as const;
export const TARGET_OS_VALUES = ['windows', 'unix', 'both'] as const;
export const USER_ROLES = [
  'ADMIN',
  'MM_USER',
  'SD_USER',
  'FI_USER',
  'HR_USER',
  'PP_USER',
  'VIEWER',
] as const;

const customFieldSchema = z
  .object({
    id: z.string().trim().min(1, 'Özel alan ID boş olamaz.'),
    entity: z.enum(['material', 'customer'], {
      errorMap: () => ({ message: 'Varlık türü material veya customer olmalıdır.' }),
    }),
    key: z
      .string()
      .trim()
      .regex(
        /^[a-z][a-z0-9_]{1,40}$/,
        'Alan anahtarı küçük harfle başlamalı, yalnızca a-z, 0-9 ve _ içermelidir.'
      ),
    label: z.string().trim().min(1, 'Alan etiketi zorunludur.').max(60),
    type: z.enum(['text', 'number', 'select']),
    required: z.boolean(),
    options: z.array(z.string().trim().min(1)).optional(),
  })
  .superRefine((field, ctx) => {
    if (field.type === 'select' && (!field.options || field.options.length < 1)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['options'],
        message: `"${field.label}" seçim alanı için en az 1 seçenek tanımlanmalıdır.`,
      });
    }
  });

const initialUserSchema = z.object({
  name: z.string().trim().min(2, 'Kullanıcı adı en az 2 karakter olmalıdır.').max(80),
  email: z.string().trim().email('Geçerli bir e-posta adresi giriniz.'),
  password: z.string().min(6, 'Parola en az 6 karakter olmalıdır.').max(128),
  role: z.enum(USER_ROLES),
  department: z.string().trim().min(1, 'Departman alanı zorunludur.').max(60),
});

export const sapForgeConfigSchema = z
  .object({
    company: z.object({
      name: z.string().trim().min(2, 'Şirket adı en az 2 karakter olmalıdır.').max(120),
      slug: z
        .string()
        .trim()
        .regex(
          /^[a-z0-9][a-z0-9-]{0,61}[a-z0-9]$/,
          'Slug yalnızca küçük harf, rakam ve tire (-) içermelidir.'
        ),
      companyCode: z.string().trim().min(2, 'Şirket kodu en az 2 karakter olmalıdır.').max(10),
      sector: z.string().trim().min(2, 'Sektör bilgisi zorunludur.').max(80),
      taxId: z.string().trim().min(5, 'Vergi numarası en az 5 karakter olmalıdır.').max(30),
      primaryColor: z
        .string()
        .trim()
        .regex(/^#[0-9a-fA-F]{6}$/, 'Renk kodu #RRGGBB formatında olmalıdır.'),
      logoText: z.string().trim().min(1, 'Monogram metni zorunludur.').max(4),
      logoDataUrl: z
        .string()
        .optional()
        .refine(
          (val) =>
            !val ||
            (val.length <= 750_000 &&
              /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(val)),
          'Logo görseli yalnızca PNG, JPEG, WEBP veya GIF (base64 data URL) olmalı ve 500 KB boyutunu aşmamalıdır.'
        ),
    }),
    localization: z.object({
      language: z.enum(LANGUAGE_CODES),
      currency: z.enum(CURRENCY_CODES),
      vatRate: z.number().min(0, 'KDV oranı negatif olamaz.').max(100, 'KDV oranı 100’ü geçemez.'),
    }),
    modules: z
      .array(z.enum(MODULE_IDS))
      .min(1, 'En az 1 SAP modülü seçilmelidir.')
      .refine((arr) => new Set(arr).size === arr.length, 'Tekrarlayan modül seçilemez.'),
    customFields: z.array(customFieldSchema).default([]),
    users: z.array(initialUserSchema).min(1, 'En az 1 başlangıç kullanıcısı tanımlanmalıdır.'),
    deployment: z.object({
      dbType: z.enum(DB_TYPES),
      targetOs: z.enum(TARGET_OS_VALUES),
      port: z
        .number()
        .int('Port tam sayı olmalıdır.')
        .min(1024, 'Port 1024 ile 65535 arasında olmalıdır.')
        .max(65535, 'Port 1024 ile 65535 arasında olmalıdır.'),
      includeDemoData: z.boolean(),
      appTitle: z.string().trim().min(2, 'Uygulama başlığı en az 2 karakter olmalıdır.').max(80),
    }),
  })
  .superRefine((cfg, ctx) => {
    const hasAdmin = cfg.users.some((u) => u.role === 'ADMIN');
    if (!hasAdmin) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['users'],
        message: 'Sistemde en az bir ADMIN rolünde kullanıcı bulunmalıdır.',
      });
    }

    const seenEmails = new Set<string>();
    cfg.users.forEach((u, idx) => {
      const normalized = u.email.toLowerCase();
      if (seenEmails.has(normalized)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['users', idx, 'email'],
          message: `Tekrarlayan e-posta adresi: ${u.email}`,
        });
      }
      seenEmails.add(normalized);
    });

    const seenFieldKeys = new Set<string>();
    cfg.customFields.forEach((f, idx) => {
      const composite = `${f.entity}:${f.key}`;
      if (seenFieldKeys.has(composite)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['customFields', idx, 'key'],
          message: `"${f.entity}" varlığında "${f.key}" anahtarı zaten tanımlı.`,
        });
      }
      seenFieldKeys.add(composite);
    });
  });

export function getActiveTcodes(modules: ModuleId[]): string[] {
  const modSet = new Set<string>(modules);
  return TCODE_REGISTRY.filter(
    (t) => t.module === 'CORE' || t.module === 'ADMIN' || modSet.has(t.module)
  ).map((t) => t.code);
}

export function computeSummary(config: SapForgeConfig, tableCount: number): ValidationSummary {
  const tcodes = getActiveTcodes(config.modules);
  // Base server files + built SPA assets + generated configs
  // (erp.config.json, schema.sql, package.json, KURULUM.html, README.md, baslat.bat, ERP-Masaustu-Baslat.vbs, start.sh)
  // + Docker files when postgres (docker-compose.yml, Dockerfile, .env.example, .dockerignore)
  const extraDockerFiles = config.deployment.dbType === 'postgres' ? 4 : 0;
  const estimatedFiles = 27 + extraDockerFiles;
  return {
    moduleCount: config.modules.length,
    tableCount,
    tcodes,
    estimatedFiles,
  };
}

export const SECTOR_PRESETS: PresetDefinition[] = [
  {
    id: 'uretim',
    name: 'Üretim & Sanayi',
    description:
      'Fabrika ve atölyeler için BOM reçete, iş emri, hammadde stoğu, satış ve finans dahil tam kapsamlı paket.',
    badge: 'Tam Paket · 5 Modül',
    config: {
      company: {
        name: 'Anadolu Makina & Kalıp A.Ş.',
        slug: 'anadolu-makina',
        companyCode: '1000',
        sector: 'Üretim & Sanayi',
        taxId: '0680123456',
        primaryColor: '#0070F2',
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
          id: 'cf-mat-lot',
          entity: 'material',
          key: 'lot_no',
          label: 'Parti / Lot No',
          type: 'text',
          required: false,
        },
        {
          id: 'cf-mat-quality',
          entity: 'material',
          key: 'kalite_sinifi',
          label: 'Kalite Sınıfı',
          type: 'select',
          required: true,
          options: ['ISO-9001 A', 'Standart B', 'Ekonomi C'],
        },
        {
          id: 'cf-cust-segment',
          entity: 'customer',
          key: 'vade_gun',
          label: 'Ödeme Vadesi (Gün)',
          type: 'number',
          required: false,
        },
      ],
      users: [
        {
          name: 'Sistem Yöneticisi',
          email: 'admin@anadolumakina.com.tr',
          password: 'ChangeMe123!',
          role: 'ADMIN',
          department: 'Bilgi Teknolojileri',
        },
        {
          name: 'Ayşe Yılmaz',
          email: 'uretim@anadolumakina.com.tr',
          password: 'ChangeMe123!',
          role: 'PP_USER',
          department: 'Üretim Planlama',
        },
        {
          name: 'Mehmet Demir',
          email: 'depo@anadolumakina.com.tr',
          password: 'ChangeMe123!',
          role: 'MM_USER',
          department: 'Lojistik & Depo',
        },
      ],
      deployment: {
        dbType: 'sqlite',
        targetOs: 'both',
        port: 4000,
        includeDemoData: true,
        appTitle: 'Anadolu Makina SAP Fiori',
      },
    },
  },
  {
    id: 'eticaret',
    name: 'E-Ticaret & Perakende',
    description:
      'Hızlı stok giriş/çıkış, barkod & SKU takibi, sipariş-fatura otomasyonu ve anlık gelir/gider kontrolü.',
    badge: 'Hızlı Başlangıç · 3 Modül',
    config: {
      company: {
        name: 'Nova Store Ticaret A.Ş.',
        slug: 'nova-store',
        companyCode: '2000',
        sector: 'E-Ticaret & Perakende',
        taxId: '6310987654',
        primaryColor: '#5B21B6',
        logoText: 'NS',
      },
      localization: {
        language: 'tr',
        currency: 'TRY',
        vatRate: 20,
      },
      modules: ['MM', 'SD', 'FI'],
      customFields: [
        {
          id: 'cf-mat-sku',
          entity: 'material',
          key: 'sku_kodu',
          label: 'SKU / Pazaryeri Kodu',
          type: 'text',
          required: true,
        },
        {
          id: 'cf-mat-barcode',
          entity: 'material',
          key: 'barkod',
          label: 'EAN-13 Barkod',
          type: 'text',
          required: false,
        },
        {
          id: 'cf-cust-channel',
          entity: 'customer',
          key: 'satis_kanali',
          label: 'Satış Kanalı',
          type: 'select',
          required: false,
          options: ['Web Sitesi', 'Trendyol', 'Hepsiburada', 'Kurumsal B2B'],
        },
      ],
      users: [
        {
          name: 'E-Ticaret Yöneticisi',
          email: 'admin@novastore.com.tr',
          password: 'ChangeMe123!',
          role: 'ADMIN',
          department: 'Yönetim',
        },
        {
          name: 'Zeynep Kaya',
          email: 'satis@novastore.com.tr',
          password: 'ChangeMe123!',
          role: 'SD_USER',
          department: 'Sipariş & Müşteri',
        },
      ],
      deployment: {
        dbType: 'sqlite',
        targetOs: 'windows',
        port: 4000,
        includeDemoData: true,
        appTitle: 'Nova Store ERP',
      },
    },
  },
  {
    id: 'lojistik',
    name: 'Lojistik & Tedarik Zinciri',
    description:
      'Çoklu depo yönetimi, tedarikçi satın alma emirleri, sevkiyat takibi, faturalama ve saha ekibi yönetimi.',
    badge: 'Operasyon · 4 Modül',
    config: {
      company: {
        name: 'Marmara Lojistik A.Ş.',
        slug: 'marmara-lojistik',
        companyCode: '3000',
        sector: 'Lojistik & Taşımacılık',
        taxId: '6120456789',
        primaryColor: '#0E7490',
        logoText: 'ML',
      },
      localization: {
        language: 'tr',
        currency: 'TRY',
        vatRate: 20,
      },
      modules: ['MM', 'SD', 'FI', 'HR'],
      customFields: [
        {
          id: 'cf-mat-desi',
          entity: 'material',
          key: 'desi_hacim',
          label: 'Desi / Hacim',
          type: 'number',
          required: false,
        },
        {
          id: 'cf-mat-zone',
          entity: 'material',
          key: 'depo_bolgesi',
          label: 'Depo Bölgesi',
          type: 'select',
          required: false,
          options: ['A - Soğuk Zincir', 'B - Kuru Yük', 'C - Tehlikeli Madde', 'D - Hızlı Çıkış'],
        },
        {
          id: 'cf-cust-region',
          entity: 'customer',
          key: 'dagitim_bolgesi',
          label: 'Dağıtım Bölgesi',
          type: 'text',
          required: false,
        },
      ],
      users: [
        {
          name: 'Operasyon Direktörü',
          email: 'admin@marmaralojistik.com.tr',
          password: 'ChangeMe123!',
          role: 'ADMIN',
          department: 'Operasyon',
        },
        {
          name: 'Caner Aydın',
          email: 'finans@marmaralojistik.com.tr',
          password: 'ChangeMe123!',
          role: 'FI_USER',
          department: 'Finans & Muhasebe',
        },
      ],
      deployment: {
        dbType: 'sqlite',
        targetOs: 'both',
        port: 4000,
        includeDemoData: true,
        appTitle: 'Marmara Lojistik Fiori',
      },
    },
  },
  {
    id: 'kurumsal',
    name: 'Kurumsal Holding',
    description:
      'Tüm modüller ve merkezi denetim loglarıyla kurumsal paket. SQLite ile tek tıkla başlar; BT ekipleri Adım 4’te isteğe bağlı PostgreSQL + Docker Compose seçebilir.',
    badge: 'Kurumsal · 5 Modül',
    config: {
      company: {
        name: 'Boğaziçi Holding A.Ş.',
        slug: 'bogazici-holding',
        companyCode: '4000',
        sector: 'Kurumsal Holding',
        taxId: '1780554433',
        primaryColor: '#1D2D3E',
        logoText: 'BH',
      },
      localization: {
        language: 'tr',
        currency: 'EUR',
        vatRate: 20,
      },
      modules: ['MM', 'SD', 'FI', 'HR', 'PP'],
      customFields: [
        {
          id: 'cf-mat-costcenter',
          entity: 'material',
          key: 'masraf_merkezi',
          label: 'Masraf Merkezi',
          type: 'text',
          required: true,
        },
        {
          id: 'cf-cust-tier',
          entity: 'customer',
          key: 'musteri_sinifi',
          label: 'Müşteri Segmenti',
          type: 'select',
          required: true,
          options: ['Stratejik', 'Kurumsal', 'KOBİ', 'Kamu'],
        },
      ],
      users: [
        {
          name: 'BT Yöneticisi',
          email: 'admin@bogaziciholding.com.tr',
          password: 'ChangeMe123!',
          role: 'ADMIN',
          department: 'Kurumsal BT',
        },
        {
          name: 'Selin Arslan',
          email: 'fi@bogaziciholding.com.tr',
          password: 'ChangeMe123!',
          role: 'FI_USER',
          department: 'Mali İşler',
        },
        {
          name: 'Burak Öztürk',
          email: 'ik@bogaziciholding.com.tr',
          password: 'ChangeMe123!',
          role: 'HR_USER',
          department: 'İnsan Kaynakları',
        },
      ],
      deployment: {
        dbType: 'sqlite',
        targetOs: 'both',
        port: 4000,
        includeDemoData: true,
        appTitle: 'Boğaziçi Holding S/4 ERP',
      },
    },
  },
  {
    id: 'hizmet',
    name: 'Hizmet & Danışmanlık',
    description:
      'Stoksuz çalışan ajans ve danışmanlık firmaları için müşteri portföyü, faturalama, finans ve İK izin yönetimi.',
    badge: 'Yalın · 3 Modül',
    config: {
      company: {
        name: 'Atlas Danışmanlık Ltd.',
        slug: 'atlas-danismanlik',
        companyCode: '5000',
        sector: 'Hizmet & Danışmanlık',
        taxId: '0990332211',
        primaryColor: '#047857',
        logoText: 'AD',
      },
      localization: {
        language: 'tr',
        currency: 'USD',
        vatRate: 20,
      },
      modules: ['SD', 'FI', 'HR'],
      customFields: [
        {
          id: 'cf-cust-contract',
          entity: 'customer',
          key: 'sozlesme_turu',
          label: 'Sözleşme Türü',
          type: 'select',
          required: false,
          options: ['Aylık Retainer', 'Proje Bazlı', 'Saatlik Danışmanlık'],
        },
        {
          id: 'cf-cust-manager',
          entity: 'customer',
          key: 'proje_lideri',
          label: 'Sorumlu Danışman',
          type: 'text',
          required: false,
        },
      ],
      users: [
        {
          name: 'Yönetici Ortak',
          email: 'admin@atlasdanismanlik.com.tr',
          password: 'ChangeMe123!',
          role: 'ADMIN',
          department: 'Yönetim',
        },
        {
          name: 'Deniz Koç',
          email: 'ik@atlasdanismanlik.com.tr',
          password: 'ChangeMe123!',
          role: 'HR_USER',
          department: 'İnsan & Kültür',
        },
      ],
      deployment: {
        dbType: 'sqlite',
        targetOs: 'both',
        port: 4000,
        includeDemoData: true,
        appTitle: 'Atlas ERP Portal',
      },
    },
  },
];
