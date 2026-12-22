import { X } from 'lucide-react';
import type { ToastMessage } from '../types';

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

const DOT_MAP = {
  success: 'bg-[#2F6F4E]',
  error: 'bg-[#B53D35]',
  warning: 'bg-[#C4832A]',
  info: 'bg-[#1E3A2F]',
};

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2.5rem)]"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="animate-toast relative rounded-xl border border-[#E5E1D8] bg-white px-3.5 py-3 pr-9 flex items-start gap-2.5 shadow-[0_8px_24px_rgba(24,23,21,0.08)]"
        >
          <span className={`w-2 h-2 rounded-full shrink-0 mt-1.5 ${DOT_MAP[toast.type]}`} />
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-semibold text-[#191816] leading-snug">{toast.title}</p>
            {toast.description && (
              <p className="text-[11.5px] text-[#5E5B54] mt-0.5 leading-snug break-words">
                {toast.description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            aria-label="Close"
            className="absolute top-2.5 right-2.5 p-0.5 rounded-md text-[#858178] hover:text-[#191816] hover:bg-[#EFECE5] transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
