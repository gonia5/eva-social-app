import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { X, CheckCheck } from 'lucide-react';
import { AnimatedModal } from './MotionPrimitives';
import { useEva } from '../context/EvaContext';
import {
  markNotificationAsRead,
  markAllNotificationsAsRead,
  subscribeToUserNotifications,
} from '../services/notificationService';
import { supabase, isValidUuid, filterRecentStories24h } from '../lib/supabase';
import { safeEncode } from '../lib/urlUtils';
import {
  NotificationRowItem,
  NotificationsEmptyState,
  NOTIFICATION_FILTER_TABS,
  NotificationFilterTab,
  NormalizedNotificationItem,
  groupNotificationsByTime,
  normalizeNotificationType,
  getConciseActionText,
  extractCleanSnippet,
  formatCompactArabicTimeAgo,
} from './NotificationRowItem';
import { SafetyNotificationItem } from './SafetyNotificationItem';
import { FollowRequestsSection } from './FollowRequestsSection';

interface NotificationsModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser?: any;
  onNavigatePost?: (postId: string) => void;
  onNavigateProfile?: (userId: string) => void;
}

const NOTIFICATIONS_LIMIT = 25;

const deriveThumbFromVideoUrl = (videoUrl: string): string => {
  if (!videoUrl) return '';
  if (videoUrl.includes('cloudinary.com')) {
    return videoUrl.replace(/\.(mp4|mov|webm|mkv)(\?.*)?$/i, '.jpg');
  }
  return '';
};

export const NotificationsModal: React.FC<NotificationsModalProps> = ({
  isOpen,
  onClose,
  currentUser: propCurrentUser,
  onNavigatePost,
  onNavigateProfile,
}) => {
  const {
    currentUser: contextUser,
    users,
    reels,
    posts,
    allStories,
    setActiveStory,
    setActiveTab,
    openUserProfile,
    setActiveCommentsPost,
    setSelectedReelId,
    toggleFollowUser,
    followingIds,
    blockedUsers,
    blockUser,
    markNotificationsAsRead,
    showToast,
  } = useEva();

  const currentUser = propCurrentUser || contextUser;
  const userId = currentUser?.id ? String(currentUser.id) : '';

  const [items, setItems] = useState<NormalizedNotificationItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [activeFilter, setActiveFilter] = useState<NotificationFilterTab>('all');
  const [pendingRequestsCount, setPendingRequestsCount] = useState<number>(0);

  const handleAnimatedClose = useCallback(() => {
    onClose();
  }, [onClose]);

  // Fast lookup maps from in-memory context
  const contextMapsRef = useRef({ users, reels, posts, allStories });
  contextMapsRef.current = { users, reels, posts, allStories };

  // Fetch ONLY the latest 25 notifications (zero unbounded history)
  useEffect(() => {
    if (!isOpen || !isValidUuid(userId)) {
      if (!isValidUuid(userId)) setLoading(false);
      return;
    }

    let cancelled = false;

    const loadNotifications = async () => {
      setLoading(true);
      try {
        const { data, error } = await supabase
          .from('eva_notifications')
          .select('*')
          .eq('recipient_id', userId)
          .order('created_at', { ascending: false })
          .limit(NOTIFICATIONS_LIMIT);

        if (cancelled) return;
        if (error || !Array.isArray(data)) {
          setLoading(false);
          return;
        }

        const {
          users: ctxUsers,
          reels: ctxReels,
          posts: ctxPosts,
          allStories: ctxStories,
        } = contextMapsRef.current;

        const userMap: Record<string, { username: string; avatar: string }> = {};
        if (Array.isArray(ctxUsers)) {
          for (const u of ctxUsers as any[]) {
            if (u?.id) {
              userMap[String(u.id)] = {
                username: u.username || u.handle || u.name || 'eva_user',
                avatar: u.avatar || u.avatar_url || '',
              };
            }
          }
        }

        const missingActorIds = Array.from(
          new Set(
            data
              .map((n: any) => String(n.actor_id || n.sender_id || '').trim())
              .filter(
                (id) =>
                  Boolean(id) &&
                  id !== 'undefined' &&
                  id !== 'null' &&
                  !userMap[id]
              )
          )
        );

        const reelThumbMap: Record<string, string> = {};
        if (Array.isArray(ctxReels)) {
          for (const r of ctxReels as any[]) {
            if (r?.id) {
              const videoUrl = r.videoUrl || r.video_url || '';
              const thumb =
                r.thumbnailUrl ||
                r.thumbnail_url ||
                r.poster_url ||
                deriveThumbFromVideoUrl(videoUrl);
              if (thumb) reelThumbMap[String(r.id)] = thumb;
            }
          }
        }

        const postThumbMap: Record<string, string> = {};
        if (Array.isArray(ctxPosts)) {
          for (const p of ctxPosts as any[]) {
            if (p?.id && (p.mediaUrl || p.image_url || p.media_url)) {
              postThumbMap[String(p.id)] = p.mediaUrl || p.image_url || p.media_url;
            }
          }
        }

        const storyThumbById: Record<string, string> = {};
        const storyThumbByActorId: Record<string, string> = {};
        if (Array.isArray(ctxStories)) {
          for (const s of ctxStories as any[]) {
            const mediaUrl = String(s?.media_url || s?.mediaUrl || s?.image_url || '').trim();
            if (!mediaUrl || mediaUrl.startsWith('blob:')) continue;
            const isVid = Boolean(
              s?.is_video ||
                s?.media_type === 'video' ||
                /\.(mp4|mov|webm|mkv)(\?.*)?$/i.test(mediaUrl)
            );
            const thumb = isVid ? deriveThumbFromVideoUrl(mediaUrl) : mediaUrl;
            if (!thumb) continue;
            if (s?.id) storyThumbById[String(s.id)] = thumb;
            const uid = String(s?.user_id || s?.authorId || '').trim();
            if (uid && !storyThumbByActorId[uid]) {
              storyThumbByActorId[uid] = thumb;
            }
          }
        }

        const missingReelIds = Array.from(
          new Set(
            data
              .filter((n: any) => normalizeNotificationType(n.type || n.action_type) !== 'story')
              .map((n: any) => String(n.reel_id || n.target_id || n.post_id || '').trim())
              .filter(
                (id) =>
                  Boolean(id) &&
                  id !== 'undefined' &&
                  id !== 'null' &&
                  !reelThumbMap[id] &&
                  !postThumbMap[id]
              )
          )
        );

        const missingStoryActorIds = Array.from(
          new Set(
            data
              .filter((n: any) => {
                if (normalizeNotificationType(n.type || n.action_type) !== 'story') return false;
                const directUrl = String(
                  n.media_url ||
                    (typeof n.content === 'string' && /^https?:\/\//i.test(n.content.trim())
                      ? n.content.trim()
                      : '')
                ).trim();
                const sid = String(n.story_id || n.target_id || '').trim();
                const aid = String(n.actor_id || n.sender_id || '').trim();
                return !directUrl && !(sid && storyThumbById[sid]) && !(aid && storyThumbByActorId[aid]);
              })
              .map((n: any) => String(n.actor_id || n.sender_id || '').trim())
              .filter((id) => Boolean(id) && id !== 'undefined' && id !== 'null')
          )
        );

        // Fetch missing actor profiles, reel thumbnails & story previews in parallel (strictly scoped to the 25 items)
        await Promise.all([
          missingActorIds.length > 0
            ? supabase
                .from('eva_users')
                .select('id, username, handle, avatar, avatar_url')
                .in('id', missingActorIds)
                .then(({ data: usersData }) => {
                  if (Array.isArray(usersData)) {
                    for (const u of usersData as any[]) {
                      if (u?.id) {
                        userMap[String(u.id)] = {
                          username: u.username || u.handle || 'eva_user',
                          avatar: u.avatar || u.avatar_url || '',
                        };
                      }
                    }
                  }
                })
            : Promise.resolve(),
          missingReelIds.length > 0
            ? supabase
                .from('eva_reels')
                .select('id, video_url, thumbnail_url')
                .in('id', missingReelIds)
                .then(({ data: reelsData }) => {
                  if (Array.isArray(reelsData)) {
                    for (const r of reelsData as any[]) {
                      if (r?.id) {
                        const thumb =
                          r.thumbnail_url || deriveThumbFromVideoUrl(r.video_url || '');
                        if (thumb) reelThumbMap[String(r.id)] = thumb;
                      }
                    }
                  }
                })
            : Promise.resolve(),
          missingStoryActorIds.length > 0
            ? supabase
                .from('stories')
                .select('id, user_id, media_url, media_type, created_at')
                .in('user_id', missingStoryActorIds)
                .order('created_at', { ascending: false })
                .limit(25)
                .then(({ data: storiesData }) => {
                  if (Array.isArray(storiesData)) {
                    for (const s of storiesData as any[]) {
                      const mediaUrl = String(s?.media_url || '').trim();
                      if (!mediaUrl || mediaUrl.startsWith('blob:')) continue;
                      const isVid = Boolean(
                        s?.media_type === 'video' ||
                          /\.(mp4|mov|webm|mkv|m4v)(\?.*)?$/i.test(mediaUrl)
                      );
                      const thumb = isVid ? deriveThumbFromVideoUrl(mediaUrl) : mediaUrl;
                      if (!thumb) continue;
                      if (s?.id && !storyThumbById[String(s.id)]) {
                        storyThumbById[String(s.id)] = thumb;
                      }
                      const uid = String(s?.user_id || '').trim();
                      if (uid && !storyThumbByActorId[uid]) {
                        storyThumbByActorId[uid] = thumb;
                      }
                    }
                  }
                })
            : Promise.resolve(),
        ]);

        if (cancelled) return;

        const normalized: NormalizedNotificationItem[] = data.map((n: any) => {
          const actorId = String(n.actor_id || n.sender_id || '').trim();
          const actorProfile = userMap[actorId];
          const type = normalizeNotificationType(n.type || n.action_type);
          const targetId =
            type === 'story'
              ? String(n.story_id || n.target_id || '').trim()
              : String(n.reel_id || n.post_id || n.target_id || '').trim();
          const isPostTarget = Boolean(
            type !== 'story' && targetId && postThumbMap[targetId] && !reelThumbMap[targetId]
          );
          const actionText = getConciseActionText(type, isPostTarget);
          const rawStoryUrl =
            type === 'story'
              ? String(
                  n.media_url ||
                    (typeof n.content === 'string' && /^https?:\/\//i.test(n.content.trim())
                      ? n.content.trim()
                      : '')
                ).trim()
              : '';
          const storyDirectThumb = rawStoryUrl
            ? /\.(mp4|mov|webm|mkv)(\?.*)?$/i.test(rawStoryUrl)
              ? deriveThumbFromVideoUrl(rawStoryUrl)
              : rawStoryUrl
            : '';

          const thumbnailUrl =
            type === 'story'
              ? storyDirectThumb ||
                (targetId ? storyThumbById[targetId] : '') ||
                storyThumbByActorId[actorId] ||
                undefined
              : type === 'like' || type === 'comment'
              ? reelThumbMap[targetId] || postThumbMap[targetId] || undefined
              : undefined;

          return {
            id: String(n.id),
            actorId,
            actorUsername:
              actorProfile?.username ||
              n.sender_username ||
              n.actor_username ||
              n.actor_name ||
              'eva_user',
            actorAvatar:
              actorProfile?.avatar || n.sender_avatar || n.actor_avatar || '',
            type,
            actionText,
            snippet:
              type === 'story'
                ? undefined
                : extractCleanSnippet(n.content || n.message, targetId, actionText),
            targetId: targetId || undefined,
            targetType: type === 'story' ? 'story' : isPostTarget ? 'post' : 'reel',
            thumbnailUrl,
            isRead: Boolean(n.is_read),
            createdAt: n.created_at || new Date().toISOString(),
          };
        });

        setItems(normalized);
      } catch (err) {
        console.warn('Notifications fetch error:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadNotifications();

    return () => {
      cancelled = true;
    };
  }, [isOpen, userId]);

  // Isolated notification realtime listener (strictly cleaned up on unmount, capped at 25)
  useEffect(() => {
    if (!isOpen || !userId) return;

    const unsubscribe = subscribeToUserNotifications(userId, (incoming) => {
      const type = normalizeNotificationType(incoming.type);
      const targetId =
        type === 'story'
          ? String(incoming.story_id || incoming.target_id || '').trim()
          : String(incoming.reel_id || incoming.target_id || '').trim();
      const actionText = getConciseActionText(type, false);
      const nextItem: NormalizedNotificationItem = {
        id: String(incoming.id),
        actorId: String(incoming.sender_id || ''),
        actorUsername: incoming.sender_username || 'eva_user',
        actorAvatar: incoming.sender_avatar || '',
        type,
        actionText,
        snippet:
          type === 'story'
            ? undefined
            : extractCleanSnippet(incoming.content, targetId, actionText),
        targetId: targetId || undefined,
        targetType: type === 'story' ? 'story' : 'reel',
        thumbnailUrl:
          type === 'story'
            ? incoming.media_url || undefined
            : incoming.reelData?.thumbnail_url || undefined,
        isRead: Boolean(incoming.is_read),
        createdAt: incoming.created_at || new Date().toISOString(),
      };

      setItems((prev) =>
        [nextItem, ...prev.filter((row) => row.id !== nextItem.id)].slice(0, NOTIFICATIONS_LIMIT)
      );
    });

    return () => {
      unsubscribe();
    };
  }, [isOpen, userId]);

  const unreadCount = useMemo(
    () => items.reduce((acc, item) => (item.isRead ? acc : acc + 1), 0),
    [items]
  );

  const filteredItems = useMemo(() => {
    if (activeFilter === 'all') return items;
    return items.filter((item) => item.type === activeFilter);
  }, [items, activeFilter]);

  const groupedSections = useMemo(
    () => groupNotificationsByTime(filteredItems),
    [filteredItems]
  );

  const followingSet = useMemo(() => {
    if (followingIds instanceof Set) return followingIds;
    const raw = followingIds as unknown;
    if (Array.isArray(raw)) return new Set<string>(raw.map(String));
    return new Set<string>();
  }, [followingIds]);

  const blockedSet = useMemo(
    () => new Set<string>(Array.isArray(blockedUsers) ? blockedUsers.map(String) : []),
    [blockedUsers]
  );

  const handleMarkAllRead = useCallback(async () => {
    if (!userId || unreadCount === 0) return;
    setItems((prev) => prev.map((item) => (item.isRead ? item : { ...item, isRead: true })));
    if (markNotificationsAsRead) {
      markNotificationsAsRead();
    }
    await markAllNotificationsAsRead(userId);
  }, [userId, unreadCount, markNotificationsAsRead]);

  const handleOpenProfile = useCallback(
    (actorId: string) => {
      handleAnimatedClose();
      if (onNavigateProfile) {
        onNavigateProfile(actorId);
      } else {
        openUserProfile(actorId);
      }
    },
    [handleAnimatedClose, onNavigateProfile, openUserProfile]
  );

  const handleToggleFollow = useCallback(
    (actorId: string) => {
      if (toggleFollowUser) {
        void toggleFollowUser(actorId);
      }
    },
    [toggleFollowUser]
  );

  const handleSafetyBlock = useCallback(
    async (item: NormalizedNotificationItem) => {
      if (!item.actorId) return;
      if (!item.isRead) {
        setItems((prev) =>
          prev.map((row) => (row.id === item.id ? { ...row, isRead: true } : row))
        );
        void markNotificationAsRead(item.id);
      }
      if (blockUser) {
        await blockUser(item.actorId);
      }
      showToast?.('تم حظر الحساب بنجاح', undefined, 'success');
    },
    [blockUser, showToast]
  );

  const handleSafetyUnfollow = useCallback(
    async (item: NormalizedNotificationItem) => {
      if (!item.actorId || !followingSet.has(item.actorId)) return;
      if (!item.isRead) {
        setItems((prev) =>
          prev.map((row) => (row.id === item.id ? { ...row, isRead: true } : row))
        );
        void markNotificationAsRead(item.id);
      }
      if (toggleFollowUser) {
        await toggleFollowUser(item.actorId);
      }
      showToast?.('تم إلغاء المتابعة', undefined, 'info');
    },
    [followingSet, toggleFollowUser, showToast]
  );

  const handleSelectItem = useCallback(
    async (item: NormalizedNotificationItem) => {
      if (!item.isRead) {
        setItems((prev) =>
          prev.map((row) => (row.id === item.id ? { ...row, isRead: true } : row))
        );
        void markNotificationAsRead(item.id);
      }

      if (item.type === 'story') {
        const actorId = item.actorId;
        if (actorId && actorId !== 'undefined' && actorId !== 'null') {
          try {
            const ctxActive = filterRecentStories24h(
              (contextMapsRef.current.allStories || []).filter(
                (s: any) => String(s.user_id || s.authorId || '').trim() === actorId
              )
            );
            let activeAuthorStories = ctxActive;
            if (activeAuthorStories.length === 0 && supabase) {
              const { data: fetchedStories } = await supabase
                .from('stories')
                .select('*')
                .eq('user_id', actorId)
                .order('created_at', { ascending: false })
                .limit(20);
              activeAuthorStories = filterRecentStories24h(
                Array.isArray(fetchedStories) ? fetchedStories : []
              );
            }

            if (Array.isArray(activeAuthorStories) && activeAuthorStories.length > 0) {
              const mappedStories = activeAuthorStories.map((s: any) => {
                const mediaUrl = s.media_url || s.mediaUrl || s.image_url || '';
                const isVid = Boolean(
                  s.is_video ||
                    s.media_type === 'video' ||
                    /\.(mp4|webm|ogg)($|\?)/i.test(mediaUrl)
                );
                return {
                  id: String(s.id || `${actorId}_${Date.now()}`),
                  authorId: actorId,
                  author: {
                    id: actorId,
                    username: s.user_name || item.actorUsername || 'عضو EVA',
                    avatar: s.user_avatar || item.actorAvatar || '',
                    avatar_url: s.user_avatar || item.actorAvatar || '',
                  },
                  user_id: actorId,
                  user_name: s.user_name || item.actorUsername || 'عضو EVA',
                  user_avatar: s.user_avatar || item.actorAvatar || '',
                  mediaUrl,
                  media_url: mediaUrl,
                  mediaType: s.media_type || (isVid ? 'video' : 'image'),
                  isVideo: isVid,
                  is_video: isVid,
                  caption: s.caption || '',
                  createdAt: s.created_at || s.createdAt || new Date().toISOString(),
                  created_at: s.created_at || s.createdAt || new Date().toISOString(),
                  expires_at: s.expires_at,
                  allAuthorStories: [] as any[],
                };
              });

              mappedStories.forEach((st) => {
                st.allAuthorStories = mappedStories;
              });

              const matchedStory =
                (item.targetId &&
                  mappedStories.find((st) => String(st.id) === String(item.targetId))) ||
                mappedStories[0];

              handleAnimatedClose();
              setActiveStory(matchedStory as any);
              return;
            }
          } catch (err) {
            console.warn('Open story from notification fallback to profile:', err);
          }

          handleOpenProfile(actorId);
        }
        return;
      }

      if (
        item.type === 'follow' &&
        item.actorId &&
        item.actorId !== 'undefined' &&
        item.actorId !== 'null'
      ) {
        handleOpenProfile(item.actorId);
        return;
      }

      if (item.type === 'message') {
        handleAnimatedClose();
        setActiveTab('chat');
        return;
      }

      const targetId = item.targetId || '';
      if (targetId) {
        const matchedPost = posts?.find((p) => String(p.id) === targetId);
        if (item.targetType === 'post' && matchedPost) {
          handleAnimatedClose();
          if (onNavigatePost) {
            onNavigatePost(targetId);
          } else {
            setActiveCommentsPost(matchedPost);
            setActiveTab('feed');
          }
          return;
        }

        handleAnimatedClose();
        const actionFlag = item.type === 'comment' ? 'open_comments' : '';
        const queryUrl = `/reels?id=${safeEncode(targetId)}${
          actionFlag ? `&action=${actionFlag}` : ''
        }`;
        window.history.pushState(
          { id: targetId, action: actionFlag || undefined },
          '',
          queryUrl
        );
        window.dispatchEvent(
          new CustomEvent('eva_reel_deeplink', {
            detail: { id: targetId, action: actionFlag || undefined },
          })
        );
        if (setSelectedReelId) {
          setSelectedReelId(targetId);
        }
        setActiveTab('reels');
        return;
      }

      if (item.actorId && item.actorId !== 'undefined' && item.actorId !== 'null') {
        handleOpenProfile(item.actorId);
      }
    },
    [
      handleOpenProfile,
      handleAnimatedClose,
      posts,
      onNavigatePost,
      setActiveStory,
      setActiveCommentsPost,
      setSelectedReelId,
      setActiveTab,
    ]
  );

  return (
    <AnimatedModal
      isOpen={isOpen}
      onClose={handleAnimatedClose}
      zIndexClass="z-[130]"
      ariaLabel="الإشعارات"
      containerClassName="items-end sm:items-center !p-0 sm:!p-4"
      backdropClassName="bg-black/75 backdrop-blur-md"
      panelClassName="w-full h-full sm:h-auto sm:max-h-[84vh] sm:max-w-lg bg-white dark:bg-[#0a0a0c] sm:border sm:border-zinc-200 dark:sm:border-white/[0.08] sm:rounded-3xl shadow-2xl dark:shadow-black/70 flex flex-col overflow-hidden"
    >
        {/* 1. Ultra-Clean Minimalist Sticky Header */}
        <header className="sticky top-0 z-20 bg-white/90 dark:bg-[#0a0a0c]/85 backdrop-blur-xl border-b border-zinc-200/80 dark:border-white/5 px-4 py-3.5 flex items-center justify-between gap-3 shrink-0 pt-[max(0.875rem,env(safe-area-inset-top,0px))] sm:pt-3.5">
          {/* Right (RTL start): Title + subtle unread indicator */}
          <div className="flex items-center gap-2.5 min-w-0">
            <h2 className="text-lg font-bold text-[#09090B] dark:text-white tracking-tight whitespace-nowrap">
              الإشعارات
            </h2>
            {unreadCount > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-100 text-purple-700 dark:bg-violet-500/15 dark:text-violet-300 text-[11px] font-semibold tabular-nums whitespace-nowrap">
                <span className="w-1.5 h-1.5 rounded-full bg-purple-600 dark:bg-violet-400" aria-hidden="true" />
                {unreadCount}
              </span>
            )}
          </div>

          {/* Left (RTL end): Mark all read (only if unread > 0) + Close button */}
          <div className="flex items-center gap-2 shrink-0">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium text-purple-700 hover:text-purple-900 bg-purple-50 hover:bg-purple-100 dark:text-violet-300 dark:hover:text-white dark:bg-white/[0.05] dark:hover:bg-white/[0.10] transition-[transform,background-color,color] duration-150 active:scale-95 whitespace-nowrap cursor-pointer"
                title="تحديد الكل كمقروء"
              >
                <CheckCheck className="w-3.5 h-3.5 shrink-0" />
                <span>تحديد الكل كمقروء</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleAnimatedClose}
              className="w-9 h-9 rounded-full bg-[#F4F4F8] hover:bg-zinc-200/80 text-zinc-600 hover:text-[#09090B] dark:bg-white/5 dark:hover:bg-white/10 dark:text-zinc-300 dark:hover:text-white flex items-center justify-center transition-[transform,background-color,color] duration-150 active:scale-95 shrink-0 cursor-pointer"
              aria-label="إغلاق الإشعارات"
              title="إغلاق"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* 2. Modern Borderless Horizontal Filter Strip */}
        <div className="flex items-center gap-2 px-4 py-2.5 overflow-x-auto no-scrollbar border-b border-zinc-200/70 dark:border-white/[0.04] shrink-0">
          {NOTIFICATION_FILTER_TABS.map((tab) => {
            const isActive = activeFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveFilter(tab.id)}
                className={`px-3.5 py-1.5 text-[13px] rounded-full whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-[transform,background-color,color,box-shadow] duration-150 ${
                  isActive
                    ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white font-semibold shadow-sm shadow-violet-500/20 border border-transparent'
                    : 'bg-[#F4F4F8] text-zinc-600 hover:text-[#09090B] hover:bg-zinc-200/80 border border-zinc-200/80 dark:bg-white/[0.05] dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/[0.08] dark:border-white/[0.06] font-medium'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* 3. Pending Follow Requests + Grouped Notifications Feed */}
        <div className="flex-1 overflow-y-auto no-scrollbar pb-[max(1rem,env(safe-area-inset-bottom,0px))]">
          <FollowRequestsSection
            onOpenProfile={handleOpenProfile}
            onCountChange={setPendingRequestsCount}
          />
          {loading ? (
            <div className="px-4 py-4 space-y-3" aria-busy="true" aria-label="جاري تحميل الإشعارات">
              {[0, 1, 2, 3, 4].map((idx) => (
                <div key={idx} className="flex items-center gap-3 py-1.5 animate-pulse">
                  <div className="w-11 h-11 rounded-full bg-zinc-200 dark:bg-white/[0.06] shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3 w-3/4 rounded-full bg-zinc-200 dark:bg-white/[0.06]" />
                    <div className="h-2.5 w-1/3 rounded-full bg-zinc-100 dark:bg-white/[0.04]" />
                  </div>
                  <div className="w-11 h-11 rounded-xl bg-zinc-100 dark:bg-white/[0.05] shrink-0" />
                </div>
              ))}
            </div>
          ) : groupedSections.length === 0 ? (
            pendingRequestsCount === 0 ? <NotificationsEmptyState activeFilter={activeFilter} /> : null
          ) : (
            <div className="divide-y divide-zinc-200/70 dark:divide-white/[0.04]">
              {groupedSections.map((group) => (
                <section key={group.key} aria-label={group.label}>
                  <h3 className="sticky top-0 z-10 bg-white/95 dark:bg-[#0a0a0c]/90 backdrop-blur-md text-xs font-semibold text-zinc-500 px-4 pt-3 pb-1.5">
                    {group.label}
                  </h3>
                  <div className="divide-y divide-zinc-100 dark:divide-white/[0.03]">
                    {group.items.map((item) =>
                      item.type === 'safety_warning' ? (
                        <SafetyNotificationItem
                          key={item.id}
                          username={item.actorUsername}
                          avatarUrl={item.actorAvatar}
                          timeAgo={formatCompactArabicTimeAgo(item.createdAt)}
                          isFollowing={followingSet.has(item.actorId)}
                          isBlocked={blockedSet.has(item.actorId)}
                          onBlock={() => handleSafetyBlock(item)}
                          onUnfollow={() => handleSafetyUnfollow(item)}
                          onOpenProfile={() => handleOpenProfile(item.actorId)}
                        />
                      ) : (
                        <NotificationRowItem
                          key={item.id}
                          item={item}
                          currentUserId={userId}
                          isFollowing={followingSet.has(item.actorId)}
                          onSelect={handleSelectItem}
                          onOpenProfile={handleOpenProfile}
                          onToggleFollow={handleToggleFollow}
                        />
                      )
                    )}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
    </AnimatedModal>
  );
};

export default NotificationsModal;
