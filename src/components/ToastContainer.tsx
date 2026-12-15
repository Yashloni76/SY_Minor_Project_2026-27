import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useAppContext } from '../providers/AppDataProvider';

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useAppContext();

  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="fixed bottom-4 right-4 z-[1000] flex flex-col gap-2 max-w-sm w-full pointer-events-none no-print"
    >
      {toasts.map((toast) => {
        const styleClass =
          toast.kind === 'success'
            ? 'bg-light-status-repaired-container dark:bg-dark-status-repaired-container text-light-on-status-repaired-container dark:text-dark-on-status-repaired-container border-light-status-repaired/30'
            : toast.kind === 'error'
            ? 'bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container border-light-error/30'
            : 'bg-light-surface-bright dark:bg-dark-surface-bright text-light-on-surface dark:text-dark-on-surface border-light-outline-variant dark:border-dark-outline-variant';

        return (
          <div
            key={toast.id}
            role={toast.kind === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto px-3.5 py-2.5 rounded-md border shadow-lg flex items-start gap-2.5 text-[13px] ${styleClass}`}
          >
            {toast.kind === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            ) : toast.kind === 'error' ? (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-light-primary dark:text-dark-primary" aria-hidden="true" />
            )}
            <span className="flex-1 font-body">{toast.text}</span>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
              className="p-0.5 opacity-70 hover:opacity-100 shrink-0"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
