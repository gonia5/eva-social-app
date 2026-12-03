import React, { useState, useEffect, useRef } from 'react';
import { 
  Heart, 
  Heart as HeartIcon,
  MessageCircle as ChatBubbleOvalLeftIcon, 
  Send as PaperAirplaneIcon, 
  Bookmark,
  MoreHorizontal, 
  Trash2, 
  Copy, 
  AlertTriangle 
} from 'lucide-react';
import Avatar from './common/Avatar';
import CommentsModal from './CommentsModal';
import { supabase, getSupabaseClient } from '../lib/supabase';
import { useEva } from '../context/EvaContext';
import { useEvaProfile } from '../context/EvaProfileContext';
import { OfficialEvaBadge } from './OfficialEvaBadge';
import { FounderBadge, isFounderAccount } from './FounderBadge';
import { isPixabayOrExternalItem } from '../lib/normalize';
import { getCachedPostMetadata, setCachedPostMetadata } from '../services/preloadService';
import { ContentOptionsSheet, isItemHiddenInSession } from './ContentOptionsSheet';
import { isStrictContentOwner } from '../lib/permanentDelete';
import { getCachedProfile } from '../lib/profileCache';
import { resolveRealAuthorName } from '../lib/usernameUtils';
import { SafeFeedImage } from './SafeFeedImage';
import { isPendingReviewItem } from '../lib/mediaModeration';
import { PendingReviewBadge } from './InlineModerationAlert';
import { BishoFeedVideoPlayer } from './BishoFeedVideoPlayer';
import { feedVideoCoordinator } from '../lib/feedVideoCoordinator';

interface PostCardProps {
  post: {
    id: string;
    user_id?: string;
    userId?: string;
    author_id?: string;
    authorId?: string;
    username?: string;
    author?: any;
    user?: { id?: string; username?: string; avatar_url?: string; avatar?: string };
    user_avatar?: string;
    content?: string;
    caption?: string;
    media_url?: string;
    mediaUrl?: string;
    image_url?: string;
    imageUrl?: string;
    likes_count?: number;
    likesCount?: number;
    userHasLiked?: boolean;
    user_has_liked?: boolean;
    isLikedByMe?: boolean;
    comments_count?: number;
    commentsCount?: number;
    shares_count?: number;
    sharesCount?: number;
    created_at?: any;
    createdAt?: any;
  };
  currentUser?: any;
  disableCommentModal?: boolean;
  onOpenComments?: (post: any) => void;
  onOpenShare?: (post: any) => void;
  onNavigateProfile?: (userIdOrName: string) => void;
  onDeletePost?: (postId: string) => void;
  priority?: boolean;
}

// Bulletproof time calculation: permanently fixes "NaN" across all devices
export const getRelativeTime = (rawDate: any): string => {
  try {
    if (!rawDate) return 'الآن';
    let timeMs = Date.now();

    if (typeof rawDate === 'number') {
      timeMs = rawDate < 10000000000 ? rawDate * 1000 : rawDate;
    } else if (typeof rawDate === 'string') {
      const parsed = Date.parse(rawDate);
      if (!isNaN(parsed)) timeMs = parsed;
    } else if (rawDate && typeof rawDate === 'object') {
      if (typeof rawDate.toDate === 'function') {
        timeMs = rawDate.toDate().getTime();
      } else if (typeof rawDate.seconds === 'number') {
        timeMs = rawDate.seconds * 1000;
      }
    }

    if (isNaN(timeMs) || timeMs <= 0) return 'الآن';

    const diffSec = Math.max(0, Math.floor((Date.now() - timeMs) / 1000));
    if (diffSec < 60) return 'الآن';
    if (diffSec < 3600) return `منذ ${Math.floor(diffSec / 60)} دقيقة`;
    if (diffSec < 86400) return `منذ ${Math.floor(diffSec / 3600)} ساعة`;
    const diffDays = Math.floor(diffSec / 86400);
    return diffDays === 1 ? 'منذ يوم' : diffDays === 2 ? 'منذ يومين' : `منذ ${diffDays} أيام`;
  } catch {
    return 'الآن';
  }
};

const PostCardComponent: React.FC<PostCardProps> = ({
  post,
  currentUser: propCurrentUser,
  disableCommentModal = false,
  onOpenComments,
  onOpenShare,
  onNavigateProfile,
  onDeletePost,
  priority = false,
}) => {
  let contextUser: any = null;
  let contextSession: any = null;
  let contextUsers: any[] = [];
  let contextProfilesMap: Record<string, any> = {};
  let contextSupabaseConfig: any = null;
  let contextSetActiveTab: ((tab: any) => void) | null = null;
  let contextOpenUserProfile: ((userOrId: any) => void) | null = null;
  let contextSetActiveComments: ((p: any) => void) | null = null;
  let contextSetActiveShare: ((target: any) => void) | null = null;
  let contextShowToast: ((title: string, description?: string, type?: 'success' | 'error' | 'info' | 'warning') => void) | null = null;
  let contextRequireAuth: ((actionLabel?: string) => boolean) | null = null;
  let contextSetActiveReelIdToOpen: ((id: string | null) => void) | null = null;
  try {
    const eva = useEva();
    contextUser = eva?.currentUser;
    contextSession = eva?.session;
    contextUsers = eva?.users || [];
    contextProfilesMap = eva?.profilesMap || {};
    contextSupabaseConfig = eva?.supabaseConfig;
    contextSetActiveTab = eva?.setActiveTab || null;
    contextOpenUserProfile = eva?.openUserProfile || null;
    contextSetActiveComments = eva?.setActiveCommentsPost;
    contextSetActiveShare = eva?.setActiveShareTarget;
    contextShowToast = eva?.showToast || null;
    contextRequireAuth = eva?.requireAuth || null;
    contextSetActiveReelIdToOpen = eva?.setActiveReelIdToOpen || null;
  } catch {}

  const { isOfficialEvaUser, evaName, evaAvatar, hasCustomEvaAvatar } = useEvaProfile();
  const currentUser = propCurrentUser || contextUser;
  const postId = post?.id;
  const rawAuthorId = String(
    post?.user_id ||
      post?.author_id ||
      (post as any)?.creator_id ||
      post?.authorId ||
      post?.userId ||
      post?.user?.id ||
      post?.author?.id ||
      ''
  ).trim();
  const matchedProfile =
    (rawAuthorId ? contextProfilesMap?.[rawAuthorId] || getCachedProfile(rawAuthorId) : null) ||
    (rawAuthorId && Array.isArray(contextUsers)
      ? contextUsers.find((u: any) => String(u?.id || '').trim() === rawAuthorId)
      : null);

  const resolvedAuthor = resolveRealAuthorName({
    item: post,
    profile: matchedProfile,
    currentUser,
    sessionUser: contextSession?.user,
  });

  const authorId = resolvedAuthor?.authorId || rawAuthorId;
  const isMe = Boolean(resolvedAuthor?.isMe);
  const authorEmail =
    (isMe ? currentUser?.email || contextSession?.user?.email : null) ||
    matchedProfile?.email ||
    (post?.user as any)?.email ||
    post?.author?.email ||
    (post as any)?.author_email ||
    (post as any)?.user_email ||
    null;
  const isOfficialEvaAuthor = isOfficialEvaUser(authorId ? String(authorId) : null, authorEmail);
  const authorUsername =
    String((isOfficialEvaAuthor ? evaName : '') || resolvedAuthor?.username || '')
      .trim()
      .replace(/^@+/, '')
      .split('@')[0]
      .trim() || (isMe ? 'أنا' : 'مستخدم');
  const authorRole = String(
    (isMe ? currentUser?.role : '') ||
      matchedProfile?.role ||
      (post?.user as any)?.role ||
      (post?.author as any)?.role ||
      ''
  )
    .trim()
    .toLowerCase();
  const isFounderAuthor = isFounderAccount({
    email: authorEmail,
    role: authorRole,
    is_founder: matchedProfile?.is_founder,
  });
  const isModeratorAuthor = !isFounderAuthor && (authorRole === 'moderator' || authorRole === 'admin');
  // STRICT owner-only check: ONLY exact author/user ID matches (never username, admin, or founder)
  const isMyPost = isStrictContentOwner(currentUser?.id, post);
  const authorAvatar =
    (isOfficialEvaAuthor && hasCustomEvaAvatar ? evaAvatar : '') ||
    resolvedAuthor.avatar ||
    (isMyPost ? (currentUser?.avatar_url || currentUser?.avatar) : '') ||
    '';

  const handleUserClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!authorId) return;
    if (isMe) {
      if (contextSetActiveTab) {
        contextSetActiveTab('profile');
      } else {
        onNavigateProfile?.(authorId);
      }
      return;
    }
    if (onNavigateProfile) {
      onNavigateProfile(authorId);
    } else {
      contextOpenUserProfile?.(authorId);
    }
  };

  // Setup State for Counters with prefetch cache fallback to eliminate layout shifts
  const cachedMeta = getCachedPostMetadata(post?.id);
  const [likesCount, setLikesCount] = useState<number>(() => {
    if (cachedMeta && typeof cachedMeta.likesCount === 'number') return cachedMeta.likesCount;
    return post?.likesCount ?? post?.likes_count ?? 0;
  });
  const [isLiked, setIsLiked] = useState<boolean>(() => {
    if (cachedMeta && typeof cachedMeta.isLiked === 'boolean') return cachedMeta.isLiked;
    return Boolean(post?.userHasLiked ?? post?.user_has_liked ?? post?.isLikedByMe);
  });
  const [commentsCount, setCommentsCount] = useState<number>(() => {
    if (cachedMeta && typeof cachedMeta.commentsCount === 'number') return cachedMeta.commentsCount;
    return post?.commentsCount ?? post?.comments_count ?? 0;
  });
  const [isMediaLoaded, setIsMediaLoaded] = useState(false);
  const hasLocalLikeInteractionRef = useRef(false);
  const likeRequestSeqRef = useRef(0);

  useEffect(() => {
    hasLocalLikeInteractionRef.current = false;
  }, [post?.id]);

  // Sync with incoming post props and fetch live counts from Supabase if available
  useEffect(() => {
    if (!hasLocalLikeInteractionRef.current && likeRequestSeqRef.current === 0) {
      const incomingLikes =
        typeof post?.likesCount === 'number'
          ? post.likesCount
          : typeof post?.likes_count === 'number'
          ? post.likes_count
          : undefined;
      if (typeof incomingLikes === 'number') setLikesCount(incomingLikes);

      const incomingLiked =
        typeof post?.userHasLiked === 'boolean'
          ? post.userHasLiked
          : typeof post?.user_has_liked === 'boolean'
          ? post.user_has_liked
          : typeof post?.isLikedByMe === 'boolean'
          ? post.isLikedByMe
          : undefined;
      if (typeof incomingLiked === 'boolean') setIsLiked(incomingLiked);
    }

    const incomingComments =
      typeof post?.commentsCount === 'number'
        ? post.commentsCount
        : typeof post?.comments_count === 'number'
        ? post.comments_count
        : undefined;
    if (typeof incomingComments === 'number') setCommentsCount(incomingComments);
  }, [
    post?.id,
    post?.likesCount,
    post?.likes_count,
    post?.userHasLiked,
    post?.user_has_liked,
    post?.isLikedByMe,
    post?.commentsCount,
    post?.comments_count,
  ]);

  useEffect(() => {
    if (!post?.id || !supabase) return;
    let isMounted = true;

    const syncCounts = async () => {
      // Avoid redundant per-card Supabase query storm when Feed batch-hydration already populated metadata
      const cached = getCachedPostMetadata(post.id);
      const hasPreHydratedLikes =
        typeof cached?.likesCount === 'number' && typeof cached?.isLiked === 'boolean';
      const hasPreHydratedComments =
        typeof cached?.commentsCount === 'number' ||
        typeof post?.commentsCount === 'number' ||
        typeof post?.comments_count === 'number';
      if (hasPreHydratedLikes && hasPreHydratedComments) {
        return;
      }

      try {
        if (!hasPreHydratedLikes) {
          const { count: dbLikesCount, error: likesErr } = await supabase
            .from('eva_post_likes')
            .select('*', { count: 'exact', head: true })
            .eq('post_id', post.id);

          if (!likesErr && typeof dbLikesCount === 'number' && isMounted && !hasLocalLikeInteractionRef.current) {
            setLikesCount(dbLikesCount);
            setCachedPostMetadata(post.id, { likesCount: dbLikesCount });
          }

          if (currentUser?.id) {
            const { data: myLikeRow, error: myLikeErr } = await supabase
              .from('eva_post_likes')
              .select('id')
              .match({ post_id: post.id, user_id: currentUser.id })
              .maybeSingle();

            if (!myLikeErr && isMounted && !hasLocalLikeInteractionRef.current) {
              const liked = Boolean(myLikeRow);
              setIsLiked(liked);
              setCachedPostMetadata(post.id, { isLiked: liked });
            }
          }
        }

        if (!hasPreHydratedComments) {
          const { count: dbCommentsCount, error: commentsErr } = await supabase
            .from('eva_comments')
            .select('*', { count: 'exact', head: true })
            .eq('reel_id', post.id);

          if (!commentsErr && typeof dbCommentsCount === 'number' && isMounted) {
            setCommentsCount(dbCommentsCount);
            setCachedPostMetadata(post.id, { commentsCount: dbCommentsCount });
          }
        }
      } catch {}
    };

    void syncCounts();

    const handleCommentsUpdated = (e: any) => {
      if (e.detail?.targetId === post.id && typeof e.detail?.count === 'number') {
        setCommentsCount(e.detail.count);
        setCachedPostMetadata(post.id, { commentsCount: e.detail.count });
      }
    };

    const handleMetadataPrefetched = (e: any) => {
      if (String(e.detail?.postId) === String(post.id) && e.detail?.metadata && isMounted) {
        const meta = e.detail.metadata;
        if (!hasLocalLikeInteractionRef.current) {
          if (typeof meta.likesCount === 'number') setLikesCount(meta.likesCount);
          if (typeof meta.isLiked === 'boolean') setIsLiked(meta.isLiked);
        }
        if (typeof meta.commentsCount === 'number') setCommentsCount(meta.commentsCount);
      }
    };

    const handleExternalLikeUpdated = (e: any) => {
      if (String(e.detail?.postId) === String(post.id) && isMounted && likeRequestSeqRef.current === 0) {
        if (typeof e.detail?.isLiked === 'boolean') setIsLiked(e.detail.isLiked);
        if (typeof e.detail?.likesCount === 'number') setLikesCount(e.detail.likesCount);
      }
    };

    window.addEventListener('eva_comments_count_updated', handleCommentsUpdated);
    window.addEventListener('eva_post_metadata_prefetched', handleMetadataPrefetched);
    window.addEventListener('eva_post_like_updated', handleExternalLikeUpdated);
    return () => {
      isMounted = false;
      window.removeEventListener('eva_comments_count_updated', handleCommentsUpdated);
      window.removeEventListener('eva_post_metadata_prefetched', handleMetadataPrefetched);
      window.removeEventListener('eva_post_like_updated', handleExternalLikeUpdated);
    };
  }, [post?.id, currentUser?.id]);

  const [isFollowing, setIsFollowing] = useState<boolean>(() => {
    if (isMyPost) return true;
    try {
      const follows: string[] = JSON.parse(
        localStorage.getItem(`eva_following_${currentUser?.id || 'guest'}`) || '[]'
      );
      return authorId ? follows.includes(authorId) : false;
    } catch {
      return false;
    }
  });

  const [hasToggledFollow, setHasToggledFollow] = useState(false);
  const [isBookmarked, setIsBookmarked] = useState<boolean>(() => {
    try {
      const saved: string[] = JSON.parse(
        localStorage.getItem(`eva_saved_posts_${currentUser?.id || 'guest'}`) || '[]'
      );
      return saved.includes(String(post.id));
    } catch {
      return false;
    }
  });
  const [isCommentsOpen, setIsCommentsOpen] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  const [showHeartBurst, setShowHeartBurst] = useState(false);
  const [likeBounceTick, setLikeBounceTick] = useState(0);
  const [bookmarkBounceTick, setBookmarkBounceTick] = useState(0);
  const [followBounceTick, setFollowBounceTick] = useState(0);
  const lastTapRef = useRef<number>(0);
  const heartBurstTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);

  useEffect(() => {
    return () => {
      if (heartBurstTimerRef.current) {
        clearTimeout(heartBurstTimerRef.current);
        heartBurstTimerRef.current = null;
      }
    };
  }, []);

  const handleToggleBookmark = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!currentUser?.id) {
      contextRequireAuth?.('سجّل دخولك لحفظ المنشورات');
      return;
    }
    const prevSaved = isBookmarked;
    const next = !prevSaved;
    setIsBookmarked(next);
    setBookmarkBounceTick((t) => t + 1);
    try {
      const key = `eva_saved_posts_${currentUser?.id || 'guest'}`;
      const saved: string[] = JSON.parse(localStorage.getItem(key) || '[]');
      const updated = next
        ? Array.from(new Set([...saved, String(post.id)]))
        : saved.filter((id) => id !== String(post.id));
      localStorage.setItem(key, JSON.stringify(updated));
    } catch {
      setIsBookmarked(prevSaved);
    }
  };

  // The Like/Unlike Function (Optimistic UI):
  const handleToggleLike = async (e?: React.MouseEvent) => {
    e?.stopPropagation();

    if (!currentUser?.id) {
      contextRequireAuth?.('سجّل دخولك للتفاعل مع المنشورات');
      return;
    }
    if (!post?.id) return;

    // 1. Save previous state and immediately update UI (Optimistic)
    const previousIsLiked = isLiked;
    const previousCount = likesCount;
    const nextIsLiked = !previousIsLiked;
    const nextLikesCount = previousIsLiked ? Math.max(0, previousCount - 1) : previousCount + 1;

    hasLocalLikeInteractionRef.current = true;
    const reqSeq = ++likeRequestSeqRef.current;

    setIsLiked(nextIsLiked);
    setLikeBounceTick((t) => t + 1);
    setLikesCount(prev => (previousIsLiked ? Math.max(0, prev - 1) : prev + 1));
    setCachedPostMetadata(post.id, { isLiked: nextIsLiked, likesCount: nextLikesCount });
    window.dispatchEvent(
      new CustomEvent('eva_post_like_updated', {
        detail: { postId: post.id, isLiked: nextIsLiked, likesCount: nextLikesCount },
      })
    );

    // 2. Sync with Supabase in the background
    try {
      const activeClient = getSupabaseClient(contextSupabaseConfig) || supabase || getSupabaseClient();
      if (!activeClient) {
        throw new Error('Supabase client is not initialized');
      }

      if (!previousIsLiked) {
        // Add Like
        let { error } = await activeClient
          .from('eva_post_likes')
          .insert({ post_id: post.id, user_id: currentUser.id });

        if (error && error.code === 'PGRST205') {
          const fallbackRes = await activeClient
            .from('likes')
            .insert({ post_id: post.id, user_id: currentUser.id });
          error = fallbackRes.error;
        }

        if (error && error.code !== '23505') throw error;
      } else {
        // Remove Like
        let { error } = await activeClient
          .from('eva_post_likes')
          .delete()
          .match({ post_id: post.id, user_id: currentUser.id });

        if (error && error.code === 'PGRST205') {
          const fallbackRes = await activeClient
            .from('likes')
            .delete()
            .match({ post_id: post.id, user_id: currentUser.id });
          error = fallbackRes.error;
        }

        if (error) throw error;
      }

      // Best-effort sync of cached likes_count on eva_posts table
      void activeClient
        .from('eva_posts')
        .update({ likes_count: nextLikesCount })
        .eq('id', post.id)
        .then(() => {}, () => {});
    } catch (error: any) {
      // 3. Revert UI on failure and log exact error for debugging
      console.error('SUPABASE LIKE ERROR:', error?.message, error?.code);
      if (likeRequestSeqRef.current === reqSeq) {
        setIsLiked(previousIsLiked);
        setLikesCount(previousCount);
        setCachedPostMetadata(post.id, { isLiked: previousIsLiked, likesCount: previousCount });
        window.dispatchEvent(
          new CustomEvent('eva_post_like_updated', {
            detail: { postId: post.id, isLiked: previousIsLiked, likesCount: previousCount },
          })
        );
        contextShowToast?.('تعذر تحديث الإعجاب. يرجى التأكد من صلاحيات RLS في Supabase.', undefined, 'error');
      }
    } finally {
      if (likeRequestSeqRef.current === reqSeq) {
        likeRequestSeqRef.current = 0;
      }
    }
  };

  const handleToggleFollowAuthor = async () => {
    if (!currentUser?.id) {
      contextRequireAuth?.('سجّل دخولك لمتابعة الحسابات');
      return;
    }
    if (!authorId || String(currentUser.id) === String(authorId)) return;
    const prevFollow = isFollowing;
    const nextFollow = !prevFollow;
    setIsFollowing(nextFollow);
    setHasToggledFollow(true);
    setFollowBounceTick((t) => t + 1);

    const persistLocalFollow = (flag: boolean) => {
      try {
        const follows: string[] = JSON.parse(
          localStorage.getItem(`eva_following_${currentUser.id}`) || '[]'
        );
        const updated = flag
          ? Array.from(new Set([...follows, authorId]))
          : follows.filter((id) => id !== authorId);
        localStorage.setItem(`eva_following_${currentUser.id}`, JSON.stringify(updated));
      } catch {}
    };

    persistLocalFollow(nextFollow);

    if (supabase) {
      try {
        if (nextFollow) {
          const { error: followErr } = await supabase.from('eva_follows').insert({
            follower_id: currentUser.id,
            following_id: authorId,
          });
          if (followErr && followErr.code !== '23505') throw followErr;

          void supabase
            .from('eva_notifications')
            .insert({
              recipient_id: authorId,
              actor_id: currentUser.id,
              type: 'follow',
              is_read: false,
            })
            .then(() => {}, () => {});
        } else {
          const { error: unfollowErr } = await supabase
            .from('eva_follows')
            .delete()
            .eq('follower_id', currentUser.id)
            .eq('following_id', authorId);
          if (unfollowErr) throw unfollowErr;
        }
      } catch (err) {
        console.error('Optimistic follow rollback:', err);
        setIsFollowing(prevFollow);
        persistLocalFollow(prevFollow);
        contextShowToast?.('تعذر تحديث المتابعة، حاول مجدداً', undefined, 'error');
      }
    }
  };

  const triggerDoubleTapLike = () => {
    if (!currentUser?.id) {
      contextRequireAuth?.('سجّل دخولك للتفاعل مع المنشورات');
      return;
    }
    if (!isLiked) handleToggleLike();
    setShowHeartBurst(true);
    if (heartBurstTimerRef.current) clearTimeout(heartBurstTimerRef.current);
    heartBurstTimerRef.current = setTimeout(() => setShowHeartBurst(false), 700);
  };

  const handleMediaDoubleTap = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 300) {
      triggerDoubleTapLike();
    }
    lastTapRef.current = now;
  };

  const [isHiddenLocally, setIsHiddenLocally] = useState<boolean>(() =>
    isItemHiddenInSession(postId)
  );

  // Safe extraction helper function
  const getMediaUrl = (postItem: any): string | null => {
    if (!postItem) return null;

    // 1. If it's a direct URL (Standard)
    if (typeof postItem.media_url === 'string' && postItem.media_url.startsWith('http')) return postItem.media_url;
    if (typeof postItem.image_url === 'string' && postItem.image_url.startsWith('http')) return postItem.image_url;
    if (typeof postItem.mediaUrl === 'string' && postItem.mediaUrl.startsWith('http')) return postItem.mediaUrl;
    if (typeof postItem.imageUrl === 'string' && postItem.imageUrl.startsWith('http')) return postItem.imageUrl;

    // 2. If the legacy app stored it as an array or JSON string (e.g., '["https://..."]')
    let candidatePath: string | null = null;
    try {
      const rawMedia = postItem.media || postItem.media_url || postItem.image_url || postItem.mediaUrl || postItem.imageUrl;
      if (typeof rawMedia === 'string' && rawMedia.startsWith('[')) {
        const parsedMedia = JSON.parse(rawMedia);
        if (Array.isArray(parsedMedia) && parsedMedia.length > 0) {
          const first = parsedMedia[0];
          const url = typeof first === 'string' ? first : (first?.url || first?.media_url || first?.image_url || null);
          if (typeof url === 'string' && url.startsWith('http')) return url;
          if (typeof url === 'string') candidatePath = url;
        }
      }
      if (Array.isArray(rawMedia) && rawMedia.length > 0) {
        const first = rawMedia[0];
        const url = typeof first === 'string' ? first : (first?.url || first?.media_url || first?.image_url || null);
        if (typeof url === 'string' && url.startsWith('http')) return url;
        if (typeof url === 'string') candidatePath = url;
      }
      if (!candidatePath && typeof rawMedia === 'string' && rawMedia.trim() !== '' && !rawMedia.startsWith('[')) {
        candidatePath = rawMedia.trim();
      }
    } catch (e) {
      console.warn("Failed to parse legacy media JSON", e);
    }

    // 3. If it's just a file path, prepend the Supabase Storage public URL
    if (
      candidatePath &&
      !candidatePath.startsWith('http') &&
      !candidatePath.startsWith('data:') &&
      !candidatePath.startsWith('blob:')
    ) {
      const SUPABASE_PROJECT_URL = 'https://epxvbkekdzzwmdrxrxru.supabase.co';
      const cleanPath = candidatePath.replace(/^\/+/, '');
      if (cleanPath.startsWith('storage/v1/object/public/')) {
        return `${SUPABASE_PROJECT_URL}/${cleanPath}`;
      }
      if (/^(eva_videos|posts|media|images|uploads|avatars|public)\//i.test(cleanPath)) {
        return `${SUPABASE_PROJECT_URL}/storage/v1/object/public/${cleanPath}`;
      }
      return `${SUPABASE_PROJECT_URL}/storage/v1/object/public/posts/${cleanPath}`;
    }

    return null;
  };

  const mediaUrl = getMediaUrl(post);
  const isVideo = Boolean(
    mediaUrl &&
      (/\.(mp4|webm|ogg|mov|m4v)(\?|$)/i.test(mediaUrl) ||
        mediaUrl.includes('/video/upload/') ||
        (post as any)?.media_type === 'video' ||
        (post as any)?.mediaType === 'video' ||
        (post as any)?.type === 'reel' ||
        (post as any)?.is_reel === true)
  );
  const postContent = post.content || post.caption || '';

  const handleOpenVideoInReels = (currentTimeSec: number) => {
    if (!mediaUrl) return;
    const feedScroller =
      typeof document !== 'undefined'
        ? document.getElementById('eva-feed-scroll-container')
        : null;
    const currentFeedScrollTop = feedScroller ? feedScroller.scrollTop : 0;
    feedVideoCoordinator.setPendingReelHandoff({
      id: String(postId),
      videoUrl: mediaUrl,
      currentTime: currentTimeSec,
      isMuted: false,
      origin: 'feed',
      feedScrollTop: currentFeedScrollTop,
      postSnapshot: {
        ...post,
        id: String(postId),
        video_url: mediaUrl,
        videoUrl: mediaUrl,
        user_id: authorId,
        author_id: authorId,
        username: authorUsername,
        user_avatar: authorAvatar,
        caption: postContent,
        content: postContent,
        likes_count: likesCount,
        comments_count: commentsCount,
      },
    });
    contextSetActiveReelIdToOpen?.(String(postId));
    contextSetActiveTab?.('reels');
  };

  const handleCommentClick = () => {
    if (!currentUser?.id) {
      contextRequireAuth?.('سجّل دخولك للتعليق على المنشورات');
      return;
    }
    if (onOpenComments) {
      onOpenComments(post);
    } else if (contextSetActiveComments && !disableCommentModal) {
      contextSetActiveComments(post);
    } else {
      setIsCommentsOpen(true);
    }
  };

  const handleShareClick = () => {
    if (onOpenShare) {
      onOpenShare(post);
    } else if (contextSetActiveShare) {
      contextSetActiveShare({
        type: 'post',
        id: postId,
        authorUsername,
        content: postContent
      });
    }
  };

  if (isPixabayOrExternalItem(post) || isHiddenLocally) {
    return null;
  }

  return (
    <>
      <article
        dir="rtl"
        className="relative w-full pearl-feed-card text-[#09090B] dark:text-white py-3.5 border-b border-zinc-200/70 dark:border-white/[0.06] flex flex-col font-sans select-none transition-colors duration-200"
      >
        {/* Modern Username-Only Post Header */}
        <div className="w-full px-3.5 pb-2.5 flex items-center justify-between gap-2 relative z-20">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={handleUserClick}
              aria-label={`عرض ملف ${authorUsername}`}
              className="relative z-20 cursor-pointer pointer-events-auto rounded-full shrink-0 active:scale-95 hover:ring-2 hover:ring-fuchsia-400/50 active:ring-2 active:ring-fuchsia-500/70 transition-all"
            >
              <Avatar
                hasStoryRing={false}
                size="sm"
                name={authorUsername}
                userId={authorId ? String(authorId) : undefined}
                src={authorAvatar}
                className="rounded-full ring-1 ring-zinc-200 dark:ring-white/10"
              />
            </button>

            <div className="flex flex-col justify-center min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <button
                  type="button"
                  dir="ltr"
                  onClick={handleUserClick}
                  className="relative z-20 truncate max-w-[170px] font-semibold text-[14px] text-[#09090B] dark:text-white tracking-tight leading-tight hover:text-fuchsia-600 dark:hover:text-fuchsia-400 active:scale-[0.98] transition-all cursor-pointer pointer-events-auto text-left"
                >
                  {authorUsername}
                </button>
                {isOfficialEvaAuthor && (
                  <span className="shrink-0 inline-flex items-center">
                    <OfficialEvaBadge size="xs" />
                  </span>
                )}
                {isFounderAuthor && (
                  <span className="shrink-0 inline-flex items-center">
                    <FounderBadge size="sm" />
                  </span>
                )}
                {isModeratorAuthor && (
                  <span className="shrink-0 inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-purple-500/15 border border-purple-400/30 text-purple-600 dark:text-purple-300 leading-none">
                    مشرف
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="text-[11px] text-zinc-500 dark:text-white/45 leading-tight">
                  {getRelativeTime(post.created_at || post.createdAt)}
                </span>
                {isPendingReviewItem(post) && <PendingReviewBadge compact />}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!isMyPost && (!isFollowing || hasToggledFollow) && (
              <button
                key={`follow-${followBounceTick}`}
                type="button"
                onClick={handleToggleFollowAuthor}
                className={`h-8 px-3.5 rounded-full text-[12px] font-medium active:scale-[0.97] transition-transform duration-150 ease-out cursor-pointer whitespace-nowrap ${
                  followBounceTick > 0 ? 'animate-spring-bounce ' : ''
                }${
                  isFollowing
                    ? 'bg-[#F4F4F8] text-zinc-500 border border-zinc-200 dark:bg-white/[0.05] dark:text-zinc-400 dark:border-white/[0.08]'
                    : 'bg-[#F4F4F8] hover:bg-zinc-200/80 text-[#09090B] border border-zinc-200/80 dark:border-transparent dark:bg-white/[0.08] dark:hover:bg-white/[0.14] dark:text-white'
                }`}
              >
                {isFollowing ? 'مُتابَع' : 'متابعة'}
              </button>
            )}

            <div className="relative">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsMenuOpen(true);
                }}
                aria-label="خيارات المنشور"
                className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-500 hover:text-[#09090B] hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/[0.06] active:scale-90 transition-all cursor-pointer"
              >
                <MoreHorizontal className="w-[18px] h-[18px]" />
              </button>
            </div>
          </div>
        </div>

        {/* Sleek Rounded Media Frame */}
        {mediaUrl && (
          <div className="px-3">
            {isVideo ? (() => {
              const rawW = Number((post as any)?.width || (post as any)?.media_width || 0);
              const rawH = Number((post as any)?.height || (post as any)?.media_height || 0);
              const explicitAspect = Number((post as any)?.aspect_ratio || (post as any)?.aspectRatio || 0);
              const isExplicitReel = Boolean(
                (post as any)?.is_reel === true || (post as any)?.type === 'reel'
              );
              const computedFallbackAspect =
                rawW > 0 && rawH > 0
                  ? rawW / rawH
                  : explicitAspect > 0
                  ? explicitAspect
                  : isExplicitReel
                  ? 9 / 16
                  : 4 / 5;

              return (
                <BishoFeedVideoPlayer
                  src={mediaUrl}
                  poster={(post as any)?.thumbnail_url || (post as any)?.poster_url || (post as any)?.thumbnailUrl || null}
                  postId={String(postId)}
                  isReel={true}
                  fallbackAspectRatio={computedFallbackAspect}
                  showHeartBurst={showHeartBurst}
                  onDoubleTapLike={triggerDoubleTapLike}
                  onOpenInReels={handleOpenVideoInReels}
                />
              );
            })() : (
              <div
                onClick={handleMediaDoubleTap}
                className="relative w-full rounded-[20px] overflow-hidden bg-[#F4F4F8] dark:bg-[#0c0c10] border border-zinc-200/70 dark:border-white/[0.06] flex items-center justify-center"
              >
                <SafeFeedImage
                  src={mediaUrl}
                  alt={postContent ? postContent.slice(0, 60) : `منشور ${authorUsername}`}
                  eager={priority}
                  className="w-full max-h-[560px] object-cover bg-[#F4F4F8] dark:bg-[#0c0c10]"
                />

                {showHeartBurst && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20">
                    <div className="animate-[ping_0.55s_ease-out] drop-shadow-[0_0_28px_rgba(244,114,182,0.9)]">
                      <Heart className="w-24 h-24 fill-pink-500 text-pink-400 drop-shadow-2xl" />
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Minimalist Action Bar */}
        <div className="px-3.5 pt-3 flex items-center justify-between">
          <div className="flex items-center gap-4">
            {/* Like (Heart) + Live Count */}
            <button
              type="button"
              onClick={handleToggleLike}
              aria-label={isLiked ? 'إلغاء الإعجاب' : 'إعجاب'}
              className="min-w-[44px] min-h-[44px] -mx-2 px-2 flex items-center justify-center gap-1.5 group active:scale-[0.97] transition-transform duration-150 ease-out cursor-pointer"
            >
              <span key={`like-${likeBounceTick}`} className={likeBounceTick > 0 ? 'animate-spring-bounce inline-flex' : 'inline-flex'}>
                <HeartIcon
                  className={`w-[22px] h-[22px] transition-colors duration-150 ${
                    isLiked
                      ? 'text-pink-500 fill-pink-500 drop-shadow-[0_0_10px_rgba(236,72,153,0.45)]'
                      : 'text-[#09090B] group-hover:text-zinc-600 dark:text-zinc-200 dark:group-hover:text-white'
                  }`}
                />
              </span>
              {likesCount > 0 && (
                <span
                  className={`text-[13px] font-medium tabular-nums transition-colors ${
                    isLiked ? 'text-pink-600 dark:text-pink-400' : 'text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  {likesCount.toLocaleString('ar-EG')}
                </span>
              )}
            </button>

            {/* Comment + Live Count */}
            <button
              type="button"
              onClick={handleCommentClick}
              aria-label="التعليقات"
              className="min-w-[44px] min-h-[44px] -mx-2 px-2 flex items-center justify-center gap-1.5 group active:scale-[0.97] transition-transform duration-150 ease-out cursor-pointer"
            >
              <ChatBubbleOvalLeftIcon className="w-[22px] h-[22px] text-[#09090B] group-hover:text-zinc-600 dark:text-zinc-200 dark:group-hover:text-white -scale-x-100 transition-colors" />
              {commentsCount > 0 && (
                <span className="text-[13px] font-medium text-zinc-700 dark:text-zinc-300 tabular-nums">
                  {commentsCount.toLocaleString('ar-EG')}
                </span>
              )}
            </button>

            {/* Share */}
            <button
              type="button"
              onClick={handleShareClick}
              aria-label="مشاركة"
              className="min-w-[44px] min-h-[44px] -mx-2 px-2 flex items-center justify-center gap-1.5 group active:scale-[0.97] transition-transform duration-150 ease-out cursor-pointer"
            >
              <PaperAirplaneIcon className="w-[21px] h-[21px] text-[#09090B] group-hover:text-zinc-600 dark:text-zinc-200 dark:group-hover:text-white -rotate-45 transition-colors" />
            </button>
          </div>

          {/* Save / Bookmark */}
          <button
            type="button"
            onClick={handleToggleBookmark}
            aria-label={isBookmarked ? 'إزالة من المحفوظات' : 'حفظ المنشور'}
            className="min-w-[44px] min-h-[44px] -mx-2 px-2 flex items-center justify-center group active:scale-[0.97] transition-transform duration-150 ease-out cursor-pointer"
          >
            <span key={`save-${bookmarkBounceTick}`} className={bookmarkBounceTick > 0 ? 'animate-spring-bounce inline-flex' : 'inline-flex'}>
              <Bookmark
                className={`w-[21px] h-[21px] transition-colors ${
                  isBookmarked
                    ? 'text-fuchsia-600 fill-fuchsia-600 dark:text-fuchsia-400 dark:fill-fuchsia-400'
                    : 'text-[#09090B] group-hover:text-zinc-600 dark:text-zinc-300 dark:group-hover:text-white'
                }`}
              />
            </span>
          </button>
        </div>

        {/* Clean Caption & Comments Preview */}
        {(postContent || commentsCount > 0) && (
          <div className="px-3.5 pt-2 flex flex-col text-right">
            {postContent && (
              <p className="text-[14px] leading-relaxed text-zinc-800 dark:text-zinc-200 break-words">
                <button
                  type="button"
                  dir="ltr"
                  onClick={handleUserClick}
                  className="relative z-20 inline font-semibold text-[#09090B] dark:text-white ml-1.5 cursor-pointer pointer-events-auto hover:text-fuchsia-600 dark:hover:text-fuchsia-400 active:scale-[0.98] transition-all"
                >
                  {authorUsername}
                </button>
                <span>
                  {isExpanded || postContent.length <= 110
                    ? postContent
                    : `${postContent.slice(0, 110)}... `}
                </span>
                {postContent.length > 110 && (
                  <button
                    type="button"
                    onClick={() => setIsExpanded(!isExpanded)}
                    className="text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300 font-medium mr-1 cursor-pointer"
                  >
                    {isExpanded ? 'أقل' : 'المزيد'}
                  </button>
                )}
              </p>
            )}

            {commentsCount > 0 && (
              <button
                type="button"
                onClick={handleCommentClick}
                className="text-[12.5px] text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300 mt-1 text-right transition-colors cursor-pointer w-fit"
              >
                عرض جميع التعليقات ({commentsCount.toLocaleString('ar-EG')})
              </button>
            )}
          </div>
        )}
      </article>

      {!disableCommentModal && isCommentsOpen && (
        <CommentsModal
          isOpen={isCommentsOpen}
          onClose={() => setIsCommentsOpen(false)}
          post={post}
          currentUser={currentUser}
          onCommentAdded={(newCount) => setCommentsCount(newCount)}
        />
      )}

      <ContentOptionsSheet
        isOpen={isMenuOpen}
        onClose={() => setIsMenuOpen(false)}
        targetType="post"
        item={post}
        currentUser={currentUser}
        supabaseConfig={contextSupabaseConfig}
        authorId={authorId}
        authorUsername={authorUsername}
        mediaUrl={mediaUrl}
        captionText={postContent}
        shareUrl={`${window.location.origin}/?post=${encodeURIComponent(String(postId))}`}
        onDeleted={(deletedId) => {
          onDeletePost?.(deletedId);
        }}
        onHidden={() => {
          setIsHiddenLocally(true);
        }}
        onToast={(title, desc, type) => {
          contextShowToast?.(title, desc, type);
        }}
      />
    </>
  );
};

export const PostCard = React.memo(PostCardComponent);
export default PostCard;
