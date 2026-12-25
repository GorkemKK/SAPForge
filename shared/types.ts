export type ModuleId = 'MM' | 'SD' | 'FI' | 'HR' | 'PP';
export type DbType = 'sqlite' | 'postgres';
export type CurrencyCode = 'TRY' | 'USD' | 'EUR';
export type LanguageCode = 'tr' | 'en';
export type TargetOS = 'windows' | 'unix' | 'both';
export type UserRole =
  'ADMIN' | 'MM_USER' | 'SD_USER' | 'FI_USER' | 'HR_USER' | 'PP_USER' | 'VIEWER';

export interface CustomFieldDef {
  id: string;
  entity: 'material' | 'customer';
  key: string;
  label: string;
  type: 'text' | 'number' | 'select';
  required: boolean;
  options?: string[];
}

export interface InitialUserConfig {
  name: string;
  email: string;
  password: string;
  role: UserRole;
  department: string;
}

export interface SapForgeConfig {
  company: {
    name: string;
    slug: string;
    companyCode: string;
    sector: string;
    taxId: string;
    primaryColor: string;
    logoText: string;
    logoDataUrl?: string;
  };
  localization: {
    language: LanguageCode;
    currency: CurrencyCode;
    vatRate: number;
  };
  modules: ModuleId[];
  customFields: CustomFieldDef[];
  users: InitialUserConfig[];
  deployment: {
    dbType: DbType;
    targetOs: TargetOS;
    port: number;
    includeDemoData: boolean;
    appTitle: string;
  };
}

export interface TCodeMeta {
  code: string;
  module: ModuleId | 'CORE' | 'ADMIN';
  titleTr: string;
  titleEn: string;
  descriptionTr: string;
  descriptionEn: string;
  path: string;
}

export const TCODE_REGISTRY: readonly TCodeMeta[] = [
  {
    code: 'HOME',
    module: 'CORE',
    titleTr: 'Fiori Launchpad',
    titleEn: 'Fiori Launchpad',
    descriptionTr: 'Ana kontrol paneli, KPI özetleri ve modül geçişleri',
    descriptionEn: 'Main dashboard, KPI overview and module navigation',
    path: '/home',
  },
  {
    code: 'MM01',
    module: 'MM',
    titleTr: 'Malzeme Kartları & Stok',
    titleEn: 'Material Master & Stock',
    descriptionTr: 'Malzeme kartı oluşturma, stok durumu ve özel alan yönetimi',
    descriptionEn: 'Create material master records, stock levels and custom fields',
    path: '/mm/materials',
  },
  {
    code: 'MIGO',
    module: 'MM',
    titleTr: 'Stok Hareketleri (Giriş/Çıkış)',
    titleEn: 'Goods Movement (In/Out)',
    descriptionTr: 'Mal girişi, mal çıkışı ve atomik stok güncellemeleri',
    descriptionEn: 'Goods receipt, goods issue and atomic stock updates',
    path: '/mm/movements',
  },
  {
    code: 'ME21N',
    module: 'MM',
    titleTr: 'Satın Alma Siparişleri',
    titleEn: 'Purchase Orders',
    descriptionTr: 'Tedarikçi satın alma emirleri ve mal kabul onayı',
    descriptionEn: 'Vendor purchase orders and goods receipt confirmation',
    path: '/mm/purchase-orders',
  },
  {
    code: 'XK01',
    module: 'MM',
    titleTr: 'Tedarikçiler',
    titleEn: 'Vendors',
    descriptionTr: 'Tedarikçi ana verileri ve iletişim bilgileri',
    descriptionEn: 'Vendor master data and contact details',
    path: '/mm/vendors',
  },
  {
    code: 'MB51',
    module: 'MM',
    titleTr: 'Malzeme Belgeleri',
    titleEn: 'Material Documents',
    descriptionTr: 'Hareket türü bazlı malzeme belgeleri ve ters kayıt iptali',
    descriptionEn: 'Material document history by movement type and cancellation',
    path: '/mm/material-documents',
  },
  {
    code: 'MMBE',
    module: 'MM',
    titleTr: 'Stok Genel Görünüm',
    titleEn: 'Stock Overview',
    descriptionTr: 'Depo yeri bazlı stok miktarları ve ağırlıklı ortalama fiyat (MAP)',
    descriptionEn: 'Storage location stock quantities and moving average price (MAP)',
    path: '/mm/stock-overview',
  },
  {
    code: 'MIRO',
    module: 'MM',
    titleTr: 'Tedarikçi Faturaları',
    titleEn: 'Vendor Invoices (MIRO)',
    descriptionTr: 'GR/IR (329) eşleştirmeli tedarikçi faturası girişi ve MR8M iptali',
    descriptionEn: 'GR/IR (329) matched vendor invoice verification and MR8M reversal',
    path: '/mm/vendor-invoices',
  },
  {
    code: 'XD01',
    module: 'SD',
    titleTr: 'Müşteriler',
    titleEn: 'Customers',
    descriptionTr: 'Müşteri kartları, vergi bilgileri ve özel alanlar',
    descriptionEn: 'Customer master records, tax info and custom fields',
    path: '/sd/customers',
  },
  {
    code: 'VA01',
    module: 'SD',
    titleTr: 'Satış Siparişleri',
    titleEn: 'Sales Orders',
    descriptionTr: 'KDV hesaplamalı satış siparişi ve sevkiyat/fatura akışı',
    descriptionEn: 'Sales orders with VAT calculation and invoicing workflow',
    path: '/sd/orders',
  },
  {
    code: 'VF01',
    module: 'SD',
    titleTr: 'Faturalar & Yazdırma',
    titleEn: 'Invoices & Print',
    descriptionTr: 'Kesilen faturalar, detay görüntüleme ve yazdırılabilir şablon',
    descriptionEn: 'Issued invoices, detail preview and printable template',
    path: '/sd/invoices',
  },
  {
    code: 'FB50',
    module: 'FI',
    titleTr: 'Finans & Yevmiye Kayıtları',
    titleEn: 'Finance & Journal Entries',
    descriptionTr: 'Tekdüzen hesap planı üzerinde çift taraflı yevmiye kaydı girişi',
    descriptionEn: 'Double-entry journal entry posting on the uniform chart of accounts',
    path: '/fi/entries',
  },
  {
    code: 'FB03',
    module: 'FI',
    titleTr: 'Muhasebe Belgesi & Ters Kayıt',
    titleEn: 'Accounting Document & Reversal',
    descriptionTr: 'FI belge görüntüleme, kaynak bağlantıları ve ters kayıt oluşturma',
    descriptionEn: 'Display FI documents, source links and post reversals',
    path: '/fi/documents',
  },
  {
    code: 'F.01',
    module: 'FI',
    titleTr: 'Mizan',
    titleEn: 'Trial Balance',
    descriptionTr: 'Mali yıl bazlı hesap toplamları, bakiye ve borç/alacak eşitlik kontrolü',
    descriptionEn: 'Fiscal year account totals, balances and debit/credit check',
    path: '/fi/trial-balance',
  },
  {
    code: 'F-28',
    module: 'FI',
    titleTr: 'Müşteri Tahsilatı',
    titleEn: 'Incoming Customer Payments',
    descriptionTr: 'Açık müşteri faturaları için tam/kısmi tahsilat (DZ) ve ters kayıt iptali',
    descriptionEn:
      'Full and partial incoming payments (DZ) for open customer invoices and reversals',
    path: '/fi/payments',
  },
  {
    code: 'F-53',
    module: 'FI',
    titleTr: 'Tedarikçi Ödemesi',
    titleEn: 'Outgoing Vendor Payments',
    descriptionTr: 'MIRO faturaları ve eski 320 borçları için tam/kısmi ödeme (KZ) ve iptal',
    descriptionEn:
      'Full and partial outgoing payments (KZ) for MIRO invoices and legacy 320 balances',
    path: '/fi/vendor-payments',
  },
  {
    code: 'PA30',
    module: 'HR',
    titleTr: 'Personel & İzin Yönetimi',
    titleEn: 'HR Master & Leave Management',
    descriptionTr: 'Çalışan özlük kartları ve izin onay süreçleri',
    descriptionEn: 'Employee master data and leave approval workflows',
    path: '/hr/employees',
  },
  {
    code: 'CS01',
    module: 'PP',
    titleTr: 'Ürün Reçeteleri (BOM)',
    titleEn: 'Bill of Materials (BOM)',
    descriptionTr: 'Çok bileşenli ürün reçeteleri ve birim maliyet hesabı',
    descriptionEn: 'Multi-component BOM recipes and unit cost calculation',
    path: '/pp/boms',
  },
  {
    code: 'CO01',
    module: 'PP',
    titleTr: 'Üretim İş Emirleri',
    titleEn: 'Production Work Orders',
    descriptionTr: 'Planlanan ve devam eden üretim iş emirlerinin takibi',
    descriptionEn: 'Track planned and in-progress production work orders',
    path: '/pp/work-orders',
  },
  {
    code: 'SU01',
    module: 'ADMIN',
    titleTr: 'Kullanıcılar, Roller & Yedekleme',
    titleEn: 'Users, Roles & Backup',
    descriptionTr: 'RBAC kullanıcı yönetimi, denetim kayıtları ve JSON yedek',
    descriptionEn: 'RBAC user management, audit logs and JSON backup export',
    path: '/admin/users',
  },
] as const;

export interface PresetDefinition {
  id: string;
  name: string;
  description: string;
  badge: string;
  config: SapForgeConfig;
}

export interface ValidationSummary {
  moduleCount: number;
  tableCount: number;
  tcodes: string[];
  estimatedFiles: number;
}

export interface ValidateResponse {
  valid: boolean;
  errors?: Array<{ path: string; message: string }>;
  summary?: ValidationSummary;
}

export interface GuideResponse {
  html: string;
  markdown: string;
}
