import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useApp } from '../../context/AppContext';

export function ToastContainer() {
  const { toasts, dismissToast } = useApp();
  if (toasts.length === 0) return null;

  return (
    <div className="no-print fixed bottom-4 right-4 z-[100] flex flex-col gap-2 w-full max-w-sm pointer-events-none px-4 sm:px-0">
      {toasts.map((t) => {
        const meta =
          t.type === 'success'
            ? {
                icon: <CheckCircle2 className="w-4 h-4 shrink-0 text-[var(--sap-positive)]" />,
                border: 'border-l-[var(--sap-positive)]',
              }
            : t.type === 'error'
              ? {
                  icon: <XCircle className="w-4 h-4 shrink-0 text-[var(--sap-negative)]" />,
                  border: 'border-l-[var(--sap-negative)]',
                }
              : t.type === 'warning'
                ? {
                    icon: <AlertTriangle className="w-4 h-4 shrink-0 text-[var(--sap-critical)]" />,
                    border: 'border-l-[var(--sap-critical)]',
                  }
                : {
                    icon: <Info className="w-4 h-4 shrink-0 text-[var(--sap-info)]" />,
                    border: 'border-l-[var(--sap-info)]',
                  };

        return (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-2.5 p-3 rounded-lg bg-[var(--sap-surface)] border border-[var(--sap-border)] border-l-4 ${meta.border} shadow-lg`}
          >
            {meta.icon}
            <p className="text-sm font-medium text-[var(--sap-text)] flex-1 leading-snug">
              {t.message}
            </p>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              className="text-[var(--sap-text-subtle)] hover:text-[var(--sap-text)] p-0.5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
