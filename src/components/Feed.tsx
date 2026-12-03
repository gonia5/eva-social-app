import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  MessageSquarePlus,
  Sparkles,
  Loader2,
  X as XMarkIcon,
  Heart as HeartIcon,
  Send as PaperAirplaneIcon,
  Smile as FaceSmileIcon,
  Download as ArrowDownTrayIcon,
  ChevronLeft as ChevronLeftIcon,
  ArrowRight as ArrowRightIcon,
  Sparkles as SparklesIcon,
  AtSign as AtSymbolIcon,
  Plus as PlusIcon,
  RefreshCw,
} from 'lucide-react';
import { StoryViewersSheet, StoryViewerItem } from './StoryViewersSheet';
import { StoryOwnerFooterBar, StoryOwnerOptionsSheet } from './StoryOwnerOptionsSheet';
import { supabase, isValidUuid, convertImageFileToBase64, filterRecentStories24h, getStoriesForUser } from '../lib/supabase';
import {
  isAppOffline,
  isNetworkError,
  isSchemaMissingError,
  isTableUnsupported,
  markNetworkFailure,
  markNetworkSuccess,
  recordSupabaseSchemaError,
  shouldSkipNetworkRequest,
  stripKnownUnsupportedColumns,
} from '../lib/supabaseResilience';
import {
  getStoryRingClass,
  STORY_RING_UNSEEN_CLASS,
  STORY_RING_VIEWED_CLASS,
  STORY_RING_CUTOUT_CLASS,
  markStoryViewedLocal,
  useViewedStorySync,
  setActiveViewedStoryUser,
  readViewedStoryIdsForUser,
  mergeViewedStoryIdsLocal,
  getLatestStoryTimestamp,
} from '../lib/storyRing';
import {
  StoryAvatarActionSheet,
  StoryActionTarget,
  useMutedStoryUserIds,
  useStoryLongPress,
} from './StoryAvatarActionSheet';
import { compressImage } from '../lib/imageCompression';
import {
  moderateMediaBeforeUpload,
  isApprovedOrOwnedByUser,
  isPendingReviewItem,
  ModerationStatus,
} from '../lib/mediaModeration';
import { PendingReviewBadge } from './InlineModerationAlert';
import PostCard from './PostCard';
import { isItemHiddenInSession } from './ContentOptionsSheet';
import { fetchRemovedPostIds, isPostLocallyRemoved } from '../lib/permanentDelete';
import { prefetchPostMetadata, setCachedPostMetadata } from '../services/preloadService';
import { rankAndInterleavePosts } from '../lib/feedAlgorithm';
import { useEva } from '../context/EvaContext';
import { useUpload } from '../UploadContext';
import { feedVideoCoordinator } from '../lib/feedVideoCoordinator';
import FloatingUploadBar from './FloatingUploadBar';
import {
  normalizePost,
  getMediaUrl,
  isPixabayOrExternalItem,
  getAvatarOrDefault,
  sanitizeAvatarUrl,
  DEFAULT_USER_AVATAR_SVG,
} from '../lib/normalize';
import { canViewUserContent } from '../lib/privacy';
import { CLOUD_NAME, UPLOAD_PRESET, uploadVideoToCloudinary, uploadImageToCloudinary } from '../services/cloudinaryService';
import {
  renderComposedStoryFrame,
  DEFAULT_STORY_TRANSFORM,
  StoryImageTransform,
} from './StoryTransformCanvas';
import { StoryEditorOverlay, StoryEditorPublishPayload } from './StoryEditorOverlay';
import { StoryViewerOverlays } from './StoryOverlayRenderer';
import {
  moderateSubmission,
  MODERATION_FAIL_CLOSED_REASON,
} from '../utils/contentModeration';
import {
  useModerationRejectionToast,
  ModerationRejectionToastPortal,
} from './ModerationRejectionToast';
import {
  collectOverlayTextsForModeration,
  encodeStoryCaptionWithMeta,
  extractStoryEdits,
  cacheStoryEditsLocally,
  toLegacyStoryOverlays,
} from '../utils/storyEdits';
import { notifyFollowersOfNewStory } from '../services/notificationService';
import { validateMediaFile, safeRevokeObjectUrl } from '../lib/security';
import { pickAuthenticName, resolveRealAuthorName } from '../lib/usernameUtils';
import { getCachedProfile, setCachedProfile } from '../lib/profileCache';

// Sleek OLED / Pearl Shimmer Skeleton matching the rounded-[20px] PostCard layout
export const SkeletonPost: React.FC = () => (
  <div
    dir="rtl"
    className="w-full pearl-feed-card py-3.5 border-b border-zinc-200/70 dark:border-white/[0.06] flex flex-col"
  >
    {/* Header shimmer */}
    <div className="px-3.5 pb-2.5 flex items-center justify-between">
      <div className="flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-full skeleton-shimmer" />
        <div className="space-y-1.5">
          <div className="w-24 h-3 rounded-full skeleton-shimmer" />
          <div className="w-14 h-2.5 rounded-full skeleton-shimmer" />
        </div>
      </div>
      <div className="w-7 h-7 rounded-full skeleton-shimmer" />
    </div>
    {/* Rounded media frame shimmer */}
    <div className="px-3">
      <div className="w-full aspect-square rounded-[20px] skeleton-shimmer border border-zinc-200/60 dark:border-white/[0.04]" />
    </div>
    {/* Action bar shimmer */}
    <div className="px-3.5 pt-3 flex items-center justify-between">
      <div className="flex items-center gap-4">
        <div className="w-6 h-6 rounded-full skeleton-shimmer" />
        <div className="w-6 h-6 rounded-full skeleton-shimmer" />
        <div className="w-6 h-6 rounded-full skeleton-shimmer" />
      </div>
      <div className="w-5 h-6 rounded-md skeleton-shimmer" />
    </div>
    {/* Caption shimmer */}
    <div className="px-3.5 pt-2.5 space-y-2">
      <div className="w-3/4 h-3 rounded-full skeleton-shimmer" />
      <div className="w-1/2 h-2.5 rounded-full skeleton-shimmer" />
    </div>
  </div>
);

export const PostSkeleton = SkeletonPost;

// High-speed in-memory + sessionStorage tab cache (0ms instant tab switching & reload render)
const FEED_PAGE_SIZE = 12;
const HOME_FEED_CACHE_KEY = 'bisho_home_feed_cache_v1';
let cachedFeedPosts: any[] = [];
let cachedStoryGroups: any[] = [];
let savedFeedScrollTop = 0;
let hasFeedInitialized = false;
let cachedActivePostsTable: 'posts' | 'eva_posts' = 'posts';
let cachedDbOffset = 0;
let cachedHasMore = true;

const writeHomeFeedSessionCache = (items: any[]) => {
  try {
    const firstPage = items.slice(0, FEED_PAGE_SIZE);
    sessionStorage.setItem(HOME_FEED_CACHE_KEY, JSON.stringify(firstPage));
    sessionStorage.setItem('eva_session_posts', JSON.stringify(items.slice(0, 40)));
  } catch {}
};

interface FeedProps {
  onOpenCreate?: () => void;
  currentUser?: any;
  onOpenComments?: (post: any) => void;
  onOpenShare?: (post: any) => void;
  onNavigateProfile?: (userIdOrName: string) => void;
}

const isMockMediaUrl = (url?: string | null): boolean => {
  if (!url || typeof url !== 'string') return true;
  const lower = url.toLowerCase();
  return (
    lower.includes('unsplash.com') ||
    lower.includes('pravatar.cc') ||
    lower.includes('picsum.photos') ||
    lower.includes('randomuser.me') ||
    lower.includes('pixabay.com')
  );
};

const mapRelationalPost = (p: any, usersMap?: Map<string, any>) => {
  const joinedUser =
    p?.user && typeof p.user === 'object'
      ? Array.isArray(p.user)
        ? p.user[0]
        : p.user
      : null;
  const authorIdKey = String(p.user_id || p.author_id || p.creator_id || p.userId || p.authorId || '');
  const fallbackUser = usersMap?.get(authorIdKey) || getCachedProfile(authorIdKey);
  const normalized = normalizePost(p, fallbackUser);
  const resolvedUsername =
    pickAuthenticName(
      joinedUser?.display_name,
      joinedUser?.username,
      fallbackUser?.display_name,
      fallbackUser?.username,
      normalized.author?.username,
      p.username,
      p.author_name,
      p.user_name
    ) || 'مستخدم';
  const resolvedAvatar =
    sanitizeAvatarUrl(
      joinedUser?.avatar_url ||
        joinedUser?.avatar ||
        fallbackUser?.avatar_url ||
        fallbackUser?.avatar ||
        normalized.author?.avatar_url ||
        normalized.author?.avatar ||
        p.user_avatar
    ) || '';

  const extractedMediaUrl = getMediaUrl(p) || normalized.mediaUrl || '';

  return {
    ...p,
    ...normalized,
    user: {
      id: String(joinedUser?.id || normalized.authorId || p.user_id || p.author_id || ''),
      username: resolvedUsername,
      display_name: pickAuthenticName(joinedUser?.display_name, fallbackUser?.display_name) || resolvedUsername,
      handle: pickAuthenticName(joinedUser?.handle, fallbackUser?.handle, normalized.author?.handle) || undefined,
      avatar_url: resolvedAvatar,
      avatar: resolvedAvatar,
    },
    user_id: normalized.authorId,
    username: resolvedUsername,
    user_avatar: resolvedAvatar,
    media_url: extractedMediaUrl,
    mediaUrl: extractedMediaUrl || undefined,
    likes_count: normalized.likesCount,
    comments_count: normalized.commentsCount,
    created_at: normalized.createdAt,
  };
};

interface OtherUserStoryAvatarProps {
  story: any;
  storyLabel: string;
  avatarSrc: string;
  isViewed: boolean;
  isMuted: boolean;
  onOpen: () => void;
  onLongPress: () => void;
}

const OtherUserStoryAvatar: React.FC<OtherUserStoryAvatarProps> = React.memo(
  ({ storyLabel, avatarSrc, isViewed, isMuted, onOpen, onLongPress }) => {
    const gestureHandlers = useStoryLongPress({
      delayMs: 450,
      moveThresholdPx: 10,
      onLongPress,
      onClick: onOpen,
    });

    const ringClass = isMuted ? STORY_RING_VIEWED_CLASS : getStoryRingClass(isViewed);

    return (
      <div
        {...gestureHandlers}
        className={`flex flex-col items-center cursor-pointer group flex-shrink-0 select-none touch-pan-x active:scale-95 transition-transform duration-150 ${
          isMuted ? 'opacity-45' : ''
        }`}
      >
        {/* Unified вιѕнσ Gradient Ring (Unseen) or Calm Muted Ring (Already Viewed / Muted) */}
        <div
          className={`relative w-[66px] h-[66px] rounded-full transition-transform duration-200 group-active:scale-95 ${ringClass}`}
        >
          <div className={`w-full h-full rounded-full ${STORY_RING_CUTOUT_CLASS}`}>
            <img
              src={avatarSrc}
              alt={storyLabel || 'قصة'}
              draggable={false}
              referrerPolicy="no-referrer"
              onError={(e) => {
                if (e.currentTarget.src !== DEFAULT_USER_AVATAR_SVG) {
                  e.currentTarget.src = DEFAULT_USER_AVATAR_SVG;
                }
              }}
              className="w-full h-full rounded-full object-cover pointer-events-none select-none"
            />
          </div>
        </div>

        {/* Crisp Truncated Username */}
        <span className="text-[11.5px] text-[#09090B] dark:text-zinc-200 max-w-[68px] truncate text-center mt-1.5">
          {storyLabel}
        </span>
      </div>
    );
  }
);

export const Feed: React.FC<FeedProps> = ({
  onOpenCreate,
  currentUser: propCurrentUser,
  onOpenComments,
  onOpenShare,
  onNavigateProfile,
}) => {
  let contextUser: any = null;
  let contextUsers: any[] = [];
  let contextPosts: any[] = [];
  let contextSetPosts: any = null;
  let contextOpenCreate: (() => void) | null = null;
  let contextShowToast: any = null;
  let blockedUsers: string[] = [];
  let contextFollowingIds: Set<string> = new Set();
  let contextIsUserFollowing: ((id: string) => boolean) | null = null;
  let contextActiveTab: string = 'feed';
  let contextViewedProfileId: string | null = null;
  let contextActiveChatId: string | null = null;
  let contextAllStories: any[] = [];
  let contextHasActiveStory = false;
  let contextSetHasActiveStory: ((active: boolean) => void) | null = null;
  let contextAddOptimisticStory: ((tempStory: any) => void) | null = null;
  let contextConfirmOptimisticStory: ((tempId: string, realStory?: any) => void) | null = null;
  let contextRollbackOptimisticStory: ((tempId?: string, errorMessage?: string) => void) | null = null;
  let contextOpenProfile: ((userOrId: any) => void) | null = null;
  let contextPushNavigation: ((nextView: any) => void) | null = null;
  let contextRegisterBackHandler: ((handler: () => boolean) => () => void) | undefined = undefined;
  let contextProfilesMap: Record<string, any> = {};
  let contextSendMessage: ((receiverId: string, content: string, mediaUrl?: string, extraData?: any) => Promise<void>) | null = null;
  let contextOpenChatWithUser: ((user: any) => void) | null = null;
  let contextSession: any = null;
  let contextSetActiveTab: ((tab: any) => void) | null = null;
  let contextAuthInitializing = false;
  let contextRequireAuth: ((actionLabel?: string) => boolean) | null = null;
  try {
    const eva = useEva();
    contextUser = eva?.currentUser;
    contextUsers = eva?.users || [];
    contextPosts = eva?.posts || [];
    contextSetPosts = eva?.setPosts || null;
    contextShowToast = eva?.showToast || null;
    blockedUsers = eva?.blockedUsers || [];
    contextFollowingIds = eva?.followingIds || new Set();
    contextIsUserFollowing = eva?.isUserFollowing || null;
    contextActiveTab = eva?.activeTab || 'feed';
    contextViewedProfileId = eva?.viewedProfileId || null;
    contextActiveChatId = eva?.activeChatId || null;
    contextAllStories = eva?.allStories || [];
    contextHasActiveStory = Boolean(eva?.hasActiveStory);
    contextSetHasActiveStory = eva?.setHasActiveStory || null;
    contextAddOptimisticStory = eva?.addOptimisticStory || null;
    contextConfirmOptimisticStory = eva?.confirmOptimisticStory || null;
    contextRollbackOptimisticStory = eva?.rollbackOptimisticStory || null;
    contextOpenProfile = eva?.openUserProfile || null;
    contextPushNavigation = eva?.pushNavigation || null;
    contextRegisterBackHandler = eva?.registerBackHandler;
    contextProfilesMap = eva?.profilesMap || {};
    contextSendMessage = eva?.sendMessage || null;
    contextOpenChatWithUser = eva?.openChatWithUser || null;
    contextSession = eva?.session || null;
    contextSetActiveTab = eva?.setActiveTab || null;
    contextAuthInitializing = Boolean(eva?.authInitializing);
    contextRequireAuth = eva?.requireAuth || null;
    contextOpenCreate = () => eva?.setIsCreateHubOpen?.(true);
  } catch {}

  const { uploadStatus } = useUpload();
  const viewedSyncVersion = useViewedStorySync();
  const currentUser = propCurrentUser || contextUser;
  const currentUserRef = useRef<any>(currentUser);
  currentUserRef.current = currentUser;
  const contextAllStoriesRef = useRef<any[]>(contextAllStories);
  contextAllStoriesRef.current = contextAllStories;
  const handleOpenCreate = onOpenCreate || contextOpenCreate;
  const { mutedStoryUserIds, isStoryUserMuted, toggleMuteStoryUser } = useMutedStoryUserIds(
    currentUser?.id
  );
  const [storyActionTarget, setStoryActionTarget] = useState<StoryActionTarget | null>(null);

  const feedScrollContainerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const storyCanvasContainerRef = useRef<HTMLDivElement | null>(null);
  const storyTransformRef = useRef<StoryImageTransform>({ ...DEFAULT_STORY_TRANSFORM });
  const [isUploadingStory, setIsUploadingStory] = useState(false);
  const [isCheckingStoryModeration, setIsCheckingStoryModeration] = useState(false);
  const [storyModerationProgress, setStoryModerationProgress] = useState(0);
  const storyPublishInFlightRef = useRef(false);

  // Story Editor State Management
  const [editorFile, setEditorFile] = useState<File | null>(null);
  const [editorPreviewUrl, setEditorPreviewUrl] = useState<string | null>(null);
  const [isEditorOpen, setIsEditorOpen] = useState(false);

  // Prevent blob URL memory leaks whenever story preview changes or unmounts
  useEffect(() => {
    const urlToClean = editorPreviewUrl;
    return () => {
      safeRevokeObjectUrl(urlToClean);
    };
  }, [editorPreviewUrl]);

  // New States for Text and Dragging
  const [editorTexts, setEditorTexts] = useState<Array<{ id: number; text: string; x: number; y: number }>>([]);
  const [isTyping, setIsTyping] = useState(false);
  const [currentText, setCurrentText] = useState("");
  const [draggingId, setDraggingId] = useState<number | null>(null);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingId) return;
    setEditorTexts(prev => prev.map(txt => 
      txt.id === draggingId 
        ? { ...txt, x: txt.x + e.movementX, y: txt.y + e.movementY } 
        : txt
    ));
  };

  const handlePointerUp = () => {
    setDraggingId(null);
  };

  // Story Viewer State Management (100% Real Stories Only — Zero Mock Stories)
  const [isStoryViewerOpen, setIsStoryViewerOpen] = useState(false);

  // Pause all Home Feed videos cleanly when Story Viewer or Story Editor is open
  useEffect(() => {
    feedVideoCoordinator.setOverlayBlocking('feed_story_overlays', isStoryViewerOpen || isEditorOpen);
    return () => {
      feedVideoCoordinator.setOverlayBlocking('feed_story_overlays', false);
    };
  }, [isStoryViewerOpen, isEditorOpen]);

  const [activeStoryGroupIndex, setActiveStoryGroupIndex] = useState(0);
  const [activeStoryIndex, setActiveStoryIndex] = useState(0);
  const [storyGroups, setStoryGroups] = useState<any[]>(() => {
    if (cachedStoryGroups.length > 0) return cachedStoryGroups;
    try {
      const sess = sessionStorage.getItem('eva_session_story_groups');
      if (sess) {
        const parsed = JSON.parse(sess);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return [];
  });
  const [viewedStoryIds, setViewedStoryIds] = useState<Set<string>>(() => {
    setActiveViewedStoryUser(currentUser?.id);
    return readViewedStoryIdsForUser(currentUser?.id);
  });
  // Committed viewed-ID snapshot for 4-tier tray sorting:
  // freezes while Story Viewer is open so swiping never jumps, and commits cleanly upon close.
  const [sortViewedStoryIds, setSortViewedStoryIds] = useState<Set<string>>(() =>
    readViewedStoryIdsForUser(currentUser?.id)
  );
  const lastViewedUserIdRef = useRef<string>(String(currentUser?.id || '').trim());
  const storyViewerSessionTierRef = useRef<'own' | 'unseen' | 'viewed' | 'muted'>('unseen');

  // Re-hydrate per-user viewed stories when active account changes or another screen marks a story viewed
  useEffect(() => {
    const uid = String(currentUser?.id || '').trim();
    const userChanged = lastViewedUserIdRef.current !== uid;
    lastViewedUserIdRef.current = uid;
    setActiveViewedStoryUser(uid || null);
    const localSet = readViewedStoryIdsForUser(uid || null);

    if (userChanged) {
      setViewedStoryIds(new Set(localSet));
      setSortViewedStoryIds(new Set(localSet));
      return;
    }

    setViewedStoryIds((prev) => {
      let hasNew = false;
      localSet.forEach((id) => {
        if (!prev.has(id)) hasNew = true;
      });
      if (!hasNew) return prev;
      const merged = new Set(prev);
      localSet.forEach((id) => merged.add(id));
      return merged;
    });
  }, [currentUser?.id, viewedSyncVersion]);

  // Commit tray re-sort cleanly whenever Story Viewer is closed (and immediately when it closes)
  useEffect(() => {
    if (!isStoryViewerOpen) {
      setSortViewedStoryIds(new Set(viewedStoryIds));
    }
  }, [isStoryViewerOpen, viewedStoryIds]);

  const openFeedStoryCreator = useCallback(() => {
    const activeU = currentUserRef.current;
    if (!activeU?.id) {
      contextRequireAuth?.('سجّل دخولك لإضافة قصة جديدة');
      return;
    }
    const ev = new CustomEvent('eva_open_media_studio', {
      detail: { mode: 'story', clearSelection: true },
      cancelable: true,
    });
    const notHandled = window.dispatchEvent(ev);
    if (notHandled) {
      fileInputRef.current?.click();
    }
  }, [contextRequireAuth]);

  const storiesFetchInFlightRef = useRef<Promise<void> | null>(null);
  const lastStoriesFetchAtRef = useRef<number>(0);

  const fetchActiveStories = useCallback(async (force = false) => {
    if (shouldSkipNetworkRequest('stories')) return;
    const now = Date.now();
    if (!force && now - lastStoriesFetchAtRef.current < 6000) return;
    if (storiesFetchInFlightRef.current) return storiesFetchInFlightRef.current;

    lastStoriesFetchAtRef.current = now;
    const task = (async () => {
      try {
        const latestContextStories = contextAllStoriesRef.current;
        const activeCurrentUser = currentUserRef.current || currentUser;
        let rawStories: any[] = [];
        let hadFetchFailure = false;

        // Fetch ALL stories globally from public.stories ordered oldest-to-newest
        if (supabase && !isTableUnsupported('stories')) {
          try {
            const { data, error } = await supabase
              .from('stories')
              .select('*')
              .order('created_at', { ascending: true });

            if (error) {
              if (isSchemaMissingError(error)) {
                recordSupabaseSchemaError('stories', error);
              } else if (isNetworkError(error)) {
                hadFetchFailure = true;
                if (markNetworkFailure(error, 'stories')) {
                  console.warn('[Feed] Stories fetch paused (offline/cooldown):', error.message);
                }
              } else {
                console.warn('STORY FETCH NOTICE:', error.message);
              }
            } else {
              markNetworkSuccess('stories');
              if (Array.isArray(data)) {
                rawStories.push(...data);
              }
            }
          } catch (err: any) {
            hadFetchFailure = true;
            if (markNetworkFailure(err, 'stories')) {
              console.warn('[Feed] Stories fetch paused (offline/cooldown):', err?.message || err);
            }
          }

          // Also query eva_stories only if table exists and network is healthy
          if (!hadFetchFailure && !isTableUnsupported('eva_stories') && !shouldSkipNetworkRequest('stories')) {
            try {
              const { data: evaStoriesData, error: evaErr } = await supabase
                .from('eva_stories')
                .select('*')
                .order('created_at', { ascending: true });

              if (evaErr) {
                if (isSchemaMissingError(evaErr)) {
                  recordSupabaseSchemaError('eva_stories', evaErr);
                } else if (isNetworkError(evaErr)) {
                  markNetworkFailure(evaErr, 'stories');
                }
              } else if (Array.isArray(evaStoriesData)) {
                rawStories.push(...evaStoriesData);
              }
            } catch (evaErr) {
              markNetworkFailure(evaErr, 'stories');
            }
          }
        }

        if (hadFetchFailure && rawStories.length === 0) {
          // Keep existing visible storyGroups intact instead of wiping on transient network drop
          return;
        }

        if (Array.isArray(latestContextStories) && latestContextStories.length > 0) {
          rawStories.push(...latestContextStories);
        }

        // Merge local cache for optimistic instant previews
        try {
          const cachedRaw = localStorage.getItem('eva_stories_cache');
          if (cachedRaw) {
            const parsed = JSON.parse(cachedRaw);
            if (Array.isArray(parsed)) {
              rawStories.push(...parsed);
            }
          }
        } catch {}

        // Filter in JavaScript for stories created within the last 24 hours
        const recentStories = filterRecentStories24h(rawStories);
        const seenStoryIds = new Set<string>();
        const seenFallbackKeys = new Set<string>();

        const validStories = recentStories.filter((s: any) => {
          const mUrl = String(s.media_url || s.mediaUrl || '').trim();
          const uid = String(s.user_id || s.authorId || s.author?.id || s.user_name || '').trim();
          if (!mUrl || !uid || mUrl.startsWith('blob:') || isMockMediaUrl(mUrl)) return false;

          const rawId = s.id ? String(s.id).trim() : '';
          if (rawId) {
            if (seenStoryIds.has(rawId)) return false;
            seenStoryIds.add(rawId);
            return true;
          }
          const fallbackKey = `${uid.toLowerCase()}::${mUrl}`;
          if (seenFallbackKeys.has(fallbackKey)) return false;
          seenFallbackKeys.add(fallbackKey);
          return true;
        });

        if (validStories.length === 0) {
          if (!hadFetchFailure) {
            setStoryGroups([]);
          }
          return;
        }

      // 3. Profile / User Join: Match user_id with profiles, eva_users and context users
      const userIds = Array.from(
        new Set(validStories.map((s: any) => String(s.user_id || s.authorId || s.author?.id || '')).filter(Boolean))
      );

      const userMap: Record<string, { username: string; avatar: string; is_private?: boolean }> = {};

      if (Array.isArray(contextUsers)) {
        contextUsers.forEach((u: any) => {
          if (u?.id) {
            const cleanName = pickAuthenticName(u.username, u.handle, u.display_name, u.name) || 'مستخدم';
            userMap[String(u.id)] = {
              username: cleanName,
              avatar: getAvatarOrDefault(u.avatar_url || u.avatar, cleanName, String(u.id)),
              is_private: Boolean(u.is_private),
            };
          }
        });
      }

      if (activeCurrentUser?.id) {
        const myStoryName =
          pickAuthenticName(
            activeCurrentUser.username,
            activeCurrentUser.handle,
            (activeCurrentUser as any).full_name,
            activeCurrentUser.display_name,
            activeCurrentUser.name
          ) || 'أنا';
        userMap[String(activeCurrentUser.id)] = {
          username: myStoryName,
          avatar: getAvatarOrDefault(activeCurrentUser.avatar_url || activeCurrentUser.avatar, myStoryName, String(activeCurrentUser.id)),
          is_private: Boolean(activeCurrentUser.is_private),
        };
      }

      if (userIds.length > 0 && supabase) {
        try {
          const uuidStoryUserIds = userIds.filter((id) => isValidUuid(id));
          const [profilesRes, evaUsersRes] = await Promise.allSettled([
            uuidStoryUserIds.length > 0
              ? supabase.from('profiles').select('id, username, avatar_url, is_private').in('id', uuidStoryUserIds)
              : Promise.resolve({ data: null, error: null }),
            supabase.from('eva_users').select('id, username, handle, avatar_url, avatar').in('id', userIds),
          ]);

          if (profilesRes.status === 'fulfilled' && Array.isArray(profilesRes.value.data)) {
            profilesRes.value.data.forEach((p: any) => {
              if (p?.id) {
                const cleanName =
                  pickAuthenticName(p.username, userMap[String(p.id)]?.username, p.display_name, p.name) || 'مستخدم';
                const cleanAvatar = getAvatarOrDefault(p.avatar_url || p.avatar, cleanName, String(p.id));
                const isPriv = Boolean(p.is_private);
                userMap[String(p.id)] = {
                  username: cleanName,
                  avatar: cleanAvatar,
                  is_private: isPriv,
                };
                setCachedProfile(String(p.id), {
                  username: cleanName,
                  avatar: cleanAvatar,
                  avatar_url: p.avatar_url || p.avatar,
                  is_private: isPriv,
                });
              }
            });
          }

          if (evaUsersRes.status === 'fulfilled' && Array.isArray(evaUsersRes.value.data)) {
            evaUsersRes.value.data.forEach((u: any) => {
              if (u?.id) {
                const existingPriv = userMap[String(u.id)]?.is_private;
                const cleanName =
                  pickAuthenticName(userMap[String(u.id)]?.username, u.username, u.handle, u.name) || 'مستخدم';
                const cleanAvatar = getAvatarOrDefault(
                  userMap[String(u.id)]?.avatar || u.avatar_url || u.avatar,
                  cleanName,
                  String(u.id)
                );
                userMap[String(u.id)] = {
                  username: cleanName,
                  avatar: cleanAvatar,
                  is_private: typeof existingPriv === 'boolean' ? existingPriv : Boolean(u.is_private),
                };
                setCachedProfile(String(u.id), {
                  username: cleanName,
                  handle: u.handle,
                  avatar: cleanAvatar,
                  avatar_url: u.avatar_url || u.avatar,
                  ...(typeof existingPriv === 'boolean' ? { is_private: existingPriv } : {}),
                });
              }
            });
          }
        } catch {}
      }

      // Fetch views for current user from BOTH story_views and eva_story_views, unioning with local cache
      const myViewedSet = new Set<string>(readViewedStoryIdsForUser(activeCurrentUser?.id));
      viewedStoryIds.forEach((id) => myViewedSet.add(id));
      if (activeCurrentUser?.id && supabase) {
        try {
          const viewerId = String(activeCurrentUser.id).trim();
          const queries: PromiseLike<any>[] = [
            supabase.from('story_views').select('story_id').eq('viewer_id', viewerId),
          ];
          if (isValidUuid(viewerId)) {
            queries.push(
              supabase.from('eva_story_views').select('story_id').eq('viewer_id', viewerId)
            );
          }
          const results = await Promise.allSettled(queries);
          results.forEach((res) => {
            if (res.status === 'fulfilled' && Array.isArray(res.value?.data)) {
              res.value.data.forEach((v: any) => {
                const sid = String(v?.story_id || '').trim();
                if (sid) myViewedSet.add(sid);
              });
            }
          });
          mergeViewedStoryIdsLocal(myViewedSet, viewerId);
          setViewedStoryIds(new Set(myViewedSet));
        } catch {}
      }

      // Group stories by user_id
      const groupedMap = new Map<string, any>();
      validStories.forEach((row: any) => {
        const uid = String(row.user_id || row.authorId || row.author?.id || '').trim();
        if (!uid) return;

        const joinedUser =
          row?.user && typeof row.user === 'object'
            ? Array.isArray(row.user)
              ? row.user[0]
              : row.user
            : null;

        const isMeStory = Boolean(
          (activeCurrentUser?.id && String(activeCurrentUser.id) === uid) ||
          (contextSession?.user?.id && String(contextSession.user.id) === uid)
        );
        const resolvedUsername = isMeStory
          ? pickAuthenticName(
              activeCurrentUser?.username,
              userMap[uid]?.username,
              activeCurrentUser?.handle,
              joinedUser?.username,
              row.user_name,
              row.username
            ) || 'أنا'
          : pickAuthenticName(
              userMap[uid]?.username,
              joinedUser?.username,
              row.username,
              row.user_name
            ) || 'مستخدم';

        const resolvedAvatar = getAvatarOrDefault(
          (isMeStory ? activeCurrentUser?.avatar_url || activeCurrentUser?.avatar : undefined) ||
            userMap[uid]?.avatar ||
            joinedUser?.avatar_url ||
            joinedUser?.avatar ||
            row.user_avatar ||
            row.avatar,
          resolvedUsername,
          uid
        );

        if (!groupedMap.has(uid)) {
          const storyOwnerPrivate = Boolean(
            userMap[uid]?.is_private ??
              joinedUser?.is_private ??
              getCachedProfile(uid)?.is_private ??
              false
          );
          groupedMap.set(uid, {
            id: uid,
            user_id: uid,
            username: resolvedUsername,
            avatar: resolvedAvatar,
            is_private: storyOwnerPrivate,
            user: {
              id: uid,
              username: resolvedUsername,
              avatar_url: resolvedAvatar,
              is_private: storyOwnerPrivate,
            },
            hasUnseen: false,
            stories: [],
          });
        }

        const storyEdits = extractStoryEdits(row);
        groupedMap.get(uid).stories.push({
          id: String(row.id || `${uid}_${Date.now()}`),
          user_id: uid,
          user_name: resolvedUsername,
          user_avatar: resolvedAvatar,
          media_url: row.media_url || row.mediaUrl,
          media_type: row.media_type || (row.is_video ? 'video' : 'image'),
          is_video: Boolean(row.is_video || row.media_type === 'video'),
          caption: storyEdits.cleanCaption,
          filter_css: storyEdits.filterCss,
          filterCss: storyEdits.filterCss,
          overlays: storyEdits.overlays,
          created_at: row.created_at || row.createdAt || new Date().toISOString(),
          expires_at: row.expires_at,
          user: {
            id: uid,
            username: resolvedUsername,
            avatar_url: resolvedAvatar,
          },
        });
      });

      const dbGroups = Array.from(groupedMap.values()).map((group) => {
        const sortedStories = [...group.stories].sort((a: any, b: any) => {
          const aTs = new Date(a?.created_at || a?.createdAt || 0).getTime() || 0;
          const bTs = new Date(b?.created_at || b?.createdAt || 0).getTime() || 0;
          return aTs - bTs;
        });
        return {
          ...group,
          stories: sortedStories,
          hasUnseen: sortedStories.some((s: any) => !myViewedSet.has(String(s.id))),
        };
      });

      // 4. Instant State Update & In-Memory Cache
      cachedStoryGroups = dbGroups;
      try {
        sessionStorage.setItem('eva_session_story_groups', JSON.stringify(dbGroups));
      } catch {}
      setStoryGroups(dbGroups);
    } catch (err) {
      if (markNetworkFailure(err, 'stories')) {
        console.warn('Stories fetch notice (preserving cached stories):', err);
      }
    } finally {
      storiesFetchInFlightRef.current = null;
    }
    })();

    storiesFetchInFlightRef.current = task;
    return task;
  }, [contextUsers, currentUser, contextSession?.user?.id, viewedStoryIds]);

  useEffect(() => {
    void fetchActiveStories(true);

    const handleStoryCreated = () => {
      void fetchActiveStories(true);
    };
    const handleStoryDeleted = () => {
      void fetchActiveStories(true);
    };
    const handleFollowChanged = () => {
      void fetchActiveStories(true);
    };
    const handleOnline = () => {
      void fetchActiveStories(true);
    };

    window.addEventListener('eva_story_created', handleStoryCreated);
    window.addEventListener('eva_story_deleted', handleStoryDeleted);
    window.addEventListener('eva_follow_changed', handleFollowChanged);
    window.addEventListener('online', handleOnline);

    // Local in-memory check to prune expired stories (>24h) without hitting Supabase every 20s
    const expiryInterval = setInterval(() => {
      setStoryGroups((prev) => {
        if (!Array.isArray(prev) || prev.length === 0) return prev;
        let changed = false;
        const nextGroups = prev
          .map((group) => {
            const fresh = filterRecentStories24h(group?.stories || []);
            if (fresh.length !== (group?.stories?.length || 0)) {
              changed = true;
            }
            if (fresh.length === 0) return null;
            return fresh.length === group.stories.length ? group : { ...group, stories: fresh };
          })
          .filter(Boolean) as any[];
        return changed ? nextGroups : prev;
      });
    }, 30 * 1000);

    let realtimeChannel: any = null;
    if (supabase) {
      const channelName = `realtime_stories_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      let chan = supabase
        .channel(channelName)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'stories' },
          () => {
            void fetchActiveStories(false);
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'follows' },
          () => {
            void fetchActiveStories(false);
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'eva_follows' },
          () => {
            void fetchActiveStories(false);
          }
        );

      if (!isTableUnsupported('eva_stories')) {
        chan = chan.on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'eva_stories' },
          () => {
            void fetchActiveStories(false);
          }
        );
      }

      realtimeChannel = chan.subscribe();
    }

    return () => {
      clearInterval(expiryInterval);
      window.removeEventListener('eva_story_created', handleStoryCreated);
      window.removeEventListener('eva_story_deleted', handleStoryDeleted);
      window.removeEventListener('eva_follow_changed', handleFollowChanged);
      window.removeEventListener('online', handleOnline);
      if (realtimeChannel && supabase) {
        void supabase.removeChannel(realtimeChannel);
      }
    };
  }, [currentUser?.id, contextFollowingIds, fetchActiveStories]);

  const storyModAbortRef = useRef<AbortController | null>(null);
  const isFeedMountedRef = useRef(true);
  const [isStoryMediaRejected, setIsStoryMediaRejected] = useState(false);

  const { rejectionToast, triggerRejectionToast, clearRejectionToast } =
    useModerationRejectionToast(isEditorOpen);

  useEffect(() => {
    isFeedMountedRef.current = true;
    return () => {
      isFeedMountedRef.current = false;
      storyModAbortRef.current?.abort();
      storyModAbortRef.current = null;
    };
  }, []);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const validation = validateMediaFile(file, 'any');
    if (!validation.valid) {
      contextShowToast?.(validation.error || 'ملف غير مدعوم', undefined, 'error');
      return;
    }

    // Instant 0ms open into Story Editor; strict fail-closed moderation runs on Publish
    if (editorPreviewUrl && editorPreviewUrl.startsWith('blob:')) {
      safeRevokeObjectUrl(editorPreviewUrl);
    }
    storyTransformRef.current = { ...DEFAULT_STORY_TRANSFORM };
    setIsStoryMediaRejected(false);
    clearRejectionToast();
    setEditorFile(file);
    setEditorPreviewUrl(URL.createObjectURL(file));
    setEditorTexts([]);
    setCurrentText("");
    setIsTyping(false);
    setDraggingId(null);
    setIsEditorOpen(true);
  };

  const handleReplaceStoryMedia = (file: File) => {
    const validation = validateMediaFile(file, 'any');
    if (!validation.valid) {
      contextShowToast?.(validation.error || 'ملف غير مدعوم', undefined, 'error');
      return;
    }
    if (editorPreviewUrl && editorPreviewUrl.startsWith('blob:')) {
      safeRevokeObjectUrl(editorPreviewUrl);
    }
    storyTransformRef.current = { ...DEFAULT_STORY_TRANSFORM };
    setEditorFile(file);
    setEditorPreviewUrl(URL.createObjectURL(file));
    setIsStoryMediaRejected(false);
    clearRejectionToast();
  };

  const handleFinalStoryUpload = async (payload: StoryEditorPublishPayload) => {
    const resolveUserId = (): string => {
      if (currentUser?.id) return String(currentUser.id);
      try {
        const directId =
          localStorage.getItem('eva_current_user_id') ||
          localStorage.getItem('eva_device_user_id');
        if (directId) return String(directId);
        const rawSession =
          localStorage.getItem('eva_user_session') ||
          localStorage.getItem('eva_persistent_user_session') ||
          localStorage.getItem('eva_session_user');
        if (rawSession) {
          const parsed = JSON.parse(rawSession);
          if (parsed?.id) return String(parsed.id);
        }
      } catch {}
      return 'eva_user';
    };

    const userId = resolveUserId();
    const fileToUpload = payload?.file || editorFile;
    if (
      !fileToUpload ||
      !userId ||
      isUploadingStory ||
      isCheckingStoryModeration ||
      storyPublishInFlightRef.current
    ) {
      return;
    }

    storyPublishInFlightRef.current = true;
    const resolvedFilterCss =
      payload?.filterCss && payload.filterCss.trim() ? payload.filterCss.trim() : 'none';
    const storyOverlays = Array.isArray(payload?.overlays) ? payload.overlays : [];
    const legacyOverlays = toLegacyStoryOverlays(storyOverlays);
    const overlayTextForModeration = collectOverlayTextsForModeration(storyOverlays);
    const persistedCaption = encodeStoryCaptionWithMeta('', resolvedFilterCss, storyOverlays);

    let preCompositedFile: File = fileToUpload;
    let isRenderedWysiwyg = false;
    let storyModStatus: ModerationStatus = 'approved';
    let storyModReason = '';

    if (fileToUpload.type.startsWith('image/') || fileToUpload.type.startsWith('video/')) {
      storyModAbortRef.current?.abort();
      const controller = new AbortController();
      storyModAbortRef.current = controller;
      setStoryModerationProgress(15);
      setIsCheckingStoryModeration(true);
      try {
        if (fileToUpload.type.startsWith('image/')) {
          try {
            // Render user's pan/zoom/rotation transform only; keep overlays & CSS filter crisp and interactive
            preCompositedFile = await renderComposedStoryFrame({
              imageSource: fileToUpload,
              transform: payload?.transform || { ...DEFAULT_STORY_TRANSFORM },
              viewportWidth: payload?.viewportWidth || window.innerWidth || 390,
              viewportHeight: payload?.viewportHeight || window.innerHeight || 844,
              texts: [],
            });
            isRenderedWysiwyg = true;
          } catch (renderErr) {
            console.warn('WYSIWYG story frame export fallback:', renderErr);
            preCompositedFile = fileToUpload;
          }
        }

        if (controller.signal.aborted || !isFeedMountedRef.current) {
          return;
        }

        setStoryModerationProgress(45);
        // Unified pre-upload visual moderation via Gemini Vision
        const visualMod = await moderateMediaBeforeUpload(preCompositedFile, 'story');

        if (controller.signal.aborted || !isFeedMountedRef.current) {
          return;
        }

        if (visualMod.decision === 'reject') {
          setIsCheckingStoryModeration(false);
          setStoryModerationProgress(0);
          storyPublishInFlightRef.current = false;
          setIsStoryMediaRejected(true);
          triggerRejectionToast(visualMod.reason_ar || MODERATION_FAIL_CLOSED_REASON);
          return;
        }

        if (visualMod.decision === 'review') {
          storyModStatus = 'pending_review';
          storyModReason = visualMod.reason_ar || 'محتوى يحتاج إلى مراجعة إدارية';
        }

        // Also check overlay text if user wrote captions on the story
        if (overlayTextForModeration) {
          setStoryModerationProgress(80);
          const textMod = await moderateSubmission({
            text: overlayTextForModeration,
            signal: controller.signal,
          });
          if (controller.signal.aborted || !isFeedMountedRef.current || textMod.aborted) {
            return;
          }
          if (!textMod.allowed) {
            setIsCheckingStoryModeration(false);
            setStoryModerationProgress(0);
            storyPublishInFlightRef.current = false;
            setIsStoryMediaRejected(true);
            triggerRejectionToast(textMod.reason_ar);
            return;
          }
        }
        setStoryModerationProgress(100);
      } catch (modErr) {
        if (controller.signal.aborted || !isFeedMountedRef.current) {
          return;
        }
        console.error('Feed story moderation error:', modErr);
        setIsCheckingStoryModeration(false);
        setStoryModerationProgress(0);
        storyPublishInFlightRef.current = false;
        setIsStoryMediaRejected(true);
        triggerRejectionToast(MODERATION_FAIL_CLOSED_REASON);
        return;
      } finally {
        if (storyModAbortRef.current === controller) {
          storyModAbortRef.current = null;
        }
      }
      if (!isFeedMountedRef.current) return;
      setIsCheckingStoryModeration(false);
      setStoryModerationProgress(0);
    }

    // 1. INSTANT OPTIMISTIC UI UPDATE + MODAL DISMISSAL (0ms)
    setIsUploadingStory(true);

    const optimisticNowIso = new Date().toISOString();
    const tempStoryId = `optimistic_story_${Date.now()}`;
    const isVideoOptimistic = fileToUpload.type.startsWith('video/');
    const tempPreviewUrl = isRenderedWysiwyg
      ? URL.createObjectURL(preCompositedFile)
      : editorPreviewUrl || URL.createObjectURL(fileToUpload);
    const optUsername = currentUser?.username || currentUser?.name || 'قصتك';
    const optAvatar = sanitizeAvatarUrl(currentUser?.avatar || currentUser?.avatar_url) || '';

    cacheStoryEditsLocally([tempStoryId, tempPreviewUrl], resolvedFilterCss, storyOverlays);

    const optimisticStoryItem = {
      id: tempStoryId,
      user_id: String(currentUser?.id || userId),
      authorId: String(currentUser?.id || userId),
      user_name: optUsername,
      user_avatar: optAvatar,
      username: optUsername,
      media_url: tempPreviewUrl,
      mediaUrl: tempPreviewUrl,
      media_type: isVideoOptimistic ? 'video' : 'image',
      is_video: isVideoOptimistic,
      filter_css: resolvedFilterCss,
      filterCss: resolvedFilterCss,
      overlays: legacyOverlays,
      created_at: optimisticNowIso,
      createdAt: optimisticNowIso,
      moderationStatus: storyModStatus,
      moderation_status: storyModStatus,
      moderationReason: storyModReason || undefined,
      moderation_reason: storyModReason || undefined,
      isOptimistic: true,
      user: {
        id: String(currentUser?.id || userId),
        username: optUsername,
        avatar_url: optAvatar,
        avatar: optAvatar,
      },
    };

    contextSetHasActiveStory?.(true);
    contextAddOptimisticStory?.(optimisticStoryItem);
    setStoryGroups((prev) => {
      const uid = String(currentUser?.id || userId);
      const existingIdx = prev.findIndex((g: any) => String(g.user_id || g.id) === uid);
      if (existingIdx !== -1) {
        const next = [...prev];
        const existingGroup = next[existingIdx];
        next[existingIdx] = {
          ...existingGroup,
          hasUnseen: true,
          stories: [...(existingGroup.stories || []), optimisticStoryItem],
        };
        return next;
      }
      return [
        {
          id: uid,
          user_id: uid,
          username: optUsername,
          avatar: optAvatar,
          user: { id: uid, username: optUsername, avatar_url: optAvatar },
          hasUnseen: true,
          stories: [optimisticStoryItem],
        },
        ...prev,
      ];
    });

    setIsEditorOpen(false);
    setEditorFile(null);
    setEditorPreviewUrl(null);
    setEditorTexts([]);
    setCurrentText('');
    setIsTyping(false);
    setDraggingId(null);
    storyTransformRef.current = { ...DEFAULT_STORY_TRANSFORM };

    // 2. BACKGROUND ASYNCHRONOUS TASK (Instagram-style)
    (async () => {
      try {
        let finalFile: File = preCompositedFile;

        const isVideo = finalFile.type.startsWith('video/');
        if (!isVideo && !isRenderedWysiwyg && finalFile.type.startsWith('image/')) {
          finalFile = await compressImage(finalFile);
        }

        let uploadedUrl = '';

        // Primary Upload: Supabase Storage 'stories' bucket
        if (supabase) {
          try {
            const ext = finalFile.name?.split('.').pop() || (isVideo ? 'mp4' : 'webp');
            const filePath = `${userId}/${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${ext}`;
            const { data: uploadData, error: uploadErr } = await supabase.storage
              .from('stories')
              .upload(filePath, finalFile, {
                cacheControl: '3600',
                contentType: finalFile.type || (isVideo ? 'video/mp4' : 'image/jpeg'),
                upsert: true,
              });

            if (!uploadErr && uploadData) {
              const { data: pubData } = supabase.storage.from('stories').getPublicUrl(filePath);
              if (pubData?.publicUrl && !pubData.publicUrl.startsWith('blob:')) {
                uploadedUrl = pubData.publicUrl;
              }
            }
          } catch (storageErr) {
            console.warn('Supabase Storage stories bucket fallback:', storageErr);
          }
        }

        // Secondary Base64 fallback for images
        if (!uploadedUrl || uploadedUrl.startsWith('blob:')) {
          if (!isVideo) {
            try {
              const base64DataUrl = await convertImageFileToBase64(finalFile, 0.7);
              if (base64DataUrl && !base64DataUrl.startsWith('blob:')) {
                uploadedUrl = base64DataUrl;
              }
            } catch {}
          }
        }

        // Tertiary Cloudinary fallback
        if (!uploadedUrl || uploadedUrl.startsWith('blob:')) {
          const cdnUrl = isVideo
            ? await uploadVideoToCloudinary(finalFile)
            : await uploadImageToCloudinary(finalFile);
          if (cdnUrl && !cdnUrl.startsWith('blob:')) {
            uploadedUrl = cdnUrl;
          }
        }

        if (!uploadedUrl || uploadedUrl.startsWith('blob:')) {
          throw new Error('لم يتم إرجاع رابط صالح للقصة بعد الرفع');
        }

        const nowIso = new Date().toISOString();
        const storyId = `story_${Date.now()}`;
        const activeUsername = currentUser?.username || currentUser?.name || 'قصتك';
        const activeAvatar = sanitizeAvatarUrl(currentUser?.avatar || currentUser?.avatar_url) || '';

        cacheStoryEditsLocally([storyId, uploadedUrl], resolvedFilterCss, storyOverlays);

        const localStoryItem = {
          id: storyId,
          user_id: String(currentUser?.id || userId),
          user_name: activeUsername,
          user_avatar: activeAvatar,
          authorId: String(currentUser?.id || userId),
          username: activeUsername,
          media_url: uploadedUrl,
          mediaUrl: uploadedUrl,
          media_type: isVideo ? 'video' : 'image',
          is_video: isVideo,
          filter_css: resolvedFilterCss,
          filterCss: resolvedFilterCss,
          overlays: legacyOverlays,
          created_at: nowIso,
          createdAt: nowIso,
          moderationStatus: storyModStatus,
          moderation_status: storyModStatus,
          moderationReason: storyModReason || undefined,
          moderation_reason: storyModReason || undefined,
          user: {
            id: String(currentUser?.id || userId),
            username: activeUsername,
            avatar_url: activeAvatar,
            avatar: activeAvatar,
          },
        };

        try {
          const existingStories = JSON.parse(localStorage.getItem('eva_stories_cache') || '[]');
          const nextStories = [
            ...(Array.isArray(existingStories) ? existingStories : []),
            localStoryItem,
          ];
          localStorage.setItem('eva_stories_cache', JSON.stringify(nextStories));
        } catch {}

        if (supabase) {
          const resolvedUserId = String(currentUser?.id || userId);
          const resolvedAvatar = activeAvatar || currentUser?.avatar_url || currentUser?.avatar || 'https://ui-avatars.com/api/?name=User&background=random';

          try {
            await supabase.from('profiles').upsert(
              {
                id: resolvedUserId,
                username: activeUsername,
                avatar_url: resolvedAvatar,
              },
              { onConflict: 'id', ignoreDuplicates: true }
            );
          } catch {}

          try {
            await supabase.from('eva_users').upsert(
              {
                id: resolvedUserId,
                username: activeUsername,
                handle: currentUser?.handle || `@${activeUsername.replace(/\s+/g, '')}`,
                email: currentUser?.email || `${resolvedUserId}@eva.social`,
                avatar: resolvedAvatar,
                avatar_url: resolvedAvatar,
                role: currentUser?.role || 'user',
                status: 'active',
              },
              { onConflict: 'id' }
            );
          } catch {}

          const safeAuthorName =
            (currentUser?.username && String(currentUser.username).trim()) ||
            (currentUser?.name && String(currentUser.name).trim()) ||
            ((currentUser as any)?.displayName && String((currentUser as any).displayName).trim()) ||
            (activeUsername && String(activeUsername).trim()) ||
            'مستخدم';

          const safeAuthorAvatar =
            (currentUser?.avatar_url && String(currentUser.avatar_url).trim()) ||
            (currentUser?.avatar && String(currentUser.avatar).trim()) ||
            ((currentUser as any)?.photoURL && String((currentUser as any).photoURL).trim()) ||
            (activeAvatar && String(activeAvatar).trim()) ||
            'https://ui-avatars.com/api/?name=User&background=random';

          const expiresIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
          const baseInsertData: Record<string, any> = {
            user_id: resolvedUserId,
            user_name: safeAuthorName,
            user_avatar: safeAuthorAvatar,
            media_url: uploadedUrl,
            media_type: isVideo ? 'video' : 'image',
            caption: persistedCaption,
            created_at: nowIso,
            expires_at: expiresIso,
          };

          const extendedInsertData: Record<string, any> = stripKnownUnsupportedColumns('stories', {
            ...baseInsertData,
            moderation_status: storyModStatus,
            ...(storyModReason ? { moderation_reason: storyModReason } : {}),
            ...(resolvedFilterCss !== 'none' ? { filter_css: resolvedFilterCss } : {}),
            ...(storyOverlays.length > 0 ? { overlays: storyOverlays } : {}),
          });

          let insertRes = await supabase.from('stories').insert(extendedInsertData).select();
          let insertError = insertRes.error;

          // If filter_css/overlays columns don't exist yet in Supabase, retry seamlessly with base columns (caption carries metadata)
          if (insertError && isSchemaMissingError(insertError)) {
            recordSupabaseSchemaError('stories', insertError);
            const baseRes = await supabase.from('stories').insert(baseInsertData).select();
            insertError = baseRes.error;
            if (!baseRes.error) {
              insertRes = baseRes;
            }
          }

          if (insertError && (insertError.message?.includes('null value in column "id"') || insertError.code === '23502')) {
            const retryInsert = await supabase
              .from('stories')
              .insert({
                ...baseInsertData,
                id: crypto.randomUUID(),
              })
              .select();
            insertError = retryInsert.error;
            if (!retryInsert.error) {
              insertRes = retryInsert;
            }
          }

          if (insertError && isSchemaMissingError(insertError)) {
            const minimalRes = await supabase
              .from('stories')
              .insert({
                user_id: resolvedUserId,
                media_url: uploadedUrl,
                media_type: isVideo ? 'video' : 'image',
                caption: persistedCaption,
                created_at: nowIso,
              })
              .select();
            insertError = minimalRes.error;
            if (!minimalRes.error) {
              insertRes = minimalRes;
            }
          }

          if (insertError) {
            console.error('[FEED STORY INSERT FAILED - SUPABASE]', insertError);
            throw new Error(insertError.message || 'فشل حفظ القصة في قاعدة البيانات');
          }

          if (Array.isArray(insertRes.data) && insertRes.data[0]?.id) {
            localStoryItem.id = String(insertRes.data[0].id);
            cacheStoryEditsLocally([localStoryItem.id, uploadedUrl], resolvedFilterCss, storyOverlays);
          }

          if (!isTableUnsupported('eva_stories')) {
            try {
              const evaStoryPayload: Record<string, any> = stripKnownUnsupportedColumns('eva_stories', {
                user_id: String(currentUser?.id || userId),
                user_name: activeUsername,
                user_avatar: activeAvatar,
                media_url: uploadedUrl,
                moderation_status: storyModStatus,
                ...(storyModReason ? { moderation_reason: storyModReason } : {}),
              });
              const { error: evaStoryErr } = await supabase.from('eva_stories').insert(evaStoryPayload);
              if (evaStoryErr && isSchemaMissingError(evaStoryErr)) {
                recordSupabaseSchemaError('eva_stories', evaStoryErr);
                if (!isTableUnsupported('eva_stories')) {
                  await supabase.from('eva_stories').insert({
                    user_id: String(currentUser?.id || userId),
                    user_name: activeUsername,
                    user_avatar: activeAvatar,
                    media_url: uploadedUrl,
                  });
                }
              }
            } catch {}
          }
        }

        contextConfirmOptimisticStory?.(tempStoryId, localStoryItem);
        if (storyModStatus === 'approved') {
          void notifyFollowersOfNewStory(
            String(currentUser?.id || userId),
            localStoryItem.id,
            uploadedUrl
          );
        }
        window.dispatchEvent(new CustomEvent('eva_story_created', { detail: localStoryItem }));
        void fetchActiveStories();

        if (contextShowToast) {
          contextShowToast('تم نشر القصة بنجاح ✨', undefined, 'success');
        }
      } catch (err: any) {
        console.error('Background Story Upload Error:', err);
        setStoryGroups((prev) =>
          prev
            .map((g: any) => ({
              ...g,
              stories: (g.stories || []).filter((s: any) => String(s.id) !== tempStoryId),
            }))
            .filter((g: any) => (g.stories || []).length > 0)
        );
        if (contextRollbackOptimisticStory) {
          contextRollbackOptimisticStory(tempStoryId, err?.message);
        } else if (contextShowToast) {
          contextShowToast('فشل رفع القصة', err?.message || 'حدث خطأ أثناء الرفع', 'error');
        }
      } finally {
        setIsUploadingStory(false);
        storyPublishInFlightRef.current = false;
        if (tempPreviewUrl && tempPreviewUrl !== editorPreviewUrl) {
          safeRevokeObjectUrl(tempPreviewUrl);
        }
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    })();
  };

  const effectiveUserId = currentUser?.id
    ? String(currentUser.id)
    : contextUser?.id
    ? String(contextUser.id)
    : '';

  // 1. Check for Current User's Active Stories (<24h old where story.user_id === currentUser.id)
  const myActiveStories = React.useMemo(() => {
    if (!effectiveUserId) return [];
    const myId = effectiveUserId.trim().toLowerCase();

    const allRaw = [
      ...storyGroups.flatMap((g) => g.stories || []),
      ...(contextAllStories || []),
    ];

    const unexpired = filterRecentStories24h(allRaw);
    const seenIds = new Set<string>();
    return unexpired.filter((s: any) => {
      const sid = String(s?.id || '').trim();
      if (!sid || seenIds.has(sid)) return false;
      const uid = String(
        s.user_id || s.author_id || s.authorId || s.author?.id || s.user?.id || ''
      ).trim().toLowerCase();
      if (!uid || uid !== myId) return false;
      seenIds.add(sid);
      return true;
    });
  }, [effectiveUserId, storyGroups, contextAllStories]);

  // Filtered Story Groups: ONLY contains Current User + Followed Users (Zero strangers!)
  const filteredStoryGroups = React.useMemo(() => {
    const myId = effectiveUserId ? effectiveUserId.trim().toLowerCase() : '';
    const groups = [...storyGroups];

    // Check if currentUser's story group exists
    let myGroupIdx = groups.findIndex((g: any) => {
      const gUid = String(g.user_id || g.author_id || g.authorId || g.user?.id || g.id || '').trim().toLowerCase();
      return myId && gUid === myId;
    });

    // If currentUser has active stories but no group in storyGroups yet, construct group and unshift
    if (myGroupIdx === -1 && myId && myActiveStories.length > 0) {
      const myUsername = currentUser?.username || currentUser?.name || 'قصتك';
      const myAvatar = currentUser?.avatar_url || currentUser?.avatar || '';
      const constructedGroup = {
        id: myId,
        user_id: myId,
        username: myUsername,
        avatar: myAvatar,
        user: { id: myId, username: myUsername, avatar_url: myAvatar },
        hasUnseen: false,
        stories: myActiveStories,
      };
      groups.unshift(constructedGroup);
    } else if (myGroupIdx > 0) {
      // Ensure currentUser story group is pinned at index 0
      const [myGroup] = groups.splice(myGroupIdx, 1);
      groups.unshift(myGroup);
    }

    const seenGroupOwners = new Set<string>();
    const dedupedGroups = groups
      .map((storyGroup: any) => {
        const rawStories = Array.isArray(storyGroup?.stories) ? storyGroup.stories : [];
        const visibleGroupStories = rawStories.filter((st: any) =>
          isApprovedOrOwnedByUser(st, effectiveUserId || currentUser?.id, currentUser?.role)
        );
        return {
          ...storyGroup,
          stories: visibleGroupStories,
        };
      })
      .filter((storyGroup: any) => {
        const rawOwnerId = String(storyGroup.user_id || storyGroup.author_id || storyGroup.authorId || storyGroup.user?.id || storyGroup.id || '').trim();
        const ownerId = rawOwnerId.toLowerCase();
        if (!ownerId || seenGroupOwners.has(ownerId)) return false;

        // Hide other users' groups if all their stories are still pending moderation review
        if ((!myId || ownerId !== myId) && (!Array.isArray(storyGroup.stories) || storyGroup.stories.length === 0)) {
          return false;
        }

        // Always include current user's story
        if (myId && ownerId === myId) {
          seenGroupOwners.add(ownerId);
          return true;
        }

        // Exclude blocked users
        if (blockedUsers.map((b) => b.toLowerCase()).includes(ownerId)) return false;

        // Enforce strict private account visibility (only owner or accepted followers)
        const storyOwnerPrivate = Boolean(
          storyGroup?.is_private ??
            storyGroup?.user?.is_private ??
            contextProfilesMap?.[rawOwnerId]?.is_private ??
            getCachedProfile(rawOwnerId)?.is_private ??
            false
        );
        if (
          !canViewUserContent(
            { id: rawOwnerId, is_private: storyOwnerPrivate },
            effectiveUserId || currentUser?.id,
            contextFollowingIds
          )
        ) {
          return false;
        }

        // Guest Mode: allow all public (non-private) stories freely
        if (!myId) {
          if (!storyOwnerPrivate) {
            seenGroupOwners.add(ownerId);
            return true;
          }
          return false;
        }

        // Check if owner is followed (strictly accepted follows)
        let isFollowed = false;
        if (contextIsUserFollowing && (contextIsUserFollowing(rawOwnerId) || contextIsUserFollowing(ownerId))) {
          isFollowed = true;
        } else if (contextFollowingIds) {
          for (const fid of contextFollowingIds) {
            if (String(fid).trim().toLowerCase() === ownerId) {
              isFollowed = true;
              break;
            }
          }
        }
        if (!isFollowed && myId && !storyOwnerPrivate) {
          try {
            const localFollows: string[] = JSON.parse(
              localStorage.getItem(`eva_following_${myId}`) || '[]'
            );
            if (Array.isArray(localFollows)) {
              isFollowed = localFollows.some((fid) => String(fid).trim().toLowerCase() === ownerId);
            }
          } catch {}
        }

        if (isFollowed) {
          seenGroupOwners.add(ownerId);
        }
        return isFollowed;
      })
      .map((storyGroup: any) => {
        if (!Array.isArray(storyGroup.stories)) return storyGroup;
        const seenStoryIds = new Set<string>();
        const uniqueStories = storyGroup.stories.filter((st: any) => {
          const sid = String(st?.id || '').trim();
          if (!sid || seenStoryIds.has(sid)) return false;
          seenStoryIds.add(sid);
          return true;
        });
        return { ...storyGroup, stories: uniqueStories };
      });

    // 4-Tier Instagram-Style Smart Tray Sorting (driven by sortViewedStoryIds so order stays frozen while viewer is open):
    // Tier 1: Current user's own "قصتك" (always first)
    // Tier 2: Unmuted users with at least one active unseen story (< 24h), sorted by most recent story first
    // Tier 3: Unmuted users whose active stories (< 24h) have ALL been viewed, sorted by most recent story first (never hidden!)
    // Tier 4: Muted users, always at the very end (dimmed), sorted by most recent story first
    const ownGroups: any[] = [];
    const unseenGroups: any[] = [];
    const viewedGroups: any[] = [];
    const mutedGroups: any[] = [];

    dedupedGroups.forEach((storyGroup: any) => {
      const ownerId = String(
        storyGroup.user_id || storyGroup.author_id || storyGroup.authorId || storyGroup.user?.id || storyGroup.id || ''
      )
        .trim()
        .toLowerCase();
      const groupStories = Array.isArray(storyGroup.stories) ? storyGroup.stories : [];
      const hasUnseenStory =
        groupStories.length > 0
          ? groupStories.some((st: any) => !sortViewedStoryIds.has(String(st?.id || '').trim()))
          : storyGroup.hasUnseen !== false;
      const latestStoryTs = getLatestStoryTimestamp(groupStories);
      const enrichedGroup = {
        ...storyGroup,
        hasUnseen: hasUnseenStory,
        _latestStoryTs: latestStoryTs,
      };

      if (myId && ownerId === myId) {
        ownGroups.push(enrichedGroup);
      } else if (mutedStoryUserIds.has(ownerId)) {
        mutedGroups.push(enrichedGroup);
      } else if (hasUnseenStory) {
        unseenGroups.push(enrichedGroup);
      } else {
        viewedGroups.push(enrichedGroup);
      }
    });

    const sortByNewestStory = (a: any, b: any) => (b._latestStoryTs || 0) - (a._latestStoryTs || 0);
    unseenGroups.sort(sortByNewestStory);
    viewedGroups.sort(sortByNewestStory);
    mutedGroups.sort(sortByNewestStory);

    return [...ownGroups, ...unseenGroups, ...viewedGroups, ...mutedGroups];
  }, [
    storyGroups,
    effectiveUserId,
    myActiveStories,
    currentUser,
    blockedUsers,
    contextIsUserFollowing,
    contextFollowingIds,
    mutedStoryUserIds,
    sortViewedStoryIds,
  ]);

  const activeStoryGroup = filteredStoryGroups[activeStoryGroupIndex] || null;
  const activeStoryItem = activeStoryGroup?.stories?.[activeStoryIndex] || null;
  const [progress, setProgress] = useState(0);
  const feedProgressRef = useRef<number>(0);
  const feedStoryVideoRef = useRef<HTMLVideoElement | null>(null);
  const [replyText, setReplyText] = useState("");
  const [isSendingReply, setIsSendingReply] = useState(false);
  const [feedStoryViewers, setFeedStoryViewers] = useState<StoryViewerItem[]>([]);
  const [showFeedViewersSheet, setShowFeedViewersSheet] = useState<boolean>(false);
  const [showFeedOwnerOptionsSheet, setShowFeedOwnerOptionsSheet] = useState<boolean>(false);
  const [isStoryLongPressPaused, setIsStoryLongPressPaused] = useState<boolean>(false);
  const [isStoryInputFocused, setIsStoryInputFocused] = useState<boolean>(false);

  const feedLongPressTimerRef = useRef<number | null>(null);
  const feedLongPressOriginRef = useRef<{ x: number; y: number } | null>(null);
  const feedSuppressTapRef = useRef<boolean>(false);

  const clearFeedLongPressTimer = useCallback(() => {
    if (feedLongPressTimerRef.current !== null) {
      window.clearTimeout(feedLongPressTimerRef.current);
      feedLongPressTimerRef.current = null;
    }
  }, []);

  const handleFeedZonePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      clearFeedLongPressTimer();
      feedSuppressTapRef.current = false;
      feedLongPressOriginRef.current = { x: e.clientX, y: e.clientY };
      feedLongPressTimerRef.current = window.setTimeout(() => {
        feedSuppressTapRef.current = true;
        setIsStoryLongPressPaused(true);
      }, 180);
    },
    [clearFeedLongPressTimer]
  );

  const handleFeedZonePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!feedLongPressOriginRef.current) return;
      const dx = Math.abs(e.clientX - feedLongPressOriginRef.current.x);
      const dy = Math.abs(e.clientY - feedLongPressOriginRef.current.y);
      if (dx > 12 || dy > 12) {
        clearFeedLongPressTimer();
      }
    },
    [clearFeedLongPressTimer]
  );

  const handleFeedZonePointerEnd = useCallback(() => {
    clearFeedLongPressTimer();
    feedLongPressOriginRef.current = null;
    setIsStoryLongPressPaused(false);
  }, [clearFeedLongPressTimer]);

  useEffect(() => () => clearFeedLongPressTimer(), [clearFeedLongPressTimer]);

  useEffect(() => {
    if (!isStoryViewerOpen) {
      setShowFeedOwnerOptionsSheet(false);
      setShowFeedViewersSheet(false);
      setIsStoryLongPressPaused(false);
      setIsStoryInputFocused(false);
    }
  }, [isStoryViewerOpen]);

  // Sync storyGroups cleanly whenever contextAllStories adds or removes stories (e.g., via BottomNav MediaStudioModal)
  useEffect(() => {
    if (Array.isArray(contextAllStories) && contextAllStories.length > 0) {
      void fetchActiveStories();
    }
  }, [contextAllStories.length]);

  const userStories = activeStoryGroup?.stories || [];
  const activeUser = {
    avatar_url: getAvatarOrDefault(
      activeStoryItem?.user?.avatar_url ||
        activeStoryGroup?.user?.avatar_url ||
        activeStoryGroup?.avatar
    ),
    username: activeStoryItem?.user?.username || activeStoryGroup?.user?.username || activeStoryGroup?.username || '',
  };
  const activeStory = activeStoryItem
    ? {
        ...activeStoryItem,
        user_id: activeStoryItem.user_id ?? activeStoryGroup?.user_id ?? activeStoryGroup?.id,
        user: activeStoryItem.user || activeStoryGroup?.user || {
          id: activeStoryItem.user_id ?? activeStoryGroup?.user_id ?? activeStoryGroup?.id,
          username: activeStoryGroup?.username || '',
          avatar_url: getAvatarOrDefault(activeStoryGroup?.avatar),
        },
      }
    : null;

  const handleSendStoryReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser?.id) {
      setIsStoryViewerOpen(false);
      contextRequireAuth?.('سجّل دخولك للرد والتفاعل مع القصص');
      return;
    }
    const text = replyText.trim();
    const receiverId =
      activeStory?.user_id ||
      activeStory?.author_id ||
      activeStory?.authorId ||
      activeStoryGroup?.user_id ||
      activeStoryGroup?.id;
    if (!text || !receiverId || !activeStory) return;

    setIsSendingReply(true);
    setReplyText("");
    if (contextShowToast) contextShowToast("تم الإرسال", undefined, "success");

    try {
      if (contextSendMessage) {
        await contextSendMessage(receiverId, text, undefined, {
          message_type: 'story_reply',
          story_media_url: activeStory.media_url || activeStory.mediaUrl,
          story_id: activeStory.id,
        });
      } else if (supabase) {
        await supabase.from('eva_messages').insert({
          sender_id: currentUser.id,
          receiver_id: receiverId,
          content: text,
          text,
          is_read: false,
        });
      }
    } catch (err) {
      console.error("Reply Error:", err);
    } finally {
      setIsSendingReply(false);
    }
  };

  // 1. Silent View Tracking (marks viewed immediately in per-user cache + live state + Supabase without re-sorting mid-watch)
  useEffect(() => {
    if (!isStoryViewerOpen || !activeStoryItem) return;

    const storyId = String(activeStoryItem.id || '').trim();
    if (!storyId) return;

    const storyOwnerId = String(
      activeStoryItem.user_id ||
        activeStoryGroup?.user_id ||
        activeStoryItem.author_id ||
        activeStoryItem.authorId ||
        ''
    ).trim();
    const currentUserId = String(currentUser?.id || '').trim();

    markStoryViewedLocal(storyId, currentUserId);
    setViewedStoryIds((prev) => {
      if (prev.has(storyId)) return prev;
      const next = new Set(prev);
      next.add(storyId);
      return next;
    });

    if (
      supabase &&
      storyOwnerId &&
      currentUserId &&
      storyOwnerId !== currentUserId &&
      !storyId.startsWith('s-')
    ) {
      void supabase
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
        void supabase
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
  }, [isStoryViewerOpen, activeStoryGroupIndex, activeStoryIndex, activeStoryItem?.id, currentUser?.id]);

  // 2. Creator Data Fetching (For the Author viewing their own story)
  useEffect(() => {
    const storyId = String(activeStoryItem?.id || '');
    const storyOwnerId = String(activeStoryItem?.user_id || activeStoryGroup?.user_id || '');
    const isOwner = Boolean(currentUser?.id && storyOwnerId === String(currentUser.id));

    if (!isStoryViewerOpen || !isOwner || !storyId || !supabase) {
      setFeedStoryViewers([]);
      setShowFeedViewersSheet(false);
      return;
    }

    let isMounted = true;
    const fetchFeedCreatorViewers = async () => {
      try {
        let views: any[] = [];
        const { data: primaryViews, error: primaryErr } = await supabase
          .from('story_views')
          .select('viewer_id, viewed_at')
          .eq('story_id', storyId)
          .order('viewed_at', { ascending: false });

        if (!primaryErr && Array.isArray(primaryViews) && primaryViews.length > 0) {
          views = primaryViews;
        } else if (isValidUuid(storyId)) {
          const { data: fallbackViews } = await supabase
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
          setFeedStoryViewers([]);
          return;
        }

        const profilesMap = new Map<
          string,
          { username: string; displayName?: string; handle?: string; avatar: string }
        >();

        try {
          const { data: profs } = await supabase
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
          const { data: evaUsers } = await supabase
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

        contextUsers?.forEach((u: any) => {
          if (u.id) {
            const existing = profilesMap.get(String(u.id));
            const name = pickAuthenticName(existing?.username, u.display_name, u.username, u.name) || 'مستخدم';
            const displayName = pickAuthenticName(existing?.displayName, u.displayName, u.display_name, u.name) || '';
            const handle = pickAuthenticName(existing?.handle, u.handle) || '';
            const avatar = existing?.avatar || u.avatar || u.avatar_url || '';
            profilesMap.set(String(u.id), { username: name, displayName, handle, avatar });
          }
        });

        if (!isMounted) return;

        const mappedViewers: StoryViewerItem[] = views.map((v) => {
          const prof = profilesMap.get(String(v.viewer_id));
          const isMeViewer = Boolean(currentUser?.id && String(v.viewer_id) === String(currentUser.id));
          return {
            id: String(v.viewer_id),
            username: isMeViewer
              ? pickAuthenticName(currentUser?.display_name, currentUser?.username, prof?.username) || 'أنا'
              : pickAuthenticName(prof?.username, prof?.displayName, prof?.handle) || 'مستخدم',
            displayName: prof?.displayName,
            handle: prof?.handle,
            avatar: prof?.avatar || '',
            viewed_at: v.viewed_at || v.created_at || new Date().toISOString(),
          };
        });

        setFeedStoryViewers(mappedViewers);
      } catch (err) {
        // Silent error
      }
    };

    void fetchFeedCreatorViewers();

    return () => {
      isMounted = false;
    };
  }, [isStoryViewerOpen, activeStoryItem?.id, activeStoryItem?.user_id, activeStoryGroup?.user_id, currentUser?.id, contextUsers]);

  // 3. Delete Single Story Handler (Deletes strictly by story.id and preserves remaining stories in sequence)
  const handleDeleteOwnStory = async () => {
    if (!activeStoryItem?.id) return;
    const targetId = String(activeStoryItem.id);
    const remainingGroupStories = (activeStoryGroup?.stories || []).filter(
      (s: any) => String(s?.id) !== targetId
    );

    if (supabase) {
      await Promise.allSettled([
        supabase.from('stories').delete().eq('id', targetId),
        supabase.from('eva_stories').delete().eq('id', targetId),
      ]);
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

    setStoryGroups((prev) => {
      const next = prev
        .map((g: any) => ({
          ...g,
          stories: (g.stories || []).filter((s: any) => String(s?.id) !== targetId),
        }))
        .filter((g: any) => (g.stories || []).length > 0);
      cachedStoryGroups = next;
      try {
        sessionStorage.setItem('eva_session_story_groups', JSON.stringify(next));
      } catch {}
      return next;
    });

    try {
      window.dispatchEvent(new CustomEvent('eva_story_deleted', { detail: { id: targetId } }));
    } catch {}

    setShowFeedOwnerOptionsSheet(false);
    contextShowToast?.('تم حذف القصة بنجاح', undefined, 'info');

    if (remainingGroupStories.length > 0) {
      const nextIdx = Math.min(activeStoryIndex, remainingGroupStories.length - 1);
      feedProgressRef.current = 0;
      setProgress(0);
      setActiveStoryIndex(nextIdx);
    } else {
      setIsStoryViewerOpen(false);
    }

    void fetchActiveStories();
  };

  const handleNextStory = () => {
    if (!activeStoryGroup) {
      setIsStoryViewerOpen(false);
      return;
    }
    const groupStories = activeStoryGroup.stories || [];
    if (activeStoryIndex < groupStories.length - 1) {
      setActiveStoryIndex((prev) => prev + 1);
      return;
    }

    const sessionTier = storyViewerSessionTierRef.current;

    if (sessionTier === 'muted') {
      setIsStoryViewerOpen(false);
      return;
    }

    let nextEligibleIdx = -1;
    let nextStartStoryIdx = 0;

    for (let i = activeStoryGroupIndex + 1; i < filteredStoryGroups.length; i += 1) {
      const candidate = filteredStoryGroups[i];
      const candidateOwnerId = String(
        candidate?.user_id || candidate?.author_id || candidate?.authorId || candidate?.user?.id || candidate?.id || ''
      )
        .trim()
        .toLowerCase();

      if (candidateOwnerId && mutedStoryUserIds.has(candidateOwnerId)) {
        continue;
      }

      const candidateStories = Array.isArray(candidate?.stories) ? candidate.stories : [];
      if (sessionTier === 'unseen' || sessionTier === 'own') {
        const firstUnseen = candidateStories.findIndex(
          (st: any) => !viewedStoryIds.has(String(st?.id || '').trim())
        );
        if (firstUnseen !== -1) {
          nextEligibleIdx = i;
          nextStartStoryIdx = firstUnseen;
          break;
        }
      } else {
        nextEligibleIdx = i;
        nextStartStoryIdx = 0;
        break;
      }
    }

    if (nextEligibleIdx !== -1) {
      setActiveStoryGroupIndex(nextEligibleIdx);
      setActiveStoryIndex(nextStartStoryIdx);
    } else {
      setIsStoryViewerOpen(false);
    }
  };

  const handlePreviousStory = () => {
    if (activeStoryIndex > 0) {
      setActiveStoryIndex((prev) => prev - 1);
    } else if (activeStoryGroupIndex > 0) {
      const prevGroupIdx = activeStoryGroupIndex - 1;
      const prevGroupStories = filteredStoryGroups[prevGroupIdx]?.stories || [];
      setActiveStoryGroupIndex(prevGroupIdx);
      setActiveStoryIndex(Math.max(0, prevGroupStories.length - 1));
    } else {
      feedProgressRef.current = 0;
      setProgress(0);
    }
  };
  const handlePrevStory = handlePreviousStory;

  // Reset progress cleanly when switching story item
  useEffect(() => {
    feedProgressRef.current = 0;
    setProgress(0);
  }, [isStoryViewerOpen, activeStoryGroupIndex, activeStoryIndex, activeStoryItem?.id]);

  const isFeedStoryPaused =
    showFeedViewersSheet ||
    showFeedOwnerOptionsSheet ||
    isStoryLongPressPaused ||
    isStoryInputFocused;

  // Auto-advance image stories after 5 seconds & animate segmented progress bar (pauses/resumes smoothly for sheets, long-press, or reply focus)
  useEffect(() => {
    if (!isStoryViewerOpen || !activeStoryItem) {
      return;
    }

    if (isFeedStoryPaused) {
      if (activeStoryItem.is_video && feedStoryVideoRef.current) {
        feedStoryVideoRef.current.pause();
      }
      return;
    }

    if (activeStoryItem.is_video) {
      if (feedStoryVideoRef.current) {
        feedStoryVideoRef.current.play().catch(() => {});
      }
      return;
    }

    const totalDuration = 5000;
    const startPct = feedProgressRef.current >= 100 ? 0 : feedProgressRef.current;
    const remainingDuration = Math.max(50, totalDuration * (1 - startPct / 100));
    const startTime = Date.now();

    const progressInterval = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const pct = Math.min(100, startPct + (elapsed / totalDuration) * 100);
      feedProgressRef.current = pct;
      setProgress(pct);
    }, 50);

    const timer = setTimeout(() => {
      feedProgressRef.current = 0;
      handleNextStory();
    }, remainingDuration);

    return () => {
      clearInterval(progressInterval);
      clearTimeout(timer);
    };
  }, [
    isStoryViewerOpen,
    activeStoryGroupIndex,
    activeStoryIndex,
    activeStoryItem,
    isFeedStoryPaused,
    mutedStoryUserIds,
    viewedStoryIds,
  ]);

  // Initialize posts synchronously from in-memory / sessionStorage (`bisho_home_feed_cache_v1`) cache (0ms render on refresh)
  const [posts, setPosts] = useState<any[]>(() => {
    if (cachedFeedPosts.length > 0) return cachedFeedPosts;
    try {
      const raw =
        sessionStorage.getItem(HOME_FEED_CACHE_KEY) ||
        sessionStorage.getItem('eva_session_posts') ||
        localStorage.getItem('eva_persisted_posts') ||
        localStorage.getItem('eva_cached_posts');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const clean = parsed
            .filter((p: any) => p.status !== 'story' && !isPixabayOrExternalItem(p))
            .map((p: any) => mapRelationalPost(p));
          if (clean.length > 0) {
            cachedFeedPosts = clean;
            return clean;
          }
        }
      }
    } catch {}
    if (Array.isArray(contextPosts) && contextPosts.length > 0) {
      const mapped = contextPosts
        .filter((p: any) => p.status !== 'story' && !isPixabayOrExternalItem(p))
        .map((p: any) => mapRelationalPost(p));
      if (mapped.length > 0) {
        cachedFeedPosts = mapped;
        return mapped;
      }
    }
    return [];
  });

  // CRITICAL RULE: Only show loading skeletons on the very first load when the cache array is completely empty
  const [isLoading, setIsLoading] = useState<boolean>(() => {
    return posts.length === 0 && cachedFeedPosts.length === 0 && !hasFeedInitialized;
  });
  const [feedLoadError, setFeedLoadError] = useState<boolean>(false);
  const fetchIdRef = useRef<number>(0);
  const [hasMore, setHasMore] = useState<boolean>(() => cachedHasMore);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [pendingNewPosts, setPendingNewPosts] = useState<any[]>([]);
  const activePostsTableRef = useRef<'posts' | 'eva_posts'>(cachedActivePostsTable);
  const dbOffsetRef = useRef<number>(cachedDbOffset || posts.length);
  const isLoadingMoreRef = useRef<boolean>(false);
  const lastSilentCheckAtRef = useRef<number>(0);
  const postsRef = useRef<any[]>(posts);
  useEffect(() => {
    postsRef.current = posts;
  }, [posts]);

  // Restore exact scroll position & trigger throttled silent background check whenever returning to the Home Feed
  useEffect(() => {
    const isHomeVisible =
      contextActiveTab === 'feed' && !contextViewedProfileId && !contextActiveChatId;
    if (!isHomeVisible) return;

    const handoffReturnTop = feedVideoCoordinator.consumeFeedScrollTop();
    const targetScrollTop =
      handoffReturnTop !== null ? handoffReturnTop : savedFeedScrollTop;

    if (targetScrollTop > 0) {
      savedFeedScrollTop = targetScrollTop;
      const restoreScroll = () => {
        const el = feedScrollContainerRef.current;
        if (el && Math.abs(el.scrollTop - targetScrollTop) > 2) {
          el.scrollTop = targetScrollTop;
        }
      };
      restoreScroll();
      requestAnimationFrame(restoreScroll);
    }

    // Silent background check for fresh posts (never blanks feed or shifts scroll position)
    const now = Date.now();
    if (
      !hasFeedInitialized ||
      postsRef.current.length === 0 ||
      !supabase ||
      now - lastSilentCheckAtRef.current < 15000
    ) {
      return;
    }
    lastSilentCheckAtRef.current = now;

    let cancelled = false;
    const runSilentCheck = async () => {
      try {
        const table = activePostsTableRef.current;
        const { data, error } = await supabase
          .from(table)
          .select('*')
          .order('created_at', { ascending: false })
          .range(0, FEED_PAGE_SIZE - 1);

        if (cancelled || error || !Array.isArray(data) || data.length === 0) return;

        const existingIds = new Set(postsRef.current.map((p: any) => String(p.id)));
        const topPostTs = postsRef.current.reduce((maxTs: number, p: any) => {
          const ts = Date.parse(p?.created_at || p?.createdAt || '') || 0;
          return ts > maxTs ? ts : maxTs;
        }, 0);

        const freshRaw = data.filter((p: any) => {
          if (!p?.id || p.status === 'story' || isPixabayOrExternalItem(p)) return false;
          if (existingIds.has(String(p.id))) return false;
          const ts = Date.parse(p?.created_at || p?.createdAt || '') || 0;
          return topPostTs === 0 || ts > topPostTs;
        });

        if (freshRaw.length === 0 || cancelled) return;

        const mappedFresh = freshRaw.map((p: any) => mapRelationalPost(p));
        const hydratedFresh = await hydratePostsLikesMetadata(mappedFresh, currentUser?.id);
        if (!cancelled && hydratedFresh.length > 0) {
          setPendingNewPosts(hydratedFresh);
        }
      } catch {}
    };

    void runSilentCheck();
    return () => {
      cancelled = true;
    };
  }, [contextActiveTab, contextViewedProfileId, contextActiveChatId, currentUser?.id]);

  // Smooth scroll-to-top when user taps the already-active Home tab icon
  useEffect(() => {
    const handleScrollTop = () => {
      const el = feedScrollContainerRef.current;
      if (el) {
        el.scrollTo({ top: 0, behavior: 'smooth' });
      }
      if (pendingNewPosts.length > 0) {
        setPosts((prev) => {
          const existingIds = new Set(prev.map((p) => String(p.id)));
          const uniqueFresh = pendingNewPosts.filter((p) => !existingIds.has(String(p.id)));
          const next = [...uniqueFresh, ...prev];
          cachedFeedPosts = next;
          dbOffsetRef.current += uniqueFresh.length;
          cachedDbOffset = dbOffsetRef.current;
          return next;
        });
        setPendingNewPosts([]);
      }
    };
    window.addEventListener('bisho_home_scroll_top', handleScrollTop);
    return () => window.removeEventListener('bisho_home_scroll_top', handleScrollTop);
  }, [pendingNewPosts]);

  const handleApplyPendingNewPosts = useCallback(() => {
    if (pendingNewPosts.length === 0) return;
    setPosts((prev) => {
      const existingIds = new Set(prev.map((p) => String(p.id)));
      const uniqueFresh = pendingNewPosts.filter((p) => !existingIds.has(String(p.id)));
      const next = [...uniqueFresh, ...prev];
      cachedFeedPosts = next;
      dbOffsetRef.current += uniqueFresh.length;
      cachedDbOffset = dbOffsetRef.current;
      try {
        sessionStorage.setItem('eva_session_posts', JSON.stringify(next.slice(0, 40)));
      } catch {}
      return next;
    });
    setPendingNewPosts([]);
    feedScrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [pendingNewPosts]);

  // Helper: Hydrate userHasLiked, live likesCount, AND authentic author profiles from Supabase in parallel
  const hydratePostsLikesMetadata = async (items: any[], uid?: string | null) => {
    if (!supabase || !Array.isArray(items) || items.length === 0 || shouldSkipNetworkRequest('feed')) return items;
    const postIds = items.map((p) => String(p.id)).filter(Boolean);
    if (postIds.length === 0) return items;

    const authorIds = Array.from(
      new Set(
        items
          .map((p) => String(p.user_id || p.author_id || p.creator_id || p.authorId || p.user?.id || p.author?.id || '').trim())
          .filter(Boolean)
      )
    );

    const uuidAuthorIds = authorIds.filter((id) => isValidUuid(id));

    try {
      const [userLikesRes, allLikesRes, profilesRes, evaUsersRes] = await Promise.allSettled([
        uid
          ? supabase.from('eva_post_likes').select('post_id').eq('user_id', uid).in('post_id', postIds)
          : Promise.resolve({ data: null, error: null }),
        supabase.from('eva_post_likes').select('post_id').in('post_id', postIds).limit(5000),
        uuidAuthorIds.length > 0
          ? supabase.from('profiles').select('id, username, avatar_url, level, xp, points, is_private').in('id', uuidAuthorIds)
          : Promise.resolve({ data: null, error: null }),
        authorIds.length > 0
          ? supabase.from('eva_users').select('id, username, handle, avatar, avatar_url, level, xp').in('id', authorIds)
          : Promise.resolve({ data: null, error: null }),
      ]);

      const authorProfileLookup = new Map<string, any>();
      if (profilesRes.status === 'fulfilled' && Array.isArray(profilesRes.value?.data)) {
        profilesRes.value.data.forEach((p: any) => {
          if (!p?.id) return;
          const id = String(p.id);
          authorProfileLookup.set(id, { ...p, is_private: Boolean(p.is_private) });
        });
      }
      if (evaUsersRes.status === 'fulfilled' && Array.isArray(evaUsersRes.value?.data)) {
        evaUsersRes.value.data.forEach((u: any) => {
          if (!u?.id) return;
          const id = String(u.id);
          const existing = authorProfileLookup.get(id) || {};
          authorProfileLookup.set(id, {
            ...u,
            ...existing,
            username: pickAuthenticName(existing.username, u.username) || existing.username || u.username,
            display_name: pickAuthenticName(existing.display_name, u.display_name, existing.username, u.username),
            handle: pickAuthenticName(u.handle, existing.handle, existing.username, u.username),
            avatar_url: existing.avatar_url || u.avatar_url || u.avatar,
            avatar: existing.avatar_url || u.avatar || u.avatar_url,
            is_private:
              typeof existing.is_private === 'boolean'
                ? existing.is_private
                : Boolean(u.is_private),
          });
        });
      }
      authorProfileLookup.forEach((prof, id) => {
        const cleanName = pickAuthenticName(prof.display_name, prof.username, prof.handle);
        if (cleanName) {
          setCachedProfile(id, {
            username: pickAuthenticName(prof.username, prof.display_name) || cleanName,
            handle: prof.handle,
            avatar: prof.avatar_url || prof.avatar || '',
            avatar_url: prof.avatar_url || prof.avatar || '',
            level: prof.level,
            xp: prof.xp,
            points: prof.points,
            is_private: Boolean(prof.is_private),
          });
        }
      });

      const userLikedIds = new Set<string>();
      const hasUserLikesData =
        Boolean(uid) &&
        userLikesRes.status === 'fulfilled' &&
        !userLikesRes.value?.error &&
        Array.isArray(userLikesRes.value?.data);
      if (hasUserLikesData) {
        (userLikesRes as PromiseFulfilledResult<any>).value.data.forEach((row: any) => {
          if (row?.post_id) userLikedIds.add(String(row.post_id));
        });
      }

      const likesCountsMap = new Map<string, number>();
      const hasAllLikesData =
        allLikesRes.status === 'fulfilled' &&
        !allLikesRes.value?.error &&
        Array.isArray(allLikesRes.value?.data);
      if (hasAllLikesData) {
        (allLikesRes as PromiseFulfilledResult<any>).value.data.forEach((row: any) => {
          if (row?.post_id) {
            const pid = String(row.post_id);
            likesCountsMap.set(pid, (likesCountsMap.get(pid) || 0) + 1);
          }
        });
      }

      return items.map((post) => {
        const pid = String(post.id);
        const resolvedLikesCount = hasAllLikesData
          ? (likesCountsMap.get(pid) ?? 0)
          : (post.likesCount ?? post.likes_count ?? 0);
        const resolvedUserHasLiked = hasUserLikesData
          ? userLikedIds.has(pid)
          : Boolean(post.userHasLiked ?? post.user_has_liked ?? post.isLikedByMe);

        setCachedPostMetadata(pid, {
          likesCount: resolvedLikesCount,
          isLiked: resolvedUserHasLiked,
        });

        const postAuthorId = String(
          post.user_id || post.author_id || post.creator_id || post.authorId || post.user?.id || post.author?.id || ''
        ).trim();
        const dbProfile =
          authorProfileLookup.get(postAuthorId) ||
          contextProfilesMap?.[postAuthorId] ||
          getCachedProfile(postAuthorId);
        const resolvedAuthor = resolveRealAuthorName({
          item: post,
          profile: dbProfile,
          currentUser,
          sessionUser: contextSession?.user,
        });

        const resolvedAuthorPrivate = Boolean(
          dbProfile?.is_private ?? post.user?.is_private ?? post.author?.is_private ?? false
        );

        return {
          ...post,
          likesCount: resolvedLikesCount,
          likes_count: resolvedLikesCount,
          userHasLiked: resolvedUserHasLiked,
          user_has_liked: resolvedUserHasLiked,
          isLikedByMe: resolvedUserHasLiked,
          username: resolvedAuthor.displayName,
          user_avatar: resolvedAuthor.avatar || post.user_avatar,
          user: {
            ...(post.user || {}),
            id: resolvedAuthor.authorId || postAuthorId,
            username: resolvedAuthor.username,
            display_name: resolvedAuthor.displayName,
            handle: resolvedAuthor.handle,
            avatar_url: resolvedAuthor.avatar || post.user?.avatar_url || '',
            avatar: resolvedAuthor.avatar || post.user?.avatar || '',
            is_private: resolvedAuthorPrivate,
          },
          author: {
            ...(post.author || {}),
            id: resolvedAuthor.authorId || postAuthorId,
            username: resolvedAuthor.displayName,
            handle: resolvedAuthor.handle,
            avatar: resolvedAuthor.avatar || post.author?.avatar || '',
            avatar_url: resolvedAuthor.avatar || post.author?.avatar_url || '',
            is_private: resolvedAuthorPrivate,
          },
        };
      });
    } catch {
      return items;
    }
  };

  const queryFirstPostsPage = useCallback(async () => {
    let resolvedTable: 'posts' | 'eva_posts' = 'posts';
    let { data, error } = await supabase
      .from('posts')
      .select('*')
      .order('created_at', { ascending: false })
      .range(0, FEED_PAGE_SIZE - 1);

    if (error || !data || data.length === 0) {
      const fallbackRes = await supabase
        .from('eva_posts')
        .select('*')
        .order('created_at', { ascending: false })
        .range(0, FEED_PAGE_SIZE - 1);
      if (!fallbackRes.error && fallbackRes.data) {
        data = fallbackRes.data;
        error = null;
        resolvedTable = 'eva_posts';
      }
    }

    if (error) throw error;
    return { data: Array.isArray(data) ? data : [], resolvedTable };
  }, []);

  // Bulletproof Home Feed fetch: waits for authInitializing === false, monotonic fetchIdRef,
  // automatic 800ms retry on transient failure, never wipes existing posts, caches first page in sessionStorage.
  const fetchRealPosts = useCallback(
    async (isManualRetry = false) => {
      if (!isManualRetry && shouldSkipNetworkRequest('feed')) {
        if (postsRef.current.length > 0 || cachedFeedPosts.length > 0) {
          setIsLoading(false);
        }
        return;
      }

      const myFetchId = ++fetchIdRef.current;

      // Only show skeletons when we have zero posts currently visible (never wipe existing posts)
      if (postsRef.current.length === 0 && cachedFeedPosts.length === 0) {
        setIsLoading(true);
      } else if (isManualRetry && postsRef.current.length === 0) {
        setIsLoading(true);
      }
      setFeedLoadError(false);

      const runWithTimeout = async () => {
        return await Promise.race([
          queryFirstPostsPage(),
          new Promise<never>((_, reject) =>
            window.setTimeout(() => reject(new Error('FEED_FETCH_TIMEOUT')), 12000)
          ),
        ]);
      };

      try {
        try {
          ['eva_persisted_posts', 'eva_posts_cache', 'eva_cached_posts'].forEach((key) => {
            const raw = localStorage.getItem(key);
            if (raw && (raw.toLowerCase().includes('pixabay') || raw.toLowerCase().includes('graufilter'))) {
              localStorage.removeItem(key);
            }
          });
        } catch {}

        let result: { data: any[]; resolvedTable: 'posts' | 'eva_posts' };
        try {
          result = await runWithTimeout();
          markNetworkSuccess('feed');
        } catch (firstErr) {
          // If offline or network drop, back off immediately without spamming a second failed request
          if (isAppOffline() || isNetworkError(firstErr)) {
            markNetworkFailure(firstErr, 'feed');
            throw firstErr;
          }
          // Single retry after 1200ms only on non-offline transient DB blip
          await new Promise((resolve) => window.setTimeout(resolve, 1200));
          if (myFetchId !== fetchIdRef.current || isAppOffline()) return;
          result = await runWithTimeout();
          markNetworkSuccess('feed');
        }

        if (myFetchId !== fetchIdRef.current) return;

        const { data, resolvedTable } = result;
        activePostsTableRef.current = resolvedTable;
        cachedActivePostsTable = resolvedTable;
        dbOffsetRef.current = data.length;
        cachedDbOffset = data.length;
        const nextHasMore = data.length >= FEED_PAGE_SIZE;
        cachedHasMore = nextHasMore;
        setHasMore(nextHasMore);
        lastSilentCheckAtRef.current = Date.now();

        const pixabayIds = data
          .filter((p: any) => isPixabayOrExternalItem(p))
          .map((p: any) => p.id)
          .filter(Boolean);
        if (currentUser?.id && pixabayIds.length > 0) {
          void supabase.from('posts').delete().in('id', pixabayIds);
          void supabase.from('eva_posts').delete().in('id', pixabayIds);
        }

        const removedIds = await fetchRemovedPostIds(supabase);
        const cleanData = data
          .filter(
            (p: any) =>
              p.status !== 'story' &&
              !isPixabayOrExternalItem(p) &&
              !removedIds.has(String(p?.id || '').trim())
          )
          .map((p: any) => mapRelationalPost(p));

        const hydratedData = await hydratePostsLikesMetadata(cleanData, currentUser?.id);
        if (myFetchId !== fetchIdRef.current) return;

        const rankedData = rankAndInterleavePosts(hydratedData);

        hasFeedInitialized = true;
        setFeedLoadError(false);

        // Merge any recently published posts already in local state so an in-flight refresh can never erase a newly confirmed post
        const rankedIds = new Set(rankedData.map((p: any) => String(p?.id || '')));
        const preservedRecent = postsRef.current.filter((p: any) => {
          if (!p?.id || rankedIds.has(String(p.id))) return false;
          const ageMs = Date.now() - (Date.parse(p.created_at || p.createdAt || '') || 0);
          return ageMs >= 0 && ageMs < 5 * 60 * 1000;
        });
        const finalFeedPosts = [...preservedRecent, ...rankedData];

        // Swap seamlessly once fresh data arrives (never clear non-empty feed if DB returned empty glitch)
        if (finalFeedPosts.length > 0 || postsRef.current.length === 0) {
          cachedFeedPosts = finalFeedPosts;
          setPosts(finalFeedPosts);
          if (contextSetPosts) {
            contextSetPosts(finalFeedPosts);
          }
          if (finalFeedPosts.length > 0) {
            writeHomeFeedSessionCache(hydratedData);
            try {
              localStorage.setItem('eva_persisted_posts', JSON.stringify(hydratedData.slice(0, 40)));
            } catch {}
          }
        }
      } catch (err) {
        if (myFetchId !== fetchIdRef.current) return;
        if (isNetworkError(err) || isAppOffline()) {
          if (markNetworkFailure(err, 'feed')) {
            console.warn('[Feed] Home feed fetch paused (offline/cooldown)');
          }
        } else {
          console.error('Supabase fetch error in Home Feed:', err);
        }
        // Never wipe existing cached/visible posts on transient error
        if (postsRef.current.length === 0 && cachedFeedPosts.length === 0) {
          setFeedLoadError(true);
        }
      } finally {
        if (myFetchId === fetchIdRef.current) {
          setIsLoading(false);
        }
      }
    },
    [currentUser?.id, queryFirstPostsPage]
  );

  // Inside Home/Posts component: Stale-While-Revalidate (0ms cached render + silent background sync after auth ready)
  useEffect(() => {
    if (contextAuthInitializing) return;

    if (!hasFeedInitialized || cachedFeedPosts.length === 0 || postsRef.current.length === 0) {
      void fetchRealPosts(false);
    } else {
      setIsLoading(false);
    }

    const handleNewPost = (e: any) => {
      const created = e.detail;
      if (created && !isPixabayOrExternalItem(created)) {
        setPosts((prev) => {
          const next = [created, ...prev.filter((p) => String(p.id) !== String(created.id))];
          cachedFeedPosts = next;
          writeHomeFeedSessionCache(next);
          return next;
        });
      }
    };

    const handlePostDeleted = (e: any) => {
      const deletedId = e.detail?.postId || e.detail?.id;
      if (deletedId) {
        setPosts((prev) => {
          const next = prev.filter((p) => p.id !== deletedId);
          cachedFeedPosts = next;
          writeHomeFeedSessionCache(next);
          return next;
        });
      }
    };

    const handlePostLikeUpdated = (e: any) => {
      const { postId, isLiked, likesCount } = e.detail || {};
      if (!postId) return;
      setPosts((prev) => {
        const next = prev.map((p) =>
          String(p.id) === String(postId)
            ? {
                ...p,
                userHasLiked: Boolean(isLiked),
                user_has_liked: Boolean(isLiked),
                isLikedByMe: Boolean(isLiked),
                likesCount: typeof likesCount === 'number' ? likesCount : p.likesCount,
                likes_count: typeof likesCount === 'number' ? likesCount : p.likes_count,
              }
            : p
        );
        cachedFeedPosts = next;
        writeHomeFeedSessionCache(next);
        return next;
      });
    };

    const handleBlocksUpdated = (e: any) => {
      const blockedList: string[] = Array.isArray(e?.detail?.blockedIds)
        ? e.detail.blockedIds.map((id: any) => String(id))
        : [];
      if (blockedList.length === 0) return;
      const blockedSet = new Set(blockedList);
      setPosts((prev) => {
        const next = prev.filter((p) => {
          const authorId = String(p?.authorId || p?.user_id || p?.user?.id || '');
          return !authorId || !blockedSet.has(authorId);
        });
        cachedFeedPosts = next;
        return next;
      });
      setStoryGroups((prev) => {
        const next = prev.filter((g) => !blockedSet.has(String(g?.user_id || g?.id || '')));
        cachedStoryGroups = next;
        return next;
      });
    };

    window.addEventListener('eva_post_created', handleNewPost);
    window.addEventListener('eva_post_deleted', handlePostDeleted);
    window.addEventListener('eva_reel_deleted', handlePostDeleted);
    window.addEventListener('bisho_item_hidden', handlePostDeleted);
    window.addEventListener('eva_post_like_updated', handlePostLikeUpdated);
    window.addEventListener('bisho_blocks_updated', handleBlocksUpdated);

    return () => {
      window.removeEventListener('eva_post_created', handleNewPost);
      window.removeEventListener('eva_post_deleted', handlePostDeleted);
      window.removeEventListener('eva_reel_deleted', handlePostDeleted);
      window.removeEventListener('bisho_item_hidden', handlePostDeleted);
      window.removeEventListener('eva_post_like_updated', handlePostLikeUpdated);
      window.removeEventListener('bisho_blocks_updated', handleBlocksUpdated);
    };
  }, [contextAuthInitializing, fetchRealPosts]);

  const handleLoadMore = useCallback(async () => {
    if (isLoadingMoreRef.current || !hasMore || !supabase) return;
    isLoadingMoreRef.current = true;
    setIsLoadingMore(true);
    try {
      const offset = dbOffsetRef.current;
      const table = activePostsTableRef.current;
      const { data, error } = await supabase
        .from(table)
        .select('*')
        .order('created_at', { ascending: false })
        .range(offset, offset + FEED_PAGE_SIZE - 1);

      if (error || !data || data.length === 0) {
        setHasMore(false);
        cachedHasMore = false;
      } else {
        dbOffsetRef.current = offset + data.length;
        cachedDbOffset = dbOffsetRef.current;
        if (data.length < FEED_PAGE_SIZE) {
          setHasMore(false);
          cachedHasMore = false;
        }
        const filteredData = data.filter(
          (p: any) => p.status !== 'story' && !isPixabayOrExternalItem(p)
        );
        const mappedMore = filteredData.map((p: any) => mapRelationalPost(p));
        const morePosts = await hydratePostsLikesMetadata(mappedMore, currentUser?.id);
        setPosts((prev) => {
          const existingIds = new Set(prev.map((p) => String(p.id)));
          const combined = [
            ...prev,
            ...morePosts.filter((p) => !existingIds.has(String(p.id))),
          ];
          cachedFeedPosts = combined;
          return combined;
        });
      }
    } catch (err) {
      console.warn('Pagination load notice:', err);
    } finally {
      isLoadingMoreRef.current = false;
      setIsLoadingMore(false);
    }
  }, [hasMore, currentUser?.id]);

  const feedTriggerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = feedTriggerRef.current;
    if (!el || !hasMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void handleLoadMore();
        }
      },
      {
        root: feedScrollContainerRef.current,
        rootMargin: '260px 0px',
        threshold: 0.01,
      }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, handleLoadMore]);

  // Post Metadata Prefetch Intersection Observer (Lookahead ~600px to pre-warm media & metadata with 0ms perceived latency)
  const postElementsMapRef = useRef<Map<Element, any>>(new Map());
  const prefetchedPostIdsRef = useRef<Set<string>>(new Set());
  const postPrefetchObserverRef = useRef<IntersectionObserver | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !('IntersectionObserver' in window)) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const targetEl = entry.target;
            const post = postElementsMapRef.current.get(targetEl);
            if (post?.id) {
              const pid = String(post.id);
              if (!prefetchedPostIdsRef.current.has(pid)) {
                prefetchedPostIdsRef.current.add(pid);
                void prefetchPostMetadata(post, currentUser?.id);
              }
              // Unobserve immediately after triggering to eliminate redundant checks
              observer.unobserve(targetEl);
              postElementsMapRef.current.delete(targetEl);
            }
          }
        });
      },
      {
        root: null, // Viewport
        rootMargin: '600px 0px 600px 0px', // Pre-fetch 600px before post enters viewport
        threshold: 0.01,
      }
    );

    postPrefetchObserverRef.current = observer;

    // Observe any elements registered prior to effect initialization
    postElementsMapRef.current.forEach((_, element) => {
      observer.observe(element);
    });

    return () => {
      observer.disconnect();
      postPrefetchObserverRef.current = null;
    };
  }, [currentUser?.id]);

  const registerPostElement = useCallback((el: HTMLElement | null, post: any) => {
    if (!el || !post?.id) return;
    const pid = String(post.id);
    if (prefetchedPostIdsRef.current.has(pid)) return;

    postElementsMapRef.current.set(el, post);
    if (postPrefetchObserverRef.current) {
      postPrefetchObserverRef.current.observe(el);
    }
  }, []);

  const myStoryGroupIndex = currentUser
    ? storyGroups.findIndex((g) => getStoriesForUser(currentUser, g.stories || []).length > 0)
    : -1;

  const visiblePosts = useMemo(() => {
    const seenPostIds = new Set<string>();
    return posts.filter((post: any) => {
      const pid = String(post?.id || '').trim();
      if (!pid || seenPostIds.has(pid) || isPostLocallyRemoved(pid) || isItemHiddenInSession(pid)) {
        return false;
      }
      const authorId = String(
        post.user_id || post.author_id || post.authorId || post.user?.id || post.author?.id || ''
      ).trim();
      if (isPixabayOrExternalItem(post) || blockedUsers.includes(authorId)) {
        return false;
      }
      if (!isApprovedOrOwnedByUser(post, currentUser?.id, currentUser?.role)) {
        return false;
      }
      const authorIsPrivate = Boolean(
        post.user?.is_private ??
          post.author?.is_private ??
          contextProfilesMap?.[authorId]?.is_private ??
          getCachedProfile(authorId)?.is_private ??
          false
      );
      if (
        !canViewUserContent(
          { id: authorId, is_private: authorIsPrivate },
          currentUser?.id,
          contextFollowingIds
        )
      ) {
        return false;
      }
      seenPostIds.add(pid);
      return true;
    });
  }, [posts, blockedUsers, currentUser?.id, currentUser?.role, contextFollowingIds, contextProfilesMap]);

  const handleDeletePost = useCallback((deletedId: string) => {
    setPosts((prev) => {
      const updated = prev.filter((p) => p.id !== deletedId);
      cachedFeedPosts = updated;
      try {
        localStorage.setItem('eva_cached_posts', JSON.stringify(updated));
        localStorage.setItem('eva_persisted_posts', JSON.stringify(updated));
      } catch {}
      return updated;
    });
  }, []);

  useEffect(() => {
    const el = feedScrollContainerRef.current;
    if (!el) return;
    const onFeedScroll = () => {
      if (el.offsetParent !== null) {
        savedFeedScrollTop = el.scrollTop;
      }
    };
    el.addEventListener('scroll', onFeedScroll, { passive: true });
    return () => {
      el.removeEventListener('scroll', onFeedScroll);
    };
  }, []);

  return (
    <div
      id="eva-feed-scroll-container"
      ref={feedScrollContainerRef}
      dir="rtl"
      className="w-full h-[100dvh] overflow-y-auto scroll-container pt-16 pb-20 px-0 font-sans select-none bg-white dark:bg-[#000000] transition-colors duration-200"
    >
      <input
        type="file"
        accept="image/*,video/*"
        className="hidden"
        ref={fileInputRef}
        onChange={handleFileSelect}
      />

      <StoryEditorOverlay
        isOpen={isEditorOpen}
        file={editorFile}
        previewUrl={editorPreviewUrl}
        currentUserAvatar={currentUser?.avatar_url || currentUser?.avatar}
        isUploading={isUploadingStory}
        isCheckingModeration={isCheckingStoryModeration}
        moderationProgress={storyModerationProgress}
        isMediaRejected={isStoryMediaRejected}
        onReplaceMedia={handleReplaceStoryMedia}
        onClose={() => {
          storyModAbortRef.current?.abort();
          storyModAbortRef.current = null;
          storyPublishInFlightRef.current = false;
          setIsStoryMediaRejected(false);
          clearRejectionToast();
          setIsCheckingStoryModeration(false);
          setStoryModerationProgress(0);
          setIsEditorOpen(false);
          setEditorFile(null);
          setEditorPreviewUrl(null);
          setEditorTexts([]);
          setIsTyping(false);
          setDraggingId(null);
          storyTransformRef.current = { ...DEFAULT_STORY_TRANSFORM };
          if (fileInputRef.current) fileInputRef.current.value = '';
        }}
        onPublish={handleFinalStoryUpload}
      />

      <ModerationRejectionToastPortal
        toast={rejectionToast}
        onDismiss={clearRejectionToast}
      />

      {/* Sleek Non-Blocking "New Posts" Floating Pill (Silent background check on Home return) */}
      {pendingNewPosts.length > 0 && (
        <div className="sticky top-2 z-30 flex justify-center pointer-events-none px-4 -mb-10">
          <button
            type="button"
            onClick={handleApplyPendingNewPosts}
            className="pointer-events-auto min-h-[40px] px-4 py-1.5 rounded-full bg-white/92 dark:bg-[#141222]/92 backdrop-blur-xl border border-purple-200/80 dark:border-fuchsia-500/35 shadow-[0_8px_24px_rgba(124,58,237,0.22)] text-[#09090B] dark:text-white text-[12.5px] font-bold flex items-center gap-2 active:scale-[0.97] transition-transform duration-150 ease-out animate-entrance cursor-pointer"
          >
            <span className="w-2 h-2 rounded-full bg-gradient-to-tr from-[#7C3AED] to-[#F472B6]" />
            <span>منشورات جديدة ({pendingNewPosts.length.toLocaleString('ar-EG')}) ↑</span>
          </button>
        </div>
      )}

      {/* Sleek Modern Stories Tray */}
      <div
        dir="rtl"
        className="px-3.5 py-3 flex items-center gap-3.5 overflow-x-auto horizontal-carousel no-scrollbar border-b border-zinc-200/70 dark:border-white/[0.06] bg-white dark:bg-[#000000] scroll-smooth transition-colors duration-200"
      >
        {/* CURRENT USER STORY ITEM ("إضافة قصة" / "قصتك") */}
        {(() => {
          const myFilteredIdx = filteredStoryGroups.findIndex((g: any) => {
            const ownerId = String(g.user_id || g.user?.id || g.id || '').trim().toLowerCase();
            return effectiveUserId && ownerId === effectiveUserId.toLowerCase();
          });
          const hasMyStory = myFilteredIdx !== -1 || Boolean(contextHasActiveStory);

          return (
            <div
              className="flex flex-col items-center cursor-pointer group flex-shrink-0"
              onClick={() => {
                if (!currentUser?.id) {
                  contextRequireAuth?.('سجّل دخولك لإضافة قصة جديدة');
                  return;
                }
                if (hasMyStory && myFilteredIdx !== -1) {
                  storyViewerSessionTierRef.current = 'own';
                  setActiveStoryGroupIndex(myFilteredIdx);
                  setActiveStoryIndex(0);
                  setIsStoryViewerOpen(true);
                } else if (!isUploadingStory) {
                  openFeedStoryCreator();
                }
              }}
            >
              {/* Avatar & Ring */}
              <div
                className={`relative w-[66px] h-[66px] rounded-full transition-transform duration-200 group-active:scale-95 ${
                  hasMyStory || isUploadingStory
                    ? STORY_RING_UNSEEN_CLASS
                    : 'p-[2px] bg-zinc-200 dark:bg-white/[0.1]'
                }`}
              >
                <div className={`w-full h-full rounded-full ${STORY_RING_CUTOUT_CLASS}`}>
                  <img
                    src={getAvatarOrDefault(currentUser?.avatar_url || currentUser?.avatar)}
                    alt="قصتك"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      if (e.currentTarget.src !== DEFAULT_USER_AVATAR_SVG) {
                        e.currentTarget.src = DEFAULT_USER_AVATAR_SVG;
                      }
                    }}
                    className="w-full h-full rounded-full object-cover"
                  />
                </div>

                {/* Always keep clickable + badge even when active stories exist so user can post multiple stories */}
                {!isUploadingStory && (
                  <button
                    type="button"
                    aria-label="إضافة قصة جديدة"
                    title="إضافة قصة جديدة"
                    onClick={(e) => {
                      e.stopPropagation();
                      openFeedStoryCreator();
                    }}
                    className="absolute bottom-0 right-0 z-20 w-[22px] h-[22px] rounded-full bg-gradient-to-tr from-[#7C3AED] to-[#E879F9] border-2 border-white dark:border-black text-white flex items-center justify-center shadow-[0_2px_10px_rgba(168,85,247,0.5)] cursor-pointer hover:scale-110 active:scale-95 transition-transform"
                  >
                    <PlusIcon className="w-3 h-3 text-white stroke-[2.8]" />
                  </button>
                )}

                {isUploadingStory && (
                  <div className="absolute inset-0 bg-black/50 rounded-full flex items-center justify-center backdrop-blur-[1px]">
                    <Loader2 className="w-5 h-5 text-fuchsia-300 animate-spin" />
                  </div>
                )}
              </div>

              <span
                className={`text-[11.5px] mt-1.5 max-w-[68px] truncate text-center ${
                  isUploadingStory
                    ? 'text-fuchsia-600 dark:text-fuchsia-400 font-medium animate-pulse'
                    : 'text-zinc-600 dark:text-zinc-400'
                }`}
              >
                {isUploadingStory ? 'جاري الرفع...' : hasMyStory ? 'قصتك' : 'إضافة قصة'}
              </span>
              {myActiveStories.some((st: any) => isPendingReviewItem(st)) && (
                <PendingReviewBadge compact className="mt-0.5" />
              )}
            </div>
          );
        })()}

        {/* OTHER USERS' STORIES */}
        {filteredStoryGroups
          .filter((storyGroup: any) => {
            const rawOwnerId = String(storyGroup.user_id || storyGroup.user?.id || storyGroup.id || '').trim();
            const ownerId = rawOwnerId.toLowerCase();
            return !effectiveUserId || ownerId !== effectiveUserId.toLowerCase();
          })
          .map((story: any) => {
            const index = filteredStoryGroups.findIndex((s) => s.id === story.id);
            const rawOwnerId = String(
              story.user_id || story.author_id || story.authorId || story.user?.id || story.id || ''
            ).trim();
            const isMuted = isStoryUserMuted(rawOwnerId);
            const groupStories = Array.isArray(story.stories) ? story.stories : [];
            const activeRingViewedSet = isStoryViewerOpen ? sortViewedStoryIds : viewedStoryIds;
            const isViewed =
              groupStories.length > 0
                ? groupStories.every((st: any) => activeRingViewedSet.has(String(st?.id || '').trim()))
                : story.hasUnseen === false;
            const storyLabel = String(story.user?.username || story.username || '')
              .replace(/^@+/, '')
              .trim();
            const avatarSrc = getAvatarOrDefault(
              story.user?.avatar_url || story.avatar,
              storyLabel,
              String(story.user_id || story.id)
            );
            const matchedProfile =
              contextProfilesMap?.[rawOwnerId] ||
              contextUsers.find((u: any) => String(u?.id || '').trim() === rawOwnerId);
            const resolvedDisplayName = String(
              matchedProfile?.full_name ||
                matchedProfile?.name ||
                story.user?.full_name ||
                story.user?.name ||
                storyLabel ||
                'مستخدم'
            ).trim();
            const resolvedHandle = String(
              matchedProfile?.username || matchedProfile?.handle || storyLabel
            )
              .replace(/^@+/, '')
              .trim();

            return (
              <OtherUserStoryAvatar
                key={story.id}
                story={story}
                storyLabel={storyLabel}
                avatarSrc={avatarSrc}
                isViewed={isViewed}
                isMuted={isMuted}
                onOpen={() => {
                  const targetIdx = index !== -1 ? index : 0;
                  if (isMuted) {
                    storyViewerSessionTierRef.current = 'muted';
                    setActiveStoryGroupIndex(targetIdx);
                    setActiveStoryIndex(0);
                  } else if (!isViewed) {
                    // Start directly at the first unseen story for Tier 2 users with mixed watched/new stories
                    const firstUnseenIdx = groupStories.findIndex(
                      (st: any) => !viewedStoryIds.has(String(st?.id || '').trim())
                    );
                    storyViewerSessionTierRef.current = 'unseen';
                    setActiveStoryGroupIndex(targetIdx);
                    setActiveStoryIndex(firstUnseenIdx !== -1 ? firstUnseenIdx : 0);
                  } else {
                    // Tier 3 fully viewed user: always rewatch cleanly from the first story
                    storyViewerSessionTierRef.current = 'viewed';
                    setActiveStoryGroupIndex(targetIdx);
                    setActiveStoryIndex(0);
                  }
                  setIsStoryViewerOpen(true);
                }}
                onLongPress={() => {
                  if (!rawOwnerId) return;
                  setStoryActionTarget({
                    userId: rawOwnerId,
                    displayName: resolvedDisplayName,
                    username: resolvedHandle,
                    avatar: avatarSrc,
                  });
                }}
              />
            );
          })}

        <StoryAvatarActionSheet
          target={storyActionTarget}
          isMuted={isStoryUserMuted(storyActionTarget?.userId)}
          onClose={() => setStoryActionTarget(null)}
          registerBackHandler={contextRegisterBackHandler}
          onVisitProfile={(target) => {
            setStoryActionTarget(null);
            if (contextOpenProfile) {
              contextOpenProfile(target.userId);
            } else if (contextPushNavigation) {
              contextPushNavigation({
                tab: 'profile',
                activeChatUserId: null,
                activeChatUser: null,
                viewingProfileId: target.userId,
                viewingProfileUser: null,
              });
            } else if (onNavigateProfile) {
              onNavigateProfile(target.userId);
            }
          }}
          onToggleMute={(target) => {
            const nowMuted = toggleMuteStoryUser(target.userId);
            const label = target.displayName || target.username || 'المستخدم';
            if (contextShowToast) {
              contextShowToast(
                nowMuted ? `تم كتم قصص ${label}` : `تم إلغاء كتم قصص ${label}`,
                undefined,
                nowMuted ? 'info' : 'success'
              );
            }
            setStoryActionTarget(null);
          }}
        />

        {storyGroups.length === 0 && !hasFeedInitialized && (
          <>
            {[...Array(4)].map((_, i) => (
              <div key={i} className="flex flex-col items-center flex-shrink-0 animate-pulse">
                <div className="w-[66px] h-[66px] rounded-full bg-zinc-200/80 dark:bg-white/[0.05] p-[2px] border border-zinc-200 dark:border-white/[0.06]">
                  <div className="w-full h-full rounded-full bg-zinc-100 dark:bg-white/[0.04]" />
                </div>
                <div className="w-12 h-2.5 bg-zinc-200/80 dark:bg-white/[0.05] rounded-full mt-2" />
              </div>
            ))}
          </>
        )}
      </div>

      {/* Full-Screen Instagram-style Story Viewer Modal */}
      {isStoryViewerOpen && activeStoryGroup && activeStory && createPortal(
        <div
          dir="rtl"
          className="fixed inset-0 z-[9999] bg-black flex flex-col select-none animate-story-pop animate-[story-pop_150ms_ease-out_forwards]"
        >
          {/* Top Header (Segmented Progress + Clean Username + Frosted X) */}
          <div
            className={`absolute top-0 left-0 w-full pt-[max(0.85rem,env(safe-area-inset-top))] pb-12 px-4 bg-gradient-to-b from-black/75 via-black/35 to-transparent z-20 flex flex-col gap-3 transition-opacity duration-200 ${
              isStoryLongPressPaused ? 'opacity-0 pointer-events-none' : 'opacity-100'
            }`}
          >
            {/* Segmented Progress Bar */}
            <div className="flex gap-1 w-full">
              {userStories.map((story: any, idx: number) => (
                <div key={story.id || idx} className="h-[2.5px] flex-1 bg-white/30 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-white transition-all duration-75 ease-linear"
                    style={{
                      width: idx < activeStoryIndex ? '100%' : idx === activeStoryIndex ? `${progress}%` : '0%',
                    }}
                  />
                </div>
              ))}
            </div>

            {/* User Info & Frosted Close Button */}
            <div className="flex items-center justify-between gap-2">
              {(() => {
                const targetProfileId = String(
                  activeStory?.author_id ||
                    (activeStory as any)?.creator_id ||
                    activeStory?.user_id ||
                    activeStory?.authorId ||
                    activeStory?.author?.id ||
                    activeStory?.user?.id ||
                    activeStoryGroup?.user_id ||
                    activeStoryGroup?.id ||
                    ''
                ).trim();
                const matchedStoryProfile =
                  (targetProfileId ? contextProfilesMap?.[targetProfileId] : null) ||
                  (targetProfileId ? contextUsers.find((u: any) => String(u?.id || '') === targetProfileId) : null) ||
                  (targetProfileId ? getCachedProfile(targetProfileId) : null);
                const resolvedStoryAuthor = resolveRealAuthorName({
                  item: {
                    ...activeUser,
                    ...activeStory,
                    user_id: targetProfileId,
                  },
                  profile: matchedStoryProfile,
                  currentUser,
                  sessionUser: contextSession?.user,
                });
                const cleanUsername = String(
                  matchedStoryProfile?.username ||
                    resolvedStoryAuthor.username ||
                    resolvedStoryAuthor.displayName ||
                    'مستخدم'
                )
                  .replace(/^@+/, '')
                  .trim();
                const storyAvatarSrc = getAvatarOrDefault(
                  resolvedStoryAuthor.avatar || activeStory.user?.avatar_url || activeUser.avatar_url,
                  cleanUsername,
                  targetProfileId
                );

                return (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsStoryViewerOpen(false);
                      if (resolvedStoryAuthor.isMe && contextSetActiveTab) {
                        contextSetActiveTab('profile');
                      } else if (
                        contextOpenProfile &&
                        targetProfileId &&
                        targetProfileId !== 'undefined' &&
                        targetProfileId !== 'null'
                      ) {
                        contextOpenProfile(targetProfileId);
                      }
                    }}
                    className="relative z-40 flex items-center gap-2.5 px-1.5 py-1 -mx-1.5 rounded-full cursor-pointer pointer-events-auto hover:bg-white/10 active:scale-[0.97] transition-all text-start min-w-0"
                    title={`عرض ملف ${cleanUsername}`}
                  >
                    <img
                      src={storyAvatarSrc}
                      onError={(e) => {
                        if (e.currentTarget.src !== DEFAULT_USER_AVATAR_SVG) {
                          e.currentTarget.src = DEFAULT_USER_AVATAR_SVG;
                        }
                      }}
                      className="w-8 h-8 rounded-full object-cover ring-1 ring-white/25 shrink-0"
                      alt={cleanUsername}
                    />
                    <span
                      dir="ltr"
                      className="font-sans font-semibold text-[13.5px] text-white tracking-tight truncate max-w-[175px]"
                    >
                      {cleanUsername}
                    </span>
                    <span className="text-white/60 text-[11px] shrink-0">
                      {(() => {
                        const createdTime = new Date(activeStory.created_at || Date.now()).getTime();
                        const diffSec = Math.max(0, Math.floor((Date.now() - createdTime) / 1000));
                        if (diffSec < 60) return 'الآن';
                        const diffMin = Math.floor(diffSec / 60);
                        if (diffMin < 60) return `منذ ${diffMin} د`;
                        const diffHours = Math.floor(diffMin / 60);
                        return `منذ ${diffHours} س`;
                      })()}
                    </span>
                  </button>
                );
              })()}

              {/* Minimal Frosted Close Button */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsStoryViewerOpen(false);
                }}
                aria-label="إغلاق القصة"
                className="w-9 h-9 rounded-full bg-black/40 hover:bg-black/60 backdrop-blur-md border border-white/15 text-white flex items-center justify-center active:scale-90 transition-all cursor-pointer z-30 shrink-0"
              >
                <XMarkIcon className="w-[18px] h-[18px]" />
              </button>
            </div>
          </div>

          {/* Background Immersive Media */}
          {(() => {
            const activeEdits = extractStoryEdits(activeStory);
            const activeFilterStyle =
              activeEdits.filterCss && activeEdits.filterCss !== 'none'
                ? { filter: activeEdits.filterCss }
                : undefined;
            return (
              <div className="absolute inset-0 w-full h-full bg-black flex items-center justify-center overflow-hidden z-0">
                {activeStory.is_video ? (
                  <video
                    ref={feedStoryVideoRef}
                    key={activeStory.id || activeStory.media_url || 'story-vid'}
                    src={activeStory.media_url || ''}
                    autoPlay
                    playsInline
                    onEnded={handleNextStory}
                    onTimeUpdate={(e) => {
                      const vid = e.currentTarget;
                      if (vid.duration) {
                        const pct = Math.min(100, (vid.currentTime / vid.duration) * 100);
                        feedProgressRef.current = pct;
                        setProgress(pct);
                      }
                    }}
                    style={activeFilterStyle}
                    className="w-full h-full object-contain pointer-events-none"
                  />
                ) : (
                  <img
                    src={activeStory.media_url || ''}
                    decoding="async"
                    loading="eager"
                    style={activeFilterStyle}
                    className="w-full h-full object-contain pointer-events-none"
                    alt="story"
                  />
                )}

                {/* RTL-Aware Touch Navigation Zones + Long-Press Pause:
                    Physical Left = Next Story (w-2/3), Physical Right = Previous Story (w-1/3) */}
                <div
                  className="absolute inset-y-0 left-0 w-2/3 z-10 cursor-pointer touch-none"
                  onPointerDown={handleFeedZonePointerDown}
                  onPointerMove={handleFeedZonePointerMove}
                  onPointerUp={handleFeedZonePointerEnd}
                  onPointerCancel={handleFeedZonePointerEnd}
                  onClick={() => {
                    if (feedSuppressTapRef.current) {
                      feedSuppressTapRef.current = false;
                      return;
                    }
                    handleNextStory();
                  }}
                />
                <div
                  className="absolute inset-y-0 right-0 w-1/3 z-10 cursor-pointer touch-none"
                  onPointerDown={handleFeedZonePointerDown}
                  onPointerMove={handleFeedZonePointerMove}
                  onPointerUp={handleFeedZonePointerEnd}
                  onPointerCancel={handleFeedZonePointerEnd}
                  onClick={() => {
                    if (feedSuppressTapRef.current) {
                      feedSuppressTapRef.current = false;
                      return;
                    }
                    handlePrevStory();
                  }}
                />

                {/* Published Story Overlays (Text, Stickers & Clickable @Mentions) */}
                {activeEdits.overlays.length > 0 && (
                  <StoryViewerOverlays
                    overlays={activeEdits.overlays}
                    onMentionClick={(mentionedUserId) => {
                      setIsStoryViewerOpen(false);
                      if (contextOpenProfile && mentionedUserId) {
                        contextOpenProfile(mentionedUserId);
                      }
                    }}
                  />
                )}
              </div>
            );
          })()}

          {/* Bottom Footer Overlay */}
          <div
            className={`absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent z-20 transition-opacity duration-200 ${
              isStoryLongPressPaused ? 'opacity-0 pointer-events-none' : 'opacity-100'
            }`}
          >
            {String(activeStory.user_id) !== String(currentUser?.id) ? (
              <div className="pb-[max(1.1rem,env(safe-area-inset-bottom))] px-4 pt-3 flex items-center gap-3">
                <form
                  onSubmit={handleSendStoryReply}
                  className="flex-1 flex items-center gap-2 relative z-30"
                >
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    onFocus={() => setIsStoryInputFocused(true)}
                    onBlur={() => setIsStoryInputFocused(false)}
                    placeholder="إرسال رسالة..."
                    className="w-full bg-black/30 backdrop-blur-md border border-white/30 rounded-full h-11 px-4 text-sm text-white outline-none placeholder-white/75 focus:border-white transition-colors"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!currentUser?.id) {
                        setIsStoryViewerOpen(false);
                        contextRequireAuth?.('سجّل دخولك للرد والتفاعل مع القصص');
                      }
                    }}
                  />
                  {replyText.trim() && (
                    <button
                      type="submit"
                      disabled={isSendingReply}
                      className="p-2.5 rounded-full bg-purple-600 hover:bg-purple-500 text-white transition-all cursor-pointer shrink-0"
                      title="إرسال"
                    >
                      <PaperAirplaneIcon className="w-4 h-4 rtl:rotate-180" />
                    </button>
                  )}
                </form>
                <button
                  type="button"
                  className="p-2 text-white hover:text-red-500 transition-colors cursor-pointer active:scale-90 z-30"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!currentUser?.id) {
                      setIsStoryViewerOpen(false);
                      contextRequireAuth?.('سجّل دخولك للتفاعل مع القصص');
                      return;
                    }
                    contextShowToast?.('تم الإعجاب بالقصة', undefined, 'info');
                  }}
                  title="إعجاب"
                >
                  <HeartIcon className="w-6 h-6" />
                </button>
                <button
                  type="button"
                  className="p-2 text-white hover:text-purple-400 transition-colors cursor-pointer active:scale-90 z-30"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!currentUser?.id) {
                      setIsStoryViewerOpen(false);
                      contextRequireAuth?.('سجّل دخولك لمشاركة القصص');
                      return;
                    }
                    contextShowToast?.('تمت مشاركة القصة!', undefined, 'info');
                  }}
                  title="مشاركة"
                >
                  <PaperAirplaneIcon className="w-6 h-6 rtl:rotate-180" />
                </button>
              </div>
            ) : (
              <StoryOwnerFooterBar
                viewers={feedStoryViewers}
                onOpenViewers={() => setShowFeedViewersSheet(true)}
                onAddStory={() => {
                  setIsStoryViewerOpen(false);
                  openFeedStoryCreator();
                }}
                onOpenOptions={() => setShowFeedOwnerOptionsSheet(true)}
              />
            )}
          </div>

          {/* Owner Options & Delete Confirmation Bottom Sheet */}
          {String(activeStory.user_id) === String(currentUser?.id) && (
            <StoryOwnerOptionsSheet
              isOpen={showFeedOwnerOptionsSheet}
              onClose={() => setShowFeedOwnerOptionsSheet(false)}
              onAddNewStory={() => {
                setIsStoryViewerOpen(false);
                openFeedStoryCreator();
              }}
              onConfirmDelete={handleDeleteOwnStory}
            />
          )}

          {/* вιѕнσ OLED Glass Viewers Bottom Sheet for Feed Story Viewer */}
          {String(activeStory.user_id) === String(currentUser?.id) && (
            <StoryViewersSheet
              isOpen={showFeedViewersSheet}
              viewers={feedStoryViewers}
              onClose={() => setShowFeedViewersSheet(false)}
              onSelectViewer={(viewer) => {
                setShowFeedViewersSheet(false);
                setIsStoryViewerOpen(false);
                if (viewer.id) {
                  if (onNavigateProfile) {
                    onNavigateProfile(viewer.id);
                  } else if (contextOpenProfile) {
                    contextOpenProfile(viewer.id);
                  }
                }
              }}
              onQuickMessage={(viewer) => {
                setShowFeedViewersSheet(false);
                setIsStoryViewerOpen(false);
                const matchedUser = contextUsers?.find((u: any) => String(u.id) === String(viewer.id));
                if (contextOpenChatWithUser && viewer.id) {
                  contextOpenChatWithUser(
                    matchedUser || {
                      id: viewer.id,
                      username: viewer.username,
                      avatar: viewer.avatar,
                    }
                  );
                } else if (viewer.id) {
                  if (onNavigateProfile) {
                    onNavigateProfile(viewer.id);
                  } else if (contextOpenProfile) {
                    contextOpenProfile(viewer.id);
                  }
                }
              }}
            />
          )}
        </div>,
        document.body
      )}

      {/* INSTAGRAM-STYLE BACKGROUND UPLOAD BAR */}
      {uploadStatus.isUploading && (
        <div className="w-full px-4 py-2 bg-[#F4F4F8] dark:bg-zinc-950 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-3 w-full">
            <div className="w-8 h-8 rounded bg-white dark:bg-zinc-800 border border-zinc-200/80 dark:border-transparent flex items-center justify-center overflow-hidden">
              {/* Show a tiny icon based on type */}
              {uploadStatus.type === 'reel' ? '🎥' : '🖼️'}
            </div>
            <div className="flex-1">
              <div className="text-xs text-[#09090B] dark:text-zinc-300 font-bold mb-1">جاري النشر...</div>
              <div className="w-full h-1 bg-zinc-200 dark:bg-zinc-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] transition-all duration-300 ease-out"
                  style={{ width: `${uploadStatus.progress}%` }}
                ></div>
              </div>
            </div>
          </div>
        </div>
      )}

      <FloatingUploadBar className="sticky top-0 z-50" />

      {isLoading ? (
        <div className="w-full flex flex-col">
          <SkeletonPost />
          <SkeletonPost />
        </div>
      ) : posts.length === 0 && feedLoadError ? (
        <div className="w-full px-4 mt-12">
          <div className="w-full max-w-sm mx-auto bg-[#F6F6F9] dark:bg-[#0b0b0f] border border-zinc-200/80 dark:border-white/[0.07] rounded-[24px] p-6 flex flex-col items-center justify-center text-center">
            <div className="w-12 h-12 rounded-2xl bg-purple-100 dark:bg-fuchsia-500/10 border border-purple-200 dark:border-fuchsia-500/20 flex items-center justify-center mb-3.5">
              <RefreshCw className="w-5 h-5 text-purple-600 dark:text-fuchsia-400" />
            </div>
            <h3 className="text-[15px] font-semibold text-[#09090B] dark:text-white mb-2">
              تعذر تحميل المنشورات — إعادة المحاولة
            </h3>
            <p className="text-[12.5px] text-zinc-500 dark:text-zinc-400 leading-relaxed mb-5 max-w-[240px]">
              تحقق من اتصال الإنترنت ثم أعد المحاولة لتحديث آخر المنشورات
            </p>
            <button
              type="button"
              onClick={() => void fetchRealPosts(true)}
              className="h-10 px-6 rounded-full bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white font-semibold text-[13px] flex items-center gap-2 shadow-[0_0_18px_rgba(192,38,211,0.35)] active:scale-95 transition-all cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>إعادة المحاولة</span>
            </button>
          </div>
        </div>
      ) : posts.length === 0 ? (
        <div className="w-full px-4 mt-12">
          <div className="w-full max-w-sm mx-auto bg-[#F6F6F9] dark:bg-[#0b0b0f] border border-zinc-200/80 dark:border-white/[0.07] rounded-[24px] p-6 flex flex-col items-center justify-center text-center">
            <div className="w-12 h-12 rounded-2xl bg-purple-100 dark:bg-fuchsia-500/10 border border-purple-200 dark:border-fuchsia-500/20 flex items-center justify-center mb-3.5">
              <MessageSquarePlus className="w-6 h-6 text-purple-600 dark:text-fuchsia-400" />
            </div>
            <h3 className="text-[15px] font-semibold text-[#09090B] dark:text-white mb-1.5">
              لا توجد منشورات بعد
            </h3>
            <p className="text-[12.5px] text-zinc-500 dark:text-zinc-400 leading-relaxed mb-5 max-w-[240px]">
              كن أول من يشارك لحظاته وأفكاره في مجتمع вιѕнσ
            </p>
            {handleOpenCreate && (
              <button
                type="button"
                onClick={handleOpenCreate}
                className="h-10 px-6 rounded-full bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white font-semibold text-[13px] flex items-center gap-2 shadow-[0_0_18px_rgba(192,38,211,0.35)] active:scale-95 transition-all cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>إنشاء منشور جديد</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="w-full flex flex-col bg-white dark:bg-[#000000]">
          {visiblePosts.map((post, index) => (
            <div
              key={post.id}
              data-post-id={post.id}
              ref={(el) => registerPostElement(el, post)}
              className="w-full"
            >
              <PostCard
                post={post}
                currentUser={currentUser}
                priority={index < 2}
                onNavigateProfile={onNavigateProfile}
                onOpenComments={onOpenComments}
                onOpenShare={onOpenShare}
                onDeletePost={handleDeletePost}
              />
            </div>
          ))}

          {hasMore && (
            <div
              ref={feedTriggerRef}
              className="w-full py-5 flex justify-center items-center min-h-[44px]"
            >
              {isLoadingMore ? (
                <div className="flex items-center gap-2 text-[12px] text-zinc-500 dark:text-zinc-400 font-medium">
                  <Loader2 className="w-4 h-4 animate-spin text-purple-600 dark:text-fuchsia-400" />
                  <span>جاري تحميل المزيد...</span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleLoadMore()}
                  className="min-h-[40px] px-5 rounded-full bg-[#F4F4F8] hover:bg-zinc-200/80 dark:bg-white/[0.06] dark:hover:bg-white/[0.11] border border-zinc-200 dark:border-white/[0.08] text-[#09090B] dark:text-zinc-200 font-medium text-[12.5px] flex items-center gap-2 active:scale-[0.97] transition-transform duration-150 ease-out cursor-pointer"
                >
                  <span>تحميل المزيد</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const FeedScreen = Feed;
export default Feed;
