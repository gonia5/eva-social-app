import React from 'react';
import { createPortal } from 'react-dom';
import { Trash2, Loader2 } from 'lucide-react';

export interface ConfirmPermanentDeleteModalProps {
  isOpen: boolean;
  title?: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  isDeleting?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmPermanentDeleteModal: React.FC<ConfirmPermanentDeleteModalProps> = ({
  isOpen,
  title = 'حذف المنشور؟',
  description = '',
  confirmLabel = 'حذف',
  cancelLabel = 'إلغاء',
  isDeleting = false,
  onConfirm,
  onCancel,
}) => {
  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-permanent-delete-title"
      onClick={(e) => {
        e.stopPropagation();
        if (!isDeleting) onCancel();
      }}
      className="fixed inset-0 z-[9999] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150 select-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[320px] rounded-[26px] bg-white dark:bg-[#111117] border border-zinc-200/90 dark:border-white/[0.1] shadow-[0_24px_64px_rgba(0,0,0,0.45)] p-5 text-center space-y-4 animate-in zoom-in-95 duration-150"
      >
        <div className="w-12 h-12 mx-auto rounded-2xl bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 flex items-center justify-center">
          <Trash2 className="w-5 h-5" />
        </div>

        <div className="space-y-1.5">
          <h3
            id="confirm-permanent-delete-title"
            className="text-[16px] font-bold text-[#09090B] dark:text-white leading-snug"
          >
            {title}
          </h3>
          {description ? (
            <p className="text-[13px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
              {description}
            </p>
          ) : null}
        </div>

        <div className="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            disabled={isDeleting}
            onClick={(e) => {
              e.stopPropagation();
              onConfirm();
            }}
            className="flex-1 h-11 rounded-2xl bg-red-600 hover:bg-red-700 active:scale-[0.98] text-white text-[13.5px] font-bold flex items-center justify-center gap-2 shadow-[0_6px_20px_rgba(220,38,38,0.35)] transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {isDeleting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>جاري الحذف...</span>
              </>
            ) : (
              <span>{confirmLabel}</span>
            )}
          </button>

          <button
            type="button"
            disabled={isDeleting}
            onClick={(e) => {
              e.stopPropagation();
              onCancel();
            }}
            className="flex-1 h-11 rounded-2xl bg-zinc-100 hover:bg-zinc-200/80 dark:bg-white/[0.07] dark:hover:bg-white/[0.12] active:scale-[0.98] text-[#09090B] dark:text-zinc-200 text-[13.5px] font-semibold transition-all cursor-pointer disabled:opacity-50"
          >
            {cancelLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default ConfirmPermanentDeleteModal;
