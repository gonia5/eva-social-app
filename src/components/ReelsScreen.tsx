import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { useEva } from '../context/EvaContext';
import { EvaReel } from '../types';
import { ReelPlayer } from './ReelPlayer';
import { supabase, getSupabaseClient, getFullVideoUrl, isValidUuid } from '../lib/supabase';
import { getMediaUrl, isPixabayOrExternalItem, DEFAULT_USER_AVATAR_SVG } from '../lib/normalize';
import { optimizeCloudinaryVideoUrl, generateCloudinaryVideoPoster } from '../services/cloudinaryService';
import { shuffleArray } from '../lib/feedAlgorithm';
import { resolveUserLevelInfo } from './LevelBadge';
import { pickAuthenticName } from '../lib/usernameUtils';
import { canViewUserContent } from '../lib/privacy';
import { getCachedProfile, setCachedProfile } from '../lib/profileCache';
import { isApprovedOrOwnedByUser } from '../lib/mediaModeration';
import { fetchRemovedPostIds, isPostLocallyRemoved } from '../lib/permanentDelete';
import { isItemHiddenInSession } from './ContentOptionsSheet';
import { feedVideoCoordinator, type PendingReelHandoff } from '../lib/feedVideoCoordinator';

export const SYSTEM_ACCOUNT = {
  id: 'a73098f5-afc5-495a-a094-cad468b70ded',
  username: 'anime_archive',
  avatar_url: DEFAULT_USER_AVATAR_SVG,
  points: 0,
  xp: 0,
  level: 1,
};

const toDeterministicUuid = (rawId: string): string => {
  const clean = String(rawId || '').trim();
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clean)) {
    return clean.toLowerCase();
  }
  let h1 = 0xdeadbeef ^ clean.length;
  let h2 = 0x41c6ce57 ^ clean.length;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
  const tail = (hex1 + hex2).slice(0, 12).padEnd(12, '0');
  return `a73098f5-afc5-495a-a094-${tail}`;
};

export interface ReelData {
  id: string;
  videoUrl: string;
  video_url?: string;
  author: string;
  username?: string;
  avatar: string;
  desc: string;
  caption?: string;
  likes: number;
  likes_count?: number;
  comments: number;
  comments_count?: number;
  isLikedByMe?: boolean;
}

const mapDatabaseRowToReel = (row: any, authorProfileMap?: Record<string, any>): EvaReel => {
  const rawAuthorId = String(
    row.users?.id || row.profiles?.id || row.user_id || row.author_id || row.author?.id || SYSTEM_ACCOUNT.id
  );
  const isSystemAccount = rawAuthorId.toLowerCase() === SYSTEM_ACCOUNT.id.toLowerCase();

  const authorId = isSystemAccount ? SYSTEM_ACCOUNT.id : rawAuthorId;
  const hydratedProfile = authorProfileMap?.[authorId.toLowerCase()] || null;

  const authorUsername = isSystemAccount
    ? pickAuthenticName(hydratedProfile?.display_name, hydratedProfile?.username) || SYSTEM_ACCOUNT.username
    : pickAuthenticName(
        hydratedProfile?.display_name,
        hydratedProfile?.username,
        row.profiles?.display_name,
        row.profiles?.username,
        row.users?.display_name,
        row.users?.username,
        row.user?.display_name,
        row.user?.username,
        row.username,
        row.user_name,
        row.author_name,
        row.author?.username
      ) || 'مستخدم';

  const authorAvatar = isSystemAccount
    ? hydratedProfile?.avatar_url ||
      hydratedProfile?.avatar ||
      row.user_avatar ||
      row.users?.avatar_url ||
      SYSTEM_ACCOUNT.avatar_url
    : hydratedProfile?.avatar_url ||
      hydratedProfile?.avatar ||
      row.profiles?.avatar_url ||
      row.users?.avatar_url ||
      row.user?.avatar_url ||
      row.user_avatar ||
      row.author_avatar ||
      row.avatar_url ||
      row.author?.avatar ||
      SYSTEM_ACCOUNT.avatar_url;

  const rawPoints =
    hydratedProfile?.points ??
    hydratedProfile?.xp ??
    row.profiles?.points ??
    row.profiles?.xp ??
    row.users?.points ??
    row.users?.xp ??
    row.user?.points ??
    row.user?.xp ??
    row.author?.points ??
    row.author?.xp;

  const rawLevel =
    hydratedProfile?.level ??
    row.profiles?.level ??
    row.users?.level ??
    row.user?.level ??
    row.author?.level ??
    row.user_level;

  const resolvedLevelInfo = resolveUserLevelInfo({
    points: rawPoints,
    level: rawLevel,
  });
  const authorPoints =
    rawPoints !== undefined && rawPoints !== null && Number.isFinite(Number(rawPoints))
      ? Math.max(0, Number(rawPoints))
      : undefined;
  const authorLevel = resolvedLevelInfo.level;

  const extractedMediaUrl = getMediaUrl(row) || '';
  const resolvedVideoUrl =
    optimizeCloudinaryVideoUrl(getFullVideoUrl(extractedMediaUrl) || extractedMediaUrl) || extractedMediaUrl;
  const resolvedThumbUrl =
    row.thumbnail_url ||
    row.poster_url ||
    row.thumbnailUrl ||
    generateCloudinaryVideoPoster(extractedMediaUrl) ||
    '';

  const likesVal =
    typeof row.likes_count === 'number'
      ? row.likes_count
      : Array.isArray(row.eva_reel_likes)
        ? row.eva_reel_likes.length
        : Number(row.likes_count ?? row.likes ?? 0);

  return {
    id: String(row.id),
    user_id: authorId,
    username: authorUsername,
    user_avatar: authorAvatar,
    authorId,
    author: {
      id: authorId,
      username: authorUsername,
      displayName: hydratedProfile?.full_name || hydratedProfile?.name || row.display_name || authorUsername,
      avatar: authorAvatar,
      bio: hydratedProfile?.bio || '',
      followers: 0,
      following: 0,
      isVerified: Boolean(hydratedProfile?.is_verified || hydratedProfile?.isVerified || row.is_verified || isSystemAccount),
      joinedDate: row.created_at || new Date().toISOString(),
      status: 'online',
      ...(authorPoints !== undefined ? { points: authorPoints, xp: authorPoints } : { xp: 0 }),
      level: authorLevel,
    },
    video_url: resolvedVideoUrl,
    videoUrl: resolvedVideoUrl,
    thumbnailUrl: resolvedThumbUrl,
    caption: row.caption || row.content || row.description || row.title || '',
    content: row.content || row.caption || row.description || row.title || '',
    audioTrack: row.audio_track || row.audioTrack || 'الصوت الأصلي - вιѕнσ',
    likes: likesVal,
    likes_count: likesVal,
    isLikedByMe: Boolean(row.isLikedByMe || row.is_liked),
    commentsCount: Number(row.comments_count ?? row.commentsCount ?? row.comments ?? 0),
    comments: Array.isArray(row.comments) ? row.comments : [],
    shares: Number(row.shares_count ?? row.shares ?? 0),
    views: Number(row.views_count ?? row.views ?? 0),
    views_count: Number(row.views_count ?? row.views ?? 0),
    tags: Array.isArray(row.tags) ? row.tags : [],
    createdAt: row.created_at || row.createdAt || new Date().toISOString(),
    moderationStatus: row.moderation_status || row.moderationStatus || 'approved',
    moderation_status: row.moderation_status || row.moderationStatus || 'approved',
    moderationReason: row.moderation_reason || row.moderationReason || undefined,
    moderation_reason: row.moderation_reason || row.moderationReason || undefined,
    profiles: {
      id: authorId,
      username: authorUsername,
      avatar_url: authorAvatar,
      ...(authorPoints !== undefined ? { points: authorPoints, xp: authorPoints } : {}),
      level: authorLevel,
    },
    users: {
      id: authorId,
      username: authorUsername,
      avatar_url: authorAvatar,
      ...(authorPoints !== undefined ? { points: authorPoints, xp: authorPoints } : {}),
      level: authorLevel,
    },
    user: {
      id: authorId,
      username: authorUsername,
      avatar_url: authorAvatar,
      ...(authorPoints !== undefined ? { points: authorPoints, xp: authorPoints } : {}),
      level: authorLevel,
    },
  } as any;
};

const REELS_PAGE_SIZE = 12;
const REELS_FEED_CACHE_KEY = 'bisho_reels_feed_cache_v1';
let cachedReelsRows: any[] = [];
let hasReelsInitialized = false;
let cachedReelsOffset = 0;
let cachedReelsHasMore = true;

const writeReelsSessionCache = (rows: any[]) => {
  try {
    sessionStorage.setItem(REELS_FEED_CACHE_KEY, JSON.stringify(rows.slice(0, REELS_PAGE_SIZE)));
  } catch {}
};

export const ReelsScreen: React.FC<{
  currentUser?: any;
  onNavigateProfile?: (id: string) => void;
  isTabActive?: boolean;
}> = ({
  currentUser: propCurrentUser,
  onNavigateProfile,
  isTabActive = true,
}) => {
  const {
    currentUser: contextUser,
    users: contextUsers,
    profilesMap: contextProfilesMap,
    activeReelIdToOpen,
    setActiveReelIdToOpen,
    openCommentsOnReelLoad,
    setOpenCommentsOnReelLoad,
    supabaseConfig,
    authInitializing,
    followingIds: contextFollowingIds,
    setActiveTab,
    registerBackHandler,
  } = useEva();

  const currentUser = propCurrentUser || contextUser;
  const [openedFromHomeFeed, setOpenedFromHomeFeed] = useState<boolean>(
    () => feedVideoCoordinator.peekPendingReelHandoff()?.origin === 'feed'
  );
  const pinnedHandoffReelRef = useRef<any | null>(null);

  const [reels, setReels] = useState<any[]>(() => {
    if (cachedReelsRows.length > 0) return cachedReelsRows;
    try {
      const raw = sessionStorage.getItem(REELS_FEED_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          cachedReelsRows = parsed;
          return parsed;
        }
      }
    } catch {}
    return [];
  });
  const [authorProfilesById, setAuthorProfilesById] = useState<Record<string, any>>({});
  const [isLoading, setIsLoading] = useState<boolean>(() => reels.length === 0 && cachedReelsRows.length === 0 && !hasReelsInitialized);
  const [reelsLoadError, setReelsLoadError] = useState<boolean>(false);
  const [hasMore, setHasMore] = useState<boolean>(() => cachedReelsHasMore);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [isMuted, setIsMuted] = useState<boolean>(() => {
    const pending = feedVideoCoordinator.peekPendingReelHandoff();
    if (pending) return pending.isMuted;
    return true;
  });

  const setDbReels = setReels;
  const dbReels = reels;
  const isLoadingReels = isLoading;

  const feedContainerRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const reelsSentinelRef = useRef<HTMLDivElement | null>(null);
  const pageOffsetRef = useRef<number>(cachedReelsOffset);
  const isLoadingMoreRef = useRef<boolean>(false);
  const fetchIdRef = useRef<number>(0);
  const reelsRef = useRef<any[]>(reels);
  useEffect(() => {
    reelsRef.current = reels;
  }, [reels]);

  const handleToggleGlobalMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('eva_reels_muted', String(next));
      } catch {}
      return next;
    });
  }, []);

  const handleCommentsOpened = useCallback(() => {
    setOpenCommentsOnReelLoad(false);
  }, [setOpenCommentsOnReelLoad]);

  // Immediately pause every <video> when leaving Reels tab; active Reel resumes automatically on return
  useEffect(() => {
    if (!isTabActive) {
      if (feedContainerRef.current) {
        feedContainerRef.current.querySelectorAll('video').forEach((vid) => {
          if (!vid.paused) {
            vid.pause();
          }
        });
      }
      setOpenedFromHomeFeed(false);
      pinnedHandoffReelRef.current = null;
    }
  }, [isTabActive]);

  const handleBackToHomeFeed = useCallback(() => {
    if (feedContainerRef.current) {
      feedContainerRef.current.querySelectorAll('video').forEach((vid) => {
        if (!vid.paused) {
          try {
            vid.pause();
          } catch {}
        }
      });
    }
    setOpenedFromHomeFeed(false);
    pinnedHandoffReelRef.current = null;
    setActiveTab('feed');
  }, [setActiveTab]);

  // Support device/browser back button when Reels was opened from a Home Feed Reel
  useEffect(() => {
    if (!openedFromHomeFeed || !isTabActive || !registerBackHandler) return;
    return registerBackHandler(() => {
      handleBackToHomeFeed();
      return true;
    });
  }, [openedFromHomeFeed, isTabActive, registerBackHandler, handleBackToHomeFeed]);

  const hydrateAuthorProfiles = useCallback(
    async (client: any, rows: any[]) => {
      const allIds = Array.from(
        new Set(
          rows
            .map((r) => String(r?.user_id || r?.author_id || r?.author?.id || r?.users?.id || '').trim())
            .filter((id) => Boolean(id) && id !== 'undefined' && id !== 'null')
        )
      );
      if (allIds.length === 0) return;

      const uuidIds = allIds.filter((id) => isValidUuid(id));
      try {
        const [profilesRes, evaUsersRes] = await Promise.allSettled([
          uuidIds.length > 0
            ? client.from('profiles').select('*').in('id', uuidIds)
            : Promise.resolve({ data: null, error: null }),
          client.from('eva_users').select('*').in('id', allIds),
        ]);

        const nextMap: Record<string, any> = {};
        const mergeProfileRow = (p: any) => {
          if (!p?.id) return;
          const key = String(p.id).toLowerCase();
          const prev = nextMap[key] || {};
          const hasPts = p.points !== undefined && p.points !== null && !Number.isNaN(Number(p.points));
          const hasXp = p.xp !== undefined && p.xp !== null && !Number.isNaN(Number(p.xp));
          nextMap[key] = {
            ...prev,
            ...p,
            points: hasPts ? Number(p.points) : prev.points,
            xp: hasXp ? Number(p.xp) : prev.xp,
            level:
              p.level !== undefined && p.level !== null && Number.isFinite(Number(p.level))
                ? Number(p.level)
                : prev.level,
            username: p.username || prev.username,
            avatar_url: p.avatar_url || p.avatar || prev.avatar_url,
            is_private:
              typeof prev.is_private === 'boolean'
                ? prev.is_private
                : typeof p.is_private === 'boolean'
                ? p.is_private
                : undefined,
          };
        };

        if (profilesRes.status === 'fulfilled' && !profilesRes.value.error && Array.isArray(profilesRes.value.data)) {
          profilesRes.value.data.forEach((p: any) => {
            mergeProfileRow(p);
            if (p?.id && typeof p.is_private === 'boolean') {
              setCachedProfile(String(p.id), { is_private: p.is_private });
            }
          });
        }
        if (evaUsersRes.status === 'fulfilled' && !evaUsersRes.value.error && Array.isArray(evaUsersRes.value.data)) {
          evaUsersRes.value.data.forEach(mergeProfileRow);
        }

        if (Object.keys(nextMap).length > 0) {
          setAuthorProfilesById((prev) => ({ ...prev, ...nextMap }));
        }
      } catch {}
    },
    []
  );

  const fetchReelsPage = useCallback(
    async (fromOffset: number, isInitialLoad: boolean) => {
      const client = getSupabaseClient(supabaseConfig) || supabase;
      const toOffset = fromOffset + REELS_PAGE_SIZE - 1;

      const [evaReelsRes, reelsRes, postsRes, evaPostsRes, removedIds] = await Promise.all([
        client.from('eva_reels').select('*').order('created_at', { ascending: false }).range(fromOffset, toOffset),
        client.from('reels').select('*').order('created_at', { ascending: false }).range(fromOffset, toOffset),
        client.from('posts').select('*').order('created_at', { ascending: false }).range(fromOffset, toOffset),
        client.from('eva_posts').select('*').order('created_at', { ascending: false }).range(fromOffset, toOffset),
        fetchRemovedPostIds(client),
      ]);

      const combined: any[] = [];
      const seenIds = new Set<string>();

      const collectValidMediaRows = (rows: any[] | null | undefined, requireVideoIfPosts = false) => {
        if (!Array.isArray(rows)) return;
        for (const row of rows) {
          if (!row || isPixabayOrExternalItem(row)) continue;
          const rowIdStr = String(row.id || '').trim();
          if (rowIdStr && (removedIds.has(rowIdStr) || isItemHiddenInSession(rowIdStr))) continue;
          const mediaUrl = getMediaUrl(row);
          if (!mediaUrl) continue;

          if (requireVideoIfPosts) {
            const isVideoMedia =
              Boolean(row.video_url || row.videoUrl) ||
              row.media_type === 'video' ||
              row.mediaType === 'video' ||
              /\.(mp4|webm|ogg|mov)(\?|$)/i.test(mediaUrl) ||
              mediaUrl.includes('/video/upload/') ||
              mediaUrl.includes('eva_videos');
            if (!isVideoMedia) continue;
          }

          const key = String(row.id || mediaUrl);
          if (!seenIds.has(key)) {
            seenIds.add(key);
            combined.push({
              ...row,
              video_url: mediaUrl,
              videoUrl: mediaUrl,
            });
          }
        }
      };

      collectValidMediaRows(evaReelsRes.data, false);
      collectValidMediaRows(reelsRes.data, false);
      collectValidMediaRows(postsRes.data, true);
      collectValidMediaRows(evaPostsRes.data, true);

      if (combined.length === 0 && isInitialLoad) {
        collectValidMediaRows(postsRes.data, false);
        collectValidMediaRows(evaPostsRes.data, false);
      }

      const anyTableHitPageCap = [
        evaReelsRes.data,
        reelsRes.data,
        postsRes.data,
        evaPostsRes.data,
      ].some((arr) => Array.isArray(arr) && arr.length >= REELS_PAGE_SIZE);

      return {
        items: isInitialLoad ? shuffleArray(combined) : combined,
        hasMoreNext: anyTableHitPageCap,
        client,
      };
    },
    [supabaseConfig]
  );

  const fetchInitialReels = useCallback(
    async (isManualRetry = false) => {
      const myFetchId = ++fetchIdRef.current;
      if (reelsRef.current.length === 0 && cachedReelsRows.length === 0) {
        setIsLoading(true);
      } else if (isManualRetry && reelsRef.current.length === 0) {
        setIsLoading(true);
      }
      setReelsLoadError(false);

      const runWithTimeout = async () => {
        return await Promise.race([
          fetchReelsPage(0, true),
          new Promise<never>((_, reject) =>
            window.setTimeout(() => reject(new Error('REELS_FETCH_TIMEOUT')), 12000)
          ),
        ]);
      };

      try {
        let result: Awaited<ReturnType<typeof fetchReelsPage>>;
        try {
          result = await runWithTimeout();
        } catch {
          await new Promise((resolve) => window.setTimeout(resolve, 800));
          if (myFetchId !== fetchIdRef.current) return;
          result = await runWithTimeout();
        }

        if (myFetchId !== fetchIdRef.current) return;

        const { items, hasMoreNext, client } = result;
        hasReelsInitialized = true;
        setReelsLoadError(false);
        pageOffsetRef.current = REELS_PAGE_SIZE;
        cachedReelsOffset = REELS_PAGE_SIZE;
        cachedReelsHasMore = hasMoreNext;
        setHasMore(hasMoreNext);

        if (items.length > 0 || reelsRef.current.length === 0) {
          const pinned = pinnedHandoffReelRef.current;
          let finalList = items;
          if (pinned) {
            const pinnedId = String(pinned.id || '');
            const pinnedUrl = String(pinned.video_url || pinned.videoUrl || pinned.media_url || '');
            const existingMatch = items.find(
              (r) =>
                (pinnedId && String(r?.id) === pinnedId) ||
                (pinnedUrl && String(r?.video_url || r?.videoUrl || r?.media_url || '') === pinnedUrl)
            );
            const topItem = existingMatch ? { ...pinned, ...existingMatch } : pinned;
            const rest = items.filter(
              (r) =>
                (!pinnedId || String(r?.id) !== pinnedId) &&
                (!pinnedUrl || String(r?.video_url || r?.videoUrl || r?.media_url || '') !== pinnedUrl)
            );
            finalList = [topItem, ...rest];
          }
          cachedReelsRows = finalList;
          setReels(finalList);
          if (finalList.length > 0) {
            writeReelsSessionCache(finalList);
          }
        }
        void hydrateAuthorProfiles(client, items);
      } catch (err) {
        if (myFetchId !== fetchIdRef.current) return;
        console.error('Supabase Reels Fetch Error:', err);
        if (reelsRef.current.length === 0 && cachedReelsRows.length === 0) {
          setReelsLoadError(true);
        }
      } finally {
        if (myFetchId === fetchIdRef.current) {
          setIsLoading(false);
        }
      }
    },
    [fetchReelsPage, hydrateAuthorProfiles]
  );

  useEffect(() => {
    if (authInitializing) return;

    if (!hasReelsInitialized || cachedReelsRows.length === 0 || reelsRef.current.length === 0) {
      void fetchInitialReels(false);
    } else {
      setIsLoading(false);
    }

    const handleNewReel = (e: any) => {
      const created = e.detail;
      if (created && getMediaUrl(created)) {
        setReels((prev) => {
          const next = [created, ...prev.filter((r) => String(r.id) !== String(created.id))];
          cachedReelsRows = next;
          writeReelsSessionCache(next);
          return next;
        });
      } else {
        void fetchInitialReels(false);
      }
    };

    const handleDeletedReelEvent = (e: any) => {
      const deletedId = String(e?.detail?.reelId || e?.detail?.id || '');
      if (!deletedId) return;
      setReels((prev) => {
        const next = prev.filter((r) => String(r.id) !== deletedId);
        cachedReelsRows = next;
        writeReelsSessionCache(next);
        return next;
      });
    };

    window.addEventListener('eva_reel_created', handleNewReel);
    window.addEventListener('eva_reel_deleted', handleDeletedReelEvent);
    window.addEventListener('eva_post_deleted', handleDeletedReelEvent);
    window.addEventListener('bisho_item_hidden', handleDeletedReelEvent);
    return () => {
      window.removeEventListener('eva_reel_created', handleNewReel);
      window.removeEventListener('eva_reel_deleted', handleDeletedReelEvent);
      window.removeEventListener('eva_post_deleted', handleDeletedReelEvent);
      window.removeEventListener('bisho_item_hidden', handleDeletedReelEvent);
    };
  }, [authInitializing, fetchInitialReels]);

  const handleLoadMoreReels = useCallback(async () => {
    if (isLoadingMoreRef.current || !hasMore) return;
    isLoadingMoreRef.current = true;
    setIsLoadingMore(true);
    try {
      const nextOffset = pageOffsetRef.current;
      const { items, hasMoreNext, client } = await fetchReelsPage(nextOffset, false);
      pageOffsetRef.current = nextOffset + REELS_PAGE_SIZE;
      cachedReelsOffset = pageOffsetRef.current;
      cachedReelsHasMore = hasMoreNext && items.length > 0;
      setHasMore(cachedReelsHasMore);

      if (items.length > 0) {
        setReels((prev) => {
          const existingIds = new Set(prev.map((r) => String(r.id)));
          const uniqueMore = items.filter((r) => !existingIds.has(String(r.id)));
          if (uniqueMore.length === 0) return prev;
          const next = [...prev, ...uniqueMore];
          cachedReelsRows = next;
          return next;
        });
        void hydrateAuthorProfiles(client, items);
      }
    } catch (err) {
      console.warn('Reels pagination notice:', err);
    } finally {
      isLoadingMoreRef.current = false;
      setIsLoadingMore(false);
    }
  }, [hasMore, fetchReelsPage, hydrateAuthorProfiles]);

  const mergedAuthorProfileMap = useMemo(() => {
    const map: Record<string, any> = { ...authorProfilesById };

    const mergeNonAuthoritative = (u: any) => {
      if (!u?.id) return;
      const key = String(u.id).toLowerCase();
      const prev = map[key] || {};
      const prevPts = Number(prev.points ?? prev.xp);
      const nextPts = Number(u.points ?? u.xp);
      const bestPoints =
        Number.isFinite(prevPts) && Number.isFinite(nextPts)
          ? Math.max(prevPts, nextPts)
          : Number.isFinite(nextPts)
          ? nextPts
          : Number.isFinite(prevPts)
          ? prevPts
          : undefined;
      map[key] = {
        ...prev,
        ...u,
        ...(bestPoints !== undefined ? { points: bestPoints, xp: bestPoints } : {}),
      };
    };

    if (Array.isArray(contextUsers)) {
      contextUsers.forEach(mergeNonAuthoritative);
    }

    if (contextProfilesMap && typeof contextProfilesMap === 'object') {
      Object.values(contextProfilesMap).forEach(mergeNonAuthoritative);
    }

    if (currentUser?.id) {
      const key = String(currentUser.id).toLowerCase();
      const curPts = (currentUser as any).points ?? currentUser.xp;
      map[key] = {
        ...map[key],
        ...currentUser,
        ...(curPts !== undefined && curPts !== null && Number.isFinite(Number(curPts))
          ? { points: Math.max(0, Number(curPts)), xp: Math.max(0, Number(curPts)) }
          : {}),
      };
    }

    return map;
  }, [authorProfilesById, contextUsers, contextProfilesMap, currentUser]);

  const displayReels = useMemo(() => {
    const seenReelIds = new Set<string>();
    return dbReels
      .filter((r: any) => {
        const rid = String(r?.id || '').trim();
        if (!rid || seenReelIds.has(rid) || isPostLocallyRemoved(rid) || isItemHiddenInSession(rid) || !getMediaUrl(r)) {
          return false;
        }

        const authorId = String(
          r.user_id || r.author_id || r.authorId || r.author?.id || r.users?.id || ''
        ).trim();
        const authorProfile = authorId
          ? mergedAuthorProfileMap[authorId.toLowerCase()] || getCachedProfile(authorId)
          : null;
        const isAuthorPrivate = Boolean(
          authorProfile?.is_private ?? r.profiles?.is_private ?? r.author?.is_private ?? false
        );

        if (
          !canViewUserContent(
            { id: authorId, is_private: isAuthorPrivate },
            currentUser?.id,
            contextFollowingIds
          )
        ) {
          return false;
        }

        if (!isApprovedOrOwnedByUser(r, currentUser?.id, currentUser?.role)) {
          return false;
        }

        seenReelIds.add(rid);
        return true;
      })
      .map((r: any) => {
        const mapped = mapDatabaseRowToReel(r, mergedAuthorProfileMap);
        const mediaUrl = getMediaUrl(r) || mapped.video_url || mapped.videoUrl;
        return {
          ...r,
          ...mapped,
          video_url: mediaUrl,
          videoUrl: mediaUrl,
        };
      });
  }, [dbReels, mergedAuthorProfileMap, currentUser?.id, currentUser?.role, contextFollowingIds]);

  // Place the tapped Home Feed Reel cleanly at index 0 with all other Reels right below it,
  // auto-unmuted, and scrolled immediately into view
  const ensureHandoffInReels = useCallback((handoff: PendingReelHandoff | null) => {
    if (!handoff || !handoff.videoUrl) return;
    if (handoff.origin === 'feed') {
      setOpenedFromHomeFeed(true);
    }
    setIsMuted(handoff.isMuted);
    try {
      localStorage.setItem('eva_reels_muted', String(handoff.isMuted));
    } catch {}

    const targetId = String(handoff.id || '');
    const targetUrl = String(handoff.videoUrl || '');
    const fallbackRow = {
      ...(handoff.postSnapshot || {}),
      id: targetId,
      video_url: targetUrl,
      videoUrl: targetUrl,
      media_url: targetUrl,
      moderation_status: 'approved',
    };

    setDbReels((prev) => {
      const existingMatch = prev.find(
        (r) =>
          (targetId && String(r?.id) === targetId) ||
          (targetUrl && String(r?.video_url || r?.videoUrl || r?.media_url || '') === targetUrl)
      );
      const topRow = existingMatch
        ? {
            ...fallbackRow,
            ...existingMatch,
            video_url: existingMatch.video_url || existingMatch.videoUrl || targetUrl,
            videoUrl: existingMatch.videoUrl || existingMatch.video_url || targetUrl,
          }
        : fallbackRow;
      pinnedHandoffReelRef.current = topRow;

      const rest = prev.filter(
        (r) =>
          (!targetId || String(r?.id) !== targetId) &&
          (!targetUrl || String(r?.video_url || r?.videoUrl || r?.media_url || '') !== targetUrl)
      );
      return [topRow, ...rest];
    });

    setActiveIndex(0);
    if (feedContainerRef.current) {
      feedContainerRef.current.scrollTop = 0;
    }
    requestAnimationFrame(() => {
      if (feedContainerRef.current) {
        feedContainerRef.current.scrollTop = 0;
      }
      setActiveIndex(0);
    });
  }, []);

  useEffect(() => {
    ensureHandoffInReels(feedVideoCoordinator.peekPendingReelHandoff());
    return feedVideoCoordinator.subscribeHandoff((handoff) => {
      ensureHandoffInReels(handoff);
    });
  }, [ensureHandoffInReels]);

  // Deep link to a specific reel if requested (e.g., from Home Feed, Notifications, or Profile)
  useEffect(() => {
    const pendingHandoff = feedVideoCoordinator.peekPendingReelHandoff();
    const targetId = activeReelIdToOpen || pendingHandoff?.id || null;
    if (!targetId || displayReels.length === 0) return;

    let targetIdx = displayReels.findIndex((r) => String(r.id) === String(targetId));
    if (targetIdx === -1 && pendingHandoff?.videoUrl) {
      targetIdx = displayReels.findIndex(
        (r) => String(r.video_url || r.videoUrl || '') === String(pendingHandoff.videoUrl)
      );
    }

    if (targetIdx !== -1) {
      setActiveIndex(targetIdx);
      const targetEl = itemRefs.current.get(targetIdx);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'auto' });
      } else if (targetIdx === 0 && feedContainerRef.current) {
        feedContainerRef.current.scrollTop = 0;
      }
      if (activeReelIdToOpen) {
        setActiveReelIdToOpen(null);
      }
    }
  }, [activeReelIdToOpen, displayReels, setActiveReelIdToOpen]);

  // Single centralized IntersectionObserver (threshold: 0.72) to track active Reel cleanly
  useEffect(() => {
    const container = feedContainerRef.current;
    if (!container || displayReels.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.72) {
            const idxAttr = entry.target.getAttribute('data-reel-index');
            if (idxAttr !== null) {
              const parsed = parseInt(idxAttr, 10);
              if (!Number.isNaN(parsed)) {
                setActiveIndex(parsed);
              }
            }
          }
        });
      },
      {
        root: container,
        threshold: 0.72,
      }
    );

    itemRefs.current.forEach((el) => {
      if (el) observer.observe(el);
    });

    return () => {
      observer.disconnect();
    };
  }, [displayReels.length]);

  // Automatic chunked pagination sentinel near the bottom of Reels
  useEffect(() => {
    const container = feedContainerRef.current;
    const sentinel = reelsSentinelRef.current;
    if (!container || !sentinel || !hasMore) return;

    const sentinelObserver = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void handleLoadMoreReels();
        }
      },
      {
        root: container,
        rootMargin: '400px 0px',
        threshold: 0.01,
      }
    );

    sentinelObserver.observe(sentinel);
    return () => sentinelObserver.disconnect();
  }, [hasMore, handleLoadMoreReels, displayReels.length]);

  const handleUpdateReelLikes = useCallback((reelId: string, likesCount: number, isLiked: boolean) => {
    setDbReels((prev) => {
      const next = prev.map((r) =>
        String(r.id) === String(reelId)
          ? { ...r, likes: likesCount, likes_count: likesCount, isLikedByMe: isLiked }
          : r
      );
      cachedReelsRows = next;
      return next;
    });
  }, []);

  const handleUpdateReelViews = useCallback((reelId: string, viewsCount: number) => {
    setDbReels((prev) => {
      const next = prev.map((r) =>
        String(r.id) === String(reelId) ? { ...r, views: viewsCount, views_count: viewsCount } : r
      );
      cachedReelsRows = next;
      return next;
    });
  }, []);

  const handleDeleteReel = useCallback((reelId: string) => {
    const cleanId = String(reelId);
    setReels((prev) => {
      const next = prev.filter((r) => String(r.id) !== cleanId);
      cachedReelsRows = next;
      return next;
    });
  }, []);

  return (
    <div
      ref={feedContainerRef}
      className="w-full h-[100dvh] snap-y snap-mandatory overflow-y-scroll bg-black no-scrollbar relative scroll-container smooth-gpu"
    >
      {displayReels.length > 0 ? (
        <>
          {displayReels.map((reel, index) => (
            <div
              key={reel.id}
              data-reel-index={index}
              ref={(el) => {
                if (el) {
                  itemRefs.current.set(index, el);
                } else {
                  itemRefs.current.delete(index);
                }
              }}
              className="w-full h-[100dvh] snap-start snap-always relative shrink-0 smooth-gpu"
            >
              <ReelPlayer
                reel={reel}
                isActive={index === activeIndex}
                isTabActive={isTabActive}
                isUpcoming={index === activeIndex + 1}
                isGlobalMuted={isMuted}
                toggleGlobalMute={handleToggleGlobalMute}
                isMuted={isMuted}
                setIsMuted={setIsMuted}
                currentUser={currentUser}
                onUpdateReelLikes={handleUpdateReelLikes}
                onUpdateReelViews={handleUpdateReelViews}
                onDeleteReel={handleDeleteReel}
                autoOpenComments={index === activeIndex && openCommentsOnReelLoad}
                onCommentsOpened={handleCommentsOpened}
                onNavigateProfile={onNavigateProfile}
                onBackToFeed={openedFromHomeFeed ? handleBackToHomeFeed : undefined}
              />
            </div>
          ))}

          {hasMore && (
            <div
              ref={reelsSentinelRef}
              className="w-full h-16 shrink-0 flex items-center justify-center bg-black text-white/70 text-xs"
            >
              {isLoadingMore && (
                <div className="w-6 h-6 border-2 border-fuchsia-500 border-t-transparent rounded-full animate-spin" />
              )}
            </div>
          )}
        </>
      ) : (
        <div className="flex flex-col items-center justify-center h-full text-white gap-3 px-6">
          {isLoadingReels ? (
            <div className="w-full max-w-sm h-[72vh] rounded-[24px] skeleton-shimmer border border-white/[0.06] flex flex-col justify-end p-5 gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-white/10" />
                <div className="space-y-2 flex-1">
                  <div className="w-28 h-3 rounded-full bg-white/15" />
                  <div className="w-40 h-2.5 rounded-full bg-white/10" />
                </div>
              </div>
              <div className="w-3/4 h-3 rounded-full bg-white/10" />
            </div>
          ) : reelsLoadError ? (
            <div className="w-full max-w-xs rounded-[24px] bg-white/[0.05] border border-white/[0.1] p-6 flex flex-col items-center text-center gap-3">
              <p className="text-white text-sm font-semibold">تعذر تحميل مقاطع Bishot — إعادة المحاولة</p>
              <button
                type="button"
                onClick={() => void fetchInitialReels(true)}
                className="h-10 px-6 rounded-full bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white font-semibold text-xs active:scale-95 transition-transform cursor-pointer"
              >
                إعادة المحاولة
              </button>
            </div>
          ) : (
            <p className="text-white/60 text-sm">لا توجد مقاطع Bishot بعد</p>
          )}
        </div>
      )}
    </div>
  );
};

export const ReelsFeed = ReelsScreen;
export default ReelsScreen;
