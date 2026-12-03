import React, { useState, useRef, useCallback, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, RefreshCw } from 'lucide-react';
import { MODERATION_DEFAULT_REJECT_REASON } from '../utils/contentModeration';
import { acquireLocalModerationToastOwner } from './ImageModerationWarningModal';

export interface RejectionToastState {
  id: number;
  message: string;
}

const REJECTION_TOAST_DURATION_MS = 7000;

/**
 * Bulletproof 7-second moderation rejection toast controller.
 * - Uses an imperative ref timer (never cancelled by unrelated React state updates).
 * - Acquires local ownership while the parent Create/Publish modal is active so the global
 *   toast never duplicates or flickers behind/above the modal.
 * - Clears ONLY when: (a) 7000ms elapses, (b) user clicks ✕, (c) user picks replacement media,
 *   or (d) the Create/Publish modal closes / unmounts.
 */
export function useModerationRejectionToast(isActive: boolean) {
  const [rejectionToast, setRejectionToast] = useState<RejectionToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const wasActiveRef = useRef<boolean>(isActive);

  const clearRejectionToast = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setRejectionToast(null);
  }, []);

  const triggerRejectionToast = useCallback((reasonAr?: string | null) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }

    const cleanMessage =
      typeof reasonAr === 'string' && reasonAr.trim()
        ? reasonAr.trim()
        : MODERATION_DEFAULT_REJECT_REASON;

    setRejectionToast({
      id: Date.now(),
      message: cleanMessage,
    });

    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setRejectionToast(null);
    }, REJECTION_TOAST_DURATION_MS);

    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      try {
        navigator.vibrate([70, 40, 90]);
      } catch {}
    }
  }, []);

  // Suppress global duplicate toast strictly while this Create/Publish modal is open
  useEffect(() => {
    if (!isActive) return;
    const release = acquireLocalModerationToastOwner();
    return () => {
      release();
    };
  }, [isActive]);

  // Clear toast ONLY when the Create/Publish modal transitions from open -> closed
  useEffect(() => {
    if (wasActiveRef.current && !isActive) {
      clearRejectionToast();
    }
    wasActiveRef.current = isActive;
  }, [isActive, clearRejectionToast]);

  // Cleanup timer on component unmount
  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
    };
  }, []);

  return {
    rejectionToast,
    triggerRejectionToast,
    clearRejectionToast,
  };
}

interface ModerationRejectionToastPortalProps {
  toast: RejectionToastState | null;
  onDismiss: () => void;
}

/**
 * Renders the 7-second frosted dark-rose rejection toast via createPortal directly into
 * document.body at z-[999999] so it is NEVER clipped by modal overflow-hidden or CSS transforms.
 */
export const ModerationRejectionToastPortal: React.FC<ModerationRejectionToastPortalProps> = ({
  toast,
  onDismiss,
}) => {
  if (!toast || typeof document === 'undefined') return null;

  return createPortal(
    <div
      key={toast.id}
      dir="rtl"
      role="alert"
      aria-live="assertive"
      className="fixed bottom-6 left-4 right-4 max-w-md mx-auto z-[999999] pointer-events-auto animate-moderation-toast-in"
    >
      <div className="relative bg-[#1a0f14]/95 backdrop-blur-xl border border-rose-500/45 shadow-2xl shadow-rose-950/70 rounded-2xl overflow-hidden">
        {/* Subtle Ambient Top Glow */}
        <div
          className="pointer-events-none absolute -top-10 right-4 w-28 h-20 rounded-full blur-2xl bg-rose-500/25"
          aria-hidden="true"
        />

        <div className="relative z-10 flex items-start gap-3 px-4 py-3.5">
          {/* Shield Icon */}
          <div
            className="w-10 h-10 rounded-xl shrink-0 flex items-center justify-center bg-rose-500/20 border border-rose-400/40 shadow-lg shadow-rose-500/25 text-lg leading-none"
            aria-hidden="true"
          >
            <span className="drop-shadow-[0_0_8px_rgba(244,63,94,0.75)]">🛡️</span>
          </div>

          {/* Bold Title + Clear Arabic Rejection Explanation */}
          <div className="flex-1 min-w-0 text-right pt-0.5">
            <h4 className="text-[13.5px] font-extrabold text-white tracking-tight leading-snug">
              تم رفض المحتوى لحماية المجتمع
            </h4>
            <p className="mt-1 text-[12px] font-medium leading-relaxed break-words text-rose-100/90">
              {toast.message}
            </p>
          </div>

          {/* Subtle Early Dismiss Button */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDismiss();
            }}
            aria-label="إغلاق التنبيه"
            className="w-7 h-7 rounded-full shrink-0 bg-white/5 hover:bg-white/15 text-zinc-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Bottom 7-Second Countdown Strip (Pure CSS Keyframes) */}
        <div className="w-full h-[3px] bg-white/10 overflow-hidden">
          <div
            key={toast.id}
            className="h-full w-full bg-gradient-to-l from-rose-400 via-rose-500 to-red-500 animate-moderation-countdown"
          />
        </div>
      </div>
    </div>,
    document.body
  );
};

interface RejectedMediaOverlayProps {
  isVideo?: boolean;
  onReplaceClick: () => void;
  compact?: boolean;
  className?: string;
}

/**
 * Centered dark frosted overlay + "تغيير الصورة" / "تغيير الفيديو" pill button.
 * Rendered STRICTLY ONLY when moderation rejects the media preview.
 */
export const RejectedMediaOverlay: React.FC<RejectedMediaOverlayProps> = ({
  isVideo = false,
  onReplaceClick,
  compact = false,
  className = '',
}) => {
  return (
    <div
      dir="rtl"
      onClick={(e) => e.stopPropagation()}
      className={`absolute inset-0 bg-black/55 backdrop-blur-[4px] flex flex-col items-center justify-center gap-2.5 z-20 rounded-[inherit] border-2 border-rose-500/60 transition-all duration-300 ${className}`}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onReplaceClick();
        }}
        className={
          compact
            ? 'px-2.5 py-1.5 rounded-full bg-white/15 hover:bg-white/25 active:scale-95 backdrop-blur-xl border border-white/30 text-white text-[11px] font-semibold shadow-xl flex items-center gap-1.5 cursor-pointer transition-all whitespace-nowrap'
            : 'px-5 py-2.5 rounded-full bg-white/15 hover:bg-white/25 active:scale-95 backdrop-blur-xl border border-white/30 text-white font-semibold shadow-xl flex items-center gap-2 cursor-pointer transition-all whitespace-nowrap'
        }
      >
        <RefreshCw className={compact ? 'w-3.5 h-3.5 shrink-0' : 'w-4 h-4 shrink-0'} />
        <span>{isVideo ? 'تغيير الفيديو' : 'تغيير الصورة'}</span>
      </button>
    </div>
  );
};
