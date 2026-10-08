import React from 'react';
import { useEva } from '../context/EvaContext';
import { CheckCircle2, AlertCircle, Info, AlertTriangle, X } from 'lucide-react';

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useEva();

  if (toasts.length === 0) return null;

  return (
    <div className="fixed top-20 inset-x-0 z-50 flex flex-col items-center gap-2 pointer-events-none px-4 max-w-md mx-auto">
      {toasts.map((t) => {
        const isSuccess = t.type === 'success';
        const isError = t.type === 'error';
        const isWarning = t.type === 'warning';

        return (
          <div
            key={t.id}
            className={`pointer-events-auto w-full glass-card rounded-2xl p-3.5 border shadow-2xl flex items-center justify-between gap-3 animate-in slide-in-from-top-4 fade-in duration-200 ${
              isSuccess
                ? 'border-emerald-500/50 bg-[#0B1713]/95 text-emerald-200'
                : isError
                ? 'border-rose-500/50 bg-[#1A0B12]/95 text-rose-200'
                : isWarning
                ? 'border-amber-500/50 bg-[#1A140B]/95 text-amber-200'
                : 'border-violet-500/50 bg-[#120F24]/95 text-violet-200'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {isSuccess && <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />}
              {isError && <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />}
              {isWarning && <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />}
              {!isSuccess && !isError && !isWarning && <Info className="w-5 h-5 text-violet-400 shrink-0" />}

              <div className="truncate">
                <div className="text-xs font-bold text-white truncate">{t.title}</div>
                {t.description && <p className="text-[11px] opacity-90 truncate">{t.description}</p>}
              </div>
            </div>

            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              className="text-slate-400 hover:text-white p-1"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
