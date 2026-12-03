import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { FlaskConical } from 'lucide-react';
import { useEva } from '../context/EvaContext';
import { useAuth } from '../context/AuthContext';
import { checkIsDevAccount } from '../lib/devQaSandbox';
import {
  useEvaProfile,
  upsertProfileWithEmail,
  isOfficialEvaEmail,
  dispatchOfficialEvaProfileUpdate,
} from '../context/EvaProfileContext';
import { EvaUser, EvaPost, EvaReel } from '../types';
import { UserAvatar } from './UserAvatar';
import { SettingsScreen } from './SettingsScreen';
import { EditProfileModal } from './EditProfileModal';
import { LevelHubModal } from './LevelHubModal';
import { LevelBadge } from './LevelBadge';
import { FounderBadge, isFounderAccount } from './FounderBadge';
import { ProfileOptionsSheet } from './ProfileOptionsSheet';
import { ContentOptionsSheet } from './ContentOptionsSheet';
import { OfficialEvaBadge } from './OfficialEvaBadge';
import { UsernameHandle } from './UsernameHandle';
import { BishoAnime3D } from './BishoAnime3D';
import { BishoAnime2D } from './BishoAnime2D';
import { CharacterStudioModal } from './CharacterStudioModal';
import { SafeFeedImage } from './SafeFeedImage';
import { BishotIcon } from './BishotIcon';
import {
  BackdropId,
  CameraFocusMode,
  CharacterConfig,
  ENABLE_3D_STUDIO,
  STUDIO_BACKDROPS,
  normalizeCharacterConfig,
} from '../lib/characterStudio';
import { getUserDisplayName, getEnglishUsername } from '../lib/usernameUtils';
import {
  getSupabaseClient,
  saveStoredSessionUser,
  filterRecentStories24h,
  getStoriesForUser,
  isValidUuid,
} from '../lib/supabase';
import {
  isColumnUnsupported,
  isNetworkError,
  isSchemaMissingError,
  isTableUnsupported,
  markNetworkFailure,
  markNetworkSuccess,
  recordSupabaseSchemaError,
  shouldSkipNetworkRequest,
} from '../lib/supabaseResilience';
import {
  buildAuthoritativeUserFromProfile,
  saveProfileToPublicProfiles,
  syncAuthSessionMetadata,
} from '../lib/profileSync';
import {
  getStoryRingClass,
  STORY_RING_CUTOUT_CLASS,
  areStoriesAllViewedLocal,
  useViewedStorySync,
} from '../lib/storyRing';
import { compressImage } from '../lib/imageCompression';
import {
  moderateMediaBeforeUpload,
  MEDIA_MODERATION_CHECKING_LABEL,
  isPendingReviewItem,
} from '../lib/mediaModeration';
import {
  isExplicitReelItem,
  isPostVisibleForProfileViewer,
} from '../lib/postPersistence';
import {
  normalizeUser,
  normalizePost,
  normalizeReel,
  isPixabayOrExternalItem,
  getAvatarOrDefault,
  sanitizeAvatarUrl,
  DEFAULT_USER_AVATAR_SVG,
} from '../lib/normalize';
import { safeId, safeMediaUrl } from '../lib/urlUtils';
import { getLevelInfo } from '../lib/feedAlgorithm';
import { setCachedProfile } from '../lib/profileCache';
import {
  canViewUserContent,
  FollowRelationStatus,
  getFollowRelationship,
  createFollowRelationship,
  removeFollowRelationship,
  fetchAcceptedFollowCounts,
} from '../lib/privacy';
import {
  Grid3X3,
  Film,
  MessageCircle,
  Share2,
  X,
  Edit3,
  Heart,
  Ban as NoSymbolIcon,
  Settings,
  Camera,
  Loader2,
  Calendar,
  Sparkles,
  Award,
  Info,
  ChevronLeft,
  Trophy,
  Lock,
  Box,
  ZoomIn,
  ZoomOut,
  Trash2,
  MoreHorizontal,
  Clock,
} from 'lucide-react';
import { ConfirmPermanentDeleteModal } from './ConfirmPermanentDeleteModal';
import {
  isStrictContentOwner,
  permanentlyDeletePost,
  fetchRemovedPostIds,
  isPostLocallyRemoved,
} from '../lib/permanentDelete';
import {
  optimizeCloudinaryVideoUrl,
  generateCloudinaryVideoPoster,
  uploadAvatarToCloudinary,
} from '../services/cloudinaryService';

// Modern clean icons matching the user's exact specification
const Icons = {
  BackRight: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6">
      <path d="M5 12h14M12 5l7 7-7 7" />
    </svg>
  ),
  MoreDots: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6">
      <circle cx="12" cy="12" r="1" />
      <circle cx="19" cy="12" r="1" />
      <circle cx="5" cy="12" r="1" />
    </svg>
  ),
  Verified: ({ className }: { className?: string }) => (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className || "w-5 h-5 text-blue-500 shrink-0"}>
      <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10 10-4.5 10-10S17.5 2 12 2zm-1.9 14.7L6 12.6l1.5-1.5 2.6 2.6 6.4-6.4 1.5 1.5-7.9 7.9z" />
    </svg>
  ),
  Check: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  ),
  Message: () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  ),
};

interface StatItemProps {
  number: string | number;
  label: string;
  isOrange?: boolean;
  onClick?: () => void;
}

const StatItem: React.FC<StatItemProps> = ({ number, label, isOrange, onClick }) => (
  <div
    onClick={onClick}
    className={`flex flex-col items-center justify-center flex-1 border-e border-zinc-200/80 dark:border-white/5 last:border-0 ${
      onClick ? 'cursor-pointer active:scale-95 transition-transform' : ''
    }`}
  >
    <span
      className={`text-[17px] font-bold tabular-nums ${
        isOrange ? 'text-amber-500 dark:text-orange-400 flex items-center gap-1' : 'text-[#09090B] dark:text-white'
      }`}
    >
      {number}
      {isOrange && <span className="text-xs">★</span>}
    </span>
    <span className="text-[11px] text-zinc-500 mt-1">{label}</span>
  </div>
);

const isExternalSampleVideo = (item: any): boolean => {
  if (!item) return true;
  if (isPixabayOrExternalItem(item)) return true;
  const rawUrl = String(item.video_url || item.videoUrl || item.media_url || item.mediaUrl || '').toLowerCase();
  if (
    rawUrl.includes('pixabay.com') ||
    rawUrl.includes('cdn.pixabay') ||
    rawUrl.includes('mixkit') ||
    rawUrl.includes('zencdn.net') ||
    rawUrl.includes('gtv-videos-bucket')
  ) {
    return true;
  }
  return false;
};

const isVideoMedia = (url?: string, item?: any): boolean => {
  if (!url || typeof url !== 'string') {
    return Boolean(
      item?.mediaType === 'video' ||
        item?.media_type === 'video' ||
        item?.category === 'reels' ||
        item?.video_url ||
        item?.videoUrl
    );
  }
  const clean = url.trim().toLowerCase();
  if (
    item?.mediaType === 'video' ||
    item?.media_type === 'video' ||
    item?.category === 'reels' ||
    Boolean(item?.video_url) ||
    Boolean(item?.videoUrl)
  ) {
    return true;
  }
  return (
    clean.endsWith('.mp4') ||
    clean.endsWith('.mov') ||
    clean.endsWith('.webm') ||
    clean.includes('.mp4?') ||
    clean.includes('.mov?') ||
    clean.includes('.webm?') ||
    (clean.includes('/uploads/') && clean.includes('.mp4'))
  );
};

const ProfileLazyImage: React.FC<{
  src: string;
  alt: string;
  className?: string;
}> = React.memo(({ src, alt, className = '' }) => (
  <SafeFeedImage
    src={src}
    alt={alt}
    compact
    className={className}
  />
));

const renderMediaThumbnail = (mediaUrl?: string, item?: any) => {
  if (!mediaUrl || typeof mediaUrl !== 'string' || !mediaUrl.trim()) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-purple-950/40 via-zinc-900 to-zinc-950 flex flex-col items-center justify-center text-zinc-500">
        <Film className="w-6 h-6 text-purple-400/60" />
      </div>
    );
  }

  const cleanUrl = mediaUrl.trim();
  if (isVideoMedia(cleanUrl, item)) {
    return (
      <video
        src={`${cleanUrl}#t=0.1`}
        muted
        playsInline
        preload="metadata"
        {...({ referrerPolicy: 'no-referrer' } as any)}
        className="w-full h-full object-cover"
      />
    );
  }

  return (
    <ProfileLazyImage
      src={cleanUrl}
      alt="منشور"
      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
    />
  );
};

interface ProfileScreenProps {
  viewUser?: EvaUser;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({ viewUser }) => {
  const {
    currentUser,
    session: evaSession,
    openDevLab,
    setCurrentUser,
    users,
    setUsers,
    profilesMap,
    setProfilesMap,
    profileCacheRef,
    posts: globalPosts,
    reels: globalReels,
    setActiveTab,
    openChatWithUser,
    setIsCreatePostOpen,
    showToast,
    viewedProfileId,
    setViewedProfileId,
    viewedProfileUser,
    toggleBlockUser,
    blockUser,
    unblockUser,
    isUserBlocked,
    isBlockedByMe: checkIsBlockedByMe,
    hasBlockedMe: checkHasBlockedMe,
    blockedByMeIds,
    blockedMeIds,
    blockedUsers,
    previousTab,
    supabaseConfig,
    followingIds,
    isUserFollowing,
    getFollowStatus,
    checkFollowStatus,
    openFollowsList,
    setActiveReelIdToOpen,
    setActiveStory,
    allStories: contextAllStories,
    hasActiveStory: contextHasActiveStory,
    setHasActiveStory,
    refreshAllStories,
    getUserPresenceText,
    goBack,
    requireAuth,
    registerBackHandler,
  } = useEva();
  const { session: authSession } = useAuth();
  const { isOfficialEvaUser } = useEvaProfile();
  useViewedStorySync();

  const directAvatarInputRef = useRef<HTMLInputElement | null>(null);
  const [isUploadingDirectAvatar, setIsUploadingDirectAvatar] = useState(false);
  const [localAllStories, setLocalAllStories] = useState<any[]>([]);
  const [viewedProfileHasActiveStory, setViewedProfileHasActiveStory] = useState<boolean>(false);
  const [storiesFetchError, setStoriesFetchError] = useState<string | null>(null);
  const [rawStoriesCount, setRawStoriesCount] = useState<number>(0);

  const rawTarget = safeId(viewedProfileId) || '';
  const targetUserId = rawTarget || (viewUser ? (safeId(viewUser.id) || '') : (safeId(currentUser?.id) || ''));
  const normTargetId = String(targetUserId).replace(/^@/, '').trim().toLowerCase();

  const cachedEntry =
    profileCacheRef?.current?.[targetUserId] ||
    profileCacheRef?.current?.[normTargetId] ||
    null;

  const baseUser =
    cachedEntry?.user ||
    profilesMap?.[targetUserId] ||
    profilesMap?.[normTargetId] ||
    users.find((u) => {
      const uid = String(u.id || '').trim().toLowerCase();
      const uname = String(u.username || '').replace(/^@/, '').trim().toLowerCase();
      const uhandle = String(u.handle || '').replace(/^@/, '').trim().toLowerCase();
      return uid === normTargetId || (normTargetId && (uname === normTargetId || uhandle === normTargetId));
    }) ||
    (viewUser && String(viewUser.id).toLowerCase() === normTargetId ? viewUser : null) ||
    (viewedProfileUser && String(viewedProfileUser.id).toLowerCase() === normTargetId ? viewedProfileUser : null) ||
    (currentUser && normTargetId === String(currentUser.id).toLowerCase() ? currentUser : null);

  const isOwnProfile = Boolean(
    currentUser?.id &&
      (!targetUserId ||
        String(targetUserId).toLowerCase() === String(currentUser.id).toLowerCase() ||
        String(normTargetId) === String(currentUser.id).toLowerCase())
  );

  const [fetchedUserData, setFetchedUserData] = useState<EvaUser | null>(() => cachedEntry?.user || null);
  const [posts, setPosts] = useState<EvaPost[]>(() => {
    if (cachedEntry?.posts && cachedEntry.posts.length > 0) return cachedEntry.posts;
    if (Array.isArray(globalPosts) && globalPosts.length > 0 && normTargetId) {
      const matched = globalPosts.filter((p: any) => {
        const pid = String(p.user_id || p.authorId || p.author?.id || '').trim().toLowerCase();
        return pid === normTargetId && !isExternalSampleVideo(p);
      });
      if (matched.length > 0) return matched;
    }
    return [];
  });
  const [fetchedUserReels, setFetchedUserReels] = useState<EvaReel[]>(() => {
    if (cachedEntry?.reels && cachedEntry.reels.length > 0) return cachedEntry.reels;
    if (Array.isArray(globalReels) && globalReels.length > 0 && normTargetId) {
      const matched = globalReels.filter((r: any) => {
        const rid = String(r.authorId || (r as any).user_id || '').trim().toLowerCase();
        return rid === normTargetId && !isExternalSampleVideo(r);
      });
      if (matched.length > 0) return matched;
    }
    return [];
  });
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isFetchingData, setIsFetchingData] = useState<boolean>(false);

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);
  const [isOptionsMenuOpen, setIsOptionsMenuOpen] = useState(false);
  const [isAboutSheetOpen, setIsAboutSheetOpen] = useState(false);
  const [isLevelHubOpen, setIsLevelHubOpen] = useState(false);
  const [isCharacterStudioOpen, setIsCharacterStudioOpen] = useState(false);
  const [profileCharFocus, setProfileCharFocus] = useState<CameraFocusMode>('full');

  const handleOpenLevelHub = useCallback(() => {
    if (!isOwnProfile) return;
    setIsLevelHubOpen(true);
  }, [isOwnProfile]);

  useEffect(() => {
    if (!isOwnProfile && isLevelHubOpen) {
      setIsLevelHubOpen(false);
    }
    if (!isOwnProfile && isCharacterStudioOpen) {
      setIsCharacterStudioOpen(false);
    }
  }, [isOwnProfile, isLevelHubOpen, isCharacterStudioOpen]);

  const [activeTabSub, setActiveTabSub] = useState<'grid' | 'reels' | 'character'>('grid');
  const [selectedPost, setSelectedPost] = useState<any>(null);
  const [isSelectedPostOptionsOpen, setIsSelectedPostOptionsOpen] = useState(false);
  const [removedSyncTick, setRemovedSyncTick] = useState(0);
  const profileScrollRef = useRef<HTMLDivElement | null>(null);
  const topHeaderRef = useRef<HTMLDivElement | null>(null);
  const upperBioRef = useRef<HTMLDivElement | null>(null);
  const tabsBarRef = useRef<HTMLDivElement | null>(null);
  const prevTabSubRef = useRef<'grid' | 'reels' | 'character'>('grid');
  const [headerHeightPx, setHeaderHeightPx] = useState(73);
  const [tabsHeightPx, setTabsHeightPx] = useState(43);

  useEffect(() => {
    const scrollEl = profileScrollRef.current;
    const bioEl = upperBioRef.current;
    const prevTab = prevTabSubRef.current;
    prevTabSubRef.current = activeTabSub;

    if (!scrollEl) return;
    if (activeTabSub === 'character' && bioEl) {
      const raf = window.requestAnimationFrame(() => {
        scrollEl.scrollTo({
          top: Math.max(0, bioEl.offsetHeight),
          behavior: 'auto',
        });
      });
      return () => window.cancelAnimationFrame(raf);
    }
    if (prevTab === 'character' && activeTabSub !== 'character') {
      const raf = window.requestAnimationFrame(() => {
        scrollEl.scrollTo({ top: 0, behavior: 'smooth' });
      });
      return () => window.cancelAnimationFrame(raf);
    }
  }, [activeTabSub]);

  useEffect(() => {
    return registerBackHandler(() => {
      if (isCharacterStudioOpen) {
        setIsCharacterStudioOpen(false);
        return true;
      }
      if (selectedPost) {
        setSelectedPost(null);
        return true;
      }
      if (isOptionsMenuOpen) {
        setIsOptionsMenuOpen(false);
        return true;
      }
      if (isAboutSheetOpen) {
        setIsAboutSheetOpen(false);
        return true;
      }
      if (isLevelHubOpen) {
        setIsLevelHubOpen(false);
        return true;
      }
      if (isEditProfileOpen) {
        setIsEditProfileOpen(false);
        return true;
      }
      if (isSettingsOpen) {
        setIsSettingsOpen(false);
        return true;
      }
      return false;
    });
  }, [
    registerBackHandler,
    isCharacterStudioOpen,
    selectedPost,
    isOptionsMenuOpen,
    isAboutSheetOpen,
    isLevelHubOpen,
    isEditProfileOpen,
    isSettingsOpen,
  ]);

  // 1. Optimistic Preloading: If viewing own profile, IMMEDIATELY default displayUser to currentUser
  const displayUser = isOwnProfile
    ? (currentUser || baseUser)
    : (fetchedUserData || baseUser || (currentUser && isOwnProfile ? currentUser : null));

  const safeProfile: EvaUser =
    displayUser ||
    (isOwnProfile ? currentUser : null) ||
    currentUser || ({
      id: targetUserId || 'guest',
      username: 'عضو إيفا',
      handle: '@user',
      email: 'user@eva.social',
      avatar: (currentUser as any)?.avatar_url || (currentUser as any)?.avatar || '',
      avatar_url: (currentUser as any)?.avatar_url || (currentUser as any)?.avatar || '',
      bio: 'عضو في مجتمع вιѕнσ',
      level: 1,
      xp: 0,
      role: 'user',
      status: 'active',
      is_banned: false,
      isVerified: false,
      isVip: false,
      createdAt: new Date().toISOString(),
      lastActiveAt: new Date().toISOString(),
      badges: [],
      stats: { postsCount: 0, commentsCount: 0, followersCount: 0, followingCount: 0, likesReceived: 0 },
    } as EvaUser);

  const resolvedActualId = displayUser?.id || safeProfile.id || targetUserId;
  const profileId = resolvedActualId;

  // Directional Block State (isBlockedByMe vs hasBlockedMe)
  const [profileBlockedByMe, setProfileBlockedByMe] = useState<boolean>(() =>
    !isOwnProfile && resolvedActualId ? checkIsBlockedByMe(resolvedActualId) : false
  );
  const [profileHasBlockedMe, setProfileHasBlockedMe] = useState<boolean>(() =>
    !isOwnProfile && resolvedActualId ? checkHasBlockedMe(resolvedActualId) : false
  );
  const [isBlockActionBusy, setIsBlockActionBusy] = useState<boolean>(false);

  // Sync directional block state from EvaContext sets & direct Supabase queries (string-safe + UUID-safe)
  useEffect(() => {
    const myIdStr = String(currentUser?.id || '').trim();
    const targetIdStr = String(resolvedActualId || '').trim();
    if (isOwnProfile || !targetIdStr || !myIdStr) {
      setProfileBlockedByMe(false);
      setProfileHasBlockedMe(false);
      return;
    }

    setProfileBlockedByMe(blockedByMeIds.has(targetIdStr));
    setProfileHasBlockedMe(blockedMeIds.has(targetIdStr));

    let isMounted = true;
    const verifyBlockStates = async () => {
      const supabase = getSupabaseClient(supabaseConfig) || getSupabaseClient();
      if (!supabase) return;

      try {
        const canQueryUuidBlocks = isValidUuid(myIdStr) && isValidUuid(targetIdStr);
        const [evaByMeRes, evaBlockedMeRes, byMeRes, blockedMeRes] = await Promise.allSettled([
          supabase
            .from('eva_blocks')
            .select('id')
            .eq('blocker_id', myIdStr)
            .eq('blocked_id', targetIdStr)
            .maybeSingle(),
          supabase
            .from('eva_blocks')
            .select('id')
            .eq('blocker_id', targetIdStr)
            .eq('blocked_id', myIdStr)
            .maybeSingle(),
          canQueryUuidBlocks
            ? supabase
                .from('blocks')
                .select('id')
                .eq('blocker_id', myIdStr)
                .eq('blocked_id', targetIdStr)
                .maybeSingle()
            : Promise.resolve({ data: null, error: null }),
          canQueryUuidBlocks
            ? supabase
                .from('blocks')
                .select('id')
                .eq('blocker_id', targetIdStr)
                .eq('blocked_id', myIdStr)
                .maybeSingle()
            : Promise.resolve({ data: null, error: null }),
        ]);

        if (!isMounted) return;
        const evaByMe = evaByMeRes.status === 'fulfilled' && !evaByMeRes.value.error && Boolean(evaByMeRes.value.data);
        const evaBlockedMe =
          evaBlockedMeRes.status === 'fulfilled' && !evaBlockedMeRes.value.error && Boolean(evaBlockedMeRes.value.data);
        const stdByMe = byMeRes.status === 'fulfilled' && !byMeRes.value.error && Boolean(byMeRes.value.data);
        const stdBlockedMe =
          blockedMeRes.status === 'fulfilled' && !blockedMeRes.value.error && Boolean(blockedMeRes.value.data);

        const anyByMeSucceeded =
          (evaByMeRes.status === 'fulfilled' && !evaByMeRes.value.error) ||
          (canQueryUuidBlocks && byMeRes.status === 'fulfilled' && !byMeRes.value.error);
        const anyBlockedMeSucceeded =
          (evaBlockedMeRes.status === 'fulfilled' && !evaBlockedMeRes.value.error) ||
          (canQueryUuidBlocks && blockedMeRes.status === 'fulfilled' && !blockedMeRes.value.error);

        if (anyByMeSucceeded) {
          setProfileBlockedByMe(evaByMe || stdByMe);
        }
        if (anyBlockedMeSucceeded) {
          setProfileHasBlockedMe(evaBlockedMe || stdBlockedMe);
        }
      } catch {}
    };

    void verifyBlockStates();
    return () => {
      isMounted = false;
    };
  }, [isOwnProfile, resolvedActualId, currentUser?.id, supabaseConfig, blockedByMeIds, blockedMeIds]);

  const isBlockedByMe = !isOwnProfile && (profileBlockedByMe || checkIsBlockedByMe(resolvedActualId));
  const hasBlockedMe = !isOwnProfile && (profileHasBlockedMe || checkHasBlockedMe(resolvedActualId));
  const isEitherBlocked = !isOwnProfile && (isBlockedByMe || hasBlockedMe);

  useEffect(() => {
    const measure = () => {
      if (topHeaderRef.current) {
        setHeaderHeightPx(topHeaderRef.current.offsetHeight || 73);
      }
      if (tabsBarRef.current) {
        setTabsHeightPx(tabsBarRef.current.offsetHeight || 43);
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    if (topHeaderRef.current) ro.observe(topHeaderRef.current);
    if (tabsBarRef.current) ro.observe(tabsBarRef.current);
    return () => ro.disconnect();
  }, [isEitherBlocked, isSettingsOpen, isFetchingData, activeTabSub]);

  const [liveFollowersCount, setLiveFollowersCount] = useState<number>(
    () => cachedEntry?.followersCount ?? baseUser?.stats?.followersCount ?? 0
  );
  const [liveFollowingCount, setLiveFollowingCount] = useState<number>(
    () => cachedEntry?.followingCount ?? baseUser?.stats?.followingCount ?? 0
  );

  const [followStatus, setFollowStatus] = useState<FollowRelationStatus>(() => {
    if (!currentUser?.id || !resolvedActualId || currentUser.id === resolvedActualId) return 'none';
    if (getFollowStatus) {
      const ctxStatus = getFollowStatus(resolvedActualId);
      if (ctxStatus !== 'none') return ctxStatus;
    }
    if (typeof cachedEntry?.isFollowing === 'boolean' && cachedEntry.isFollowing) return 'accepted';
    try {
      const localFollows: string[] = JSON.parse(
        localStorage.getItem(`eva_following_${currentUser.id}`) || '[]'
      );
      if (localFollows.includes(resolvedActualId)) return 'accepted';
      const localPending: string[] = JSON.parse(
        localStorage.getItem(`eva_pending_following_${currentUser.id}`) || '[]'
      );
      if (localPending.includes(resolvedActualId)) return 'pending';
    } catch {}
    return isUserFollowing && isUserFollowing(resolvedActualId) ? 'accepted' : 'none';
  });

  const isFollowing = followStatus === 'accepted';
  const profileUser = displayUser || safeProfile;

  const isTargetAccountPrivate = Boolean(
    (fetchedUserData as any)?.is_private ??
      (profileUser as any)?.is_private ??
      (baseUser as any)?.is_private ??
      false
  );

  const acceptedFollowSet = useMemo(() => {
    const next = new Set<string>(Array.from(followingIds || []).map(String));
    if (followStatus === 'accepted' && resolvedActualId) {
      next.add(String(resolvedActualId));
    }
    return next;
  }, [followingIds, followStatus, resolvedActualId]);

  const canViewProfileContent = useMemo(
    () =>
      isOwnProfile ||
      canViewUserContent(
        { id: resolvedActualId || profileUser?.id, is_private: isTargetAccountPrivate },
        currentUser?.id,
        acceptedFollowSet
      ),
    [isOwnProfile, resolvedActualId, profileUser?.id, isTargetAccountPrivate, currentUser?.id, acceptedFollowSet]
  );

  // Immediately hydrate from profileCacheRef when switching to another profileId
  useEffect(() => {
    if (!profileId) return;
    const cached =
      profileCacheRef?.current?.[profileId] ||
      profileCacheRef?.current?.[normTargetId];
    if (cached) {
      if (cached.user) setFetchedUserData(cached.user);
      if (cached.posts && canViewProfileContent) setPosts(cached.posts);
      if (cached.reels && canViewProfileContent) setFetchedUserReels(cached.reels);
      if (typeof cached.followersCount === 'number') setLiveFollowersCount(cached.followersCount);
      if (typeof cached.followingCount === 'number') setLiveFollowingCount(cached.followingCount);
      if (getFollowStatus) {
        const ctxStatus = getFollowStatus(profileId);
        if (ctxStatus !== 'none') {
          setFollowStatus(ctxStatus);
        } else if (typeof cached.isFollowing === 'boolean') {
          setFollowStatus(cached.isFollowing ? 'accepted' : 'none');
        }
      } else if (typeof cached.isFollowing === 'boolean') {
        setFollowStatus(cached.isFollowing ? 'accepted' : 'none');
      }
    } else if (canViewProfileContent) {
      // Pre-populate from globalPosts if available for 0ms display
      const fromFeed = (globalPosts || []).filter((p: any) => {
        const pid = String(p.user_id || p.authorId || p.author?.id || '').trim().toLowerCase();
        return pid === String(profileId).toLowerCase() && !isExternalSampleVideo(p);
      });
      if (fromFeed.length > 0) {
        setPosts(fromFeed);
      }
    }
  }, [profileId, normTargetId, canViewProfileContent]);

  const updateProfileCache = useCallback(
    (patch: Record<string, any>) => {
      if (!profileId || !profileCacheRef?.current) return;
      const prev = profileCacheRef.current[profileId] || {};
      const updated = { ...prev, ...patch, updatedAt: Date.now() };
      profileCacheRef.current[profileId] = updated;
      if (normTargetId) {
        profileCacheRef.current[normTargetId] = updated;
      }
      try {
        sessionStorage.setItem('eva_session_profile_cache', JSON.stringify(profileCacheRef.current));
      } catch {}
    },
    [profileId, normTargetId, profileCacheRef]
  );

  // Canonical owner identifiers (both user_id and username/handle) for matching all user posts & reels
  const profileOwnerMatchers = useMemo(() => {
    const idSet = new Set<string>();
    const addId = (val: unknown) => {
      const s = String(val || '').trim().toLowerCase();
      if (s && s !== 'guest') idSet.add(s);
    };
    addId(profileId);
    addId(resolvedActualId);
    if (isOwnProfile) {
      addId(currentUser?.id);
      addId(authSession?.user?.id);
      addId(evaSession?.user?.id);
    }

    const IGNORED_USERNAMES = new Set([
      '',
      'user',
      'member',
      'guest',
      'anonymous',
      'unknown',
      'مستخدم',
      'عضو',
      'عضو إيفا',
      'عضو eva',
      'مستخدم إيفا',
      'مستخدم вιѕнσ',
    ]);
    const usernameSet = new Set<string>();
    const addUsername = (val: unknown) => {
      if (typeof val !== 'string') return;
      const cleaned = val.trim().replace(/^@+/, '').toLowerCase();
      if (cleaned && !IGNORED_USERNAMES.has(cleaned)) {
        usernameSet.add(cleaned);
      }
    };
    addUsername(safeProfile?.username);
    addUsername(safeProfile?.handle);
    if (isOwnProfile) {
      addUsername(currentUser?.username);
      addUsername(currentUser?.handle);
    } else if (fetchedUserData) {
      addUsername(fetchedUserData.username);
      addUsername(fetchedUserData.handle);
    }

    const primaryUsername = Array.from(usernameSet)[0] || '';

    const matchesItem = (item: any): boolean => {
      if (!item) return false;
      const itemIdCandidates = [
        item.user_id,
        item.author_id,
        item.authorId,
        item.userId,
        item.creator_id,
        item.author?.id,
        item.user?.id,
        item.profiles?.id,
      ];
      for (const cand of itemIdCandidates) {
        const s = String(cand || '').trim().toLowerCase();
        if (s && idSet.has(s)) return true;
      }

      if (usernameSet.size > 0) {
        const itemUsernameCandidates = [
          item.username,
          item.user_name,
          item.author_username,
          item.author_handle,
          item.handle,
          item.author?.username,
          item.author?.handle,
          item.user?.username,
          item.user?.handle,
          item.profiles?.username,
        ];
        for (const cand of itemUsernameCandidates) {
          if (typeof cand !== 'string') continue;
          const cleaned = cand.trim().replace(/^@+/, '').toLowerCase();
          if (cleaned && usernameSet.has(cleaned)) return true;
        }
      }
      return false;
    };

    return {
      idSet,
      usernameSet,
      primaryUsername,
      matchesItem,
    };
  }, [
    profileId,
    resolvedActualId,
    isOwnProfile,
    currentUser?.id,
    currentUser?.username,
    currentUser?.handle,
    authSession?.user?.id,
    evaSession?.user?.id,
    safeProfile?.username,
    safeProfile?.handle,
    fetchedUserData,
  ]);

  // Fetch user posts strictly from Supabase (both `posts` and `eva_posts`, by user_id/author_id AND username)
  useEffect(() => {
    if (isEitherBlocked || !canViewProfileContent) {
      setPosts([]);
      setIsLoading(false);
      return;
    }

    const fetchUserPosts = async () => {
      if (shouldSkipNetworkRequest('profile_posts')) {
        setIsLoading(false);
        return;
      }
      const cachedPosts = profileCacheRef?.current?.[profileId]?.posts;
      if (!cachedPosts && posts.length === 0) {
        setIsLoading(true);
      }
      try {
        const supabase = getSupabaseClient(supabaseConfig) || getSupabaseClient();
        if (!supabase) {
          return;
        }

        const hydrateProfilePostLikes = async (items: any[]) => {
          if (!items.length || shouldSkipNetworkRequest('profile_posts')) return items;
          const postIds = items.map((p) => String(p.id)).filter(Boolean);
          if (!postIds.length) return items;
          try {
            const [uLikesRes, aLikesRes] = await Promise.allSettled([
              currentUser?.id
                ? supabase.from('eva_post_likes').select('post_id').eq('user_id', currentUser.id).in('post_id', postIds)
                : Promise.resolve({ data: null, error: null }),
              supabase.from('eva_post_likes').select('post_id').in('post_id', postIds).limit(2000),
            ]);
            const likedSet = new Set<string>();
            const hasUserLikes =
              Boolean(currentUser?.id) &&
              uLikesRes.status === 'fulfilled' &&
              !uLikesRes.value?.error &&
              Array.isArray(uLikesRes.value?.data);
            if (hasUserLikes) {
              (uLikesRes as PromiseFulfilledResult<any>).value.data.forEach((r: any) => {
                if (r?.post_id) likedSet.add(String(r.post_id));
              });
            }
            const countsMap = new Map<string, number>();
            const hasAllLikes =
              aLikesRes.status === 'fulfilled' &&
              !aLikesRes.value?.error &&
              Array.isArray(aLikesRes.value?.data);
            if (hasAllLikes) {
              (aLikesRes as PromiseFulfilledResult<any>).value.data.forEach((r: any) => {
                if (r?.post_id) {
                  const pid = String(r.post_id);
                  countsMap.set(pid, (countsMap.get(pid) || 0) + 1);
                }
              });
            }
            return items.map((p) => {
              const pid = String(p.id);
              const nextCount = hasAllLikes ? (countsMap.get(pid) ?? 0) : p.likesCount;
              const nextLiked = hasUserLikes ? likedSet.has(pid) : Boolean(p.userHasLiked ?? p.user_has_liked);
              return {
                ...p,
                likesCount: nextCount,
                likes_count: nextCount,
                userHasLiked: nextLiked,
                user_has_liked: nextLiked,
                isLikedByMe: nextLiked,
              };
            });
          } catch {
            return items;
          }
        };

        const runTablePostsQuery = async (
          table: 'posts' | 'eva_posts',
          applyVisitorFilter: boolean
        ): Promise<any[]> => {
          if (isTableUnsupported(table) || shouldSkipNetworkRequest('profile_posts')) {
            return [];
          }
          if (table === 'posts' && !isValidUuid(profileId)) {
            return [];
          }

          const buildQuery = (filterCol: 'user_id' | 'author_id', withModFilter: boolean) => {
            let q = supabase.from(table).select('*').eq(filterCol, profileId);
            if (withModFilter) {
              q = q.or('moderation_status.eq.approved,moderation_status.is.null');
            }
            return q.order('created_at', { ascending: false });
          };

          const primaryExpr: 'user_id' | 'author_id' =
            table === 'posts' ? 'user_id' : 'author_id';
          const fallbackExpr: 'user_id' | 'author_id' =
            table === 'posts' ? 'author_id' : 'user_id';

          const runColAttempt = async (col: 'user_id' | 'author_id') => {
            if (isTableUnsupported(table) || isColumnUnsupported(table, col)) {
              return { data: null, error: null, skipped: true };
            }
            const useMod = applyVisitorFilter && !isColumnUnsupported(table, 'moderation_status');
            let res = await buildQuery(col, useMod);
            if (res.error && useMod && isSchemaMissingError(res.error)) {
              const missing = recordSupabaseSchemaError(table, res.error);
              if (missing === 'moderation_status') {
                res = await buildQuery(col, false);
              }
            }
            return { data: res.data, error: res.error, skipped: false };
          };

          let attempt = await runColAttempt(primaryExpr);
          if (attempt.error && isSchemaMissingError(attempt.error)) {
            recordSupabaseSchemaError(table, attempt.error, primaryExpr);
            attempt = await runColAttempt(fallbackExpr);
          }

          if (attempt.error) {
            if (isSchemaMissingError(attempt.error)) {
              recordSupabaseSchemaError(table, attempt.error, fallbackExpr);
            } else if (isNetworkError(attempt.error)) {
              markNetworkFailure(attempt.error, 'profile_posts');
            } else if (attempt.error.code !== 'PGRST205') {
              console.error(`[ProfileScreen] Supabase fetch error on table "${table}":`, attempt.error);
            }
            return [];
          }

          markNetworkSuccess('profile_posts');
          return Array.isArray(attempt.data) ? attempt.data : [];
        };

        const shouldFilterForVisitor = !isOwnProfile;
        const [publicPostsRows, evaPostsRows] = await Promise.all([
          runTablePostsQuery('posts', shouldFilterForVisitor),
          runTablePostsQuery('eva_posts', shouldFilterForVisitor),
        ]);

        // Merge & deduplicate rows from BOTH `posts` and `eva_posts` so posts published via any flow always appear
        const mergedRawMap = new Map<string, any>();
        for (const row of [...publicPostsRows, ...evaPostsRows]) {
          if (!row?.id || isExternalSampleVideo(row)) continue;
          const key = String(row.id);
          if (!mergedRawMap.has(key)) {
            mergedRawMap.set(key, row);
          } else {
            const existing = mergedRawMap.get(key);
            mergedRawMap.set(key, {
              ...row,
              ...existing,
              moderation_status: existing.moderation_status ?? row.moderation_status ?? null,
              is_reel: existing.is_reel ?? row.is_reel ?? false,
            });
          }
        }

        const mergedRawList = Array.from(mergedRawMap.values())
          .filter((row) => isPostVisibleForProfileViewer(row, isOwnProfile))
          .sort(
            (a, b) =>
              (Date.parse(b?.created_at || b?.createdAt || '') || 0) -
              (Date.parse(a?.created_at || a?.createdAt || '') || 0)
          );

        const normalizedPosts = await hydrateProfilePostLikes(
          mergedRawList.map((p: any) => normalizePost(p, displayUser || safeProfile))
        );

        setPosts((prev) => {
          // Preserve any freshly confirmed post created during this session if the DB query raced ahead
          const fetchedIds = new Set(normalizedPosts.map((p) => String(p.id)));
          const freshLocalConfirmed = prev.filter((p: any) => {
            if (!p?.id || fetchedIds.has(String(p.id))) return false;
            if (!profileOwnerMatchers.matchesItem(p)) return false;
            if (!isPostVisibleForProfileViewer(p, isOwnProfile)) return false;
            const ageMs = Date.now() - (Date.parse(p.createdAt || p.created_at || '') || 0);
            return ageMs >= 0 && ageMs < 5 * 60 * 1000;
          });
          const finalList = [...freshLocalConfirmed, ...normalizedPosts];
          updateProfileCache({ posts: finalList });
          return finalList;
        });
      } catch (err) {
        if (isNetworkError(err)) {
          if (markNetworkFailure(err, 'profile_posts')) {
            console.warn('[ProfileScreen] Network cooldown active while fetching profile posts');
          }
        } else {
          console.error('[ProfileScreen] Profile Fetch Error:', err);
        }
      } finally {
        setIsLoading(false);
      }
    };

    if (profileId) void fetchUserPosts();
  }, [
    profileId,
    isOwnProfile,
    currentUser?.id,
    profileOwnerMatchers.primaryUsername,
    supabaseConfig,
    isEitherBlocked,
    canViewProfileContent,
  ]);

  // Immediately sync Profile posts & reels lists/counts when owner publishes or permanently deletes content anywhere
  useEffect(() => {
    const onPostCreated = (e: any) => {
      const created = e?.detail;
      if (!created?.id || !profileId || isExternalSampleVideo(created)) return;
      const ownerId = String(
        created.user_id || created.author_id || created.authorId || created.author?.id || ''
      )
        .trim()
        .toLowerCase();
      if (!ownerId || ownerId !== String(profileId).trim().toLowerCase()) return;
      if (!isPostVisibleForProfileViewer(created, isOwnProfile)) return;

      const normalized = normalizePost(created, displayUser || safeProfile);
      setPosts((prev) => {
        const next = [normalized, ...prev.filter((p) => String(p?.id) !== String(normalized.id))];
        updateProfileCache({ posts: next });
        return next;
      });
    };

    const onPostDeleted = (e: any) => {
      const deletedId = String(e?.detail?.postId || e?.detail?.id || '');
      if (!deletedId) return;
      setPosts((prev) => {
        const next = prev.filter((p) => String(p?.id) !== deletedId);
        updateProfileCache({ posts: next });
        return next;
      });
      setFetchedUserReels((prev) => {
        const next = prev.filter((r: any) => String(r?.id) !== deletedId);
        updateProfileCache({ reels: next });
        return next;
      });
      setSelectedPost((prev: any) => (prev && String(prev.id) === deletedId ? null : prev));
      setRemovedSyncTick((t) => t + 1);
    };

    const onReelDeleted = (e: any) => {
      const deletedId = String(e?.detail?.reelId || e?.detail?.id || '');
      if (!deletedId) return;
      setFetchedUserReels((prev) => {
        const next = prev.filter((r: any) => String(r?.id) !== deletedId);
        updateProfileCache({ reels: next });
        return next;
      });
      setPosts((prev) => {
        const next = prev.filter((p) => String(p?.id) !== deletedId);
        updateProfileCache({ posts: next });
        return next;
      });
      setSelectedPost((prev: any) => (prev && String(prev.id) === deletedId ? null : prev));
      setRemovedSyncTick((t) => t + 1);
    };

    const client = getSupabaseClient(supabaseConfig) || getSupabaseClient();
    void fetchRemovedPostIds(client).then(() => {
      setRemovedSyncTick((t) => t + 1);
    });

    window.addEventListener('eva_post_created', onPostCreated);
    window.addEventListener('eva_post_deleted', onPostDeleted);
    window.addEventListener('eva_reel_deleted', onReelDeleted);
    window.addEventListener('bisho_item_hidden', onPostDeleted);
    return () => {
      window.removeEventListener('eva_post_created', onPostCreated);
      window.removeEventListener('eva_post_deleted', onPostDeleted);
      window.removeEventListener('eva_reel_deleted', onReelDeleted);
      window.removeEventListener('bisho_item_hidden', onPostDeleted);
    };
  }, [profileId, isOwnProfile, displayUser, safeProfile, updateProfileCache, supabaseConfig]);

  const [pendingDeleteProfilePost, setPendingDeleteProfilePost] = useState<any | null>(null);
  const [isDeletingProfilePost, setIsDeletingProfilePost] = useState(false);

  const handleConfirmDeleteProfilePost = async () => {
    if (!pendingDeleteProfilePost || !currentUser?.id || isDeletingProfilePost) return;
    if (!isStrictContentOwner(currentUser.id, pendingDeleteProfilePost)) {
      setPendingDeleteProfilePost(null);
      return;
    }

    setIsDeletingProfilePost(true);
    try {
      const client = getSupabaseClient(supabaseConfig) || getSupabaseClient();
      const result = await permanentlyDeletePost({
        supabase: client,
        postId: String(pendingDeleteProfilePost.id),
        currentUserId: String(currentUser.id),
        post: pendingDeleteProfilePost,
      });

      if (!result.ok) {
        showToast(
          result.errorMessage || 'تعذر الحذف، حاول مجدداً',
          undefined,
          'error'
        );
        setPendingDeleteProfilePost(null);
        return;
      }

      setPendingDeleteProfilePost(null);
      setSelectedPost(null);
      showToast('تم الحذف', undefined, 'success');
    } catch (err: any) {
      console.error('[ProfileScreen delete error]', err?.message || err);
      showToast('تعذر الحذف، حاول مجدداً', undefined, 'error');
      setPendingDeleteProfilePost(null);
    } finally {
      setIsDeletingProfilePost(false);
    }
  };

  // Persistent 3-state Follow Relationship Check on Mount ('none' | 'pending' | 'accepted')
  useEffect(() => {
    let isMounted = true;
    const checkFollowStatusAsync = async () => {
      if (!currentUser?.id || !resolvedActualId || currentUser.id === resolvedActualId) return;

      try {
        const client = getSupabaseClient(supabaseConfig) || getSupabaseClient();
        if (client) {
          const rel = await getFollowRelationship(
            client,
            String(currentUser.id),
            String(resolvedActualId)
          );

          if (isMounted) {
            setFollowStatus(rel);
            updateProfileCache({ isFollowing: rel === 'accepted' });

            try {
              const localFollows: string[] = JSON.parse(
                localStorage.getItem(`eva_following_${currentUser.id}`) || '[]'
              );
              const updatedAccepted =
                rel === 'accepted'
                  ? Array.from(new Set([...localFollows.map(String), String(resolvedActualId)]))
                  : localFollows.map(String).filter((id) => id !== String(resolvedActualId));
              localStorage.setItem(`eva_following_${currentUser.id}`, JSON.stringify(updatedAccepted));

              const localPending: string[] = JSON.parse(
                localStorage.getItem(`eva_pending_following_${currentUser.id}`) || '[]'
              );
              const updatedPending =
                rel === 'pending'
                  ? Array.from(new Set([...localPending.map(String), String(resolvedActualId)]))
                  : localPending.map(String).filter((id) => id !== String(resolvedActualId));
              localStorage.setItem(`eva_pending_following_${currentUser.id}`, JSON.stringify(updatedPending));
            } catch {}
          }
        }
      } catch (err) {
        console.warn('Failed to verify follow status from Supabase:', err);
      }
    };

    void checkFollowStatusAsync();
    return () => {
      isMounted = false;
    };
  }, [resolvedActualId, currentUser?.id, supabaseConfig, updateProfileCache]);

  // Authoritative count fetch: Followers (ONLY accepted), Following (ONLY accepted), Reels
  const fetchFollowData = useCallback(async () => {
    if (!resolvedActualId) return;
    if (shouldSkipNetworkRequest('profile_reels')) return;
    const supabase = getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (!supabase) {
      return;
    }

    try {
      const { followersCount, followingCount } = await fetchAcceptedFollowCounts(
        supabase,
        resolvedActualId
      );

      if (typeof followersCount === 'number') {
        setLiveFollowersCount(followersCount);
        updateProfileCache({ followersCount });
      }

      if (typeof followingCount === 'number') {
        setLiveFollowingCount(followingCount);
        updateProfileCache({ followingCount });
      }

      if (
        isOwnProfile &&
        setCurrentUser &&
        (typeof followersCount === 'number' || typeof followingCount === 'number')
      ) {
        setCurrentUser((prev) => {
          if (!prev || String(prev.id) !== String(resolvedActualId)) return prev;
          const nextStats = {
            postsCount: prev.stats?.postsCount ?? 0,
            commentsCount: prev.stats?.commentsCount ?? 0,
            followersCount:
              typeof followersCount === 'number' ? followersCount : prev.stats?.followersCount ?? 0,
            followingCount:
              typeof followingCount === 'number' ? followingCount : prev.stats?.followingCount ?? 0,
            likesReceived: prev.stats?.likesReceived ?? 0,
          };
          if (
            prev.stats?.followersCount === nextStats.followersCount &&
            prev.stats?.followingCount === nextStats.followingCount
          ) {
            return prev;
          }
          const updated = { ...prev, stats: nextStats };
          saveStoredSessionUser(updated);
          return updated;
        });
      }

      if (isEitherBlocked || !canViewProfileContent) {
        setFetchedUserReels([]);
        return;
      }

      const resolvedIdVariants = Array.from(new Set([resolvedActualId, resolvedActualId.toLowerCase()]));
      const fetchTableReels = async (table: 'eva_reels' | 'reels'): Promise<any[]> => {
        if (isTableUnsupported(table) || shouldSkipNetworkRequest('profile_reels')) return [];
        if (table === 'reels' && !isValidUuid(resolvedActualId)) return [];

        const tryCol = async (col: 'user_id' | 'author_id') => {
          if (isTableUnsupported(table) || isColumnUnsupported(table, col)) {
            return { data: null, error: null, skipped: true };
          }
          const useMod = !isOwnProfile && !isColumnUnsupported(table, 'moderation_status');
          let q = supabase
            .from(table)
            .select('*')
            .in(col, resolvedIdVariants)
            .order('created_at', { ascending: false })
            .limit(50);
          if (useMod) {
            q = q.or('moderation_status.eq.approved,moderation_status.is.null');
          }
          let res = await q;
          if (res.error && useMod && isSchemaMissingError(res.error)) {
            const missing = recordSupabaseSchemaError(table, res.error);
            if (missing === 'moderation_status') {
              res = await supabase
                .from(table)
                .select('*')
                .in(col, resolvedIdVariants)
                .order('created_at', { ascending: false })
                .limit(50);
            }
          }
          return { data: res.data, error: res.error, skipped: false };
        };

        // Always query canonical `user_id` first; only fall back to `author_id` if `user_id` is absent
        let res = await tryCol('user_id');
        if (res.error && isSchemaMissingError(res.error)) {
          recordSupabaseSchemaError(table, res.error, 'user_id');
          res = await tryCol('author_id');
        }

        if (res.error) {
          if (isSchemaMissingError(res.error)) {
            recordSupabaseSchemaError(table, res.error, 'author_id');
          } else if (isNetworkError(res.error)) {
            markNetworkFailure(res.error, 'profile_reels');
          } else if (res.error.code !== 'PGRST205') {
            console.error(`[ProfileScreen] Supabase ${table} fetch error:`, res.error);
          }
          return [];
        }

        markNetworkSuccess('profile_reels');
        return Array.isArray(res.data) ? res.data : [];
      };

      const [evaReelsRows, publicReelsRows] = await Promise.all([
        fetchTableReels('eva_reels'),
        fetchTableReels('reels'),
      ]);

      const mergedReelsMap = new Map<string, any>();
      for (const r of [...evaReelsRows, ...publicReelsRows]) {
        if (!r?.id || isExternalSampleVideo(r)) continue;
        if (!isPostVisibleForProfileViewer(r, isOwnProfile)) continue;
        const key = String(r.id);
        if (!mergedReelsMap.has(key)) {
          mergedReelsMap.set(key, r);
        }
      }

      const normalizedReels = Array.from(mergedReelsMap.values())
        .sort(
          (a, b) =>
            (Date.parse(b?.created_at || b?.createdAt || '') || 0) -
            (Date.parse(a?.created_at || a?.createdAt || '') || 0)
        )
        .map((r: any) => ({
          ...normalizeReel(r, displayUser || safeProfile),
          is_reel: true,
          type: 'reel',
        }));

      setFetchedUserReels(normalizedReels);
      updateProfileCache({ reels: normalizedReels });
    } catch (err) {
      if (isNetworkError(err)) {
        if (markNetworkFailure(err, 'profile_reels')) {
          console.warn('[ProfileScreen] Network cooldown active while loading follow/reels data');
        }
      } else {
        console.error('Error fetching follow counts & reels in ProfileScreen:', err);
      }
    }
  }, [
    resolvedActualId,
    isOwnProfile,
    profileOwnerMatchers.primaryUsername,
    supabaseConfig,
    updateProfileCache,
    isEitherBlocked,
    canViewProfileContent,
  ]);

  // Fetch active 24h stories for this profile + global stories whenever profile mounts or target changes
  useEffect(() => {
    let isMounted = true;
    let lastFetchedAt = 0;
    let inFlightFetch: Promise<void> | null = null;

    const fetchGlobalProfileStories = async (force = false) => {
      if (shouldSkipNetworkRequest('stories')) return;
      const now = Date.now();
      if (!force && now - lastFetchedAt < 4000) return;
      if (inFlightFetch) return inFlightFetch;

      const client = getSupabaseClient(supabaseConfig) || getSupabaseClient();
      if (!client) return;

      lastFetchedAt = now;
      inFlightFetch = (async () => {
        try {
          const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
          const checkUserId = String(resolvedActualId || targetUserId || currentUser?.id || '').trim();
          const isViewingOwn = Boolean(
            currentUser?.id && checkUserId && String(currentUser.id).trim().toLowerCase() === checkUserId.toLowerCase()
          );

          // Fetch active stories (<24h) once cleanly and derive both avatar ring state & playback list
          let rawList: any[] = [];
          if (!isTableUnsupported('stories')) {
            const { data, error } = await client
              .from('stories')
              .select('*')
              .gte('created_at', twentyFourHoursAgo)
              .order('created_at', { ascending: false });

            if (error) {
              if (isSchemaMissingError(error)) {
                recordSupabaseSchemaError('stories', error);
              } else if (isNetworkError(error)) {
                if (markNetworkFailure(error, 'stories')) {
                  console.warn('[ProfileScreen] Story fetch offline/cooldown:', error.message);
                }
              } else if (isMounted) {
                setStoriesFetchError(error.message);
              }
            } else {
              markNetworkSuccess('stories');
              if (isMounted) setStoriesFetchError(null);
              if (Array.isArray(data)) {
                rawList = [...data];
              }
            }
          }

          if (!isTableUnsupported('eva_stories') && !shouldSkipNetworkRequest('stories')) {
            try {
              const { data: evaData, error: evaErr } = await client
                .from('eva_stories')
                .select('*')
                .gte('created_at', twentyFourHoursAgo)
                .order('created_at', { ascending: false });
              if (evaErr) {
                if (isSchemaMissingError(evaErr)) {
                  recordSupabaseSchemaError('eva_stories', evaErr);
                } else if (isNetworkError(evaErr)) {
                  markNetworkFailure(evaErr, 'stories');
                }
              } else if (Array.isArray(evaData) && evaData.length > 0) {
                rawList.push(...evaData);
              }
            } catch (evaCatchErr) {
              markNetworkFailure(evaCatchErr, 'stories');
            }
          }

          if (rawList.length > 0 || !shouldSkipNetworkRequest('stories')) {
            const valid24h = filterRecentStories24h(rawList);
            if (isMounted) {
              setRawStoriesCount(rawList.length);
              setLocalAllStories(valid24h);
              if (checkUserId) {
                const hasActive24h = valid24h.some(
                  (s: any) =>
                    String(s?.user_id || s?.author_id || s?.authorId || '')
                      .trim()
                      .toLowerCase() === checkUserId.toLowerCase()
                );
                setViewedProfileHasActiveStory(hasActive24h);
                if (isViewingOwn) {
                  if (hasActive24h) {
                    setHasActiveStory(true);
                  } else if (!contextAllStories?.some((s: any) => s?.isOptimistic)) {
                    setHasActiveStory(false);
                  }
                }
              }
            }
          }
        } catch (err: any) {
          if (isNetworkError(err)) {
            if (markNetworkFailure(err, 'stories')) {
              console.warn('[ProfileScreen] Story fetch offline/cooldown:', err?.message || err);
            }
          } else {
            console.warn('STORY FETCH NOTICE:', err?.message || err);
            if (isMounted) {
              setStoriesFetchError(String(err?.message || err));
            }
          }
        } finally {
          inFlightFetch = null;
        }
      })();

      return inFlightFetch;
    };

    void fetchGlobalProfileStories(true);

    const handleStoryCreated = (e: any) => {
      if (e?.detail && isMounted) {
        setLocalAllStories((prev) => {
          const id = String(e.detail?.id || '');
          if (id && prev.some((s) => String(s.id) === id)) return prev;
          return [e.detail, ...prev];
        });
      }
      void fetchGlobalProfileStories(true);
    };
    const handleStoryDeleted = (e: any) => {
      const deletedId = String(e?.detail?.id || '');
      if (deletedId && isMounted) {
        setLocalAllStories((prev) => prev.filter((s) => String(s.id) !== deletedId));
      }
      void fetchGlobalProfileStories(true);
    };
    window.addEventListener('eva_story_created', handleStoryCreated);
    window.addEventListener('eva_story_deleted', handleStoryDeleted);

    let channel: any = null;
    const client = getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (client) {
      const channelName = `profile_all_stories_${Date.now()}`;
      channel = client
        .channel(channelName)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'stories' }, (payload: any) => {
          if (payload?.new && isMounted) {
            setLocalAllStories((prev) => {
              const id = String(payload.new?.id || '');
              if (id && prev.some((s) => String(s.id) === id)) return prev;
              return [payload.new, ...prev];
            });
          }
          void fetchGlobalProfileStories(false);
        })
        .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'stories' }, (payload: any) => {
          if (payload?.old?.id && isMounted) {
            setLocalAllStories((prev) => prev.filter((s) => String(s.id) !== String(payload.old.id)));
          }
          void fetchGlobalProfileStories(false);
        });

      if (!isTableUnsupported('eva_stories')) {
        channel = channel.on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'eva_stories' },
          () => {
            void fetchGlobalProfileStories(false);
          }
        );
      }

      channel.subscribe();
    }

    return () => {
      isMounted = false;
      window.removeEventListener('eva_story_created', handleStoryCreated);
      window.removeEventListener('eva_story_deleted', handleStoryDeleted);
      if (channel && client) {
        void client.removeChannel(channel);
      }
    };
  }, [viewedProfileId, targetUserId, resolvedActualId, viewUser, viewedProfileUser, safeProfile?.id, currentUser?.id, supabaseConfig]);

  useEffect(() => {
    void fetchFollowData();
  }, [fetchFollowData]);

  // Authoritative own-profile read from `public.profiles` (Single Source of Truth — never Google user_metadata)
  useEffect(() => {
    if (!isOwnProfile || !currentUser?.id || !isValidUuid(String(currentUser.id))) return;
    if (shouldSkipNetworkRequest('profile_sync')) return;
    let isMounted = true;
    const syncOwnProfileFromPublicProfiles = async () => {
      const client = getSupabaseClient(supabaseConfig) || getSupabaseClient();
      if (!client) return;
      try {
        const { data: profRow, error } = await client
          .from('profiles')
          .select('*')
          .eq('id', String(currentUser.id))
          .maybeSingle();

        if (!isMounted || error || !profRow) {
          if (error) markNetworkFailure(error, 'profile_sync');
          return;
        }
        markNetworkSuccess('profile_sync');

        if (setCurrentUser) {
          setCurrentUser((prev) => {
            if (!prev || String(prev.id) !== String(profRow.id)) return prev;
            const resolved = buildAuthoritativeUserFromProfile(profRow, null, prev, prev.email);
            const changed =
              resolved.username !== prev.username ||
              (resolved as any).full_name !== (prev as any).full_name ||
              (resolved.avatar_url || '') !== (prev.avatar_url || prev.avatar || '') ||
              (resolved.bio || '') !== (prev.bio || '') ||
              Boolean(resolved.is_private) !== Boolean(prev.is_private);
            if (!changed) return prev;
            saveStoredSessionUser(resolved);
            return resolved;
          });
        }
      } catch (err) {
        markNetworkFailure(err, 'profile_sync');
      }
    };
    void syncOwnProfileFromPublicProfiles();
    return () => {
      isMounted = false;
    };
  }, [isOwnProfile, currentUser?.id, supabaseConfig, setCurrentUser]);

  // Fetch target user profile from Supabase (Stale-While-Revalidate)
  useEffect(() => {
    if (isOwnProfile || !targetUserId) {
      setFetchedUserData(null);
      return;
    }

    let isMounted = true;
    const fetchTargetData = async () => {
      const client = getSupabaseClient(supabaseConfig);
      if (!client || supabaseConfig.mode !== 'live') return;

      const hasCachedUser = Boolean(
        profileCacheRef?.current?.[targetUserId]?.user ||
        profileCacheRef?.current?.[normTargetId]?.user ||
        profilesMap?.[targetUserId] ||
        profilesMap?.[normTargetId] ||
        baseUser
      );

      try {
        if (!hasCachedUser) {
          setIsFetchingData(true);
        }
        void checkFollowStatus(targetUserId);

        const targetIdVariants = Array.from(new Set([targetUserId, targetUserId.toLowerCase()]));

        try {
          // Query BOTH `eva_users` and `profiles` in parallel so `profiles.is_private` is ALWAYS merged!
          const [evaRes, profRes] = await Promise.allSettled([
            client
              .from('eva_users')
              .select('*')
              .in('id', targetIdVariants)
              .limit(1)
              .maybeSingle(),
            client
              .from('profiles')
              .select('*')
              .in('id', targetIdVariants)
              .limit(1)
              .maybeSingle(),
          ]);

          const evaRow = evaRes.status === 'fulfilled' ? evaRes.value.data : null;
          const profRow = profRes.status === 'fulfilled' ? profRes.value.data : null;

          let dbUser: any = null;
          if (evaRow || profRow) {
            dbUser = {
              ...(evaRow || {}),
              ...(profRow || {}),
              // `profiles` is Single Source of Truth for identity fields + `is_private`
              id: profRow?.id || evaRow?.id,
              username: profRow?.username || evaRow?.username,
              full_name: profRow?.full_name || profRow?.display_name || evaRow?.full_name || evaRow?.display_name || profRow?.username || evaRow?.username,
              display_name: profRow?.full_name || profRow?.display_name || evaRow?.display_name || profRow?.username || evaRow?.username,
              avatar_url: profRow?.avatar_url || evaRow?.avatar_url || evaRow?.avatar,
              bio: profRow?.bio ?? evaRow?.bio,
              is_private: Boolean(profRow?.is_private ?? evaRow?.is_private ?? false),
            };
          }

          if (!dbUser) {
            const cleanName = targetUserId.replace(/^@/, '').trim();
            if (cleanName && !/[(),"]/.test(cleanName)) {
              const [evaByName, profByName] = await Promise.allSettled([
                client
                  .from('eva_users')
                  .select('*')
                  .or(`username.eq.${cleanName},handle.eq.@${cleanName}`)
                  .maybeSingle(),
                client
                  .from('profiles')
                  .select('*')
                  .eq('username', cleanName)
                  .maybeSingle(),
              ]);
              const eRow = evaByName.status === 'fulfilled' ? evaByName.value.data : null;
              const pRow = profByName.status === 'fulfilled' ? profByName.value.data : null;
              if (eRow || pRow) {
                dbUser = {
                  ...(eRow || {}),
                  ...(pRow || {}),
                  id: eRow?.id || pRow?.id,
                  is_private: Boolean(pRow?.is_private ?? eRow?.is_private ?? false),
                };
              }
            }
          }

          if (dbUser && isMounted) {
            const normalized = normalizeUser(dbUser);
            setFetchedUserData(normalized);
            updateProfileCache({ user: normalized });
            setCachedProfile(String(normalized.id), {
              username: normalized.username,
              display_name: normalized.username,
              avatar_url: normalized.avatar,
              is_private: Boolean(normalized.is_private),
            });
            if (setProfilesMap) {
              setProfilesMap((prev) => ({
                ...prev,
                [String(normalized.id)]: normalized,
                [targetUserId]: normalized,
              }));
            }
          }
        } catch (profileErr) {
          console.warn('Profile fetch error:', profileErr);
        }
      } catch (err) {
        console.warn('Major profile fetch error:', err);
      } finally {
        if (isMounted) setIsFetchingData(false);
      }
    };

    void fetchTargetData();
    return () => {
      isMounted = false;
    };
  }, [targetUserId, isOwnProfile, supabaseConfig.mode]);

  // Authoritative 3D Character hydration directly from Supabase `profiles` (visible to own profile & all visitors)
  const [profileCharacterData, setProfileCharacterData] = useState<{
    url: string | null;
    config: Record<string, any> | null;
  }>(() => ({
    url: (profileUser as any)?.character_url || null,
    config: (profileUser as any)?.character_config || null,
  }));
  const [isLoadingCharacter, setIsLoadingCharacter] = useState(false);

  useEffect(() => {
    const initialUrl = (profileUser as any)?.character_url || null;
    const initialCfg = (profileUser as any)?.character_config || null;
    setProfileCharacterData({ url: initialUrl, config: initialCfg });

    const uid = String(resolvedActualId || '').trim();
    if (!uid || uid === 'guest') return;

    let isMounted = true;
    const fetchProfileCharacter = async () => {
      const client = getSupabaseClient(supabaseConfig) || getSupabaseClient();
      if (!client) return;

      if (!initialCfg && !initialUrl) setIsLoadingCharacter(true);
      try {
        const { data, error } = await client
          .from('profiles')
          .select('character_url, character_config')
          .eq('id', uid)
          .maybeSingle();

        if (!error && data && isMounted) {
          const nextUrl = (data as any).character_url || null;
          const nextConfig = (data as any).character_config || null;
          setProfileCharacterData({ url: nextUrl, config: nextConfig });

          if (isOwnProfile && setCurrentUser && (nextConfig || nextUrl)) {
            setCurrentUser((prev) => {
              if (!prev || String(prev.id) !== uid) return prev;
              if (
                (prev as any).character_url === nextUrl &&
                JSON.stringify((prev as any).character_config || null) ===
                  JSON.stringify(nextConfig)
              ) {
                return prev;
              }
              const merged = {
                ...prev,
                character_url: nextUrl,
                character_config: nextConfig,
              };
              saveStoredSessionUser(merged);
              return merged;
            });
          }

          if (setProfilesMap && (nextConfig || nextUrl)) {
            setProfilesMap((prev) => {
              const existing = prev[uid];
              if (!existing) return prev;
              return {
                ...prev,
                [uid]: {
                  ...existing,
                  character_url: nextUrl,
                  character_config: nextConfig,
                },
              };
            });
          }
        }
      } catch {
        // Silent fallback if character columns are not yet provisioned
      } finally {
        if (isMounted) setIsLoadingCharacter(false);
      }
    };

    void fetchProfileCharacter();
    return () => {
      isMounted = false;
    };
  }, [resolvedActualId, isOwnProfile, supabaseConfig]);

  const resolvedCharacterUrl =
    profileCharacterData.url || (profileUser as any)?.character_url || null;
  const resolvedCharacterConfig =
    profileCharacterData.config || (profileUser as any)?.character_config || null;

  const handleCharacterSaved = useCallback(
    (characterUrl: string | null, characterConfig: CharacterConfig) => {
      const uid = String(currentUser?.id || resolvedActualId || '').trim();
      setProfileCharacterData({ url: characterUrl, config: characterConfig });
      setActiveTabSub('character');

      if (currentUser && setCurrentUser && (!uid || String(currentUser.id) === uid)) {
        const updated = {
          ...currentUser,
          character_url: characterUrl,
          character_config: characterConfig,
        };
        setCurrentUser(updated);
        saveStoredSessionUser(updated);
      }

      if (uid && setUsers) {
        setUsers((prev) =>
          prev.map((u) =>
            String(u.id) === uid
              ? { ...u, character_url: characterUrl, character_config: characterConfig }
              : u
          )
        );
      }

      if (uid && setProfilesMap) {
        setProfilesMap((prev) => {
          const existing = prev[uid];
          if (!existing) return prev;
          return {
            ...prev,
            [uid]: {
              ...existing,
              character_url: characterUrl,
              character_config: characterConfig,
            },
          };
        });
      }

      if (profileUser) {
        updateProfileCache({
          user: {
            ...profileUser,
            character_url: characterUrl,
            character_config: characterConfig,
          },
        });
      }
    },
    [currentUser, resolvedActualId, setCurrentUser, setUsers, setProfilesMap, profileUser, updateProfileCache]
  );

  const handleQuickBackdropChange = useCallback(
    async (nextBackdrop: BackdropId) => {
      if (!isOwnProfile) return;
      const current = normalizeCharacterConfig(resolvedCharacterConfig, resolvedCharacterUrl);
      if (!current || current.backdrop === nextBackdrop) return;

      const updatedConfig: CharacterConfig = {
        ...current,
        engine: ENABLE_3D_STUDIO ? 'vrm' : '2d',
        backdrop: nextBackdrop,
        updatedAt: new Date().toISOString(),
      };
      const effectiveUrl = ENABLE_3D_STUDIO
        ? (updatedConfig.outfitVariantUrl || '').trim() || updatedConfig.modelUrl
        : 'bisho://2d-anime';
      handleCharacterSaved(effectiveUrl, updatedConfig);

      const uid = String(currentUser?.id || '').trim();
      const client = getSupabaseClient(supabaseConfig);
      if (client && uid) {
        try {
          await client
            .from('profiles')
            .update({ character_config: updatedConfig })
            .eq('id', uid);
        } catch (err) {
          console.warn('[ProfileScreen] Failed to persist backdrop change:', err);
        }
      }
    },
    [
      isOwnProfile,
      resolvedCharacterConfig,
      resolvedCharacterUrl,
      handleCharacterSaved,
      currentUser?.id,
      supabaseConfig,
    ]
  );

  const handleBack = () => {
    goBack();
  };

  const handleOpenFollows = (tab: 'followers' | 'following') => {
    if (isEitherBlocked || !canViewProfileContent) return;
    openFollowsList(resolvedActualId, safeProfile.username, tab);
  };

  const handleOpenChatWithUser = () => {
    if (!requireAuth('سجّل دخولك لإرسال رسالة')) return;
    if (isEitherBlocked) {
      showToast('لا يمكنك إرسال رسائل لهذا الحساب', undefined, 'error');
      return;
    }
    openChatWithUser(safeProfile);
  };

  const handleUnblockFromProfile = async () => {
    if (!requireAuth('سجّل دخولك لإدارة قائمة الحظر')) return;
    if (isOwnProfile || !resolvedActualId || isBlockActionBusy) return;
    setIsBlockActionBusy(true);
    try {
      await unblockUser(resolvedActualId);
      setProfileBlockedByMe(false);
    } finally {
      setIsBlockActionBusy(false);
    }
  };

  const handleToggleBlockFromMenu = async () => {
    if (!requireAuth('سجّل دخولك لإدارة قائمة الحظر')) return;
    if (isOwnProfile || !resolvedActualId || isBlockActionBusy) return;
    setIsBlockActionBusy(true);
    try {
      if (isBlockedByMe) {
        await unblockUser(resolvedActualId);
        setProfileBlockedByMe(false);
      } else {
        const wasFollowingTarget = followStatus === 'accepted';
        await blockUser(resolvedActualId);
        setProfileBlockedByMe(true);
        setFollowStatus('none');
        if (wasFollowingTarget) {
          setLiveFollowersCount((prev) => Math.max(0, prev - 1));
        }
        setPosts([]);
        setFetchedUserReels([]);
      }
    } finally {
      setIsBlockActionBusy(false);
    }
  };

  const handleToggleFollow = async () => {
    if (!requireAuth('سجّل دخولك لمتابعة هذا الحساب')) return;
    const profileUserId = profileUser?.id || resolvedActualId;
    if (!currentUser?.id || !profileUserId || currentUser.id === profileUserId) return;
    if (isEitherBlocked || blockedUsers.includes(profileUserId)) {
      return;
    }

    const blockCheckSb = getSupabaseClient(supabaseConfig) || getSupabaseClient();
    const myIdStr = String(currentUser.id).trim();
    const targetIdStr = String(profileUserId).trim();
    if (blockCheckSb && myIdStr && targetIdStr) {
      try {
        const [evaBlockCheck, stdBlockCheck] = await Promise.allSettled([
          blockCheckSb
            .from('eva_blocks')
            .select('id')
            .or(
              `and(blocker_id.eq.${myIdStr},blocked_id.eq.${targetIdStr}),and(blocker_id.eq.${targetIdStr},blocked_id.eq.${myIdStr})`
            )
            .limit(1)
            .maybeSingle(),
          isValidUuid(myIdStr) && isValidUuid(targetIdStr)
            ? blockCheckSb
                .from('blocks')
                .select('id')
                .or(
                  `and(blocker_id.eq.${myIdStr},blocked_id.eq.${targetIdStr}),and(blocker_id.eq.${targetIdStr},blocked_id.eq.${myIdStr})`
                )
                .limit(1)
                .maybeSingle()
            : Promise.resolve({ data: null, error: null }),
        ]);
        const hasBlock =
          (evaBlockCheck.status === 'fulfilled' && Boolean(evaBlockCheck.value.data)) ||
          (stdBlockCheck.status === 'fulfilled' && Boolean(stdBlockCheck.value.data));
        if (hasBlock) {
          showToast('لا يمكنك متابعة هذا الحساب', undefined, 'error');
          return;
        }
      } catch {}
    }

    const previousStatus: FollowRelationStatus = followStatus;
    const supabase = getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (!supabase) {
      const clientErr = new Error('Supabase client is not initialized');
      console.error(clientErr);
      showToast(clientErr.message, clientErr.message, 'error');
      return;
    }

    // Check live target privacy when transitioning from 'none'
    let targetIsPrivate = isTargetAccountPrivate;
    if (previousStatus === 'none' && isValidUuid(targetIdStr)) {
      try {
        const { data: pRow } = await supabase
          .from('profiles')
          .select('is_private')
          .eq('id', targetIdStr)
          .maybeSingle();
        if (pRow && typeof pRow.is_private === 'boolean') {
          targetIsPrivate = pRow.is_private;
          setCachedProfile(targetIdStr, { is_private: targetIsPrivate });
        }
      } catch {}
    }

    const nextStatus: FollowRelationStatus =
      previousStatus === 'none'
        ? targetIsPrivate
          ? 'pending'
          : 'accepted'
        : 'none';

    const acceptedDelta =
      previousStatus === 'accepted' && nextStatus === 'none'
        ? -1
        : previousStatus !== 'accepted' && nextStatus === 'accepted'
        ? 1
        : 0;

    setFollowStatus(nextStatus);
    if (acceptedDelta !== 0) {
      setLiveFollowersCount((prev) => Math.max(0, prev + acceptedDelta));
    }

    let localFollows: string[] = [];
    let localPending: string[] = [];
    try {
      localFollows = JSON.parse(localStorage.getItem(`eva_following_${currentUser.id}`) || '[]');
      localPending = JSON.parse(localStorage.getItem(`eva_pending_following_${currentUser.id}`) || '[]');
    } catch {}

    const updatedAccepted =
      nextStatus === 'accepted'
        ? Array.from(new Set([...localFollows, profileUserId]))
        : localFollows.filter((id) => id !== profileUserId);
    const updatedPending =
      nextStatus === 'pending'
        ? Array.from(new Set([...localPending, profileUserId]))
        : localPending.filter((id) => id !== profileUserId);

    try {
      localStorage.setItem(`eva_following_${currentUser.id}`, JSON.stringify(updatedAccepted));
      localStorage.setItem(`eva_pending_following_${currentUser.id}`, JSON.stringify(updatedPending));
    } catch {}

    try {
      if (nextStatus === 'pending' || nextStatus === 'accepted') {
        const res = await createFollowRelationship(
          supabase,
          String(currentUser.id),
          String(profileUserId),
          nextStatus === 'pending'
        );
        if (res.error) throw res.error;

        updateProfileCache({ isFollowing: nextStatus === 'accepted' });

        window.dispatchEvent(
          new CustomEvent('eva_follow_changed', {
            detail: {
              targetUserId: String(profileUserId),
              newFollowState: nextStatus === 'accepted',
              followStatus: nextStatus,
              followingIds: updatedAccepted,
            },
          })
        );

        if (nextStatus === 'pending') {
          showToast('تم إرسال الطلب', `بانتظار موافقة ${safeProfile.username} على طلب المتابعة`, 'info');
        } else {
          showToast('تمت المتابعة بنجاح ✨', `أنت الآن تتابع ${safeProfile.username}`, 'success');
        }
      } else {
        const res = await removeFollowRelationship(
          supabase,
          String(currentUser.id),
          String(profileUserId)
        );
        if (res.error) throw res.error;

        updateProfileCache({ isFollowing: false });

        window.dispatchEvent(
          new CustomEvent('eva_follow_changed', {
            detail: {
              targetUserId: String(profileUserId),
              newFollowState: false,
              followStatus: 'none',
              followingIds: updatedAccepted,
            },
          })
        );

        if (previousStatus === 'pending') {
          showToast('تم إلغاء طلب المتابعة', undefined, 'info');
        } else {
          showToast('تم إلغاء المتابعة', `أنت الآن لا تتابع ${safeProfile.username}`, 'info');
        }
      }
    } catch (error: any) {
      console.error(error);
      const errMsg = error?.message || String(error);
      showToast(errMsg, errMsg, 'error');

      setFollowStatus(previousStatus);
      if (acceptedDelta !== 0) {
        setLiveFollowersCount((prev) => Math.max(0, prev - acceptedDelta));
      }
      try {
        localStorage.setItem(`eva_following_${currentUser.id}`, JSON.stringify(localFollows));
        localStorage.setItem(`eva_pending_following_${currentUser.id}`, JSON.stringify(localPending));
      } catch {}
    }
  };

  const handleShareAccount = async () => {
    const profileUrl = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `ملف ${safeProfile.username} في مجتمع вιѕнσ`,
          url: profileUrl,
        });
      } else {
        await navigator.clipboard.writeText(profileUrl);
        showToast('تم نسخ الرابط ✨', 'تم نسخ رابط الملف الشخصي بنجاح', 'success');
      }
    } catch {
      showToast('تم نسخ الرابط', profileUrl, 'info');
    }
  };

  // Unified Reels vs Posts partition combining direct DB queries AND live global feed/reels state
  // matched by either user_id === profile.id OR username === profile.username:
  // - Reels tab: ONLY items explicitly marked as a reel (`is_reel === true` or `type === 'reel'`)
  // - Posts tab: ALL remaining user posts (images, text, normal videos, any non-reel post)
  const matchingGlobalPosts = useMemo(() => {
    if (isEitherBlocked || !canViewProfileContent || !Array.isArray(globalPosts)) return [];
    return globalPosts.filter(
      (p: any) =>
        p?.id &&
        !isExternalSampleVideo(p) &&
        profileOwnerMatchers.matchesItem(p) &&
        isPostVisibleForProfileViewer(p, isOwnProfile)
    );
  }, [globalPosts, profileOwnerMatchers, isOwnProfile, isEitherBlocked, canViewProfileContent]);

  const matchingGlobalReels = useMemo(() => {
    if (isEitherBlocked || !canViewProfileContent || !Array.isArray(globalReels)) return [];
    return globalReels
      .filter(
        (r: any) =>
          r?.id &&
          !isExternalSampleVideo(r) &&
          profileOwnerMatchers.matchesItem(r) &&
          isPostVisibleForProfileViewer(r, isOwnProfile)
      )
      .map((r: any) => ({ ...r, is_reel: true, type: 'reel' }));
  }, [globalReels, profileOwnerMatchers, isOwnProfile, isEitherBlocked, canViewProfileContent]);

  const allMergedPosts = useMemo(() => {
    const map = new Map<string, any>();
    for (const p of [...posts, ...matchingGlobalPosts]) {
      if (!p?.id || isExternalSampleVideo(p)) continue;
      const key = String(p.id);
      if (isPostLocallyRemoved(key)) continue;
      if (!map.has(key)) {
        map.set(key, p);
      }
    }
    return Array.from(map.values()).sort(
      (a, b) =>
        (Date.parse(b?.createdAt || b?.created_at || '') || 0) -
        (Date.parse(a?.createdAt || a?.created_at || '') || 0)
    );
  }, [posts, matchingGlobalPosts, removedSyncTick]);

  const userReels = useMemo(() => {
    if (isEitherBlocked || !canViewProfileContent) return [];
    const seen = new Set<string>();
    const combinedReels = [
      ...fetchedUserReels.map((r: any) => ({ ...r, is_reel: true, type: 'reel' })),
      ...matchingGlobalReels,
      ...allMergedPosts.filter((p) => isExplicitReelItem(p)),
    ];
    return combinedReels.filter((r: any) => {
      if (!r?.id || isExternalSampleVideo(r)) return false;
      if (!isExplicitReelItem(r)) return false;
      if (!isPostVisibleForProfileViewer(r, isOwnProfile)) return false;
      const key = String(r.id);
      if (isPostLocallyRemoved(key) || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [fetchedUserReels, matchingGlobalReels, allMergedPosts, isOwnProfile, isEitherBlocked, canViewProfileContent, removedSyncTick]);

  const userPosts = useMemo(() => {
    if (isEitherBlocked || !canViewProfileContent) return [];
    const reelIdSet = new Set(userReels.map((r: any) => String(r.id)));
    const seen = new Set<string>();
    return allMergedPosts.filter((p) => {
      if (!p?.id || isExternalSampleVideo(p)) return false;
      if (isExplicitReelItem(p)) return false;
      if (!isPostVisibleForProfileViewer(p, isOwnProfile)) return false;
      const key = String(p.id);
      if (isPostLocallyRemoved(key) || reelIdSet.has(key) || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [allMergedPosts, userReels, isOwnProfile, isEitherBlocked, canViewProfileContent, removedSyncTick]);

  const totalPublishedCount = userPosts.length + userReels.length;

  // Keep currentUser.stats.postsCount synced to the real published count
  useEffect(() => {
    if (!isOwnProfile || !setCurrentUser || !currentUser?.id || isLoading) return;
    if (totalPublishedCount === (currentUser.stats?.postsCount ?? 0)) return;
    setCurrentUser((prev) => {
      if (!prev || String(prev.id) !== String(currentUser.id)) return prev;
      if (prev.stats?.postsCount === totalPublishedCount) return prev;
      const updated = {
        ...prev,
        stats: {
          postsCount: totalPublishedCount,
          commentsCount: prev.stats?.commentsCount ?? 0,
          followersCount: prev.stats?.followersCount ?? 0,
          followingCount: prev.stats?.followingCount ?? 0,
          likesReceived: prev.stats?.likesReceived ?? 0,
        },
      };
      saveStoredSessionUser(updated);
      return updated;
    });
  }, [isOwnProfile, totalPublishedCount, isLoading, currentUser?.id, currentUser?.stats?.postsCount, setCurrentUser]);
  const rawPoints = Number((safeProfile as any).points ?? safeProfile.xp ?? 50);
  const userPoints = isNaN(rawPoints) ? 50 : rawPoints;
  const levelInfo = getLevelInfo(userPoints);
  const userLevel = levelInfo.level;
  const formattedHandle = (safeProfile.handle || `@${safeProfile.username}`).startsWith('@')
    ? safeProfile.handle || `@${safeProfile.username}`
    : `@${safeProfile.handle}`;

  const joinDateText = useMemo(() => {
    if (!safeProfile.createdAt) return 'انضم مارس ٢٠٢٦';
    try {
      const date = new Date(safeProfile.createdAt);
      if (isNaN(date.getTime())) return 'انضم مارس ٢٠٢٦';
      return `انضم ${date.toLocaleDateString('ar-EG', { month: 'long', year: 'numeric' })}`;
    } catch {
      return 'انضم مارس ٢٠٢٦';
    }
  }, [safeProfile.createdAt]);

  // 2. Column Name Consistency: Use robust fallback across avatar_url and avatar
  const finalAvatar =
    (isOwnProfile
      ? currentUser?.avatar_url || currentUser?.avatar || displayUser?.avatar_url || displayUser?.avatar
      : displayUser?.avatar_url ||
        (displayUser as any)?.avatar_url ||
        displayUser?.avatar ||
        (displayUser as any)?.avatar ||
        fetchedUserData?.avatar_url ||
        (fetchedUserData as any)?.avatar_url ||
        fetchedUserData?.avatar ||
        (fetchedUserData as any)?.avatar ||
        baseUser?.avatar_url ||
        baseUser?.avatar ||
        currentUser?.avatar_url ||
        currentUser?.avatar) ||
    '';

  const avatarSrc = getAvatarOrDefault(
    finalAvatar,
    safeProfile.username,
    resolvedActualId
  );

  const viewedUser = useMemo(() => {
    const base = displayUser || safeProfile;
    return {
      ...base,
      id: resolvedActualId || base?.id || targetUserId,
      user_id: viewedProfileId || targetUserId || resolvedActualId,
      username: base?.username || fetchedUserData?.username || viewedProfileUser?.username,
      handle: base?.handle || fetchedUserData?.handle || viewedProfileUser?.handle,
      name: (base as any)?.name || (fetchedUserData as any)?.name || base?.username,
    };
  }, [displayUser, safeProfile, resolvedActualId, targetUserId, viewedProfileId, fetchedUserData, viewedProfileUser]);

  const allStories = useMemo(() => {
    const combined = [...localAllStories, ...(contextAllStories || [])];
    const seenIds = new Set<string>();
    const seenFallback = new Set<string>();
    return filterRecentStories24h(combined).filter((s: any) => {
      const uid = String(s.user_id || s.authorId || '').trim().toLowerCase();
      const mUrl = String(s.media_url || s.mediaUrl || '').trim();
      const rawId = s.id ? String(s.id).trim() : '';
      if (rawId) {
        if (seenIds.has(rawId)) return false;
        seenIds.add(rawId);
        return true;
      }
      const dKey = `${uid}::${mUrl}`;
      if (seenFallback.has(dKey)) return false;
      seenFallback.add(dKey);
      return true;
    });
  }, [localAllStories, contextAllStories]);

  const userStories = useMemo(() => {
    if (isEitherBlocked || !canViewProfileContent) return [];
    const matched = getStoriesForUser(viewedUser, allStories);
    let finalStories = matched;
    if (finalStories.length === 0 && viewedProfileId) {
      finalStories = getStoriesForUser({ id: viewedProfileId, username: viewedProfileId }, allStories);
    }
    return [...finalStories].sort((a: any, b: any) => {
      const aTs = new Date(a?.created_at || a?.createdAt || 0).getTime() || 0;
      const bTs = new Date(b?.created_at || b?.createdAt || 0).getTime() || 0;
      return aTs - bTs;
    });
  }, [viewedUser, allStories, viewedProfileId, isEitherBlocked, canViewProfileContent]);

  const handleOpenProfileStories = () => {
    if (isEitherBlocked || !canViewProfileContent || userStories.length === 0) return;
    const authorUser = displayUser || safeProfile;
    const mappedStories = userStories.map((s: any) => ({
      id: String(s.id || `${resolvedActualId}_${Date.now()}`),
      authorId: String(s.user_id || resolvedActualId),
      author: {
        id: String(s.user_id || resolvedActualId),
        username: s.user_name || authorUser.username || 'عضو EVA',
        avatar: s.user_avatar || authorUser.avatar || (authorUser as any).avatar_url || '',
        avatar_url: s.user_avatar || authorUser.avatar || (authorUser as any).avatar_url || '',
      },
      user_id: String(s.user_id || resolvedActualId),
      user_name: s.user_name || authorUser.username || 'عضو EVA',
      user_avatar: s.user_avatar || authorUser.avatar || (authorUser as any).avatar_url || '',
      mediaUrl: s.media_url || s.mediaUrl || s.image_url,
      media_url: s.media_url || s.mediaUrl || s.image_url,
      mediaType: s.media_type || (s.is_video ? 'video' : 'image'),
      isVideo: Boolean(
        s.is_video ||
          s.media_type === 'video' ||
          /\.(mp4|webm|ogg)($|\?)/i.test(s.media_url || s.mediaUrl || '')
      ),
      is_video: Boolean(
        s.is_video ||
          s.media_type === 'video' ||
          /\.(mp4|webm|ogg)($|\?)/i.test(s.media_url || s.mediaUrl || '')
      ),
      caption: s.caption || '',
      createdAt: s.created_at || s.createdAt || new Date().toISOString(),
      created_at: s.created_at || s.createdAt || new Date().toISOString(),
      expires_at: s.expires_at,
      allAuthorStories: [] as any[],
    }));

    mappedStories.forEach((st) => {
      st.allAuthorStories = mappedStories;
    });

    setActiveStory(mappedStories[0] as any);
  };

  const handleDirectAvatarSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !currentUser?.id || isUploadingDirectAvatar) return;

    if (!file.type.startsWith('image/')) {
      showToast('يرجى اختيار ملف صورة صالح', undefined, 'warning');
      return;
    }

    setIsUploadingDirectAvatar(true);
    try {
      showToast(MEDIA_MODERATION_CHECKING_LABEL, undefined, 'info');
      const modResult = await moderateMediaBeforeUpload(file, 'avatar');
      if (modResult.decision !== 'approve') {
        showToast(
          modResult.reason_ar || 'تم رفض الصورة لأنها تخالف سياسة المحتوى',
          undefined,
          'error'
        );
        return;
      }

      const compressedFile = await compressImage(file);
      const supabase = getSupabaseClient(supabaseConfig) || getSupabaseClient();
      const uid = String(currentUser.id);
      let finalAvatarUrl = '';

      // 1. Primary Upload: Supabase Storage 'avatars' bucket
      if (supabase) {
        try {
          const ext = compressedFile.name?.split('.').pop() || 'webp';
          const filePath = `${uid}/avatar_${Date.now()}.${ext}`;
          const { data: uploadData, error: uploadErr } = await supabase.storage
            .from('avatars')
            .upload(filePath, compressedFile, {
              cacheControl: '3600',
              contentType: compressedFile.type || 'image/jpeg',
              upsert: true,
            });

          if (!uploadErr && uploadData) {
            const { data: pubData } = supabase.storage.from('avatars').getPublicUrl(filePath);
            if (pubData?.publicUrl) {
              finalAvatarUrl = pubData.publicUrl;
            }
          }
        } catch (storageErr) {
          console.warn('Supabase Storage avatars upload fallback to Cloudinary:', storageErr);
        }
      }

      // 2. Automatic Fallback: Cloudinary
      if (!finalAvatarUrl) {
        finalAvatarUrl = await uploadAvatarToCloudinary(compressedFile);
      }

      finalAvatarUrl = sanitizeAvatarUrl(finalAvatarUrl) || '';
      if (!finalAvatarUrl) {
        throw new Error('لم يتم إرجاع رابط الصورة الشخصية');
      }

      // 3. Update avatar_url and avatar in public.profiles, eva_users, AND Supabase Auth metadata
      if (supabase) {
        const cleanCurrentFullName =
          (currentUser as any)?.full_name ||
          (currentUser as any)?.display_name ||
          (currentUser as any)?.name ||
          currentUser?.username ||
          'عضو EVA';
        await Promise.allSettled([
          saveProfileToPublicProfiles(supabase, {
            id: uid,
            username: currentUser?.username || undefined,
            full_name: cleanCurrentFullName,
            email: currentUser?.email || null,
            avatar_url: finalAvatarUrl,
            bio: currentUser?.bio,
          }),
          supabase
            .from('eva_users')
            .upsert(
              {
                id: uid,
                avatar: finalAvatarUrl,
                avatar_url: finalAvatarUrl,
                updated_at: new Date().toISOString(),
              },
              { onConflict: 'id' }
            ),
          syncAuthSessionMetadata(supabase, {
            full_name: cleanCurrentFullName,
            username: currentUser?.username || undefined,
            avatar_url: finalAvatarUrl,
          }),
        ]);
      }

      if (isOfficialEvaEmail(currentUser?.email)) {
        dispatchOfficialEvaProfileUpdate({
          id: uid,
          name: (currentUser as any)?.name || currentUser?.username,
          avatar: finalAvatarUrl,
          bio: currentUser?.bio,
        });
      }

      // 4. Reflect immediately across app state and localStorage
      const updatedUser = {
        ...currentUser,
        avatar: finalAvatarUrl,
        avatar_url: finalAvatarUrl,
      };
      if (setCurrentUser) setCurrentUser(updatedUser);
      if (setUsers) {
        setUsers((prev) =>
          prev.map((u) =>
            String(u.id) === uid
              ? { ...u, avatar: finalAvatarUrl, avatar_url: finalAvatarUrl }
              : u
          )
        );
      }
      try {
        saveStoredSessionUser(updatedUser);
        localStorage.setItem('eva_persistent_user_session', JSON.stringify(updatedUser));
        localStorage.setItem('eva_session_user', JSON.stringify(updatedUser));
        localStorage.setItem('eva_user', JSON.stringify(updatedUser));
      } catch {}

      showToast('تم تحديث صورتك الشخصية بنجاح ✨', undefined, 'success');
    } catch (err: any) {
      console.error('Direct avatar upload error:', err);
      showToast('فشل رفع الصورة الشخصية', err?.message || 'حاول مرة أخرى', 'error');
    } finally {
      setIsUploadingDirectAvatar(false);
    }
  };

  // Safe early returns AFTER all hooks and handlers have been unconditionally declared:
  if (isFetchingData && !displayUser && !baseUser) {
    return (
      <div className="w-full h-[100dvh] bg-white dark:bg-zinc-950 text-[#09090B] dark:text-white flex flex-col pt-3 pb-20 px-4 space-y-6 select-none animate-pulse" dir="rtl">
        <div className="flex justify-between items-center p-4">
          <div className="w-10 h-10 rounded-full bg-zinc-200 dark:bg-zinc-900" />
          <div className="w-10 h-10 rounded-full bg-zinc-200 dark:bg-zinc-900" />
        </div>
        <div className="flex flex-col items-center gap-4">
          <div className="w-28 h-28 rounded-full bg-zinc-200 dark:bg-zinc-900" />
          <div className="w-36 h-5 rounded bg-zinc-200 dark:bg-zinc-900" />
          <div className="w-48 h-3 rounded bg-zinc-200 dark:bg-zinc-900" />
          <div className="w-full h-20 rounded-[2rem] bg-zinc-100 dark:bg-zinc-900/50 mt-4" />
        </div>
      </div>
    );
  }

  if (isSettingsOpen) {
    return (
      <SettingsScreen
        onBack={() => setIsSettingsOpen(false)}
        onEditProfile={() => {
          setIsSettingsOpen(false);
          setIsEditProfileOpen(true);
        }}
      />
    );
  }

  return (
    <div
      ref={profileScrollRef}
      className={`w-full h-[100dvh] bg-white dark:bg-black text-[#09090B] dark:text-white overflow-y-auto scroll-container transition-colors duration-200 animate-[profile-enter_200ms_ease-out_forwards] ${
        activeTabSub === 'character'
          ? 'pb-[calc(52px+env(safe-area-inset-bottom,0px))]'
          : 'pb-20'
      }`}
      dir="rtl"
    >
      <style>{`
        @keyframes profile-enter {
          0% { opacity: 0; transform: translateY(20px) scale(0.98); }
          100% { opacity: 1; transform: translateY(0) scale(1); }
        }
      `}</style>
      <input
        ref={directAvatarInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleDirectAvatarSelect}
      />

      {/* 1. Top Navigation Bar */}
      <div
        ref={topHeaderRef}
        className="flex justify-between items-center p-4 sticky top-0 backdrop-blur-md z-20 border-b bg-white/90 dark:bg-black/90 border-zinc-200/80 dark:border-zinc-900"
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setIsOptionsMenuOpen(true)}
            className="p-2 text-zinc-600 hover:text-[#09090B] hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white active:scale-90 transition-transform duration-150 rounded-full dark:hover:bg-white/[0.08] cursor-pointer"
            aria-label="خيارات الملف الشخصي"
            title="خيارات الملف الشخصي"
          >
            <Icons.MoreDots />
          </button>
          {checkIsDevAccount(currentUser, authSession || evaSession) && (
            <button
              type="button"
              onClick={openDevLab}
              aria-label="مختبر вιѕнσ (QA)"
              title="مختبر вιѕнσ (QA)"
              className="w-9 h-9 rounded-full bg-[#F4F4F8] dark:bg-white/[0.07] hover:bg-fuchsia-500/15 dark:hover:bg-fuchsia-500/20 border border-fuchsia-500/25 text-[#9333EA] dark:text-[#E879F9] flex items-center justify-center active:scale-90 transition-transform duration-150 cursor-pointer shrink-0"
            >
              <FlaskConical className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Centered English Username Header (No '@') */}
        <div className="flex items-center justify-center gap-1.5 min-w-0 max-w-[65%] px-2">
          <span
            dir="ltr"
            className="inline-block font-sans text-[20px] font-bold text-[#09090B] dark:text-white tracking-wide leading-none truncate max-w-full"
          >
            {getEnglishUsername(safeProfile).replace(/^@+/, '')}
          </span>
          {isOfficialEvaUser(resolvedActualId, safeProfile.email) && (
            <OfficialEvaBadge size="xs" />
          )}
        </div>

        <button
          type="button"
          onClick={handleBack}
          className="p-2 text-zinc-600 hover:text-[#09090B] hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white active:scale-95 transition-transform rounded-full dark:hover:bg-zinc-900"
          aria-label="رجوع"
        >
          <Icons.BackRight />
        </button>
      </div>

      <div ref={upperBioRef} className="px-5 pt-2 flex flex-col items-center">
        {/* 2. Avatar & Level Section */}
        <div className="relative flex flex-col items-center">
          {/* Glowing Story Ring (Hidden when blocked or private to non-followers) */}
          {(() => {
            const hasProfileStory =
              isEitherBlocked || !canViewProfileContent
                ? false
                : isOwnProfile
                ? Boolean(contextHasActiveStory || viewedProfileHasActiveStory || userStories.length > 0)
                : Boolean(viewedProfileHasActiveStory || userStories.length > 0);
            const isProfileStoryViewed =
              !isOwnProfile &&
              userStories.length > 0 &&
              areStoriesAllViewedLocal(userStories);
            const presenceInfo =
              !isEitherBlocked && getUserPresenceText
                ? getUserPresenceText(safeProfile)
                : { isOnline: false, text: '' };
            const isProfileOnline = !isEitherBlocked && Boolean(presenceInfo?.isOnline);
            return (
              <div
                onClick={() => {
                  if (isEitherBlocked) return;
                  if (canViewProfileContent && userStories.length > 0) {
                    handleOpenProfileStories();
                  } else if (isOwnProfile) {
                    directAvatarInputRef.current?.click();
                  }
                }}
                className={`relative transition-all duration-300 rounded-full ${
                  hasProfileStory
                    ? `${getStoryRingClass(isProfileStoryViewed)} cursor-pointer hover:scale-105 active:scale-95`
                    : isOwnProfile
                    ? 'p-0.5 bg-transparent cursor-pointer group hover:scale-[1.02]'
                    : 'p-0.5 bg-transparent'
                }`}
                title={
                  isEitherBlocked
                    ? safeProfile.username
                    : hasProfileStory
                    ? `عرض قصة ${safeProfile.username}`
                    : isOwnProfile
                    ? 'اضغط لتغيير الصورة الشخصية'
                    : safeProfile.username
                }
              >
                <div
                  className={`relative w-28 h-28 rounded-full overflow-hidden ${
                    hasProfileStory ? STORY_RING_CUTOUT_CLASS : 'p-0 bg-transparent'
                  }`}
                >
                  <img
                    src={avatarSrc}
                    alt={safeProfile.username}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      if (e.currentTarget.src !== DEFAULT_USER_AVATAR_SVG) {
                        e.currentTarget.src = DEFAULT_USER_AVATAR_SVG;
                      }
                    }}
                    className={`w-full h-full rounded-full object-cover bg-zinc-100 dark:bg-zinc-900 transition-all duration-300 ${
                      isBlockedByMe
                        ? 'border-2 border-zinc-200 dark:border-white/10 brightness-[0.42] saturate-50'
                        : hasBlockedMe
                        ? 'border-2 border-zinc-200 dark:border-white/10 brightness-[0.35] grayscale'
                        : hasProfileStory
                        ? ''
                        : 'border-2 border-white dark:border-zinc-950'
                    }`}
                  />
                  {isEitherBlocked && (
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 rounded-full bg-black/35 flex items-center justify-center"
                    >
                      <div
                        className={`w-10 h-10 rounded-full backdrop-blur-md flex items-center justify-center border ${
                          isBlockedByMe
                            ? 'bg-[#0e0e13]/75 border-[#C026D3]/35 shadow-[0_0_20px_rgba(192,38,211,0.35)]'
                            : 'bg-black/70 border-white/15'
                        }`}
                      >
                        <Lock
                          className={`w-4 h-4 ${
                            isBlockedByMe ? 'text-[#E879F9]' : 'text-zinc-400'
                          }`}
                          strokeWidth={2.2}
                        />
                      </div>
                    </div>
                  )}
                </div>
                {isProfileOnline && (
                  <span
                    className="absolute top-1.5 right-1.5 w-3.5 h-3.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#0a0a0c] shadow-[0_0_8px_rgba(16,185,129,0.55)] z-20"
                    title="متصل الآن"
                    aria-label="متصل الآن"
                  />
                )}
              </div>
            );
          })()}

          {/* Level Badges OR Exclusive Founder Identity */}
          {(() => {
            const isFounderProfile =
              isFounderAccount(safeProfile) ||
              (isOwnProfile &&
                isFounderAccount({
                  email: authSession?.user?.email || evaSession?.user?.email || currentUser?.email,
                  username: currentUser?.username,
                  handle: currentUser?.handle,
                }));

            if (isFounderProfile) {
              return (
                <div className="flex items-center justify-center -mt-3 z-10">
                  <FounderBadge size="md" />
                </div>
              );
            }

            return (
              <>
                <div className="flex items-center gap-1.5 -mt-3 z-10">
                  <span className="bg-[#F4F4F8] dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-[#09090B] dark:text-zinc-300 text-xs font-bold px-3 py-1 rounded-full flex items-center gap-1 shadow-sm dark:shadow-lg">
                    {safeProfile.role === 'admin'
                      ? 'الإدارة'
                      : levelInfo.config.titleAr} <Icons.Check />
                  </span>
                  <LevelBadge
                    points={userPoints}
                    size="md"
                    onClick={isOwnProfile ? handleOpenLevelHub : undefined}
                    ariaLabel={isOwnProfile ? 'عرض تفاصيل المستوى والنقاط' : undefined}
                  />
                </div>

                {/* Minimal Progress Bar (Private to Own Profile Only) */}
                {isOwnProfile && (
                  <button
                    type="button"
                    onClick={handleOpenLevelHub}
                    aria-label="فتح واجهة المستوى والنقاط"
                    className="flex flex-col items-center mt-4 group cursor-pointer active:scale-[0.98] transition-transform"
                  >
                    <div className="w-48 bg-zinc-200 dark:bg-zinc-900 rounded-full h-2 overflow-hidden flex items-center p-0.5 border border-zinc-200/80 dark:border-white/5 group-hover:border-zinc-300 dark:group-hover:border-white/15 transition-colors">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${Math.max(8, levelInfo.progressPercentage)}%`,
                          background: `linear-gradient(90deg, ${levelInfo.config.color}, ${
                            levelInfo.isMaxLevel ? '#F59E0B' : levelInfo.nextConfig.color
                          })`,
                          boxShadow: levelInfo.config.glowShadow,
                        }}
                      />
                    </div>
                    <span className="text-[10px] text-zinc-500 dark:text-zinc-400 group-hover:text-zinc-700 dark:group-hover:text-zinc-200 font-bold mt-1.5 transition-colors tabular-nums">
                      {levelInfo.isMaxLevel
                        ? 'الحد الأقصى للمستويات — LV 24 (مكتمل 100%)'
                        : `التقدم للمستوى ${levelInfo.level + 1} (تحتاج ${levelInfo.pointsToNext} نقطة)`}
                    </span>
                  </button>
                )}
              </>
            );
          })()}
        </div>

        {/* Lower Profile Section (Animated & Centered Minimalism) */}
        <div className="w-full flex flex-col items-center animate-in fade-in slide-in-from-bottom-6 duration-700 ease-out">
          {/* 3. Identity Section (Clean & Compact) */}
          <div className="flex flex-col items-center text-center w-full">
            <div className="flex items-center justify-center gap-1.5 text-[22px] font-bold text-[#09090B] dark:text-white mt-3.5">
              <h2>{getUserDisplayName(safeProfile)}</h2>
              {isOfficialEvaUser(resolvedActualId, safeProfile.email) && (
                <OfficialEvaBadge size="sm" showLabel />
              )}
            </div>
          </div>

          {/* 4. Stats Container (Faded & Unclickable when Blocked; 3-Column Layout Without Points for Founder) */}
          {(() => {
            const isFounderProfile =
              isFounderAccount(safeProfile) ||
              (isOwnProfile &&
                isFounderAccount({
                  email: authSession?.user?.email || evaSession?.user?.email || currentUser?.email,
                  username: currentUser?.username,
                  handle: currentUser?.handle,
                }));

            return (
              <div
                aria-disabled={isEitherBlocked}
                className={`w-full max-w-sm mx-auto mt-3 bg-[#F4F4F8] dark:bg-[#0e0e13] backdrop-blur-md border border-zinc-200/80 dark:border-white/[0.06] rounded-[24px] py-3.5 px-2 ${
                  isFounderProfile ? 'grid grid-cols-3 items-center' : 'flex justify-around items-center'
                } shadow-sm dark:shadow-lg transition-opacity duration-200 ${
                  isEitherBlocked ? 'opacity-40 pointer-events-none select-none' : ''
                }`}
              >
                <StatItem
                  number={isEitherBlocked ? (hasBlockedMe && !isBlockedByMe ? '—' : liveFollowersCount) : liveFollowersCount}
                  label="متابع"
                  onClick={isEitherBlocked ? undefined : () => handleOpenFollows('followers')}
                />
                <StatItem
                  number={isEitherBlocked ? (hasBlockedMe && !isBlockedByMe ? '—' : liveFollowingCount) : liveFollowingCount}
                  label="يتابع"
                  onClick={isEitherBlocked ? undefined : () => handleOpenFollows('following')}
                />
                <StatItem
                  number={isEitherBlocked ? 0 : totalPublishedCount}
                  label="منشور"
                />
                {!isFounderProfile && (
                  <StatItem
                    number={userPoints}
                    label="النقاط"
                    isOrange={true}
                    onClick={isOwnProfile ? handleOpenLevelHub : undefined}
                  />
                )}
              </div>
            );
          })()}

          {/* 5. Action Buttons (Balanced 2-Column Grid) */}
          <div className="grid grid-cols-2 gap-3 w-full max-w-sm mx-auto mt-3.5 pb-5">
            {isOwnProfile ? (
              <>
                <button
                  type="button"
                  onClick={() => setIsEditProfileOpen(true)}
                  className="bg-[#09090B] text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white font-semibold rounded-[20px] py-3.5 text-[14px] shadow-sm transition-colors flex justify-center items-center gap-2 cursor-pointer"
                >
                  <Edit3 className="w-4 h-4 shrink-0" />
                  <span>تعديل الملف الشخصي</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsSettingsOpen(true)}
                  className="bg-[#F4F4F8] text-[#09090B] border border-zinc-200 hover:bg-zinc-200/80 dark:bg-[#18181B] dark:text-zinc-200 dark:border-white/10 font-semibold rounded-[20px] py-3.5 text-[14px] dark:hover:bg-white/5 transition-colors flex justify-center items-center gap-2 cursor-pointer"
                >
                  <Settings className="w-4 h-4 shrink-0 text-zinc-700 dark:text-zinc-300" />
                  <span>الإعدادات</span>
                </button>
              </>
            ) : isBlockedByMe ? (
              <>
                <button
                  type="button"
                  disabled={isBlockActionBusy}
                  onClick={() => {
                    void handleUnblockFromProfile();
                  }}
                  className="bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white font-semibold rounded-[20px] py-3.5 text-[14px] shadow-[0_8px_24px_rgba(192,38,211,0.35)] hover:brightness-110 active:scale-[0.98] transition-all flex justify-center items-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {isBlockActionBusy ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  ) : null}
                  <span>إلغاء الحظر</span>
                </button>
                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  className="bg-zinc-100 text-zinc-400 dark:bg-[#1a1a24] dark:text-zinc-600 border border-transparent opacity-60 cursor-not-allowed font-semibold rounded-[20px] py-3.5 text-[14px] flex justify-center items-center gap-2"
                >
                  <Icons.Message />
                  <span>مراسلة</span>
                </button>
              </>
            ) : hasBlockedMe ? (
              <>
                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  className="bg-zinc-100 text-zinc-400 dark:bg-[#1a1a24] dark:text-zinc-600 border border-transparent opacity-60 cursor-not-allowed font-semibold rounded-[20px] py-3.5 text-[14px] flex justify-center items-center gap-2"
                >
                  <span>متابعة</span>
                </button>
                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  className="bg-zinc-100 text-zinc-400 dark:bg-[#1a1a24] dark:text-zinc-600 border border-transparent opacity-60 cursor-not-allowed font-semibold rounded-[20px] py-3.5 text-[14px] flex justify-center items-center gap-2"
                >
                  <Icons.Message />
                  <span>مراسلة</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleToggleFollow}
                  className={`font-semibold rounded-[20px] py-3.5 text-[14px] transition-all active:scale-[0.98] flex justify-center items-center gap-2 cursor-pointer ${
                    followStatus === 'accepted'
                      ? 'bg-[#F4F4F8] text-[#09090B] border border-zinc-200 hover:bg-zinc-200/80 dark:bg-[#18181B] dark:text-zinc-200 dark:border-white/10 dark:hover:bg-white/5'
                      : followStatus === 'pending'
                      ? 'bg-[#F4F4F8]/90 text-zinc-600 border border-zinc-200/90 hover:bg-zinc-200/70 dark:bg-white/[0.06] dark:text-zinc-300 dark:border-white/[0.12] dark:hover:bg-white/[0.10] backdrop-blur-md'
                      : 'bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white shadow-[0_6px_20px_rgba(192,38,211,0.3)] hover:brightness-105'
                  }`}
                >
                  {followStatus === 'accepted'
                    ? 'متابَع'
                    : followStatus === 'pending'
                    ? 'تم إرسال الطلب'
                    : 'متابعة'}
                </button>
                <button
                  type="button"
                  onClick={handleOpenChatWithUser}
                  className="bg-[#F4F4F8] text-[#09090B] border border-zinc-200 hover:bg-zinc-200/80 dark:bg-[#18181B] dark:text-zinc-200 dark:border-white/10 font-semibold rounded-[20px] py-3.5 text-[14px] dark:hover:bg-white/5 transition-colors flex justify-center items-center gap-2 cursor-pointer"
                >
                  <Icons.Message />
                  <span>مراسلة</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 7. Posts & Reels Grid Section OR Semi-Visible Blocked / Private Lock Screen */}
      {isBlockedByMe ? (
        <div className="w-full mt-2 border-t border-zinc-200/80 dark:border-white/[0.06] pt-12 pb-16 px-5 flex flex-col items-center justify-center text-center">
          <div className="relative flex items-center justify-center mb-5">
            <div
              aria-hidden="true"
              className="absolute w-28 h-28 rounded-full bg-gradient-to-tr from-[#7C3AED]/20 via-[#C026D3]/15 to-[#F472B6]/10 blur-2xl pointer-events-none"
            />
            <div className="relative w-20 h-20 rounded-full bg-purple-50 dark:bg-[#120d1d]/90 border border-fuchsia-300/60 dark:border-[#C026D3]/30 shadow-md dark:shadow-[0_0_32px_rgba(168,85,247,0.28)] flex items-center justify-center">
              <Lock className="w-8 h-8 text-fuchsia-600 dark:text-[#D946EF]" strokeWidth={1.9} />
            </div>
          </div>
          <h3 className="text-[17px] font-bold text-[#09090B] dark:text-white mb-2">
            لقد قمت بحظر هذا الحساب
          </h3>
          <p className="text-[13px] leading-relaxed text-zinc-500 text-center max-w-[85%]">
            لا يمكن لهذا الحساب إرسال رسائل إليك، ولا يمكنه رؤية منشوراتك أو متابعتك أو تصفح قائمة المتابعين. يمكنك إلغاء الحظر في أي وقت.
          </p>
        </div>
      ) : hasBlockedMe ? (
        <div className="w-full mt-2 border-t border-zinc-200/80 dark:border-white/[0.06] pt-12 pb-16 px-5 flex flex-col items-center justify-center text-center">
          <div className="w-16 h-16 rounded-full bg-[#F4F4F8] dark:bg-white/[0.04] border border-zinc-200 dark:border-white/[0.08] flex items-center justify-center mb-4">
            <Lock className="w-7 h-7 text-zinc-500" strokeWidth={1.8} />
          </div>
          <h3 className="text-[17px] font-bold text-[#09090B] dark:text-white mb-2">
            هذا الحساب خاص أو غير متوفر
          </h3>
          <p className="text-[13px] leading-relaxed text-zinc-500 text-center max-w-[85%]">
            لا يمكنك عرض منشورات أو نشاط هذا الحساب في الوقت الحالي.
          </p>
        </div>
      ) : !canViewProfileContent ? (
        <div className="w-full mt-2 border-t border-zinc-200/80 dark:border-white/[0.06] pt-10 pb-16 px-5 flex flex-col items-center justify-center text-center">
          <div className="w-full max-w-sm rounded-[28px] bg-white/85 dark:bg-white/[0.03] backdrop-blur-xl border border-zinc-200/80 dark:border-white/[0.09] px-6 py-9 shadow-sm dark:shadow-[0_12px_36px_rgba(0,0,0,0.45)] flex flex-col items-center">
            <div className="relative flex items-center justify-center mb-4">
              <div
                aria-hidden="true"
                className="absolute w-24 h-24 rounded-full bg-gradient-to-tr from-[#7C3AED]/18 via-[#C026D3]/14 to-[#F472B6]/10 blur-2xl pointer-events-none"
              />
              <div className="relative w-16 h-16 rounded-full bg-[#F4F4F8] dark:bg-white/[0.06] border border-zinc-200/90 dark:border-white/[0.12] shadow-sm flex items-center justify-center">
                <Lock className="w-7 h-7 text-[#7C3AED] dark:text-[#E879F9]" strokeWidth={2} />
              </div>
            </div>
            <h3 className="text-[17px] font-bold text-[#09090B] dark:text-white mb-1.5">
              هذا الحساب خاص
            </h3>
            <p className="text-[13px] leading-relaxed text-zinc-500 dark:text-zinc-400 text-center max-w-[92%]">
              تابع هذا الحساب لمشاهدة منشوراته ومقاطع Bishot وشخصيته
            </p>
          </div>
        </div>
      ) : (
        <div className="w-full mt-0">
          <div
            ref={tabsBarRef}
            style={
              activeTabSub === 'character'
                ? { top: `${headerHeightPx}px` }
                : undefined
            }
            className={`flex items-center justify-around border-b border-zinc-200/80 dark:border-zinc-800/60 pb-0.5 ${
              activeTabSub === 'character'
                ? 'sticky z-20 bg-white/95 dark:bg-black/95 backdrop-blur-md mb-0'
                : 'px-5 mb-3'
            }`}
          >
            <button
              type="button"
              onClick={() => setActiveTabSub('grid')}
              className={`flex-1 py-3 flex items-center justify-center gap-1.5 relative transition-colors tap-effect text-xs font-bold whitespace-nowrap ${
                activeTabSub === 'grid'
                  ? 'text-[#09090B] dark:text-white'
                  : 'text-zinc-400 hover:text-zinc-700 dark:text-zinc-500 dark:hover:text-zinc-300'
              }`}
            >
              <Grid3X3 className="w-4 h-4 shrink-0" />
              <span>المنشورات ({userPosts.length})</span>
              {activeTabSub === 'grid' && (
                <div className="absolute bottom-0 left-4 right-4 h-0.5 bg-[#09090B] dark:bg-white rounded-full" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTabSub('reels')}
              className={`flex-1 py-3 flex items-center justify-center gap-1.5 relative transition-colors tap-effect text-xs font-bold whitespace-nowrap ${
                activeTabSub === 'reels'
                  ? 'text-[#09090B] dark:text-white'
                  : 'text-zinc-400 hover:text-zinc-700 dark:text-zinc-500 dark:hover:text-zinc-300'
              }`}
            >
              <BishotIcon active={activeTabSub === 'reels'} className="w-4 h-4 shrink-0" />
              <span dir="ltr" className="font-extrabold tracking-[0.02em]">
                Bishot ({userReels.length})
              </span>
              {activeTabSub === 'reels' && (
                <div className="absolute bottom-0 left-4 right-4 h-0.5 bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] rounded-full" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTabSub('character')}
              className={`flex-1 py-3 flex items-center justify-center gap-1.5 relative transition-colors tap-effect text-xs font-bold whitespace-nowrap ${
                activeTabSub === 'character'
                  ? 'text-[#09090B] dark:text-white'
                  : 'text-zinc-400 hover:text-zinc-700 dark:text-zinc-500 dark:hover:text-zinc-300'
              }`}
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>الشخصية</span>
              {activeTabSub === 'character' && (
                <div className="absolute bottom-0 left-4 right-4 h-0.5 bg-[#09090B] dark:bg-white rounded-full" />
              )}
            </button>
          </div>

          {activeTabSub === 'grid' && (
            <div className="px-5">
              {(() => {
              if (isLoading && userPosts.length === 0) {
                return (
                  <div className="grid grid-cols-3 gap-1.5 pt-1">
                    {[...Array(6)].map((_, i) => (
                      <div
                        key={i}
                        className="aspect-square bg-zinc-200/80 dark:bg-zinc-800/40 rounded-xl animate-pulse"
                      />
                    ))}
                  </div>
                );
              }

              if (userPosts.length === 0) {
                return (
                  <div className="py-12 text-center text-xs text-zinc-500 font-medium flex flex-col items-center justify-center gap-2">
                    <Grid3X3 className="w-8 h-8 text-zinc-400 dark:text-zinc-700" />
                    <span>لا توجد منشورات بعد</span>
                    {isOwnProfile && (
                      <button
                        type="button"
                        onClick={() => setIsCreatePostOpen(true)}
                        className="mt-2 text-purple-600 dark:text-fuchsia-400 hover:underline font-bold"
                      >
                        شارك أول منشور لك الآن
                      </button>
                    )}
                  </div>
                );
              }

              return (
                <div className="grid grid-cols-3 gap-1.5 pt-1">
                  {userPosts.map((post) => {
                    const mediaUrl =
                      post.mediaUrl || (post as any).media_url || (post as any).image_url;
                    const hasMedia = mediaUrl && post.mediaType !== 'none';
                    const isPending = isOwnProfile && isPendingReviewItem(post);

                    return (
                      <div
                        key={post.id}
                        onClick={() => setSelectedPost(post)}
                        className="aspect-square bg-[#F4F4F8] dark:bg-zinc-900 border border-zinc-200/70 dark:border-zinc-800/40 rounded-xl overflow-hidden relative group cursor-pointer tap-effect"
                      >
                        {hasMedia ? (
                          renderMediaThumbnail(mediaUrl, post)
                        ) : (
                          <div className="w-full h-full p-2.5 bg-[#F4F4F8] dark:bg-zinc-900/80 flex flex-col justify-between text-right text-[11px] text-zinc-700 dark:text-zinc-300 leading-tight select-none">
                            <span className="line-clamp-4">{post.content}</span>
                            <span className="text-[9px] text-zinc-500 font-mono">نص</span>
                          </div>
                        )}
                        {isPending && (
                          <div className="absolute top-1.5 right-1.5 z-10 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-500/90 text-black text-[9.5px] font-bold shadow-md backdrop-blur-sm">
                            <Clock className="w-2.5 h-2.5 shrink-0" />
                            <span>قيد المراجعة</span>
                          </div>
                        )}
                        <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-3 text-white text-xs font-bold pointer-events-none">
                          <div className="flex items-center gap-1">
                            <Heart className="w-3.5 h-3.5 fill-white" />
                            <span>{post.likesCount || 0}</span>
                          </div>
                          <div className="flex items-center gap-1">
                            <MessageCircle className="w-3.5 h-3.5 fill-white" />
                            <span>{post.commentsCount || 0}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
              })()}
            </div>
          )}

          {activeTabSub === 'reels' && (
            <div className="px-5">
              {(() => {
              if (isLoading && userReels.length === 0) {
                return (
                  <div className="grid grid-cols-3 gap-1.5 pt-1">
                    {[...Array(6)].map((_, i) => (
                      <div
                        key={i}
                        className="aspect-[9/16] bg-zinc-800/50 dark:bg-zinc-800/40 rounded-xl animate-pulse"
                      />
                    ))}
                  </div>
                );
              }

              if (userReels.length === 0) {
                return (
                  <div className="py-12 text-center text-xs text-zinc-500 font-medium flex flex-col items-center justify-center gap-2">
                    <BishotIcon className="w-8 h-8 text-zinc-500 dark:text-zinc-600" />
                    <span>لا توجد مقاطع Bishot بعد</span>
                  </div>
                );
              }

              return (
                <div className="grid grid-cols-3 gap-1.5 pt-1">
                  {userReels.map((reel: any) => {
                    const rawVideo =
                      reel.video_url || reel.videoUrl || reel.mediaUrl || reel.media_url;
                    const optimizedVideo = optimizeCloudinaryVideoUrl(rawVideo);
                    const explicitPoster = reel.thumbnailUrl || reel.thumbnail_url;
                    const autoPoster =
                      generateCloudinaryVideoPoster(rawVideo) || explicitPoster;

                    return (
                      <div
                        key={reel.id}
                        className="aspect-[9/16] bg-zinc-900 rounded-xl overflow-hidden relative group cursor-pointer border border-zinc-800/40 tap-effect"
                        onClick={() => {
                          setActiveReelIdToOpen?.(String(reel.id));
                          setActiveTab('reels');
                        }}
                      >
                        {autoPoster ? (
                          <ProfileLazyImage
                            src={autoPoster}
                            alt="Bishot"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                          />
                        ) : optimizedVideo ? (
                          <video
                            src={`${optimizedVideo}#t=0.1`}
                            poster={autoPoster}
                            muted
                            playsInline
                            preload="metadata"
                            {...({ referrerPolicy: 'no-referrer' } as any)}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full bg-zinc-900 flex items-center justify-center">
                            <BishotIcon className="w-6 h-6 text-zinc-500" />
                          </div>
                        )}
                        {isOwnProfile && isPendingReviewItem(reel) && (
                          <div className="absolute top-1.5 right-1.5 z-10 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-500/90 text-black text-[9.5px] font-bold shadow-md backdrop-blur-sm">
                            <Clock className="w-2.5 h-2.5 shrink-0" />
                            <span>قيد المراجعة</span>
                          </div>
                        )}
                        <div className="absolute bottom-1.5 right-1.5 flex items-center gap-1 text-[11px] font-bold text-white drop-shadow">
                          <BishotIcon active className="w-3.5 h-3.5" />
                          <span>
                            {reel.viewsCount ||
                              reel.views_count ||
                              reel.likes_count ||
                              reel.likesCount ||
                              0}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
              })()}
            </div>
          )}

          {activeTabSub === 'character' && (
            <div className="w-full m-0 p-0">
              {(() => {
                const normalizedCharConfig = normalizeCharacterConfig(
                  resolvedCharacterConfig,
                  resolvedCharacterUrl
                );
                const stageHeightStyle: React.CSSProperties = {
                  height: `calc(100dvh - ${headerHeightPx + tabsHeightPx + 52}px - env(safe-area-inset-bottom, 0px))`,
                };

                if (isLoadingCharacter && !normalizedCharConfig) {
                  return (
                    <div
                      className="w-full m-0 p-0 rounded-none border-0 bg-zinc-200/80 dark:bg-white/[0.05] animate-pulse"
                      style={stageHeightStyle}
                    />
                  );
                }

                if (normalizedCharConfig) {
                  const charTitle = normalizedCharConfig.title.trim();
                  return (
                    <div
                      className={`relative w-full m-0 p-0 rounded-none border-0 shadow-none overflow-hidden ${
                        ENABLE_3D_STUDIO ? 'bg-[#0B0B10]' : 'bg-transparent'
                      }`}
                      style={stageHeightStyle}
                    >
                      {ENABLE_3D_STUDIO ? (
                        <BishoAnime3D
                          config={normalizedCharConfig}
                          cameraFocus={profileCharFocus}
                          studioSideOffset={false}
                          profileHeadroomOffset={true}
                          interactive={true}
                          className="w-full h-full"
                        />
                      ) : (
                        <BishoAnime2D
                          config={normalizedCharConfig}
                          cameraFocus={profileCharFocus}
                          studioSideOffset={false}
                          profileHeadroomOffset={true}
                          interactive={true}
                          className="w-full h-full"
                        />
                      )}

                      {charTitle && (
                        <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-20 max-w-[85%] px-3.5 py-1 rounded-full bg-black/35 backdrop-blur-md border border-white/20 shadow-sm">
                          <span className="text-[12px] font-bold text-white tracking-wide truncate block">
                            {charTitle}
                          </span>
                        </div>
                      )}

                      {/* Floating Side Controls: Zoom (bottom-right) & Backdrop Theme Dots (bottom-left) */}
                      <div
                        className={`pointer-events-none absolute inset-x-3.5 z-20 flex items-center justify-between gap-2 ${
                          isOwnProfile ? 'bottom-16' : 'bottom-4'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setProfileCharFocus((prev) =>
                              prev === 'full' ? 'face' : 'full'
                            )
                          }
                          aria-label={
                            profileCharFocus === 'full'
                              ? 'تقريب الوجه'
                              : 'كامل الجسم'
                          }
                          className="pointer-events-auto h-9 px-3.5 rounded-full bg-black/35 hover:bg-black/50 backdrop-blur-md border border-white/25 text-white text-xs font-semibold flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer shadow-lg whitespace-nowrap"
                        >
                          {profileCharFocus === 'full' ? (
                            <>
                              <ZoomIn className="w-3.5 h-3.5 text-fuchsia-300" />
                              <span>تقريب الوجه</span>
                            </>
                          ) : (
                            <>
                              <ZoomOut className="w-3.5 h-3.5 text-fuchsia-300" />
                              <span>كامل الجسم</span>
                            </>
                          )}
                        </button>

                        {isOwnProfile && (
                          <div
                            className="pointer-events-auto flex items-center gap-1.5 p-1 rounded-full bg-black/35 backdrop-blur-md border border-white/25 shadow-lg"
                            role="group"
                            aria-label="خلفية العرض"
                          >
                            {STUDIO_BACKDROPS.map((item) => {
                              const isActive =
                                normalizedCharConfig.backdrop === item.id;
                              return (
                                <button
                                  key={item.id}
                                  type="button"
                                  title={item.label}
                                  aria-label={item.label}
                                  onClick={() =>
                                    void handleQuickBackdropChange(item.id)
                                  }
                                  className={`w-6 h-6 rounded-full transition-all cursor-pointer flex items-center justify-center ${
                                    isActive
                                      ? 'ring-2 ring-white scale-105'
                                      : 'opacity-75 hover:opacity-100'
                                  }`}
                                  style={{ background: item.swatchCss }}
                                />
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Owner-Only Floating Studio Edit CTA at Bottom-Center */}
                      {isOwnProfile && (
                        <button
                          type="button"
                          onClick={() => setIsCharacterStudioOpen(true)}
                          className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 px-5 py-2 rounded-full bg-black/35 hover:bg-black/50 backdrop-blur-md border border-white/25 text-white text-xs font-semibold shadow-lg flex items-center justify-center gap-2 active:scale-[0.97] transition-all cursor-pointer whitespace-nowrap"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-fuchsia-300" />
                          <span>تعديل في الاستوديو</span>
                        </button>
                      )}
                    </div>
                  );
                }

                if (isOwnProfile) {
                  return (
                    <div
                      className="w-full px-5 flex items-center justify-center"
                      style={stageHeightStyle}
                    >
                      <div className="max-w-[360px] w-full mx-auto rounded-[28px] bg-[#F6F6F9] dark:bg-[#0D0E14] border border-zinc-200/80 dark:border-white/[0.08] p-6 text-center flex flex-col items-center gap-4 shadow-sm">
                        <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#7C3AED] via-[#C026D3] to-[#EC4899] text-white flex items-center justify-center shadow-[0_12px_30px_rgba(124,58,237,0.32)]">
                          <Box className="w-8 h-8" />
                        </div>

                        <div className="space-y-1.5">
                          <h3 className="text-[16px] font-extrabold text-[#09090B] dark:text-white">
                            {ENABLE_3D_STUDIO
                              ? 'استوديو شخصيات вιѕнσ 3D'
                              : 'استوديو شخصيات вιѕнσ'}
                          </h3>
                          <p className="text-[12.5px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                            {ENABLE_3D_STUDIO
                              ? 'صمّم مجسمك ثلاثي الأبعاد بحرية كاملة مع تخصيص الشعر والعيون والزي والإضاءة ليظهر لجميع زوار بروفايلك.'
                              : 'صمّم شخصية الأنمي الخاصة بك بحرية كاملة مع تخصيص الوجه والشعر والعيون والأزياء والإضاءة لتظهر لجميع زوار بروفايلك.'}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => setIsCharacterStudioOpen(true)}
                          className="w-full h-11 px-5 rounded-2xl bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#EC4899] text-white text-[13.5px] font-extrabold shadow-[0_6px_22px_rgba(124,58,237,0.35)] flex items-center justify-center gap-2 active:scale-[0.98] transition-transform cursor-pointer"
                        >
                          <Sparkles className="w-4 h-4" />
                          <span>
                            {ENABLE_3D_STUDIO ? 'إنشاء شخصيتك 3D ✨' : 'إنشاء شخصيتك ✨'}
                          </span>
                        </button>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    className="w-full px-5 text-center text-[13px] text-zinc-500 dark:text-zinc-400 font-medium flex flex-col items-center justify-center gap-2.5"
                    style={stageHeightStyle}
                  >
                    <Box className="w-7 h-7 text-zinc-400 dark:text-zinc-700" />
                    <span>
                      {ENABLE_3D_STUDIO
                        ? 'لم يُنشئ هذا المستخدم شخصيته 3D بعد'
                        : 'لم يُنشئ هذا المستخدم شخصيته بعد'}
                    </span>
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* نافذة عرض المنشور المختار */}
      {selectedPost && (
        <div className="fixed inset-0 z-50 bg-black/75 dark:bg-black/90 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden shadow-2xl relative">
            <button
              type="button"
              onClick={() => setSelectedPost(null)}
              className="absolute top-3 left-3 z-10 p-1.5 rounded-full bg-black/60 text-white hover:bg-black"
            >
              <X className="w-4 h-4" />
            </button>

            {selectedPost.mediaUrl && (
              <div className="w-full aspect-square bg-black flex items-center justify-center">
                {isVideoMedia(selectedPost.mediaUrl, selectedPost) ? (
                  <video
                    src={selectedPost.mediaUrl}
                    controls
                    playsInline
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <img
                    src={selectedPost.mediaUrl}
                    alt="منشور"
                    className="w-full h-full object-contain"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                )}
              </div>
            )}

            <div className="p-4 space-y-3">
              <div className="flex items-center gap-2">
                <UserAvatar
                  name={selectedPost.author?.username || safeProfile.username}
                  avatarUrl={selectedPost.author?.avatar || safeProfile.avatar}
                  size="sm"
                />
                <span className="font-bold text-sm text-[#09090B] dark:text-white">
                  {selectedPost.author?.username || safeProfile.username}
                </span>
              </div>

              <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed">{selectedPost.content}</p>

              <div className="flex items-center justify-between text-xs text-zinc-500 pt-2 border-t border-zinc-200/80 dark:border-zinc-900">
                <div className="flex items-center gap-3">
                  <span className="flex items-center gap-1">
                    <Heart className="w-3.5 h-3.5 text-rose-500 fill-rose-500" />
                    {selectedPost.likesCount || 0}
                  </span>
                  <span className="flex items-center gap-1">
                    <MessageCircle className="w-3.5 h-3.5 text-blue-500 dark:text-blue-400" />
                    {selectedPost.commentsCount || 0}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setIsSelectedPostOptionsOpen(true)}
                  aria-label="خيارات المنشور"
                  className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-500 hover:text-[#09090B] hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/[0.08] active:scale-90 transition-all cursor-pointer"
                >
                  <MoreHorizontal className="w-[18px] h-[18px]" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {selectedPost && (
        <ContentOptionsSheet
          isOpen={isSelectedPostOptionsOpen}
          onClose={() => setIsSelectedPostOptionsOpen(false)}
          targetType={isExplicitReelItem(selectedPost) ? 'reel' : 'post'}
          item={selectedPost}
          currentUser={currentUser}
          supabaseConfig={supabaseConfig}
          authorId={selectedPost.user_id || selectedPost.author_id || selectedPost.authorId || safeProfile.id}
          authorUsername={selectedPost.author?.username || safeProfile.username}
          mediaUrl={selectedPost.mediaUrl || selectedPost.media_url || selectedPost.image_url || selectedPost.video_url}
          captionText={selectedPost.content || selectedPost.caption || ''}
          onDeleted={() => {
            setIsSelectedPostOptionsOpen(false);
            setSelectedPost(null);
          }}
          onHidden={() => {
            setIsSelectedPostOptionsOpen(false);
            setSelectedPost(null);
          }}
          onToast={(title, desc, type) => {
            showToast(title, desc, type);
          }}
        />
      )}

      <ConfirmPermanentDeleteModal
        isOpen={Boolean(pendingDeleteProfilePost)}
        title="حذف المنشور؟"
        confirmLabel="حذف"
        cancelLabel="إلغاء"
        isDeleting={isDeletingProfilePost}
        onConfirm={() => {
          void handleConfirmDeleteProfilePost();
        }}
        onCancel={() => setPendingDeleteProfilePost(null)}
      />

      {/* نافذة تعديل البروفايل الحقيقية المتصلة بـ Supabase */}
      <EditProfileModal
        isOpen={isEditProfileOpen}
        onClose={() => setIsEditProfileOpen(false)}
      />

      {/* GPU-Accelerated "حول هذا الحساب" (About This Account) Bottom Sheet */}
      <div
        dir="rtl"
        aria-hidden={!isAboutSheetOpen}
        className={`fixed inset-0 z-[120] flex items-end justify-center transition-opacity duration-200 ease-out will-change-[opacity] ${
          isAboutSheetOpen
            ? 'opacity-100 pointer-events-auto'
            : 'opacity-0 pointer-events-none'
        }`}
      >
        {/* Smooth Dark Backdrop */}
        <div
          onClick={() => setIsAboutSheetOpen(false)}
          className="absolute inset-0 bg-black/50 dark:bg-black/75 backdrop-blur-sm"
        />

        {/* Minimalist Dual-Theme Sheet Panel */}
        <div
          onClick={(e) => e.stopPropagation()}
          className={`relative w-full max-w-md bg-white dark:bg-[#0b0b0f] border-t border-zinc-200 dark:border-white/[0.08] rounded-t-[28px] px-5 pt-3 pb-[max(1.75rem,env(safe-area-inset-bottom,0px))] shadow-[0_-12px_40px_rgba(0,0,0,0.12)] dark:shadow-[0_-20px_60px_rgba(0,0,0,0.85)] transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform ${
            isAboutSheetOpen ? 'translate-y-0' : 'translate-y-full'
          }`}
        >
          {/* Sleek Centered Drag Handle */}
          <div className="w-10 h-1 rounded-full bg-zinc-300 dark:bg-white/15 mx-auto mb-4" />

          {/* Minimal Header Row */}
          <div className="flex items-center justify-between mb-5">
            <h3 className="text-[15px] font-semibold text-[#09090B] dark:text-white">حول هذا الحساب</h3>
            <button
              type="button"
              onClick={() => setIsAboutSheetOpen(false)}
              className="w-8 h-8 rounded-full bg-[#F4F4F8] hover:bg-zinc-200 dark:bg-white/[0.06] dark:hover:bg-white/[0.12] flex items-center justify-center text-zinc-600 hover:text-[#09090B] dark:text-zinc-400 dark:hover:text-white transition-colors active:scale-95 cursor-pointer"
              aria-label="إغلاق"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Airy Identity Strip */}
          <div className="flex items-center gap-3.5 mb-5">
            <div className="relative shrink-0">
              <img
                src={avatarSrc}
                alt={safeProfile.username}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  if (e.currentTarget.src !== DEFAULT_USER_AVATAR_SVG) {
                    e.currentTarget.src = DEFAULT_USER_AVATAR_SVG;
                  }
                }}
                className="w-12 h-12 rounded-full object-cover ring-1 ring-zinc-200 dark:ring-white/10 bg-zinc-100 dark:bg-zinc-900"
              />
              {Boolean(getUserPresenceText ? getUserPresenceText(safeProfile)?.isOnline : false) && (
                <span
                  className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#0b0b0f]"
                  title="متصل الآن"
                />
              )}
            </div>
            <div className="flex flex-col min-w-0 flex-1 text-right">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[16px] font-bold text-[#09090B] dark:text-white truncate">
                  {getUserDisplayName(safeProfile)}
                </span>
                {isOfficialEvaUser(resolvedActualId, safeProfile.email) && (
                  <OfficialEvaBadge size="xs" />
                )}
              </div>
              <UsernameHandle
                value={safeProfile}
                variant="subtle"
                className="text-[13px] text-zinc-500 dark:text-zinc-400 mt-0.5 truncate max-w-full"
              />
            </div>
          </div>

          {/* Single Unified Info Group */}
          <div className="rounded-2xl bg-[#F6F6F9] dark:bg-white/[0.03] border border-zinc-200/80 dark:border-white/[0.06] divide-y divide-zinc-200/70 dark:divide-white/[0.06]">
            {/* Row 1: Join Date */}
            <div className="flex items-center gap-3.5 px-4 py-3.5">
              <Calendar className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0" />
              <div className="flex flex-col min-w-0 flex-1 text-right">
                <span className="text-xs text-zinc-500">تاريخ الانضمام</span>
                <span className="text-[14px] font-medium text-[#09090B] dark:text-zinc-100 mt-0.5">
                  {joinDateText.replace(/^انضم\s+/, '')}
                </span>
              </div>
            </div>

            {/* Row 2: Membership Status */}
            <div className="flex items-center gap-3.5 px-4 py-3.5">
              <Sparkles className="w-4 h-4 text-fuchsia-600 dark:text-fuchsia-400 shrink-0" />
              <div className="flex flex-col min-w-0 flex-1 text-right">
                <span className="text-xs text-zinc-500">حالة العضوية</span>
                <span className="text-[14px] font-medium text-[#09090B] dark:text-white mt-0.5 break-words">
                  {safeProfile.bio?.trim()
                    ? safeProfile.bio
                        .replace(/EVA\s*WORLD/gi, 'вιѕнσ')
                        .replace(/\bEVA\b/gi, 'вιѕнσ')
                    : safeProfile.role === 'admin'
                    ? 'الإدارة الرسمية لمجتمع вιѕнσ'
                    : `${levelInfo.config.titleAr} · مجتمع вιѕнσ`}
                </span>
              </div>
            </div>
          </div>

          {/* Level & Points Card (Interactive for Own Profile, Strictly Read-Only for Others) */}
          {/* Level & Points Card (Hidden for Founder — replaced with exclusive Founder identity card) */}
          {isFounderAccount(safeProfile) ||
          (isOwnProfile &&
            isFounderAccount({
              email: authSession?.user?.email || evaSession?.user?.email || currentUser?.email,
              username: currentUser?.username,
              handle: currentUser?.handle,
            })) ? (
            <div className="w-full mt-3 text-right rounded-2xl bg-gradient-to-l from-amber-500/[0.08] via-[#F6F6F9] to-fuchsia-500/[0.06] dark:from-[#F59E0B]/[0.12] dark:via-[#0E0E13] dark:to-[#C026D3]/[0.1] border border-amber-500/30 dark:border-[#FBBF24]/30 p-4 flex items-center justify-between gap-3">
              <div className="flex flex-col text-right min-w-0">
                <span className="text-[14px] font-bold text-[#09090B] dark:text-white">
                  هوية المؤسس الرسمية
                </span>
                <span className="text-[11.5px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                  مؤسس منصة вιѕнσ
                </span>
              </div>
              <FounderBadge size="md" />
            </div>
          ) : isOwnProfile ? (
            <button
              type="button"
              onClick={() => {
                setIsAboutSheetOpen(false);
                handleOpenLevelHub();
              }}
              className="w-full mt-3 text-right rounded-2xl bg-purple-50/70 dark:bg-gradient-to-l dark:from-purple-500/[0.1] dark:via-white/[0.03] dark:to-white/[0.02] border border-purple-200 dark:border-purple-400/[0.16] hover:border-purple-300 dark:hover:border-purple-400/[0.28] p-4 active:scale-[0.98] transition-all cursor-pointer"
            >
              {/* Top Row */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Trophy className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0" />
                  <span className="text-[14px] font-semibold text-[#09090B] dark:text-white">المستوى والنقاط</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <LevelBadge points={userPoints} size="sm" />
                  <ChevronLeft className="w-4 h-4 text-zinc-500 dark:text-zinc-400 shrink-0" />
                </div>
              </div>

              {/* Middle Row */}
              <div className="flex items-center gap-1.5 mt-2 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                <span className="text-[#09090B] dark:text-zinc-200 font-medium">{userPoints} نقطة</span>
                <span>·</span>
                <span>
                  {levelInfo.isMaxLevel
                    ? 'الحد الأقصى — LV 24 (مكتمل 100%)'
                    : `متبقي ${levelInfo.pointsToNext} للمستوى ${levelInfo.level + 1}`}
                </span>
              </div>

              {/* Bottom Ultra-Slim Progress Bar */}
              <div className="mt-3 w-full h-1.5 rounded-full bg-purple-200/70 dark:bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.max(8, levelInfo.progressPercentage)}%`,
                    background: `linear-gradient(90deg, ${levelInfo.config.color}, ${
                      levelInfo.isMaxLevel ? '#F59E0B' : levelInfo.nextConfig.color
                    })`,
                  }}
                />
              </div>
            </button>
          ) : (
            <div className="w-full mt-3 text-right rounded-2xl bg-[#F6F6F9] dark:bg-gradient-to-l dark:from-purple-500/[0.08] dark:via-white/[0.03] dark:to-white/[0.02] border border-zinc-200/80 dark:border-white/[0.06] p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Trophy className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0" />
                  <span className="text-[14px] font-semibold text-[#09090B] dark:text-white">المستوى والنقاط</span>
                </div>
                <LevelBadge points={userPoints} size="sm" />
              </div>
              <div className="mt-2 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                <span className="text-[#09090B] dark:text-zinc-200 font-medium">{userPoints} نقطة</span>
              </div>
            </div>
          )}

          {/* Clean Subtle Footer Action (Own Profile Only) */}
          {isOwnProfile && (
            <button
              type="button"
              onClick={() => {
                setIsAboutSheetOpen(false);
                setIsSettingsOpen(true);
              }}
              className="w-full h-12 mt-4 rounded-2xl bg-[#F4F4F8] hover:bg-zinc-200/80 dark:bg-white/[0.06] dark:hover:bg-white/[0.1] text-[14px] font-medium text-[#09090B] dark:text-zinc-100 flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer"
            >
              <Settings className="w-4 h-4 text-zinc-700 dark:text-zinc-300" />
              <span>الإعدادات</span>
            </button>
          )}
        </div>
      </div>

      {/* Portal-Based Profile Options Bottom Sheet (z-[9999]) */}
      <ProfileOptionsSheet
        isOpen={isOptionsMenuOpen}
        onClose={() => setIsOptionsMenuOpen(false)}
        isOwnProfile={isOwnProfile}
        isBlocked={isBlockedByMe}
        canMessage={!isEitherBlocked}
        onOpenAbout={() => setIsAboutSheetOpen(true)}
        onShareProfile={() => {
          void handleShareAccount();
        }}
        onSendMessage={handleOpenChatWithUser}
        onToggleBlock={handleToggleBlockFromMenu}
        onOpenSettings={() => setIsSettingsOpen(true)}
      />

      {/* Level & Points Hub Modal (Strictly Own Profile Only) */}
      {isOwnProfile && isLevelHubOpen && (
        <LevelHubModal
          isOpen={isOwnProfile && isLevelHubOpen}
          onClose={() => setIsLevelHubOpen(false)}
          points={userPoints}
          displayName={getUserDisplayName(safeProfile)}
          isOwnProfile={isOwnProfile}
        />
      )}

      {/* AI 3D Character Studio Modal (Own Profile Only) */}
      {isOwnProfile && isCharacterStudioOpen && (
        <CharacterStudioModal
          isOpen={isOwnProfile && isCharacterStudioOpen}
          onClose={() => setIsCharacterStudioOpen(false)}
          initialCharacterUrl={resolvedCharacterUrl}
          initialConfig={resolvedCharacterConfig}
          onSaved={handleCharacterSaved}
        />
      )}
    </div>
  );
};

export default ProfileScreen;
