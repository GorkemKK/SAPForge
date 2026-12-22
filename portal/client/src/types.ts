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

export interface PresetItem {
  id: string;
  name: string;
  description: string;
  badge: string;
  config: SapForgeConfig;
}

export interface ValidationError {
  path: string;
  message: string;
}

export interface ValidationSummary {
  moduleCount: number;
  tableCount: number;
  tcodes: string[];
  estimatedFiles: number;
}

export interface ValidationResponse {
  valid: boolean;
  errors?: ValidationError[];
  summary?: ValidationSummary;
}

export interface GuideHtmlResponse {
  html: string;
  markdown: string;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  title: string;
  description?: string;
}
