import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { useEva } from '../context/EvaContext';
import { useEvaProfile } from '../context/EvaProfileContext';
import { EvaReel } from '../types';
import { LevelBadge, resolveUserLevelInfo } from './LevelBadge';
import { OfficialEvaBadge } from './OfficialEvaBadge';
import { FounderBadge, isFounderAccount } from './FounderBadge';
import { CommentsModal } from './CommentsModal';
import { getFallbackVideoUrl } from '../services/reelsStorage';
import { sendNotification as dispatchGlobalNotification } from '../services/notificationService';
import {
  getSupabaseClient,
  getStoredUserLikes,
  getStoredUserLikedReels,
  saveStoredUserLikedReels,
  getLikedReelsFromStorage,
  saveLikedReelsToStorage,
  getFullVideoUrl,
} from '../lib/supabase';
import { getMediaUrl, getAvatarOrDefault, DEFAULT_USER_AVATAR_SVG } from '../lib/normalize';
import { getCachedProfile } from '../lib/profileCache';
import { resolveRealAuthorName, pickAuthenticName } from '../lib/usernameUtils';
import { feedVideoCoordinator } from '../lib/feedVideoCoordinator';
import {
  Heart,
  Plus,
  Check,
  Play,
  Pause,
  X,
  Volume2,
  VolumeX,
  User,
  MoreVertical,
  Trash2,
  Flag,
  Copy,
  ArrowRight,
} from 'lucide-react';
import { optimizeCloudinaryVideoUrl, generateCloudinaryVideoPoster } from '../services/cloudinaryService';
import { ContentOptionsSheet } from './ContentOptionsSheet';
import { isPendingReviewItem } from '../lib/mediaModeration';
import { PendingReviewBadge } from './InlineModerationAlert';

const formatMediaTime = (seconds: number): string => {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const totalSec = Math.floor(seconds);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
};

export interface ReelPlayerProps {
  reel: EvaReel;
  isActive: boolean;
  isTabActive?: boolean;
  isUpcoming?: boolean;
  onOpenUpload?: () => void;
  isGlobalMuted?: boolean;
  toggleGlobalMute?: () => void;
  isMuted?: boolean;
  setIsMuted?: React.Dispatch<React.SetStateAction<boolean>>;
  currentUser?: any;
  onUpdateReelLikes?: (reelId: string, likesCount: number, isLiked: boolean) => void;
  onUpdateReelViews?: (reelId: string, viewsCount: number) => void;
  onDeleteReel?: (reelId: string) => void;
  autoOpenComments?: boolean;
  onCommentsOpened?: () => void;
  onNavigateProfile?: (userId: string) => void;
  onBackToFeed?: () => void;
}

const ReelPlayerComponent: React.FC<ReelPlayerProps> = ({
  reel,
  isActive,
  isTabActive = true,
  isUpcoming = false,
  isGlobalMuted = false,
  toggleGlobalMute,
  isMuted: propIsMuted,
  setIsMuted: propSetIsMuted,
  currentUser: propCurrentUser,
  onUpdateReelLikes,
  onUpdateReelViews,
  onDeleteReel,
  autoOpenComments = false,
  onCommentsOpened,
  onNavigateProfile,
  onBackToFeed,
}) => {
  const shouldPlay = Boolean(isActive && isTabActive);
  const [isMuted, setIsMuted] = useState<boolean>(() =>
    propIsMuted !== undefined ? propIsMuted : isGlobalMuted !== undefined ? isGlobalMuted : true
  );

  useEffect(() => {
    if (propIsMuted !== undefined) {
      setIsMuted(propIsMuted);
    } else if (isGlobalMuted !== undefined) {
      setIsMuted(isGlobalMuted);
    }
  }, [propIsMuted, isGlobalMuted]);

  const {
    toggleLikeReel,
    addReelComment,
    currentUser: contextUser,
    session: evaSession,
    users: contextUsers,
    profilesMap,
    setActiveTab,
    setIsReelCommentsOpen,
    openUserProfile,
    showToast,
    toggleFollowUser,
    isUserFollowing,
    sendNotification,
    setActiveShareTarget,
    supabaseConfig,
    requireAuth,
    registerBackHandler,
  } = useEva();

  const { isOfficialEvaUser, evaName, evaAvatar, hasCustomEvaAvatar } = useEvaProfile();
  const currentUser = propCurrentUser || contextUser;

  const activeUserId = useMemo(() => {
    if (currentUser?.id) return String(currentUser.id);
    try {
      const saved = localStorage.getItem('eva_persistent_user_session') || localStorage.getItem('eva_session_user');
      if (saved) {
        const u = JSON.parse(saved);
        if (u?.id) return String(u.id);
      }
      let deviceId = localStorage.getItem('eva_device_user_id');
      if (!deviceId) {
        deviceId = 'user_' + Math.random().toString(36).substring(2, 9);
        localStorage.setItem('eva_device_user_id', deviceId);
      }
      return deviceId;
    } catch {
      return 'test_user_123';
    }
  }, [currentUser?.id]);

  const videoRef = useRef<HTMLVideoElement>(null);

  // Use the robust URL extraction method for legacy data
  const rawMediaUrl = getMediaUrl(reel);

  const mediaUrl = useMemo(() => {
    if (!rawMediaUrl) return null;
    return optimizeCloudinaryVideoUrl(rawMediaUrl) || rawMediaUrl;
  }, [rawMediaUrl]);

  const [activeVideoSrc, setActiveVideoSrc] = useState<string>(() => mediaUrl || '');

  useEffect(() => {
    setActiveVideoSrc(mediaUrl || '');
  }, [mediaUrl]);

  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [isVideoLoaded, setIsVideoLoaded] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [hasError, setHasError] = useState<boolean>(false);
  const [showHeartPop, setShowHeartPop] = useState<boolean>(false);
  const [heartBurstPos, setHeartBurstPos] = useState<{ x: number; y: number } | null>(null);
  const [heartBurstKey, setHeartBurstKey] = useState<number>(0);
  const [showPlayPulse, setShowPlayPulse] = useState<boolean>(false);
  const [playbackProgress, setPlaybackProgress] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [isScrubbing, setIsScrubbing] = useState<boolean>(false);
  const [scrubTime, setScrubTime] = useState<number>(0);
  const [isLandscapeVideo, setIsLandscapeVideo] = useState<boolean>(false);
  const [isCommentsDrawerOpen, setIsCommentsDrawerOpen] = useState<boolean>(false);
  const [liveCommentsCount, setLiveCommentsCount] = useState<number | null>(null);
  const lastTapTimeRef = useRef<number>(0);
  const singleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const playPulseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heartPopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrubTrackRef = useRef<HTMLDivElement | null>(null);
  const isScrubbingRef = useRef<boolean>(false);
  const wasPlayingBeforeScrubRef = useRef<boolean>(false);
  const lastScrubEndAtRef = useRef<number>(0);
  const pendingSeekRafRef = useRef<number | null>(null);
  const pendingSeekTimeRef = useRef<number | null>(null);
  const playbackRafRef = useRef<number | null>(null);

  // Auto-open comments drawer when deep-linked from a comment notification
  useEffect(() => {
    if (autoOpenComments && reel?.id) {
      setIsCommentsDrawerOpen(true);
      setIsReelCommentsOpen(true);
      onCommentsOpened?.();
    }
  }, [autoOpenComments, reel?.id, setIsReelCommentsOpen, onCommentsOpened]);

  const [hasLiked, setHasLiked] = useState<boolean>(false);
  const [isLiked, setIsLiked] = useState<boolean>(Boolean(reel?.isLikedByMe));
  const [likesCount, setLikesCount] = useState<number>(
    typeof reel?.likesCount === 'number'
      ? reel.likesCount
      : typeof (reel as any)?.likes_count === 'number'
      ? (reel as any).likes_count
      : 0
  );
  const [commentsList, setCommentsList] = useState<any[]>([]);

  const reelAuthorId = String(
    (reel as any)?.user_id ||
      (reel as any)?.author_id ||
      (reel as any)?.creator_id ||
      (reel as any)?.userId ||
      reel?.authorId ||
      reel?.author?.id ||
      (reel as any)?.user?.id ||
      ''
  ).trim();

  const matchedReelProfile = useMemo(() => {
    if (!reelAuthorId) return null;
    const lowerId = reelAuthorId.toLowerCase();
    return (
      profilesMap?.[reelAuthorId] ||
      profilesMap?.[lowerId] ||
      getCachedProfile(reelAuthorId) ||
      (Array.isArray(contextUsers)
        ? contextUsers.find((u) => String(u?.id || '').trim().toLowerCase() === lowerId) || null
        : null)
    );
  }, [reelAuthorId, profilesMap, contextUsers]);

  const resolvedReelAuthor = useMemo(
    () =>
      resolveRealAuthorName({
        item: reel,
        profile: matchedReelProfile,
        currentUser,
        sessionUser: evaSession?.user,
      }),
    [reel, matchedReelProfile, currentUser, evaSession?.user]
  );

  const reelAuthorEmail =
    (resolvedReelAuthor.isMe ? currentUser?.email || evaSession?.user?.email : null) ||
    matchedReelProfile?.email ||
    (reel as any)?.author?.email ||
    (reel as any)?.users?.email ||
    (reel as any)?.user?.email ||
    (reel as any)?.author_email ||
    null;

  const isOfficialEvaReelAuthor = isOfficialEvaUser(
    reelAuthorId ? String(reelAuthorId) : null,
    reelAuthorEmail
  );

  const cleanPublisherUsername =
    ((isOfficialEvaReelAuthor ? evaName : '') || resolvedReelAuthor.username || '')
      .trim()
      .replace(/^@+/, '')
      .split('@')[0]
      .trim() || 'مستخدم';
  const cleanPublisherHandle = resolvedReelAuthor.handle;
  const reelAuthorRole = String(
    (resolvedReelAuthor.isMe ? currentUser?.role : '') ||
      matchedReelProfile?.role ||
      (reel as any)?.author?.role ||
      (reel as any)?.users?.role ||
      (reel as any)?.user?.role ||
      ''
  )
    .trim()
    .toLowerCase();
  const isFounderReelAuthor = isFounderAccount({
    email: reelAuthorEmail,
    role: reelAuthorRole,
    is_founder: (matchedReelProfile as any)?.is_founder,
  });
  const isModeratorReelAuthor =
    !isFounderReelAuthor && (reelAuthorRole === 'moderator' || reelAuthorRole === 'admin');

  const avatarSrc = useMemo(() => {
    if (!reel) return '';
    if (isOfficialEvaReelAuthor && hasCustomEvaAvatar) return evaAvatar;
    return resolvedReelAuthor.avatar || '';
  }, [reel, isOfficialEvaReelAuthor, hasCustomEvaAvatar, evaAvatar, resolvedReelAuthor.avatar]);

  const reelUserId = (reel as any)?.user_id || reel?.user_id || reelAuthorId;

  // Real creator points & level synced 100% with ProfileScreen & LevelHubModal (never hardcoded Lv.99)
  const creatorLevelData = useMemo(() => {
    const authorIdStr = reelUserId ? String(reelUserId).trim().toLowerCase() : '';
    const isSelfAuthor =
      Boolean(authorIdStr) &&
      Boolean(currentUser?.id) &&
      String(currentUser.id).trim().toLowerCase() === authorIdStr;

    const liveFromMap =
      authorIdStr && profilesMap
        ? profilesMap[String(reelUserId)] || profilesMap[authorIdStr] || null
        : null;
    const liveFromUsers =
      authorIdStr && Array.isArray(contextUsers)
        ? contextUsers.find((u) => String(u.id).trim().toLowerCase() === authorIdStr) || null
        : null;

    const liveUser: any = isSelfAuthor ? currentUser : liveFromMap || liveFromUsers || null;
    const r: any = reel || {};

    const rawPoints =
      liveUser?.points ??
      liveUser?.xp ??
      r?.profiles?.points ??
      r?.profiles?.xp ??
      r?.users?.points ??
      r?.users?.xp ??
      r?.user?.points ??
      r?.user?.xp ??
      r?.author?.points ??
      r?.author?.xp;

    const rawLevel =
      liveUser?.level ??
      r?.profiles?.level ??
      r?.users?.level ??
      r?.user?.level ??
      r?.author?.level ??
      r?.user_level;

    const levelInfo = resolveUserLevelInfo({
      points: rawPoints,
      level: rawLevel,
    });

    const resolvedPoints =
      rawPoints !== undefined && rawPoints !== null && Number.isFinite(Number(rawPoints))
        ? Math.max(0, Number(rawPoints))
        : undefined;

    return {
      points: resolvedPoints,
      levelInfo,
    };
  }, [reel, reelUserId, currentUser, profilesMap, contextUsers]);

  const [isFollowing, setIsFollowing] = useState(false);
  const [isFollowingLocal, setIsFollowingLocal] = useState<boolean>(() => {
    return reelUserId ? isUserFollowing(reelUserId) : false;
  });
  const [justFollowed, setJustFollowed] = useState<boolean>(false);
  const justFollowedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (justFollowedTimerRef.current) {
        window.clearTimeout(justFollowedTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setJustFollowed(false);
    if (justFollowedTimerRef.current) {
      window.clearTimeout(justFollowedTimerRef.current);
      justFollowedTimerRef.current = null;
    }
  }, [reel?.id]);

  useEffect(() => {
    const targetUserId = (reel as any)?.user_id || reel?.user_id || reelAuthorId;
    if (!currentUser?.id || !targetUserId) {
      setIsFollowing(false);
      setIsFollowingLocal(false);
      return;
    }

    if (String(currentUser.id) === String(targetUserId)) {
      setIsFollowing(true);
      setIsFollowingLocal(true);
      return;
    }

    const initialContextFollow = isUserFollowing(targetUserId);
    setIsFollowing(initialContextFollow);
    setIsFollowingLocal(initialContextFollow);

    // Only verify follow row in DB when this Reel is active or immediately upcoming (avoid N-reel query storms)
    if (!isActive && !isUpcoming) return;

    const client = getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (!client) return;

    let isMounted = true;
    client
      .from('eva_follows')
      .select('id')
      .eq('follower_id', currentUser.id)
      .eq('following_id', targetUserId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!isMounted) return;
        if (!error && data) {
          setIsFollowing(true);
          setIsFollowingLocal(true);
        } else if (!error && !data) {
          setIsFollowing(false);
          setIsFollowingLocal(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [isActive, isUpcoming, currentUser?.id, (reel as any)?.user_id, reel?.user_id, reelAuthorId, supabaseConfig, isUserFollowing]);

  useEffect(() => {
    setHasError(false);
    setIsVideoLoaded(false);
    setIsLoading(true);
    setPlaybackProgress(0);
    setIsLandscapeVideo(false);
    setLiveCommentsCount(null);

    if (reel?.comments) {
      const formatted = reel.comments.map((c: any) => ({
        id: c.id,
        reelId: reel.id,
        authorId: c.authorId || c.author_id || c.author?.id,
        author: {
          id: c.author?.id || c.author_id || c.authorId,
          username: pickAuthenticName(c.author?.display_name, c.author?.username, c.username) || 'مستخدم',
          avatar: c.author?.avatar || '',
        },
        content: c.content,
        createdAt: c.createdAt || c.created_at || new Date().toISOString(),
      }));
      setCommentsList(formatted);
    } else {
      setCommentsList([]);
    }
  }, [reel?.id]);

  // Sync likes count when switching to a different reel
  useEffect(() => {
    if (!reel) return;
    const count = typeof reel.likesCount === 'number'
      ? reel.likesCount
      : typeof (reel as any).likes_count === 'number'
      ? (reel as any).likes_count
      : 0;
    setLikesCount(count);
  }, [reel?.id]);

  // Views tracking: local state bound to views_count
  const [viewsCount, setViewsCount] = useState<number>(() => {
    return typeof (reel as any)?.views_count === 'number'
      ? (reel as any).views_count
      : typeof (reel as any)?.viewsCount === 'number'
      ? (reel as any).viewsCount
      : 0;
  });

  useEffect(() => {
    if (!reel) return;
    const count = typeof (reel as any).views_count === 'number'
      ? (reel as any).views_count
      : typeof (reel as any).viewsCount === 'number'
      ? (reel as any).viewsCount
      : 0;
    setViewsCount(count);
  }, [reel?.id, (reel as any)?.views_count, (reel as any)?.viewsCount]);

  // 1. Tracking Logic: hasCountedView ref (initialized to false) ensures only 1 view per session for a reel
  const hasCountedView = useRef<boolean>(false);

  // Reset flag if reel instance changes
  useEffect(() => {
    hasCountedView.current = false;
  }, [reel?.id]);

  // True View Tracking: only count if user watches continuously for >= 3 seconds while Reels tab is active
  useEffect(() => {
    if (!shouldPlay || hasCountedView.current || !reel?.id) {
      return;
    }

    // Start a 3000ms timer
    const timer = setTimeout(async () => {
      hasCountedView.current = true;

      const supabase = getSupabaseClient(supabaseConfig) || getSupabaseClient();
      if (!supabase) return;

      try {
        // Fetch current views_count for this reel.id from eva_reels
        const { data: currentData, error: fetchErr } = await supabase
          .from('eva_reels')
          .select('views_count')
          .eq('id', reel.id)
          .single();

        if (fetchErr) {
          console.warn('views_count fetch notice:', fetchErr.message);
          return;
        }

        const currentViews = typeof currentData?.views_count === 'number' ? currentData.views_count : 0;
        const newViewsCount = currentViews + 1;

        // Update eva_reels by incrementing views_count by 1
        const { error: updateErr } = await supabase
          .from('eva_reels')
          .update({ views_count: newViewsCount })
          .eq('id', reel.id);

        if (updateErr) {
          console.warn('views_count update notice:', updateErr.message);
          return;
        }

        // Update local state and parent callback
        setViewsCount(newViewsCount);
        onUpdateReelViews?.(reel.id, newViewsCount);
      } catch (err) {
        console.warn('True view tracking error:', err);
      }
    }, 3000);

    // IMPORTANT: Return cleanup function that calls clearTimeout if isActive becomes false
    // before the 3 seconds are up. This prevents counting quick scrolls.
    return () => {
      clearTimeout(timer);
    };
  }, [shouldPlay, reel?.id, supabaseConfig, onUpdateReelViews]);

  // 1. Initial Load: Check if the user liked the reel ONLY when active or upcoming (zero off-screen query storm)
  useEffect(() => {
    if (!isActive && !isUpcoming) return;
    let isSubscribed = true;

    const checkInitialLikeState = async () => {
      if (!reel?.id) return;

      const supabase = getSupabaseClient(supabaseConfig) || getSupabaseClient();
      if (!supabase) return;

      const userId = currentUser?.id;

      try {
        if (userId) {
          const { data, error } = await supabase
            .from('eva_reel_likes')
            .select('id')
            .eq('reel_id', reel.id)
            .eq('user_id', userId);

          if (!isSubscribed) return;

          if (!error && data && data.length > 0) {
            setIsLiked(true);
            setHasLiked(true);
          } else if (!error) {
            setIsLiked(false);
            setHasLiked(false);
          }
        }

        // Count real likes from eva_reel_likes and check eva_reels.likes_count
        const [{ count: exactLikesCount, error: countErr }, { data: reelRow }] = await Promise.all([
          supabase
            .from('eva_reel_likes')
            .select('id', { count: 'exact', head: true })
            .eq('reel_id', reel.id),
          supabase
            .from('eva_reels')
            .select('likes_count')
            .eq('id', reel.id)
            .maybeSingle(),
        ]);

        if (!isSubscribed) return;

        if (!countErr && typeof exactLikesCount === 'number') {
          const dbCount = typeof reelRow?.likes_count === 'number' ? reelRow.likes_count : 0;
          setLikesCount(Math.max(exactLikesCount, dbCount));
        } else if (reelRow && typeof reelRow.likes_count === 'number') {
          setLikesCount(reelRow.likes_count);
        }
      } catch (err) {
        console.warn('Initial like state check notice:', err);
      }
    };

    void checkInitialLikeState();

    return () => {
      isSubscribed = false;
    };
  }, [isActive, isUpcoming, reel?.id, currentUser?.id, supabaseConfig]);

  // 3. Realtime Updates: Subscribe ONLY while this Reel is actively viewed (prevents N-channel WebSocket bloat)
  useEffect(() => {
    if (!reel?.id || !shouldPlay) return;
    const supabase = getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel(`realtime_likes_${reel.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'eva_reel_likes',
          filter: `reel_id=eq.${reel.id}`,
        },
        async (payload) => {
          // Ignore self-triggered events to preserve snappy optimistic UI
          const eventUserId = (payload.new as any)?.user_id || (payload.old as any)?.user_id;
          if (currentUser?.id && eventUserId && String(eventUserId) === String(currentUser.id)) {
            return;
          }

          const { count: exactLikesCount, error: countErr } = await supabase
            .from('eva_reel_likes')
            .select('id', { count: 'exact', head: true })
            .eq('reel_id', reel.id);

          if (!countErr && typeof exactLikesCount === 'number') {
            setLikesCount(exactLikesCount);
          }
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [shouldPlay, reel?.id, currentUser?.id, supabaseConfig]);

  const commentUserCacheRef = useRef<Record<string, { username: string; avatar: string }>>({});

  const mapRawCommentItem = useCallback(
    (item: any) => {
      const joinedUser = Array.isArray(item.user) ? item.user[0] : item.user;
      const uid = String(item.user_id || item.author_id || joinedUser?.id || '');
      const isMe = currentUser?.id && String(currentUser.id) === uid;
      const cached = commentUserCacheRef.current[uid];

      const username =
        joinedUser?.username ||
        item.username ||
        item.user_name ||
        item.author_name ||
        (isMe ? currentUser?.username : undefined) ||
        cached?.username ||
        'مستخدم';

      const avatar =
        joinedUser?.avatar_url ||
        joinedUser?.avatar ||
        item.user_avatar ||
        item.author_avatar ||
        item.avatar_url ||
        (isMe ? (currentUser as any)?.avatar_url || currentUser?.avatar || (currentUser as any)?.avatarUrl : undefined) ||
        cached?.avatar ||
        '';

      return {
        id: item.id || `com-${Date.now()}-${Math.random()}`,
        reelId: reel.id,
        user_id: uid,
        content: item.content || item.comment_text || '',
        authorId: uid,
        author: {
          id: uid,
          username,
          avatar,
        },
        createdAt: item.created_at || new Date().toISOString(),
      };
    },
    [currentUser, reel?.id]
  );

  const enrichCommentUsers = useCallback(
    async (items: any[]) => {
      const client = getSupabaseClient(supabaseConfig) || getSupabaseClient();
      if (!client || items.length === 0) return items;

      const missingIds = Array.from(
        new Set(
          items
            .filter(
              (c) =>
                c.user_id &&
                (!c.author?.username || c.author.username === 'مستخدم' || !c.author?.avatar) &&
                !commentUserCacheRef.current[c.user_id]
            )
            .map((c) => c.user_id)
        )
      );

      if (missingIds.length > 0) {
        try {
          const { data: usersData } = await client
            .from('eva_users')
            .select('id, username, avatar_url, avatar')
            .in('id', missingIds);

          if (usersData && Array.isArray(usersData)) {
            usersData.forEach((u: any) => {
              if (u?.id) {
                commentUserCacheRef.current[String(u.id)] = {
                  username: u.username || 'مستخدم',
                  avatar: u.avatar_url || u.avatar || '',
                };
              }
            });
          }
        } catch {}
      }

      return items.map((c) => {
        const cached = commentUserCacheRef.current[c.user_id];
        if (!cached) return c;
        return {
          ...c,
          author: {
            ...c.author,
            username:
              c.author?.username && c.author.username !== 'مستخدم'
                ? c.author.username
                : cached.username || c.author?.username,
            avatar: c.author?.avatar || cached.avatar || '',
          },
        };
      });
    },
    [supabaseConfig]
  );

  const fetchComments = useCallback(async () => {
    if (!reel?.id) return;
    const client = getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (!client) return;
    try {
      const { data, error } = await client
        .from('eva_comments')
        .select('*')
        .eq('reel_id', reel.id)
        .order('created_at', { ascending: true })
        .limit(20);

      if (data && !error) {
        const formatted = data.map(mapRawCommentItem);
        setCommentsList(formatted);
        const enriched = await enrichCommentUsers(formatted);
        setCommentsList(enriched);
      }
    } catch (err) {
      console.warn('Error fetching comments:', err);
    }
  }, [reel?.id, supabaseConfig, mapRawCommentItem, enrichCommentUsers]);

  // Fetch initial comments & subscribe to INSERT and DELETE on eva_comments where reel_id === reel.id
  useEffect(() => {
    if (!reel?.id || (!isActive && !isCommentsDrawerOpen)) return;

    void fetchComments();

    const client = getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (!client) return;

    const channel = client
      .channel(`realtime_comments_${reel.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'eva_comments',
          filter: `reel_id=eq.${reel.id}`,
        },
        async (payload) => {
          if (!payload.new) return;
          const mapped = mapRawCommentItem(payload.new);
          const [enriched] = await enrichCommentUsers([mapped]);

          setCommentsList((prev) => {
            if (prev.some((c) => String(c.id) === String(enriched.id))) {
              return prev;
            }
            const tempIdx = prev.findIndex(
              (c) =>
                String(c.id).startsWith('temp_') &&
                String(c.user_id || c.authorId) === String(enriched.user_id) &&
                c.content === enriched.content
            );
            if (tempIdx !== -1) {
              const next = [...prev];
              next[tempIdx] = enriched;
              return next;
            }
            return [...prev, enriched];
          });
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'eva_comments',
          filter: `reel_id=eq.${reel.id}`,
        },
        (payload) => {
          const deletedId = payload.old?.id;
          if (!deletedId) return;
          setCommentsList((prev) => prev.filter((c) => String(c.id) !== String(deletedId)));
        }
      )
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  }, [reel?.id, isActive, isCommentsDrawerOpen, supabaseConfig, fetchComments, mapRawCommentItem, enrichCommentUsers]);

  // 1. Robust Like Logic (Optimistic UI with Rollback ONLY on Error)
  const handleLike = async (e?: React.MouseEvent, fromDoubleTap = false) => {
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }

    if (!currentUser?.id) {
      requireAuth('سجّل دخولك للإعجاب بـ Bishot');
      return;
    }

    const supabase = getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (!supabase) {
      const clientErr = new Error('Supabase client is not available');
      console.error(clientErr);
      showToast(clientErr.message, clientErr.message, 'error');
      return;
    }

    // Optimistic UI update immediately
    const prevLiked = Boolean(isLiked || hasLiked);
    const prevCount = likesCount;

    const nextLiked = !prevLiked;
    const optimisticCount = Math.max(0, prevCount + (nextLiked ? 1 : -1));

    setIsLiked(nextLiked);
    setHasLiked(nextLiked);
    setLikesCount(optimisticCount);

    if (nextLiked && !fromDoubleTap) {
      setHeartBurstPos(null);
      setHeartBurstKey((k) => k + 1);
      setShowHeartPop(true);
      if (heartPopTimerRef.current) clearTimeout(heartPopTimerRef.current);
      heartPopTimerRef.current = setTimeout(() => setShowHeartPop(false), 780);
    }

    onUpdateReelLikes?.(reel.id, optimisticCount, nextLiked);

    try {
      if (!reel.user_id) {
        reel.user_id = reelAuthorId;
      }
      if (!reel.user_id && reel?.id) {
        const { data: reelRow } = await supabase
          .from('eva_reels')
          .select('user_id, author_id')
          .eq('id', reel.id)
          .maybeSingle();
        reel.user_id = reelRow?.user_id || reelRow?.author_id;
      }

      if (nextLiked) {
        // Explicit column mapping: supabase.from('eva_reel_likes').insert({ reel_id: reel.id, user_id: currentUser.id })
        const { error } = await supabase
          .from('eva_reel_likes')
          .insert({ reel_id: reel.id, user_id: currentUser.id });

        if (error && error.code !== '23505') {
          console.warn('eva_reel_likes insert notice:', error.message);
        }

        // Best-effort sync of likes_count on eva_reels (non-throwing)
        void supabase
          .from('eva_reels')
          .update({ likes_count: optimisticCount })
          .eq('id', reel.id)
          .then(() => {}, () => {});

        if (reel.user_id && currentUser.id !== reel.user_id) {
          // 1. Delete any existing like notification from this user for this reel
          await supabase.from('eva_notifications').delete().match({
            actor_id: currentUser.id,
            type: 'like',
            reel_id: reel.id
          });

          // 2. Insert the fresh notification
          await supabase.from('eva_notifications').insert({
            recipient_id: reel.user_id,
            actor_id: currentUser.id,
            type: 'like',
            reel_id: reel.id,
            is_read: false
          });
        }
      } else {
        // Unlike: Delete from eva_reel_likes where reel_id and user_id match
        const { error } = await supabase
          .from('eva_reel_likes')
          .delete()
          .eq('reel_id', reel.id)
          .eq('user_id', currentUser.id);

        if (error) {
          throw error;
        }

        // Best-effort sync of likes_count on eva_reels (non-throwing)
        void supabase
          .from('eva_reels')
          .update({ likes_count: optimisticCount })
          .eq('id', reel.id)
          .then(() => {}, () => {});

        if (reel.user_id && currentUser.id !== reel.user_id) {
          await supabase.from('eva_notifications').delete().match({
            actor_id: currentUser.id,
            recipient_id: reel.user_id,
            type: 'like',
            reel_id: reel.id
          });
        }
      }
    } catch (error: any) {
      // Log error and show toast; ONLY revert the optimistic UI state inside this error block
      console.error(error);
      const errMsg = error?.message || String(error);
      showToast(errMsg, errMsg, 'error');

      setIsLiked(prevLiked);
      setHasLiked(prevLiked);
      setLikesCount(prevCount);
      onUpdateReelLikes?.(reel.id, prevCount, prevLiked);
    }
  };

  const handleLikeToggle = handleLike;

  const handleQuickFollow = async (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();

    if (!currentUser?.id) {
      requireAuth('سجّل دخولك لمتابعة صناع المحتوى');
      return;
    }
    const targetUserId = (reel as any)?.user_id || reel?.user_id || reelAuthorId;
    if (!targetUserId || isFollowing || String(currentUser.id) === String(targetUserId)) return;

    // Optimistically update UI: switch "+" to "✓" briefly then hide smoothly
    setIsFollowing(true);
    setIsFollowingLocal(true);
    setJustFollowed(true);
    if (justFollowedTimerRef.current) {
      window.clearTimeout(justFollowedTimerRef.current);
    }
    justFollowedTimerRef.current = window.setTimeout(() => {
      setJustFollowed(false);
      justFollowedTimerRef.current = null;
    }, 1200);

    const client = getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (client) {
      try {
        const { error } = await client
          .from('eva_follows')
          .insert({ follower_id: currentUser.id, following_id: targetUserId });

        if (error && error.code !== '23505') {
          throw error;
        }

        if (String(currentUser.id) !== String(targetUserId)) {
          await client
            .from('eva_notifications')
            .insert({
              recipient_id: targetUserId,
              actor_id: currentUser.id,
              type: 'follow',
              is_read: false,
            });
        }
      } catch (error: any) {
        console.error(error);
        if (justFollowedTimerRef.current) {
          window.clearTimeout(justFollowedTimerRef.current);
          justFollowedTimerRef.current = null;
        }
        setJustFollowed(false);
        setIsFollowing(false);
        setIsFollowingLocal(false);
      }
    }
  };

  const handleFollowAuthor = handleQuickFollow;

  const handleOpenAuthorProfile = (e?: React.MouseEvent | React.TouchEvent) => {
    e?.stopPropagation();
    if (videoRef.current) videoRef.current.pause();

    const targetId = String(resolvedReelAuthor.authorId || reelAuthorId || '').trim();
    if (!targetId) return;

    if (resolvedReelAuthor.isMe) {
      setActiveTab('profile');
      return;
    }

    const targetUsername = resolvedReelAuthor.displayName;
    const targetAvatar = getAvatarOrDefault(avatarSrc, targetUsername, targetId);
    const targetLevel = creatorLevelData.levelInfo.level;
    const targetPoints = creatorLevelData.points ?? 0;

    openUserProfile({
      id: targetId,
      username: resolvedReelAuthor.username,
      full_name: targetUsername,
      display_name: targetUsername,
      handle: cleanPublisherHandle,
      email: reelAuthorEmail || '',
      avatar: targetAvatar,
      avatar_url: targetAvatar,
      bio: matchedReelProfile?.bio || (reel as any)?.users?.bio || reel?.author?.bio || 'عضو في مجتمع вιѕнσ ✨',
      level: targetLevel,
      xp: targetPoints,
      points: targetPoints,
      role: 'user',
      status: 'active',
      is_banned: false,
      isVerified: Boolean(matchedReelProfile?.isVerified || reel?.author?.isVerified),
      isVip: false,
      createdAt: reel?.createdAt || new Date().toISOString(),
      lastActiveAt: new Date().toISOString(),
      badges: [],
      stats: {
        postsCount: 0,
        commentsCount: 0,
        followersCount: 0,
        followingCount: 0,
        likesReceived: likesCount || 0,
      },
    } as any);
  };

  const handleToggleMute = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    try {
      localStorage.setItem('eva_reels_muted', String(nextMuted));
    } catch {}
    if (videoRef.current) {
      videoRef.current.muted = nextMuted;
      if (!nextMuted) videoRef.current.play().catch(() => {});
    }
    if (toggleGlobalMute) {
      toggleGlobalMute();
    }
    if (propSetIsMuted) {
      propSetIsMuted(nextMuted);
    }
  };

  const triggerHeartBurst = useCallback((coords?: { x: number; y: number } | null) => {
    setHeartBurstPos(coords || null);
    setHeartBurstKey((k) => k + 1);
    setShowHeartPop(true);
    if (heartPopTimerRef.current) clearTimeout(heartPopTimerRef.current);
    heartPopTimerRef.current = setTimeout(() => setShowHeartPop(false), 780);
  }, []);

  const togglePlay = useCallback(() => {
    const vid = videoRef.current;
    if (!vid) return;

    if (vid.paused) {
      vid.play().catch(() => {});
      setIsPlaying(true);
      setShowPlayPulse(true);
      if (playPulseTimerRef.current) clearTimeout(playPulseTimerRef.current);
      playPulseTimerRef.current = setTimeout(() => setShowPlayPulse(false), 540);
    } else {
      vid.pause();
      setIsPlaying(false);
      setShowPlayPulse(false);
    }
  }, []);

  const handleDoubleTap = (e: React.MouseEvent, coords?: { x: number; y: number } | null) => {
    e.preventDefault();
    e.stopPropagation();
    if (!currentUser?.id) {
      requireAuth('سجّل دخولك للإعجاب بـ Bishot');
      return;
    }
    triggerHeartBurst(coords);
    if (!isLiked && !hasLiked) {
      void handleLike(e, true);
    }
  };

  const handleVideoSurfaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isScrubbingRef.current || Date.now() - lastScrubEndAtRef.current < 260) {
      return;
    }
    if (isMenuOpen) {
      setIsMenuOpen(false);
      return;
    }

    const now = Date.now();
    const rect = e.currentTarget.getBoundingClientRect();
    const tapCoords = {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };

    if (now - lastTapTimeRef.current < 260) {
      if (singleTapTimerRef.current) {
        clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      lastTapTimeRef.current = 0;
      handleDoubleTap(e, tapCoords);
    } else {
      lastTapTimeRef.current = now;
      if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
      singleTapTimerRef.current = setTimeout(() => {
        singleTapTimerRef.current = null;
        togglePlay();
      }, 220);
    }
  };

  // Smooth 60fps progress tracking while active video is playing
  useEffect(() => {
    if (!shouldPlay || !isPlaying || isScrubbing) {
      if (playbackRafRef.current !== null) {
        cancelAnimationFrame(playbackRafRef.current);
        playbackRafRef.current = null;
      }
      return;
    }

    const tick = () => {
      const vid = videoRef.current;
      if (vid && !isScrubbingRef.current) {
        const cur = vid.currentTime || 0;
        const dur = vid.duration && Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 0;
        setCurrentTime(cur);
        if (dur > 0) {
          setDuration((prev) => (prev !== dur ? dur : prev));
          setPlaybackProgress(Math.min(100, Math.max(0, (cur / dur) * 100)));
        }
      }
      playbackRafRef.current = requestAnimationFrame(tick);
    };

    playbackRafRef.current = requestAnimationFrame(tick);
    return () => {
      if (playbackRafRef.current !== null) {
        cancelAnimationFrame(playbackRafRef.current);
        playbackRafRef.current = null;
      }
    };
  }, [shouldPlay, isPlaying, isScrubbing]);

  // Interactive 60fps pointer scrubbing (LTR 0% -> 100%, zero gesture conflicts)
  const getSafeDuration = useCallback((): number => {
    const vid = videoRef.current;
    if (vid?.duration && Number.isFinite(vid.duration) && vid.duration > 0) {
      return vid.duration;
    }
    return duration > 0 ? duration : 0;
  }, [duration]);

  const computeScrubRatio = useCallback((clientX: number): number => {
    const track = scrubTrackRef.current;
    if (!track) return 0;
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  }, []);

  const scheduleVideoSeek = useCallback((targetTime: number) => {
    pendingSeekTimeRef.current = targetTime;
    if (pendingSeekRafRef.current === null) {
      pendingSeekRafRef.current = requestAnimationFrame(() => {
        pendingSeekRafRef.current = null;
        const vid = videoRef.current;
        const nextTime = pendingSeekTimeRef.current;
        if (vid && nextTime !== null && Number.isFinite(nextTime)) {
          try {
            vid.currentTime = nextTime;
          } catch {}
        }
      });
    }
  }, []);

  const handleScrubPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      if (singleTapTimerRef.current) {
        clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }

      const vid = videoRef.current;
      const total = getSafeDuration();
      wasPlayingBeforeScrubRef.current = Boolean(vid && !vid.paused);
      isScrubbingRef.current = true;
      setIsScrubbing(true);

      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}

      if (vid && !vid.paused) {
        try {
          vid.pause();
        } catch {}
      }

      const ratio = computeScrubRatio(e.clientX);
      const nextTime = total > 0 ? ratio * total : 0;
      if (total > 0) {
        setDuration((prev) => (prev !== total ? total : prev));
      }
      setScrubTime(nextTime);
      setCurrentTime(nextTime);
      setPlaybackProgress(ratio * 100);
      if (total > 0) {
        scheduleVideoSeek(nextTime);
      }
    },
    [computeScrubRatio, getSafeDuration, scheduleVideoSeek]
  );

  const handleScrubPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!isScrubbingRef.current) return;
      e.stopPropagation();

      const total = getSafeDuration();
      const ratio = computeScrubRatio(e.clientX);
      const nextTime = total > 0 ? ratio * total : 0;
      setScrubTime(nextTime);
      setPlaybackProgress(ratio * 100);
      if (total > 0) {
        scheduleVideoSeek(nextTime);
      }
    },
    [computeScrubRatio, getSafeDuration, scheduleVideoSeek]
  );

  const handleScrubPointerEnd = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!isScrubbingRef.current) return;
      e.stopPropagation();

      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {}

      if (pendingSeekRafRef.current !== null) {
        cancelAnimationFrame(pendingSeekRafRef.current);
        pendingSeekRafRef.current = null;
      }

      const vid = videoRef.current;
      const total = getSafeDuration();
      const ratio = computeScrubRatio(e.clientX);
      const finalTime =
        pendingSeekTimeRef.current !== null && e.type === 'pointercancel'
          ? pendingSeekTimeRef.current
          : total > 0
          ? ratio * total
          : scrubTime;

      pendingSeekTimeRef.current = null;
      if (vid && total > 0 && Number.isFinite(finalTime)) {
        try {
          vid.currentTime = finalTime;
        } catch {}
        setCurrentTime(finalTime);
        setPlaybackProgress(Math.min(100, Math.max(0, (finalTime / total) * 100)));
      }

      isScrubbingRef.current = false;
      lastScrubEndAtRef.current = Date.now();
      setIsScrubbing(false);

      if (vid && wasPlayingBeforeScrubRef.current && shouldPlay) {
        vid.play().then(() => setIsPlaying(true)).catch(() => {});
      }
    },
    [computeScrubRatio, getSafeDuration, scrubTime, shouldPlay]
  );

  useEffect(() => {
    return () => {
      if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
      if (playPulseTimerRef.current) clearTimeout(playPulseTimerRef.current);
      if (heartPopTimerRef.current) clearTimeout(heartPopTimerRef.current);
      if (pendingSeekRafRef.current !== null) cancelAnimationFrame(pendingSeekRafRef.current);
      if (playbackRafRef.current !== null) cancelAnimationFrame(playbackRafRef.current);
    };
  }, []);

  const handleShare = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!reel) return;
    setActiveShareTarget({
      type: 'reel',
      id: reel.id,
      authorUsername: reel.author?.username,
      content: reel.caption,
    });
  };

  const [isMenuOpen, setIsMenuOpen] = useState<boolean>(false);


  useEffect(() => {
    setIsMenuOpen(false);
    if (!isActive) {
      isScrubbingRef.current = false;
      setIsScrubbing(false);
      setPlaybackProgress(0);
      setCurrentTime(0);
      setScrubTime(0);
    }
  }, [isActive, reel?.id]);

  // Android / hardware Back closes Comments Drawer or Options Menu gracefully
  useEffect(() => {
    if (!isActive || (!isCommentsDrawerOpen && !isMenuOpen)) return;
    return registerBackHandler(() => {
      if (isCommentsDrawerOpen) {
        setIsCommentsDrawerOpen(false);
        setIsReelCommentsOpen(false);
        return true;
      }
      if (isMenuOpen) {
        setIsMenuOpen(false);
        return true;
      }
      return false;
    });
  }, [isActive, isCommentsDrawerOpen, isMenuOpen, registerBackHandler, setIsReelCommentsOpen]);

  const handleReelRemovedOrHidden = useCallback(
    (removedId: string) => {
      if (videoRef.current) {
        videoRef.current.pause();
      }
      onDeleteReel?.(removedId);
    },
    [onDeleteReel]
  );

  // Strict centralized playback lifecycle: ONLY the single active visible Reel plays when Reels tab is focused
  useEffect(() => {
    const videoElement = videoRef.current;
    if (!videoElement) return;

    let cancelled = false;

    const pauseSelf = () => {
      if (!videoElement.paused) {
        videoElement.pause();
      }
      setIsPlaying(false);
    };

    if (shouldPlay && !document.hidden) {
      // Ensure every other video in the DOM is paused immediately (never pause active PiP Watch Party — Bishot auto-mutes it instead)
      document.querySelectorAll('video').forEach((otherVideo) => {
        if (
          otherVideo !== videoElement &&
          !otherVideo.paused &&
          otherVideo.getAttribute('data-bisho-watch-party-video') !== 'true'
        ) {
          otherVideo.pause();
        }
      });

      // Carry over exact currentTime & auto-unmute seamlessly if opened from Home Feed video player
      const handoff = feedVideoCoordinator.consumeSeekTimeForReel(
        String(reel?.id || ''),
        activeVideoSrc || rawMediaUrl
      );
      let effectiveMuted = isMuted;
      let onMetaReadyCleanup: (() => void) | null = null;
      if (handoff) {
        effectiveMuted = handoff.isMuted;
        setIsMuted(handoff.isMuted);
        if (propSetIsMuted) {
          propSetIsMuted(handoff.isMuted);
        }
        try {
          localStorage.setItem('eva_reels_muted', String(handoff.isMuted));
        } catch {}

        if (handoff.currentTime > 0.1) {
          let hasAppliedSeek = false;
          const applySeek = () => {
            if (hasAppliedSeek || cancelled) return;
            try {
              if (
                Number.isFinite(videoElement.duration) &&
                videoElement.duration > 0
              ) {
                videoElement.currentTime = Math.min(
                  handoff.currentTime,
                  Math.max(0, videoElement.duration - 0.15)
                );
                hasAppliedSeek = true;
              } else if (videoElement.readyState >= 1) {
                videoElement.currentTime = handoff.currentTime;
                hasAppliedSeek = true;
              }
            } catch {}
          };

          if (videoElement.readyState >= 1) {
            applySeek();
          } else {
            const onReady = () => {
              applySeek();
              if (hasAppliedSeek) {
                videoElement.removeEventListener('loadedmetadata', onReady);
                videoElement.removeEventListener('canplay', onReady);
              }
            };
            videoElement.addEventListener('loadedmetadata', onReady);
            videoElement.addEventListener('canplay', onReady);
            onMetaReadyCleanup = () => {
              videoElement.removeEventListener('loadedmetadata', onReady);
              videoElement.removeEventListener('canplay', onReady);
            };
          }
        }
      }

      videoElement.muted = effectiveMuted;
      const playPromise = videoElement.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            if (cancelled || !shouldPlay || document.hidden) {
              videoElement.pause();
              setIsPlaying(false);
            } else {
              setIsPlaying(true);
            }
          })
          .catch(() => {
            // If browser autoplay policy blocks unmuted playback, gracefully retry muted so playback never freezes
            if (!cancelled && !videoElement.muted) {
              videoElement.muted = true;
              setIsMuted(true);
              if (propSetIsMuted) {
                propSetIsMuted(true);
              }
              videoElement
                .play()
                .then(() => {
                  if (!cancelled && shouldPlay && !document.hidden) {
                    setIsPlaying(true);
                  }
                })
                .catch(() => {
                  if (!cancelled) setIsPlaying(false);
                });
            } else if (!cancelled) {
              setIsPlaying(false);
            }
          });
      }

      const handleVisibilityChange = () => {
        if (document.hidden) {
          pauseSelf();
        } else if (shouldPlay && videoElement.paused) {
          videoElement.play().catch(() => {});
        }
      };
      document.addEventListener('visibilitychange', handleVisibilityChange);

      return () => {
        cancelled = true;
        onMetaReadyCleanup?.();
        document.removeEventListener('visibilitychange', handleVisibilityChange);
        if (!videoElement.paused) {
          videoElement.pause();
        }
      };
    } else {
      pauseSelf();
    }

    const handleVisibilityChange = () => {
      if (document.hidden) {
        pauseSelf();
      } else if (shouldPlay && videoElement.paused) {
        videoElement.play().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (!videoElement.paused) {
        videoElement.pause();
      }
    };
  }, [shouldPlay, mediaUrl, reel?.id]);

  // Do not render broken icons if no video URL is found
  if (!reel || !mediaUrl) return null;

  const captionText = reel.caption || (reel as any).content || (reel as any).description || '';
  const ambientPosterUrl =
    (reel as any).thumbnailUrl ||
    (reel as any).thumbnail_url ||
    (reel as any).poster_url ||
    generateCloudinaryVideoPoster(mediaUrl) ||
    '';

  return (
    <div
      onClick={handleVideoSurfaceClick}
      className="relative w-full h-[100dvh] snap-start snap-always bg-[#000000] flex items-center justify-center overflow-hidden select-none font-sans gpu-layer cursor-pointer"
    >
      {/* Ambient Blurred Backdrop when Video is Landscape */}
      {isLandscapeVideo && (
        <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
          {ambientPosterUrl ? (
            <img
              src={ambientPosterUrl}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover scale-125 blur-3xl opacity-45 brightness-75"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-b from-[#7C3AED]/15 via-black to-[#C026D3]/15" />
          )}
        </div>
      )}

      {/* Main Cinematic Video Layer */}
      <video
        ref={videoRef}
        src={activeVideoSrc || mediaUrl}
        poster={ambientPosterUrl || undefined}
        onLoadedMetadata={(e) => {
          const vid = e.currentTarget;
          setIsVideoLoaded(true);
          setIsLoading(false);
          if (vid.duration && Number.isFinite(vid.duration) && vid.duration > 0) {
            setDuration(vid.duration);
          }
          if (vid.videoWidth > 0 && vid.videoHeight > 0) {
            setIsLandscapeVideo(vid.videoWidth > vid.videoHeight * 1.05);
          }
        }}
        onDurationChange={(e) => {
          const vid = e.currentTarget;
          if (vid.duration && Number.isFinite(vid.duration) && vid.duration > 0) {
            setDuration(vid.duration);
          }
        }}
        onTimeUpdate={(e) => {
          if (isScrubbingRef.current) return;
          const vid = e.currentTarget;
          if (vid.duration && Number.isFinite(vid.duration) && vid.duration > 0) {
            setDuration((prev) => (prev !== vid.duration ? vid.duration : prev));
            setCurrentTime(vid.currentTime || 0);
            setPlaybackProgress(Math.min(100, Math.max(0, (vid.currentTime / vid.duration) * 100)));
          }
        }}
        onPlay={() => setIsPlaying(true)}
        onPause={() => {
          if (!isScrubbingRef.current) {
            setIsPlaying(false);
          }
        }}
        onError={() => {
          setHasError(true);
          setIsLoading(false);
        }}
        className={`absolute inset-0 w-full h-full z-[1] ${
          isLandscapeVideo ? 'object-contain' : 'object-cover'
        }`}
        muted={isMuted || !shouldPlay}
        loop
        playsInline
        disablePictureInPicture
        controlsList="nodownload noplaybackrate"
        preload={shouldPlay ? 'auto' : 'metadata'}
      />

      {/* UI OVERLAY LAYER */}
      <div className="absolute inset-0 z-10 flex flex-col justify-end pointer-events-none">
        {/* Subtle Top Edge Scrim + Bottom Dark Gradient Scrim for Text Legibility */}
        <div className="bg-gradient-to-b from-black/45 via-black/10 to-transparent h-24 pointer-events-none absolute top-0 inset-x-0 z-0" />
        <div className="bg-gradient-to-t from-black/70 via-black/20 to-transparent h-[42%] pointer-events-none absolute bottom-0 inset-x-0 z-10" />

        {/* Center Frosted Play / Pause Micro-Interaction Cue (hidden during active scrubbing) */}
        {!isCommentsDrawerOpen && !isScrubbing && (!isPlaying || showPlayPulse) && (
          <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
            <div
              className={`w-16 h-16 rounded-full bg-black/40 backdrop-blur-xl border border-white/[0.14] shadow-[0_8px_32px_rgba(0,0,0,0.5)] flex items-center justify-center text-white/95 ${
                showPlayPulse ? 'animate-reel-play-cue' : 'transition-opacity duration-200 opacity-100'
              }`}
            >
              {isPlaying ? (
                <Play className="w-7 h-7 fill-white text-white translate-x-[1px]" />
              ) : (
                <Play className="w-7 h-7 fill-white text-white translate-x-[1px]" />
              )}
            </div>
          </div>
        )}

        {/* Double-Tap Glowing вιѕнσ Violet-Fuchsia Heart Burst */}
        {showHeartPop && (
          <div
            key={heartBurstKey}
            style={
              heartBurstPos
                ? { left: `${heartBurstPos.x}px`, top: `${heartBurstPos.y}px` }
                : { left: '50%', top: '50%' }
            }
            className="pointer-events-none absolute z-30 animate-reel-heart-burst"
          >
            <svg
              viewBox="0 0 24 24"
              aria-hidden="true"
              className="w-24 h-24 drop-shadow-[0_0_24px_rgba(244,114,182,0.9)]"
            >
              <defs>
                <linearGradient id={`bisho-heart-grad-${reel.id}`} x1="0%" y1="100%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#7C3AED" />
                  <stop offset="50%" stopColor="#C026D3" />
                  <stop offset="100%" stopColor="#F472B6" />
                </linearGradient>
              </defs>
              <path
                fill={`url(#bisho-heart-grad-${reel.id})`}
                d="M12.001 20.727c-.35 0-.695-.122-.975-.356C7.172 17.152 2.5 13.438 2.5 8.75 2.5 5.654 4.89 3.25 7.9 3.25c1.74 0 3.31.83 4.101 2.138.79-1.308 2.36-2.138 4.1-2.138 3.01 0 5.4 2.404 5.4 5.5 0 4.688-4.672 8.402-8.526 11.621a1.52 1.52 0 0 1-.974.356Z"
              />
            </svg>
          </div>
        )}

        {/* Top Corners ONLY (No Center Title Pill) */}
        {!isCommentsDrawerOpen && (
          <div
            dir="ltr"
            onClick={(e) => e.stopPropagation()}
            className="absolute top-[max(1rem,env(safe-area-inset-top))] left-4 right-4 flex justify-between items-center z-30 pointer-events-none"
          >
            {/* Top-Left: ⋮ Options Bottom Sheet Trigger */}
            <div className="relative pointer-events-auto z-30 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsMenuOpen(true);
                }}
                className="w-9 h-9 rounded-full bg-black/30 backdrop-blur-md border border-white/[0.1] text-white/90 hover:bg-black/45 flex items-center justify-center active:scale-90 transition-all cursor-pointer pointer-events-auto"
                title="خيارات إضافية"
                aria-label="خيارات إضافية"
              >
                <MoreVertical className="w-[18px] h-[18px]" strokeWidth={2} />
              </button>
            </div>

            {/* Top-Right: Mute Toggle + Translucent Back to Home Feed Button (when opened from Home Feed) */}
            <div className="flex items-center gap-2 pointer-events-auto shrink-0">
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={isMuted ? 'تشغيل الصوت' : 'كتم الصوت'}
                className="w-9 h-9 rounded-full bg-black/30 backdrop-blur-md border border-white/[0.1] text-white/90 hover:bg-black/45 flex items-center justify-center active:scale-90 transition-all cursor-pointer pointer-events-auto shrink-0"
              >
                {isMuted ? (
                  <VolumeX className="w-[17px] h-[17px] text-white/85" strokeWidth={2} />
                ) : (
                  <Volume2 className="w-[17px] h-[17px] text-[#F472B6]" strokeWidth={2} />
                )}
              </button>

              {onBackToFeed && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onBackToFeed();
                  }}
                  aria-label="العودة إلى الرئيسية"
                  title="العودة إلى الرئيسية"
                  className="h-9 px-3 rounded-full bg-black/40 hover:bg-black/55 backdrop-blur-md border border-white/15 text-white/95 flex items-center gap-1.5 text-[12.5px] font-semibold active:scale-90 transition-all cursor-pointer pointer-events-auto shrink-0 shadow-sm"
                >
                  <span>رجوع</span>
                  <ArrowRight className="w-4 h-4 stroke-[2.2]" />
                </button>
              )}
            </div>
          </div>
        )}

        {!isCommentsDrawerOpen && (
          <>
            {/* LEFT SIDE: Profile Avatar + Follow (+) Badge cleanly separated from Glass Action Rail */}
            <div
              onClick={(e) => e.stopPropagation()}
              className={`absolute left-3.5 bottom-[calc(5.15rem+env(safe-area-inset-bottom,0px))] z-30 flex flex-col items-center gap-4 pointer-events-none transition-opacity duration-150 ${
                isScrubbing ? 'opacity-20' : 'opacity-100'
              }`}
            >
              {/* Profile Avatar (NO overflow-hidden on outer wrapper) + Prominent "+" / "✓" Follow Badge */}
              <div className="relative mb-1 pointer-events-auto">
                <button
                  type="button"
                  onClick={handleOpenAuthorProfile}
                  aria-label={`عرض ملف ${cleanPublisherUsername}`}
                  className="relative z-10 w-12 h-12 rounded-full p-[2px] bg-gradient-to-tr from-[#7C3AED] via-[#C026D3] to-[#F472B6] shadow-[0_0_15px_rgba(192,38,211,0.35)] hover:ring-2 hover:ring-white/60 active:scale-90 transition-all duration-150 cursor-pointer pointer-events-auto block"
                >
                  <div className="w-full h-full rounded-full bg-black p-[1.5px] overflow-hidden">
                    <img
                      src={getAvatarOrDefault(avatarSrc)}
                      alt={cleanPublisherUsername}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover rounded-full"
                      onError={(e) => {
                        const target = e.currentTarget as HTMLImageElement;
                        if (target.src !== DEFAULT_USER_AVATAR_SVG) {
                          target.src = DEFAULT_USER_AVATAR_SVG;
                        }
                      }}
                    />
                  </div>
                </button>
                {(!isFollowing || justFollowed) &&
                  Boolean(reelUserId) &&
                  String(currentUser?.id || '').trim().toLowerCase() !==
                    String(reelUserId).trim().toLowerCase() && (
                    <button
                      type="button"
                      onClick={handleQuickFollow}
                      aria-label={justFollowed ? 'تمت المتابعة' : 'متابعة'}
                      className={`absolute -bottom-2.5 left-1/2 -translate-x-1/2 z-30 w-6 h-6 rounded-full border-2 border-[#09090B] flex items-center justify-center shadow-md transition-all duration-300 cursor-pointer ${
                        justFollowed
                          ? 'bg-emerald-500 scale-95 pointer-events-none'
                          : 'bg-purple-500 hover:bg-purple-400 active:scale-90'
                      }`}
                    >
                      {justFollowed ? (
                        <Check className="w-3.5 h-3.5 text-white stroke-[3]" />
                      ) : (
                        <Plus className="w-3.5 h-3.5 text-white stroke-[3]" />
                      )}
                    </button>
                  )}
              </div>

              {/* Signature Floating Glass Capsule (Like, Comment, Share) */}
              <div className="py-3.5 px-2 rounded-full bg-black/35 backdrop-blur-xl border border-white/[0.12] shadow-[0_8px_32px_rgba(0,0,0,0.45)] flex flex-col items-center gap-4 pointer-events-auto">
                {/* Like */}
                <button
                  type="button"
                  onClick={handleLike}
                  aria-label="إعجاب"
                  aria-pressed={hasLiked || isLiked}
                  className="flex flex-col items-center justify-center active:scale-90 transition-transform duration-150 cursor-pointer group px-0.5"
                >
                  <svg
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                    className={`w-6 h-6 transition-all duration-200 ${
                      hasLiked || isLiked
                        ? 'text-[#F472B6] drop-shadow-[0_0_10px_rgba(244,114,182,0.8)] scale-110 animate-reel-like-pop'
                        : 'text-white/90 group-hover:text-white'
                    }`}
                  >
                    <path
                      fill={hasLiked || isLiked ? 'currentColor' : 'none'}
                      stroke="currentColor"
                      strokeWidth={hasLiked || isLiked ? '0' : '1.9'}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M12.001 20.727c-.35 0-.695-.122-.975-.356C7.172 17.152 2.5 13.438 2.5 8.75 2.5 5.654 4.89 3.25 7.9 3.25c1.74 0 3.31.83 4.101 2.138.79-1.308 2.36-2.138 4.1-2.138 3.01 0 5.4 2.404 5.4 5.5 0 4.688-4.672 8.402-8.526 11.621a1.52 1.52 0 0 1-.974.356Z"
                    />
                  </svg>
                  <span className="text-[11px] font-semibold text-white/90 mt-0.5 tabular-nums leading-none pointer-events-none">
                    {likesCount}
                  </span>
                </button>

                {/* Comment */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!requireAuth('سجّل دخولك للتعليق على هذا الـ Bishot')) return;
                    setIsCommentsDrawerOpen(true);
                    setIsReelCommentsOpen(true);
                  }}
                  aria-label="تعليقات"
                  className="flex flex-col items-center justify-center active:scale-90 transition-transform duration-150 cursor-pointer group px-0.5"
                >
                  <svg
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                    className="w-6 h-6 text-white/90 group-hover:text-white transition-colors"
                  >
                    <path
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M12 3.25C6.891 3.25 2.75 6.94 2.75 11.5c0 1.82.66 3.503 1.778 4.867-.19 1.275-.81 2.45-1.363 3.175a.45.45 0 0 0 .383.724c1.637-.08 3.256-.614 4.34-1.3 1.24.492 2.633.784 4.112.784 5.109 0 9.25-3.69 9.25-8.25S17.109 3.25 12 3.25Z"
                    />
                  </svg>
                  <span className="text-[11px] font-semibold text-white/90 mt-0.5 tabular-nums leading-none pointer-events-none">
                    {liveCommentsCount !== null ? liveCommentsCount : (reel.commentsCount || commentsList.length)}
                  </span>
                </button>

                {/* Share */}
                <button
                  type="button"
                  onClick={handleShare}
                  aria-label="مشاركة"
                  className="flex flex-col items-center justify-center active:scale-90 transition-transform duration-150 cursor-pointer group px-0.5"
                >
                  <svg
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                    className="w-[22px] h-[22px] text-white/90 group-hover:text-white transition-colors -translate-x-[0.5px]"
                  >
                    <path
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M21 3 10.2 13.8M21 3l-6.8 18-3.8-7.4L3 9.8 21 3Z"
                    />
                  </svg>
                  {((reel as any).sharesCount || (reel as any).shares_count) ? (
                    <span className="text-[11px] font-semibold text-white/90 mt-0.5 tabular-nums leading-none pointer-events-none">
                      {(reel as any).sharesCount || (reel as any).shares_count}
                    </span>
                  ) : null}
                </button>
              </div>
            </div>

            {/* BOTTOM PUBLISHER INFO (Full Comfortable Width from right-4 to left-20, RTL with LTR bidi-safe username) */}
            <div
              dir="rtl"
              onClick={(e) => e.stopPropagation()}
              className={`absolute right-4 left-20 bottom-[calc(5.15rem+env(safe-area-inset-bottom,0px))] z-20 flex flex-col items-start text-right pointer-events-none transition-opacity duration-150 ${
                isScrubbing ? 'opacity-20' : 'opacity-100'
              }`}
            >
              {isPendingReviewItem(reel) && (
                <div className="mb-1.5 pointer-events-auto">
                  <PendingReviewBadge compact />
                </div>
              )}
              <button
                type="button"
                onClick={handleOpenAuthorProfile}
                aria-label={`عرض ملف ${cleanPublisherUsername}`}
                className="flex items-center justify-start gap-1.5 w-full min-w-0 py-1 rounded-xl hover:bg-white/10 active:bg-white/15 active:scale-[0.99] cursor-pointer transition-all pointer-events-auto"
              >
                <span
                  dir="ltr"
                  className="truncate max-w-[170px] font-semibold text-[14px] text-white tracking-tight drop-shadow text-left"
                >
                  {cleanPublisherUsername}
                </span>
                {isOfficialEvaReelAuthor && (
                  <span className="shrink-0 inline-flex items-center">
                    <OfficialEvaBadge size="xs" />
                  </span>
                )}
                {isFounderReelAuthor ? (
                  <span className="shrink-0 inline-flex items-center">
                    <FounderBadge size="sm" />
                  </span>
                ) : isModeratorReelAuthor ? (
                  <span className="shrink-0 inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-purple-500/20 border border-purple-400/35 text-purple-200 leading-none">
                    مشرف
                  </span>
                ) : (
                  <LevelBadge
                    points={creatorLevelData.points}
                    level={creatorLevelData.levelInfo.level}
                    size="sm"
                    className="shrink-0"
                  />
                )}
              </button>

              {captionText && (
                <p className="w-full text-[13px] text-white/90 line-clamp-2 mt-1 leading-relaxed drop-shadow-[0_1px_6px_rgba(0,0,0,0.75)] text-right">
                  {captionText}
                </p>
              )}
            </div>

            {/* INTERACTIVE 60FPS TIKTOK/INSTAGRAM-GRADE PURPLE SCRUBBER (Strictly LTR above BottomNav) */}
            {(() => {
              const effectiveDuration = duration > 0 ? duration : 0;
              const activeSeconds = isScrubbing ? scrubTime : currentTime;
              const displayPercent = isScrubbing
                ? effectiveDuration > 0
                  ? Math.min(100, Math.max(0, (scrubTime / effectiveDuration) * 100))
                  : playbackProgress
                : playbackProgress;

              return (
                <div
                  ref={scrubTrackRef}
                  dir="ltr"
                  role="slider"
                  aria-label="شريط تقدم الفيديو"
                  aria-valuemin={0}
                  aria-valuemax={Math.round(effectiveDuration)}
                  aria-valuenow={Math.round(activeSeconds)}
                  onClick={(e) => e.stopPropagation()}
                  onDoubleClick={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onTouchMove={(e) => e.stopPropagation()}
                  onPointerDown={handleScrubPointerDown}
                  onPointerMove={handleScrubPointerMove}
                  onPointerUp={handleScrubPointerEnd}
                  onPointerCancel={handleScrubPointerEnd}
                  className="absolute inset-x-0 bottom-[calc(3.25rem+env(safe-area-inset-bottom,0px))] z-40 h-8 flex items-center touch-none select-none cursor-pointer pointer-events-auto"
                >
                  {/* Floating Frosted-Glass Time Pill (Visible Only While Scrubbing) */}
                  {isScrubbing && (
                    <div
                      dir="ltr"
                      className="absolute bottom-full mb-3 left-1/2 -translate-x-1/2 bg-black/60 backdrop-blur-md border border-white/10 rounded-full px-3.5 py-1 text-[13px] font-semibold text-white tabular-nums whitespace-nowrap shadow-lg pointer-events-none"
                    >
                      {formatMediaTime(activeSeconds)} / {formatMediaTime(effectiveDuration)}
                    </div>
                  )}

                  {/* Track Rail */}
                  <div
                    className={`relative w-full bg-white/20 overflow-visible transition-[height] duration-150 ease-out ${
                      isScrubbing ? 'h-[6px]' : 'h-[2.5px]'
                    }`}
                  >
                    {/* Filled BISHO Purple Gradient */}
                    <div
                      className="h-full bg-gradient-to-r from-[#7C3AED] via-[#A855F7] to-[#E879F9] shadow-[0_0_10px_rgba(168,85,247,0.8)]"
                      style={{ width: `${displayPercent}%` }}
                    />

                    {/* Crisp Glowing Circular Thumb (Revealed Only While Scrubbing) */}
                    {isScrubbing && (
                      <div
                        className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-white shadow-[0_0_12px_rgba(168,85,247,0.95)] pointer-events-none"
                        style={{ left: `${displayPercent}%` }}
                      />
                    )}
                  </div>
                </div>
              );
            })()}
          </>
        )}

        {isCommentsDrawerOpen && (
          <CommentsModal
            isOpen={isCommentsDrawerOpen}
            onClose={() => {
              setIsCommentsDrawerOpen(false);
              setIsReelCommentsOpen(false);
            }}
            reel={reel}
            currentUser={currentUser}
            onCommentAdded={(newCount) => setLiveCommentsCount(newCount)}
            onNavigateProfile={(targetUserId) => {
              if (videoRef.current) videoRef.current.pause();
              setIsCommentsDrawerOpen(false);
              setIsReelCommentsOpen(false);
              if (targetUserId && String(targetUserId) !== 'undefined' && String(targetUserId) !== 'null') {
                openUserProfile(targetUserId);
              }
            }}
          />
        )}
        <ContentOptionsSheet
          isOpen={isMenuOpen}
          onClose={() => setIsMenuOpen(false)}
          targetType="reel"
          item={reel}
          currentUser={currentUser}
          supabaseConfig={supabaseConfig}
          authorId={reelUserId}
          authorUsername={cleanPublisherUsername}
          mediaUrl={rawMediaUrl || mediaUrl || activeVideoSrc}
          captionText={String((reel as any)?.caption || (reel as any)?.description || (reel as any)?.content || '')}
          shareUrl={`${window.location.origin}/?reel=${encodeURIComponent(String(reel.id))}`}
          onDeleted={handleReelRemovedOrHidden}
          onHidden={handleReelRemovedOrHidden}
          onToast={(title, desc, type) => {
            showToast(title, desc, type);
          }}
        />
      </div>
    </div>
  );
};

export const ReelPlayer = React.memo(ReelPlayerComponent);
export const SingleReelCard = ReelPlayer;
export const ReelItem = ReelPlayer;
export default ReelPlayer;
