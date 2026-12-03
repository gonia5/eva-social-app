import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useEva } from '../context/EvaContext';
import { ToastMessage } from '../types';
import { CheckCircle2, AlertCircle, Info, AlertTriangle } from 'lucide-react';

const DECORATIVE_EMOJI_REGEX =
  /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F\u200D]/gu;

function cleanToastCopy(raw: string): string {
  return raw
    .replace(DECORATIVE_EMOJI_REGEX, '')
    .replace(/[!！]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function isSuppressedToast(t: ToastMessage): boolean {
  const lowerTitle = t.title.toLowerCase();
  const lowerDesc = (t.description || '').toLowerCase();

  const isFollowToast =
    lowerTitle.includes('تابع') ||
    lowerTitle.includes('follow') ||
    lowerDesc.includes('تابع') ||
    lowerDesc.includes('follow');

  const isXPToast =
    lowerTitle.includes('xp') ||
    lowerTitle.includes('مكافأة خبرة') ||
    lowerTitle.includes('مستوى') ||
    lowerDesc.includes('xp') ||
    lowerDesc.includes('مستوى');

  const isNewMessageToast =
    lowerTitle.includes('رسالة جديدة') ||
    t.actionLabel === 'فتح المحادثة';

  return isFollowToast || isXPToast || isNewMessageToast;
}

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useEva();

  const visibleCandidates = toasts.filter((t) => !isSuppressedToast(t));
  const activeToast: ToastMessage | null =
    visibleCandidates.length > 0
      ? visibleCandidates[visibleCandidates.length - 1]
      : null;

  const [renderedToast, setRenderedToast] = useState<ToastMessage | null>(activeToast);
  const [isVisible, setIsVisible] = useState<boolean>(false);
  const [dragOffsetY, setDragOffsetY] = useState<number>(0);

  const exitTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const pointerStartYRef = useRef<number | null>(null);
  const didSwipeDismissRef = useRef<boolean>(false);

  const clearMotionTimers = useCallback(() => {
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  useEffect(() => {
    clearMotionTimers();

    if (activeToast) {
      setDragOffsetY(0);
      didSwipeDismissRef.current = false;
      setRenderedToast(activeToast);
      setIsVisible(false);
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = window.requestAnimationFrame(() => {
          setIsVisible(true);
        });
      });
    } else if (renderedToast) {
      setIsVisible(false);
      exitTimerRef.current = window.setTimeout(() => {
        setRenderedToast(null);
        setDragOffsetY(0);
      }, 220);
    }

    return () => {
      clearMotionTimers();
    };
  }, [activeToast?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleDismissNow = useCallback(
    (toastToDismiss: ToastMessage) => {
      clearMotionTimers();
      setIsVisible(false);
      exitTimerRef.current = window.setTimeout(() => {
        setRenderedToast(null);
        setDragOffsetY(0);
        dismissToast(toastToDismiss.id);
      }, 200);
    },
    [clearMotionTimers, dismissToast]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    pointerStartYRef.current = e.clientY;
    didSwipeDismissRef.current = false;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerStartYRef.current === null) return;
    const deltaY = e.clientY - pointerStartYRef.current;
    if (deltaY > 0) {
      setDragOffsetY(Math.min(44, deltaY));
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerStartYRef.current === null || !renderedToast) {
      pointerStartYRef.current = null;
      setDragOffsetY(0);
      return;
    }
    const deltaY = e.clientY - pointerStartYRef.current;
    pointerStartYRef.current = null;

    if (deltaY >= 16) {
      didSwipeDismissRef.current = true;
      handleDismissNow(renderedToast);
    } else {
      setDragOffsetY(0);
    }
  };

  if (!renderedToast) return null;

  const isSuccess = renderedToast.type === 'success';
  const isError = renderedToast.type === 'error';
  const isWarning = renderedToast.type === 'warning';
  const cleanTitle = cleanToastCopy(renderedToast.title) || renderedToast.title;

  const dragOpacity =
    dragOffsetY > 0 ? Math.max(0.2, 1 - dragOffsetY / 44) : undefined;

  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="fixed bottom-[86px] left-1/2 -translate-x-1/2 z-[110] pointer-events-none flex justify-center w-max max-w-[88vw]"
    >
      <div
        key={renderedToast.id}
        dir="rtl"
        role="status"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        onClick={() => {
          if (didSwipeDismissRef.current) {
            didSwipeDismissRef.current = false;
            return;
          }
          if (renderedToast.onClick) {
            renderedToast.onClick();
          }
          handleDismissNow(renderedToast);
        }}
        style={{
          transform:
            dragOffsetY > 0
              ? `translateY(${dragOffsetY}px) scale(${Math.max(0.94, 1 - dragOffsetY * 0.0012)})`
              : undefined,
          opacity: dragOpacity,
        }}
        className={`w-fit max-w-[88vw] px-4 py-2.5 rounded-full pointer-events-auto bg-[#14131B]/92 backdrop-blur-xl border border-white/[0.12] shadow-[0_10px_28px_rgba(0,0,0,0.65)] flex items-center gap-2.5 select-none cursor-pointer touch-pan-x transition-all duration-[220ms] ease-out ${
          isVisible
            ? 'translate-y-0 opacity-100 scale-100'
            : 'translate-y-3 opacity-0 scale-95'
        }`}
      >
        {renderedToast.avatarUrl ? (
          <img
            src={renderedToast.avatarUrl}
            alt={cleanTitle}
            className="w-5 h-5 rounded-full object-cover border border-purple-400/40 shrink-0"
          />
        ) : isSuccess ? (
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
        ) : isError ? (
          <AlertCircle className="w-4 h-4 text-[#FF3B30] shrink-0" />
        ) : isWarning ? (
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
        ) : (
          <Info className="w-4 h-4 text-purple-400 shrink-0" />
        )}

        <span className="text-[13px] font-semibold text-white whitespace-nowrap truncate leading-snug">
          {cleanTitle}
        </span>

        {renderedToast.actionLabel && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (renderedToast.onClick) {
                renderedToast.onClick();
              }
              handleDismissNow(renderedToast);
            }}
            className="px-2.5 py-0.5 rounded-full bg-purple-500/25 hover:bg-purple-500/35 border border-purple-400/35 text-purple-200 text-[11.5px] font-bold shrink-0 active:scale-95 transition whitespace-nowrap cursor-pointer"
          >
            {renderedToast.actionLabel}
          </button>
        )}
      </div>
    </div>
  );
};
