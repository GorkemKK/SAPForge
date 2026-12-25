export type ModuleId = 'MM' | 'SD' | 'FI' | 'HR' | 'PP';
export type CurrencyCode = 'TRY' | 'USD' | 'EUR';
export type LanguageCode = 'tr' | 'en';
export type DbType = 'sqlite' | 'postgres';
export type UserRole =
  'ADMIN' | 'MM_USER' | 'SD_USER' | 'FI_USER' | 'HR_USER' | 'PP_USER' | 'VIEWER';

export type TCodeId =
  | 'HOME'
  | 'MM01'
  | 'MIGO'
  | 'MB51'
  | 'MMBE'
  | 'ME21N'
  | 'XK01'
  | 'MIRO'
  | 'XD01'
  | 'VA01'
  | 'VF01'
  | 'FB50'
  | 'FB03'
  | 'F.01'
  | 'F-28'
  | 'F-53'
  | 'PA30'
  | 'CS01'
  | 'CO01'
  | 'SU01';

export interface CustomFieldDef {
  id: string;
  entity: 'material' | 'customer';
  key: string;
  label: string;
  type: 'text' | 'number' | 'select';
  required: boolean;
  options?: string[];
}

export interface CompanyConfig {
  name: string;
  slug: string;
  companyCode: string;
  sector: string;
  taxId: string;
  primaryColor: string;
  logoText: string;
  logoDataUrl?: string;
}

export interface LocalizationConfig {
  language: LanguageCode;
  currency: CurrencyCode;
  vatRate: number;
}

export interface TCodeEntry {
  code: TCodeId | string;
  module: ModuleId | 'CORE' | 'ADMIN';
  title?: string;
  label?: string;
  description?: string;
}

export interface PublicAppConfig {
  company: CompanyConfig;
  localization: LocalizationConfig;
  modules: ModuleId[];
  customFields: CustomFieldDef[];
  deployment: {
    dbType: DbType;
    port: number;
    appTitle: string;
  };
  tcodes: TCodeEntry[];
}

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  department: string;
  must_change_password?: boolean;
  created_at?: string;
}

export interface Material {
  id: number;
  code: string;
  name: string;
  category: string;
  unit: string;
  stock_qty: number;
  min_stock: number;
  unit_price: number;
  warehouse: string;
  custom_fields: Record<string, unknown> | string | null;
  created_at?: string;
}

export interface MovementTypeDef {
  code: string;
  name: string;
  direction: 'IN' | 'OUT' | 'TRANSFER';
  requires: string[];
  reversal?: string;
}

export interface StorageLocation {
  code: string;
  name: string;
}

export interface MaterialDocumentItem {
  id?: number;
  line_no?: number;
  material_id: number;
  material_code?: string;
  material_name?: string;
  quantity: number;
  unit?: string;
  storage_location: string;
  to_storage_location?: string | null;
  amount_minor?: number;
  amount?: number;
  unit_price?: number;
  po_id?: number | null;
  cost_center?: string | null;
  order_ref?: string | null;
}

export interface MaterialDocument {
  id: number;
  mat_doc_no: string;
  fiscal_year: number;
  movement_type: string;
  posting_date: string;
  reference?: string;
  header_text?: string;
  fi_document_id?: number | null;
  fi_document_no?: string | null;
  cancels?: number | null;
  cancelled_by?: number | null;
  created_by?: string;
  created_at?: string;
  items?: MaterialDocumentItem[];
}

export interface StockOverviewRow {
  material_id: number;
  code: string;
  name: string;
  unit: string;
  map: number;
  unit_price?: number;
  total_qty: number;
  total_value: number;
  locations: Array<{ storage_location: string; quantity: number }>;
}

export interface Vendor {
  id: number;
  code: string;
  name: string;
  contact_name: string;
  email: string;
  phone: string;
  tax_id: string;
  created_at?: string;
}

export type PurchaseOrderStatus = 'DRAFT' | 'ORDERED' | 'RECEIVED' | 'CANCELLED';

export interface PurchaseOrder {
  id: number;
  po_no?: string;
  vendor_id?: number;
  vendor_name?: string;
  material_id?: number;
  material_code?: string;
  material_name?: string;
  quantity: number;
  unit_price: number;
  total_amount: number;
  status: PurchaseOrderStatus;
  order_date?: string;
  expected_date?: string;
  note?: string;
  receipt_mat_doc_id?: number | null;
  created_at?: string;
}

export interface Customer {
  id: number;
  code: string;
  name: string;
  contact_name: string;
  email: string;
  phone: string;
  tax_id: string;
  address: string;
  custom_fields: Record<string, unknown> | string | null;
  created_at?: string;
}

export type SalesOrderStatus = 'DRAFT' | 'CONFIRMED' | 'SHIPPED' | 'INVOICED' | 'CANCELLED';

export interface SalesOrder {
  id: number;
  order_no?: string;
  customer_id?: number;
  customer_name?: string;
  material_id?: number;
  material_code?: string;
  material_name?: string;
  description?: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
  vat_rate?: number;
  vat_amount: number;
  total_amount: number;
  status: SalesOrderStatus;
  order_date?: string;
  note?: string;
  delivery_mat_doc_id?: number | null;
  created_at?: string;
}

export interface Invoice {
  id: number;
  invoice_no: string;
  uuid?: string;
  order_id?: number;
  order_no?: string;
  customer_id?: number;
  customer_name?: string;
  customer_tax_id?: string;
  customer_address?: string;
  customer_email?: string;
  issue_date?: string;
  due_date?: string;
  subtotal: number;
  vat_rate?: number;
  vat_amount: number;
  total_amount: number;
  status: string;
  paid_minor?: number;
  paid_amount?: number;
  remaining_minor?: number;
  remaining_amount?: number;
  payment_status?: string;
  fi_document_id?: number | null;
  reversal_fi_document_id?: number | null;
  einvoice_status?: string;
  einvoice_sent_at?: string | null;
  cancelled_at?: string | null;
  cancel_reason?: string;
  items?:
    | Array<{
        description?: string;
        material_name?: string;
        quantity?: number;
        unit_price?: number;
        total?: number;
      }>
    | string;
  created_at?: string;
}

export interface FiAccount {
  code: string;
  name: string;
  type: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';
}

export interface FiDocumentLine {
  id?: number;
  line_no?: number;
  account_code: string;
  account_name?: string;
  debit: number;
  credit: number;
  partner_type?: 'CUSTOMER' | 'VENDOR' | null;
  partner_id?: number | null;
  text?: string;
}

export interface FiDocument {
  id: number;
  doc_no: string;
  doc_type: 'SA' | 'DR' | 'KR' | 'WE' | 'WA' | 'RV' | string;
  fiscal_year: number;
  period: number;
  posting_date: string;
  document_date?: string;
  reference?: string;
  header_text?: string;
  currency?: string;
  source?: string;
  source_id?: string | number | null;
  reversal_of?: number | null;
  reversed_by?: number | null;
  created_by?: string;
  created_at?: string;
  total?: number;
  lines: FiDocumentLine[];
}

export interface FiSummary {
  totalIncome: number;
  totalExpense: number;
  netBalance: number;
  totalVat: number;
  byCategory: Array<{ category: string; type?: string; amount?: number; total?: number }>;
  monthlySeries: Array<{ month: string; income: number; expense: number }>;
}

export interface TrialBalanceItem {
  account_code: string;
  name: string;
  type: string;
  debit: number;
  credit: number;
  balance: number;
}

export interface TrialBalanceResponse {
  fiscalYear: number;
  items: TrialBalanceItem[];
  totals: {
    debit: number;
    credit: number;
  };
}

export interface Employee {
  id: number;
  emp_no: string;
  full_name: string;
  email: string;
  department: string;
  position: string;
  salary: number;
  start_date: string;
  status: string;
  created_at?: string;
}

export type LeaveStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

export interface LeaveRequest {
  id: number;
  employee_id: number;
  employee_name?: string;
  emp_no?: string;
  leave_type: string;
  start_date: string;
  end_date: string;
  days?: number;
  reason?: string;
  status: LeaveStatus;
  created_at?: string;
}

export interface BomComponent {
  material_id?: number;
  material_code?: string;
  name: string;
  quantity: number;
  unit: string;
  unit_cost: number;
}

export interface Bom {
  id: number;
  code: string;
  product_name: string;
  version: string;
  components: BomComponent[] | string;
  unit_cost: number;
  created_at?: string;
}

export type WorkOrderStatus = 'PLANNED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export interface WorkOrder {
  id: number;
  wo_no?: string;
  bom_id?: number;
  bom_code?: string;
  product_name?: string;
  quantity: number;
  planned_start?: string;
  planned_end?: string;
  status: WorkOrderStatus;
  note?: string;
  created_at?: string;
}

export interface AuditLog {
  id: number;
  user_email?: string;
  user_name?: string;
  action: string;
  entity: string;
  entity_id?: string | number;
  details?: string;
  created_at: string;
}

export interface ChangeDocument {
  id: number;
  object_class: string;
  object_id: string | number;
  field: string;
  old_value: string | null;
  new_value: string | null;
  change_type: 'I' | 'U' | 'D';
  user_id?: number | null;
  user_name?: string;
  changed_at: string;
}

export interface DashboardData {
  kpis: Record<string, number | string>;
  lowStockAlerts: Material[];
  recentActivity: AuditLog[];
  moduleStats: Record<string, Record<string, number | string>>;
  tcodes?: TCodeEntry[];
}

export interface NetworkInfo {
  port: number;
  localUrl: string;
  lanUrls: string[];
  dbType: string;
}

export type EinvoiceProvider =
  'DRY_RUN' | 'CUSTOM_REST' | 'QNB_EFINANS' | 'UYUMSOFT' | 'LOGO' | 'SOVOS_FORIBA' | 'PARASUT';

export type EinvoiceMode = 'DRY_RUN' | 'WEBHOOK';
export type EinvoiceEnvironment = 'TEST' | 'PROD';

export interface EinvoiceIntegratorConfig {
  key?: string;
  provider: EinvoiceProvider;
  mode: EinvoiceMode;
  endpoint_url: string;
  api_key?: string;
  has_api_key?: boolean;
  sender_alias: string;
  environment: EinvoiceEnvironment;
  updated_by?: string;
  updated_at?: string;
}

export interface EinvoiceTestResult {
  ok: boolean;
  mode: EinvoiceMode;
  status: number;
  message: string;
}

export interface EinvoiceTransmission {
  id: number;
  invoice_id: number;
  invoice_no: string;
  uuid?: string;
  provider: string;
  mode: string;
  status: string;
  request_id?: string;
  response_code?: number | null;
  response_message?: string;
  created_by?: string;
  created_at: string;
}
