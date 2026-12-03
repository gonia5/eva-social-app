import React, { useEffect, useRef, useState } from 'react';
import { Check, Moon, Sun } from 'lucide-react';
import { useEva } from '../context/EvaContext';

interface ThemeSelectionBottomSheetProps {
  open: boolean;
  currentTheme: 'light' | 'dark';
  onSelectTheme: (theme: 'dark' | 'light') => void;
  onDismiss: () => void;
}

export const ThemeSelectionBottomSheet: React.FC<ThemeSelectionBottomSheetProps> = ({
  open,
  currentTheme,
  onSelectTheme,
  onDismiss,
}) => {
  const { registerBackHandler } = useEva();
  const [rendered, setRendered] = useState(open);
  const [visible, setVisible] = useState(false);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const dragStartYRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const actionLockRef = useRef(false);

  useEffect(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }

    if (open) {
      actionLockRef.current = false;
      setDragOffsetY(0);
      setIsDragging(false);
      setRendered(true);
      const raf1 = requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setVisible(true);
        });
      });
      return () => cancelAnimationFrame(raf1);
    } else {
      setVisible(false);
      closeTimerRef.current = window.setTimeout(() => {
        setRendered(false);
        setDragOffsetY(0);
      }, 240);
      return () => {
        if (closeTimerRef.current !== null) {
          window.clearTimeout(closeTimerRef.current);
          closeTimerRef.current = null;
        }
      };
    }
  }, [open]);

  const handleCloseWithAction = (callback: () => void) => {
    if (actionLockRef.current) return;
    actionLockRef.current = true;
    setVisible(false);
    setDragOffsetY(0);
    setIsDragging(false);
    callback();
  };

  useEffect(() => {
    if (!open) return;
    const unregister = registerBackHandler(() => {
      handleCloseWithAction(onDismiss);
      return true;
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleCloseWithAction(onDismiss);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      unregister();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onDismiss, registerBackHandler]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragStartYRef.current = e.clientY;
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null) return;
    const delta = e.clientY - dragStartYRef.current;
    if (delta > 0) {
      setDragOffsetY(Math.min(delta, 180));
    } else {
      setDragOffsetY(0);
    }
  };

  const handlePointerUpOrCancel = () => {
    if (dragStartYRef.current === null) return;
    dragStartYRef.current = null;
    setIsDragging(false);
    if (dragOffsetY >= 72) {
      handleCloseWithAction(onDismiss);
    } else {
      setDragOffsetY(0);
    }
  };

  if (!rendered) return null;

  return (
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bisho-theme-sheet-title"
      className="fixed inset-0 z-[130] flex items-end justify-center"
    >
      {/* Dimmed frosted backdrop */}
      <button
        type="button"
        aria-label="إغلاق"
        onClick={() => handleCloseWithAction(onDismiss)}
        className={`fixed inset-0 bg-black/60 backdrop-blur-[4px] transition-opacity duration-200 ${
          visible ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Bottom Sheet Panel */}
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          transform: visible
            ? `translate3d(0, ${dragOffsetY}px, 0)`
            : 'translate3d(0, 100%, 0)',
          transition: isDragging
            ? 'none'
            : 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease',
        }}
        className={`relative z-10 w-full max-w-md rounded-t-3xl bg-white/95 dark:bg-[#121118]/95 backdrop-blur-2xl border-t border-x border-zinc-200/80 dark:border-white/[0.1] shadow-[0_-18px_48px_rgba(0,0,0,0.42)] px-5 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] ${
          visible ? 'opacity-100' : 'opacity-0'
        }`}
      >
        {/* Drag Handle Zone */}
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUpOrCancel}
          onPointerCancel={handlePointerUpOrCancel}
          className="w-full py-2 -mt-1 flex items-center justify-center touch-none cursor-grab active:cursor-grabbing"
        >
          <div className="w-10 h-1 rounded-full bg-zinc-300 dark:bg-white/20" />
        </div>

        {/* Title & Subtitle */}
        <div className="text-center mt-1 mb-5">
          <h2
            id="bisho-theme-sheet-title"
            className="text-[18px] font-extrabold text-[#09090B] dark:text-white tracking-tight"
          >
            اختر مظهر التطبيق
          </h2>
          <p className="text-[12.5px] font-medium text-zinc-500 dark:text-zinc-400 mt-1">
            يمكنك تغيير هذا الاختيار لاحقاً من الإعدادات.
          </p>
        </div>

        {/* Two Side-by-Side Theme Cards */}
        <div className="grid grid-cols-2 gap-3">
          {/* Dark Mode Option */}
          <button
            type="button"
            onClick={() => handleCloseWithAction(() => onSelectTheme('dark'))}
            className={`group relative flex flex-col text-right rounded-2xl p-3 bg-[#0B0B10] border transition-all duration-150 active:scale-[0.98] cursor-pointer focus:outline-none ${
              currentTheme === 'dark'
                ? 'border-[#C026D3]/85 ring-2 ring-[#C026D3]/25 shadow-[0_8px_24px_rgba(192,38,211,0.22)]'
                : 'border-white/[0.14] hover:border-white/30'
            }`}
          >
            {/* Active check indicator */}
            <div className="flex items-center justify-between w-full mb-2.5">
              <span className="w-7 h-7 rounded-xl bg-purple-500/15 border border-purple-400/25 flex items-center justify-center text-purple-300">
                <Moon className="w-3.5 h-3.5" strokeWidth={2.2} />
              </span>
              {currentTheme === 'dark' ? (
                <span className="w-5 h-5 rounded-full bg-gradient-to-tr from-[#9333EA] to-[#C026D3] text-white flex items-center justify-center shadow-sm">
                  <Check className="w-3 h-3" strokeWidth={3} />
                </span>
              ) : (
                <span className="w-5 h-5 rounded-full border border-white/20" />
              )}
            </div>

            {/* Mini Dark UI Preview */}
            <div className="w-full rounded-xl bg-[#15141E] border border-white/[0.08] p-2.5 space-y-2 mb-3">
              <div className="flex items-center gap-1.5">
                <span className="w-3.5 h-3.5 rounded-full bg-gradient-to-tr from-[#9333EA] to-[#C026D3]" />
                <span className="h-2 w-12 rounded-full bg-white/20" />
              </div>
              <div className="h-7 w-full rounded-lg bg-white/[0.06] border border-white/[0.05]" />
              <div className="flex items-center gap-1.5">
                <span className="h-1.5 w-8 rounded-full bg-purple-400/50" />
                <span className="h-1.5 w-5 rounded-full bg-white/15" />
              </div>
            </div>

            <span className="text-[14px] font-bold text-white leading-tight">
              الوضع الداكن
            </span>
          </button>

          {/* Light Mode Option */}
          <button
            type="button"
            onClick={() => handleCloseWithAction(() => onSelectTheme('light'))}
            className={`group relative flex flex-col text-right rounded-2xl p-3 bg-[#F6F6FA] border transition-all duration-150 active:scale-[0.98] cursor-pointer focus:outline-none ${
              currentTheme === 'light'
                ? 'border-[#A855F7]/85 ring-2 ring-[#A855F7]/20 shadow-[0_8px_24px_rgba(168,85,247,0.16)]'
                : 'border-zinc-200 hover:border-zinc-300'
            }`}
          >
            {/* Active check indicator */}
            <div className="flex items-center justify-between w-full mb-2.5">
              <span className="w-7 h-7 rounded-xl bg-amber-500/12 border border-amber-500/25 flex items-center justify-center text-amber-500">
                <Sun className="w-3.5 h-3.5" strokeWidth={2.2} />
              </span>
              {currentTheme === 'light' ? (
                <span className="w-5 h-5 rounded-full bg-gradient-to-tr from-[#9333EA] to-[#C026D3] text-white flex items-center justify-center shadow-sm">
                  <Check className="w-3 h-3" strokeWidth={3} />
                </span>
              ) : (
                <span className="w-5 h-5 rounded-full border border-zinc-300" />
              )}
            </div>

            {/* Mini Light UI Preview */}
            <div className="w-full rounded-xl bg-white border border-zinc-200/90 p-2.5 space-y-2 mb-3 shadow-xs">
              <div className="flex items-center gap-1.5">
                <span className="w-3.5 h-3.5 rounded-full bg-gradient-to-tr from-[#9333EA] to-[#C026D3]" />
                <span className="h-2 w-12 rounded-full bg-zinc-200" />
              </div>
              <div className="h-7 w-full rounded-lg bg-zinc-100 border border-zinc-200/70" />
              <div className="flex items-center gap-1.5">
                <span className="h-1.5 w-8 rounded-full bg-purple-500/45" />
                <span className="h-1.5 w-5 rounded-full bg-zinc-200" />
              </div>
            </div>

            <span className="text-[14px] font-bold text-[#09090B] leading-tight">
              الوضع المشرق
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
