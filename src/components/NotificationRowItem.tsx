import React, { useState } from 'react';
import { Bell, Heart, MessageCircle, UserPlus, Send, Film, Sparkles } from 'lucide-react';
import { UsernameHandle } from './UsernameHandle';
import { sanitizeAvatarUrl } from '../lib/normalize';

export type NotificationFilterTab = 'all' | 'like' | 'comment' | 'follow';
export type NotificationKind = 'like' | 'comment' | 'follow' | 'message' | 'story' | 'safety_warning';

export interface NormalizedNotificationItem {
  id: string;
  actorId: string;
  actorUsername: string;
  actorAvatar: string;
  type: NotificationKind;
  actionText: string;
  snippet?: string;
  targetId?: string;
  targetType?: 'reel' | 'post' | 'story';
  thumbnailUrl?: string;
  isRead: boolean;
  createdAt: string;
}

export const NOTIFICATION_FILTER_TABS: ReadonlyArray<{ id: NotificationFilterTab; label: string }> = [
  { id: 'all', label: 'الكل' },
  { id: 'like', label: 'الإعجابات' },
  { id: 'comment', label: 'التعليقات' },
  { id: 'follow', label: 'المتابعات' },
];

const ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

const toArabicDigits = (value: number): string =>
  String(Math.max(0, Math.floor(value))).replace(/\d/g, (d) => ARABIC_DIGITS[Number(d)] ?? d);

export const formatCompactArabicTimeAgo = (dateStr: string): string => {
  try {
    const ts = new Date(dateStr).getTime();
    if (Number.isNaN(ts)) return 'منذ قليل';
    const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (diffSec < 60) return 'منذ قليل';
    if (diffSec < 3600) return `منذ ${toArabicDigits(Math.floor(diffSec / 60))} د`;
    if (diffSec < 86400) return `منذ ${toArabicDigits(Math.floor(diffSec / 3600))} س`;
    const days = Math.floor(diffSec / 86400);
    if (days < 7) return `منذ ${toArabicDigits(days)} ي`;
    const weeks = Math.floor(days / 7);
    if (weeks < 5) return `منذ ${toArabicDigits(weeks)} أ`;
    const months = Math.max(1, Math.floor(days / 30));
    return `منذ ${toArabicDigits(months)} ش`;
  } catch {
    return 'منذ قليل';
  }
};

export interface NotificationTimeGroup {
  key: 'today' | 'week' | 'earlier';
  label: string;
  items: NormalizedNotificationItem[];
}

export const groupNotificationsByTime = (
  items: NormalizedNotificationItem[]
): NotificationTimeGroup[] => {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const weekCutoff = startOfToday - 6 * 24 * 60 * 60 * 1000;

  const today: NormalizedNotificationItem[] = [];
  const week: NormalizedNotificationItem[] = [];
  const earlier: NormalizedNotificationItem[] = [];

  const seenIds = new Set<string>();
  for (const item of items) {
    const idKey = String(item?.id || '').trim();
    if (!idKey || seenIds.has(idKey)) continue;
    seenIds.add(idKey);
    const ts = new Date(item.createdAt).getTime();
    if (Number.isNaN(ts) || ts >= startOfToday) {
      today.push(item);
    } else if (ts >= weekCutoff) {
      week.push(item);
    } else {
      earlier.push(item);
    }
  }

  const groups: NotificationTimeGroup[] = [];
  if (today.length > 0) groups.push({ key: 'today', label: 'اليوم', items: today });
  if (week.length > 0) groups.push({ key: 'week', label: 'هذا الأسبوع', items: week });
  if (earlier.length > 0) groups.push({ key: 'earlier', label: 'سابقاً', items: earlier });
  return groups;
};

export const normalizeNotificationType = (rawType: unknown): NotificationKind => {
  const t = String(rawType || '').toLowerCase();
  if (t === 'safety_warning' || t.includes('safety')) return 'safety_warning';
  if (t.includes('story')) return 'story';
  if (t.includes('comment') || t.includes('mention') || t.includes('reply')) return 'comment';
  if (t.includes('follow')) return 'follow';
  if (t.includes('message') || t.includes('dm')) return 'message';
  return 'like';
};

export const getConciseActionText = (type: NotificationKind, isPostTarget = false): string => {
  switch (type) {
    case 'safety_warning':
      return 'تنبيه أمان';
    case 'story':
      return 'نشر قصة جديدة ✨';
    case 'like':
      return isPostTarget ? 'أعجب بمنشورك' : 'أعجب بمقطعك';
    case 'comment':
      return isPostTarget ? 'علّق على منشورك' : 'علّق على مقطعك';
    case 'follow':
      return 'بدأ بمتابعتك';
    case 'message':
      return 'أرسل لك رسالة';
    default:
      return 'تفاعل معك';
  }
};

const UUID_OR_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const extractCleanSnippet = (
  rawContent: unknown,
  targetId?: string,
  actionText?: string
): string | undefined => {
  const text = String(rawContent || '').trim();
  if (!text) return undefined;
  if (targetId && text === targetId) return undefined;
  if (actionText && text === actionText) return undefined;
  if (UUID_OR_ID_PATTERN.test(text)) return undefined;
  if (/^https?:\/\//i.test(text) || /^data:/i.test(text)) return undefined;
  return text;
};

const AVATAR_GRADIENTS = [
  'from-violet-600 to-indigo-700',
  'from-fuchsia-600 to-purple-700',
  'from-sky-500 to-indigo-600',
  'from-rose-500 to-pink-600',
  'from-emerald-500 to-teal-600',
  'from-amber-500 to-orange-600',
];

const getGradientForKey = (key: string): string => {
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash << 5) - hash + key.charCodeAt(i);
    hash |= 0;
  }
  return AVATAR_GRADIENTS[Math.abs(hash) % AVATAR_GRADIENTS.length];
};

const getInitial = (name: string): string => {
  const clean = String(name || '').replace(/^@+/, '').trim();
  if (!clean) return 'E';
  const chars = Array.from(clean);
  return (chars[0] || 'E').toUpperCase();
};

interface NotificationRowItemProps {
  item: NormalizedNotificationItem;
  currentUserId?: string;
  isFollowing: boolean;
  onSelect: (item: NormalizedNotificationItem) => void;
  onOpenProfile: (actorId: string) => void;
  onToggleFollow: (actorId: string) => void;
}

const NotificationRowItemComponent: React.FC<NotificationRowItemProps> = ({
  item,
  currentUserId,
  isFollowing,
  onSelect,
  onOpenProfile,
  onToggleFollow,
}) => {
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [thumbFailed, setThumbFailed] = useState(false);

  const cleanAvatar = sanitizeAvatarUrl(item.actorAvatar);
  const showFollowAction =
    item.type === 'follow' &&
    Boolean(item.actorId) &&
    item.actorId !== 'undefined' &&
    item.actorId !== 'null' &&
    item.actorId !== currentUserId;

  const isStory = item.type === 'story';

  const badgeConfig =
    item.type === 'story'
      ? {
          bg: 'bg-gradient-to-tr from-violet-500 to-fuchsia-500',
          icon: <Sparkles className="w-2.5 h-2.5 text-white" strokeWidth={2.4} />,
        }
      : item.type === 'like'
      ? { bg: 'bg-rose-500', icon: <Heart className="w-2.5 h-2.5 fill-white text-white" /> }
      : item.type === 'comment'
      ? { bg: 'bg-sky-500', icon: <MessageCircle className="w-2.5 h-2.5 fill-white text-white" /> }
      : item.type === 'follow'
      ? { bg: 'bg-violet-500', icon: <UserPlus className="w-2.5 h-2.5 text-white" strokeWidth={2.4} /> }
      : { bg: 'bg-fuchsia-500', icon: <Send className="w-2.5 h-2.5 text-white" /> };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(item)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(item);
        }
      }}
      className={`group relative px-4 py-3 flex items-center justify-between gap-3 cursor-pointer transition-colors duration-150 focus-visible:outline-none focus-visible:bg-zinc-100 dark:focus-visible:bg-white/[0.06] [content-visibility:auto] [contain-intrinsic-size:auto_72px] ${
        !item.isRead
          ? 'bg-purple-50/80 hover:bg-purple-100/60 dark:bg-violet-500/[0.06] dark:hover:bg-violet-500/[0.10]'
          : 'bg-transparent hover:bg-zinc-50 dark:hover:bg-white/[0.04]'
      }`}
    >
      {/* Start (Right in RTL): Unread Dot + Avatar + Mini Action Badge + Text */}
      <div className="flex items-center gap-3 min-w-0 flex-1">
        {/* Avatar + Floating Action Type Badge */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (isStory) {
              onSelect(item);
            } else if (item.actorId && item.actorId !== 'undefined' && item.actorId !== 'null') {
              onOpenProfile(item.actorId);
            }
          }}
          className="relative w-11 h-11 shrink-0 rounded-full cursor-pointer active:scale-95 transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
          aria-label={isStory ? `عرض قصة ${item.actorUsername}` : `عرض ملف ${item.actorUsername}`}
        >
          <div
            className={
              isStory
                ? item.isRead
                  ? 'w-11 h-11 rounded-full p-[2px] bg-zinc-300 dark:bg-zinc-700'
                  : 'w-11 h-11 rounded-full p-[2px] bg-gradient-to-tr from-[#7C3AED] via-[#C026D3] to-[#F472B6]'
                : 'w-11 h-11 rounded-full'
            }
          >
            <div
              className={`w-full h-full rounded-full overflow-hidden flex items-center justify-center bg-zinc-100 dark:bg-zinc-900 ${
                isStory ? 'p-[2px] bg-white dark:bg-[#000000]' : 'border border-zinc-200 dark:border-white/10'
              }`}
            >
              <div className="w-full h-full rounded-full overflow-hidden flex items-center justify-center">
                {cleanAvatar && !avatarFailed ? (
                  <img
                    src={cleanAvatar}
                    alt={item.actorUsername}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div
                    className={`w-full h-full bg-gradient-to-br ${getGradientForKey(
                      item.actorId || item.actorUsername
                    )} flex items-center justify-center text-white text-sm font-bold`}
                  >
                    {getInitial(item.actorUsername)}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Floating mini circular action badge */}
          <span
            className={`absolute -bottom-0.5 -end-0.5 w-[19px] h-[19px] rounded-full ${badgeConfig.bg} flex items-center justify-center ring-2 ring-white dark:ring-[#0a0a0c] shadow-sm`}
            aria-hidden="true"
          >
            {badgeConfig.icon}
          </span>
        </button>

        {/* Middle: @username + concise action + relative time */}
        <div className="min-w-0 flex-1 text-start">
          <p className="text-[13.5px] leading-snug text-zinc-700 dark:text-zinc-300 break-words">
            <UsernameHandle
              value={item.actorUsername}
              fallback="eva_user"
              variant="compact"
              onClick={(e) => {
                e.stopPropagation();
                if (item.actorId && item.actorId !== 'undefined' && item.actorId !== 'null') {
                  onOpenProfile(item.actorId);
                }
              }}
              className="text-[13.5px] font-semibold text-[#09090B] dark:text-white hover:text-purple-600 dark:hover:text-violet-300 transition-colors me-1.5"
            />
            <span>{item.actionText}</span>
            <span className="text-xs text-zinc-500 ms-1.5 whitespace-nowrap">
              {formatCompactArabicTimeAgo(item.createdAt)}
            </span>
          </p>

          {item.snippet && (
            <p className="text-xs text-zinc-500 dark:text-zinc-400 line-clamp-1 mt-0.5">{item.snippet}</p>
          )}
        </div>
      </div>

      {/* End (Left in RTL): Unread dot + Follow Button or Media Thumbnail */}
      <div className="flex items-center gap-2.5 shrink-0">
        {!item.isRead && (
          <span
            className="w-2 h-2 rounded-full bg-violet-400 shrink-0"
            aria-label="غير مقروء"
          />
        )}

        {showFollowAction ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFollow(item.actorId);
            }}
            className={`min-h-[34px] px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-[transform,background-color,filter] duration-150 ${
              isFollowing
                ? 'bg-[#F4F4F8] text-[#09090B] border border-zinc-200 hover:bg-zinc-200/80 dark:bg-white/[0.07] dark:text-zinc-200 dark:border-white/10 dark:hover:bg-white/[0.12]'
                : 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow-sm shadow-violet-500/20 hover:brightness-110'
            }`}
          >
            {isFollowing ? 'متابَع' : 'متابعة'}
          </button>
        ) : item.thumbnailUrl ? (
          <div
            className={
              isStory
                ? 'w-10 h-12 rounded-lg overflow-hidden border border-violet-500/40 bg-zinc-100 dark:bg-zinc-900 shrink-0 flex items-center justify-center shadow-sm shadow-violet-500/15'
                : 'w-11 h-11 rounded-xl overflow-hidden border border-zinc-200 dark:border-white/10 bg-zinc-100 dark:bg-zinc-900 shrink-0 flex items-center justify-center'
            }
          >
            {!thumbFailed ? (
              <img
                src={item.thumbnailUrl}
                alt={isStory ? 'معاينة القصة' : 'معاينة المنشور'}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                onError={() => setThumbFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : isStory ? (
              <Sparkles className="w-4 h-4 text-violet-400" />
            ) : (
              <Film className="w-4 h-4 text-zinc-500" />
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
};

export const NotificationRowItem = React.memo(NotificationRowItemComponent);
NotificationRowItem.displayName = 'NotificationRowItem';

interface NotificationsEmptyStateProps {
  activeFilter: NotificationFilterTab;
}

export const NotificationsEmptyState: React.FC<NotificationsEmptyStateProps> = React.memo(
  ({ activeFilter }) => {
    const headline =
      activeFilter === 'all' ? 'كل شيء هادئ هنا' : 'لا توجد إشعارات حالياً';
    const description =
      activeFilter === 'like'
        ? 'ستظهر إعجابات الآخرين بمقاطعك ومنشوراتك هنا'
        : activeFilter === 'comment'
        ? 'ستظهر التعليقات والردود الجديدة هنا فور وصولها'
        : activeFilter === 'follow'
        ? 'سيظهر المتابعون الجدد لحسابك هنا'
        : 'ستظهر تفاعلاتك الجديدة هنا فور حدوثها';

    return (
      <div className="flex flex-col items-center justify-center py-20 px-6 text-center select-none">
        <div className="relative mb-5 flex items-center justify-center">
          <div
            className="absolute -inset-6 rounded-full bg-violet-600/15 blur-2xl pointer-events-none"
            aria-hidden="true"
          />
          <div className="relative w-16 h-16 rounded-2xl bg-[#F4F4F8] dark:bg-gradient-to-b dark:from-white/[0.08] dark:to-white/[0.02] border border-zinc-200/80 dark:border-white/10 flex items-center justify-center shadow-md dark:shadow-lg dark:shadow-black/40">
            <Bell className="w-7 h-7 text-purple-600 dark:text-violet-300/90" strokeWidth={1.75} />
          </div>
        </div>
        <h3 className="text-[15px] font-semibold text-[#09090B] dark:text-white tracking-tight">{headline}</h3>
        <p className="text-xs text-zinc-500 mt-1.5 max-w-[260px] leading-relaxed">
          {description}
        </p>
      </div>
    );
  }
);

NotificationsEmptyState.displayName = 'NotificationsEmptyState';
