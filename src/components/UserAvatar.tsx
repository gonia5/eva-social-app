import React, { useState, useEffect, useMemo } from 'react';
import { ShieldCheck, Crown } from 'lucide-react';
import { useEva } from '../context/EvaContext';
import { LevelBadge } from './LevelBadge';
import { sanitizeAvatarUrl, DEFAULT_USER_AVATAR_SVG, generateLetterAvatarSvg } from '../lib/normalize';
import {
  getStoryRingClass,
  STORY_RING_CUTOUT_CLASS,
  areStoriesAllViewedLocal,
  useViewedStorySync,
} from '../lib/storyRing';

export { DEFAULT_USER_AVATAR_SVG };

interface UserAvatarProps {
  userId?: string;
  user?: any;
  name?: string;
  avatarUrl?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  level?: number;
  isVerified?: boolean;
  isVip?: boolean;
  isOnline?: boolean;
  role?: 'admin' | 'moderator' | 'user';
  hasStory?: boolean;
  isStoryViewed?: boolean;
  onClick?: () => void;
  className?: string;
  clickable?: boolean;
  hideLevelBadge?: boolean;
  children?: React.ReactNode;
}

const GRADIENT_PALETTES = [
  'from-violet-600 via-indigo-600 to-indigo-800 shadow-violet-950/40',
  'from-blue-600 via-cyan-600 to-teal-700 shadow-cyan-950/40',
  'from-pink-600 via-rose-600 to-red-700 shadow-rose-950/40',
  'from-emerald-600 via-teal-600 to-cyan-700 shadow-emerald-950/40',
  'from-amber-600 via-orange-600 to-rose-700 shadow-amber-950/40',
  'from-purple-600 via-fuchsia-600 to-pink-700 shadow-purple-950/40',
  'from-sky-500 via-blue-600 to-indigo-700 shadow-blue-950/40',
  'from-indigo-600 via-purple-600 to-violet-800 shadow-indigo-950/40',
];

const UserAvatarComponent: React.FC<UserAvatarProps> = ({
  userId,
  user,
  name,
  avatarUrl,
  size = 'md',
  level,
  isVerified,
  isVip,
  isOnline,
  role,
  hasStory: propHasStory,
  isStoryViewed: propIsStoryViewed,
  onClick,
  className = '',
  clickable = true,
  hideLevelBadge = false,
  children,
}) => {
  const {
    stories,
    allStories,
    hasActiveStory: contextHasActiveStory,
    getStoriesForUser,
    setActiveStory,
    openUserProfile,
    currentUser,
    isUserOnline,
  } = useEva();
  const [imgFailed, setImgFailed] = useState(false);

  const resolvedName = name || user?.username || user?.name || (userId ? `عضو ${userId.slice(0, 4)}` : 'إيفا');
  const resolvedUserId = userId || user?.id || '';
  const rawAvatarUrl = avatarUrl || user?.avatar_url || user?.avatar;
  const cleanAvatarUrl = sanitizeAvatarUrl(rawAvatarUrl);

  useEffect(() => {
    setImgFailed(false);
  }, [cleanAvatarUrl]);

  // Check for active story using smart multi-field matching (short-circuit when controlled by parent)
  const userStories = useMemo(() => {
    if (propHasStory !== undefined && onClick) return [];
    const target = user
      ? { ...user, id: resolvedUserId || user.id, username: user.username || resolvedName, name: user.name || resolvedName }
      : { id: resolvedUserId, username: resolvedName, name: resolvedName };
    if (!target.id && !target.username) return [];
    const combined = [...(allStories || []), ...(stories || [])];
    const uniqueMap = new Map<string, any>();
    for (const s of combined) {
      if (s && s.id && !uniqueMap.has(String(s.id))) {
        uniqueMap.set(String(s.id), s);
      }
    }
    const matched = getStoriesForUser(target, Array.from(uniqueMap.values()));
    return [...matched].sort((a: any, b: any) => {
      const aTs = new Date(a?.created_at || a?.createdAt || 0).getTime() || 0;
      const bTs = new Date(b?.created_at || b?.createdAt || 0).getTime() || 0;
      return aTs - bTs;
    });
  }, [propHasStory, onClick, allStories, stories, resolvedUserId, resolvedName, user, getStoriesForUser]);

  const viewedStoryVersion = useViewedStorySync();
  const isOwnUserAvatar =
    Boolean(currentUser?.id && resolvedUserId) &&
    String(currentUser?.id).trim().toLowerCase() === String(resolvedUserId).trim().toLowerCase();
  const hasActiveStory =
    propHasStory !== undefined
      ? propHasStory
      : userStories.length > 0 || (isOwnUserAvatar && Boolean(contextHasActiveStory));
  const isStoryViewed = useMemo(() => {
    void viewedStoryVersion;
    if (propIsStoryViewed !== undefined) return propIsStoryViewed;
    if (isOwnUserAvatar) return false;
    return userStories.length > 0 && areStoriesAllViewedLocal(userStories);
  }, [propIsStoryViewed, isOwnUserAvatar, userStories, viewedStoryVersion]);

  const sizeMap = {
    xs: {
      box: 'w-7 h-7',
      text: 'text-[11px] font-bold',
      badge: 'text-[8px] -bottom-1 -end-1 px-1',
      icon: 'w-2.5 h-2.5',
      ring: 'p-[1.5px]',
      gap: 'p-[1px]',
      inner: 'w-6 h-6',
      dot: 'w-2 h-2 bottom-0 end-0 border-[1.5px]',
    },
    sm: {
      box: 'w-10 h-10',
      text: 'text-sm font-bold',
      badge: 'text-[9px] -bottom-1 -end-1 px-1',
      icon: 'w-3 h-3',
      ring: 'p-[2px]',
      gap: 'p-[1.5px]',
      inner: 'w-[34px] h-[34px]',
      dot: 'w-2.5 h-2.5 bottom-0 end-0 border-2',
    },
    md: {
      box: 'w-12 h-12',
      text: 'text-base font-bold',
      badge: 'text-[10px] -bottom-1.5 -end-1.5 px-1.5 py-0.2',
      icon: 'w-3.5 h-3.5',
      ring: 'p-[2px]',
      gap: 'p-[1.5px]',
      inner: 'w-[42px] h-[42px]',
      dot: 'w-3 h-3 bottom-0 end-0 border-2',
    },
    lg: {
      box: 'w-16 h-16',
      text: 'text-xl font-black',
      badge: 'text-xs -bottom-2 -end-1 px-2 py-0.5',
      icon: 'w-4 h-4',
      ring: 'p-[2.5px]',
      gap: 'p-[2px]',
      inner: 'w-[58px] h-[58px]',
      dot: 'w-3.5 h-3.5 bottom-0.5 end-0.5 border-2',
    },
    xl: {
      box: 'w-24 h-24',
      text: 'text-3xl font-black',
      badge: 'text-xs -bottom-2 -end-1 px-2.5 py-0.5',
      icon: 'w-5 h-5',
      ring: 'p-[3px]',
      gap: 'p-[2.5px]',
      inner: 'w-[84px] h-[84px]',
      dot: 'w-4 h-4 bottom-1 end-1 border-[2.5px]',
    },
  };

  const cur = sizeMap[size] || sizeMap.md;

  const handleAvatarClick = (e: React.MouseEvent) => {
    if (!clickable) return;
    e.stopPropagation();

    if (onClick) {
      onClick();
      return;
    }

    if (hasActiveStory && userStories.length > 0) {
      const normalizedList = userStories.map((s: any) => ({
        id: String(s.id),
        authorId: String(s.user_id || s.authorId || resolvedUserId),
        author: s.author || {
          id: String(s.user_id || s.authorId || resolvedUserId),
          username: s.user_name || resolvedName,
          avatar: s.user_avatar || cleanAvatarUrl,
        },
        mediaUrl: s.media_url || s.mediaUrl || s.image_url || '',
        mediaType: (s.media_type === 'video' ? 'video' : 'image') as 'image' | 'video',
        caption: s.caption || '',
        createdAt: s.created_at || s.createdAt || new Date().toISOString(),
        expiresAt: s.expires_at || s.expiresAt || new Date(Date.now() + 86400000).toISOString(),
        views: Array.isArray(s.views) ? s.views : [],
        likes: Array.isArray(s.likes) ? s.likes : [],
      }));
      setActiveStory({
        ...normalizedList[0],
        allAuthorStories: normalizedList,
      } as any);
    } else if (resolvedUserId && resolvedUserId !== 'undefined' && resolvedUserId !== 'null') {
      openUserProfile(resolvedUserId);
    }
  };

  // Extract first letter of name (or username) safely without surrogate pair splitting
  const firstLetter = useMemo(() => {
    const clean = String(resolvedName || '').trim();
    if (!clean) return 'E';
    try {
      const chars = Array.from(clean);
      return (chars[0] || 'E').toUpperCase();
    } catch {
      return 'E';
    }
  }, [resolvedName]);

  // Compute a deterministic vibrant gradient from ID or name
  const gradientClass = useMemo(() => {
    const key = String(resolvedUserId || resolvedName || 'EVA');
    let hash = 0;
    for (let i = 0; i < key.length; i++) {
      hash = (hash << 5) - hash + key.charCodeAt(i);
      hash |= 0;
    }
    return GRADIENT_PALETTES[Math.abs(hash) % GRADIENT_PALETTES.length];
  }, [resolvedUserId, resolvedName]);

  const ringClass = hasActiveStory
    ? getStoryRingClass(isStoryViewed)
    : 'p-0 bg-transparent';

  return (
    <div
      onClick={handleAvatarClick}
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${
        clickable ? 'cursor-pointer hover:scale-[1.02] active:scale-95 transition-transform' : ''
      } ${className}`}
    >
      {/* Outer Ring Wrapper (Story or clean) */}
      <div className={`relative rounded-full flex items-center justify-center ${ringClass}`}>
        {/* Inner Gap for Story Ring */}
        <div className={`rounded-full flex items-center justify-center ${hasActiveStory ? STORY_RING_CUTOUT_CLASS : 'p-0'}`}>
          {/* Main Avatar Container */}
          <div
            className={`${hasActiveStory ? cur.inner : cur.box} rounded-full overflow-hidden ${hasActiveStory ? '' : 'border border-zinc-200 dark:border-white/10 shadow-md'} flex items-center justify-center relative`}
          >
            {cleanAvatarUrl && !imgFailed ? (
              <img
                src={cleanAvatarUrl}
                alt={resolvedName}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
                onError={() => setImgFailed(true)}
              />
            ) : (
              /* Modern Vibrant Gradient Letter Fallback (No grey icon) */
              <div
                className={`w-full h-full rounded-full bg-gradient-to-br ${gradientClass} flex items-center justify-center text-white shadow-inner select-none`}
              >
                <span className={`${cur.text} tracking-tight drop-shadow-sm`}>
                  {firstLetter}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Online Status Green Dot Indicator (Privacy Enforced) */}
        {(() => {
          const canSeeOnline = currentUser?.show_online_status !== false;
          const showOnlineDot = canSeeOnline && (isOnline !== undefined ? isOnline : isUserOnline(user || resolvedUserId));
          return showOnlineDot ? (
            <span
              className={`absolute ${cur.dot} rounded-full bg-emerald-500 border-zinc-950 shadow-[0_0_8px_rgba(16,185,129,0.7)] z-20`}
              title="متصل الآن"
            />
          ) : null;
        })()}

        {/* VIP Crown Badge */}
        {isVip && (
          <div
            className="absolute -top-1 -start-1 w-4 h-4 rounded-full bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center text-black ring-2 ring-[#07060D] z-10 shadow-sm"
            title="عضو مميز VIP"
          >
            <Crown className="w-2.5 h-2.5 fill-black" />
          </div>
        )}

        {/* Verified Shield Badge */}
        {isVerified && !isVip && (
          <div
            className="absolute -top-1 -start-1 w-4 h-4 rounded-full bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center text-white ring-2 ring-[#07060D] z-10 shadow-sm"
            title="حساب موثق"
          >
            <ShieldCheck className="w-2.5 h-2.5" />
          </div>
        )}

        {children}
      </div>
    </div>
  );
};

export const UserAvatar = React.memo(UserAvatarComponent);
export default UserAvatar;
