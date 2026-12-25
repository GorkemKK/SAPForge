import {
  ArrowLeftRight,
  Banknote,
  BookOpen,
  Boxes,
  Building2,
  ClipboardList,
  CreditCard,
  Factory,
  FileSearch,
  FileSpreadsheet,
  FileText,
  Home,
  Landmark,
  Layers,
  Scale,
  Shield,
  ShoppingBag,
  ShoppingCart,
  Users,
  Warehouse,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { MODULE_INFO, TCODE_REGISTRY } from '../../tcodes';
import type { ModuleId, TCodeId } from '../../types';

const ICONS: Record<TCodeId, React.ComponentType<{ className?: string }>> = {
  HOME: Home,
  MM01: Boxes,
  MIGO: ArrowLeftRight,
  MB51: FileSearch,
  MMBE: Warehouse,
  ME21N: ShoppingBag,
  XK01: Building2,
  MIRO: FileSpreadsheet,
  XD01: Users,
  VA01: ShoppingCart,
  VF01: FileText,
  FB50: Landmark,
  FB03: BookOpen,
  'F.01': Scale,
  'F-28': Banknote,
  'F-53': CreditCard,
  PA30: ClipboardList,
  CS01: Layers,
  CO01: Factory,
  SU01: Shield,
};

export function Sidebar({ open, onNavigate }: { open: boolean; onNavigate?: () => void }) {
  const { activeTCode, navigate, enabledModules, lang, config } = useApp();

  const homeItem = TCODE_REGISTRY.find((t) => t.code === 'HOME')!;
  const adminItem = TCODE_REGISTRY.find((t) => t.code === 'SU01')!;

  const groups: Array<{ id: ModuleId; items: typeof TCODE_REGISTRY }> = enabledModules
    .map((m) => ({
      id: m,
      items: TCODE_REGISTRY.filter((t) => t.module === m),
    }))
    .filter((g) => g.items.length > 0);

  const renderBtn = (item: (typeof TCODE_REGISTRY)[number]) => {
    const Icon = ICONS[item.code] || FileSpreadsheet;
    const isActive = activeTCode === item.code;
    return (
      <button
        key={item.code}
        type="button"
        onClick={() => {
          navigate(item.code);
          onNavigate?.();
        }}
        className={`relative w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left text-sm transition-all cursor-pointer ${
          isActive
            ? 'font-semibold text-[var(--sap-brand-text)] bg-[var(--sap-brand-soft)]'
            : 'text-[var(--sap-text-muted)] hover:text-[var(--sap-text)] hover:bg-[var(--sap-surface-2)]'
        }`}
      >
        {isActive && (
          <span
            className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full"
            style={{ backgroundColor: 'var(--sap-brand-text)' }}
          />
        )}
        <Icon className="w-4 h-4 shrink-0" />
        <span className="flex-1 truncate text-[13px]">
          {lang === 'tr' ? item.shortTr : item.shortEn}
        </span>
        <span
          className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
            isActive
              ? 'bg-[var(--sap-surface)] text-[var(--sap-brand-text)]'
              : 'bg-[var(--sap-surface-2)] text-[var(--sap-text-subtle)]'
          }`}
        >
          {item.code === 'HOME' ? 'FIORI' : item.code}
        </span>
      </button>
    );
  };

  return (
    <aside
      className={`no-print fixed lg:sticky top-14 left-0 z-30 h-[calc(100vh-3.5rem)] w-64 shrink-0 border-r border-[var(--sap-border)] bg-[var(--sap-sidebar-bg)] flex flex-col transition-transform duration-200 ${
        open ? 'translate-x-0' : '-translate-x-full lg:hidden'
      }`}
    >
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
        <div className="space-y-0.5">{renderBtn(homeItem)}</div>

        {groups.map((g) => (
          <div key={g.id} className="space-y-1">
            <div className="px-3 flex items-center gap-2">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: MODULE_INFO[g.id].accent }}
              />
              <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--sap-text-subtle)] truncate">
                {lang === 'tr' ? MODULE_INFO[g.id].labelTr : MODULE_INFO[g.id].labelEn}
              </span>
            </div>
            <div className="space-y-0.5">{g.items.map(renderBtn)}</div>
          </div>
        ))}

        <div className="space-y-1 pt-2 border-t border-[var(--sap-border)]">
          <div className="px-3 text-[10px] font-bold uppercase tracking-wider text-[var(--sap-text-subtle)]">
            {lang === 'tr' ? MODULE_INFO.ADMIN.labelTr : MODULE_INFO.ADMIN.labelEn}
          </div>
          {renderBtn(adminItem)}
        </div>
      </div>

      {/* Footer info */}
      <div className="px-4 py-3 border-t border-[var(--sap-border)] bg-[var(--sap-surface-2)]/40 text-[11px] text-[var(--sap-text-subtle)] flex items-center justify-between">
        <span className="font-mono uppercase">{config?.deployment?.dbType || 'sqlite'}</span>
        <span>
          {config?.localization?.currency || 'TRY'} ·{' '}
          {config?.localization?.language?.toUpperCase() || 'TR'}
        </span>
      </div>
    </aside>
  );
}
