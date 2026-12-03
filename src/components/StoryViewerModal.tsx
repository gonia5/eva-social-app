import React, { useEffect, useState, useMemo, useRef, useCallback } from 'react';
import { useEva } from '../context/EvaContext';
import { UserAvatar } from './UserAvatar';
import { X, Send, Heart } from 'lucide-react';
import { getSupabaseClient, isValidUuid } from '../lib/supabase';
import { getAvatarOrDefault } from '../lib/normalize';
import { safeMediaUrl } from '../lib/urlUtils';
import { pickAuthenticName, resolveRealAuthorName } from '../lib/usernameUtils';
import { getCachedProfile, setCachedProfile } from '../lib/profileCache';
import { StoryViewersSheet, StoryViewerItem } from './StoryViewersSheet';
import { StoryOwnerFooterBar, StoryOwnerOptionsSheet } from './StoryOwnerOptionsSheet';
import { markStoryViewedLocal } from '../lib/storyRing';
import { extractStoryEdits } from '../utils/storyEdits';
import { StoryViewerOverlays } from './StoryOverlayRenderer';

export function getRelativeStoryTime(createdAt?: string | number | null): string {
  if (!createdAt) return '';
  const createdTime = new Date(createdAt).getTime();
  if (isNaN(createdTime) || createdTime <= 0) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - createdTime) / 1000));
  if (diffSec < 60) return 'الآن';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `منذ ${diffMin} د`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `منذ ${diffHours} س`;
  const diffDays = Math.floor(diffHours / 24);
  return `منذ ${diffDays} ي`;
}

export const StoryViewerModal: React.FC = () => {
  const {
    stories,
    activeStory,
    setActiveStory,
    setIsStoryCreatorOpen,
    openUserProfile,
    openChatWithUser,
    setActiveTab,
    showToast,
    requireAuth,
    currentUser,
    session,
    profilesMap: contextProfilesMap,
    users,
    sendMessage,
  } = useEva();

  const [replyText, setReplyText] = useState('');
  const [deletedStoryIds, setDeletedStoryIds] = useState<Set<string>>(() => new Set());
  const [liveProfilesMap, setLiveProfilesMap] = useState<Record<string, any>>({});

  // Reset locally deleted IDs whenever a brand-new activeStory session begins
  useEffect(() => {
    setDeletedStoryIds(new Set());
  }, [activeStory?.id]);

  // Filter and sort all stories of the active story's author oldest-to-newest
  const authorStories = useMemo(() => {
    if (!activeStory) return [];
    const passedList =
      Array.isArray((activeStory as any).allAuthorStories) &&
      (activeStory as any).allAuthorStories.length > 0
        ? (activeStory as any).allAuthorStories
        : null;

    const targetAuthorId = String(
      (activeStory as any).author_id ||
        activeStory.authorId ||
        activeStory.author?.id ||
        (activeStory as any).user_id ||
        ''
    );

    const baseList =
      passedList ||
      (() => {
        const matched = stories.filter(
          (s) =>
            String(
              (s as any).author_id || s.authorId || s.author?.id || (s as any).user_id || ''
            ) === targetAuthorId
        );
        return matched.length > 0 ? matched : [activeStory];
      })();

    const remaining = baseList.filter(
      (s: any) => !deletedStoryIds.has(String(s?.id || ''))
    );

    return [...remaining].sort((a: any, b: any) => {
      const aTs = new Date(a?.createdAt || a?.created_at || 0).getTime() || 0;
      const bTs = new Date(b?.createdAt || b?.created_at || 0).getTime() || 0;
      return aTs - bTs;
    });
  }, [activeStory, stories, deletedStoryIds]);

  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [progress, setProgress] = useState<number>(0);
  const storyProgressRef = useRef<number>(0);
  const storyVideoRef = useRef<HTMLVideoElement | null>(null);
  const [storyViewers, setStoryViewers] = useState<StoryViewerItem[]>([]);
  const [showViewersSheet, setShowViewersSheet] = useState<boolean>(false);
  const [showOwnerOptionsSheet, setShowOwnerOptionsSheet] = useState<boolean>(false);
  const [isLongPressPaused, setIsLongPressPaused] = useState<boolean>(false);
  const [isReplyFocused, setIsReplyFocused] = useState<boolean>(false);
  const [storyLikesCount, setStoryLikesCount] = useState<number>(0);
  const [isStoryLikedByMe, setIsStoryLikedByMe] = useState<boolean>(false);

  const longPressTimerRef = useRef<number | null>(null);
  const longPressOriginRef = useRef<{ x: number; y: number } | null>(null);
  const suppressTapRef = useRef<boolean>(false);

  // Sync currentIndex when activeStory changes initially
  useEffect(() => {
    if (!activeStory) return;
    const foundIdx = authorStories.findIndex((s: any) => s.id === activeStory.id);
    setCurrentIndex(foundIdx !== -1 ? foundIdx : 0);
    storyProgressRef.current = 0;
    setProgress(0);
    setShowOwnerOptionsSheet(false);
    setShowViewersSheet(false);
    setIsLongPressPaused(false);
  }, [activeStory?.id]);

  // Clamp currentIndex safely if authorStories shrinks after single-story deletion
  useEffect(() => {
    if (!activeStory) return;
    if (authorStories.length === 0) {
      setActiveStory(null);
      return;
    }
    if (currentIndex >= authorStories.length) {
      setCurrentIndex(Math.max(0, authorStories.length - 1));
    }
  }, [authorStories.length, currentIndex, activeStory, setActiveStory]);

  const currentStory = authorStories[currentIndex] || (authorStories.length > 0 ? authorStories[0] : null);

  useEffect(() => {
    storyProgressRef.current = 0;
    setProgress(0);
    if (currentStory?.id) {
      markStoryViewedLocal(currentStory.id, currentUser?.id);
    }
  }, [currentStory?.id, currentIndex, currentUser?.id]);

  const currentStoryAuthorId = String(
    currentStory?.authorId ||
      currentStory?.author?.id ||
      (currentStory as any)?.author_id ||
      (currentStory as any)?.user_id ||
      ''
  ).trim();

  // Resolve clean live profile from Supabase `profiles` when viewing stories
  useEffect(() => {
    if (!currentStoryAuthorId || !isValidUuid(currentStoryAuthorId)) return;
    let isMounted = true;
    const client = getSupabaseClient();
    if (!client) return;

    client
      .from('profiles')
      .select('id, username, avatar_url')
      .eq('id', currentStoryAuthorId)
      .maybeSingle()
      .then(({ data }) => {
        if (!isMounted || !data?.id) return;
        setCachedProfile(String(data.id), {
          username: data.username,
          avatar: data.avatar_url,
          avatar_url: data.avatar_url,
        });
        setLiveProfilesMap((prev) => ({
          ...prev,
          [String(data.id)]: data,
        }));
      }, () => {});

    return () => {
      isMounted = false;
    };
  }, [currentStoryAuthorId]);

  const currentUserId = String(currentUser?.id || '');

  const isMyStory = Boolean(
    currentUserId && currentStoryAuthorId === currentUserId
  );

  // Fetch initial story likes state
  useEffect(() => {
    if (!currentStory?.id || !currentUserId) return;
    const storyId = String(currentStory.id);
    if (storyId.startsWith('s-')) return;

    let isMounted = true;
    const fetchLikes = async () => {
      const client = getSupabaseClient();
      if (!client) return;

      try {
        let likesRows: any[] = [];
        const { data, error } = await client
          .from('story_likes')
          .select('user_id')
          .eq('story_id', storyId);

        if (!error && Array.isArray(data)) {
          likesRows = data;
        } else {
          const { data: fallbackData } = await client
            .from('eva_story_likes')
            .select('user_id')
            .eq('story_id', storyId);
          if (Array.isArray(fallbackData)) {
            likesRows = fallbackData;
          }
        }

        if (!isMounted) return;
        setStoryLikesCount(likesRows.length);
        const liked = likesRows.some((r) => String(r.user_id) === currentUserId);
        setIsStoryLikedByMe(liked);
      } catch (err) {
        console.warn('Error fetching story likes:', err);
      }
    };

    void fetchLikes();

    return () => {
      isMounted = false;
    };
  }, [currentStory?.id, currentUserId]);

  const handleToggleStoryLike = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!currentUserId) {
      setActiveStory(null);
      requireAuth('سجّل دخولك للتفاعل مع القصص');
      return;
    }
    if (!currentStory?.id) return;
    const storyId = String(currentStory.id);
    if (storyId.startsWith('s-')) {
      setIsStoryLikedByMe((prev) => !prev);
      setStoryLikesCount((prev) => (isStoryLikedByMe ? Math.max(0, prev - 1) : prev + 1));
      return;
    }

    const previousLiked = isStoryLikedByMe;
    const previousCount = storyLikesCount;

    const nextLiked = !previousLiked;
    setIsStoryLikedByMe(nextLiked);
    setStoryLikesCount(nextLiked ? previousCount + 1 : Math.max(0, previousCount - 1));

    const client = getSupabaseClient();
    if (!client) return;

    try {
      if (nextLiked) {
        const { error } = await client.from('story_likes').insert({
          story_id: storyId,
          user_id: currentUserId,
        });
        if (error) {
          await client.from('eva_story_likes').insert({
            story_id: storyId,
            user_id: currentUserId,
          });
        }
      } else {
        const { error } = await client
          .from('story_likes')
          .delete()
          .match({ story_id: storyId, user_id: currentUserId });
        if (error) {
          await client
            .from('eva_story_likes')
            .delete()
            .match({ story_id: storyId, user_id: currentUserId });
        }
      }
    } catch (err) {
      console.error('Error toggling story like:', err);
      setIsStoryLikedByMe(previousLiked);
      setStoryLikesCount(previousCount);
    }
  };

  // 1. Strict View Recording (For the Viewer - when viewer is NOT the author)
  useEffect(() => {
    if (!currentStory?.id || !currentUserId) return;
    const storyId = String(currentStory.id);
    if (storyId.startsWith('s-')) return;

    if (!isMyStory && currentStoryAuthorId !== currentUserId) {
      const client = getSupabaseClient();
      if (client) {
        void client
          .from('story_views')
          .upsert(
            { story_id: storyId, viewer_id: currentUserId },
            { onConflict: 'story_id, viewer_id' }
          )
          .then(
            ({ error }) => {
              if (error) console.error('[VIEW TRACKING ERROR]:', error.message);
            },
            () => {}
          );

        if (isValidUuid(storyId) && isValidUuid(currentUserId)) {
          void client
            .from('eva_story_views')
            .upsert(
              { story_id: storyId, viewer_id: currentUserId },
              { onConflict: 'story_id, viewer_id' }
            )
            .then(
              () => {},
              () => {}
            );
        }
      }
    }
  }, [currentStory?.id, isMyStory, currentStoryAuthorId, currentUserId]);

  // 2. Creator Data Fetching (For the Author)
  useEffect(() => {
    if (!isMyStory || !currentStory?.id) {
      setStoryViewers([]);
      setShowViewersSheet(false);
      return;
    }

    let isMounted = true;
    const storyId = String(currentStory.id);

    const fetchCreatorViewers = async () => {
      try {
        const client = getSupabaseClient();
        if (!client) return;

        let views: any[] = [];
        const { data: primaryViews, error: primaryErr } = await client
          .from('story_views')
          .select('viewer_id, viewed_at')
          .eq('story_id', storyId)
          .order('viewed_at', { ascending: false });

        if (!primaryErr && Array.isArray(primaryViews) && primaryViews.length > 0) {
          views = primaryViews;
        } else if (isValidUuid(storyId)) {
          const { data: fallbackViews } = await client
            .from('eva_story_views')
            .select('viewer_id, viewed_at')
            .eq('story_id', storyId)
            .order('viewed_at', { ascending: false });
          if (Array.isArray(fallbackViews)) {
            views = fallbackViews;
          }
        }

        if (!isMounted) return;

        const viewerIds = Array.from(
          new Set(views.map((v) => String(v.viewer_id)).filter(Boolean))
        );

        if (viewerIds.length === 0) {
          setStoryViewers([]);
          return;
        }

        const profilesMap = new Map<
          string,
          { username: string; displayName?: string; handle?: string; avatar: string }
        >();

        try {
          const { data: profs } = await client
            .from('profiles')
            .select('id, username, avatar_url')
            .in('id', viewerIds);
          profs?.forEach((p: any) => {
            const name = p.username || '';
            const avatar = p.avatar_url || '';
            if (p.id) {
              profilesMap.set(String(p.id), { username: name, avatar });
            }
          });
        } catch {}

        try {
          const { data: evaUsers } = await client
            .from('eva_users')
            .select('id, username, handle, avatar, avatar_url')
            .in('id', viewerIds);
          evaUsers?.forEach((u: any) => {
            const existing = profilesMap.get(String(u.id));
            const name = u.username || u.name || existing?.username || '';
            const displayName = u.name || u.display_name || existing?.displayName || '';
            const handle = u.handle || existing?.handle || '';
            const avatar = u.avatar || u.avatar_url || existing?.avatar || '';
            if (u.id) {
              profilesMap.set(String(u.id), { username: name, displayName, handle, avatar });
            }
          });
        } catch {}

        users?.forEach((u) => {
          if (u.id) {
            const existing = profilesMap.get(String(u.id));
            const name =
              pickAuthenticName(existing?.username, u.username, (u as any).displayName, (u as any).name) || 'مستخدم';
            const displayName = pickAuthenticName(existing?.displayName, (u as any).displayName, (u as any).name);
            const handle = existing?.handle || u.handle || '';
            const avatar = existing?.avatar || u.avatar || u.avatar_url || '';
            profilesMap.set(String(u.id), { username: name, displayName, handle, avatar });
          }
        });

        if (!isMounted) return;

        const mappedViewers: StoryViewerItem[] = views.map((v) => {
          const prof = profilesMap.get(String(v.viewer_id));
          return {
            id: String(v.viewer_id),
            username: pickAuthenticName(prof?.username, prof?.displayName) || 'مستخدم',
            displayName: prof?.displayName,
            handle: prof?.handle,
            avatar: prof?.avatar || '',
            viewed_at: v.viewed_at || v.created_at || new Date().toISOString(),
          };
        });

        setStoryViewers(mappedViewers);
      } catch (err) {
        console.warn('Silent viewers error:', err);
      }
    };

    void fetchCreatorViewers();

    const client = getSupabaseClient();
    let channel: any = null;
    if (client) {
      try {
        channel = client
          .channel(`story_views_${storyId}`)
          .on(
            'postgres_changes',
            { event: 'INSERT', schema: 'public', table: 'story_views', filter: `story_id=eq.${storyId}` },
            () => {
              void fetchCreatorViewers();
            }
          )
          .subscribe();
      } catch {}
    }

    return () => {
      isMounted = false;
      if (channel && client) {
        try {
          client.removeChannel(channel);
        } catch {}
      }
    };
  }, [isMyStory, currentStory?.id, users]);

  const handleAddAnotherStory = useCallback(() => {
    setShowOwnerOptionsSheet(false);
    setShowViewersSheet(false);
    setActiveStory(null);
    if (!requireAuth('سجّل دخولك لإضافة قصة جديدة')) return;
    const ev = new CustomEvent('eva_open_media_studio', {
      detail: { mode: 'story', clearSelection: true },
      cancelable: true,
    });
    const notHandled = window.dispatchEvent(ev);
    if (notHandled) {
      setIsStoryCreatorOpen(true);
    }
  }, [requireAuth, setActiveStory, setIsStoryCreatorOpen]);

  const handleDeleteCurrentStory = useCallback(async () => {
    if (!currentStory?.id) return;
    const targetId = String(currentStory.id);
    const remaining = authorStories.filter((s: any) => String(s?.id) !== targetId);

    try {
      const client = getSupabaseClient();
      if (client) {
        await Promise.allSettled([
          client.from('stories').delete().eq('id', targetId),
          client.from('eva_stories').delete().eq('id', targetId),
        ]);
      }
    } catch (err) {
      console.warn('Error deleting story from Supabase:', err);
    }

    try {
      for (const cacheKey of ['eva_stories_cache', 'eva_persisted_stories']) {
        const raw = localStorage.getItem(cacheKey);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          localStorage.setItem(
            cacheKey,
            JSON.stringify(parsed.filter((s: any) => String(s?.id || '') !== targetId))
          );
        }
      }
    } catch {}

    setDeletedStoryIds((prev) => {
      const next = new Set(prev);
      next.add(targetId);
      return next;
    });

    try {
      window.dispatchEvent(new CustomEvent('eva_story_deleted', { detail: { id: targetId } }));
    } catch {}

    setShowOwnerOptionsSheet(false);
    showToast('تم حذف القصة بنجاح', undefined, 'info');

    if (remaining.length > 0) {
      const nextIdx = Math.min(currentIndex, remaining.length - 1);
      storyProgressRef.current = 0;
      setProgress(0);
      setCurrentIndex(nextIdx);
    } else {
      setActiveStory(null);
    }
  }, [currentStory?.id, authorStories, currentIndex, setActiveStory, showToast]);

  const isViewerPaused =
    showViewersSheet || showOwnerOptionsSheet || isLongPressPaused || isReplyFocused;

  const handleNextStory = useCallback(() => {
    if (currentIndex < authorStories.length - 1) {
      storyProgressRef.current = 0;
      setProgress(0);
      setCurrentIndex((prev) => prev + 1);
    } else {
      setActiveStory(null);
    }
  }, [currentIndex, authorStories.length, setActiveStory]);

  const handlePrevStory = useCallback(() => {
    if (currentIndex > 0) {
      storyProgressRef.current = 0;
      setProgress(0);
      setCurrentIndex((prev) => prev - 1);
    } else {
      storyProgressRef.current = 0;
      setProgress(0);
    }
  }, [currentIndex]);

  // Auto-advance progress timer for sequential viewing (pauses accurately for bottom sheets, long-press, or reply focus)
  useEffect(() => {
    if (!activeStory || !currentStory) return;

    const activeMediaUrl = currentStory.mediaUrl || (currentStory as any).media_url || '';
    const isVid = Boolean(
      (currentStory as any).isVideo ||
        (currentStory as any).is_video ||
        (currentStory as any).mediaType === 'video' ||
        /\.(mp4|webm|ogg)($|\?)/i.test(activeMediaUrl)
    );

    if (isViewerPaused) {
      if (isVid && storyVideoRef.current) {
        storyVideoRef.current.pause();
      }
      return;
    }

    if (isVid) {
      if (storyVideoRef.current) {
        storyVideoRef.current.play().catch(() => {});
      }
      return;
    }

    const totalDuration = 5000;
    const startPct = storyProgressRef.current >= 100 ? 0 : storyProgressRef.current;
    const remainingDuration = Math.max(50, totalDuration * (1 - startPct / 100));
    const startTime = Date.now();

    const progressInterval = window.setInterval(() => {
      const elapsed = Date.now() - startTime;
      const pct = Math.min(100, startPct + (elapsed / totalDuration) * 100);
      storyProgressRef.current = pct;
      setProgress(pct);
    }, 50);

    const advanceTimer = window.setTimeout(() => {
      storyProgressRef.current = 0;
      handleNextStory();
    }, remainingDuration);

    return () => {
      window.clearInterval(progressInterval);
      window.clearTimeout(advanceTimer);
    };
  }, [currentIndex, authorStories.length, activeStory, currentStory, isViewerPaused, handleNextStory]);

  const clearLongPressTimer = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  const handleZonePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      clearLongPressTimer();
      suppressTapRef.current = false;
      longPressOriginRef.current = { x: e.clientX, y: e.clientY };
      longPressTimerRef.current = window.setTimeout(() => {
        suppressTapRef.current = true;
        setIsLongPressPaused(true);
      }, 180);
    },
    [clearLongPressTimer]
  );

  const handleZonePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!longPressOriginRef.current) return;
      const dx = Math.abs(e.clientX - longPressOriginRef.current.x);
      const dy = Math.abs(e.clientY - longPressOriginRef.current.y);
      if (dx > 12 || dy > 12) {
        clearLongPressTimer();
      }
    },
    [clearLongPressTimer]
  );

  const handleZonePointerEnd = useCallback(() => {
    clearLongPressTimer();
    longPressOriginRef.current = null;
    setIsLongPressPaused(false);
  }, [clearLongPressTimer]);

  useEffect(() => () => clearLongPressTimer(), [clearLongPressTimer]);

  if (!activeStory || !currentStory) return null;

  const storyAuthorId = String(
    (currentStory as any)?.user_id ||
      (currentStory as any)?.author_id ||
      (currentStory as any)?.creator_id ||
      currentStory?.authorId ||
      currentStory?.author?.id ||
      (currentStory as any)?.user?.id ||
      ''
  ).trim();

  const matchedStoryProfile =
    (storyAuthorId ? liveProfilesMap[storyAuthorId] : null) ||
    (storyAuthorId ? contextProfilesMap?.[storyAuthorId] || getCachedProfile(storyAuthorId) : null) ||
    (storyAuthorId ? users?.find((u) => String(u?.id || '').trim() === storyAuthorId) : null);

  const resolvedStoryAuthor = resolveRealAuthorName({
    item: currentStory,
    profile: matchedStoryProfile,
    currentUser,
    sessionUser: session?.user,
  });

  const cleanUsername = String(
    matchedStoryProfile?.username ||
      resolvedStoryAuthor.username ||
      resolvedStoryAuthor.displayName ||
      'مستخدم'
  )
    .replace(/^@+/, '')
    .trim();

  const authorAvatar = getAvatarOrDefault(resolvedStoryAuthor.avatar, cleanUsername, storyAuthorId);

  const handleStoryAuthorClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    const targetProfileId = resolvedStoryAuthor.authorId || storyAuthorId;
    if (!targetProfileId || targetProfileId === 'undefined' || targetProfileId === 'null') return;
    setActiveStory(null);
    if (resolvedStoryAuthor.isMe) {
      setActiveTab('profile');
    } else {
      openUserProfile(targetProfileId);
    }
  };

  const rawMediaUrl =
    currentStory.mediaUrl ||
    (currentStory as any).media_url ||
    (currentStory as any).image_url ||
    '';
  const mediaUrl = safeMediaUrl(rawMediaUrl);
  const isVideo = Boolean(
    (currentStory as any).isVideo ||
      (currentStory as any).is_video ||
      (currentStory as any).mediaType === 'video' ||
      /\.(mp4|webm|ogg)($|\?)/i.test(mediaUrl)
  );

  const storyEdits = extractStoryEdits(currentStory);
  const activeFilterCss =
    storyEdits.filterCss && storyEdits.filterCss !== 'none' ? storyEdits.filterCss : undefined;

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[9999] bg-black w-full h-[100dvh] overflow-hidden flex flex-col justify-between select-none animate-story-pop animate-[story-pop_150ms_ease-out_forwards]"
    >
      {/* Background Immersive Media */}
      <div className="absolute inset-0 w-full h-full bg-black flex items-center justify-center overflow-hidden z-0">
        {isVideo && mediaUrl ? (
          <video
            ref={storyVideoRef}
            key={currentStory.id || mediaUrl}
            src={mediaUrl}
            autoPlay
            playsInline
            onEnded={handleNextStory}
            onTimeUpdate={(e) => {
              const vid = e.currentTarget;
              if (vid.duration) {
                const pct = Math.min(100, (vid.currentTime / vid.duration) * 100);
                storyProgressRef.current = pct;
                setProgress(pct);
              }
            }}
            style={activeFilterCss ? { filter: activeFilterCss } : undefined}
            className="w-full h-full object-contain pointer-events-none"
          />
        ) : mediaUrl ? (
          <img
            src={mediaUrl}
            alt="Story media"
            decoding="async"
            loading="eager"
            referrerPolicy="no-referrer"
            style={activeFilterCss ? { filter: activeFilterCss } : undefined}
            className="w-full h-full object-contain pointer-events-none"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-indigo-950 via-slate-900 to-purple-950 flex flex-col items-center justify-center p-6 text-center">
            <p className="text-white text-lg font-bold drop-shadow-md">
              {storyEdits.cleanCaption || cleanUsername}
            </p>
          </div>
        )}

        {/* RTL-Aware Touch Navigation Zones + Long-Press Pause:
            Physical Left = Next Story (w-2/3), Physical Right = Previous Story (w-1/3) */}
        <div
          onPointerDown={handleZonePointerDown}
          onPointerMove={handleZonePointerMove}
          onPointerUp={handleZonePointerEnd}
          onPointerCancel={handleZonePointerEnd}
          onClick={() => {
            if (suppressTapRef.current) {
              suppressTapRef.current = false;
              return;
            }
            handleNextStory();
          }}
          className="absolute left-0 top-0 bottom-0 w-2/3 z-10 cursor-pointer touch-none"
          title="القصة التالية"
        />
        <div
          onPointerDown={handleZonePointerDown}
          onPointerMove={handleZonePointerMove}
          onPointerUp={handleZonePointerEnd}
          onPointerCancel={handleZonePointerEnd}
          onClick={() => {
            if (suppressTapRef.current) {
              suppressTapRef.current = false;
              return;
            }
            handlePrevStory();
          }}
          className="absolute right-0 top-0 bottom-0 w-1/3 z-10 cursor-pointer touch-none"
          title="القصة السابقة"
        />

        {/* Persisted Story Overlays (Text, Stickers & Clickable @Mentions) */}
        <StoryViewerOverlays
          overlays={storyEdits.overlays}
          onMentionClick={(mentionedUserId) => {
            setActiveStory(null);
            if (mentionedUserId && mentionedUserId !== 'undefined' && mentionedUserId !== 'null') {
              openUserProfile(mentionedUserId);
            }
          }}
        />
      </div>

      {/* Top Overlay Header (Segmented Progress + Clean Username + Frosted X) */}
      <div
        className={`absolute top-0 inset-x-0 pt-[max(0.85rem,env(safe-area-inset-top))] pb-10 px-4 bg-gradient-to-b from-black/75 via-black/35 to-transparent z-20 flex flex-col gap-3 transition-opacity duration-200 ${
          isLongPressPaused ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        {/* Segmented Progress Bars */}
        <div className="flex gap-1 w-full">
          {authorStories.map((s: any, idx: number) => (
            <div key={s.id || idx} className="h-[2.5px] flex-1 bg-white/30 rounded-full overflow-hidden">
              <div
                className="h-full bg-white transition-all duration-75 ease-linear"
                style={{
                  width:
                    idx < currentIndex
                      ? '100%'
                      : idx === currentIndex
                      ? `${progress}%`
                      : '0%',
                }}
              />
            </div>
          ))}
        </div>

        {/* Header Bar */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleStoryAuthorClick}
            className="relative z-40 flex items-center gap-2.5 px-1.5 py-1 -mx-1.5 rounded-full cursor-pointer pointer-events-auto hover:bg-white/10 active:scale-[0.97] transition-all text-start min-w-0"
            title={`عرض ملف ${cleanUsername}`}
          >
            <UserAvatar
              name={cleanUsername}
              avatarUrl={authorAvatar}
              size="sm"
              hideLevelBadge={true}
            />
            <div className="flex items-center gap-2 min-w-0 leading-tight">
              <span
                dir="ltr"
                className="font-sans font-semibold text-[13.5px] text-white tracking-tight truncate max-w-[175px]"
              >
                {cleanUsername}
              </span>
              {(() => {
                const relativeTime = getRelativeStoryTime(
                  currentStory.createdAt ||
                    (currentStory as any).created_at ||
                    (activeStory as any)?.createdAt ||
                    (activeStory as any)?.created_at
                );
                return relativeTime ? (
                  <span className="text-[11px] text-white/60 font-normal select-none shrink-0">
                    {relativeTime}
                  </span>
                ) : null;
              })()}
            </div>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setActiveStory(null);
            }}
            aria-label="إغلاق القصة"
            className="w-9 h-9 rounded-full bg-black/40 hover:bg-black/60 backdrop-blur-md border border-white/15 text-white flex items-center justify-center active:scale-90 transition-all cursor-pointer shrink-0"
          >
            <X className="w-[18px] h-[18px]" />
          </button>
        </div>
      </div>

      {/* Bottom Overlay Footer */}
      <div
        className={`absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent z-20 transition-opacity duration-200 ${
          isLongPressPaused ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        {!isMyStory ? (
          <div className="pb-[max(1.1rem,env(safe-area-inset-bottom))] px-4 pt-3 flex items-center gap-3">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!currentUserId) {
                  setActiveStory(null);
                  requireAuth('سجّل دخولك للرد على القصص');
                  return;
                }
                const text = replyText.trim();
                if (!text || !currentStoryAuthorId || !currentStory) return;
                setReplyText('');
                showToast('تم الإرسال', undefined, 'success');
                try {
                  await sendMessage(currentStoryAuthorId, text, undefined, {
                    message_type: 'story_reply',
                    story_media_url: mediaUrl,
                    story_id: String(currentStory.id),
                  });
                } catch (err) {
                  console.error('Error sending story reply:', err);
                }
              }}
              className="flex-1 flex items-center gap-2"
            >
              <input
                type="text"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                onFocus={() => setIsReplyFocused(true)}
                onBlur={() => setIsReplyFocused(false)}
                onClick={(e) => {
                  if (!currentUserId) {
                    e.stopPropagation();
                    setActiveStory(null);
                    requireAuth('سجّل دخولك للرد على القصص');
                  }
                }}
                placeholder="إرسال رسالة"
                className="w-full bg-black/30 backdrop-blur-md border border-white/30 rounded-full h-11 px-4 text-sm text-white placeholder-white/75 focus:outline-none focus:border-white transition-colors"
              />
              {replyText.trim() && (
                <button
                  type="submit"
                  className="p-2.5 rounded-full bg-purple-600 hover:bg-purple-500 text-white transition-all cursor-pointer shrink-0"
                  title="إرسال"
                >
                  <Send className="w-4 h-4 rtl:rotate-180" />
                </button>
              )}
            </form>
            {!replyText.trim() && (
              <>
                <button
                  type="button"
                  onClick={handleToggleStoryLike}
                  className="p-2 flex items-center gap-1.5 text-white hover:text-red-500 transition-colors cursor-pointer active:scale-90"
                  title={isStoryLikedByMe ? 'إلغاء الإعجاب' : 'إعجاب'}
                >
                  <Heart
                    className={`w-6 h-6 transition-transform ${
                      isStoryLikedByMe ? 'text-red-500 fill-current scale-110' : 'text-white'
                    }`}
                  />
                  {storyLikesCount > 0 && (
                    <span className="text-xs font-bold text-white select-none">
                      {storyLikesCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!currentUserId) {
                      setActiveStory(null);
                      requireAuth('سجّل دخولك لمشاركة القصص');
                      return;
                    }
                    showToast('تمت مشاركة القصة!', undefined, 'info');
                  }}
                  className="p-2 text-white hover:text-purple-400 transition-colors cursor-pointer active:scale-90"
                  title="مشاركة"
                >
                  <Send className="w-6 h-6 rtl:rotate-180" />
                </button>
              </>
            )}
          </div>
        ) : (
          <StoryOwnerFooterBar
            viewers={storyViewers}
            onOpenViewers={() => setShowViewersSheet(true)}
            onAddStory={handleAddAnotherStory}
            onOpenOptions={() => setShowOwnerOptionsSheet(true)}
          />
        )}
      </div>

      {/* Owner Options & Delete Confirmation Bottom Sheet */}
      {isMyStory && (
        <StoryOwnerOptionsSheet
          isOpen={showOwnerOptionsSheet}
          onClose={() => setShowOwnerOptionsSheet(false)}
          onAddNewStory={handleAddAnotherStory}
          onConfirmDelete={handleDeleteCurrentStory}
        />
      )}

      {/* вιѕнσ OLED Glass Viewers Bottom Sheet */}
      {isMyStory && (
        <StoryViewersSheet
          isOpen={showViewersSheet}
          viewers={storyViewers}
          onClose={() => setShowViewersSheet(false)}
          onSelectViewer={(viewer) => {
            setShowViewersSheet(false);
            setActiveStory(null);
            const cleanViewerId = viewer.id ? String(viewer.id).trim() : '';
            if (cleanViewerId && cleanViewerId !== 'undefined' && cleanViewerId !== 'null') {
              openUserProfile(cleanViewerId);
            }
          }}
          onQuickMessage={(viewer) => {
            setShowViewersSheet(false);
            setActiveStory(null);
            const matchedUser = users?.find((u) => String(u.id) === String(viewer.id));
            if (openChatWithUser && viewer.id) {
              openChatWithUser(
                matchedUser ||
                  ({
                    id: viewer.id,
                    username: viewer.username,
                    avatar: viewer.avatar,
                  } as any)
              );
            } else if (viewer.id) {
              openUserProfile(viewer.id);
            }
          }}
        />
      )}
    </div>
  );
};
