import React, { useState } from 'react';
import { ShieldAlert, Ban, UserMinus, Check } from 'lucide-react';
import { getAvatarOrDefault, DEFAULT_USER_AVATAR_SVG } from '../lib/normalize';

export interface SafetyNotificationItemProps {
  username: string;
  avatarUrl?: string;
  timeAgo: string;
  isFollowing: boolean;
  isBlocked?: boolean;
  onBlock: () => void | Promise<void>;
  onUnfollow: () => void | Promise<void>;
  onOpenProfile?: () => void;
}

export const SafetyNotificationItem: React.FC<SafetyNotificationItemProps> = ({
  username,
  avatarUrl,
  timeAgo,
  isFollowing,
  isBlocked = false,
  onBlock,
  onUnfollow,
  onOpenProfile,
}) => {
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [localBlocked, setLocalBlocked] = useState(isBlocked);
  const [localUnfollowed, setLocalUnfollowed] = useState(false);
  const [busyAction, setBusyAction] = useState<'block' | 'unfollow' | null>(null);

  const cleanUsername = String(username || 'مستخدم').replace(/^@+/, '').trim() || 'مستخدم';
  const resolvedAvatar = !avatarFailed
    ? getAvatarOrDefault(avatarUrl, cleanUsername)
    : DEFAULT_USER_AVATAR_SVG;

  const effectivelyBlocked = isBlocked || localBlocked;
  const showUnfollowButton = isFollowing && !localUnfollowed && !effectivelyBlocked;

  const handleBlockClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (effectivelyBlocked || busyAction) return;
    setBusyAction('block');
    setLocalBlocked(true);
    setLocalUnfollowed(true);
    try {
      await onBlock();
    } catch {
      setLocalBlocked(false);
    } finally {
      setBusyAction(null);
    }
  };

  const handleUnfollowClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!showUnfollowButton || busyAction) return;
    setBusyAction('unfollow');
    setLocalUnfollowed(true);
    try {
      await onUnfollow();
    } catch {
      setLocalUnfollowed(false);
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="px-3.5 py-2">
      <div
        dir="rtl"
        className="flex items-start gap-3 p-3.5 rounded-2xl bg-[#160a0f] border border-rose-500/20 text-right shadow-sm"
      >
        {/* صورة الحساب المخالف مع شارة الدرع الأحمر */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenProfile?.();
          }}
          className="relative shrink-0 cursor-pointer active:scale-95 transition-transform focus:outline-none"
          aria-label={`ملف ${cleanUsername}`}
        >
          <img
            src={resolvedAvatar}
            alt={cleanUsername}
            referrerPolicy="no-referrer"
            onError={() => setAvatarFailed(true)}
            className="w-11 h-11 rounded-full object-cover ring-1 ring-rose-500/40 bg-zinc-900"
          />
          <span className="absolute -bottom-0.5 -left-0.5 w-5 h-5 rounded-full bg-rose-600 border-2 border-[#160a0f] flex items-center justify-center">
            <ShieldAlert className="w-3 h-3 text-white" />
          </span>
        </button>

        {/* محتوى التنبيه */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300">
              تنبيه أمان
            </span>
            <span className="text-[10.5px] text-zinc-500 whitespace-nowrap">{timeAgo}</span>
          </div>

          <p className="text-xs leading-relaxed text-zinc-200 mt-1.5">
            رصد نظام الحماية محاولات متكررة من{' '}
            <span className="font-semibold text-white" dir="ltr">
              @{cleanUsername}
            </span>{' '}
            لنشر محتوى غير لائق. يُرجى توخّي الحذر وعدم مشاركة صورك أو بياناتك الخاصة معه.
          </p>

          {/* أزرار التصرف السريع */}
          <div className="flex items-center flex-wrap gap-2 mt-2.5">
            {effectivelyBlocked ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-300/80 bg-rose-500/10 border border-rose-500/20 px-2.5 py-1 rounded-xl">
                <Check className="w-3 h-3" />
                <span>تم حظر الحساب</span>
              </span>
            ) : (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleBlockClick}
                className="flex items-center gap-1 text-[11px] font-medium text-rose-300 bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/25 px-2.5 py-1 rounded-xl active:scale-95 transition cursor-pointer disabled:opacity-50"
              >
                <Ban className="w-3 h-3" />
                <span>حظر الحساب</span>
              </button>
            )}

            {showUnfollowButton ? (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleUnfollowClick}
                className="flex items-center gap-1 text-[11px] font-medium text-zinc-300 bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] px-2.5 py-1 rounded-xl active:scale-95 transition cursor-pointer disabled:opacity-50"
              >
                <UserMinus className="w-3 h-3" />
                <span>إلغاء المتابعة</span>
              </button>
            ) : localUnfollowed && !effectivelyBlocked ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400 bg-white/[0.04] border border-white/[0.06] px-2.5 py-1 rounded-xl">
                <Check className="w-3 h-3" />
                <span>تم إلغاء المتابعة</span>
              </span>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
};

export default SafetyNotificationItem;
