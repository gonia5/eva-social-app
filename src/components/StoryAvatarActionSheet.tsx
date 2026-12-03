import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, User } from 'lucide-react';
import { AnimatedSheet } from './MotionPrimitives';
import { DEFAULT_USER_AVATAR_SVG, getAvatarOrDefault } from '../lib/normalize';

const MUTED_STORIES_EVENT = 'bisho_muted_stories_changed';

export interface StoryActionTarget {
  userId: string;
  displayName: string;
  username: string;
  avatar: string;
}

function getMutedStorageKey(currentUserId?: string | null): string | null {
  const cleanId = String(currentUserId || '').trim();
  if (!cleanId) return null;
  return `bisho_muted_stories_${cleanId}`;
}

export function readMutedStoryUserIds(currentUserId?: string | null): Set<string> {
  const key = getMutedStorageKey(currentUserId);
  if (!key) return new Set();
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(
      parsed
        .map((id) => String(id || '').trim().toLowerCase())
        .filter(Boolean)
    );
  } catch {
    return new Set();
  }
}

export function useMutedStoryUserIds(currentUserId?: string | null) {
  const [mutedStoryUserIds, setMutedStoryUserIds] = useState<Set<string>>(() =>
    readMutedStoryUserIds(currentUserId)
  );

  // Sync whenever logged-in user changes or another component toggles mute state
  useEffect(() => {
    setMutedStoryUserIds(readMutedStoryUserIds(currentUserId));

    const handleSync = (event: Event) => {
      const detail = (event as CustomEvent<{ ownerId?: string }>).detail;
      const cleanCurrent = String(currentUserId || '').trim();
      if (!detail?.ownerId || detail.ownerId === cleanCurrent) {
        setMutedStoryUserIds(readMutedStoryUserIds(currentUserId));
      }
    };

    const handleStorage = (event: StorageEvent) => {
      const key = getMutedStorageKey(currentUserId);
      if (key && event.key === key) {
        setMutedStoryUserIds(readMutedStoryUserIds(currentUserId));
      }
    };

    window.addEventListener(MUTED_STORIES_EVENT, handleSync);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(MUTED_STORIES_EVENT, handleSync);
      window.removeEventListener('storage', handleStorage);
    };
  }, [currentUserId]);

  const isStoryUserMuted = useCallback(
    (targetUserId?: string | null): boolean => {
      const norm = String(targetUserId || '').trim().toLowerCase();
      if (!norm) return false;
      return mutedStoryUserIds.has(norm);
    },
    [mutedStoryUserIds]
  );

  const toggleMuteStoryUser = useCallback(
    (targetUserId?: string | null): boolean => {
      const norm = String(targetUserId || '').trim().toLowerCase();
      if (!norm) return false;

      const currentSet = readMutedStoryUserIds(currentUserId);
      const nextSet = new Set(currentSet);
      let nowMuted = false;

      if (nextSet.has(norm)) {
        nextSet.delete(norm);
        nowMuted = false;
      } else {
        nextSet.add(norm);
        nowMuted = true;
      }

      setMutedStoryUserIds(nextSet);

      const key = getMutedStorageKey(currentUserId);
      if (key) {
        try {
          localStorage.setItem(key, JSON.stringify(Array.from(nextSet)));
          window.dispatchEvent(
            new CustomEvent(MUTED_STORIES_EVENT, {
              detail: { ownerId: String(currentUserId || '').trim() },
            })
          );
        } catch {}
      }

      return nowMuted;
    },
    [currentUserId]
  );

  return {
    mutedStoryUserIds,
    isStoryUserMuted,
    toggleMuteStoryUser,
  };
}

interface UseLongPressStoryOptions {
  delayMs?: number;
  moveThresholdPx?: number;
  onLongPress: () => void;
  onClick: () => void;
}

export function useStoryLongPress({
  delayMs = 450,
  moveThresholdPx = 10,
  onLongPress,
  onClick,
}: UseLongPressStoryOptions) {
  const timerRef = useRef<number | null>(null);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const longPressFiredRef = useRef(false);
  const onLongPressRef = useRef(onLongPress);
  const onClickRef = useRef(onClick);

  onLongPressRef.current = onLongPress;
  onClickRef.current = onClick;

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    startPosRef.current = null;
  }, []);

  useEffect(() => clearTimer, [clearTimer]);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      // Ignore secondary mouse buttons (e.g. right-click)
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      clearTimer();
      longPressFiredRef.current = false;
      startPosRef.current = { x: e.clientX, y: e.clientY };

      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        startPosRef.current = null;
        longPressFiredRef.current = true;
        try {
          navigator.vibrate?.(15);
        } catch {}
        onLongPressRef.current();
      }, delayMs);
    },
    [clearTimer, delayMs]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (!startPosRef.current || timerRef.current === null) return;
      const dx = e.clientX - startPosRef.current.x;
      const dy = e.clientY - startPosRef.current.y;
      if (Math.hypot(dx, dy) > moveThresholdPx) {
        clearTimer();
      }
    },
    [clearTimer, moveThresholdPx]
  );

  const handlePointerEnd = useCallback(() => {
    clearTimer();
  }, [clearTimer]);

  const handleContextMenu = useCallback((e: React.MouseEvent<HTMLElement>) => {
    e.preventDefault();
  }, []);

  const handleClick = useCallback((e: React.MouseEvent<HTMLElement>) => {
    if (longPressFiredRef.current) {
      e.preventDefault();
      e.stopPropagation();
      longPressFiredRef.current = false;
      return;
    }
    onClickRef.current();
  }, []);

  return {
    onPointerDown: handlePointerDown,
    onPointerMove: handlePointerMove,
    onPointerUp: handlePointerEnd,
    onPointerCancel: handlePointerEnd,
    onPointerLeave: handlePointerEnd,
    onContextMenu: handleContextMenu,
    onClick: handleClick,
  };
}

interface StoryAvatarActionSheetProps {
  target: StoryActionTarget | null;
  isMuted: boolean;
  onClose: () => void;
  onVisitProfile: (target: StoryActionTarget) => void;
  onToggleMute: (target: StoryActionTarget) => void;
  registerBackHandler?: (handler: () => boolean) => () => void;
}

export const StoryAvatarActionSheet: React.FC<StoryAvatarActionSheetProps> = ({
  target,
  isMuted,
  onClose,
  onVisitProfile,
  onToggleMute,
  registerBackHandler,
}) => {
  const isOpen = Boolean(target);
  const lastTargetRef = useRef<StoryActionTarget | null>(null);
  if (target) {
    lastTargetRef.current = target;
  }
  const activeTarget = target || lastTargetRef.current;

  useEffect(() => {
    if (!isOpen || !registerBackHandler) return;
    return registerBackHandler(() => {
      onClose();
      return true;
    });
  }, [isOpen, registerBackHandler, onClose]);

  const cleanHandle = String(activeTarget?.username || '')
    .replace(/^@+/, '')
    .trim();
  const displayName = String(activeTarget?.displayName || cleanHandle || 'مستخدم').trim();
  const avatarSrc = getAvatarOrDefault(
    activeTarget?.avatar,
    displayName,
    activeTarget?.userId
  );

  return (
    <AnimatedSheet
      isOpen={isOpen}
      onClose={onClose}
      zIndexClass="z-[120]"
      dir="rtl"
      ariaLabel="خيارات القصة"
      panelClassName="rounded-t-[28px] px-4 pt-2.5 pb-[max(18px,env(safe-area-inset-bottom))] bg-white dark:bg-[#0B0B0F] border-t border-zinc-200 dark:border-white/[0.08] shadow-2xl"
    >
      {/* Slim Drag Handle */}
      <div className="w-10 h-1 rounded-full bg-zinc-300 dark:bg-white/15 mx-auto mb-3.5" />

      {/* Compact User Identity Header */}
      {activeTarget && (
        <div className="px-2 pb-3.5 mb-2 border-b border-zinc-200/80 dark:border-white/[0.06] flex items-center gap-3">
          <img
            src={avatarSrc}
            alt={displayName}
            referrerPolicy="no-referrer"
            draggable={false}
            onError={(e) => {
              if (e.currentTarget.src !== DEFAULT_USER_AVATAR_SVG) {
                e.currentTarget.src = DEFAULT_USER_AVATAR_SVG;
              }
            }}
            className="w-11 h-11 rounded-full object-cover ring-1 ring-black/10 dark:ring-white/10 shrink-0"
          />
          <div className="min-w-0 flex-1 text-right">
            <p className="text-[15px] font-bold text-[#09090B] dark:text-white truncate leading-snug">
              {displayName}
            </p>
            {cleanHandle && (
              <p
                dir="ltr"
                className="text-[12px] text-zinc-500 truncate text-right leading-snug mt-0.5"
              >
                @{cleanHandle}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Two Clean Action Rows */}
      <div className="space-y-1.5">
        {/* Row 1: Visit Profile */}
        <button
          type="button"
          onClick={() => {
            if (!activeTarget) return;
            onVisitProfile(activeTarget);
          }}
          className="w-full px-3.5 py-3 rounded-[16px] flex items-center gap-3.5 text-right active:scale-[0.98] transition-all hover:bg-zinc-100 dark:hover:bg-white/[0.05] cursor-pointer"
        >
          <div className="w-10 h-10 rounded-full bg-fuchsia-500/12 text-[#C026D3] dark:text-[#E879F9] flex items-center justify-center shrink-0">
            <User className="w-5 h-5 stroke-[2]" />
          </div>
          <div className="min-w-0 flex-1">
            <span className="block text-[14.5px] font-semibold text-[#09090B] dark:text-zinc-100 leading-snug">
              عرض الملف الشخصي
            </span>
            <span className="block text-[11.5px] text-zinc-500 mt-0.5 leading-snug">
              زيارة صفحة المستخدم ومنشوراته
            </span>
          </div>
        </button>

        {/* Row 2: Mute / Unmute Stories */}
        <button
          type="button"
          onClick={() => {
            if (!activeTarget) return;
            onToggleMute(activeTarget);
          }}
          className="w-full px-3.5 py-3 rounded-[16px] flex items-center gap-3.5 text-right active:scale-[0.98] transition-all hover:bg-zinc-100 dark:hover:bg-white/[0.05] cursor-pointer"
        >
          {isMuted ? (
            <>
              <div className="w-10 h-10 rounded-full bg-fuchsia-500/12 text-[#C026D3] dark:text-[#E879F9] flex items-center justify-center shrink-0">
                <Eye className="w-5 h-5 stroke-[2]" />
              </div>
              <div className="min-w-0 flex-1">
                <span className="block text-[14.5px] font-semibold text-[#09090B] dark:text-zinc-100 leading-snug">
                  إلغاء كتم القصص
                </span>
                <span className="block text-[11.5px] text-zinc-500 mt-0.5 leading-snug">
                  إعادة عرض قصص هذا المستخدم بشكل طبيعي
                </span>
              </div>
            </>
          ) : (
            <>
              <div className="w-10 h-10 rounded-full bg-rose-500/12 text-rose-500 dark:text-rose-400 flex items-center justify-center shrink-0">
                <EyeOff className="w-5 h-5 stroke-[2]" />
              </div>
              <div className="min-w-0 flex-1">
                <span className="block text-[14.5px] font-semibold text-rose-500 dark:text-rose-400 leading-snug">
                  كتم القصص
                </span>
                <span className="block text-[11.5px] text-zinc-500 mt-0.5 leading-snug">
                  إخفاء قصص هذا المستخدم من مقدمة الشريط
                </span>
              </div>
            </>
          )}
        </button>
      </div>
    </AnimatedSheet>
  );
};

export default StoryAvatarActionSheet;
