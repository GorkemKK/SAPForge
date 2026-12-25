export const ALL_TCODES = [
  { code: 'HOME', module: 'CORE', titleTr: 'Fiori Başlangıç Paneli', titleEn: 'Fiori Launchpad' },
  {
    code: 'MM01',
    module: 'MM',
    titleTr: 'Malzeme Kartları & Stok',
    titleEn: 'Material Master & Stock',
  },
  {
    code: 'MIGO',
    module: 'MM',
    titleTr: 'Stok Hareketleri Giriş/Çıkış',
    titleEn: 'Goods Movement',
  },
  { code: 'MB51', module: 'MM', titleTr: 'Malzeme Belgeleri', titleEn: 'Material Documents' },
  { code: 'MMBE', module: 'MM', titleTr: 'Stok Genel Görünüm', titleEn: 'Stock Overview' },
  { code: 'ME21N', module: 'MM', titleTr: 'Satın Alma Siparişleri', titleEn: 'Purchase Orders' },
  { code: 'XK01', module: 'MM', titleTr: 'Tedarikçiler', titleEn: 'Vendors' },
  { code: 'MIRO', module: 'MM', titleTr: 'Tedarikçi Faturaları', titleEn: 'Vendor Invoices' },
  { code: 'XD01', module: 'SD', titleTr: 'Müşteriler', titleEn: 'Customers' },
  { code: 'VA01', module: 'SD', titleTr: 'Satış Siparişleri', titleEn: 'Sales Orders' },
  { code: 'VF01', module: 'SD', titleTr: 'Faturalar & Yazdırma', titleEn: 'Invoices & Printing' },
  {
    code: 'FB50',
    module: 'FI',
    titleTr: 'Finans & Yevmiye Kayıtları',
    titleEn: 'Finance & Journal Entries',
  },
  {
    code: 'FB03',
    module: 'FI',
    titleTr: 'Muhasebe Belgesi & Ters Kayıt',
    titleEn: 'Display & Reverse Document',
  },
  { code: 'F.01', module: 'FI', titleTr: 'Mizan', titleEn: 'Trial Balance' },
  { code: 'F-28', module: 'FI', titleTr: 'Müşteri Tahsilatı', titleEn: 'Incoming Payments' },
  { code: 'F-53', module: 'FI', titleTr: 'Tedarikçi Ödemesi', titleEn: 'Outgoing Payments' },
  {
    code: 'PA30',
    module: 'HR',
    titleTr: 'Personel & İzin Yönetimi',
    titleEn: 'Personnel & Leave Management',
  },
  { code: 'CS01', module: 'PP', titleTr: 'Ürün Reçeteleri / BOM', titleEn: 'Bill of Materials' },
  { code: 'CO01', module: 'PP', titleTr: 'Üretim İş Emirleri', titleEn: 'Production Work Orders' },
  {
    code: 'SU01',
    module: 'ADMIN',
    titleTr: 'Kullanıcılar, Roller & Yedekleme',
    titleEn: 'Users, Roles & Backup',
  },
];

export function getActiveTcodes(config) {
  const enabled = new Set(Array.isArray(config?.modules) ? config.modules : []);
  const lang = config?.localization?.language === 'en' ? 'en' : 'tr';
  return ALL_TCODES.filter(
    (t) => t.module === 'CORE' || t.module === 'ADMIN' || enabled.has(t.module)
  ).map((t) => ({
    code: t.code,
    module: t.module,
    title: lang === 'en' ? t.titleEn : t.titleTr,
    titleTr: t.titleTr,
    titleEn: t.titleEn,
  }));
}
