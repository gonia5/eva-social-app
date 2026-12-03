import React, { useEffect, useState, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, X } from 'lucide-react';
import {
  IMAGE_MODERATION_EVENT_NAME,
  IMAGE_MODERATION_CHECKING_EVENT_NAME,
  IMAGE_MODERATION_PROGRESS_EVENT_NAME,
  IMAGE_MODERATION_WARNING_MESSAGE,
  IMAGE_MODERATION_ERROR_MESSAGE,
  formatModerationProgressLabel,
} from '../lib/imageModeration';

export const IMAGE_MODERATION_DISMISSED_EVENT_NAME = 'eva_moderation_alert_dismissed';
export const IMAGE_MODERATION_TOAST_DISMISS_EVENT_NAME = 'eva_moderation_toast_dismiss';

const TOAST_AUTO_DISMISS_MS = 7000;

let activeLocalModerationToastOwners = 0;

/**
 * Ref-counted ownership lock used by Create/Publish modals that render their own
 * dedicated portal-based 7-second rejection toast, preventing duplicate global toasts.
 */
export function acquireLocalModerationToastOwner(): () => void {
  activeLocalModerationToastOwners += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeLocalModerationToastOwners = Math.max(0, activeLocalModerationToastOwners - 1);
  };
}

export function dismissModerationToast(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(IMAGE_MODERATION_TOAST_DISMISS_EVENT_NAME));
  }
}

export const ImageModerationWarningModal: React.FC = () => {
  const [rejectionToast, setRejectionToast] = useState<{
    id: number;
    message: string;
    kind: 'explicit' | 'error';
  } | null>(null);
  const [checkingCount, setCheckingCount] = useState(0);
  const [checkingPercent, setCheckingPercent] = useState(0);
  const [checkingStageLabel, setCheckingStageLabel] = useState('');

  const autoDismissTimerRef = useRef<number | null>(null);

  const clearToastTimer = useCallback(() => {
    if (autoDismissTimerRef.current !== null) {
      window.clearTimeout(autoDismissTimerRef.current);
      autoDismissTimerRef.current = null;
    }
  }, []);

  const handleClose = useCallback(() => {
    clearToastTimer();
    setRejectionToast(null);
  }, [clearToastTimer]);

  useEffect(() => {
    const handleChecking = (e: Event) => {
      const customEvent = e as CustomEvent<{ checking?: boolean }>;
      if (customEvent.detail?.checking) {
        setCheckingCount((prev) => prev + 1);
      } else {
        setCheckingCount((prev) => {
          const next = Math.max(0, prev - 1);
          if (next === 0) {
            setCheckingPercent(0);
            setCheckingStageLabel('');
          }
          return next;
        });
      }
    };

    const handleProgress = (e: Event) => {
      const customEvent = e as CustomEvent<{ percent?: number; stageLabel?: string }>;
      const pct = Number(customEvent.detail?.percent);
      if (Number.isFinite(pct)) {
        setCheckingPercent(Math.min(100, Math.max(0, Math.round(pct))));
      }
      if (typeof customEvent.detail?.stageLabel === 'string') {
        setCheckingStageLabel(customEvent.detail.stageLabel);
      }
    };

    const handleBlocked = (e: Event) => {
      // If a Create/Publish modal currently owns the local rejection toast, avoid duplicating it
      if (activeLocalModerationToastOwners > 0) {
        return;
      }

      const customEvent = e as CustomEvent<{ message?: string; kind?: 'explicit' | 'error' }>;
      const kind = customEvent.detail?.kind === 'error' ? 'error' : 'explicit';
      clearToastTimer();

      setCheckingPercent(0);
      setCheckingStageLabel('');
      const message =
        customEvent.detail?.message ||
        (kind === 'error' ? IMAGE_MODERATION_ERROR_MESSAGE : IMAGE_MODERATION_WARNING_MESSAGE);

      setRejectionToast({
        id: Date.now(),
        message,
        kind,
      });

      autoDismissTimerRef.current = window.setTimeout(() => {
        autoDismissTimerRef.current = null;
        setRejectionToast(null);
      }, TOAST_AUTO_DISMISS_MS);

      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        try {
          navigator.vibrate(kind === 'explicit' ? [70, 40, 90] : [50]);
        } catch {}
      }
    };

    const handleForceDismiss = () => {
      handleClose();
    };

    window.addEventListener(IMAGE_MODERATION_CHECKING_EVENT_NAME, handleChecking);
    window.addEventListener(IMAGE_MODERATION_PROGRESS_EVENT_NAME, handleProgress);
    window.addEventListener(IMAGE_MODERATION_EVENT_NAME, handleBlocked);
    window.addEventListener(IMAGE_MODERATION_TOAST_DISMISS_EVENT_NAME, handleForceDismiss);
    return () => {
      window.removeEventListener(IMAGE_MODERATION_CHECKING_EVENT_NAME, handleChecking);
      window.removeEventListener(IMAGE_MODERATION_PROGRESS_EVENT_NAME, handleProgress);
      window.removeEventListener(IMAGE_MODERATION_EVENT_NAME, handleBlocked);
      window.removeEventListener(IMAGE_MODERATION_TOAST_DISMISS_EVENT_NAME, handleForceDismiss);
      clearToastTimer();
    };
  }, [clearToastTimer, handleClose]);

  if (typeof document === 'undefined') return null;

  const isErrorKind = rejectionToast?.kind === 'error';

  return createPortal(
    <>
      {/* Global sleek checking overlay with live 0% -> 100% progress counter */}
      {checkingCount > 0 && (
        <div
          dir="rtl"
          role="status"
          aria-live="polite"
          className="fixed inset-0 z-[999998] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm select-none pointer-events-none"
        >
          <div className="w-full max-w-[270px] flex flex-col gap-2.5 px-5 py-4 rounded-2xl bg-[#0e0c14]/95 border border-violet-500/30 shadow-2xl shadow-violet-950/50 text-white">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Loader2 className="w-4 h-4 animate-spin text-violet-400 shrink-0" />
                <span className="text-sm font-bold tracking-tight tabular-nums truncate">
                  {formatModerationProgressLabel(checkingPercent)}
                </span>
              </div>
              <span className="text-xs font-extrabold text-fuchsia-300 tabular-nums shrink-0">
                {checkingPercent}%
              </span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] transition-all duration-200 ease-out"
                style={{ width: `${checkingPercent}%` }}
              />
            </div>
            {checkingStageLabel && (
              <span className="text-[11px] font-medium text-zinc-400 text-center">
                {checkingStageLabel}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Fallback 7-Second Floating Bottom Rejection Toast for non-Create screens (Profile/Chat/Avatar) */}
      {rejectionToast && (
        <div
          key={rejectionToast.id}
          dir="rtl"
          role="alert"
          aria-live="assertive"
          className="fixed bottom-6 left-4 right-4 max-w-md mx-auto z-[999999] pointer-events-auto animate-moderation-toast-in"
        >
          <div
            className={`relative bg-[#1a0f14]/95 backdrop-blur-xl border shadow-2xl rounded-2xl overflow-hidden ${
              isErrorKind
                ? 'border-amber-500/45 shadow-amber-950/60'
                : 'border-rose-500/45 shadow-rose-950/70'
            }`}
          >
            <div
              className={`pointer-events-none absolute -top-10 right-4 w-28 h-20 rounded-full blur-2xl ${
                isErrorKind ? 'bg-amber-500/20' : 'bg-rose-500/25'
              }`}
              aria-hidden="true"
            />

            <div className="relative z-10 flex items-start gap-3 px-4 py-3.5">
              <div
                className={`w-10 h-10 rounded-xl shrink-0 flex items-center justify-center border shadow-lg text-lg leading-none ${
                  isErrorKind
                    ? 'bg-amber-500/18 border-amber-400/35 shadow-amber-500/20'
                    : 'bg-rose-500/20 border-rose-400/40 shadow-rose-500/25'
                }`}
                aria-hidden="true"
              >
                <span className="drop-shadow-[0_0_8px_rgba(244,63,94,0.75)]">🛡️</span>
              </div>

              <div className="flex-1 min-w-0 text-right pt-0.5">
                <h4 className="text-[13.5px] font-extrabold text-white tracking-tight leading-snug">
                  {isErrorKind ? 'تعذر إتمام الفحص الأمني' : 'تم رفض المحتوى لحماية المجتمع'}
                </h4>
                <p
                  className={`mt-1 text-[12px] font-medium leading-relaxed break-words ${
                    isErrorKind ? 'text-amber-100/90' : 'text-rose-100/90'
                  }`}
                >
                  {rejectionToast.message}
                </p>
              </div>

              <button
                type="button"
                onClick={handleClose}
                aria-label="إغلاق التنبيه"
                className="w-7 h-7 rounded-full shrink-0 bg-white/5 hover:bg-white/15 text-zinc-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="w-full h-[3px] bg-white/10 overflow-hidden">
              <div
                key={rejectionToast.id}
                className={`h-full w-full animate-moderation-countdown ${
                  isErrorKind
                    ? 'bg-gradient-to-l from-amber-400 via-orange-400 to-amber-500'
                    : 'bg-gradient-to-l from-rose-400 via-rose-500 to-red-500'
                }`}
              />
            </div>
          </div>
        </div>
      )}
    </>,
    document.body
  );
};

export default ImageModerationWarningModal;

