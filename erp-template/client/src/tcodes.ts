import type { ModuleId, TCodeId } from './types';

export interface TCodeMeta {
  code: TCodeId;
  module: ModuleId | 'CORE' | 'ADMIN';
  labelTr: string;
  labelEn: string;
  shortTr: string;
  shortEn: string;
  descTr: string;
  descEn: string;
  color: string;
}

export const TCODE_REGISTRY: TCodeMeta[] = [
  {
    code: 'HOME',
    module: 'CORE',
    labelTr: 'Fiori Launchpad',
    labelEn: 'Fiori Launchpad',
    shortTr: 'Ana Sayfa',
    shortEn: 'Home',
    descTr: 'KPI özeti, modül kartları ve son hareketler',
    descEn: 'KPI overview, module tiles and recent activity',
    color: '#0066cc',
  },
  {
    code: 'MM01',
    module: 'MM',
    labelTr: 'Malzeme Kartları & Stok',
    labelEn: 'Material Master & Stock',
    shortTr: 'Malzemeler',
    shortEn: 'Materials',
    descTr: 'Ürün, hammadde, minimum stok ve özel alanlar',
    descEn: 'Products, raw materials, min stock and custom fields',
    color: '#0b74de',
  },
  {
    code: 'MIGO',
    module: 'MM',
    labelTr: 'Malzeme Hareketleri (Giriş/Çıkış)',
    labelEn: 'Goods Movements',
    shortTr: 'Stok Hareket',
    shortEn: 'Movements',
    descTr: 'Hareket türü bazlı malzeme belgesi kaydı ve FI entegrasyonu',
    descEn: 'Movement-type material document posting and FI integration',
    color: '#0891b2',
  },
  {
    code: 'MB51',
    module: 'MM',
    labelTr: 'Malzeme Belgeleri',
    labelEn: 'Material Documents',
    shortTr: 'Malzeme Belg.',
    shortEn: 'Material Docs',
    descTr: 'Malzeme belgeleri listesi, detay ve ters kayıt ile iptal',
    descEn: 'Material document list, detail inspection and cancellation',
    color: '#0e7490',
  },
  {
    code: 'MMBE',
    module: 'MM',
    labelTr: 'Stok Genel Görünüm',
    labelEn: 'Stock Overview',
    shortTr: 'Stok Görünüm',
    shortEn: 'Stock Overview',
    descTr: 'Depo yeri bazlı stok dağılımı ve hareketli ortalama fiyat (MAP)',
    descEn: 'Storage location stock breakdown and moving average price',
    color: '#0369a1',
  },
  {
    code: 'ME21N',
    module: 'MM',
    labelTr: 'Satın Alma Siparişleri',
    labelEn: 'Purchase Orders',
    shortTr: 'Satın Alma',
    shortEn: 'Purchase Orders',
    descTr: 'Tedarikçi siparişleri ve mal kabul işlemleri',
    descEn: 'Vendor orders and goods receipt workflow',
    color: '#0284c7',
  },
  {
    code: 'XK01',
    module: 'MM',
    labelTr: 'Tedarikçiler',
    labelEn: 'Vendors Master',
    shortTr: 'Tedarikçiler',
    shortEn: 'Vendors',
    descTr: 'Tedarikçi ana kayıtları ve vergi bilgileri',
    descEn: 'Supplier directory and tax records',
    color: '#2563eb',
  },
  {
    code: 'XD01',
    module: 'SD',
    labelTr: 'Müşteriler',
    labelEn: 'Customers Master',
    shortTr: 'Müşteriler',
    shortEn: 'Customers',
    descTr: 'Müşteri kartları, iletişim ve özel alanlar',
    descEn: 'Customer master data and custom fields',
    color: '#7c3aed',
  },
  {
    code: 'VA01',
    module: 'SD',
    labelTr: 'Satış Siparişleri',
    labelEn: 'Sales Orders',
    shortTr: 'Satış Sipariş',
    shortEn: 'Sales Orders',
    descTr: 'KDV hesaplama, sevk (601) ve faturalama iş akışı',
    descEn: 'VAT calculation, delivery (601) and invoicing workflow',
    color: '#6d28d9',
  },
  {
    code: 'VF01',
    module: 'SD',
    labelTr: 'Faturalar & e-Fatura XML',
    labelEn: 'Invoices & e-Invoice XML',
    shortTr: 'Faturalar',
    shortEn: 'Invoices',
    descTr: 'Fatura listesi, A4 yazdırma ve UBL-TR 1.2 taslak indirme',
    descEn: 'Billing list, A4 print and UBL-TR 1.2 draft export',
    color: '#9333ea',
  },
  {
    code: 'FB50',
    module: 'FI',
    labelTr: 'Yevmiye Kaydı (Çift Taraflı)',
    labelEn: 'Journal Entry (Double-Entry)',
    shortTr: 'Yevmiye',
    shortEn: 'Journal Entry',
    descTr: 'Borç/Alacak dengeli muhasebe fişi girişi ve KPI özeti',
    descEn: 'Balanced debit/credit journal entry posting and KPI summary',
    color: '#15803d',
  },
  {
    code: 'FB03',
    module: 'FI',
    labelTr: 'Muhasebe Belgeleri & Ters Kayıt',
    labelEn: 'Accounting Documents',
    shortTr: 'Muh. Belgeleri',
    shortEn: 'FI Documents',
    descTr: 'Defter belgeleri, satır detayı ve ters kayıt (RV) oluşturma',
    descEn: 'Ledger documents, line detail and reversal (RV) posting',
    color: '#166534',
  },
  {
    code: 'F.01',
    module: 'FI',
    labelTr: 'Mizan (Hesap Özeti)',
    labelEn: 'Trial Balance',
    shortTr: 'Mizan',
    shortEn: 'Trial Balance',
    descTr: 'Mali yıl bazlı Tekdüzen Hesap Planı borç/alacak mizanı',
    descEn: 'Fiscal year trial balance across chart of accounts',
    color: '#14532d',
  },
  {
    code: 'PA30',
    module: 'HR',
    labelTr: 'Personel & İzin Yönetimi',
    labelEn: 'Employees & Leave Requests',
    shortTr: 'İK & İzin',
    shortEn: 'HR & Leaves',
    descTr: 'Çalışan ana verileri ve izin onay süreçleri',
    descEn: 'Employee master records and leave approvals',
    color: '#c2410c',
  },
  {
    code: 'CS01',
    module: 'PP',
    labelTr: 'Ürün Reçeteleri (BOM)',
    labelEn: 'Bills of Material (BOM)',
    shortTr: 'Ürün Reçetesi',
    shortEn: 'BOM Recipes',
    descTr: 'Dinamik bileşen listeleri ve birim maliyet',
    descEn: 'Dynamic component rows and unit costing',
    color: '#b45309',
  },
  {
    code: 'CO01',
    module: 'PP',
    labelTr: 'Üretim İş Emirleri',
    labelEn: 'Production Work Orders',
    shortTr: 'İş Emirleri',
    shortEn: 'Work Orders',
    descTr: 'Planlama, üretim süreci ve tamamlama takibi',
    descEn: 'Planning, execution and completion tracking',
    color: '#d97706',
  },
  {
    code: 'SU01',
    module: 'ADMIN',
    labelTr: 'Kullanıcılar, Roller & Yedekleme',
    labelEn: 'Users, Roles & Backup',
    shortTr: 'Yönetim',
    shortEn: 'Admin',
    descTr: 'Kullanıcı yetkilendirme, ağ erişimi, denetim logları ve JSON yedek',
    descEn: 'User management, LAN access, audit logs and JSON backup',
    color: '#334155',
  },
];

export const MODULE_INFO: Record<
  ModuleId | 'ADMIN',
  { labelTr: string; labelEn: string; accent: string }
> = {
  MM: { labelTr: 'MM — Malzeme Yönetimi', labelEn: 'MM — Materials Mgmt', accent: '#0b74de' },
  SD: { labelTr: 'SD — Satış & Dağıtım', labelEn: 'SD — Sales & Dist.', accent: '#7c3aed' },
  FI: { labelTr: 'FI — Mali Muhasebe', labelEn: 'FI — Financial Acct.', accent: '#15803d' },
  HR: { labelTr: 'HR — İnsan Kaynakları', labelEn: 'HR — Human Resources', accent: '#c2410c' },
  PP: { labelTr: 'PP — Üretim Planlama', labelEn: 'PP — Production Plan.', accent: '#b45309' },
  ADMIN: { labelTr: 'Sistem Yönetimi', labelEn: 'System Admin', accent: '#334155' },
};

export function getActiveTCodeList(enabledModules: ModuleId[]): TCodeMeta[] {
  return TCODE_REGISTRY.filter(
    (t) => t.module === 'CORE' || t.module === 'ADMIN' || enabledModules.includes(t.module)
  );
}
