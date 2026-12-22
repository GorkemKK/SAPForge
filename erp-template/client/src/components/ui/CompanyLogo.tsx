import type { CompanyConfig } from '../../types';

export function CompanyLogo({
  company,
  size = 'md',
}: {
  company?: Partial<CompanyConfig> | null;
  size?: 'sm' | 'md' | 'lg';
}) {
  const dim =
    size === 'sm' ? 'w-8 h-8 text-xs' : size === 'lg' ? 'w-14 h-14 text-xl' : 'w-9 h-9 text-sm';

  if (company?.logoDataUrl) {
    return (
      <img
        src={company.logoDataUrl}
        alt={company.name || 'Logo'}
        className={`${dim} rounded-lg object-contain bg-white border border-[var(--sap-border)] p-0.5 shrink-0`}
      />
    );
  }

  const monogram = (company?.logoText || company?.name || 'SF').trim().slice(0, 3).toUpperCase();

  return (
    <div
      className={`${dim} rounded-lg flex items-center justify-center font-bold tracking-tight text-white shrink-0 select-none shadow-sm`}
      style={{
        background:
          'linear-gradient(135deg, var(--sap-brand-fill) 0%, var(--sap-brand-panel-end) 100%)',
      }}
    >
      {monogram}
    </div>
  );
}
