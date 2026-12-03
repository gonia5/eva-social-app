import React, { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from 'react';
import confetti from 'canvas-confetti';
import {
  EvaUser,
  EvaPost,
  EvaStory,
  StoryOverlay,
  EvaComment,
  EvaNotification,
  EvaReport,
  EvaAuditLog,
  EvaChatMessage,
  EvaReel,
  SupabaseConfig,
  ToastMessage,
  AppTab,
  PostCategory,
  UserRole,
} from '../types';
import {
  getStoredConfig,
  saveStoredConfig,
  getStoredCurrentUserId,
  setStoredCurrentUserId,
  getStoredSessionUser,
  saveStoredSessionUser,
  clearStoredSessionUser,
  getPersistedAuthSessionUserId,
  purgeStaleUserCachesForSession,
  hasPersistedSupabaseSession,
  getStoredUserLikes,
  saveStoredUserLikes,
  getStoredUserLikedReels,
  saveStoredUserLikedReels,
  getLikedReelsFromStorage,
  saveLikedReelsToStorage,
  getStoredLocalNotifications,
  saveStoredLocalNotifications,
  loadAllLocalData,
  saveAllLocalData,
  resetLocalDataToDefault,
  getSupabaseClient,
  supabase,
  isValidUuid,
  filterRecentStories24h,
  getStoriesForUser,
} from '../lib/supabase';
import { ensureProfile, ensureProfileRowIfMissing } from '../lib/profileSync';
import { persistPostToSupabase } from '../lib/postPersistence';
import { markThemePromptPendingForNewUser } from '../lib/themePrompt';
import {
  isAppOffline,
  isNetworkError,
  isSchemaMissingError,
  isTableUnsupported,
  markNetworkFailure,
  markNetworkSuccess,
  recordSupabaseSchemaError,
  runDebouncedSync,
  safeResilientUpdate,
  shouldSkipNetworkRequest,
  stripKnownUnsupportedColumns,
} from '../lib/supabaseResilience';
import {
  canDeleteContent,
  isFounderOrAdminUser,
  isStrictContentOwner,
  isStrictMessageOwner,
  permanentlyDeletePost,
  permanentlyDeleteMessage,
} from '../lib/permanentDelete';
import { uploadImageToCloudinary, uploadVideoToCloudinary, ensureCloudinaryUrl, stripBase64Url } from '../services/cloudinaryService';
import { moderateImage, notifyImageModerationBlocked } from '../lib/imageModeration';
import { moderateMediaBeforeUpload, ModerationStatus } from '../lib/mediaModeration';
import {
  StoryOverlayItem,
  encodeStoryCaptionWithMeta,
  extractStoryEdits,
  cacheStoryEditsLocally,
  toLegacyStoryOverlays,
} from '../utils/storyEdits';
import { normalizeUser, normalizePost, normalizeReport, normalizeAuditLog, normalizeMessage, normalizeReel, normalizeNotification, isPixabayOrExternalItem } from '../lib/normalize';
import { playNotificationSound } from '../lib/notificationAudio';
import { notifyFollowersOfNewStory } from '../services/notificationService';
import { getLevelInfo } from '../lib/feedAlgorithm';
import { isNotificationPayload, cleanCorruptedChatStorage } from '../lib/chatUtils';
import {
  isProfanityError,
  containsProfanity,
} from '../lib/profanityFilter';
import { safeProfilePath, safeChatPath } from '../lib/urlUtils';
import {
  withActionLock,
  sanitizeTextInput,
  TEXT_LIMITS,
  validateMediaFile,
  canModifyContent,
  isUserAdmin,
} from '../lib/security';
import { getCachedProfile, setCachedProfile } from '../lib/profileCache';
import {
  FollowRelationStatus,
  getFollowRelationship,
  createFollowRelationship,
  removeFollowRelationship,
  autoAcceptAllPendingRequests,
} from '../lib/privacy';
import {
  getLocalSavedReels,
  setLocalSavedReels,
  loadDualStorageReels,
  bulletproofUploadAndInsertReel,
  syncReelToCloudSilently,
  ensureValidReelUrl,
  savePermanentReel,
  getPermanentReels,
  mergePermanentReels,
  DEFAULT_SAFE_REEL_VIDEO,
} from '../services/reelsStorage';

// Synchronous 0ms Local Storage & Session Storage Cache Helpers
const getCached = <T,>(key: string, fallback: T): T => {
  try {
    const sessRaw = sessionStorage.getItem(key);
    if (sessRaw) return JSON.parse(sessRaw);
  } catch {}
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

const setCached = <T,>(key: string, data: T) => {
  try {
    sessionStorage.setItem(key, JSON.stringify(data));
  } catch {}
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch (err) {
    console.warn(`Cache write notice [${key}]:`, err);
  }
};

export interface CachedProfileSnapshot {
  user?: EvaUser;
  posts?: EvaPost[];
  reels?: EvaReel[];
  followersCount?: number;
  followingCount?: number;
  isFollowing?: boolean;
  updatedAt?: number;
}

export type NavSnapshot = {
  tab: AppTab;
  activeChatUserId?: string | null;
  activeChatUser?: EvaUser | null;
  viewingProfileId?: string | null;
  viewingProfileUser?: EvaUser | null;
};

interface EvaContextType {
  // Navigation & UI State
  theme: 'light' | 'dark';
  setTheme: (theme: 'light' | 'dark') => void;
  toggleTheme: () => void;
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  isDevLabOpen: boolean;
  devLabInitialTab: 'diagnostics' | 'simulation' | 'logs';
  openDevLab: (tab?: unknown) => void;
  closeDevLab: () => void;
  navStack: NavSnapshot[];
  navDirection: 'tab' | 'push' | 'pop';
  pushNavigation: (nextView: NavSnapshot) => void;
  goBack: (options?: { fromPopState?: boolean }) => boolean;
  clearNavStack: () => void;
  registerBackHandler: (handler: () => boolean) => () => void;
  lang: 'ar' | 'en';
  toggleLanguage: () => void;
  toasts: ToastMessage[];
  showToast: (
    title: string,
    description?: string,
    type?: 'success' | 'error' | 'info' | 'warning',
    options?: { actionLabel?: string; onClick?: () => void; avatarUrl?: string }
  ) => void;
  dismissToast: (id: string) => void;
  liveNotification: EvaNotification | null;
  dismissLiveNotification: () => void;

  // Modals
  isCreateHubOpen: boolean;
  setIsCreateHubOpen: (open: boolean) => void;
  isCreatePostOpen: boolean;
  setIsCreatePostOpen: (open: boolean) => void;
  isStoryCreatorOpen: boolean;
  setIsStoryCreatorOpen: (open: boolean) => void;
  isUploadReelOpen: boolean;
  setIsUploadReelOpen: (open: boolean) => void;
  isSupabaseModalOpen: boolean;
  setIsSupabaseModalOpen: (open: boolean) => void;
  isAdminConsoleOpen: boolean;
  setIsAdminConsoleOpen: (open: boolean) => void;
  isAuthModalOpen: boolean;
  setIsAuthModalOpen: (open: boolean) => void;
  authPromptMessage: string | null;
  setAuthPromptMessage: (message: string | null) => void;
  isGuest: boolean;
  requireAuth: (actionLabel?: string) => boolean;
  isCompletingSignUp: boolean;
  setIsCompletingSignUp: (active: boolean) => void;
  activeStory: EvaStory | null;
  setActiveStory: (story: EvaStory | null) => void;
  activeCommentsPost: EvaPost | null;
  setActiveCommentsPost: (post: EvaPost | null) => void;
  isReelCommentsOpen: boolean;
  setIsReelCommentsOpen: (open: boolean) => void;
  isAnyCommentsOpen: boolean;
  activeReportTarget: { type: 'post' | 'user'; id: string; name: string } | null;
  setActiveReportTarget: (target: { type: 'post' | 'user'; id: string; name: string } | null) => void;
  activeShareTarget: { type: 'post' | 'reel'; id: string; authorUsername?: string; content?: string } | null;
  setActiveShareTarget: (target: { type: 'post' | 'reel'; id: string; authorUsername?: string; content?: string } | null) => void;
  sharePostToUser: (receiverId: string, target?: { type: 'post' | 'reel'; id: string; authorUsername?: string; content?: string }) => Promise<void>;

  // Data & Global In-Memory / Session Cache
  currentUser: EvaUser | null;
  users: EvaUser[];
  setUsers: React.Dispatch<React.SetStateAction<EvaUser[]>>;
  profilesMap: Record<string, EvaUser>;
  setProfilesMap: React.Dispatch<React.SetStateAction<Record<string, EvaUser>>>;
  conversations: any[];
  setConversations: React.Dispatch<React.SetStateAction<any[]>>;
  profileCacheRef: React.MutableRefObject<Record<string, CachedProfileSnapshot>>;
  messagesCacheRef: React.MutableRefObject<Record<string, any[]>>;
  posts: EvaPost[];
  setPosts: React.Dispatch<React.SetStateAction<EvaPost[]>>;
  stories: EvaStory[];
  allStories: any[];
  hasActiveStory: boolean;
  setHasActiveStory: React.Dispatch<React.SetStateAction<boolean>>;
  addOptimisticStory: (tempStory: any) => void;
  confirmOptimisticStory: (tempId: string, realStory?: any) => void;
  rollbackOptimisticStory: (tempId?: string, errorMessage?: string) => void;
  refreshAllStories: () => Promise<void>;
  getStoriesForUser: (targetUser: any, storiesList?: any[]) => any[];
  comments: EvaComment[];
  notifications: EvaNotification[];
  reports: EvaReport[];
  auditLogs: EvaAuditLog[];
  chatMessages: EvaChatMessage[];
  setChatMessages: React.Dispatch<React.SetStateAction<EvaChatMessage[]>>;
  messages: any[];
  unreadNotificationsCount: number;
  reels: EvaReel[];
  setReels: React.Dispatch<React.SetStateAction<EvaReel[]>>;
  activeChatId: string | null;
  setActiveChatId: (id: string | null) => void;
  activeChatUser: EvaUser | null;
  setActiveChatUser: (user: EvaUser | null) => void;
  openChatWithUser: (user: EvaUser | null | undefined) => void;
  viewedProfileId: string | null;
  setViewedProfileId: (id: string | null) => void;
  viewedProfileUser: EvaUser | null;
  setViewedProfileUser: (user: EvaUser | null) => void;
  openUserProfile: (userOrId: EvaUser | string) => void;
  previousTab: AppTab;
  supabaseConfig: SupabaseConfig;
  authInitializing: boolean;
  isLoading: boolean;
  isAuthLoading: boolean;
  isLoggingOut: boolean;
  isProfileLoaded: boolean;
  user: EvaUser | null;
  session: any | null;
  refreshUserProfile: () => Promise<EvaUser | null>;
  resetToHomeView: (options?: { replaceUrl?: boolean; scrollTop?: boolean }) => void;
  closeAllModalsAndOverlays: () => void;
  selectedReelId: string | null;
  setSelectedReelId: (id: string | null) => void;
  activeReelIdToOpen: string | null;
  setActiveReelIdToOpen: (id: string | null) => void;
  openCommentsOnReelLoad: boolean;
  setOpenCommentsOnReelLoad: (open: boolean) => void;
  selectedPostId: string | null;
  setSelectedPostId: (id: string | null) => void;
  isFollowsListOpen: boolean;
  setIsFollowsListOpen: (open: boolean) => void;
  followsListConfig: { userId: string; username: string; initialTab: 'followers' | 'following' } | null;
  setFollowsListConfig: (config: { userId: string; username: string; initialTab: 'followers' | 'following' } | null) => void;
  openFollowsList: (userId: string, username: string, tab: 'followers' | 'following') => void;

  // User Actions (Optimistic 0ms Delay)
  setCurrentUser: React.Dispatch<React.SetStateAction<EvaUser | null>>;
  setCurrentUserId: React.Dispatch<React.SetStateAction<string>>;
  login: (handleOrEmail: string) => boolean;
  register: (username: string, handle: string, bio: string, avatarUrl?: string, customId?: string, customEmail?: string) => Promise<boolean>;
  logout: () => Promise<void>;
  switchUser: (userId: string) => void;
  updateProfile: (data: Partial<EvaUser>) => Promise<void>;
  createPost: (
    content: string,
    mediaUrlOrFile?: any,
    mediaType?: 'image' | 'video' | 'none',
    category?: PostCategory,
    tags?: string[],
    moderationMeta?: { status?: ModerationStatus; reason?: string }
  ) => Promise<any>;
  toggleLikePost: (postId: string) => Promise<void>;
  toggleLike: (targetId: string, type: 'post' | 'reel') => Promise<void>;
  isLikedByMe: (targetId: string) => boolean;
  toggleBookmarkPost: (postId: string) => void;
  addComment: (targetId: string, content: string, type?: 'post' | 'reel') => Promise<any>;
  deleteComment: (commentId: string, targetId?: string, type?: 'post' | 'reel') => Promise<void>;
  getCommentsForTarget: (targetId: string) => any[];
  addStory: (
    mediaUrl: string,
    caption?: string,
    overlays?: StoryOverlay[],
    optimisticId?: string,
    filterCss?: string,
    moderationMeta?: { status?: ModerationStatus; reason?: string }
  ) => Promise<void>;
  toggleLikeReel: (reelId: string, forceLike?: boolean) => Promise<void>;
  addReelComment: (reelId: string, content: string) => Promise<void>;
  createReel: (arg1: any, arg2?: any, musicTitle?: string) => Promise<any>;
  publishReel: (arg1: any, arg2?: any, musicTitle?: string) => Promise<any>;
  sendMessage: (
    receiverId: string,
    content: string,
    mediaUrl?: string,
    extraData?: { message_type?: string; story_media_url?: string; story_id?: string }
  ) => Promise<void>;
  getConversation: (partnerId: string) => any[];
  getConversationMessages?: (partnerId: string) => any[];
  refreshAllData: () => Promise<void>;
  followingIds: Set<string>;
  pendingFollowingIds: Set<string>;
  isUserFollowing: (userId: string) => boolean;
  isFollowing?: (userId: string) => boolean;
  getFollowStatus: (userId: string) => FollowRelationStatus;
  toggleFollowUser: (targetUserId: string) => Promise<boolean>;
  toggleFollow?: (userId: string) => Promise<boolean>;
  checkFollowStatus: (targetUserId: string) => Promise<boolean>;
  sendNotification: (params: {
    recipientId: string;
    actionType: 'like_post' | 'like_reel' | 'comment_post' | 'comment_reel' | 'follow' | string;
    message: string;
    title?: string;
    targetId?: string;
    targetType?: 'post' | 'reel';
  }) => Promise<void>;
  markNotificationAsRead: (id: string) => void;
  markNotificationsAsRead: () => void;
  fetchNotifications: () => Promise<void>;
  sendChatMessage: (receiverId: string, text: string, mediaUrl?: string) => Promise<void>;
  markChatAsRead: (partnerId: string) => void;
  editChatMessage: (messageId: string, newText: string) => Promise<boolean>;
  deleteChatMessage: (messageId: string) => Promise<boolean>;
  toggleMuteUser: (userId: string) => Promise<boolean>;
  isUserMuted: (userId: string) => boolean;
  togglePinChat: (partnerId: string) => void;
  isChatPinned: (partnerId: string) => boolean;
  toggleBlockUser: (userId: string) => Promise<boolean>;
  blockUser: (userId: string) => Promise<boolean>;
  unblockUser: (userId: string) => Promise<boolean>;
  isUserBlocked: (userId: string) => boolean;
  isBlockedByMe: (userId: string) => boolean;
  hasBlockedMe: (userId: string) => boolean;
  blockedByMeIds: Set<string>;
  blockedMeIds: Set<string>;
  blockedUsers: string[];
  setBlockedUsers: React.Dispatch<React.SetStateAction<string[]>>;
  onlineUserIds: string[];
  updateOnlineStatusPreference: (enabled: boolean) => Promise<void>;
  updatePrivateAccountPreference: (nextPrivate: boolean) => Promise<boolean>;
  isUserOnline: (userOrId: EvaUser | string) => boolean;
  getUserPresenceText: (userOrId: EvaUser | string) => { isOnline: boolean; text: string };
  submitReport: (targetType: 'post' | 'user' | 'comment', targetId: string, targetName: string, category: string, reason: string) => Promise<void>;

  // Moderation & Admin (Direct & Fast)
  deletePost: (postId: string, reason?: string) => Promise<void>;
  editPost: (postId: string, newContent: string) => Promise<boolean>;
  banUser: (userId: string, reason: string, duration?: '24h' | '7d' | '30d' | 'permanent') => Promise<void>;
  unbanUser: (userId: string) => Promise<void>;
  updateUserXp: (userId: string, xpChange: number, reason?: string) => Promise<void>;
  updateUserRole: (userId: string, role: UserRole) => Promise<void>;
  resolveReport: (reportId: string, action: 'delete_post' | 'ban_user' | 'dismiss', note: string) => Promise<void>;

  // Supabase Config
  saveConfig: (url: string, anonKey: string, mode: 'live' | 'sandbox') => Promise<boolean>;
  refreshData: () => Promise<void>;
  resetToDemo: () => void;
}

const EvaContext = createContext<EvaContextType | undefined>(undefined);

export const EvaProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [supabaseConfig, setSupabaseConfig] = useState<SupabaseConfig>(getStoredConfig);
  // Global Theme Management
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const savedTheme = localStorage.getItem('theme') || localStorage.getItem('eva-theme');
      if (savedTheme === 'light' || savedTheme === 'dark') {
        return savedTheme;
      }
    } catch {}
    return 'dark';
  });

  useEffect(() => {
    const root = document.documentElement;
    const body = document.body;
    if (theme === 'dark') {
      root.classList.add('dark');
      root.classList.remove('light');
      body.classList.add('dark');
      body.classList.remove('light');
    } else {
      root.classList.remove('dark');
      root.classList.add('light');
      body.classList.remove('dark');
      body.classList.add('light');
    }
    root.setAttribute('data-theme', theme);
    body.setAttribute('data-theme', theme);
    root.style.colorScheme = theme;
    try {
      localStorage.setItem('theme', theme);
      localStorage.setItem('eva-theme', theme);
    } catch {}
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const [activeTab, setActiveTab] = useState<AppTab>('feed');
  const [lang, setLang] = useState<'ar' | 'en'>('ar');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  // Instant 0ms synchronous profile hydration strictly bound to persisted session.user.id
  const [initialHydratedUser] = useState<EvaUser | null>(() => {
    const persistedUid = getPersistedAuthSessionUserId();
    if (!persistedUid && !hasPersistedSupabaseSession()) return null;
    if (persistedUid) {
      purgeStaleUserCachesForSession(persistedUid);
      return getStoredSessionUser(persistedUid);
    }
    return getStoredSessionUser();
  });
  const [isLoading, setIsLoading] = useState<boolean>(() => !Boolean(initialHydratedUser));
  const [isProfileLoaded, setIsProfileLoaded] = useState<boolean>(() => Boolean(initialHydratedUser));
  const [session, setSession] = useState<any | null>(null);

  // Modals state
  const [isCreateHubOpen, setIsCreateHubOpenState] = useState(false);
  const [isCreatePostOpen, setIsCreatePostOpenState] = useState(false);
  const [isStoryCreatorOpen, setIsStoryCreatorOpenState] = useState(false);
  const [isUploadReelOpen, setIsUploadReelOpenState] = useState(false);
  const [isSupabaseModalOpen, setIsSupabaseModalOpen] = useState(false);
  const [isAdminConsoleOpen, setIsAdminConsoleOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpenState] = useState(false);
  const [authPromptMessage, setAuthPromptMessage] = useState<string | null>(null);
  const [isCompletingSignUp, setIsCompletingSignUpState] = useState(false);
  const isCompletingSignUpRef = useRef(false);
  const setIsCompletingSignUp = useCallback((active: boolean) => {
    isCompletingSignUpRef.current = active;
    setIsCompletingSignUpState(active);
  }, []);
  const [activeStory, setActiveStory] = useState<EvaStory | null>(null);
  const [activeCommentsPost, setActiveCommentsPost] = useState<EvaPost | null>(null);
  const [isReelCommentsOpen, setIsReelCommentsOpen] = useState(false);
  const [activeReportTarget, setActiveReportTargetState] = useState<{ type: 'post' | 'user'; id: string; name: string } | null>(null);
  const [activeShareTarget, setActiveShareTarget] = useState<{ type: 'post' | 'reel'; id: string; authorUsername?: string; content?: string } | null>(null);

  const setIsAuthModalOpen = useCallback((open: boolean) => {
    setIsAuthModalOpenState(open);
    if (!open) {
      setAuthPromptMessage(null);
    }
  }, []);

  const isAnyCommentsOpen = Boolean(activeCommentsPost !== null || isReelCommentsOpen);

  // Core Data: Instant synchronous initialization from local cache (0ms delay, no blank screen)
  const [initialCache] = useState(() => loadAllLocalData());
  const [users, setUsers] = useState<EvaUser[]>(() => {
    const cached = initialCache.users;
    const saved = getStoredSessionUser();
    if (saved && saved.id && !cached.some((u) => u.id === saved.id)) {
      return [saved, ...cached];
    }
    return cached;
  });

  // Global Profiles Map (cached by userId & synced to sessionStorage)
  const [profilesMap, setProfilesMap] = useState<Record<string, EvaUser>>(() => {
    const stored = getCached<Record<string, EvaUser>>('eva_session_profiles_map', {});
    const map: Record<string, EvaUser> = { ...stored };
    initialCache.users.forEach((u) => {
      if (u && u.id) map[String(u.id)] = u;
    });
    return map;
  });

  // Global Conversations Cache (synced to sessionStorage strictly for matching owner)
  const [conversations, setConversations] = useState<any[]>(() => {
    if (!initialHydratedUser?.id) return [];
    try {
      const ownerId = sessionStorage.getItem('eva_session_owner_id');
      if (ownerId && ownerId !== String(initialHydratedUser.id)) return [];
    } catch {}
    return getCached<any[]>('eva_session_conversations', []);
  });

  // In-Memory Profile & Messages Cache Refs (0ms instant render on revisit, strictly owner-checked)
  const profileCacheRef = useRef<Record<string, CachedProfileSnapshot>>(
    initialHydratedUser?.id
      ? getCached<Record<string, CachedProfileSnapshot>>('eva_session_profile_cache', {})
      : {}
  );
  const messagesCacheRef = useRef<Record<string, any[]>>(
    (() => {
      if (!initialHydratedUser?.id) return {};
      try {
        const ownerId = sessionStorage.getItem('eva_session_owner_id');
        if (ownerId && ownerId !== String(initialHydratedUser.id)) return {};
      } catch {}
      return getCached<Record<string, any[]>>('eva_session_messages_cache', {});
    })()
  );

  const [posts, setPosts] = useState<EvaPost[]>(() => {
    const sessionPosts = getCached<any[]>('eva_session_posts', []);
    if (Array.isArray(sessionPosts) && sessionPosts.length > 0) {
      return sessionPosts.filter((p) => !isPixabayOrExternalItem(p));
    }
    const persisted = getCached<any[]>('eva_persisted_posts', []);
    if (Array.isArray(persisted) && persisted.length > 0) {
      const cleaned = persisted.filter((p) => !isPixabayOrExternalItem(p));
      if (cleaned.length !== persisted.length) {
        setCached('eva_persisted_posts', cleaned);
      }
      return cleaned;
    }
    return initialCache.posts.filter((p) => !isPixabayOrExternalItem(p));
  });
  const [stories, setStories] = useState<EvaStory[]>(() => {
    try {
      const cached = sessionStorage.getItem('eva_session_stories') || localStorage.getItem('eva_stories_cache');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) {
          return filterRecentStories24h(parsed);
        }
      }
    } catch {}
    return [];
  });
  const [allStories, setAllStories] = useState<any[]>(() => {
    try {
      const cached = sessionStorage.getItem('eva_session_stories') || localStorage.getItem('eva_stories_cache');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) {
          return filterRecentStories24h(parsed);
        }
      }
    } catch {}
    return [];
  });
  const [optimisticHasActiveStory, setOptimisticHasActiveStory] = useState<boolean>(false);
  const [dbHasActiveStory, setDbHasActiveStory] = useState<boolean>(() => {
    try {
      const uid = getStoredCurrentUserId();
      if (!uid) return false;
      const cached = sessionStorage.getItem('eva_session_stories') || localStorage.getItem('eva_stories_cache');
      if (!cached) return false;
      const parsed = filterRecentStories24h(JSON.parse(cached));
      return getStoriesForUser({ id: uid }, parsed).length > 0;
    } catch {
      return false;
    }
  });
  const pendingOptimisticStoriesRef = useRef<any[]>([]);

  const setGlobalHasActiveStory: React.Dispatch<React.SetStateAction<boolean>> = useCallback((action) => {
    setOptimisticHasActiveStory(action);
    setDbHasActiveStory(action);
  }, []);

  const persistStoriesSafe = useCallback((list: any[]) => {
    try {
      const serializable = (Array.isArray(list) ? list : [])
        .filter((s: any) => {
          const url = String(s?.media_url || s?.mediaUrl || '');
          return !url.startsWith('blob:');
        })
        .slice(0, 40);
      sessionStorage.setItem('eva_session_stories', JSON.stringify(serializable));
      localStorage.setItem('eva_stories_cache', JSON.stringify(serializable));
    } catch {}
  }, []);

  // Sync lightweight snapshots of posts, stories, profilesMap, and conversations to sessionStorage
  useEffect(() => {
    if (posts.length > 0) {
      try {
        sessionStorage.setItem('eva_session_posts', JSON.stringify(posts.slice(0, 40)));
      } catch {}
    }
  }, [posts]);

  useEffect(() => {
    if (stories.length > 0) {
      try {
        sessionStorage.setItem('eva_session_stories', JSON.stringify(stories.slice(0, 40)));
      } catch {}
    }
  }, [stories]);

  useEffect(() => {
    if (users.length > 0) {
      setProfilesMap((prev) => {
        const next = { ...prev };
        let changed = false;
        users.forEach((u) => {
          if (u && u.id) {
            const uid = String(u.id);
            if (!next[uid] || next[uid].avatar !== u.avatar || next[uid].username !== u.username) {
              next[uid] = { ...(next[uid] || {}), ...u };
              changed = true;
            }
            if (!profileCacheRef.current[uid]?.user) {
              profileCacheRef.current[uid] = {
                ...(profileCacheRef.current[uid] || {}),
                user: u,
              };
            }
          }
        });
        if (changed) {
          try {
            sessionStorage.setItem('eva_session_profiles_map', JSON.stringify(next));
          } catch {}
          return next;
        }
        return prev;
      });
    }
  }, [users]);

  useEffect(() => {
    const ownerUid = initialHydratedUser?.id ? String(initialHydratedUser.id) : '';
    if (!ownerUid) return;
    if (conversations.length > 0) {
      try {
        sessionStorage.setItem('eva_session_conversations', JSON.stringify(conversations.slice(0, 50)));
        sessionStorage.setItem('eva_session_owner_id', ownerUid);
      } catch {}
    }
  }, [conversations, initialHydratedUser?.id]);
  const [comments, setComments] = useState<EvaComment[]>(() => initialCache.comments);
  const [commentsMap, setCommentsMap] = useState<Record<string, any[]>>(() => getCached('eva_persisted_comments', {}));
  const [notifications, setNotifications] = useState<EvaNotification[]>(() => {
    if (!initialHydratedUser?.id) return [];
    const persisted = getCached<any[]>('eva_persisted_notifications', []);
    if (Array.isArray(persisted) && persisted.length > 0) return persisted;
    return initialCache.notifications;
  });
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [liveNotification, setLiveNotification] = useState<EvaNotification | null>(null);
  const [reports, setReports] = useState<EvaReport[]>(() => initialCache.reports);
  const [auditLogs, setAuditLogs] = useState<EvaAuditLog[]>(() => initialCache.auditLogs);
  const [chatMessages, setChatMessages] = useState<EvaChatMessage[]>(() => {
    const uid = initialHydratedUser?.id ? String(initialHydratedUser.id) : '';
    if (!uid) return [];
    try {
      const ownerId = sessionStorage.getItem('eva_session_owner_id') || localStorage.getItem('eva_current_user_id');
      if (ownerId && ownerId !== uid) return [];
    } catch {}
    const persisted = getCached<any[]>('eva_persisted_messages', []);
    const source = Array.isArray(persisted) && persisted.length > 0 ? persisted : initialCache.chatMessages;
    let groupIds = new Set<string>();
    try {
      const rawGroups = JSON.parse(localStorage.getItem('eva_group_chats') || '[]');
      if (Array.isArray(rawGroups)) {
        rawGroups.forEach((g: any) => {
          if (
            g?.id &&
            (String(g.created_by || '') === uid ||
              (Array.isArray(g.participants) && g.participants.map(String).includes(uid)))
          ) {
            groupIds.add(String(g.id));
          }
        });
      }
    } catch {}
    return (Array.isArray(source) ? source : []).filter((m: any) => {
      const s = String(m?.senderId || m?.sender_id || '');
      const r = String(m?.receiverId || m?.receiver_id || '');
      const c = String(m?.conversationId || m?.conversation_id || '');
      return s === uid || r === uid || groupIds.has(r) || groupIds.has(c);
    });
  });
  // Initialize reels synchronously from permanent dual-storage (Zero Blank Screen / Zero Rebuild Loss)
  const [reels, setReels] = useState<EvaReel[]>(() => {
    const persisted = getCached<any[]>('eva_persisted_reels', []);
    if (Array.isArray(persisted) && persisted.length > 0) {
      const cleaned = persisted.filter((r) => !isPixabayOrExternalItem(r));
      if (cleaned.length !== persisted.length) {
        setCached('eva_persisted_reels', cleaned);
      }
      return cleaned;
    }
    return mergePermanentReels(getLocalSavedReels()).filter((r) => !isPixabayOrExternalItem(r));
  });
  const [myLikesSet, setMyLikesSet] = useState<Set<string>>(() => {
    const cid = getStoredCurrentUserId() || 'guest';
    const cached = getCached(`eva_likes_${cid}`, []);
    return new Set(Array.isArray(cached) ? cached : []);
  });
  const sendMsgLockRef = useRef<boolean>(false);
  const [activeChatId, setActiveChatIdState] = useState<string | null>(null);
  const [activeChatUser, setActiveChatUserState] = useState<EvaUser | null>(null);
  const [previousTab, setPreviousTab] = useState<AppTab>('feed');
  const [viewedProfileId, setViewedProfileIdState] = useState<string | null>(null);
  const [viewedProfileUser, setViewedProfileUserState] = useState<EvaUser | null>(null);
  const [isDevLabOpen, setIsDevLabOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return new URLSearchParams(window.location.search).get('devlab') === '1';
    } catch {
      return false;
    }
  });
  const [devLabInitialTab, setDevLabInitialTab] = useState<'diagnostics' | 'simulation' | 'logs'>('diagnostics');
  const [navStack, setNavStack] = useState<NavSnapshot[]>([]);
  const [navDirection, setNavDirection] = useState<'tab' | 'push' | 'pop'>('tab');
  const navStackRef = useRef<NavSnapshot[]>([]);
  const backHandlersRef = useRef<Array<() => boolean>>([]);
  const ignorePopStateCountRef = useRef<number>(0);
  const [selectedReelId, setSelectedReelId] = useState<string | null>(null);
  const [selectedPostId, setSelectedPostId] = useState<string | null>(null);
  const [isFollowsListOpen, setIsFollowsListOpen] = useState(false);
  const [followsListConfig, setFollowsListConfig] = useState<{ userId: string; username: string; initialTab: 'followers' | 'following' } | null>(null);

  const openFollowsList = useCallback((userId: string, username: string, tab: 'followers' | 'following') => {
    setFollowsListConfig({ userId, username, initialTab: tab });
    setIsFollowsListOpen(true);
  }, []);

  // 1. مفتاح تخزين الجلسة الموحد (Storage Key)
  const SESSION_KEY = 'eva_persistent_user_session';

  // 2. استعادة الجلسة فوراً عند تشغيل التطبيق (Instant 0ms Hydration bound strictly to session.user.id)
  const [currentUser, setCurrentUser] = useState<EvaUser | null>(() => initialHydratedUser);
  const currentUserRef = useRef<EvaUser | null>(initialHydratedUser);
  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  const [currentUserId, setCurrentUserId] = useState<string>(() =>
    initialHydratedUser?.id ? String(initialHydratedUser.id) : ''
  );

  const activeSessionUserIdRef = useRef<string | null>(
    initialHydratedUser?.id ? String(initialHydratedUser.id) : null
  );

  const [authInitializing, setAuthInitializing] = useState<boolean>(() => !Boolean(initialHydratedUser));
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(() => !Boolean(initialHydratedUser));
  const [isLoggingOut, setIsLoggingOut] = useState<boolean>(false);
  const isLoggingOutRef = useRef<boolean>(false);
  const resetToHomeRef = useRef<(options?: { replaceUrl?: boolean; scrollTop?: boolean }) => void>(() => {});
  const clearUserSessionStorageOnly = useCallback(() => {
    clearStoredSessionUser();
    // Selectively remove ONLY user-session specific keys — NEVER localStorage.clear()
    // Preserves studio performance caches: bisho-vrm-cache-v1, bisho_studio_bgm_url,
    // bisho_anime30_thumbs_v1, bisho_vroid_pure_v1, theme, eva-theme
    const userLocalKeys = [
      'eva_onboarding_completed',
      'eva_group_chats',
      'eva_chat_cache',
      'eva_persisted_messages',
      'eva_direct_messages',
      'eva_cached_conversations',
      'eva_persisted_notifications',
    ];
    try {
      for (const k of userLocalKeys) {
        localStorage.removeItem(k);
      }
      // Remove per-user like & local chat caches without touching studio/theme/vrm caches
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (
          key &&
          (key.startsWith('eva_likes_') ||
            key.startsWith('eva_user_likes_') ||
            key.startsWith('eva_muted_') ||
            key.startsWith('eva_blocked_') ||
            key.startsWith('eva_pinned_') ||
            key.startsWith('eva_local_chat_'))
        ) {
          localStorage.removeItem(key);
        }
      }
    } catch {}
    const userSessionKeys = [
      'eva_session_conversations',
      'eva_session_messages_cache',
      'eva_session_profile_cache',
      'eva_session_profiles_map',
      'eva_session_owner_id',
    ];
    try {
      for (const k of userSessionKeys) {
        sessionStorage.removeItem(k);
      }
    } catch {}
  }, []);

  const resetUserScopedChatAndActivityState = useCallback(() => {
    setConversations([]);
    setChatMessages([]);
    messagesCacheRef.current = {};
    setActiveChatIdState(null);
    setActiveChatUserState(null);
    setViewedProfileIdState(null);
    setViewedProfileUserState(null);
    setNotifications([]);
    setUnreadCount(0);
    setLiveNotification(null);
    setMyLikesSet(new Set());
    profileCacheRef.current = {};
    setProfilesMap({});
    clearUserSessionStorageOnly();
  }, [clearUserSessionStorageOnly]);

  const resolveSessionUser = useCallback(async (user: any, explicitClient?: any): Promise<EvaUser | null> => {
    const uid = String(user?.id || '').trim();
    if (!uid) return null;

    const client = explicitClient || getSupabaseClient(supabaseConfig) || getSupabaseClient();

    // 1. Bind localStorage strictly to session.user.id; if stale cache belongs to another user or switching accounts, purge immediately
    const cacheWasPurged = purgeStaleUserCachesForSession(uid);
    let sessionOwnerMismatch = false;
    try {
      const prevOwner = sessionStorage.getItem('eva_session_owner_id');
      if (prevOwner && prevOwner !== uid) sessionOwnerMismatch = true;
    } catch {}

    if (cacheWasPurged || sessionOwnerMismatch || activeSessionUserIdRef.current !== uid) {
      resetUserScopedChatAndActivityState();
      purgeStaleUserCachesForSession(uid);
    }
    try {
      sessionStorage.setItem('eva_session_owner_id', uid);
      localStorage.setItem('eva_current_user_id', uid);
    } catch {}

    // Check existing valid profile strictly for this exact user.id (NEVER synthesize an email fallback here)
    const inMemoryValid =
      currentUserRef.current && String(currentUserRef.current.id) === uid
        ? currentUserRef.current
        : null;
    const cachedSameUser = getStoredSessionUser(uid);
    const lastKnownValid = inMemoryValid || cachedSameUser || null;

    if (lastKnownValid) {
      setCurrentUser((prev) =>
        prev && String(prev.id) === uid ? prev : lastKnownValid
      );
      setCurrentUserId(uid);
      activeSessionUserIdRef.current = uid;
      setIsAuthModalOpen(false);
      setIsProfileLoaded(true);
    }

    try {
      if (!client) {
        if (lastKnownValid) {
          setIsProfileLoaded(true);
        }
        return lastKnownValid;
      }

      // 2. Single Source of Truth: query `profiles` FIRST via ensureProfile.
      //    - Existing row -> returned AS-IS without modifying any field from email/user_metadata.
      //    - Missing row (confirmed no error) -> created ONCE via upsert(..., { onConflict: 'id', ignoreDuplicates: true }).
      //    - Network/transient error -> returns `status: 'error'` and preserves lastKnownValid without overwriting!
      const result = await ensureProfile(client, user, lastKnownValid);

      if (result.status === 'error') {
        console.warn('[EvaContext] Profile sync transient error — keeping last valid profile:', result.error);
        if (result.user) {
          setCurrentUser((prev) =>
            prev && String(prev.id) === uid ? prev : result.user
          );
          setCurrentUserId(uid);
          activeSessionUserIdRef.current = uid;
          setIsAuthModalOpen(false);
        }
        setIsProfileLoaded(true);
        return result.user;
      }

      const resolved = result.user;
      if (resolved) {
        if (result.status === 'created') {
          markThemePromptPendingForNewUser(resolved.id, user.user_metadata);
        }
        setCurrentUser((prev) => {
          // Always preserve live non-zero stats if the incoming payload has zeroed counters
          if (prev && String(prev.id) === uid && prev.stats) {
            const nextStats = resolved.stats || {
              postsCount: 0,
              commentsCount: 0,
              followersCount: 0,
              followingCount: 0,
              likesReceived: 0,
            };
            const mergedWithStats: EvaUser = {
              ...resolved,
              stats: {
                postsCount: nextStats.postsCount > 0 ? nextStats.postsCount : prev.stats.postsCount || 0,
                commentsCount: nextStats.commentsCount > 0 ? nextStats.commentsCount : prev.stats.commentsCount || 0,
                followersCount: nextStats.followersCount > 0 ? nextStats.followersCount : prev.stats.followersCount || 0,
                followingCount: nextStats.followingCount > 0 ? nextStats.followingCount : prev.stats.followingCount || 0,
                likesReceived: nextStats.likesReceived > 0 ? nextStats.likesReceived : prev.stats.likesReceived || 0,
              },
            };
            saveStoredSessionUser(mergedWithStats);
            return mergedWithStats;
          }
          saveStoredSessionUser(resolved);
          return resolved;
        });
        setCurrentUserId(resolved.id);
        activeSessionUserIdRef.current = resolved.id;
        setCachedProfile(resolved.id, {
          username: resolved.username,
          display_name: (resolved as any).full_name || (resolved as any).display_name || resolved.username,
          avatar_url: resolved.avatar_url || resolved.avatar,
          is_private: Boolean(resolved.is_private),
        });
        setProfilesMap((prev) => ({
          ...prev,
          [resolved.id]: resolved,
        }));
        setIsAuthModalOpen(false);
        setIsProfileLoaded(true);
        return resolved;
      }

      setIsProfileLoaded(true);
      return lastKnownValid;
    } catch (profileErr) {
      // Network/runtime error in catch -> strictly preserve last valid state/cache; NEVER overwrite with email fallback!
      console.warn('[EvaContext] Profile sync catch (preserving last valid profile):', profileErr);
      if (lastKnownValid) {
        setCurrentUser((prev) => (prev && String(prev.id) === uid ? prev : lastKnownValid));
        setCurrentUserId(uid);
        activeSessionUserIdRef.current = uid;
      }
      setIsProfileLoaded(true);
      return lastKnownValid;
    }
  }, [supabaseConfig, resetUserScopedChatAndActivityState]);

  const refreshUserProfile = useCallback(async (): Promise<EvaUser | null> => {
    const client = getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (!client) return null;
    try {
      const { data: { session: activeSession } } = await client.auth.getSession();
      if (activeSession?.user) {
        return await resolveSessionUser(activeSession.user, client);
      }
    } catch (err) {
      console.warn('refreshUserProfile error note:', err);
    }
    return null;
  }, [supabaseConfig, resolveSessionUser]);

  // 2. Permanent Persistent Auth Session Engine (Instant 0ms Hydration + Silent Refresh + Explicit-Logout-Only)
  useEffect(() => {
    let isMounted = true;

    // Wipe stale or experimental stories on mount to ensure clean state
    try {
      localStorage.removeItem('eva_stories');
      const cached = localStorage.getItem('eva_stories_cache');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) {
          const now = Date.now();
          const valid = parsed.filter((s: any) => {
            const t = new Date(s.createdAt || s.created_at).getTime();
            return !isNaN(t) && now - t < 24 * 60 * 60 * 1000;
          });
          if (valid.length !== parsed.length) {
            localStorage.setItem('eva_stories_cache', JSON.stringify(valid));
            setStories(valid);
          }
        }
      }
    } catch (e) {
      console.warn('Stories cleanup error:', e);
    }

    const client = getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (!client) {
      setAuthInitializing(false);
      setIsAuthLoading(false);
      setIsLoading(false);
      setIsProfileLoaded(true);
      return;
    }

    const cleanOAuthHashIfPresent = () => {
      if (
        typeof window !== 'undefined' &&
        window.location.hash.includes('access_token') &&
        window.history?.replaceState
      ) {
        try {
          const devSuffix =
            new URLSearchParams(window.location.search).get('devlab') === '1' ? '?devlab=1' : '';
          window.history.replaceState({}, document.title, `${window.location.pathname || '/'}${devSuffix}`);
        } catch {}
      }
    };

    const initializeAuth = async () => {
      try {
        // Single source of truth: verify persisted Supabase session silently without ever calling signOut() on error
        const {
          data: { session: initialSession },
          error,
        } = await client.auth.getSession();

        if (!isMounted) return;

        if (initialSession?.user) {
          setSession(initialSession);
          await resolveSessionUser(initialSession.user, client);
        } else if (!error) {
          // Confirmed clean logged-out state (no network error and no active Supabase session)
          activeSessionUserIdRef.current = null;
          setSession(null);
          resetUserScopedChatAndActivityState();
          setCurrentUser(null);
          setCurrentUserId('');
          setIsProfileLoaded(true);
        } else {
          // Network/transient error during boot getSession -> NEVER sign out or wipe cached profile!
          console.warn('Session boot transient notice (keeping cached session):', error.message);
          setIsProfileLoaded(true);
        }
      } catch (err: any) {
        // Temporary network hiccup -> NEVER sign out or wipe cached profile!
        console.warn('Auth boot network notice (keeping cached session):', err?.message || err);
        if (isMounted) setIsProfileLoaded(true);
      } finally {
        if (isMounted) {
          setAuthInitializing(false);
          setIsAuthLoading(false);
          setIsLoading(false);
        }
        cleanOAuthHashIfPresent();
      }
    };

    void initializeAuth();

    // Single clean onAuthStateChange listener for the entire app
    const {
      data: { subscription },
    } = client.auth.onAuthStateChange(async (event, nextSession) => {
      if (!isMounted) return;

      if (event === 'SIGNED_OUT') {
        // Triggered strictly on explicit logout -> clean channels, clear user-scoped state, show clean Login
        try {
          void client.removeAllChannels();
        } catch {}
        activeSessionUserIdRef.current = null;
        resetUserScopedChatAndActivityState();
        setSession(null);
        setCurrentUser(null);
        setCurrentUserId('');
        setIsProfileLoaded(true);
        setIsAuthModalOpen(false);
        if (!isLoggingOutRef.current) {
          resetToHomeRef.current({ replaceUrl: false, scrollTop: false });
        }
      } else if (event === 'TOKEN_REFRESHED') {
        // Completely invisible: refresh session token ONLY — NEVER reset currentUser or counters
        if (nextSession) {
          setSession(nextSession);
        }
      } else if (event === 'INITIAL_SESSION') {
        if (nextSession?.user) {
          setSession(nextSession);
          const incomingUid = String(nextSession.user.id);
          const purged = purgeStaleUserCachesForSession(incomingUid);
          if (purged || activeSessionUserIdRef.current !== incomingUid || !currentUserRef.current) {
            await resolveSessionUser(nextSession.user, client);
          }
        }
      } else if (event === 'SIGNED_IN' && nextSession?.user) {
        setSession(nextSession);
        const incomingUserId = String(nextSession.user.id);
        const isSameAlreadyHydratedUser =
          activeSessionUserIdRef.current === incomingUserId &&
          Boolean(currentUserRef.current && String(currentUserRef.current.id) === incomingUserId);

        if (isSameAlreadyHydratedUser) {
          // Tab-focus / silent revalidation SIGNED_IN for the SAME user -> NEVER reset currentUser, counters, or navigation
          return;
        }

        if (!isCompletingSignUpRef.current) {
          await resolveSessionUser(nextSession.user, client);
          if (isMounted && !isCompletingSignUpRef.current) {
            setIsAuthModalOpen(false);
          }
        }
      } else if (event === 'PASSWORD_RECOVERY') {
        if (nextSession) {
          setSession(nextSession);
        }
        setIsCompletingSignUp(true);
        setIsAuthModalOpen(true);
        try {
          window.dispatchEvent(new CustomEvent('bisho:password-recovery'));
        } catch {}
      } else if (event === 'USER_UPDATED' && nextSession?.user) {
        setSession(nextSession);
        if (!isCompletingSignUpRef.current) {
          await resolveSessionUser(nextSession.user, client);
        }
      }

      if (isMounted) {
        setAuthInitializing(false);
        setIsAuthLoading(false);
        setIsLoading(false);
      }

      cleanOAuthHashIfPresent();
    });

    // Gentle visibilitychange session refresh: refreshes token silently without ever resetting currentUser or stats
    let lastVisibilityCheckAt = 0;
    const handleVisibilitySessionCheck = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastVisibilityCheckAt < 30000) return;
      lastVisibilityCheckAt = now;

      void (async () => {
        try {
          const {
            data: { session: refreshedSession },
          } = await client.auth.getSession();
          if (isMounted && refreshedSession?.user) {
            setSession(refreshedSession);
            const realUid = String(refreshedSession.user.id);
            if (activeSessionUserIdRef.current && activeSessionUserIdRef.current !== realUid) {
              // Session user switched in another tab -> purge stale cache & load real user from profiles
              await resolveSessionUser(refreshedSession.user, client);
            }
          }
        } catch {}
      })();
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilitySessionCheck);
    }

    return () => {
      isMounted = false;
      subscription.unsubscribe();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilitySessionCheck);
      }
    };
  }, [supabaseConfig, resolveSessionUser, resetUserScopedChatAndActivityState]);

  const storiesRefreshInFlightRef = useRef<Promise<void> | null>(null);
  const lastStoriesRefreshAtRef = useRef<number>(0);

  const refreshAllStories = useCallback(async (force = false) => {
    if (shouldSkipNetworkRequest('stories')) return;
    const now = Date.now();
    if (!force && now - lastStoriesRefreshAtRef.current < 10_000) return;
    if (storiesRefreshInFlightRef.current) return storiesRefreshInFlightRef.current;

    lastStoriesRefreshAtRef.current = now;
    const task = (async () => {
      try {
        const client = getSupabaseClient(supabaseConfig) || getSupabaseClient();
        if (!client) return;
        const cutoff24hIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

        let rawStories: any[] = [];
        let hadFetchFailure = false;

        if (!isTableUnsupported('stories')) {
          const { data, error } = await client
            .from('stories')
            .select('*')
            .gte('created_at', cutoff24hIso)
            .order('created_at', { ascending: true })
            .limit(100);

          if (error) {
            if (isSchemaMissingError(error)) {
              recordSupabaseSchemaError('stories', error);
            } else if (isNetworkError(error)) {
              hadFetchFailure = true;
              if (markNetworkFailure(error, 'stories')) {
                console.warn('[EvaContext] Story refresh paused (offline/cooldown):', error.message);
              }
            } else if (error.code !== 'PGRST205') {
              console.warn('STORY FETCH NOTICE:', error.message);
            }
          } else {
            markNetworkSuccess('stories');
            if (Array.isArray(data)) {
              rawStories.push(...data);
            }
          }
        }

        if (!hadFetchFailure && !isTableUnsupported('eva_stories') && !shouldSkipNetworkRequest('stories')) {
          try {
            const { data: evaStoriesData, error: evaErr } = await client
              .from('eva_stories')
              .select('*')
              .gte('created_at', cutoff24hIso)
              .order('created_at', { ascending: true })
              .limit(100);
            if (evaErr) {
              if (isSchemaMissingError(evaErr)) {
                recordSupabaseSchemaError('eva_stories', evaErr);
              } else if (isNetworkError(evaErr)) {
                markNetworkFailure(evaErr, 'stories');
              }
            } else if (Array.isArray(evaStoriesData) && evaStoriesData.length > 0) {
              rawStories.push(...evaStoriesData);
            }
          } catch (evaCatchErr) {
            markNetworkFailure(evaCatchErr, 'stories');
          }
        }

        if (hadFetchFailure && rawStories.length === 0) {
          // Preserve cached stories during offline/network drops
          return;
        }

        const recentStories = filterRecentStories24h(rawStories);
        const seenIds = new Set<string>();
        const seenFallbackKeys = new Set<string>();
        const deduped: any[] = [];
        for (const s of recentStories) {
          const uid = String(s.user_id || s.authorId || s.author?.id || '').trim();
          const mUrl = String(s.media_url || s.mediaUrl || '').trim();
          const rawId = s.id ? String(s.id).trim() : '';
          if (rawId) {
            if (seenIds.has(rawId)) continue;
            seenIds.add(rawId);
            deduped.push(s);
          } else {
            const fallbackKey = `${uid.toLowerCase()}::${mUrl}`;
            if (seenFallbackKeys.has(fallbackKey)) continue;
            seenFallbackKeys.add(fallbackKey);
            deduped.push(s);
          }
        }

        // Preserve any in-flight optimistic stories while syncing server rows
        const pendingList = pendingOptimisticStoriesRef.current || [];
        const mergedDeduped = [...deduped];
        for (let i = 0; i < pendingList.length; i++) {
          const opt = pendingList[i];
          const optId = String(opt?.id || '');
          const optUrl = String(opt?.media_url || opt?.mediaUrl || '');
          const alreadyInServer = mergedDeduped.some(
            (s) => String(s?.id) === optId || (optUrl && !optUrl.startsWith('blob:') && (s?.media_url || s?.mediaUrl) === optUrl)
          );
          if (!alreadyInServer) {
            mergedDeduped.push(opt);
          }
        }

        mergedDeduped.sort((a: any, b: any) => {
          const aTs = new Date(a?.created_at || a?.createdAt || 0).getTime() || 0;
          const bTs = new Date(b?.created_at || b?.createdAt || 0).getTime() || 0;
          return aTs - bTs;
        });

        setAllStories(mergedDeduped);

        const mappedStories: EvaStory[] = mergedDeduped.map((s: any) => {
          const uid = String(s.user_id || s.author_id || s.authorId || '');
          const matchedProf = profilesMap[uid] || users.find((u) => String(u.id) === uid);
          const authorName =
            (currentUser?.id && String(currentUser.id) === uid
              ? currentUser.username || (currentUser as any).display_name || (currentUser as any).name
              : null) ||
            (matchedProf as any)?.display_name ||
            matchedProf?.username ||
            s.user_name ||
            s.author_name ||
            s.username ||
            s.author?.username ||
            'مستخدم';
          const authorAvatar = s.user_avatar || s.author_avatar || s.avatar || s.author?.avatar || '';
          const edits = extractStoryEdits(s);
          return {
            ...s,
            id: String(s.id || `${uid}_${Date.now()}`),
            user_id: uid,
            user_name: authorName,
            user_avatar: authorAvatar,
            authorId: uid,
            author: {
              id: uid,
              username: authorName,
              avatar: authorAvatar,
              avatar_url: authorAvatar,
            } as any,
            mediaUrl: s.media_url || s.mediaUrl,
            media_url: s.media_url || s.mediaUrl,
            media_type: s.media_type || (s.is_video ? 'video' : 'image'),
            caption: edits.cleanCaption || undefined,
            filterCss: edits.filterCss,
            filter_css: edits.filterCss,
            overlays: edits.overlays.length > 0 ? toLegacyStoryOverlays(edits.overlays) : undefined,
            createdAt: s.created_at || s.createdAt || new Date().toISOString(),
            created_at: s.created_at || s.createdAt || new Date().toISOString(),
            isViewed: false,
          };
        });

        setStories(mappedStories);
        persistStoriesSafe(mappedStories);
      } catch (err) {
        if (markNetworkFailure(err, 'stories')) {
          console.warn('Error refreshing global allStories (preserving cache):', err);
        }
      } finally {
        storiesRefreshInFlightRef.current = null;
      }
    })();

    storiesRefreshInFlightRef.current = task;
    return task;
  }, [supabaseConfig, persistStoriesSafe]);

  useEffect(() => {
    void refreshAllStories(false);
  }, [refreshAllStories, viewedProfileId, activeTab]);

  // Strict 24-hour DB hydration check on mount & user change so story ring persists across reloads/navigation
  useEffect(() => {
    let isCancelled = false;
    const hydrateActiveUserStory24h = async () => {
      const uid = String(currentUser?.id || currentUserId || '').trim();
      if (!uid) {
        if (pendingOptimisticStoriesRef.current.length === 0 && !isCancelled) {
          setDbHasActiveStory(false);
        }
        return;
      }

      const client = getSupabaseClient(supabaseConfig) || getSupabaseClient();
      if (!client) return;

      // Both `stories.user_id` and `eva_stories.user_id` are UUID columns in Postgres — skip DB query for non-UUID IDs
      if (!isValidUuid(uid)) {
        if (pendingOptimisticStoriesRef.current.length === 0 && !isCancelled) {
          setDbHasActiveStory(false);
        }
        return;
      }

      try {
        const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
        const { data, error } = await client
          .from('stories')
          .select('id')
          .eq('user_id', uid)
          .gte('created_at', twentyFourHoursAgo)
          .limit(1);

        if (isCancelled) return;

        if (error) {
          console.error('24h Story hydration check error:', error.message);
          return;
        }

        if (data && data.length > 0) {
          setDbHasActiveStory(true);
        } else {
          // Compatibility check for legacy eva_stories table if primary table had 0 rows
          let foundLegacy = false;
          try {
            const { data: evaRows } = await client
              .from('eva_stories')
              .select('id')
              .eq('user_id', uid)
              .gte('created_at', twentyFourHoursAgo)
              .limit(1);
            foundLegacy = Boolean(evaRows && evaRows.length > 0);
          } catch {}

          if (!isCancelled) {
            if (foundLegacy) {
              setDbHasActiveStory(true);
            } else if (pendingOptimisticStoriesRef.current.length === 0) {
              setDbHasActiveStory(false);
            }
          }
        }
      } catch (err) {
        console.warn('24h active story hydration notice:', err);
      }
    };

    void hydrateActiveUserStory24h();
    return () => {
      isCancelled = true;
    };
  }, [currentUser?.id, currentUserId, supabaseConfig]);

  useEffect(() => {
    if (currentUser) {
      const myStories = getStoriesForUser(currentUser, allStories);
      console.log("EVA_DEBUG: عدد القصص النشطة لقصتك:", myStories.length);
    }
  }, [allStories, currentUser]);

  // Sync refs to access current state inside callbacks and real-time listeners without teardown
  const activeChatIdRef = useRef<string | null>(activeChatId);
  const activeChatUserRef = useRef<EvaUser | null>(activeChatUser);
  const viewedProfileIdRef = useRef<string | null>(viewedProfileId);
  const viewedProfileUserRef = useRef<EvaUser | null>(viewedProfileUser);
  const activeTabRef = useRef<AppTab>(activeTab);
  const currentUserNavRef = useRef<EvaUser | null>(currentUser);
  const markChatAsReadRef = useRef<(partnerId: string) => void>(() => {});
  const globalModalsRef = useRef<{
    isFollowsListOpen: boolean;
    selectedPostId: string | null;
    activeCommentsPost: EvaPost | null;
    activeStory: EvaStory | null;
    activeShareTarget: any;
    activeReportTarget: any;
    isCreateHubOpen: boolean;
    isCreatePostOpen: boolean;
    isStoryCreatorOpen: boolean;
    isUploadReelOpen: boolean;
    isAdminConsoleOpen: boolean;
    isSupabaseModalOpen: boolean;
  }>({
    isFollowsListOpen: false,
    selectedPostId: null,
    activeCommentsPost: null,
    activeStory: null,
    activeShareTarget: null,
    activeReportTarget: null,
    isCreateHubOpen: false,
    isCreatePostOpen: false,
    isStoryCreatorOpen: false,
    isUploadReelOpen: false,
    isAdminConsoleOpen: false,
    isSupabaseModalOpen: false,
  });

  useEffect(() => {
    activeChatIdRef.current = activeChatId;
  }, [activeChatId]);

  useEffect(() => {
    activeChatUserRef.current = activeChatUser;
  }, [activeChatUser]);

  useEffect(() => {
    viewedProfileIdRef.current = viewedProfileId;
  }, [viewedProfileId]);

  useEffect(() => {
    viewedProfileUserRef.current = viewedProfileUser;
  }, [viewedProfileUser]);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  useEffect(() => {
    currentUserNavRef.current = currentUser;
  }, [currentUser]);

  useEffect(() => {
    globalModalsRef.current = {
      isFollowsListOpen,
      selectedPostId,
      activeCommentsPost,
      activeStory,
      activeShareTarget,
      activeReportTarget,
      isCreateHubOpen,
      isCreatePostOpen,
      isStoryCreatorOpen,
      isUploadReelOpen,
      isAdminConsoleOpen,
      isSupabaseModalOpen,
    };
  }, [
    isFollowsListOpen,
    selectedPostId,
    activeCommentsPost,
    activeStory,
    activeShareTarget,
    activeReportTarget,
    isCreateHubOpen,
    isCreatePostOpen,
    isStoryCreatorOpen,
    isUploadReelOpen,
    isAdminConsoleOpen,
    isSupabaseModalOpen,
  ]);

  const setActiveChatId = useCallback((value: React.SetStateAction<string | null>) => {
    const next = typeof value === 'function' ? value(activeChatIdRef.current) : value;
    activeChatIdRef.current = next;
    setActiveChatIdState(next);
  }, []);

  const setActiveChatUser = useCallback((value: React.SetStateAction<EvaUser | null>) => {
    const next = typeof value === 'function' ? value(activeChatUserRef.current) : value;
    activeChatUserRef.current = next;
    setActiveChatUserState(next);
  }, []);

  const setViewedProfileId = useCallback((value: React.SetStateAction<string | null>) => {
    const next = typeof value === 'function' ? value(viewedProfileIdRef.current) : value;
    viewedProfileIdRef.current = next;
    setViewedProfileIdState(next);
  }, []);

  const setViewedProfileUser = useCallback((value: React.SetStateAction<EvaUser | null>) => {
    const next = typeof value === 'function' ? value(viewedProfileUserRef.current) : value;
    viewedProfileUserRef.current = next;
    setViewedProfileUserState(next);
  }, []);

  const openDevLab = useCallback((tabArg?: unknown) => {
    if (tabArg === 'diagnostics' || tabArg === 'simulation' || tabArg === 'logs') {
      setDevLabInitialTab(tabArg);
    } else {
      setDevLabInitialTab('diagnostics');
    }
    setIsDevLabOpen(true);
  }, []);

  const closeDevLab = useCallback(() => {
    setIsDevLabOpen(false);
    if (typeof window !== 'undefined') {
      try {
        if (new URLSearchParams(window.location.search).get('devlab') === '1') {
          window.history.replaceState({}, '', window.location.pathname);
        }
      } catch {}
    }
  }, []);

  const buildPathForSnapshot = useCallback((snap: NavSnapshot): string => {
    if (snap.tab === 'profile' || snap.viewingProfileId) {
      return safeProfilePath(snap.viewingProfileId ?? null);
    }
    if (snap.tab === 'chat' || snap.activeChatUserId) {
      return safeChatPath(snap.activeChatUserId ?? null);
    }
    if (snap.tab === 'reels') return '/reels';
    if (snap.tab === 'explore') return '/explore';
    if (snap.tab === 'notifications') return '/notifications';
    if (snap.tab === 'discussions') return '/discussions';
    return '/';
  }, []);

  const isSpecialAuthPath = useCallback((): boolean => {
    if (typeof window === 'undefined') return true;
    const p = window.location.pathname;
    return (
      p === '/login' ||
      p === '/complete-profile' ||
      p === '/auth/callback' ||
      window.location.hash.includes('access_token') ||
      window.location.search.includes('code=') ||
      new URLSearchParams(window.location.search).get('devlab') === '1'
    );
  }, []);

  const getCurrentNavSnapshot = useCallback((): NavSnapshot => ({
    tab: activeTabRef.current,
    activeChatUserId: activeChatIdRef.current ?? null,
    activeChatUser: activeChatUserRef.current ?? null,
    viewingProfileId: viewedProfileIdRef.current ?? null,
    viewingProfileUser: viewedProfileUserRef.current ?? null,
  }), []);

  const isSameNavSnapshot = useCallback((a: NavSnapshot, b: NavSnapshot): boolean => {
    return (
      a.tab === b.tab &&
      (a.activeChatUserId ?? null) === (b.activeChatUserId ?? null) &&
      (a.viewingProfileId ?? null) === (b.viewingProfileId ?? null)
    );
  }, []);

  const applyNavSnapshot = useCallback((snap: NavSnapshot) => {
    activeTabRef.current = snap.tab;
    setActiveTab(snap.tab);
    activeChatIdRef.current = snap.activeChatUserId ?? null;
    setActiveChatIdState(snap.activeChatUserId ?? null);
    activeChatUserRef.current = snap.activeChatUser ?? null;
    setActiveChatUserState(snap.activeChatUser ?? null);
    viewedProfileIdRef.current = snap.viewingProfileId ?? null;
    setViewedProfileIdState(snap.viewingProfileId ?? null);
    viewedProfileUserRef.current = snap.viewingProfileUser ?? null;
    setViewedProfileUserState(snap.viewingProfileUser ?? null);
  }, []);

  const clearNavStack = useCallback(() => {
    navStackRef.current = [];
    setNavStack([]);
  }, []);

  const closeAllModalsAndOverlays = useCallback(() => {
    setIsCreateHubOpen(false);
    setIsCreatePostOpen(false);
    setIsStoryCreatorOpen(false);
    setIsUploadReelOpen(false);
    setIsSupabaseModalOpen(false);
    setIsAdminConsoleOpen(false);
    setIsFollowsListOpen(false);
    setFollowsListConfig(null);
    setActiveStory(null);
    setActiveCommentsPost(null);
    setIsReelCommentsOpen(false);
    setActiveReportTarget(null);
    setActiveShareTarget(null);
    setSelectedReelId(null);
    setSelectedPostId(null);
    setIsDevLabOpen(false);
    activeChatIdRef.current = null;
    setActiveChatIdState(null);
    activeChatUserRef.current = null;
    setActiveChatUserState(null);
    viewedProfileIdRef.current = null;
    setViewedProfileIdState(null);
    viewedProfileUserRef.current = null;
    setViewedProfileUserState(null);
    clearNavStack();
  }, [clearNavStack]);

  const resetToHomeView = useCallback(
    (options?: { replaceUrl?: boolean; scrollTop?: boolean }) => {
      const replaceUrl = options?.replaceUrl ?? true;
      const scrollTop = options?.scrollTop ?? true;

      closeAllModalsAndOverlays();
      activeTabRef.current = 'feed';
      setActiveTab('feed');
      setPreviousTab('feed');
      setNavDirection('tab');

      if (replaceUrl && typeof window !== 'undefined' && window.history?.replaceState) {
        try {
          const hasDevQuery = new URLSearchParams(window.location.search).get('devlab') === '1';
          const targetUrl = hasDevQuery ? '/?devlab=1' : '/';
          if (window.location.pathname !== '/' || window.location.hash) {
            window.history.replaceState(null, '', targetUrl);
          }
        } catch {}
      }

      if (scrollTop && typeof window !== 'undefined') {
        try {
          window.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
          const scroller = document.querySelector('main.scroll-container');
          if (scroller) {
            scroller.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
          }
        } catch {}
      }
    },
    [closeAllModalsAndOverlays]
  );

  resetToHomeRef.current = resetToHomeView;

  const registerBackHandler = useCallback((handler: () => boolean) => {
    backHandlersRef.current.push(handler);
    return () => {
      backHandlersRef.current = backHandlersRef.current.filter((h) => h !== handler);
    };
  }, []);

  const pushNavigation = useCallback(
    (nextView: NavSnapshot) => {
      const current = getCurrentNavSnapshot();
      const normalizedNext: NavSnapshot = {
        tab: nextView.tab,
        activeChatUserId: nextView.activeChatUserId ?? null,
        activeChatUser: nextView.activeChatUser ?? null,
        viewingProfileId: nextView.viewingProfileId ?? null,
        viewingProfileUser: nextView.viewingProfileUser ?? null,
      };

      // Prevent duplicate consecutive snapshots if already on the exact same view
      if (isSameNavSnapshot(current, normalizedNext)) {
        if (normalizedNext.activeChatUser && normalizedNext.activeChatUser !== activeChatUserRef.current) {
          setActiveChatUser(normalizedNext.activeChatUser);
        }
        if (normalizedNext.viewingProfileUser && normalizedNext.viewingProfileUser !== viewedProfileUserRef.current) {
          setViewedProfileUser(normalizedNext.viewingProfileUser);
        }
        return;
      }

      const stack = navStackRef.current;
      const top = stack[stack.length - 1];
      if (!top || !isSameNavSnapshot(top, current)) {
        const nextStack = [...stack, current].slice(-50);
        navStackRef.current = nextStack;
        setNavStack(nextStack);

        if (typeof window !== 'undefined' && !isSpecialAuthPath()) {
          try {
            window.history.pushState(
              { appNav: true, navDepth: nextStack.length },
              '',
              buildPathForSnapshot(normalizedNext)
            );
          } catch {}
        }
      } else if (typeof window !== 'undefined' && !isSpecialAuthPath()) {
        try {
          window.history.replaceState(
            { appNav: true, navDepth: stack.length },
            '',
            buildPathForSnapshot(normalizedNext)
          );
        } catch {}
      }

      setNavDirection('push');
      setPreviousTab(current.tab);
      applyNavSnapshot(normalizedNext);
    },
    [
      getCurrentNavSnapshot,
      isSameNavSnapshot,
      isSpecialAuthPath,
      buildPathForSnapshot,
      applyNavSnapshot,
      setActiveChatUser,
      setViewedProfileUser,
    ]
  );

  const goBack = useCallback(
    (options?: { fromPopState?: boolean }): boolean => {
      const fromPopState = Boolean(options?.fromPopState);

      // When triggered by Android/browser hardware Back, close open modals/sheets first
      if (fromPopState) {
        const handlers = backHandlersRef.current;
        for (let i = handlers.length - 1; i >= 0; i--) {
          try {
            if (handlers[i]()) {
              if (navStackRef.current.length > 0 && typeof window !== 'undefined' && !isSpecialAuthPath()) {
                try {
                  window.history.pushState(
                    { appNav: true, navDepth: navStackRef.current.length },
                    '',
                    buildPathForSnapshot(getCurrentNavSnapshot())
                  );
                } catch {}
              }
              return true;
            }
          } catch {}
        }

        const modals = globalModalsRef.current;
        let closedModal = false;
        if (modals.isFollowsListOpen) {
          setIsFollowsListOpen(false);
          closedModal = true;
        } else if (modals.selectedPostId) {
          setSelectedPostId(null);
          closedModal = true;
        } else if (modals.activeCommentsPost) {
          setActiveCommentsPost(null);
          closedModal = true;
        } else if (modals.activeStory) {
          setActiveStory(null);
          closedModal = true;
        } else if (modals.activeShareTarget) {
          setActiveShareTarget(null);
          closedModal = true;
        } else if (modals.activeReportTarget) {
          setActiveReportTarget(null);
          closedModal = true;
        } else if (modals.isCreateHubOpen) {
          setIsCreateHubOpen(false);
          closedModal = true;
        } else if (modals.isCreatePostOpen) {
          setIsCreatePostOpen(false);
          closedModal = true;
        } else if (modals.isStoryCreatorOpen) {
          setIsStoryCreatorOpen(false);
          closedModal = true;
        } else if (modals.isUploadReelOpen) {
          setIsUploadReelOpen(false);
          closedModal = true;
        } else if (modals.isAdminConsoleOpen) {
          setIsAdminConsoleOpen(false);
          closedModal = true;
        } else if (modals.isSupabaseModalOpen) {
          setIsSupabaseModalOpen(false);
          closedModal = true;
        }

        if (closedModal) {
          if (navStackRef.current.length > 0 && typeof window !== 'undefined' && !isSpecialAuthPath()) {
            try {
              window.history.pushState(
                { appNav: true, navDepth: navStackRef.current.length },
                '',
                buildPathForSnapshot(getCurrentNavSnapshot())
              );
            } catch {}
          }
          return true;
        }
      }

      if (navStackRef.current.length > 0) {
        const targetSnapshot = navStackRef.current[navStackRef.current.length - 1];
        const nextStack = navStackRef.current.slice(0, -1);
        navStackRef.current = nextStack;
        setNavStack(nextStack);
        setNavDirection('pop');
        setPreviousTab(nextStack.length > 0 ? nextStack[nextStack.length - 1].tab : 'feed');
        applyNavSnapshot(targetSnapshot);

        if (typeof window !== 'undefined' && !isSpecialAuthPath()) {
          if (!fromPopState && window.history.state?.appNav) {
            ignorePopStateCountRef.current += 1;
            const safetyTimer = window.setTimeout(() => {
              ignorePopStateCountRef.current = Math.max(0, ignorePopStateCountRef.current - 1);
            }, 350);
            try {
              window.history.back();
            } catch {
              window.clearTimeout(safetyTimer);
              ignorePopStateCountRef.current = Math.max(0, ignorePopStateCountRef.current - 1);
            }
          } else {
            try {
              window.history.replaceState(
                nextStack.length > 0 ? { appNav: true, navDepth: nextStack.length } : null,
                '',
                buildPathForSnapshot(targetSnapshot)
              );
            } catch {}
          }
        }
        return true;
      }

      // Stack is empty -> fallback safely to Home ('feed')
      const homeSnap: NavSnapshot = {
        tab: 'feed',
        activeChatUserId: null,
        activeChatUser: null,
        viewingProfileId: null,
        viewingProfileUser: null,
      };
      setPreviousTab('feed');
      applyNavSnapshot(homeSnap);
      if (typeof window !== 'undefined' && !isSpecialAuthPath()) {
        try {
          window.history.replaceState(null, '', '/');
        } catch {}
      }
      return false;
    },
    [applyNavSnapshot, buildPathForSnapshot, getCurrentNavSnapshot, isSpecialAuthPath]
  );

  // Sync with Android hardware/gesture Back & mobile browser Back button
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      if (ignorePopStateCountRef.current > 0) {
        ignorePopStateCountRef.current -= 1;
        return;
      }
      if (!currentUserNavRef.current || isSpecialAuthPath()) {
        return;
      }
      if (
        navStackRef.current.length > 0 ||
        backHandlersRef.current.length > 0 ||
        activeTabRef.current !== 'feed' ||
        activeChatIdRef.current !== null ||
        viewedProfileIdRef.current !== null
      ) {
        goBack({ fromPopState: true });
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [goBack, isSpecialAuthPath]);

  // Request browser push notification permission automatically on mount / login
  useEffect(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'default') {
        Notification.requestPermission().catch(() => {});
      }
    }
  }, [currentUser?.id]);

  // Profile sync is strictly governed by `ensureProfile` in `initializeAuth` (`profiles` = Single Source of Truth).
  // Never overwrite `currentUser` from stale `eva_users` on mount, and never blindly upsert `profiles` on state changes.

  // Muted and Blocked Users state (per currentUser)
  const [mutedUserIds, setMutedUserIds] = useState<Set<string>>(() => {
    try {
      const stored = localStorage.getItem(`eva_mutes_${getStoredCurrentUserId()}`);
      return stored ? new Set(JSON.parse(stored)) : new Set();
    } catch {
      return new Set();
    }
  });

  const [blockedByMeIds, setBlockedByMeIds] = useState<Set<string>>(() => {
    try {
      const stored = localStorage.getItem(`eva_blocks_${getStoredCurrentUserId()}`);
      return stored ? new Set(JSON.parse(stored)) : new Set();
    } catch {
      return new Set();
    }
  });

  const [blockedMeIds, setBlockedMeIds] = useState<Set<string>>(() => new Set());

  const [blockedUserIds, setBlockedUserIds] = useState<Set<string>>(() => {
    try {
      const stored = localStorage.getItem(`eva_blocks_${getStoredCurrentUserId()}`);
      return stored ? new Set(JSON.parse(stored)) : new Set();
    } catch {
      return new Set();
    }
  });

  // Store blocked/blocker IDs in global state
  const [blockedUsers, setBlockedUsers] = useState<string[]>(() => {
    try {
      const stored = localStorage.getItem(`eva_blocks_${getStoredCurrentUserId()}`);
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });

  const [pinnedChatIds, setPinnedChatIds] = useState<Set<string>>(() => {
    try {
      const stored = localStorage.getItem(`eva_pins_${getStoredCurrentUserId()}`);
      return stored ? new Set(JSON.parse(stored)) : new Set();
    } catch {
      return new Set();
    }
  });

  // Keep muted, blocked, and following states synchronized on user shift/login/logout
  useEffect(() => {
    if (!currentUserId) {
      setMutedUserIds(new Set());
      setBlockedByMeIds(new Set());
      setBlockedMeIds(new Set());
      setBlockedUserIds(new Set());
      setBlockedUsers([]);
      setFollowingIds(new Set());
      setPendingFollowingIds(new Set());
      return;
    }
    try {
      const storedMutes = localStorage.getItem(`eva_mutes_${currentUserId}`);
      setMutedUserIds(storedMutes ? new Set(JSON.parse(storedMutes)) : new Set());

      const storedBlocks = localStorage.getItem(`eva_blocks_${currentUserId}`);
      const parsedBlocks: string[] = storedBlocks ? JSON.parse(storedBlocks) : [];
      setBlockedByMeIds(new Set(parsedBlocks));
      setBlockedMeIds(new Set());
      setBlockedUserIds(new Set(parsedBlocks));
      setBlockedUsers(parsedBlocks);

      const storedPins = localStorage.getItem(`eva_pins_${currentUserId}`);
      setPinnedChatIds(storedPins ? new Set(JSON.parse(storedPins)) : new Set());

      const storedFollowing = localStorage.getItem(`eva_following_${currentUserId}`);
      setFollowingIds(storedFollowing ? new Set(JSON.parse(storedFollowing)) : new Set());

      const storedPending = localStorage.getItem(`eva_pending_following_${currentUserId}`);
      setPendingFollowingIds(storedPending ? new Set(JSON.parse(storedPending)) : new Set());
    } catch {
      setMutedUserIds(new Set());
      setBlockedByMeIds(new Set());
      setBlockedMeIds(new Set());
      setBlockedUserIds(new Set());
      setBlockedUsers([]);
      setFollowingIds(new Set());
      setPendingFollowingIds(new Set());
    }
  }, [currentUserId]);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback(
    (
      title: string,
      description?: string,
      type: 'success' | 'error' | 'info' | 'warning' = 'info',
      options?: { actionLabel?: string; onClick?: () => void; avatarUrl?: string }
    ) => {
      const id = Math.random().toString(36).substring(2, 9);
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      setToasts([
        {
          id,
          title,
          description,
          type,
          actionLabel: options?.actionLabel,
          onClick: options?.onClick,
          avatarUrl: options?.avatarUrl,
        },
      ]);
      toastTimerRef.current = setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
        toastTimerRef.current = null;
      }, 2400);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addOptimisticStory = useCallback(
    (tempStory: any) => {
      if (!tempStory) return;
      const tempId = String(tempStory.id || `optimistic_story_${Date.now()}`);
      const normalizedTemp = {
        ...tempStory,
        id: tempId,
        isOptimistic: true,
        created_at: tempStory.created_at || tempStory.createdAt || new Date().toISOString(),
        createdAt: tempStory.createdAt || tempStory.created_at || new Date().toISOString(),
      };

      pendingOptimisticStoriesRef.current = [
        ...pendingOptimisticStoriesRef.current.filter((s) => String(s.id) !== tempId),
        normalizedTemp,
      ];
      setOptimisticHasActiveStory(true);

      setAllStories((prev) => {
        const filtered = prev.filter((s) => String(s.id) !== tempId);
        return [...filtered, normalizedTemp];
      });

      setStories((prev) => {
        const filtered = prev.filter((s) => String(s.id) !== tempId);
        const next = [...filtered, normalizedTemp];
        persistStoriesSafe(next);
        return next;
      });

      window.dispatchEvent(new CustomEvent('eva_story_created', { detail: normalizedTemp }));
    },
    [persistStoriesSafe]
  );

  const confirmOptimisticStory = useCallback(
    (tempId: string, realStory?: any) => {
      pendingOptimisticStoriesRef.current = pendingOptimisticStoriesRef.current.filter(
        (s) => String(s.id) !== String(tempId)
      );

      if (realStory) {
        const realId = String(realStory.id || tempId);
        const sortAsc = (list: any[]) =>
          [...list].sort((a: any, b: any) => {
            const aTs = new Date(a?.created_at || a?.createdAt || 0).getTime() || 0;
            const bTs = new Date(b?.created_at || b?.createdAt || 0).getTime() || 0;
            return aTs - bTs;
          });
        setAllStories((prev) => {
          const withoutTemp = prev.filter(
            (s) => String(s.id) !== String(tempId) && String(s.id) !== realId
          );
          return sortAsc([...withoutTemp, realStory]);
        });
        setStories((prev) => {
          const withoutTemp = prev.filter(
            (s) => String(s.id) !== String(tempId) && String(s.id) !== realId
          );
          const next = sortAsc([...withoutTemp, realStory]);
          persistStoriesSafe(next);
          return next;
        });
      }

      if (pendingOptimisticStoriesRef.current.length === 0) {
        setOptimisticHasActiveStory(false);
      }
    },
    [persistStoriesSafe]
  );

  const rollbackOptimisticStory = useCallback(
    (tempId?: string, errorMessage?: string) => {
      if (tempId) {
        pendingOptimisticStoriesRef.current = pendingOptimisticStoriesRef.current.filter(
          (s) => String(s.id) !== String(tempId)
        );
        setAllStories((prev) => prev.filter((s) => String(s.id) !== String(tempId)));
        setStories((prev) => {
          const next = prev.filter((s) => String(s.id) !== String(tempId));
          persistStoriesSafe(next);
          return next;
        });
        window.dispatchEvent(new CustomEvent('eva_story_deleted', { detail: { id: tempId } }));
      }

      if (pendingOptimisticStoriesRef.current.length === 0) {
        setOptimisticHasActiveStory(false);
      }

      showToast(
        'فشل رفع القصة',
        errorMessage ? String(errorMessage) : 'حدث خطأ أثناء رفع القصة، يرجى المحاولة مجدداً',
        'error'
      );
    },
    [persistStoriesSafe, showToast]
  );

  useEffect(() => {
    const handleGlobalStoryDeleted = (e: any) => {
      const deletedId = String(e?.detail?.id || '').trim();
      if (!deletedId) return;
      pendingOptimisticStoriesRef.current = pendingOptimisticStoriesRef.current.filter(
        (s) => String(s.id) !== deletedId
      );
      setAllStories((prev) => prev.filter((s) => String(s.id) !== deletedId));
      setStories((prev) => {
        const next = prev.filter((s) => String(s.id) !== deletedId);
        persistStoriesSafe(next);
        return next;
      });
      try {
        for (const cacheKey of ['eva_stories_cache', 'eva_persisted_stories']) {
          const raw = localStorage.getItem(cacheKey);
          if (!raw) continue;
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            localStorage.setItem(
              cacheKey,
              JSON.stringify(parsed.filter((s: any) => String(s?.id || '') !== deletedId))
            );
          }
        }
      } catch {}
      if (pendingOptimisticStoriesRef.current.length === 0) {
        setOptimisticHasActiveStory(false);
      }
    };
    window.addEventListener('eva_story_deleted', handleGlobalStoryDeleted);
    return () => window.removeEventListener('eva_story_deleted', handleGlobalStoryDeleted);
  }, [persistStoriesSafe]);

  // Realtime Following state per currentUser (strictly accepted follows)
  const [followingIds, setFollowingIds] = useState<Set<string>>(() => {
    try {
      const stored = localStorage.getItem(`eva_following_${getStoredCurrentUserId()}`);
      return stored ? new Set(JSON.parse(stored)) : new Set();
    } catch {
      return new Set();
    }
  });

  // Pending outgoing follow requests per currentUser (`status = 'pending'`)
  const [pendingFollowingIds, setPendingFollowingIds] = useState<Set<string>>(() => {
    try {
      const stored = localStorage.getItem(`eva_pending_following_${getStoredCurrentUserId()}`);
      return stored ? new Set(JSON.parse(stored)) : new Set();
    } catch {
      return new Set();
    }
  });

  // Keep context follow/pending sets synchronized when ProfileScreen or FollowRequestsSection dispatches changes
  useEffect(() => {
    const handleFollowSyncEvent = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (!detail?.targetUserId) return;
      const targetId = String(detail.targetUserId);
      const status: FollowRelationStatus | undefined = detail.followStatus;

      if (status) {
        setFollowingIds((prev) => {
          const next = new Set(prev);
          if (status === 'accepted') next.add(targetId);
          else next.delete(targetId);
          try {
            if (currentUserId) {
              localStorage.setItem(`eva_following_${currentUserId}`, JSON.stringify(Array.from(next)));
            }
          } catch {}
          return next;
        });
        setPendingFollowingIds((prev) => {
          const next = new Set(prev);
          if (status === 'pending') next.add(targetId);
          else next.delete(targetId);
          try {
            if (currentUserId) {
              localStorage.setItem(`eva_pending_following_${currentUserId}`, JSON.stringify(Array.from(next)));
            }
          } catch {}
          return next;
        });
      }
    };
    window.addEventListener('eva_follow_changed', handleFollowSyncEvent);
    return () => window.removeEventListener('eva_follow_changed', handleFollowSyncEvent);
  }, [currentUserId]);

  const [onlineUserIds, setOnlineUserIds] = useState<string[]>([]);

  // Synchronize onlineUserIds from the unified PresenceProvider (`bisho-online-presence` channel)
  useEffect(() => {
    const handlePresenceSync = (event: Event) => {
      const detail = (event as CustomEvent<{ onlineIds?: string[] }>)?.detail;
      if (Array.isArray(detail?.onlineIds)) {
        setOnlineUserIds(detail.onlineIds);
      }
    };

    window.addEventListener('eva_presence_sync', handlePresenceSync as EventListener);
    return () => {
      window.removeEventListener('eva_presence_sync', handlePresenceSync as EventListener);
    };
  }, []);

  // Sync mutes and blocks when currentUserId changes
  useEffect(() => {
    if (!currentUserId) return;
    try {
      const storedMutes = localStorage.getItem(`eva_mutes_${currentUserId}`);
      setMutedUserIds(storedMutes ? new Set(JSON.parse(storedMutes)) : new Set());
      const storedBlocks = localStorage.getItem(`eva_blocks_${currentUserId}`);
      setBlockedUserIds(storedBlocks ? new Set(JSON.parse(storedBlocks)) : new Set());
    } catch {}

    const client = getSupabaseClient(supabaseConfig);
    if (supabaseConfig.mode === 'live' && client) {
      void client
        .from('eva_mutes')
        .select('*')
        .then(
          ({ data, error }) => {
            if (!error && Array.isArray(data) && data.length > 0) {
              setMutedUserIds((prev) => {
                const next = new Set(prev);
                data.forEach((row: any) => {
                  const mId = row.muted_id || row.muted_user_id || row.target_id;
                  if (mId && String(row.user_id) === String(currentUserId)) next.add(String(mId));
                });
                return next;
              });
            }
          },
          () => {}
        );

      // Block sync is handled cleanly in unified fetchBlocks below (supports both UUID and non-UUID string IDs)

      // Hydrate accepted vs pending follows strictly (only status !== 'pending' counts as following)
      void (async () => {
        try {
          const fetchFollowRows = async (tableName: 'follows' | 'eva_follows') => {
            if (tableName === 'follows') {
              const withStatus = await client
                .from('follows')
                .select('following_id, status')
                .eq('follower_id', String(currentUserId));
              if (!withStatus.error && Array.isArray(withStatus.data)) {
                return { ok: true, rows: withStatus.data };
              }
            }
            const plain = await client
              .from(tableName)
              .select('following_id')
              .eq('follower_id', String(currentUserId));
            if (!plain.error && Array.isArray(plain.data)) {
              return { ok: true, rows: plain.data };
            }
            return { ok: false, rows: [] as any[] };
          };

          const [stdRes, evaRes] = await Promise.all([
            fetchFollowRows('follows'),
            fetchFollowRows('eva_follows'),
          ]);

          if (!stdRes.ok && !evaRes.ok) return;

          const acceptedSet = new Set<string>();
          const pendingSet = new Set<string>();

          // Primary source: `follows` (authoritative for pending vs accepted)
          stdRes.rows.forEach((row: any) => {
            const fid = row?.following_id ? String(row.following_id) : '';
            if (!fid) return;
            if (row?.status === 'pending') {
              pendingSet.add(fid);
            } else {
              acceptedSet.add(fid);
            }
          });

          // Secondary source: `eva_follows` (never override a pending row from `follows`)
          evaRes.rows.forEach((row: any) => {
            const fid = row?.following_id ? String(row.following_id) : '';
            if (!fid) return;
            if (row?.status === 'pending') {
              if (!acceptedSet.has(fid)) pendingSet.add(fid);
            } else if (!pendingSet.has(fid)) {
              acceptedSet.add(fid);
            }
          });

          setFollowingIds(acceptedSet);
          setPendingFollowingIds(pendingSet);
          try {
            localStorage.setItem(`eva_following_${currentUserId}`, JSON.stringify(Array.from(acceptedSet)));
            localStorage.setItem(`eva_pending_following_${currentUserId}`, JSON.stringify(Array.from(pendingSet)));
          } catch {}

          setCurrentUser((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              stats: {
                ...prev.stats,
                followingCount: acceptedSet.size,
              },
            };
          });
        } catch {}
      })();
    }

    // Fetch bidirectional blocks from BOTH `blocks` and string-safe `eva_blocks`
    const sb = supabase || client;
    if (!sb) return;

    const fetchBlocks = async () => {
      try {
        const myIdStr = String(currentUserId || '').trim();
        if (!myIdStr) return;

        const [blocksRes, evaBlocksRes] = await Promise.allSettled([
          isValidUuid(myIdStr)
            ? sb
                .from('blocks')
                .select('blocker_id, blocked_id')
                .or(`blocker_id.eq.${myIdStr},blocked_id.eq.${myIdStr}`)
            : Promise.resolve({ data: null, error: null }),
          sb
            .from('eva_blocks')
            .select('blocker_id, blocked_id')
            .or(`blocker_id.eq.${myIdStr},blocked_id.eq.${myIdStr}`),
        ]);

        const localStored: string[] = (() => {
          try {
            return JSON.parse(localStorage.getItem(`eva_blocks_${myIdStr}`) || '[]').map(String);
          } catch {
            return [];
          }
        })();

        const byMeDb: string[] = [];
        const blockedMeDb: string[] = [];
        let anyQuerySucceeded = false;

        if (
          blocksRes.status === 'fulfilled' &&
          !blocksRes.value.error &&
          Array.isArray(blocksRes.value.data)
        ) {
          anyQuerySucceeded = true;
          blocksRes.value.data.forEach((record: any) => {
            const blocker = String(record.blocker_id || '').trim();
            const blocked = String(record.blocked_id || '').trim();
            if (blocker === myIdStr && blocked) {
              byMeDb.push(blocked);
            } else if (blocked === myIdStr && blocker) {
              blockedMeDb.push(blocker);
            }
          });
        }

        if (
          evaBlocksRes.status === 'fulfilled' &&
          !evaBlocksRes.value.error &&
          Array.isArray(evaBlocksRes.value.data)
        ) {
          anyQuerySucceeded = true;
          evaBlocksRes.value.data.forEach((record: any) => {
            const blocker = String(record.blocker_id || record.user_id || '').trim();
            const blocked = String(record.blocked_id || '').trim();
            if (blocker === myIdStr && blocked) {
              byMeDb.push(blocked);
            } else if (blocked === myIdStr && blocker) {
              blockedMeDb.push(blocker);
            }
          });
        }

        if (anyQuerySucceeded) {
          const nextByMe = Array.from(new Set(byMeDb));
          const nextBlockedMe = Array.from(new Set(blockedMeDb));
          const merged = Array.from(new Set([...nextByMe, ...nextBlockedMe]));
          const mergedSet = new Set(merged);
          setBlockedByMeIds(new Set(nextByMe));
          setBlockedMeIds(new Set(nextBlockedMe));
          setBlockedUsers(merged);
          setBlockedUserIds(mergedSet);
          if (mergedSet.size > 0) {
            setPosts((prev) => prev.filter((p) => !mergedSet.has(String(p.authorId || p.author?.id || ''))));
            setReels((prev) => prev.filter((r) => !mergedSet.has(String(r.authorId || r.user_id || r.author?.id || ''))));
            setStories((prev) => prev.filter((s) => !mergedSet.has(String(s.authorId || (s as any).user_id || ''))));
            setAllStories((prev) => prev.filter((s: any) => !mergedSet.has(String(s.user_id || s.authorId || ''))));
          }
          try {
            localStorage.setItem(`eva_blocks_${myIdStr}`, JSON.stringify(nextByMe));
            window.dispatchEvent(new CustomEvent('bisho_blocks_updated', { detail: { blockedIds: merged } }));
          } catch {}
        } else if (localStored.length > 0) {
          setBlockedByMeIds(new Set(localStored));
          setBlockedUsers(localStored);
          setBlockedUserIds(new Set(localStored));
        }
      } catch {
        // Fallback if blocks table is not yet created
      }
    };

    void fetchBlocks();

    const blocksChannel = sb
      .channel(`realtime_blocks_${currentUserId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'blocks' },
        () => {
          void fetchBlocks();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'eva_blocks' },
        () => {
          void fetchBlocks();
        }
      )
      .subscribe();

    return () => {
      void sb.removeChannel(blocksChannel);
    };
  }, [currentUserId, supabaseConfig]);

  const dismissLiveNotification = useCallback(() => {
    setLiveNotification(null);
  }, []);

    const mutedUserIdsRef = useRef(mutedUserIds);
  useEffect(() => {
    mutedUserIdsRef.current = mutedUserIds;
  }, [mutedUserIds]);

  // Sync isolated user interaction states (Strict per-user Likes & Notifications with Limit 15 & Two-Step Join)
  const fetchNotifications = useCallback(async () => {
    if (!currentUserId) return;

    // 1. Read local backup from localStorage
    const storedLocalNotifs = getStoredLocalNotifications(currentUserId);
    if (storedLocalNotifs.length > 0) {
      setNotifications((prev) => (prev.length === 0 ? storedLocalNotifs.slice(0, 15) : prev));
    }

    const client = getSupabaseClient(supabaseConfig);
    if (supabaseConfig.mode === 'live' && client && isValidUuid(currentUserId)) {
      try {
        // Step 1: Query eva_notifications filtered by recipient_id, ordered by created_at desc, limit 20
        const { data: tableNotifs, error } = await client
          .from('eva_notifications')
          .select('*')
          .eq('recipient_id', currentUserId)
          .order('created_at', { ascending: false })
          .limit(20);

        if (error) {
          console.warn('Fetch Notifications Info:', error);
          return;
        }

        if (tableNotifs) {
          let parsedTableNotifs: EvaNotification[] = tableNotifs.map(normalizeNotification);

          // Step 2: Extract unique actor_id values and fetch user profiles from eva_users
          const actorIds = Array.from(
            new Set(
              parsedTableNotifs
                .map((n) => String(n.actorId || '').trim())
                .filter((id) => Boolean(id) && id !== 'undefined' && id !== 'null')
            )
          );

          if (actorIds.length > 0) {
            const { data: usersData } = await client
              .from('eva_users')
              .select('*')
              .in('id', actorIds);

            if (usersData && Array.isArray(usersData) && usersData.length > 0) {
              const userMap: Record<string, any> = {};
              usersData.forEach((u: any) => {
                if (u && u.id) userMap[String(u.id)] = u;
              });

              parsedTableNotifs = parsedTableNotifs.map((n) => {
                const u = userMap[String(n.actorId)];
                if (!u) return n;
                return {
                  ...n,
                  actorName: u.username || u.name || u.handle || n.actorName,
                  actorAvatar: u.avatar || u.avatar_url || n.actorAvatar,
                };
              });
            }
          }

          setNotifications(() => {
            const sorted = parsedTableNotifs
              .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
              .slice(0, 20);
            saveStoredLocalNotifications(currentUserId, sorted);
            setCached('eva_persisted_notifications', sorted);
            return sorted;
          });
        }
      } catch (err) {
        console.warn('Error fetching notifications:', err);
      }
    }
  }, [currentUserId, supabaseConfig]);

  useEffect(() => {
    const uid = currentUserId || 'guest';
    const userPostLikes = getStoredUserLikes(uid, 'posts');
    const userReelLikes = getStoredUserLikedReels(uid);

    setPosts((prev) =>
      prev.map((p) => ({
        ...p,
        isLikedByMe: userPostLikes.has(p.id),
      }))
    );

    setReels((prev) =>
      prev.map((r) => {
        const likedByList = Array.isArray(r.likedBy) ? r.likedBy : [];
        const isCurrentlyLiked = Boolean(
          userReelLikes.has(String(r.id)) ||
          (currentUserId && likedByList.includes(currentUserId)) ||
          r.isLikedByMe ||
          (r as any).isLiked
        );
        return {
          ...r,
          isLikedByMe: isCurrentlyLiked,
          isLiked: isCurrentlyLiked,
          likedBy: isCurrentlyLiked && currentUserId && !likedByList.includes(currentUserId)
            ? [...likedByList, currentUserId]
            : likedByList,
        };
      })
    );

    void fetchNotifications();
  }, [currentUserId, activeTab, fetchNotifications]);

  useEffect(() => {
    const handleUploadErrorEvent = (e: any) => {
      const rawError = String(e.detail?.error || e.detail?.task?.error || 'حدث خطأ غير متوقع');
      const formattedTitle = rawError.startsWith('فشل النشر') ? rawError : `فشل النشر: ${rawError}`;
      const desc = e.detail?.task?.error || rawError;
      showToast(formattedTitle, desc !== formattedTitle ? desc : undefined, 'error');
    };
    const handleGlobalPostLikeUpdated = (e: any) => {
      const { postId, isLiked, likesCount } = e.detail || {};
      if (!postId) return;
      setPosts((prev) =>
        prev.map((p) =>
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
        )
      );
    };
    window.addEventListener('eva_upload_error', handleUploadErrorEvent);
    window.addEventListener('eva_post_like_updated', handleGlobalPostLikeUpdated);
    return () => {
      window.removeEventListener('eva_upload_error', handleUploadErrorEvent);
      window.removeEventListener('eva_post_like_updated', handleGlobalPostLikeUpdated);
    };
  }, [showToast]);

  // showToast and dismissToast moved to top of context provider

  const toggleLanguage = useCallback(() => {
    setLang((prev) => {
      const next = prev === 'ar' ? 'en' : 'ar';
      document.documentElement.dir = next === 'ar' ? 'rtl' : 'ltr';
      document.documentElement.lang = next;
      return next;
    });
  }, []);

  // Compute Current User object (No fallback to mock or guest user)
  const baseActiveUser: EvaUser | null = currentUser
    ? users.find((u) => u.id === currentUser.id) || currentUser
    : (currentUserId ? users.find((u) => u.id === currentUserId) || null : null);

  const activeUserObject: EvaUser | null = React.useMemo(() => {
    if (!baseActiveUser) return null;
    return {
      ...baseActiveUser,
      following: Array.from(followingIds),
    };
  }, [baseActiveUser, followingIds]);

  // Sync state to local storage
  const syncState = useCallback(
    (data: {
      users?: EvaUser[];
      posts?: EvaPost[];
      stories?: EvaStory[];
      comments?: EvaComment[];
      notifications?: EvaNotification[];
      reports?: EvaReport[];
      auditLogs?: EvaAuditLog[];
      chatMessages?: EvaChatMessage[];
      reels?: EvaReel[];
    }) => {
      saveAllLocalData(data);
    },
    []
  );

  // Keep users ref for Realtime callback without triggering re-subscriptions
  const usersRef = useRef(users);
  useEffect(() => {
    usersRef.current = users;
  }, [users]);

  // Refresh dataset from Supabase or Local Storage
  const refreshData = useCallback(async (isSilent = false) => {
    if (shouldSkipNetworkRequest('global')) {
      if (!isSilent) setIsLoading(false);
      return;
    }
    if (!isSilent) {
      setIsLoading(true);
    }
    const currentConfig = getStoredConfig();
    const client = getSupabaseClient(currentConfig);

    const activeUid = String(currentUserRef.current?.id || activeSessionUserIdRef.current || '').trim();

    try {
      if (currentConfig.mode === 'live' && client) {
        const [uRes, pRes, rRes, aRes, mRes, rlRes, nRes] = await Promise.all([
          client.from('eva_users').select('*').order('created_at', { ascending: false }).limit(20),
          client
            .from('eva_posts')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(15),
          client.from('eva_reports').select('*').order('created_at', { ascending: false }).limit(20),
          client.from('eva_audit_logs').select('*').order('timestamp', { ascending: false }).limit(20),
          activeUid
            ? client
                .from('eva_messages')
                .select('*')
                .or(`sender_id.eq.${activeUid},receiver_id.eq.${activeUid}`)
                .order('created_at', { ascending: false })
                .limit(80)
            : Promise.resolve({ data: [] as any[], error: null }),
          client.from('eva_reels').select('*').order('created_at', { ascending: false }).limit(20),
          isValidUuid(activeUid)
            ? client.from('eva_notifications').select('*').eq('recipient_id', activeUid).order('created_at', { ascending: false }).limit(20)
            : Promise.resolve({ data: [] as any[], error: null }),
        ]);

        const local = loadAllLocalData();
        let loadedUsers = local.users;

        if (uRes.data && uRes.data.length > 0) {
          loadedUsers = uRes.data.map(normalizeUser);
        }
        const uniqueUsersMap = new Map<string, EvaUser>();
        for (const u of loadedUsers) {
          if (u?.id) uniqueUsersMap.set(String(u.id), u);
        }
        loadedUsers = Array.from(uniqueUsersMap.values());
        setUsers(loadedUsers);

        let remoteFetchedPosts: EvaPost[] = [];
        if (pRes.error || !pRes.data || pRes.data.length === 0) {
          const fallbackPostsRes = await client
            .from('posts')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(15);
          if (!fallbackPostsRes.error && fallbackPostsRes.data && fallbackPostsRes.data.length > 0) {
            remoteFetchedPosts = fallbackPostsRes.data
              .filter((p: any) => !isPixabayOrExternalItem(p))
              .map((p: any) =>
                normalizePost(p, loadedUsers.find((u) => u.id === (p.author_id || p.authorId || p.user_id)))
              );
          }
        } else if (pRes.data && pRes.data.length > 0) {
          remoteFetchedPosts = pRes.data
            .filter((p: any) => !isPixabayOrExternalItem(p))
            .map((p: any) =>
              normalizePost(p, loadedUsers.find((u) => u.id === (p.author_id || p.authorId || p.user_id)))
            );
        }

        // Supabase remote fetched posts are authoritative Single Source of Truth
        const postsMap = new Map<string, EvaPost>();
        remoteFetchedPosts.forEach((p) => {
          if (p && p.id) postsMap.set(String(p.id), p);
        });
        (local.posts || []).forEach((p) => {
          if (p && p.id && !postsMap.has(String(p.id))) {
            postsMap.set(String(p.id), p);
          }
        });

        let hydratedContextPosts = Array.from(postsMap.values());
        const contextPostIds = hydratedContextPosts.map((p) => String(p.id)).filter(Boolean);
        if (contextPostIds.length > 0) {
          try {
            const [uLikesRes, aLikesRes] = await Promise.allSettled([
              currentUserId
                ? client.from('eva_post_likes').select('post_id').eq('user_id', currentUserId).in('post_id', contextPostIds)
                : Promise.resolve({ data: null, error: null }),
              client.from('eva_post_likes').select('post_id').in('post_id', contextPostIds).limit(1000),
            ]);
            const likedPostIds = new Set<string>();
            const hasUserLikes =
              Boolean(currentUserId) &&
              uLikesRes.status === 'fulfilled' &&
              !uLikesRes.value?.error &&
              Array.isArray(uLikesRes.value?.data);
            if (hasUserLikes) {
              (uLikesRes as PromiseFulfilledResult<any>).value.data.forEach((row: any) => {
                if (row?.post_id) likedPostIds.add(String(row.post_id));
              });
            }
            const countsMap = new Map<string, number>();
            const hasCounts =
              aLikesRes.status === 'fulfilled' &&
              !aLikesRes.value?.error &&
              Array.isArray(aLikesRes.value?.data);
            if (hasCounts) {
              (aLikesRes as PromiseFulfilledResult<any>).value.data.forEach((row: any) => {
                if (row?.post_id) {
                  const pid = String(row.post_id);
                  countsMap.set(pid, (countsMap.get(pid) || 0) + 1);
                }
              });
            }
            hydratedContextPosts = hydratedContextPosts.map((p) => {
              const pid = String(p.id);
              const nextCount = hasCounts ? (countsMap.get(pid) ?? 0) : p.likesCount;
              const nextLiked = hasUserLikes
                ? likedPostIds.has(pid)
                : Boolean(p.userHasLiked ?? p.user_has_liked ?? p.isLikedByMe);
              return {
                ...p,
                likesCount: nextCount,
                likes_count: nextCount,
                userHasLiked: nextLiked,
                user_has_liked: nextLiked,
                isLikedByMe: nextLiked,
              };
            });
          } catch {}
        }

        setPosts((prev) => {
          const mergedMap = new Map<string, EvaPost>();
          hydratedContextPosts.forEach((p) => {
            if (p?.id) mergedMap.set(String(p.id), p);
          });
          // Preserve any newly published confirmed posts from the current session if an in-flight refresh raced ahead
          prev.forEach((p) => {
            if (p?.id && !mergedMap.has(String(p.id)) && !isPixabayOrExternalItem(p)) {
              mergedMap.set(String(p.id), p);
            }
          });
          return Array.from(mergedMap.values()).sort(
            (a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || '')
          );
        });

        try {
          const cutoff24hIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
          const { data: dbStories, error: dbStoriesErr } = await client
            .from('stories')
            .select('*')
            .gte('created_at', cutoff24hIso)
            .order('created_at', { ascending: false })
            .limit(40);

          if (dbStoriesErr && dbStoriesErr.code !== 'PGRST205') {
            console.warn("STORY FETCH NOTICE:", dbStoriesErr.message);
          }

          let rawStories: any[] = Array.isArray(dbStories) ? [...dbStories] : [];
          try {
            const { data: evaStories, error: evaStoriesErr } = await client
              .from('eva_stories')
              .select('*')
              .gte('created_at', cutoff24hIso)
              .order('created_at', { ascending: false })
              .limit(40);
            if (evaStoriesErr && evaStoriesErr.code !== 'PGRST205') {
              console.warn("EVA_STORIES FETCH NOTICE:", evaStoriesErr.message);
            }
            if (Array.isArray(evaStories) && evaStories.length > 0) {
              rawStories.push(...evaStories);
            }
          } catch {}

          const recentStories = filterRecentStories24h(rawStories);
          console.log('Fetched Global Stories (24h):', recentStories);

          if (recentStories.length > 0) {
            const storyUserIds = Array.from(new Set(recentStories.map((s: any) => String(s.user_id || s.authorId || '')).filter(Boolean)));
            const profileMap = new Map<string, any>();
            const uuidStoryUserIds = storyUserIds.filter((id) => isValidUuid(id));
            try {
              const [pRes, euRes] = await Promise.allSettled([
                uuidStoryUserIds.length > 0
                  ? client.from('profiles').select('id, username, avatar_url').in('id', uuidStoryUserIds)
                  : Promise.resolve({ data: null, error: null }),
                client.from('eva_users').select('id, username, avatar_url, avatar').in('id', storyUserIds),
              ]);
              if (pRes.status === 'fulfilled' && Array.isArray(pRes.value.data)) {
                pRes.value.data.forEach((p: any) => { if (p?.id) profileMap.set(String(p.id), p); });
              }
              if (euRes.status === 'fulfilled' && Array.isArray(euRes.value.data)) {
                euRes.value.data.forEach((u: any) => { if (u?.id && !profileMap.has(String(u.id))) profileMap.set(String(u.id), u); });
              }
            } catch {}

            const enrichedAll: any[] = [];
            const mappedStories: EvaStory[] = recentStories.map((s: any) => {
              const uid = String(s.user_id || s.authorId || '');
              const pData = profileMap.get(uid);
              const matchedUser = loadedUsers.find((u) => String(u.id) === uid);
              const resolvedName =
                pData?.display_name ||
                pData?.username ||
                pData?.name ||
                matchedUser?.username ||
                s.user_name ||
                'مستخدم';
              const resolvedAvatar = s.user_avatar || pData?.avatar_url || pData?.avatar || matchedUser?.avatar || '';
              const storyAuthor = matchedUser || {
                id: uid,
                username: resolvedName,
                avatar: resolvedAvatar,
              };
              const edits = extractStoryEdits(s);
              const enrichedRow = {
                ...s,
                user_id: uid,
                user_name: resolvedName,
                user_avatar: resolvedAvatar,
                filter_css: edits.filterCss,
                filterCss: edits.filterCss,
                overlays: edits.overlays.length > 0 ? toLegacyStoryOverlays(edits.overlays) : undefined,
              };
              enrichedAll.push(enrichedRow);
              return {
                ...enrichedRow,
                id: String(s.id),
                authorId: uid,
                author: storyAuthor as any,
                mediaUrl: s.media_url || s.mediaUrl,
                media_url: s.media_url || s.mediaUrl,
                caption: edits.cleanCaption || undefined,
                createdAt: s.created_at || s.createdAt,
                created_at: s.created_at || s.createdAt,
                isViewed: false,
              };
            });
            setAllStories(enrichedAll);
            setStories(mappedStories);
          } else {
            const validLocal = filterRecentStories24h(local.stories || []);
            setAllStories(validLocal);
            setStories(validLocal);
          }
        } catch {
          const validLocal = filterRecentStories24h(local.stories || []);
          setAllStories(validLocal);
          setStories(validLocal);
        }
        setComments(local.comments);

        if (nRes?.data && nRes.data.length > 0) {
          const parsedFetched = nRes.data.map(normalizeNotification);
          setNotifications((prev) => {
            const ids = new Set(prev.map(p => p.id));
            const combined = [...prev];
            parsedFetched.forEach(item => {
              if (!ids.has(item.id)) {
                combined.push(item);
              } else {
                const idx = combined.findIndex(c => c.id === item.id);
                if (idx !== -1) {
                  combined[idx] = { ...combined[idx], ...item };
                }
              }
            });
            const sorted = combined.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
            if (currentUserId) {
              saveStoredLocalNotifications(currentUserId, sorted);
            }
            return sorted;
          });
        } else {
          setNotifications(local.notifications);
        }

        let rawMessagesData = Array.isArray(mRes?.data) ? [...mRes.data] : [];
        let activeMsgTable: 'eva_messages' | 'messages' = 'eva_messages';
        if (activeUid && (rawMessagesData.length === 0 || mRes?.error)) {
          try {
            const fallbackEvaRes = await client
              .from('eva_messages')
              .select('*')
              .or(`sender_id.eq.${activeUid},receiver_id.eq.${activeUid}`)
              .order('created_at', { ascending: false })
              .limit(80);
            if (fallbackEvaRes?.data && fallbackEvaRes.data.length > 0) {
              rawMessagesData = [...fallbackEvaRes.data];
            } else {
              const fbMsgTableRes = await client
                .from('messages')
                .select('*')
                .or(`sender_id.eq.${activeUid},receiver_id.eq.${activeUid}`)
                .order('created_at', { ascending: false })
                .limit(80);
              if (fbMsgTableRes?.data && fbMsgTableRes.data.length > 0) {
                activeMsgTable = 'messages';
                rawMessagesData = [...fbMsgTableRes.data];
              }
            }
          } catch {
            // ignore
          }
        }

        // Also fetch all unread incoming messages for accurate initial unread badges
        if (activeUid) {
          try {
            const unreadIncomingRes = await client
              .from(activeMsgTable)
              .select('*')
              .eq('receiver_id', activeUid)
              .eq('is_read', false)
              .order('created_at', { ascending: false })
              .limit(200);
            if (Array.isArray(unreadIncomingRes?.data) && unreadIncomingRes.data.length > 0) {
              const existingIds = new Set(rawMessagesData.map((r: any) => String(r?.id || '')));
              for (const row of unreadIncomingRes.data) {
                if (row?.id && !existingIds.has(String(row.id))) {
                  rawMessagesData.push(row);
                  existingIds.add(String(row.id));
                }
              }
            }
          } catch {
            // ignore
          }
        }

        if (!activeUid) {
          setChatMessages([]);
        } else if (rawMessagesData.length > 0) {
          const cleanMsgs = rawMessagesData
            .map(normalizeMessage)
            .filter((m) => !isNotificationPayload(m.text))
            .filter((m, idx, arr) => idx === arr.findIndex((x) => String(x.id) === String(m.id)))
            .sort(
              (a, b) =>
                new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()
            );
          setChatMessages(cleanMsgs);
          saveAllLocalData({ chatMessages: cleanMsgs });
        } else {
          setChatMessages([]);
        }

        // Fetch reels via Permanent Dual-Storage Service (Guarantees Strict Persistence & Zero Reset)
        const dualReels = await loadDualStorageReels(loadedUsers);
        const mergedReels = mergePermanentReels(dualReels);
        setReels(mergedReels);

        if (rRes.data && rRes.data.length > 0) {
          setReports(rRes.data.map(normalizeReport));
        } else {
          setReports(local.reports);
        }

        if (aRes.data && aRes.data.length > 0) {
          setAuditLogs(aRes.data.map(normalizeAuditLog));
        } else {
          setAuditLogs(local.auditLogs);
        }
      } else {
        const local = loadAllLocalData();
        setUsers(local.users);
        setPosts(local.posts);
        setStories(local.stories);
        setComments(local.comments);
        setNotifications(activeUid ? local.notifications : []);
        setReports(local.reports);
        setAuditLogs(local.auditLogs);
        setChatMessages(
          activeUid
            ? (local.chatMessages || []).filter(
                (m) =>
                  !isNotificationPayload(m.text) &&
                  (String(m.senderId) === activeUid || String(m.receiverId) === activeUid)
              )
            : []
        );
        setReels(mergePermanentReels(local.reels || []));
      }
    } catch (err) {
      console.error('Error fetching Supabase data:', err);
      const local = loadAllLocalData();
      setUsers(local.users);
      setPosts(local.posts);
      setStories(local.stories);
      setComments(local.comments);
      setNotifications(activeUid ? local.notifications : []);
      setReports(local.reports);
      setAuditLogs(local.auditLogs);
      setChatMessages(
        activeUid
          ? (local.chatMessages || []).filter(
              (m) =>
                !isNotificationPayload(m.text) &&
                (String(m.senderId) === activeUid || String(m.receiverId) === activeUid)
            )
          : []
      );
      setReels(local.reels);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // 2. MASTER BACKGROUND SYNC (Stale-While-Revalidate without UI interruption)
  const refreshAllData = useCallback(async () => {
    if (shouldSkipNetworkRequest('global')) return;
    const client = supabase || getSupabaseClient(supabaseConfig);
    if (!client) return;

    try {
      const [postsRes, reelsRes, notifsRes, msgsRes, likesRes] = await Promise.allSettled([
        client
          .from('eva_posts')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(15),
        client.from('eva_reels').select('*').order('created_at', { ascending: false }).limit(20),
        isValidUuid(currentUser?.id)
          ? client.from('eva_notifications').select('*').eq('recipient_id', currentUser.id).order('created_at', { ascending: false }).limit(15)
          : Promise.resolve({ data: [] }),
        currentUser?.id
          ? client.from('eva_messages').select('*').or(`sender_id.eq.${currentUser.id},receiver_id.eq.${currentUser.id}`).order('created_at', { ascending: false }).limit(80)
          : Promise.resolve({ data: [] }),
        currentUser?.id
          ? client.from('eva_reel_likes').select('reel_id').eq('user_id', currentUser.id).limit(20)
          : Promise.resolve({ data: [] })
      ]);

      if (postsRes.status === 'fulfilled' && (postsRes.value as any).data && (postsRes.value as any).data.length > 0) {
        const fetchedPosts = (postsRes.value as any).data
          .filter((p: any) => !isPixabayOrExternalItem(p))
          .map((p: any) => normalizePost(p));
        setPosts(prev => {
          const merged = [...fetchedPosts, ...prev]
            .filter((p) => !isPixabayOrExternalItem(p))
            .filter((p, i, s) => i === s.findIndex(x => x.id === p.id));
          setCached('eva_persisted_posts', merged);
          return merged;
        });
      }

      if (reelsRes.status === 'fulfilled' && (reelsRes.value as any).data && (reelsRes.value as any).data.length > 0) {
        const fetchedReels = (reelsRes.value as any).data
          .filter((r: any) => !isPixabayOrExternalItem(r))
          .map((r: any) => normalizeReel(r));
        setReels(prev => {
          const merged = [...fetchedReels, ...prev]
            .filter((r) => !isPixabayOrExternalItem(r))
            .filter((r, i, s) => i === s.findIndex(x => x.id === r.id));
          setCached('eva_persisted_reels', merged);
          return merged;
        });
      }

      if (msgsRes.status === 'fulfilled' && (msgsRes.value as any).data && (msgsRes.value as any).data.length > 0) {
        const fetchedMsgs = (msgsRes.value as any).data
          .map(normalizeMessage)
          .filter((m: any) => !isNotificationPayload(m.text));
        setChatMessages(prev => {
          const byId = new Map<string, EvaChatMessage>();
          prev.forEach((m) => byId.set(String(m.id), m));
          fetchedMsgs.forEach((m: EvaChatMessage) => {
            const existing = byId.get(String(m.id));
            byId.set(
              String(m.id),
              existing ? { ...existing, ...m, isRead: Boolean(existing.isRead || m.isRead) } : m
            );
          });
          const merged = Array.from(byId.values()).sort(
            (a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()
          );
          setCached('eva_persisted_messages', merged);
          return merged;
        });
      }

      if (notifsRes.status === 'fulfilled' && (notifsRes.value as any).data && (notifsRes.value as any).data.length > 0) {
        let fetchedNotifs: EvaNotification[] = (notifsRes.value as any).data.map(normalizeNotification);
        const actorIds = Array.from(
          new Set(
            fetchedNotifs
              .map((n) => String(n.actorId || '').trim())
              .filter((id) => Boolean(id) && id !== 'undefined' && id !== 'null')
          )
        );
        if (actorIds.length > 0) {
          try {
            const { data: usersData } = await client.from('eva_users').select('*').in('id', actorIds);
            if (usersData && Array.isArray(usersData)) {
              const userMap: Record<string, any> = {};
              usersData.forEach((u: any) => {
                if (u && u.id) userMap[String(u.id)] = u;
              });
              fetchedNotifs = fetchedNotifs.map((n) => {
                const u = userMap[String(n.actorId)];
                if (!u) return n;
                return {
                  ...n,
                  actorName: u.username || u.name || u.handle || n.actorName,
                  actorAvatar: u.avatar || u.avatar_url || n.actorAvatar,
                };
              });
            }
          } catch {}
        }
        setNotifications(fetchedNotifs.slice(0, 20));
        setCached('eva_persisted_notifications', fetchedNotifs.slice(0, 20));
      }

      if (likesRes.status === 'fulfilled' && (likesRes.value as any).data) {
        const likedIds: string[] = ((likesRes.value as any).data || []).map((row: any) => String(row.reel_id || row.target_id));
        const setIds = new Set<string>(likedIds);
        setMyLikesSet(setIds);
        setCached(`eva_likes_${currentUser?.id || 'guest'}`, likedIds);
      }
    } catch (err) {
      console.warn('Background sync complete with notice:', err);
    }
  }, [currentUser?.id, supabaseConfig]);

  // Keep global posts & reels state immediately synced on verified permanent deletions
  useEffect(() => {
    const onPostDeleted = (e: any) => {
      const deletedId = String(e?.detail?.postId || e?.detail?.id || '');
      if (!deletedId) return;
      setPosts((prev) => {
        if (!prev.some((p) => String(p.id) === deletedId)) return prev;
        const updated = prev.filter((p) => String(p.id) !== deletedId);
        syncState({ posts: updated });
        return updated;
      });
    };

    const onReelDeleted = (e: any) => {
      const deletedId = String(e?.detail?.reelId || e?.detail?.id || '');
      if (!deletedId) return;
      setReels((prev) => {
        if (!prev.some((r) => String(r.id) === deletedId)) return prev;
        const updated = prev.filter((r) => String(r.id) !== deletedId);
        syncState({ reels: updated });
        return updated;
      });
    };

    window.addEventListener('eva_post_deleted', onPostDeleted);
    window.addEventListener('eva_reel_deleted', onReelDeleted);
    return () => {
      window.removeEventListener('eva_post_deleted', onPostDeleted);
      window.removeEventListener('eva_reel_deleted', onReelDeleted);
    };
  }, []);

  // Unified Multi-Channel Realtime listener
  useEffect(() => {
    refreshAllData();

    const client = supabase || getSupabaseClient(supabaseConfig);
    if (!client || !currentUser?.id) return;

    const handleRealtimeMessageDelete = (payload: any) => {
      const deletedId = String(payload?.old?.id || '');
      if (!deletedId) return;
      setChatMessages((prev) => {
        if (!prev.some((m) => String(m.id) === deletedId)) return prev;
        const updated = prev.filter((m) => String(m.id) !== deletedId);
        setCached('eva_persisted_messages', updated);
        return updated;
      });
    };

    const handleRealtimeEvaInsert = (payload: any) => {
      const newMsg = normalizeMessage(payload.new);
      if (newMsg.receiverId === currentUser.id || newMsg.senderId === currentUser.id) {
        setChatMessages((prev) => {
          if (prev.some((m) => m.id === newMsg.id)) return prev;
          const updated = [...prev, newMsg];
          setCached('eva_persisted_messages', updated);
          return updated;
        });
      }
    };

    const realtimeChannel = client
      .channel(`eva_realtime_${currentUser.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'eva_messages', filter: `receiver_id=eq.${currentUser.id}` },
        handleRealtimeEvaInsert
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'eva_messages', filter: `sender_id=eq.${currentUser.id}` },
        handleRealtimeEvaInsert
      )
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'eva_messages' }, handleRealtimeMessageDelete)
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'messages' }, handleRealtimeMessageDelete)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'eva_notifications', filter: `recipient_id=eq.${currentUser.id}` },
        async (payload) => {
          if (!payload.new || String(payload.new.recipient_id) !== String(currentUser.id)) return;
          setUnreadCount((prev) => prev + 1);
          let newNotif = normalizeNotification(payload.new);
          if (String(newNotif.recipientId) === String(currentUser.id)) {
            if (newNotif.actorId && newNotif.actorId !== 'undefined' && newNotif.actorId !== 'null') {
              const cachedProfile = getCachedProfile(newNotif.actorId);
              const cachedActor = usersRef.current.find((u) => String(u.id) === String(newNotif.actorId));
              if (cachedProfile || cachedActor) {
                newNotif = {
                  ...newNotif,
                  actorName: cachedActor?.username || cachedProfile?.username || newNotif.actorName,
                  actorAvatar: cachedActor?.avatar || cachedProfile?.avatar || newNotif.actorAvatar,
                };
              } else {
                try {
                  const { data: u } = await client
                    .from('eva_users')
                    .select('id, username, handle, avatar, avatar_url')
                    .eq('id', newNotif.actorId)
                    .maybeSingle();
                  if (u) {
                    setCachedProfile(u.id, u);
                    newNotif = {
                      ...newNotif,
                      actorName: u.username || u.handle || newNotif.actorName,
                      actorAvatar: u.avatar || u.avatar_url || newNotif.actorAvatar,
                    };
                  }
                } catch {}
              }
            }
            setNotifications((prev) => {
              if (prev.some((n) => n.id === newNotif.id)) return prev;
              const updated = [newNotif, ...prev].slice(0, 30);
              setCached('eva_persisted_notifications', updated);
              return updated;
            });
          }
        }
      )
      // Note: eva_posts & eva_reels realtime are handled exclusively by dedicated channels below (zero duplicate subscriptions)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'stories' }, async (payload) => {
        const row = payload.new as any;
        if (!row || !row.id || !row.media_url) return;
        const createdMs = Date.parse(String(row.created_at || ''));
        if (Number.isFinite(createdMs) && Date.now() - createdMs > 24 * 60 * 60 * 1000) return;
        const storyUid = String(row.user_id || row.author_id || row.authorId || '');
        if (!storyUid) return;

        const cachedAuthor = getCachedProfile(storyUid);
        let authorName = row.user_name || row.author_name || cachedAuthor?.username || 'عضو вιѕнσ';
        let authorAvatar = row.user_avatar || row.author_avatar || cachedAuthor?.avatar || '';

        if (!cachedAuthor && (!row.user_name || !row.user_avatar)) {
          try {
            const { data: prof } = await client
              .from('profiles')
              .select('id, username, avatar_url')
              .eq('id', storyUid)
              .maybeSingle();
            if (prof) {
              setCachedProfile(prof.id, prof);
              authorName = prof.username || authorName;
              authorAvatar = prof.avatar_url || authorAvatar;
            } else {
              const { data: eu } = await client
                .from('eva_users')
                .select('id, username, avatar_url, avatar')
                .eq('id', storyUid)
                .maybeSingle();
              if (eu) {
                setCachedProfile(eu.id, eu);
                authorName = eu.username || authorName;
                authorAvatar = eu.avatar_url || eu.avatar || authorAvatar;
              }
            }
          } catch {}
        }

        const newStoryItem: EvaStory = {
          ...row,
          id: String(row.id),
          user_id: storyUid,
          user_name: authorName,
          user_avatar: authorAvatar,
          authorId: storyUid,
          author: {
            id: storyUid,
            username: authorName,
            avatar: authorAvatar,
          } as any,
          mediaUrl: row.media_url,
          media_url: row.media_url,
          caption: row.caption || undefined,
          createdAt: row.created_at || new Date().toISOString(),
          created_at: row.created_at || new Date().toISOString(),
          isViewed: false,
        };

        setAllStories((prev) => {
          if (prev.some((s) => String(s.id) === String(newStoryItem.id))) {
            return prev;
          }
          return [...prev, newStoryItem];
        });

        setStories((prev) => {
          if (prev.some((s) => String(s.id) === String(newStoryItem.id))) {
            return prev;
          }
          const next = [...prev, newStoryItem];
          persistStoriesSafe(next);
          return next;
        });

        window.dispatchEvent(new CustomEvent('eva_story_created', { detail: newStoryItem }));
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'stories' }, (payload) => {
        console.log("[STORY DIAGNOSTIC - 5. REALTIME EVENT RECEIVED]", payload);
        const row = payload.old as any;
        if (!row?.id) return;
        setAllStories((prev) => prev.filter((s) => String(s.id) !== String(row.id)));
        setStories((prev) => {
          const next = prev.filter((s) => String(s.id) !== String(row.id));
          persistStoriesSafe(next);
          return next;
        });
        window.dispatchEvent(new CustomEvent('eva_story_deleted', { detail: { id: row.id } }));
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'eva_stories' }, (payload) => {
        const row = payload.new as any;
        if (!row || !row.id || !row.media_url) return;
        const storyUid = String(row.user_id || row.author_id || '');
        if (!storyUid) return;
        const newStoryItem: any = {
          ...row,
          id: String(row.id),
          user_id: storyUid,
          authorId: storyUid,
          mediaUrl: row.media_url,
          media_url: row.media_url,
          createdAt: row.created_at || new Date().toISOString(),
          created_at: row.created_at || new Date().toISOString(),
        };
        setAllStories((prev) => {
          if (prev.some((s) => String(s.id) === String(newStoryItem.id))) {
            return prev;
          }
          return [...prev, newStoryItem];
        });
        window.dispatchEvent(new CustomEvent('eva_story_created', { detail: newStoryItem }));
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'eva_stories' }, (payload) => {
        const row = payload.old as any;
        if (!row?.id) return;
        setAllStories((prev) => prev.filter((s) => String(s.id) !== String(row.id)));
        setStories((prev) => {
          const next = prev.filter((s) => String(s.id) !== String(row.id));
          persistStoriesSafe(next);
          return next;
        });
        window.dispatchEvent(new CustomEvent('eva_story_deleted', { detail: { id: row.id } }));
      })
      .subscribe();

    return () => {
      client.removeChannel(realtimeChannel);
    };
  }, [currentUser?.id, refreshAllData, supabaseConfig]);

  // Initial mount: Direct background sync without blocking UI or artificial delays
  useEffect(() => {
    cleanCorruptedChatStorage();
    refreshData(true);
  }, [refreshData]);

  // Realtime subscription to Supabase posts with clean cleanup
  useEffect(() => {
    if (supabaseConfig.mode !== 'live') return;
    const client = getSupabaseClient(supabaseConfig);
    if (!client) return;

    const handleRealtimePostEvent = (payload: any) => {
      if (payload.eventType === 'INSERT' && payload.new) {
        const authorId = String(payload.new.author_id || payload.new.user_id || payload.new.authorId || '');
        const author = usersRef.current.find((u: EvaUser) => String(u.id) === authorId);
        const newPost = normalizePost(payload.new, author);
        setPosts((prev) => (prev.some((p) => String(p.id) === String(newPost.id)) ? prev : [newPost, ...prev]));
      } else if (payload.eventType === 'UPDATE' && payload.new) {
        const authorId = String(payload.new.author_id || payload.new.user_id || payload.new.authorId || '');
        const author = usersRef.current.find((u: EvaUser) => String(u.id) === authorId);
        const updatedPost = normalizePost(payload.new, author);
        setPosts((prev) => prev.map((p) => (String(p.id) === String(updatedPost.id) ? { ...p, ...updatedPost } : p)));
      } else if (payload.eventType === 'DELETE' && payload.old?.id) {
        const deletedId = String(payload.old.id);
        setPosts((prev) => prev.filter((p) => String(p.id) !== deletedId));
      }
    };

    const channel = client
      .channel('public:eva_posts_realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'eva_posts' },
        handleRealtimePostEvent
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'posts' },
        handleRealtimePostEvent
      )
      .subscribe();

    return () => {
      try {
        client.removeChannel(channel);
      } catch (err) {
        console.warn('Realtime channel cleanup error:', err);
      }
    };
  }, [supabaseConfig.mode, supabaseConfig.url, supabaseConfig.anonKey]);

  // Unified Smart Auth Gate for Guest Mode: opens AuthModal smoothly with contextual prompt
  const requireAuth = useCallback(
    (actionLabel?: string): boolean => {
      if (currentUserRef.current?.id) return true;
      setAuthPromptMessage(
        actionLabel && actionLabel.trim().length > 0
          ? actionLabel.trim()
          : 'سجّل دخولك للاستمرار والتفاعل في вιѕнσ'
      );
      setIsAuthModalOpenState(true);
      return false;
    },
    []
  );

  const setIsCreateHubOpen = useCallback(
    (open: boolean) => {
      if (open && !requireAuth('سجّل دخولك لنشر منشور أو Bishot جديد')) return;
      setIsCreateHubOpenState(open);
    },
    [requireAuth]
  );

  const setIsCreatePostOpen = useCallback(
    (open: boolean) => {
      if (open && !requireAuth('سجّل دخولك لنشر منشور جديد')) return;
      setIsCreatePostOpenState(open);
    },
    [requireAuth]
  );

  const setIsStoryCreatorOpen = useCallback(
    (open: boolean) => {
      if (open && !requireAuth('سجّل دخولك لإضافة قصة جديدة')) return;
      setIsStoryCreatorOpenState(open);
    },
    [requireAuth]
  );

  const setIsUploadReelOpen = useCallback(
    (open: boolean) => {
      if (open && !requireAuth('سجّل دخولك لنشر Bishot جديد')) return;
      setIsUploadReelOpenState(open);
    },
    [requireAuth]
  );

  const setActiveReportTarget = useCallback(
    (target: { type: 'post' | 'user'; id: string; name: string } | null) => {
      if (target && !requireAuth('سجّل دخولك للإبلاغ عن المحتوى')) return;
      setActiveReportTargetState(target);
    },
    [requireAuth]
  );

  // Direct navigate to chat with specified user
  const openChatWithUser = useCallback((user: EvaUser | null | undefined) => {
    if (!requireAuth('سجّل دخولك لفتح المحادثات والرسائل')) return;
    if (!user || !user.id) {
      showToast('خطأ: لم يتم تحديد المستخدم المستهدف', undefined, 'error');
      return;
    }
    const uid = String(user.id);
    if (!profileCacheRef.current[uid]?.user) {
      profileCacheRef.current[uid] = {
        ...(profileCacheRef.current[uid] || {}),
        user,
      };
    }
    setProfilesMap((prev) => ({ ...prev, [uid]: { ...(prev[uid] || {}), ...user } }));
    // Optimistically clear unread messages & badge the instant the user taps a conversation
    markChatAsReadRef.current(uid);
    pushNavigation({
      tab: 'chat',
      activeChatUserId: uid,
      activeChatUser: user,
      viewingProfileId: null,
      viewingProfileUser: null,
    });
  }, [requireAuth, showToast, pushNavigation]);

  // Helper to trigger browser system notification & in-app toast for incoming chat messages
  const notifyIncomingMessage = useCallback(
    (msg: EvaChatMessage) => {
      const myId = String(currentUserId || currentUser?.id || '');
      if (!myId || !msg || msg.senderId === myId) return;

      // Filter system notifications stored as messages
      const text = msg.text || '';
      if (text.includes('"isNotification":true') || text.includes('"isNotification": true')) return;

      // If user is muted, do not notify
      if (mutedUserIds.has(msg.senderId)) return;

      // Check if user is currently inside this specific chat room
      const isCurrentlyInsideThisChat =
        activeTabRef.current === 'chat' && activeChatIdRef.current === msg.senderId;

      if (isCurrentlyInsideThisChat) {
        // Already active in this room, no toast or push needed
        return;
      }

      // Play alert sound
      playNotificationSound();

      // Find sender details
      const sender = usersRef.current.find((u) => u.id === msg.senderId);
      const senderName = sender?.username || 'مستخدم جديد';
      const senderAvatar = sender?.avatar;

      let displayContent = msg.text;
      if (
        displayContent.startsWith('[IMG]') ||
        displayContent.startsWith('data:image/') ||
        displayContent.startsWith('http')
      ) {
        displayContent = '📷 أرسل لك صورة';
      }

      // 1. Browser push / System notification
      if (typeof window !== 'undefined' && 'Notification' in window) {
        try {
          if (Notification.permission === 'granted') {
            const notif = new Notification(`رسالة جديدة من ${senderName}`, {
              body: displayContent,
              icon: senderAvatar || '/favicon.ico',
              tag: `msg-${msg.senderId}`,
            });
            notif.onclick = () => {
              window.focus();
              openChatWithUser(sender || { id: msg.senderId, username: senderName } as EvaUser);
              notif.close();
            };
          }
        } catch (pushErr) {
          console.warn('Browser notification error:', pushErr);
        }
      }

      // Silent in-app update: chat list and unread dot update automatically via realtime subscription
    },
    [currentUserId, currentUser?.id, mutedUserIds, openChatWithUser]
  );

  // Realtime subscription to Supabase messages (strictly scoped to currentUserId)
  useEffect(() => {
    const scopedUid = String(currentUserId || '').trim();
    if (supabaseConfig.mode !== 'live' || !scopedUid) return;
    const client = getSupabaseClient(supabaseConfig);
    if (!client) return;

    const getMyGroupIdsSet = (): Set<string> => {
      const ids = new Set<string>();
      try {
        const raw = JSON.parse(localStorage.getItem('eva_group_chats') || '[]');
        if (Array.isArray(raw)) {
          raw.forEach((g: any) => {
            if (
              g?.id &&
              (String(g.created_by || '') === scopedUid ||
                (Array.isArray(g.participants) && g.participants.map(String).includes(scopedUid)))
            ) {
              ids.add(String(g.id));
            }
          });
        }
      } catch {}
      return ids;
    };

    const isMessageRelevantToUser = (msg: EvaChatMessage): boolean => {
      const sId = String(msg.senderId || '').trim();
      const rId = String(msg.receiverId || '').trim();
      const cId = String(msg.conversationId || '').trim();
      if (sId === scopedUid || rId === scopedUid) return true;
      const myGroupIds = getMyGroupIdsSet();
      return (Boolean(rId) && myGroupIds.has(rId)) || (Boolean(cId) && myGroupIds.has(cId));
    };

    const handlePayload = (payload: any) => {
      if (payload.eventType === 'INSERT') {
        const newMsg = normalizeMessage(payload.new);
        if (isNotificationPayload(newMsg.text)) return;
        if (!isMessageRelevantToUser(newMsg)) return;
        const myId = String(currentUserNavRef.current?.id || scopedUid);
        const isInsideOpenChat =
          Boolean(myId) &&
          activeTabRef.current === 'chat' &&
          Boolean(activeChatIdRef.current) &&
          String(activeChatIdRef.current) === String(newMsg.senderId) &&
          String(newMsg.receiverId) === myId;
        const hydratedMsg = isInsideOpenChat ? { ...newMsg, isRead: true } : newMsg;

        setChatMessages((prev) => {
          if (prev.some((m) => String(m.id) === String(hydratedMsg.id))) return prev;
          const next = [...prev, hydratedMsg];
          saveAllLocalData({ chatMessages: next });
          return next;
        });
        if (isInsideOpenChat) {
          markChatAsReadRef.current(String(newMsg.senderId));
        } else if (String(newMsg.senderId) !== myId) {
          notifyIncomingMessage(newMsg);
        }
      } else if (payload.eventType === 'UPDATE') {
        const updatedMsg = normalizeMessage(payload.new);
        if (isNotificationPayload(updatedMsg.text)) return;
        if (!isMessageRelevantToUser(updatedMsg)) return;
        setChatMessages((prev) => {
          const next = prev.map((m) =>
            String(m.id) === String(updatedMsg.id) ? { ...m, ...updatedMsg } : m
          );
          saveAllLocalData({ chatMessages: next });
          return next;
        });
      }
    };

    const channel = client
      .channel(`public:messages_realtime_user_${scopedUid}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `receiver_id=eq.${scopedUid}` },
        handlePayload
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `sender_id=eq.${scopedUid}` },
        handlePayload
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'messages', filter: `receiver_id=eq.${scopedUid}` },
        handlePayload
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'eva_messages', filter: `receiver_id=eq.${scopedUid}` },
        handlePayload
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'eva_messages', filter: `sender_id=eq.${scopedUid}` },
        handlePayload
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'eva_messages', filter: `receiver_id=eq.${scopedUid}` },
        handlePayload
      )
      .subscribe();

    const broadcastChannel = client
      .channel('global_chat')
      .on('broadcast', { event: 'shout' }, ({ payload }) => {
        if (!payload) return;
        const newMsg = normalizeMessage(payload);
        if (isNotificationPayload(newMsg.text)) return;
        if (!isMessageRelevantToUser(newMsg)) return;
        setChatMessages((prev) => {
          if (prev.some((m) => m.id === newMsg.id)) return prev;
          const next = [...prev, newMsg];
          saveAllLocalData({ chatMessages: next });

          const mConv =
            newMsg.conversationId || [newMsg.senderId, newMsg.receiverId].sort().join('_');
          if (mConv) {
            try {
              const key = `eva_local_chat_${mConv}`;
              const curr = JSON.parse(localStorage.getItem(key) || '[]');
              if (!curr.some((m: any) => m.id === newMsg.id)) {
                localStorage.setItem(key, JSON.stringify([...curr, newMsg]));
              }
            } catch {}
          }
          return next;
        });

        if (String(newMsg.senderId) !== scopedUid) {
          notifyIncomingMessage(newMsg);
        }
      })
      .on('broadcast', { event: 'seen' }, ({ payload }) => {
        if (!payload) return;
        const targetConv = payload.convId || payload.conversation_id;
        if (targetConv) {
          setChatMessages((prev) => {
            const next = prev.map((m) => {
              const mConv = m.conversationId || [m.senderId, m.receiverId].sort().join('_');
              return mConv === targetConv ? { ...m, isRead: true } : m;
            });
            saveAllLocalData({ chatMessages: next });
            return next;
          });
        }
      })
      .subscribe();

    return () => {
      try {
        client.removeChannel(channel);
        client.removeChannel(broadcastChannel);
      } catch (err) {
        console.warn('Realtime messages channel cleanup error:', err);
      }
    };
  }, [supabaseConfig.mode, supabaseConfig.url, supabaseConfig.anonKey, currentUserId, notifyIncomingMessage]);

  // Realtime subscription to Supabase reels (public-reels-sync) for instant likes/updates sync
  useEffect(() => {
    if (supabaseConfig.mode !== 'live') return;
    const client = getSupabaseClient(supabaseConfig);
    if (!client) return;

    const channel = client
      .channel('public-reels-sync')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'eva_reels',
        },
        (payload) => {
          if (payload.eventType === 'UPDATE') {
            const updated = payload.new;
            setReels((prev) =>
              prev.map((r) =>
                String(r.id) === String(updated.id)
                  ? {
                      ...r,
                      likesCount: typeof updated.likes_count === 'number' ? updated.likes_count : Number(updated.likes_count ?? r.likesCount),
                      commentsCount: typeof updated.comments_count === 'number' ? updated.comments_count : r.commentsCount,
                      sharesCount: typeof updated.shares_count === 'number' ? updated.shares_count : r.sharesCount,
                    }
                  : r
              )
            );
          } else if (payload.eventType === 'INSERT') {
            const author = usersRef.current.find(
              (u: EvaUser) => u.id === String(payload.new.user_id || payload.new.userId || payload.new.author_id)
            );
            const newReel = normalizeReel(payload.new, author);
            setReels((prev) => (prev.some((r) => String(r.id) === String(newReel.id)) ? prev : [newReel, ...prev]));
          } else if (payload.eventType === 'DELETE') {
            const deletedId = String(payload.old?.id);
            setReels((prev) => prev.filter((r) => String(r.id) !== deletedId));
          }
        }
      )
      .subscribe();

    return () => {
      try {
        client.removeChannel(channel);
      } catch (err) {
        console.warn('Realtime reels channel cleanup error:', err);
      }
    };
  }, [supabaseConfig.mode, supabaseConfig.url, supabaseConfig.anonKey]);

  // Fetch notifications and exact unread count on mount/user-change (No setInterval polling)
  useEffect(() => {
    if (!currentUserId) {
      setUnreadCount(0);
      return;
    }
    const client = supabase || getSupabaseClient(supabaseConfig);
    if (client && isValidUuid(currentUserId)) {
      void client
        .from('eva_notifications')
        .select('*', { count: 'exact', head: true })
        .eq('recipient_id', currentUserId)
        .eq('is_read', false)
        .then(({ count, error }) => {
          if (!error && typeof count === 'number') {
            setUnreadCount(count);
          }
        });
    } else {
      const localUnread = getStoredLocalNotifications(currentUserId).filter((n: any) => !n.isRead && !n.is_read).length;
      setUnreadCount(localUnread);
    }
    void fetchNotifications();
  }, [currentUserId, fetchNotifications, supabaseConfig]);

  // Audit Logger Helper
  const addAuditLog = (action: EvaAuditLog['action'], target: string, details: string) => {
    const newLog: EvaAuditLog = {
      id: `audit-${Date.now()}`,
      adminId: currentUser?.id || currentUserId || 'sys',
      adminName: currentUser?.username || 'مدير النظام',
      action,
      target,
      details,
      timestamp: new Date().toISOString(),
    };
    setAuditLogs((prev) => {
      const updated = [newLog, ...prev];
      syncState({ auditLogs: updated });
      return updated;
    });

    const client = getSupabaseClient(supabaseConfig);
    if (supabaseConfig.mode === 'live' && client) {
      void client.from('eva_audit_logs').insert([{
        id: newLog.id,
        admin_id: newLog.adminId,
        admin_name: newLog.adminName,
        action: newLog.action,
        target: newLog.target,
        details: newLog.details,
        timestamp: newLog.timestamp,
      }]);
    }
  };

  // User XP & Level Calculation (100% synced with getLevelInfo across Profile & LevelHubModal)
  const updateUserXp = async (userId: string, xpChange: number, reason?: string) => {
    if (!userId || !Number.isFinite(xpChange) || xpChange === 0) return;

    const existingUser =
      (currentUser && currentUser.id === userId ? currentUser : null) ||
      users.find((u) => u.id === userId) ||
      profilesMap[userId] ||
      null;

    const rawBaseXp = Number((existingUser as any)?.points ?? existingUser?.xp ?? 50);
    const baseXp = Number.isFinite(rawBaseXp) ? rawBaseXp : 50;
    const newXp = Math.max(0, baseXp + xpChange);
    const newLevel = getLevelInfo(newXp).level;

    setUsers((prev) => {
      const hasUser = prev.some((u) => u.id === userId);
      if (!hasUser) return prev;
      const updated = prev.map((u) =>
        u.id === userId
          ? {
              ...u,
              xp: newXp,
              points: newXp,
              level: newLevel,
            }
          : u
      );
      syncState({ users: updated });
      return updated;
    });

    setProfilesMap((prev) => {
      if (!prev[userId]) return prev;
      return {
        ...prev,
        [userId]: {
          ...prev[userId],
          xp: newXp,
          points: newXp,
          level: newLevel,
        } as EvaUser,
      };
    });

    setCurrentUser((prev) => {
      if (!prev || prev.id !== userId) return prev;
      const updatedSelf = {
        ...prev,
        xp: newXp,
        points: newXp,
        level: newLevel,
      } as EvaUser;
      saveStoredSessionUser(updatedSelf);
      return updatedSelf;
    });

    const client = supabase || getSupabaseClient(supabaseConfig);
    if (supabaseConfig.mode === 'live' && client && !shouldSkipNetworkRequest('profile_sync')) {
      runDebouncedSync(
        `xp_sync_${userId}`,
        () => safeResilientUpdate(client, 'eva_users', { xp: newXp, level: newLevel }, 'id', userId),
        1200
      );
    }

    if (xpChange > 0 && currentUserId && userId === currentUserId) {
      showToast(`+${xpChange} نقطة مكافأة!`, reason || 'تفاعل رائع في مجتمع вιѕнσ', 'info');
    }
  };

  // Daily Presence Bonus (+10 points once per calendar day)
  useEffect(() => {
    if (!currentUser?.id || isAuthLoading) return;
    const uid = currentUser.id;
    const todayKey = new Date().toISOString().slice(0, 10);
    const storageKey = `bisho_daily_xp_${uid}`;
    try {
      if (localStorage.getItem(storageKey) === todayKey) return;
      localStorage.setItem(storageKey, todayKey);
    } catch {
      return;
    }
    const timer = window.setTimeout(() => {
      void updateUserXp(uid, 10, 'مكافأة تواجدك اليومي');
    }, 2500);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, isAuthLoading]);

  // Auth: Login
  const login = (handleOrEmail: string): boolean => {
    const clean = handleOrEmail.trim().toLowerCase().replace(/^@/, '');
    const found = users.find(
      (u) =>
        u.username.toLowerCase() === clean ||
        u.email.toLowerCase() === clean ||
        u.handle.toLowerCase().replace(/^@/, '') === clean
    );

    if (found) {
      if (found.is_banned || found.status === 'banned') {
        showToast('الحساب معلق', 'تم تعليق هذا الحساب لمخالفة القوانين والشروط.', 'error');
        return false;
      }
      // Wipe previous user's chat/group cache before activating the new account
      resetUserScopedChatAndActivityState();

      setCurrentUser(found);
      setCurrentUserId(found.id);
      activeSessionUserIdRef.current = found.id;
      saveStoredSessionUser(found);
      setIsAuthModalOpen(false);

      // فحص وتأكيد صلاحية روابط الفيديوهات المرفوعة وضمان دمج الريلز الدائمة
      setReels((prev) => {
        const validated = mergePermanentReels(prev);
        setLocalSavedReels(validated);
        return validated;
      });

      showToast(`مرحباً بك مجدداً ${found.username}!`, undefined, 'success');
      return true;
    }

    showToast('لم يتم العثور على الحساب', 'تأكد من كتابة البريد أو المعرف بشكل صحيح', 'error');
    return false;
  };

  // Auth: Register (Unique crypto.randomUUID Identity Generation & Clean Session)
  const register = async (
    username: string,
    handle: string,
    bio: string,
    avatarUrl?: string,
    customId?: string,
    customEmail?: string
  ): Promise<boolean> => {
    const cleanHandle = handle.startsWith('@') ? handle : `@${handle}`;
    // Strictly generate a unique UUID for every new account
    const newId = customId || (typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `usr-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`);

    // Purge previous user active session and chat cache completely
    resetUserScopedChatAndActivityState();
    activeSessionUserIdRef.current = newId;

    const cleanUsernameOnly = cleanHandle.replace(/^@/, '');
    const newUser: EvaUser = {
      id: newId,
      username: username.trim(),
      handle: cleanHandle.trim().toLowerCase(),
      email: customEmail || `${cleanUsernameOnly}@eva.local`,
      avatar: avatarUrl || undefined,
      bio: bio.trim() || 'عضو جديد في مجتمع EVA ✦',
      xp: 0, // Clean Level 1 & 0 XP
      level: 1,
      role: 'user',
      status: 'active',
      is_banned: false,
      isVerified: false,
      isVip: false,
      createdAt: new Date().toISOString(),
      lastActiveAt: new Date().toISOString(),
      stats: { postsCount: 0, commentsCount: 0, followersCount: 0, followingCount: 0, likesReceived: 0 },
      badges: ['عضو جديد'],
    };

    setUsers((prev) => {
      const updated = [newUser, ...prev];
      syncState({ users: updated });
      return updated;
    });

    setCurrentUser(newUser);
    setCurrentUserId(newId);
    saveStoredSessionUser(newUser);
    setIsAuthModalOpen(false);

    // فحص وتأكيد صلاحية روابط الفيديوهات المرفوعة للحساب الجديد ودمج الريلز الدائمة
    setReels((prev) => {
      const validated = mergePermanentReels(prev);
      setLocalSavedReels(validated);
      return validated;
    });

    const client = getSupabaseClient(supabaseConfig);
    if (supabaseConfig.mode === 'live' && client) {
      void (async () => {
        try {
          let cloudAvatar = stripBase64Url(newUser.avatar);
          if (newUser.avatar && newUser.avatar.startsWith('data:')) {
            cloudAvatar = await ensureCloudinaryUrl(newUser.avatar, 'image');
            if (cloudAvatar) {
              setCurrentUser((prev) => (prev && prev.id === newUser.id ? { ...prev, avatar: cloudAvatar } : prev));
              setUsers((prev) => prev.map((u) => (u.id === newUser.id ? { ...u, avatar: cloudAvatar } : u)));
            }
          }
          await client.from('eva_users').insert([{
            id: newUser.id,
            username: newUser.username,
            handle: newUser.handle,
            email: newUser.email,
            avatar: stripBase64Url(cloudAvatar) || null,
            bio: newUser.bio,
            xp: newUser.xp,
            level: newUser.level,
            role: newUser.role,
            status: newUser.status,
            is_banned: false,
            created_at: newUser.createdAt,
          }]);
        } catch (err) {
          console.warn('Background eva_users insert note:', err);
        }
      })();
    }

    try {
      confetti({ particleCount: 70, spread: 60, origin: { y: 0.6 } });
    } catch {}

    showToast('أهلاً بك في EVA Social!', 'تم إنشاء حسابك المستقل وتوثيق هويتك الفريدة بنجاح ✨', 'success');
    return true;
  };

  // Clean Guarded Async Logout (Removes Realtime channels, signs out, resets user state, preserves studio caches)
  const logout = useCallback(async (): Promise<void> => {
    if (isLoggingOutRef.current) return;
    isLoggingOutRef.current = true;
    setIsLoggingOut(true);

    try {
      const client = supabase || getSupabaseClient(supabaseConfig);
      if (client) {
        // 1. Unsubscribe/remove all active Realtime channels so none leak or duplicate on re-login
        try {
          await client.removeAllChannels();
        } catch {}

        // 2. Sign out from Supabase Auth cleanly
        try {
          const { error } = await client.auth.signOut();
          if (error) {
            await client.auth.signOut({ scope: 'local' });
          }
        } catch {
          try {
            await client.auth.signOut({ scope: 'local' });
          } catch {}
        }
      }

      // 3. Reset ALL user-specific React state & close all modals/overlays
      activeSessionUserIdRef.current = null;
      setSession(null);
      setCurrentUser(null);
      setCurrentUserId('');
      resetUserScopedChatAndActivityState();
      setMutedUserIds(new Set());
      setBlockedUserIds(new Set());
      setBlockedUsers([]);
      setPinnedChatIds(new Set());
      setFollowingIds(new Set());
      setPendingFollowingIds(new Set());
      setIsCompletingSignUp(false);
      setIsProfileLoaded(true);

      // 5. Reset route/tab cleanly to Home & show ready-to-use Auth screen
      resetToHomeView({ replaceUrl: true, scrollTop: false });
      setIsAuthModalOpen(true);
    } finally {
      isLoggingOutRef.current = false;
      setIsLoggingOut(false);
    }
  }, [supabaseConfig, resetUserScopedChatAndActivityState, resetToHomeView, setIsCompletingSignUp]);

  const switchUser = (userId: string) => {
    const target = users.find((u) => u.id === userId);
    if (target) {
      // Wipe previous user's chat/group state before switching
      resetUserScopedChatAndActivityState();
      activeSessionUserIdRef.current = userId;

      setCurrentUser(target);
      setCurrentUserId(userId);
      saveStoredSessionUser(target);
      setIsAuthModalOpen(false);

      // فحص صلاحية روابط الفيديوهات المرفوعة وضمان دمج الريلز الدائمة بين كافة الحسابات
      setReels((prev) => {
        const validated = mergePermanentReels(prev);
        setLocalSavedReels(validated);
        return validated;
      });

      // جلب أحدث الريلز الدائمة من قاعدة بيانات Supabase فور تبديل الحساب
      void loadDualStorageReels(users).then((freshReels) => {
        if (freshReels && freshReels.length > 0) {
          setReels(freshReels);
        }
      });

      showToast(`تم التبديل إلى: ${target.username}`, `المستوى: LV${target.level} (${target.role})`, 'success');
    }
  };

  const updateProfile = async (data: Partial<EvaUser>) => {
    if (!currentUserId) return;

    const sanitizedData: Partial<EvaUser> = { ...data };
    if (sanitizedData.avatar && sanitizedData.avatar.startsWith('data:')) {
      try {
        sanitizedData.avatar = await ensureCloudinaryUrl(sanitizedData.avatar, 'image');
      } catch (err) {
        console.error('Failed to upload avatar to Cloudinary:', err);
        sanitizedData.avatar = undefined;
      }
    }
    if (sanitizedData.avatar) {
      sanitizedData.avatar = stripBase64Url(sanitizedData.avatar) || undefined;
    }

    setUsers((prev) => {
      const updated = prev.map((u) => (u.id === currentUserId ? { ...u, ...sanitizedData } : u));
      syncState({ users: updated });
      return updated;
    });

    const client = getSupabaseClient(supabaseConfig);
    if (supabaseConfig.mode === 'live' && client) {
      await client.from('eva_users').update(sanitizedData).eq('id', currentUserId);
    }

    showToast('تم حفظ الملف الشخصي', undefined, 'success');
  };

  // 3. POST PUBLISHING ENGINE (Instant UI + Cloudinary CDN + Supabase Insert)
  const createPost = async (
    content: string,
    mediaUrlOrFile?: any,
    mediaType: 'image' | 'video' | 'none' = 'none',
    category: PostCategory = 'general',
    tags: string[] = [],
    moderationMeta?: { status?: ModerationStatus; reason?: string }
  ) => {
    if (!currentUser) return;
    const sanitizedContent = sanitizeTextInput(content, TEXT_LIMITS.post);
    if (!sanitizedContent && !mediaUrlOrFile) {
      showToast('يرجى كتابة نص أو إرفاق وسائط قبل النشر', undefined, 'warning');
      return;
    }

    return withActionLock(`create_post:${currentUser.id}`, async () => {
      const postAuthor: EvaUser = currentUser;
      const newPostId = crypto.randomUUID();
      const createdAt = new Date().toISOString();

      let uploadedUrl = '';
      let finalMediaType = mediaType;
      let resolvedModStatus: ModerationStatus = moderationMeta?.status || 'approved';
      let resolvedModReason: string | undefined = moderationMeta?.reason;

      if (mediaUrlOrFile instanceof File || mediaUrlOrFile instanceof Blob) {
        const validation = validateMediaFile(
          mediaUrlOrFile,
          mediaUrlOrFile.type.startsWith('video/') ? 'video' : 'image'
        );
        if (!validation.valid) {
          showToast(validation.error || 'ملف غير صالح', undefined, 'error');
          return;
        }
        if (!moderationMeta?.status) {
          const modRes = await moderateMediaBeforeUpload(mediaUrlOrFile, 'post');
          if (modRes.aborted) return;
          if (modRes.decision === 'reject') {
            showToast(modRes.reason_ar || 'المحتوى مخالف لسياسة التطبيق', undefined, 'error');
            return;
          }
          if (modRes.decision === 'review') {
            resolvedModStatus = 'pending_review';
            resolvedModReason = modRes.reason_ar || 'تم تحويل المحتوى للمراجعة الإدارية';
          }
        }
        if (mediaUrlOrFile.type.startsWith('video/')) {
          uploadedUrl = (await uploadVideoToCloudinary(mediaUrlOrFile as File)) || '';
          finalMediaType = 'video';
        } else {
          uploadedUrl = await uploadImageToCloudinary(mediaUrlOrFile as File);
          finalMediaType = 'image';
        }
      } else if (typeof mediaUrlOrFile === 'string' && mediaUrlOrFile) {
        if (mediaUrlOrFile.startsWith('data:') || mediaUrlOrFile.startsWith('blob:')) {
          const isVid = mediaUrlOrFile.startsWith('data:video/') || mediaType === 'video';
          uploadedUrl = await ensureCloudinaryUrl(mediaUrlOrFile, isVid ? 'video' : 'image');
          finalMediaType = isVid ? 'video' : 'image';
        } else {
          uploadedUrl = stripBase64Url(mediaUrlOrFile);
          finalMediaType = mediaType !== 'none' ? mediaType : 'image';
        }
      } else if (sanitizedContent) {
        const textModCheck = await moderateImage('', sanitizedContent);
        if (!textModCheck.safe) {
          notifyImageModerationBlocked(textModCheck);
          return;
        }
      }

      const safeMediaUrl = stripBase64Url(uploadedUrl);
      const safeAuthorAvatar = stripBase64Url((currentUser as any)?.avatarUrl || currentUser?.avatar || '');
      const resolvedTags = tags.length > 0 ? tags : ['EVA_Post'];

      // 1. Authoritative Supabase INSERT with `.select().single()` BEFORE mutating UI state
      //    If the DB insert fails, throw clearly so no ghost post appears and then vanishes.
      const client = getSupabaseClient(supabaseConfig) || supabase;
      let persistedRow: Record<string, any> | null = null;

      if (client) {
        const persistResult = await persistPostToSupabase(client, {
          id: newPostId,
          authorId: postAuthor.id,
          authorName: postAuthor.username || 'عضو вιѕнσ',
          authorHandle: postAuthor.handle || `@${String(postAuthor.username || 'user').replace(/\s+/g, '_')}`,
          authorAvatar: safeAuthorAvatar || null,
          authorLevel: postAuthor.level || 1,
          authorRole: postAuthor.role || 'user',
          content: sanitizedContent,
          mediaUrl: safeMediaUrl || null,
          mediaType: safeMediaUrl ? finalMediaType : 'none',
          category,
          tags: resolvedTags,
          createdAt,
          moderationStatus: resolvedModStatus,
          moderationReason: resolvedModReason || null,
          isReel: false,
        });

        if (!persistResult.ok || !persistResult.data) {
          const errMessage =
            persistResult.errorMessage || 'تعذر حفظ المنشور في قاعدة البيانات، حاول مرة أخرى.';
          console.error('[createPost] Supabase INSERT failed:', persistResult.error);
          throw new Error(errMessage);
        }

        persistedRow = persistResult.data;
      }

      // 2. Build the confirmed EvaPost directly from the real DB row returned by `.select().single()`
      const normalizedFromDb = persistedRow ? normalizePost(persistedRow, postAuthor) : null;
      const confirmedPost: EvaPost = {
        ...(normalizedFromDb || {}),
        id: String(persistedRow?.id || newPostId),
        authorId: String(persistedRow?.author_id || persistedRow?.user_id || postAuthor.id),
        user_id: String(persistedRow?.user_id || persistedRow?.author_id || postAuthor.id),
        author_id: String(persistedRow?.author_id || persistedRow?.user_id || postAuthor.id),
        author: postAuthor,
        user: {
          id: postAuthor.id,
          username: postAuthor.username,
          avatar_url: safeAuthorAvatar || postAuthor.avatar,
          avatar: safeAuthorAvatar || postAuthor.avatar,
        },
        content: String(persistedRow?.content ?? sanitizedContent),
        mediaUrl: (persistedRow?.media_url ?? safeMediaUrl) || undefined,
        mediaType: (persistedRow?.media_url ?? safeMediaUrl) ? finalMediaType : 'none',
        category: (persistedRow?.category as PostCategory) || category,
        likesCount: Number(persistedRow?.likes_count ?? 0),
        likes_count: Number(persistedRow?.likes_count ?? 0),
        commentsCount: Number(persistedRow?.comments_count ?? 0),
        sharesCount: Number(persistedRow?.shares_count ?? 0),
        viewsCount: Number(persistedRow?.views_count ?? 1),
        status: 'published',
        isPinned: Boolean(persistedRow?.is_pinned ?? false),
        isFeatured: Boolean(persistedRow?.is_featured ?? false),
        reportsCount: Number(persistedRow?.reports_count ?? 0),
        createdAt: String(persistedRow?.created_at || createdAt),
        tags: Array.isArray(persistedRow?.tags) && persistedRow.tags.length > 0 ? persistedRow.tags : resolvedTags,
        isLikedByMe: false,
        userHasLiked: false,
        user_has_liked: false,
        isBookmarked: false,
        moderationStatus: (persistedRow?.moderation_status || resolvedModStatus) as 'approved' | 'pending_review' | 'rejected',
        moderation_status: persistedRow?.moderation_status ?? resolvedModStatus,
        moderationReason: persistedRow?.moderation_reason ?? resolvedModReason,
        moderation_reason: persistedRow?.moderation_reason ?? resolvedModReason,
        is_reel: Boolean(persistedRow?.is_reel ?? false),
      };

      // 3. Add the confirmed DB record directly to state and notify Home Feed & ProfileScreen
      setPosts((prev) => {
        const updated = [confirmedPost, ...prev.filter((p) => String(p.id) !== String(confirmedPost.id))];
        setCached('eva_persisted_posts', updated);
        syncState({ posts: updated });
        return updated;
      });

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('eva_post_created', { detail: confirmedPost }));
      }

      if (confirmedPost.moderationStatus === 'pending_review') {
        showToast(
          'تم حفظ المنشور قيد المراجعة',
          'سيظهر في ملفك الشخصي بشارة «قيد المراجعة» حتى تتم الموافقة عليه.',
          'info'
        );
      } else {
        await updateUserXp(postAuthor.id, 20, 'نشر منشور جديد');
        try {
          confetti({ particleCount: 40, spread: 50, origin: { y: 0.7 } });
        } catch {}
        showToast('تم نشر المنشور بنجاح!', 'حصلت على +20 نقطة 🚀', 'success');
      }

      return confirmedPost;
    });
  };

  // 5. LIKE ENGINE (Prevents multi-likes per user & updates DB atomically)
  const isLikedByMe = (targetId: string) => {
    const uid = currentUserId || currentUser?.id || '';
    return (
      myLikesSet.has(targetId) ||
      getStoredUserLikes(uid, 'posts').has(targetId) ||
      getStoredUserLikedReels(uid).has(targetId)
    );
  };

  const toggleLike = async (targetId: string, type: 'post' | 'reel' = 'post') => {
    if (!requireAuth('سجّل دخولك للتفاعل مع المنشورات')) return;
    const uid = currentUserId || currentUser?.id;
    if (!uid || !targetId) return;

    await withActionLock(`toggle_like:${type}:${targetId}`, async () => {
      const alreadyLiked = isLikedByMe(targetId);
      const prevSet = new Set(myLikesSet);
      const updatedSet = new Set(myLikesSet);

      if (alreadyLiked) {
        updatedSet.delete(targetId);
      } else {
        updatedSet.add(targetId);
      }

      setMyLikesSet(updatedSet);
      setCached(`eva_likes_${uid}`, Array.from(updatedSet));

      const targetPost = type === 'post' ? posts.find((p) => p.id === targetId) : undefined;
      const prevPostSnapshot: { likesCount: number; userHasLiked: boolean } | null = targetPost
        ? {
            likesCount: targetPost.likesCount ?? (targetPost as any).likes_count ?? 0,
            userHasLiked: Boolean(targetPost.userHasLiked ?? targetPost.user_has_liked ?? alreadyLiked),
          }
        : null;

      if (type === 'post') {
        const userPostLikes = getStoredUserLikes(uid, 'posts');
        if (alreadyLiked) userPostLikes.delete(targetId); else userPostLikes.add(targetId);
        saveStoredUserLikes(uid, 'posts', userPostLikes);

        setPosts((prev) => {
          const updated = prev.map((p) => {
            if (p.id === targetId) {
              const currentCount = p.likesCount ?? (p as any).likes_count ?? 0;
              const nextCount = Math.max(0, currentCount + (alreadyLiked ? -1 : 1));
              return {
                ...p,
                likesCount: nextCount,
                likes_count: nextCount,
                userHasLiked: !alreadyLiked,
                user_has_liked: !alreadyLiked,
                isLikedByMe: !alreadyLiked,
                isLiked: !alreadyLiked,
              };
            }
            return p;
          });
          syncState({ posts: updated });
          return updated;
        });
      } else {
        const userReelLikes = getStoredUserLikedReels(uid);
        if (alreadyLiked) userReelLikes.delete(targetId); else userReelLikes.add(targetId);
        saveStoredUserLikedReels(uid, userReelLikes);

        setReels((prev) => {
          const updated = prev.map((r) => {
            if (r.id === targetId) {
              const nextCount = Math.max(0, (r.likesCount || (r as any).likes_count || 0) + (alreadyLiked ? -1 : 1));
              return {
                ...r,
                likesCount: nextCount,
                likes_count: nextCount,
                isLikedByMe: !alreadyLiked,
                isLiked: !alreadyLiked,
              };
            }
            return r;
          });
          syncState({ reels: updated });
          return updated;
        });
      }

      if (!alreadyLiked) {
        updateUserXp(uid, 5, 'تفاعل إعجاب');
      }

      const client = supabase || getSupabaseClient(supabaseConfig);
      if (client) {
        try {
          if (type === 'post') {
            if (alreadyLiked) {
              const { error } = await client
                .from('eva_post_likes')
                .delete()
                .match({ post_id: targetId, user_id: uid });
              if (error) throw error;
            } else {
              const { error } = await client
                .from('eva_post_likes')
                .insert({ post_id: targetId, user_id: uid });
              if (error && error.code !== '23505') throw error;
            }
          } else {
            if (alreadyLiked) {
              const { error } = await client
                .from('eva_reel_likes')
                .delete()
                .eq('reel_id', targetId)
                .eq('user_id', uid);
              if (error) throw error;
            } else {
              const { error } = await client
                .from('eva_reel_likes')
                .insert({
                  id: crypto.randomUUID(),
                  reel_id: targetId,
                  user_id: uid,
                  created_at: new Date().toISOString()
                });
              if (error && error.code !== '23505') throw error;
            }
          }
        } catch (err) {
          console.error('Context toggleLike error:', err);
          setMyLikesSet(prevSet);
          setCached(`eva_likes_${uid}`, Array.from(prevSet));
          if (type === 'post' && prevPostSnapshot) {
            const snap = prevPostSnapshot;
            const userPostLikes = getStoredUserLikes(uid, 'posts');
            if (alreadyLiked) userPostLikes.add(targetId); else userPostLikes.delete(targetId);
            saveStoredUserLikes(uid, 'posts', userPostLikes);

            setPosts((prev) => {
              const reverted = prev.map((p) =>
                p.id === targetId
                  ? {
                      ...p,
                      likesCount: snap.likesCount,
                      likes_count: snap.likesCount,
                      userHasLiked: snap.userHasLiked,
                      user_has_liked: snap.userHasLiked,
                      isLikedByMe: snap.userHasLiked,
                    }
                  : p
              );
              syncState({ posts: reverted });
              return reverted;
            });
            showToast('تعذر تحديث الإعجاب', 'تم التراجع عن التغيير، يرجى المحاولة لاحقاً', 'error');
          }
        }
      }
    });
  };

  const toggleLikePost = async (postId: string) => {
    return toggleLike(postId, 'post');
  };

  const toggleBookmarkPost = (postId: string) => {
    if (!requireAuth('سجّل دخولك لحفظ المنشورات')) return;
    setPosts((prev) => {
      const updated = prev.map((p) => {
        if (p.id === postId) {
          const next = !p.isBookmarked;
          showToast(next ? 'تمت إضافة المنشور للمحفوظات' : 'تمت الإزالة من المحفوظات', undefined, 'info');
          return { ...p, isBookmarked: next };
        }
        return p;
      });
      syncState({ posts: updated });
      return updated;
    });
  };

  // 6. COMMENTS ENGINE
  const addComment = async (targetId: string, content: string, type: 'post' | 'reel' = 'post') => {
    if (!requireAuth('سجّل دخولك للتعليق على المنشورات')) return null;
    const trimmed = sanitizeTextInput(content, TEXT_LIMITS.comment);
    if (!trimmed || !currentUser) return null;

    return (
      (await withActionLock(`add_comment:${targetId}`, async () => {
        const commentAuthor: EvaUser = currentUser;
        const commentId = crypto.randomUUID();
        const nowIso = new Date().toISOString();

        const newComment: EvaComment = {
          id: commentId,
          postId: targetId,
          authorId: commentAuthor.id,
          author: commentAuthor,
          content: trimmed,
          createdAt: nowIso,
          likesCount: 0,
        };

        setCommentsMap((prev) => {
          const currentList = prev[targetId] || [];
          const updated = [newComment, ...currentList];
          const newMap = { ...prev, [targetId]: updated };
          setCached('eva_persisted_comments', newMap);
          return newMap;
        });

        setComments((prev) => {
          const updated = [...prev, newComment];
          syncState({ comments: updated });
          return updated;
        });

        if (type === 'post') {
          setPosts((prev) => {
            const updated = prev.map((p) => (p.id === targetId ? {
              ...p,
              commentsCount: (p.commentsCount || (p as any).comments_count || 0) + 1,
              comments_count: ((p as any).comments_count || p.commentsCount || 0) + 1
            } : p));
            syncState({ posts: updated });
            return updated;
          });
        } else {
          setReels((prev) => {
            const updated = prev.map((r) => (r.id === targetId ? {
              ...r,
              commentsCount: (r.commentsCount || (r as any).comments_count || 0) + 1,
              comments_count: ((r as any).comments_count || r.commentsCount || 0) + 1
            } : r));
            syncState({ reels: updated });
            return updated;
          });
        }

        updateUserXp(commentAuthor.id, 5, 'مشاركة تعليق');
        showToast('تمت إضافة التعليق!', '+5 XP', 'success');

        // Trigger notification if comment is on another user's post/reel
        if (type === 'post') {
          const targetPost = posts.find((p) => p.id === targetId);
          const targetAuthorId = targetPost?.authorId || targetPost?.author?.id;
          if (targetAuthorId && targetAuthorId !== commentAuthor.id) {
            const snippet = trimmed.slice(0, 30);
            void sendNotification({
              recipientId: targetAuthorId,
              actionType: 'comment_post',
              title: 'تعليق جديد 💬',
              message: `علق: "${snippet}${trimmed.length > 30 ? '...' : ''}"`,
              targetId,
              targetType: 'post',
            });
          }
        }

        const client = supabase || getSupabaseClient(supabaseConfig);
        if (client) {
          void client.from('comments').insert({
            id: commentId,
            [type === 'post' ? 'post_id' : 'reel_id']: targetId,
            user_id: commentAuthor.id,
            username: commentAuthor.username || 'عضو вιѕнσ',
            user_avatar: stripBase64Url((commentAuthor as any)?.avatarUrl || commentAuthor.avatar || ''),
            content: trimmed,
            created_at: nowIso
          }).then(({ error }) => { if (error) console.warn(error); });
        }
        return newComment;
      })) ?? null
    );
  };

  const getCommentsForTarget = (targetId: string) => {
    if (commentsMap[targetId] && commentsMap[targetId].length > 0) {
      return commentsMap[targetId];
    }
    return comments.filter((c: any) => c.postId === targetId || (c as any).post_id === targetId || (c as any).reel_id === targetId);
  };

  // 0ms Optimistic Delete Comment (Ownership-verified instant UI removal + permanent local & Supabase purge)
  const deleteComment = async (commentId: string, targetId?: string, type: 'post' | 'reel' = 'post') => {
    const existingComment =
      comments.find((c) => c.id === commentId) ||
      (targetId ? (commentsMap[targetId] || []).find((c) => c.id === commentId) : undefined);

    if (existingComment && !canModifyContent(currentUser, existingComment.authorId || (existingComment as any).user_id)) {
      showToast('لا تملك صلاحية حذف هذا التعليق', undefined, 'error');
      return;
    }

    await withActionLock(`delete_comment:${commentId}`, async () => {
      setComments((prev) => {
        const updated = prev.filter((c) => c.id !== commentId);
        syncState({ comments: updated });
        return updated;
      });

      if (targetId) {
        setCommentsMap((prev) => {
          const currentList = prev[targetId] || [];
          const updated = currentList.filter((c) => c.id !== commentId);
          const newMap = { ...prev, [targetId]: updated };
          setCached('eva_persisted_comments', newMap);
          return newMap;
        });

        if (type === 'post') {
          setPosts((prev) => {
            const updated = prev.map((p) => (p.id === targetId ? {
              ...p,
              commentsCount: Math.max(0, (p.commentsCount || (p as any).comments_count || 1) - 1),
              comments_count: Math.max(0, ((p as any).comments_count || p.commentsCount || 1) - 1)
            } : p));
            syncState({ posts: updated });
            return updated;
          });
        } else {
          setReels((prev) => {
            const updated = prev.map((r) => (r.id === targetId ? {
              ...r,
              commentsCount: Math.max(0, (r.commentsCount || (r as any).comments_count || 1) - 1),
              comments_count: Math.max(0, ((r as any).comments_count || r.commentsCount || 1) - 1)
            } : r));
            syncState({ reels: updated });
            return updated;
          });
        }
      }

      try {
        const commentsCache = JSON.parse(localStorage.getItem('eva_comments_cache') || '[]');
        localStorage.setItem('eva_comments_cache', JSON.stringify(commentsCache.filter((c: any) => c.id !== commentId)));
      } catch {}

      window.dispatchEvent(new CustomEvent('eva_comment_deleted', { detail: { commentId, targetId } }));
      showToast('تم حذف التعليق بنجاح ✨', undefined, 'info');

      const client = supabase || getSupabaseClient(supabaseConfig);
      if (client) {
        try {
          void client.from('comments').delete().eq('id', commentId);
        } catch (e) {}
        try {
          void client.from('eva_comments').delete().eq('id', commentId);
        } catch (e) {}
      }
    });
  };

  // Add Story (0ms Optimistic UI + Background Persist + Automatic Rollback on Failure)
  const addStory = async (
    mediaUrl: string,
    caption?: string,
    overlays?: StoryOverlay[],
    optimisticId?: string,
    filterCss?: string,
    moderationMeta?: { status?: ModerationStatus; reason?: string }
  ) => {
    if (!currentUser || !mediaUrl) return;

    const resolvedStoryModStatus: ModerationStatus = moderationMeta?.status || 'approved';
    const resolvedStoryModReason: string | undefined = moderationMeta?.reason;

    if (mediaUrl.startsWith('blob:')) {
      console.error("[STORY DIAGNOSTIC - FATAL ERROR] Attempting to save a local blob: URL.");
      if (optimisticId) {
        rollbackOptimisticStory(optimisticId, 'رابط مؤقت غير صالح');
      } else {
        showToast('فشل رفع القصة', 'رابط مؤقت غير صالح', 'error');
      }
      return;
    }

    const storyAuthor: any = currentUser || {};
    const nowIso = new Date().toISOString();
    const isVideo = /\.(mp4|webm|ogg)($|\?)/i.test(mediaUrl);

    const safeAuthorName =
      (storyAuthor?.display_name && String(storyAuthor.display_name).trim()) ||
      (storyAuthor?.username && String(storyAuthor.username).trim()) ||
      (storyAuthor?.name && String(storyAuthor.name).trim()) ||
      (storyAuthor?.displayName && String(storyAuthor.displayName).trim()) ||
      (session?.user?.email ? String(session.user.email).split('@')[0] : '') ||
      'أنا';

    const safeAuthorAvatar =
      (storyAuthor?.avatar_url && String(storyAuthor.avatar_url).trim()) ||
      (storyAuthor?.avatar && String(storyAuthor.avatar).trim()) ||
      (storyAuthor?.photoURL && String(storyAuthor.photoURL).trim()) ||
      'https://ui-avatars.com/api/?name=User&background=random';

    const safeUserId =
      (storyAuthor?.id && String(storyAuthor.id).trim()) ||
      'eva_user';

    const resolvedFilterCss = filterCss && filterCss !== 'none' ? filterCss : 'none';
    const normalizedOverlays = Array.isArray(overlays) ? (overlays as unknown as StoryOverlayItem[]) : [];
    const persistedCaption = encodeStoryCaptionWithMeta(
      caption?.trim() || '',
      resolvedFilterCss,
      normalizedOverlays
    );
    cacheStoryEditsLocally([mediaUrl, optimisticId], resolvedFilterCss, normalizedOverlays);

    const tempId = optimisticId || `optimistic_story_${Date.now()}`;
    const optimisticStoryItem: any = {
      id: tempId,
      user_id: safeUserId,
      user_name: safeAuthorName,
      user_avatar: safeAuthorAvatar,
      authorId: safeUserId,
      author: storyAuthor,
      mediaUrl,
      media_url: mediaUrl,
      media_type: isVideo ? 'video' : 'image',
      caption: caption?.trim(),
      createdAt: nowIso,
      created_at: nowIso,
      isViewed: false,
      filterCss: resolvedFilterCss,
      filter_css: resolvedFilterCss,
      overlays: overlays && overlays.length > 0 ? overlays : undefined,
      moderationStatus: resolvedStoryModStatus,
      moderation_status: resolvedStoryModStatus,
      moderationReason: resolvedStoryModReason,
      moderation_reason: resolvedStoryModReason,
    };

    // Instant Optimistic Update BEFORE Supabase/backend API finishes
    if (!optimisticId) {
      addOptimisticStory(optimisticStoryItem);
    }

    let insertedRowId: string | null = null;

    try {
      const client = getSupabaseClient(supabaseConfig) || getSupabaseClient();
      if (client) {
        try {
          await ensureProfileRowIfMissing(client, {
            id: safeUserId,
            username: safeAuthorName,
            avatar_url: safeAuthorAvatar,
          });
        } catch {}

        try {
          await client.from('eva_users').upsert(
            {
              id: safeUserId,
              username: safeAuthorName,
              handle: storyAuthor?.handle || `@${safeAuthorName.replace(/\s+/g, '')}`,
              email: storyAuthor?.email || `${safeUserId}@eva.social`,
              avatar: safeAuthorAvatar,
              avatar_url: safeAuthorAvatar,
              role: storyAuthor?.role || 'user',
              status: 'active',
            },
            { onConflict: 'id', ignoreDuplicates: true }
          );
        } catch {}

        const expiresIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

        // Match public.stories table columns; try with filter_css, overlays & moderation fields first, then safely fall back
        const baseInsertData: Record<string, any> = {
          user_id: safeUserId,
          user_name: safeAuthorName,
          user_avatar: safeAuthorAvatar,
          media_url: mediaUrl,
          media_type: isVideo ? 'video' : 'image',
          caption: persistedCaption,
          created_at: nowIso,
          expires_at: expiresIso,
        };

        const extendedInsertData: Record<string, any> = stripKnownUnsupportedColumns('stories', {
          ...baseInsertData,
          moderation_status: resolvedStoryModStatus,
          moderation_reason: resolvedStoryModReason || null,
          ...(resolvedFilterCss !== 'none' ? { filter_css: resolvedFilterCss } : {}),
          ...(normalizedOverlays.length > 0 ? { overlays: normalizedOverlays } : {}),
        });

        let insertRes = await client.from('stories').insert(extendedInsertData).select();
        let insertErr = insertRes.error;
        let insertedData = insertRes.data;

        // If extended columns don't exist yet in Supabase, retry seamlessly with base columns
        if (insertErr && isSchemaMissingError(insertErr)) {
          recordSupabaseSchemaError('stories', insertErr);
          const baseRes = await client.from('stories').insert(baseInsertData).select();
          insertErr = baseRes.error;
          insertedData = baseRes.data;
        }

        if (insertErr && (insertErr.message?.includes('null value in column "id"') || insertErr.code === '23502')) {
          const retryRes = await client.from('stories').insert({
            ...baseInsertData,
            id: crypto.randomUUID(),
          }).select();
          insertErr = retryRes.error;
          insertedData = retryRes.data;
        }

        if (insertErr && (insertErr.message?.includes('foreign key constraint') || insertErr.code === '23503')) {
          try {
            await ensureProfileRowIfMissing(client, {
              id: safeUserId,
              username: safeAuthorName,
              avatar_url: safeAuthorAvatar,
            });
          } catch {}

          const fkRetryRes = await client.from('stories').insert(baseInsertData).select();
          if (!fkRetryRes.error) {
            insertErr = null;
            insertedData = fkRetryRes.data;
          } else {
            insertErr = fkRetryRes.error;
          }
        }

        if (insertErr && isSchemaMissingError(insertErr)) {
          const minimalPayload: Record<string, any> = {
            user_id: safeUserId,
            media_url: mediaUrl,
            media_type: isVideo ? 'video' : 'image',
            caption: persistedCaption,
            created_at: nowIso,
          };
          const minimalRes = await client.from('stories').insert(minimalPayload).select();
          if (minimalRes.error && (minimalRes.error.message?.includes('null value in column "id"') || minimalRes.error.code === '23502')) {
            const uuidRes = await client.from('stories').insert({
              ...minimalPayload,
              id: crypto.randomUUID(),
            }).select();
            insertErr = uuidRes.error;
            insertedData = uuidRes.data;
          } else if (minimalRes.error) {
            const ultraMinimalRes = await client.from('stories').insert({
              user_id: safeUserId,
              media_url: mediaUrl,
            }).select();
            insertErr = ultraMinimalRes.error;
            insertedData = ultraMinimalRes.data;
          } else {
            insertErr = null;
            insertedData = minimalRes.data;
          }
        }

        // Strict error verification for primary stories table (e.g. RLS failures)
        if (insertErr) {
          console.error('[STORY INSERT FAILED - SUPABASE]', insertErr);
          throw new Error(insertErr.message || 'فشل حفظ القصة في قاعدة البيانات');
        }

        if (Array.isArray(insertedData) && insertedData[0]?.id) {
          cacheStoryEditsLocally([String(insertedData[0].id), mediaUrl], resolvedFilterCss, normalizedOverlays);
        }

        if (isValidUuid(safeUserId) && !isTableUnsupported('eva_stories')) {
          try {
            const evaPayload: Record<string, any> = stripKnownUnsupportedColumns('eva_stories', {
              user_id: safeUserId,
              user_name: safeAuthorName,
              user_avatar: safeAuthorAvatar,
              media_url: mediaUrl,
              moderation_status: resolvedStoryModStatus,
              moderation_reason: resolvedStoryModReason || null,
            });
            let { error: evaErr } = await client.from('eva_stories').insert(evaPayload);
            if (evaErr && isSchemaMissingError(evaErr)) {
              recordSupabaseSchemaError('eva_stories', evaErr);
              if (!isTableUnsupported('eva_stories')) {
                const { moderation_status: _ms, moderation_reason: _mr, ...baseEva } = evaPayload;
                const retryNoMod = await client.from('eva_stories').insert(baseEva);
                evaErr = retryNoMod.error;
              }
            }
            if (evaErr && !isTableUnsupported('eva_stories') && (evaErr.message?.includes('null value in column "id"') || evaErr.code === '23502')) {
              await client.from('eva_stories').insert({
                user_id: safeUserId,
                user_name: safeAuthorName,
                user_avatar: safeAuthorAvatar,
                media_url: mediaUrl,
                id: crypto.randomUUID(),
              });
            }
          } catch {}
        }

        if (Array.isArray(insertedData) && insertedData[0]?.id) {
          insertedRowId = String(insertedData[0].id);
        }
      }

      const confirmedStory: any = {
        ...optimisticStoryItem,
        id: insertedRowId || `story-${Date.now()}`,
        isOptimistic: false,
      };

      setDbHasActiveStory(true);
      confirmOptimisticStory(tempId, confirmedStory);
      if (resolvedStoryModStatus !== 'pending_review') {
        void notifyFollowersOfNewStory(safeUserId, confirmedStory.id, mediaUrl);
        void updateUserXp(safeUserId, 10, 'نشر قصة جديدة');
      }
      void refreshAllStories(true);
      window.dispatchEvent(new CustomEvent('eva_story_created', { detail: confirmedStory }));
      if (!optimisticId) {
        showToast('تمت إضافة القصة بنجاح ✨', 'تظهر الآن في التغذية والملف الشخصي', 'success');
      }
    } catch (err: any) {
      console.error('[STORY UPLOAD FAILED - ROLLING BACK OPTIMISTIC UI]', err);
      rollbackOptimisticStory(tempId, err?.message);
      throw err;
    }
  };

  // Reels Actions (Authentic Persistent Like Toggle - Strict Instagram/TikTok Logic)
  const toggleLikeReel = async (reelId: string, forceLike?: boolean) => {
    if (!requireAuth('سجّل دخولك للإعجاب بـ Bishot')) return;
    const activeUser = currentUser || JSON.parse(localStorage.getItem('eva_session_user') || 'null');
    const activeUserId = activeUser?.id || currentUserId || 'guest';

    // 1. Read persistent liked set using key: eva_user_likes_${activeUserId}
    const likedReelsSet = getStoredUserLikedReels(activeUserId);

    let nextLikedState = false;
    let nextCount = 0;
    let targetOwnerId = '';
    let isAlreadyLiked = false;

    setReels((prev) => {
      const reelIndex = prev.findIndex((r) => String(r.id) === String(reelId));
      if (reelIndex === -1) return prev;

      const targetReel = prev[reelIndex];
      targetOwnerId = String(
        (targetReel as any).user_id ||
        (targetReel as any).userId ||
        targetReel.authorId ||
        targetReel.author?.id ||
        (targetReel as any).author_id ||
        ''
      );

      const currentLikedBy = Array.isArray(targetReel.likedBy) ? targetReel.likedBy : [];
      isAlreadyLiked = Boolean(
        likedReelsSet.has(String(reelId)) ||
        (activeUserId !== 'guest' && currentLikedBy.includes(activeUserId)) ||
        targetReel.isLikedByMe ||
        (targetReel as any).isLiked
      );

      // Strict Instagram/TikTok logic: If forceLike is requested (e.g. double-tap) and already liked, DO NOTHING!
      if (forceLike && isAlreadyLiked) {
        nextLikedState = true;
        nextCount = typeof targetReel.likesCount === 'number'
          ? targetReel.likesCount
          : ((targetReel as any).likes_count || 0);
        return prev;
      }

      nextLikedState = forceLike ? true : !isAlreadyLiked;
      if (nextLikedState === isAlreadyLiked) return prev;

      const currentCount = typeof targetReel.likesCount === 'number'
        ? targetReel.likesCount
        : ((targetReel as any).likes_count || 0);

      // Strict increment/decrement: single +1 or -1, minimum 0
      nextCount = Math.max(0, currentCount + (nextLikedState ? 1 : -1));

      let nextLikedBy: string[];
      if (nextLikedState) {
        nextLikedBy = Array.from(new Set([...currentLikedBy, activeUserId]));
      } else {
        nextLikedBy = currentLikedBy.filter((id) => id !== activeUserId);
      }

      const updated = prev.map((r) => {
        if (String(r.id) === String(reelId)) {
          return {
            ...r,
            isLikedByMe: nextLikedState,
            isLiked: nextLikedState,
            is_liked: nextLikedState,
            likesCount: nextCount,
            likes_count: nextCount,
            likedBy: nextLikedBy,
          };
        }
        return r;
      });

      syncState({ reels: updated });
      return updated;
    });

    if (forceLike && isAlreadyLiked) {
      return;
    }

    // Persist to user storage using key: eva_user_likes_${activeUserId}
    if (nextLikedState) {
      likedReelsSet.add(String(reelId));
      if (activeUserId !== 'guest') {
        updateUserXp(activeUserId, 5, 'تفاعل مع Bishot');
      }
    } else {
      likedReelsSet.delete(String(reelId));
    }
    saveStoredUserLikedReels(activeUserId, likedReelsSet);

    // Save into permanent local storage
    const permReels = getPermanentReels();
    const updatedPerm = permReels.map((r) => {
      if (String(r.id) === String(reelId)) {
        const curLikedBy = Array.isArray(r.likedBy) ? r.likedBy : [];
        const nextLikedBy = nextLikedState
          ? Array.from(new Set([...curLikedBy, activeUserId]))
          : curLikedBy.filter((id) => id !== activeUserId);
        return {
          ...r,
          isLikedByMe: nextLikedState,
          isLiked: nextLikedState,
          likesCount: nextCount,
          likedBy: nextLikedBy,
        };
      }
      return r;
    });
    setLocalSavedReels(updatedPerm);

    // Sync to Supabase in background
    const client = getSupabaseClient(supabaseConfig);
    if (client && supabaseConfig.mode === 'live') {
      try {
        const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(reelId));
        if (isUuid && activeUserId !== 'guest') {
          if (nextLikedState) {
            let res = await client.from('eva_reel_likes').insert([{ reel_id: String(reelId), user_id: String(activeUserId) }]);
            if (res.error && res.error.message.includes('schema cache')) {
              await client.from('reel_likes').insert([{ reel_id: String(reelId), user_id: String(activeUserId) }]);
            }
            await client.from('eva_reels').update({ likes_count: nextCount }).eq('id', String(reelId));
            if (targetOwnerId && String(activeUserId) !== String(targetOwnerId)) {
              // 1. Delete any existing like notification from this user for this reel
              await client.from('eva_notifications').delete().match({
                actor_id: String(activeUserId),
                type: 'like',
                reel_id: String(reelId)
              });

              // 2. Insert the fresh notification
              await client.from('eva_notifications').insert({
                recipient_id: targetOwnerId,
                actor_id: String(activeUserId),
                type: 'like',
                reel_id: String(reelId),
                is_read: false
              });
            }
          } else {
            let res = await client.from('eva_reel_likes').delete().eq('reel_id', String(reelId)).eq('user_id', String(activeUserId));
            if (res.error && res.error.message.includes('schema cache')) {
              await client.from('reel_likes').delete().eq('reel_id', String(reelId)).eq('user_id', String(activeUserId));
            }
            await client.from('eva_reels').update({ likes_count: nextCount }).eq('id', String(reelId));
            if (targetOwnerId && String(activeUserId) !== String(targetOwnerId)) {
              await client.from('eva_notifications').delete().match({
                actor_id: String(activeUserId),
                recipient_id: targetOwnerId,
                type: 'like',
                reel_id: String(reelId)
              });
            }
          }
        }
      } catch (err) {
        console.warn('Error syncing reel like with Supabase:', err);
      }
    }
  };

  const addReelComment = async (reelId: string, content: string) => {
    if (!content.trim() || !currentUser) return;
    const commentAuthor: EvaUser = currentUser;
    const newComment = {
      id: `rcom-${Date.now()}`,
      reelId,
      authorId: commentAuthor.id,
      author: commentAuthor,
      content: content.trim(),
      createdAt: new Date().toISOString(),
    };

    setReels((prev) => {
      const updated = prev.map((r) => {
        if (r.id === reelId) {
          return {
            ...r,
            commentsCount: r.commentsCount + 1,
            comments: [newComment, ...(r.comments || [])],
          };
        }
        return r;
      });
      syncState({ reels: updated });
      return updated;
    });

    updateUserXp(commentAuthor.id, 5, 'تعليق على Bishot');
    showToast('تمت إضافة التعليق على Bishot', '+5 XP', 'success');

    // Trigger notification if comment is on another user's reel
    const targetReel = reels.find((r) => r.id === reelId);
    const targetAuthorId = targetReel?.authorId || targetReel?.author?.id;
    if (targetAuthorId && targetAuthorId !== commentAuthor.id) {
      const snippet = content.trim().slice(0, 30);
      void sendNotification({
        recipientId: targetAuthorId,
        actionType: 'comment_reel',
        title: 'تعليق على Bishot ✦',
        message: `علق: "${snippet}${content.trim().length > 30 ? '...' : ''}"`,
        targetId: reelId,
        targetType: 'reel',
      });
    }
  };

  // 4. REEL PUBLISHING ENGINE
  const createReel = async (
    arg1: File | string,
    arg2?: File | string,
    musicTitle?: string
  ): Promise<any> => {
    let videoFile: File | string;
    let caption: string;
    if (typeof arg1 === 'string' && arg2 instanceof File) {
      caption = arg1;
      videoFile = arg2;
    } else if (arg1 instanceof File && typeof arg2 === 'string') {
      videoFile = arg1;
      caption = arg2;
    } else if (typeof arg1 === 'string' && typeof arg2 === 'string') {
      videoFile = arg1;
      caption = arg2;
    } else {
      videoFile = arg1;
      caption = typeof arg2 === 'string' ? arg2 : '';
    }

    const activeUser = currentUser || JSON.parse(localStorage.getItem('eva_session_user') || 'null');
    if (!activeUser || !activeUser.id) {
      showToast('يرجى تسجيل الدخول أولاً', undefined, 'warning');
      return false;
    }
    const reelAuthor: EvaUser = activeUser;
    try {
      // 1. Instant Optimistic Reel Generation (0ms UI latency)
      const newReelId = crypto.randomUUID();
      let durableVideoUrl = typeof videoFile === 'string' ? videoFile : '';
      let resolvedReelModStatus: ModerationStatus = 'approved';
      let resolvedReelModReason: string | undefined;

      if (videoFile instanceof File) {
        const modRes = await moderateMediaBeforeUpload(videoFile, 'reel');
        if (modRes.aborted) return false;
        if (modRes.decision === 'reject') {
          showToast(modRes.reason_ar || 'المحتوى مخالف لسياسة التطبيق', undefined, 'error');
          return false;
        }
        if (modRes.decision === 'review') {
          resolvedReelModStatus = 'pending_review';
          resolvedReelModReason = modRes.reason_ar || 'تم تحويل المقطع للمراجعة الإدارية';
        }
        try {
          durableVideoUrl = (await uploadVideoToCloudinary(videoFile)) || '';
        } catch (e) {
          console.warn('Reel video upload notice:', e);
          durableVideoUrl = '';
        }
      }
      if (!durableVideoUrl) {
        durableVideoUrl = typeof videoFile === 'string' ? videoFile : '';
      }
      const playableUrl = durableVideoUrl;
      const displayName = (reelAuthor as any).display_name || (reelAuthor as any).name || reelAuthor.username || 'أنا';
      const audioName =
        musicTitle?.trim() || `صوت أصلي - ${displayName} 🎵`;
      const captionText = caption.trim() || 'Bishot جديد في مجتمع BISHO ✦';

      const optimisticReel: EvaReel = {
        id: newReelId,
        authorId: reelAuthor.id,
        author: reelAuthor,
        videoUrl: playableUrl,
        caption: captionText,
        musicTitle: audioName,
        likesCount: 0,
        commentsCount: 0,
        sharesCount: 0,
        isLikedByMe: false,
        createdAt: new Date().toISOString(),
        comments: [],
        moderationStatus: resolvedReelModStatus,
        moderation_status: resolvedReelModStatus,
        moderationReason: resolvedReelModReason,
        moderation_reason: resolvedReelModReason,
      };

      // 2. Publish to UI & local cache immediately (Optimistic Publishing)
      setReels((prev) => {
        const updated = [optimisticReel, ...prev.filter((r) => r.id !== optimisticReel.id)];
        syncState({ reels: updated });
        setLocalSavedReels(updated);
        setCached('eva_persisted_reels', updated);
        return updated;
      });

      // 3. Save permanently to 'eva_permanent_reels' in localStorage
      savePermanentReel({ ...optimisticReel, videoUrl: String(durableVideoUrl) });

      // Target this newly created reel for immediate playback
      setSelectedReelId(newReelId);

      if (resolvedReelModStatus === 'pending_review') {
        showToast(
          'تم حفظ Bishot قيد المراجعة',
          'لن يظهر للعامة حتى تتم الموافقة عليه من الإدارة.',
          'info'
        );
      } else {
        void updateUserXp(reelAuthor.id, 30, 'نشر Bishot جديد');
        try {
          confetti({ particleCount: 70, spread: 80, origin: { y: 0.6 } });
        } catch {}
        showToast('تم نشر Bishot في الساحة فوراً! ✨', 'تتم المزامنة السحابية في الخلفية بهدوء', 'success');
      }

      // 4. Save to Supabase immediately in eva_reels (Strictly Cloudinary URLs only)
      const client = supabase || getSupabaseClient(supabaseConfig);
      const safeReelVideoUrl = stripBase64Url(String(durableVideoUrl));
      if (client && safeReelVideoUrl) {
        if (supabaseConfig.mode === 'live') {
          const baseReelRow = {
            id: optimisticReel.id,
            user_id: reelAuthor.id,
            author_id: reelAuthor.id,
            user_name: displayName,
            user_avatar: stripBase64Url(reelAuthor.avatar || ''),
            video_url: safeReelVideoUrl,
            caption: captionText,
            audio_name: audioName,
            music_title: audioName,
            likes_count: 0,
            views_count: 1,
            comments_count: 0,
            shares_count: 0,
            created_at: optimisticReel.createdAt,
          };
          void client
            .from('eva_reels')
            .insert([{
              ...baseReelRow,
              moderation_status: resolvedReelModStatus,
              moderation_reason: resolvedReelModReason || null,
            }])
            .then(async ({ error }) => {
              if (error && (error.code === 'PGRST204' || error.code === '42703' || error.message?.includes('moderation_'))) {
                await client.from('eva_reels').insert([baseReelRow]);
              } else if (error) {
                console.warn(error);
              }
            });
        }
      }

      return optimisticReel;
    } catch (err: any) {
      console.error('Error creating reel:', err);
      const detail = err?.message || (typeof err === 'object' ? JSON.stringify(err) : String(err)) || 'حدث خطأ أثناء معالجة فيديو Bishot';
      showToast(`فشل النشر: ${detail}`, detail, 'error');
      return false;
    }
  };

  // Mark single notification as read
  const markNotificationAsRead = useCallback((notifId: string) => {
    setNotifications((prev) => {
      const updated = prev.map((n) => (n.id === notifId ? { ...n, isRead: true } : n));
      if (currentUserId) {
        saveStoredLocalNotifications(currentUserId, updated);
      }
      return updated;
    });
  }, [currentUserId]);

  // 8. NOTIFICATIONS ENGINE
  const unreadNotificationsCount = unreadCount;

  // Mark all notifications as read
  const markNotificationsAsRead = useCallback(async () => {
    setUnreadCount(0);
    setNotifications((prev) => {
      const updated = prev.map((n: any) => ({ ...n, isRead: true, is_read: true }));
      setCached('eva_persisted_notifications', updated);
      if (currentUserId) {
        saveStoredLocalNotifications(currentUserId, updated);
      }
      return updated;
    });

    const client = supabase || getSupabaseClient(supabaseConfig);
    if (client && isValidUuid(currentUser?.id)) {
      void client
        .from('eva_notifications')
        .update({ is_read: true })
        .eq('recipient_id', currentUser.id)
        .eq('is_read', false);
    }
  }, [currentUserId, currentUser?.id, supabaseConfig]);

  // Realtime Notification Dispatcher via eva_notifications
  const sendNotification = async (params: {
    recipientId: string;
    actionType: 'like_post' | 'like_reel' | 'comment_post' | 'comment_reel' | 'follow' | string;
    message: string;
    title?: string;
    targetId?: string;
    targetType?: 'post' | 'reel' | 'user';
  }) => {
    if (!params.recipientId || !currentUser?.id || String(currentUser.id) === String(params.recipientId)) return;

    const rawAct = String(params.actionType || '').toLowerCase();
    const normalizedType: 'like' | 'comment' | 'follow' =
      rawAct === 'follow'
        ? 'follow'
        : rawAct.includes('comment')
        ? 'comment'
        : 'like';

    const dbNotifPayload: Record<string, any> = {
      recipient_id: String(params.recipientId),
      actor_id: String(currentUser.id),
      type: normalizedType,
      is_read: false,
    };

    if (normalizedType !== 'follow' && params.targetId) {
      dbNotifPayload.reel_id = String(params.targetId);
    }

    const client = getSupabaseClient(supabaseConfig);
    if (client && supabaseConfig.mode === 'live' && isValidUuid(params.recipientId) && isValidUuid(currentUser.id)) {
      try {
        console.log("DIAGNOSTIC - Attempting to send notification:", { 
          recipient: params.recipientId, 
          actor: currentUser?.id, 
          type: normalizedType 
        });

        const { error: notifError } = await client.from('eva_notifications').insert(dbNotifPayload);
        if (notifError) {
          console.error("DIAGNOSTIC - INSERT FAILED:", notifError);
        } else {
          console.log("DIAGNOSTIC - INSERT SUCCESSFUL!");
        }
      } catch (err) {
        console.warn('Error inserting into eva_notifications:', err);
      }
    }
  };

  // 7. DIRECT MESSAGING ENGINE (Non-duplicated, synced, NO Base64 in DB)
  const sendMessage = async (
    receiverId: string,
    content: string,
    mediaUrl?: string,
    extraData?: { message_type?: string; story_media_url?: string; story_id?: string }
  ) => {
    let trimmed = (content || '').trim();
    let finalMediaUrl = (mediaUrl || '').trim();
    if ((!trimmed && !finalMediaUrl) || !currentUser?.id || sendMsgLockRef.current) return;

    if (
      receiverId &&
      (blockedByMeIds.has(receiverId) ||
        blockedMeIds.has(receiverId) ||
        blockedUserIds.has(receiverId))
    ) {
      showToast('لا يمكنك إرسال رسائل لهذا الحساب', undefined, 'error');
      return;
    }

    sendMsgLockRef.current = true;
    try {
      // If message content or mediaUrl is Base64/blob media, upload to Cloudinary first!
      if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
        const isVideoOrAudio = trimmed.startsWith('data:video/') || trimmed.startsWith('data:audio/');
        const uploadedMediaUrl = await ensureCloudinaryUrl(trimmed, isVideoOrAudio ? 'video' : 'image');
        if (!uploadedMediaUrl) {
          showToast('فشل رفع الوسائط إلى Cloudinary', undefined, 'error');
          return;
        }
        trimmed = uploadedMediaUrl;
        finalMediaUrl = uploadedMediaUrl;
      }

      if (finalMediaUrl && (finalMediaUrl.startsWith('data:') || finalMediaUrl.startsWith('blob:'))) {
        const isVideoOrAudio = finalMediaUrl.startsWith('data:video/') || finalMediaUrl.startsWith('data:audio/');
        const uploadedMediaUrl = await ensureCloudinaryUrl(finalMediaUrl, isVideoOrAudio ? 'video' : 'image');
        if (!uploadedMediaUrl) {
          showToast('فشل رفع الوسائط إلى Cloudinary', undefined, 'error');
          return;
        }
        finalMediaUrl = uploadedMediaUrl;
      }

      if (!finalMediaUrl && trimmed.startsWith('https://res.cloudinary.com/')) {
        finalMediaUrl = trimmed;
      }
      if (!trimmed && finalMediaUrl) {
        trimmed = finalMediaUrl;
      }

      // Strictly block any Base64 or blob URL from ever reaching state or DB
      if (trimmed.startsWith('data:') || trimmed.startsWith('blob:') || finalMediaUrl.startsWith('data:') || finalMediaUrl.startsWith('blob:')) {
        return;
      }

      // Block profanity locally before updating state, DB, or broadcasting (no modal/toast/DB write)
      if (!finalMediaUrl && containsProfanity(trimmed)) {
        try {
          navigator.vibrate?.([25, 35, 25]);
        } catch {}
        return;
      }

      const msgId = crypto.randomUUID();
      const myId = String(currentUser.id);
      const partnerId = String(receiverId);
      const conversationId = [myId, partnerId].sort().join('_');

      const newMsg: EvaChatMessage = {
        id: msgId,
        senderId: myId,
        receiverId: partnerId,
        conversationId,
        text: trimmed,
        mediaUrl: finalMediaUrl || undefined,
        media_url: finalMediaUrl || undefined,
        story_media_url: extraData?.story_media_url,
        storyMediaUrl: extraData?.story_media_url,
        story_id: extraData?.story_id,
        storyId: extraData?.story_id,
        messageType: extraData?.message_type || (extraData?.story_media_url ? 'story_reply' : undefined),
        message_type: extraData?.message_type || (extraData?.story_media_url ? 'story_reply' : undefined),
        createdAt: new Date().toISOString(),
        isRead: false,
      };

      const rollbackOptimisticMessage = () => {
        setChatMessages((prev) => {
          const updated = prev.filter((m) => m.id !== msgId);
          setCached('eva_persisted_messages', updated);
          syncState({ chatMessages: updated });
          return updated;
        });
      };

      setChatMessages((prev) => {
        if (prev.some((m) => m.id === msgId)) return prev;
        const updated = [...prev, newMsg];
        setCached('eva_persisted_messages', updated);
        syncState({ chatMessages: updated });
        return updated;
      });

      void updateUserXp(myId, 2, 'مراسلة');

      const client = supabase || getSupabaseClient(supabaseConfig);
      if (client) {
        const baseInsertPayload: Record<string, any> = {
          id: msgId,
          sender_id: myId,
          receiver_id: partnerId,
          content: trimmed || finalMediaUrl,
          text: trimmed || finalMediaUrl,
          created_at: newMsg.createdAt,
          is_read: false,
        };

        const evaInsertPayload: Record<string, any> = {
          ...baseInsertPayload,
          conversation_id: conversationId,
        };

        const broadcastPayload: Record<string, any> = {
          ...evaInsertPayload,
          ...(finalMediaUrl ? { media_url: finalMediaUrl } : {}),
          ...(extraData?.message_type
            ? { message_type: extraData.message_type }
            : extraData?.story_media_url
            ? { message_type: 'story_reply' }
            : {}),
          ...(extraData?.story_media_url ? { story_media_url: extraData.story_media_url } : {}),
          ...(extraData?.story_id ? { story_id: extraData.story_id } : {}),
        };

        // Insert into eva_messages using schema-confirmed columns only
        void client
          .from('eva_messages')
          .insert([evaInsertPayload])
          .then(async ({ error }) => {
            if (error) {
              if (isProfanityError(error)) {
                rollbackOptimisticMessage();
                return;
              }
              const { error: fallbackErr } = await client.from('eva_messages').insert([baseInsertPayload]);
              if (fallbackErr) {
                if (isProfanityError(fallbackErr)) {
                  rollbackOptimisticMessage();
                  return;
                }
                const { error: legacyErr } = await client.from('messages').insert([baseInsertPayload]);
                if (legacyErr) {
                  if (isProfanityError(legacyErr)) {
                    rollbackOptimisticMessage();
                    return;
                  }
                  if (legacyErr.code !== '42501') {
                    console.warn('messages insert fallback note:', legacyErr.message);
                  }
                }
              }
            }

            // Broadcast via global_chat only after DB profanity trigger check passes
            try {
              const broadcastChannel = client.channel('global_chat');
              broadcastChannel.send({
                type: 'broadcast',
                event: 'shout',
                payload: broadcastPayload,
              });
            } catch (bcErr) {
              console.warn('Broadcast send warning:', bcErr);
            }
          });
      }
    } catch (err: any) {
      console.error('Error sending message:', err);
      showToast('فشل إرسال الرسالة', err?.message, 'error');
    } finally {
      setTimeout(() => {
        sendMsgLockRef.current = false;
      }, 300);
    }
  };

  const getConversation = (partnerId: string) => {
    if (!currentUser?.id || !partnerId) return [];
    const myId = String(currentUser.id);
    const pid = String(partnerId);
    return chatMessages.filter(
      (m: any) =>
        (String(m.sender_id || m.senderId) === myId && String(m.receiver_id || m.receiverId || m.recipientId) === pid) ||
        (String(m.sender_id || m.senderId) === pid && String(m.receiver_id || m.receiverId || m.recipientId) === myId)
    );
  };

  const sendChatMessage = async (receiverId: string, text: string, mediaUrl?: string) => {
    return sendMessage(receiverId, text, mediaUrl);
  };

  const sharePostToUser = async (
    receiverId: string,
    target?: { type: 'post' | 'reel'; id: string; authorUsername?: string; content?: string }
  ) => {
    const toShare = target || activeShareTarget;
    const cleanReceiverId = String(receiverId || '').trim();

    if (!cleanReceiverId || !toShare?.id) {
      console.error('Share failed: Missing receiverId or target', { cleanReceiverId, toShare });
      throw new Error('بيانات المشاركة غير مكتملة');
    }

    // صياغة وسم المشاركة المتوافق مع بطاقة إنستغرام في الشات
    const shareType = toShare.type === 'reel' ? 'reel' : 'post';
    const targetId = String(toShare.id);
    const link = `${window.location.origin}/${shareType}/${targetId}`;
    const payloadText = `[EVA_SHARE:${shareType}:${targetId}] ${link}`;

    // إرسال الرسالة إلى المحادثة فوراً (0ms Optimistic UI)
    await sendChatMessage(cleanReceiverId, payloadText);

    // تحديث عدادات المشاركة محلياً
    if (shareType === 'post') {
      setPosts((prev) =>
        prev.map((p) =>
          String(p.id) === targetId ? { ...p, sharesCount: (p.sharesCount || 0) + 1 } : p
        )
      );
    } else {
      setReels((prev) =>
        prev.map((r) =>
          String(r.id) === targetId ? { ...r, sharesCount: (r.sharesCount || 0) + 1 } : r
        )
      );
    }

    const client = getSupabaseClient(supabaseConfig);
    if (supabaseConfig.mode === 'live' && client) {
      try {
        const table = shareType === 'reel' ? 'eva_reels' : 'eva_posts';
        const currentItem =
          shareType === 'reel'
            ? reels.find((r) => String(r.id) === targetId)
            : posts.find((p) => String(p.id) === targetId);
        const newCount = (currentItem?.sharesCount || 0) + 1;
        await client.from(table).update({ shares_count: newCount }).eq('id', targetId);
      } catch (err) {
        console.warn('Error updating shares_count in Supabase:', err);
      }
    }
  };

  const markChatAsRead = useCallback((partnerId: string) => {
    const myStr = String(currentUserId || currentUser?.id || '').trim();
    const partnerStr = String(partnerId || '').trim();
    if (!myStr || !partnerStr) return;

    const nowIso = new Date().toISOString();
    const matchesTargetUnread = (m: EvaChatMessage) => {
      if (!m || m.isRead) return false;
      const sId = String(m.senderId || '').trim();
      const rId = String(m.receiverId || '').trim();
      const cId = String(m.conversationId || '').trim();
      const isDirectFromPartner = sId === partnerStr && rId === myStr;
      const isGroupMessage =
        (rId === partnerStr || cId === partnerStr) && sId !== myStr;
      return isDirectFromPartner || isGroupMessage;
    };

    setChatMessages((prev) => {
      const hasUnread = prev.some(matchesTargetUnread);
      if (!hasUnread) return prev;
      const updated = prev.map((m) =>
        matchesTargetUnread(m) ? { ...m, isRead: true, readAt: nowIso } : m
      );
      syncState({ chatMessages: updated });
      try {
        localStorage.setItem('eva_chat_cache', JSON.stringify(updated.slice(-200)));
      } catch {}
      return updated;
    });

    const client = getSupabaseClient(supabaseConfig);
    if (supabaseConfig.mode === 'live' && client) {
      void Promise.resolve(
        client
          .from('messages')
          .update({ is_read: true })
          .eq('sender_id', partnerStr)
          .eq('receiver_id', myStr)
          .eq('is_read', false)
      ).catch(() => {});

      void Promise.resolve(
        client
          .from('eva_messages')
          .update({ is_read: true })
          .eq('sender_id', partnerStr)
          .eq('receiver_id', myStr)
          .eq('is_read', false)
      ).catch(() => {});
    }
  }, [currentUserId, currentUser?.id, supabaseConfig, syncState]);
  markChatAsReadRef.current = markChatAsRead;

  // Edit Chat Message (with Database & Frontend Profanity Enforcement)
  const editChatMessage = async (messageId: string, newText: string): Promise<boolean> => {
    if (!newText.trim()) return false;
    const cleanText = newText.trim();

    if (containsProfanity(cleanText)) {
      return false;
    }

    const previousMsg = chatMessages.find((m) => m.id === messageId);

    setChatMessages((prev) => {
      const updated = prev.map((m) =>
        m.id === messageId ? { ...m, text: cleanText, isEdited: true } : m
      );
      syncState({ chatMessages: updated });
      return updated;
    });

    const client = getSupabaseClient(supabaseConfig);
    if (supabaseConfig.mode === 'live' && client) {
      const { error: evaEditErr } = await client
        .from('eva_messages')
        .update({ content: cleanText, is_edited: true })
        .eq('id', messageId);

      const { error: msgEditErr } = await client
        .from('messages')
        .update({ content: cleanText, is_edited: true })
        .eq('id', messageId);

      if (isProfanityError(evaEditErr) || isProfanityError(msgEditErr)) {
        if (previousMsg) {
          setChatMessages((prev) => {
            const reverted = prev.map((m) => (m.id === messageId ? previousMsg : m));
            syncState({ chatMessages: reverted });
            return reverted;
          });
        }
        return false;
      }
    }

    showToast('تم تعديل الرسالة بنجاح', undefined, 'success');
    return true;
  };

  // Delete Chat Message (STRICT sender-only verified Supabase hard delete + Storage cleanup)
  const deleteChatMessage = async (messageId: string): Promise<boolean> => {
    const cleanId = String(messageId || '').trim();
    const target = chatMessages.find((m) => String(m.id) === cleanId);
    if (!currentUser?.id || (target && !isStrictMessageOwner(currentUser.id, target))) {
      showToast('تعذر الحذف، حاول مجدداً', undefined, 'error');
      return false;
    }

    const client = supabase || getSupabaseClient(supabaseConfig);
    const result = await permanentlyDeleteMessage({
      supabase: client,
      messageId: cleanId,
      currentUserId: String(currentUser.id),
      message: target,
    });

    if (!result.ok) {
      showToast(result.errorMessage || 'تعذر الحذف، حاول مجدداً', undefined, 'error');
      return false;
    }

    setChatMessages((prev) => {
      const updated = prev.filter((m) => String(m.id) !== cleanId);
      syncState({ chatMessages: updated });
      saveAllLocalData({ chatMessages: updated });
      return updated;
    });

    showToast('تم حذف الرسالة', undefined, 'success');
    return true;
  };

  // Toggle Mute User
  const toggleMuteUser = async (userId: string): Promise<boolean> => {
    let isNowMuted = false;
    setMutedUserIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) {
        next.delete(userId);
        isNowMuted = false;
      } else {
        next.add(userId);
        isNowMuted = true;
      }
      try {
        localStorage.setItem(`eva_mutes_${currentUserId}`, JSON.stringify(Array.from(next)));
      } catch {}
      return next;
    });

    const client = getSupabaseClient(supabaseConfig);
    if (supabaseConfig.mode === 'live' && client && currentUserId) {
      try {
        if (isNowMuted) {
          void client.from('eva_mutes').insert([{ user_id: currentUserId, target_id: userId }]).then(() => {}, () => {});
        } else {
          void client.from('eva_mutes').delete().eq('user_id', currentUserId).then(() => {}, () => {});
        }
      } catch {}
    }

    showToast(isNowMuted ? 'تم كتم إشعارات هذه المحادثة 🔕' : 'تم تشغيل تنبيهات المحادثة 🔔', undefined, 'info');
    return isNowMuted;
  };

  const isUserMuted = (userId: string): boolean => {
    return mutedUserIds.has(userId);
  };

  const togglePinChat = (partnerId: string) => {
    setPinnedChatIds((prev) => {
      const next = new Set(prev);
      const isNowPinned = !next.has(partnerId);
      if (isNowPinned) {
        next.add(partnerId);
      } else {
        next.delete(partnerId);
      }
      try {
        localStorage.setItem(`eva_pins_${currentUserId}`, JSON.stringify(Array.from(next)));
      } catch {}
      showToast(isNowPinned ? 'تم تثبيت المحادثة في الأعلى 📌' : 'تم إلغاء تثبيت المحادثة', undefined, 'info');
      return next;
    });
  };

  const isChatPinned = (partnerId: string): boolean => {
    return pinnedChatIds.has(partnerId);
  };

  // Block User (string-safe, persists to `eva_blocks` & `blocks`, auto-removes follows & purges content in 0ms)
  const blockUser = async (userId: string): Promise<boolean> => {
    const myIdStr = String(currentUser?.id || currentUserId || '').trim();
    const targetIdStr = String(userId || '').trim();
    if (!targetIdStr || !myIdStr || targetIdStr === myIdStr) return false;

    const result = await withActionLock(`block_user:${targetIdStr}`, async () => {
      const nextByMe = new Set(blockedByMeIds);
      nextByMe.add(targetIdStr);
      const nextUnion = new Set([...nextByMe, ...blockedMeIds]);
      const unionArr = Array.from(nextUnion);

      setBlockedByMeIds(nextByMe);
      setBlockedUserIds(nextUnion);
      setBlockedUsers(unionArr);

      // Instant bidirectional content purge across Feed, Reels, Stories & Comments
      setPosts((prev) => prev.filter((p) => String(p.authorId || p.author?.id || '') !== targetIdStr));
      setReels((prev) => prev.filter((r) => String(r.authorId || r.user_id || r.author?.id || '') !== targetIdStr));
      setStories((prev) => prev.filter((s) => String(s.authorId || (s as any).user_id || '') !== targetIdStr));
      setAllStories((prev) => prev.filter((s: any) => String(s.user_id || s.authorId || '') !== targetIdStr));
      setComments((prev) => prev.filter((c) => String(c.authorId || (c as any).user_id || '') !== targetIdStr));

      try {
        localStorage.setItem(`eva_blocks_${myIdStr}`, JSON.stringify(Array.from(nextByMe)));
        window.dispatchEvent(new CustomEvent('bisho_blocks_updated', { detail: { blockedIds: unionArr } }));
      } catch {}

    // Automatically remove follow relationships locally if currently following
    const wasFollowing = followingIds.has(targetIdStr);
    if (wasFollowing) {
      setFollowingIds((prev) => {
        const next = new Set(prev);
        next.delete(targetIdStr);
        const arr = Array.from(next);
        try {
          localStorage.setItem(`eva_following_${myIdStr}`, JSON.stringify(arr));
          localStorage.setItem('eva_following', JSON.stringify(arr));
        } catch {}
        try {
          window.dispatchEvent(
            new CustomEvent('eva_follow_changed', {
              detail: { targetUserId: targetIdStr, newFollowState: false, followingIds: arr },
            })
          );
        } catch {}
        return next;
      });
      setCurrentUser((prev) => {
        if (!prev) return prev;
        const currentFollowing = prev.stats?.followingCount || 0;
        const updated = {
          ...prev,
          stats: {
            ...prev.stats,
            followingCount: Math.max(0, currentFollowing - 1),
          },
        };
        try {
          localStorage.setItem(SESSION_KEY, JSON.stringify(updated));
          localStorage.setItem('eva_session_user', JSON.stringify(updated));
        } catch {}
        return updated;
      });
    }

    const client = supabase || getSupabaseClient(supabaseConfig);
    if (client) {
      try {
        const ops: PromiseLike<any>[] = [
          // String-safe TEXT table for block persistence
          client
            .from('eva_blocks')
            .upsert([{ blocker_id: myIdStr, blocked_id: targetIdStr }], {
              onConflict: 'blocker_id,blocked_id',
            }),
          // Force-delete follow relationships in BOTH directions on string-safe eva_follows
          client.from('eva_follows').delete().eq('follower_id', myIdStr).eq('following_id', targetIdStr),
          client.from('eva_follows').delete().eq('follower_id', targetIdStr).eq('following_id', myIdStr),
        ];

        // Also persist to `blocks` and clean `follows` when both IDs are valid UUIDs (prevents 22P02 on UUID columns)
        if (isValidUuid(myIdStr) && isValidUuid(targetIdStr)) {
          ops.push(
            client
              .from('blocks')
              .upsert([{ blocker_id: myIdStr, blocked_id: targetIdStr }], {
                onConflict: 'blocker_id,blocked_id',
              }),
            client.from('follows').delete().eq('follower_id', myIdStr).eq('following_id', targetIdStr),
            client.from('follows').delete().eq('follower_id', targetIdStr).eq('following_id', myIdStr)
          );
        }

        await Promise.allSettled(ops);
      } catch {}
    }

      showToast('تم حظر هذا المستخدم 🚫', undefined, 'warning');
      return true;
    });
    return Boolean(result);
  };

  // Unblock User (strictly removes only MY block row from `eva_blocks` & `blocks`)
  const unblockUser = async (userId: string): Promise<boolean> => {
    const myIdStr = String(currentUser?.id || currentUserId || '').trim();
    const targetIdStr = String(userId || '').trim();
    if (!targetIdStr || !myIdStr) return false;

    const nextByMe = new Set(blockedByMeIds);
    nextByMe.delete(targetIdStr);
    const nextUnion = new Set([...nextByMe, ...blockedMeIds]);
    const unionArr = Array.from(nextUnion);

    setBlockedByMeIds(nextByMe);
    setBlockedUserIds(nextUnion);
    setBlockedUsers(unionArr);
    try {
      localStorage.setItem(`eva_blocks_${myIdStr}`, JSON.stringify(Array.from(nextByMe)));
    } catch {}

    const client = supabase || getSupabaseClient(supabaseConfig);
    if (client) {
      try {
        const ops: PromiseLike<any>[] = [
          client.from('eva_blocks').delete().eq('blocker_id', myIdStr).eq('blocked_id', targetIdStr),
        ];
        if (isValidUuid(myIdStr) && isValidUuid(targetIdStr)) {
          ops.push(
            client.from('blocks').delete().eq('blocker_id', myIdStr).eq('blocked_id', targetIdStr)
          );
        }
        await Promise.allSettled(ops);
      } catch {}
    }

    showToast('تم إلغاء الحظر بنجاح ✅', undefined, 'success');
    return false;
  };

  // Toggle Block User (strictly toggles MY block state)
  const toggleBlockUser = async (userId: string): Promise<boolean> => {
    const myIdStr = String(currentUser?.id || currentUserId || '').trim();
    const targetIdStr = String(userId || '').trim();
    if (!targetIdStr || !myIdStr || targetIdStr === myIdStr) return false;
    if (blockedByMeIds.has(targetIdStr)) {
      await unblockUser(targetIdStr);
      return false;
    }
    return await blockUser(targetIdStr);
  };

  const isBlockedByMe = (userId: string): boolean => {
    if (!userId) return false;
    return blockedByMeIds.has(userId);
  };

  const hasBlockedMe = (userId: string): boolean => {
    if (!userId) return false;
    return blockedMeIds.has(userId);
  };

  const isUserBlocked = (userId: string): boolean => {
    if (!userId) return false;
    return (
      blockedByMeIds.has(userId) ||
      blockedMeIds.has(userId) ||
      blockedUserIds.has(userId) ||
      blockedUsers.includes(userId)
    );
  };

  // Real-time 3-state Follow Engine ('none' | 'pending' | 'accepted')
  const isUserFollowing = (userId: string): boolean => {
    return followingIds.has(userId);
  };

  const getFollowStatus = (userId: string): FollowRelationStatus => {
    if (!userId) return 'none';
    if (followingIds.has(userId)) return 'accepted';
    if (pendingFollowingIds.has(userId)) return 'pending';
    return 'none';
  };

  const checkFollowStatus = async (targetUserId: string): Promise<boolean> => {
    if (!targetUserId || targetUserId === currentUserId) return false;
    const client = getSupabaseClient(supabaseConfig) || supabase;
    if (supabaseConfig.mode === 'live' && client) {
      try {
        const rel = await getFollowRelationship(client, String(currentUserId), String(targetUserId));
        setFollowingIds((prev) => {
          const next = new Set(prev);
          if (rel === 'accepted') next.add(targetUserId);
          else next.delete(targetUserId);
          return next;
        });
        setPendingFollowingIds((prev) => {
          const next = new Set(prev);
          if (rel === 'pending') next.add(targetUserId);
          else next.delete(targetUserId);
          return next;
        });
        return rel === 'accepted';
      } catch {
        return followingIds.has(targetUserId);
      }
    }
    return followingIds.has(targetUserId);
  };

  const toggleFollowUser = async (targetUserId: string): Promise<boolean> => {
    if (!requireAuth('سجّل دخولك لمتابعة الحسابات')) return false;
    if (!targetUserId || targetUserId === currentUserId) return false;
    const lockedRes = await withActionLock(`toggle_follow:${targetUserId}`, async () => {
      if (
        blockedByMeIds.has(targetUserId) ||
        blockedMeIds.has(targetUserId) ||
        blockedUserIds.has(targetUserId) ||
        blockedUsers.includes(targetUserId)
      ) {
        showToast('لا يمكنك متابعة هذا الحساب', undefined, 'error');
        return false;
      }

      const client = getSupabaseClient(supabaseConfig) || supabase;
      const myIdStr = String(currentUser?.id || currentUserId || '').trim();
      const targetIdStr = String(targetUserId || '').trim();

      // Live DB block safety check
      if (client && myIdStr && targetIdStr) {
        try {
          const [evaBlockCheck, stdBlockCheck] = await Promise.allSettled([
            client
              .from('eva_blocks')
              .select('id')
              .or(
                `and(blocker_id.eq.${myIdStr},blocked_id.eq.${targetIdStr}),and(blocker_id.eq.${targetIdStr},blocked_id.eq.${myIdStr})`
              )
              .limit(1)
              .maybeSingle(),
            isValidUuid(myIdStr) && isValidUuid(targetIdStr)
              ? client
                  .from('blocks')
                  .select('id')
                  .or(
                    `and(blocker_id.eq.${myIdStr},blocked_id.eq.${targetIdStr}),and(blocker_id.eq.${targetIdStr},blocked_id.eq.${myIdStr})`
                  )
                  .limit(1)
                  .maybeSingle()
              : Promise.resolve({ data: null, error: null }),
          ]);

          const hasEvaBlock = evaBlockCheck.status === 'fulfilled' && Boolean(evaBlockCheck.value.data);
          const hasStdBlock = stdBlockCheck.status === 'fulfilled' && Boolean(stdBlockCheck.value.data);
          if (hasEvaBlock || hasStdBlock) {
            showToast('لا يمكنك متابعة هذا الحساب', undefined, 'error');
            return false;
          }
        } catch {}
      }

      const currentStatus: FollowRelationStatus = getFollowStatus(targetIdStr);

      // Determine target account privacy when transitioning from 'none' -> follow/request
      let isTargetPrivate = Boolean(
        profilesMap[targetIdStr]?.is_private ??
          users.find((u) => String(u.id) === targetIdStr)?.is_private ??
          getCachedProfile(targetIdStr)?.is_private ??
          false
      );

      if (currentStatus === 'none' && client && isValidUuid(targetIdStr)) {
        try {
          const { data: privRow } = await client
            .from('profiles')
            .select('is_private')
            .eq('id', targetIdStr)
            .maybeSingle();
          if (privRow && typeof privRow.is_private === 'boolean') {
            isTargetPrivate = privRow.is_private;
            setCachedProfile(targetIdStr, { is_private: isTargetPrivate });
          }
        } catch {}
      }

      const nextStatus: FollowRelationStatus =
        currentStatus === 'none'
          ? isTargetPrivate
            ? 'pending'
            : 'accepted'
          : 'none';

      // Delta for accepted follower/following counts (pending requests NEVER affect counts!)
      const acceptedDelta =
        currentStatus === 'accepted' && nextStatus === 'none'
          ? -1
          : currentStatus !== 'accepted' && nextStatus === 'accepted'
          ? 1
          : 0;

      // 1. Optimistic Set updates
      setFollowingIds((prev) => {
        const next = new Set(prev);
        if (nextStatus === 'accepted') next.add(targetIdStr);
        else next.delete(targetIdStr);
        try {
          localStorage.setItem(`eva_following_${currentUserId}`, JSON.stringify(Array.from(next)));
          localStorage.setItem('eva_following', JSON.stringify(Array.from(next)));
        } catch {}
        try {
          window.dispatchEvent(
            new CustomEvent('eva_follow_changed', {
              detail: {
                targetUserId: targetIdStr,
                newFollowState: nextStatus === 'accepted',
                followStatus: nextStatus,
                followingIds: Array.from(next),
              },
            })
          );
        } catch {}
        return next;
      });

      setPendingFollowingIds((prev) => {
        const next = new Set(prev);
        if (nextStatus === 'pending') next.add(targetIdStr);
        else next.delete(targetIdStr);
        try {
          localStorage.setItem(`eva_pending_following_${currentUserId}`, JSON.stringify(Array.from(next)));
        } catch {}
        return next;
      });

      if (acceptedDelta !== 0) {
        setCurrentUser((prev) => {
          if (!prev) return prev;
          const currentFollowing = prev.stats?.followingCount || 0;
          const updated = {
            ...prev,
            stats: {
              ...prev.stats,
              followingCount: Math.max(0, currentFollowing + acceptedDelta),
            },
          };
          saveStoredSessionUser(updated);
          return updated;
        });

        setUsers((prev) => {
          const nextUsers = prev.map((u) => {
            if (u.id === targetIdStr) {
              const curr = u.stats?.followersCount || 0;
              return {
                ...u,
                stats: {
                  ...u.stats,
                  followersCount: Math.max(0, curr + acceptedDelta),
                },
              };
            }
            if (u.id === currentUserId) {
              const curr = u.stats?.followingCount || 0;
              return {
                ...u,
                stats: {
                  ...u.stats,
                  followingCount: Math.max(0, curr + acceptedDelta),
                },
              };
            }
            return u;
          });
          syncState({ users: nextUsers });
          return nextUsers;
        });

        setViewedProfileUser((prev) => {
          if (!prev || prev.id !== targetIdStr) return prev;
          const curr = prev.stats?.followersCount || 0;
          return {
            ...prev,
            stats: {
              ...prev.stats,
              followersCount: Math.max(0, curr + acceptedDelta),
            },
          };
        });
      }

      // 2. Supabase Persistence
      if (supabaseConfig.mode === 'live' && client) {
        try {
          if (nextStatus === 'pending' || nextStatus === 'accepted') {
            const res = await createFollowRelationship(
              client,
              myIdStr,
              targetIdStr,
              nextStatus === 'pending'
            );
            if (res.error) throw res.error;

            if (nextStatus === 'pending') {
              showToast('تم إرسال طلب المتابعة', 'سيظهر لك محتوى الحساب فور قبول طلبك', 'info');
            }
          } else {
            const res = await removeFollowRelationship(client, myIdStr, targetIdStr);
            if (res.error) throw res.error;
            if (currentStatus === 'pending') {
              showToast('تم إلغاء طلب المتابعة', undefined, 'info');
            }
          }
        } catch (err) {
          console.warn('Error syncing follow with Supabase:', err);
          // Roll back cleanly on failure
          setFollowingIds((prev) => {
            const next = new Set(prev);
            if (currentStatus === 'accepted') next.add(targetIdStr);
            else next.delete(targetIdStr);
            return next;
          });
          setPendingFollowingIds((prev) => {
            const next = new Set(prev);
            if (currentStatus === 'pending') next.add(targetIdStr);
            else next.delete(targetIdStr);
            return next;
          });
          showToast('تعذر تحديث حالة المتابعة، حاول مجدداً', undefined, 'error');
          return currentStatus === 'accepted';
        }
      }

      return nextStatus === 'accepted';
    });
    return Boolean(lockedRes);
  };

  const updateOnlineStatusPreference = async (enabled: boolean): Promise<void> => {
    const activeProfile = currentUser || getStoredSessionUser(currentUserId);
    if (!activeProfile?.id) return;
    const targetId = String(activeProfile.id);

    const updatedUser: EvaUser = {
      ...activeProfile,
      show_online_status: enabled,
    };

    setCurrentUser(updatedUser);
    setUsers((prev) => prev.map((u) => (u.id === targetId ? { ...u, show_online_status: enabled } : u)));
    setProfilesMap((prev) => ({
      ...prev,
      [targetId]: { ...(prev[targetId] || {}), ...updatedUser },
    }));

    saveStoredSessionUser(updatedUser);

    const client = getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (client && !shouldSkipNetworkRequest('profile_sync')) {
      runDebouncedSync(
        `online_pref_${targetId}`,
        async () => {
          await Promise.allSettled([
            isValidUuid(targetId)
              ? safeResilientUpdate(client, 'profiles', { show_online_status: enabled }, 'id', targetId)
              : Promise.resolve(),
            safeResilientUpdate(client, 'eva_users', { show_online_status: enabled }, 'id', targetId),
          ]);
        },
        600
      );
    }

    showToast('حالة النشاط', enabled ? 'تم تفعيل إظهار حالة النشاط' : 'تم إخفاء حالة النشاط', 'info');
  };

  const updatePrivateAccountPreference = async (nextPrivate: boolean): Promise<boolean> => {
    const prevUser = currentUser || getStoredSessionUser(currentUserId);
    if (!prevUser?.id) return false;
    const targetId = String(prevUser.id);
    const prevPrivate = Boolean(prevUser.is_private);

    const updatedUser: EvaUser = {
      ...prevUser,
      is_private: nextPrivate,
    };

    // 1. Optimistic UI + immediate localStorage cache (`bisho_cached_profile_v1`) update
    setCurrentUser(updatedUser);
    setUsers((prev) => prev.map((u) => (u.id === targetId ? { ...u, is_private: nextPrivate } : u)));
    setProfilesMap((prev) => ({
      ...prev,
      [targetId]: { ...(prev[targetId] || updatedUser), is_private: nextPrivate },
    }));
    setCachedProfile(targetId, { is_private: nextPrivate });
    saveStoredSessionUser(updatedUser);

    const client = getSupabaseClient(supabaseConfig) || supabase;
    if (!client) {
      return true;
    }

    try {
      const { error: profilesErr } = await client
        .from('profiles')
        .update({ is_private: nextPrivate })
        .eq('id', targetId);

      // Best-effort mirror to eva_users (ignore if column not present)
      try {
        await client.from('eva_users').update({ is_private: nextPrivate }).eq('id', targetId);
      } catch {}

      if (profilesErr) {
        throw profilesErr;
      }

      // 2. Private -> Public Auto-Accept all pending follow requests
      if (prevPrivate && !nextPrivate) {
        const { acceptedCount } = await autoAcceptAllPendingRequests(client, targetId);
        if (acceptedCount > 0) {
          setCurrentUser((prev) => {
            if (!prev) return prev;
            const nextState = {
              ...prev,
              is_private: false,
              stats: {
                ...prev.stats,
                followersCount: (prev.stats?.followersCount || 0) + acceptedCount,
              },
            };
            saveStoredSessionUser(nextState);
            return nextState;
          });
        }
        window.dispatchEvent(new CustomEvent('bisho_follow_requests_changed'));
        showToast(
          'حسابك الآن عام',
          acceptedCount > 0
            ? `تم قبول ${acceptedCount} من طلبات المتابعة المعلقة تلقائياً`
            : 'يمكن للجميع الآن رؤية منشوراتك ومقاطع Bishot وقصصك',
          'success'
        );
      } else {
        showToast(
          nextPrivate ? 'تم تفعيل الحساب الخاص' : 'حسابك الآن عام',
          nextPrivate
            ? 'لن يتمكن سوى المتابعين المقبولين من رؤية محتواك'
            : 'يمكن للجميع الآن رؤية محتواك',
          'success'
        );
      }

      return true;
    } catch (err) {
      console.error('Error updating is_private in Supabase:', err);
      // Roll back cleanly ONLY if Supabase fails
      if (prevUser) {
        setCurrentUser(prevUser);
        saveStoredSessionUser(prevUser);
      }
      setUsers((prev) => prev.map((u) => (u.id === targetId ? { ...u, is_private: prevPrivate } : u)));
      setProfilesMap((prev) => ({
        ...prev,
        [targetId]: { ...(prev[targetId] || updatedUser), is_private: prevPrivate },
      }));
      setCachedProfile(targetId, { is_private: prevPrivate });
      showToast('تعذر حفظ إعداد الخصوصية', 'يرجى المحاولة مرة أخرى', 'error');
      return false;
    }
  };

  // Real Dynamic Presence Helpers with Privacy Guard (powered by PresenceProvider)
  const isUserOnline = (userOrId: EvaUser | string): boolean => {
    // CRITICAL PRIVACY RULE:
    // If the current logged-in user disables activity status, they MUST NOT see anyone else's online status
    if (currentUser?.show_online_status === false) {
      return false;
    }

    const userId = typeof userOrId === 'string' ? userOrId : userOrId?.id;
    if (!userId) return false;

    // Check if target user disabled their activity status
    const targetUser =
      typeof userOrId === 'string'
        ? users.find((u) => u.id === userOrId) || profilesMap[userOrId]
        : userOrId;
    if (targetUser && targetUser.show_online_status === false) {
      return false;
    }

    // Strictly driven by real-time presence channel (`bisho-online-presence`)
    return onlineUserIds.includes(String(userId));
  };

  const getUserPresenceText = (userOrId: EvaUser | string): { isOnline: boolean; text: string } => {
    // CRITICAL PRIVACY RULE:
    if (currentUser?.show_online_status === false) {
      return { isOnline: false, text: 'غير متصل' };
    }

    const userId = typeof userOrId === 'string' ? userOrId : userOrId?.id;
    const targetUser =
      typeof userOrId === 'string'
        ? users.find((u) => u.id === userOrId) || profilesMap[userOrId]
        : userOrId;

    if (targetUser && targetUser.show_online_status === false) {
      return { isOnline: false, text: 'غير متصل' };
    }

    if (userId && onlineUserIds.includes(String(userId))) {
      return { isOnline: true, text: 'متصل الآن' };
    }

    if (!targetUser || !targetUser.lastActiveAt) {
      return { isOnline: false, text: 'غير متصل' };
    }
    const lastActive = new Date(targetUser.lastActiveAt).getTime();
    if (isNaN(lastActive)) {
      return { isOnline: false, text: 'غير متصل' };
    }

    const diffSec = Math.max(0, Math.floor((Date.now() - lastActive) / 1000));
    if (diffSec < 60) {
      return { isOnline: false, text: 'نشط منذ لحظات' };
    }
    if (diffSec < 3600) {
      const min = Math.max(1, Math.floor(diffSec / 60));
      return { isOnline: false, text: `نشط منذ ${min} د` };
    }
    if (diffSec < 86400) {
      const hrs = Math.floor(diffSec / 3600);
      return { isOnline: false, text: `نشط منذ ${hrs} س` };
    }
    const days = Math.floor(diffSec / 86400);
    return { isOnline: false, text: `نشط منذ ${days} يوم` };
  };

  // Submit Report
  const submitReport = async (
    targetType: 'post' | 'user' | 'comment',
    targetId: string,
    targetName: string,
    category: string,
    reason: string
  ) => {
    const cleanReason = sanitizeTextInput(reason, TEXT_LIMITS.reportReason);
    if (!targetId || !cleanReason) {
      showToast('يرجى كتابة سبب واضح للبلاغ', undefined, 'warning');
      return;
    }

    await withActionLock(`report:${targetType}:${targetId}`, async () => {
      const newReport: EvaReport = {
        id: `rep-${Date.now()}`,
        targetType,
        targetId,
        targetSummary: `بلاغ ضد ${targetName}`,
        reporterId: currentUser?.id || currentUserId || 'usr-reporter',
        reporterName: currentUser?.username || 'عضو вιѕнσ',
        reporterHandle: currentUser?.handle || '@reporter',
        accusedId: targetId,
        accusedName: targetName,
        accusedHandle: `@target_${targetId.slice(-4)}`,
        category: category as any,
        severity: 'medium',
        reason: cleanReason,
        status: 'pending',
        createdAt: new Date().toISOString(),
      };

      setReports((prev) => {
        const updated = [newReport, ...prev];
        syncState({ reports: updated });
        return updated;
      });

      const client = getSupabaseClient(supabaseConfig);
      if (supabaseConfig.mode === 'live' && client) {
        void client.from('eva_reports').insert([{
          id: newReport.id,
          target_type: newReport.targetType,
          target_id: newReport.targetId,
          target_summary: newReport.targetSummary,
          reporter_id: newReport.reporterId,
          reporter_name: newReport.reporterName,
          reporter_handle: newReport.reporterHandle,
          accused_id: newReport.accusedId,
          accused_name: newReport.accusedName,
          accused_handle: newReport.accusedHandle,
          category: newReport.category,
          reason: newReport.reason,
          status: 'pending',
          created_at: newReport.createdAt,
        }]);
      }

      showToast('تم إرسال البلاغ للإشراف', 'شكراً لمساعدتك في الحفاظ على مجتمع вιѕнσ آمناً', 'success');
    });
  };

  // Permanent Post Deletion (Owner OR Founder/Admin -> Supabase hard delete + removed_posts tombstone + Storage cleanup)
  const deletePost = async (postId: string, reason?: string) => {
    const cleanId = String(postId || '').trim();
    const target = posts.find((p) => String(p.id) === cleanId);
    const isStaff = isFounderOrAdminUser(currentUser);
    if (!currentUser?.id || (target && !canDeleteContent(currentUser, target))) {
      showToast('تعذر الحذف، حاول مجدداً', undefined, 'error');
      return;
    }

    await withActionLock(`delete_post:${cleanId}`, async () => {
      const client = supabase || getSupabaseClient(supabaseConfig);
      const result = await permanentlyDeletePost({
        supabase: client,
        postId: cleanId,
        currentUserId: String(currentUser.id),
        post: target,
        allowAdminOverride: isStaff,
      });

      if (!result.ok) {
        showToast(result.errorMessage || 'تعذر الحذف، حاول مجدداً', undefined, 'error');
        return;
      }

      setPosts((prev) => {
        const updated = prev.filter((p) => String(p.id) !== cleanId);
        syncState({ posts: updated });
        return updated;
      });

      addAuditLog('post_deleted', cleanId, `حذف المنشور. السبب: ${reason || 'حذف من صاحب المحتوى'}`);
      showToast('تم الحذف بنجاح', undefined, 'success');
    });
  };

  // Edit Post Function (Ownership-verified + sanitized)
  const editPost = async (postId: string, newContent: string): Promise<boolean> => {
    const cleanContent = sanitizeTextInput(newContent, TEXT_LIMITS.post);
    if (!cleanContent) return false;

    const target = posts.find((p) => p.id === postId);
    const ownerId = target?.authorId || target?.author?.id;
    if (target && !canModifyContent(currentUser, ownerId)) {
      showToast('لا تملك صلاحية تعديل هذا المنشور', undefined, 'error');
      return false;
    }

    const res = await withActionLock(`edit_post:${postId}`, async () => {
      setPosts((prev) => {
        const updated = prev.map((p) =>
          p.id === postId ? { ...p, content: cleanContent } : p
        );
        syncState({ posts: updated });
        return updated;
      });

      const client = getSupabaseClient(supabaseConfig);
      if (supabaseConfig.mode === 'live' && client) {
        try {
          void client.from('posts').update({ content: cleanContent }).eq('id', postId);
        } catch (e) {}
        try {
          void client.from('eva_posts').update({ content: cleanContent }).eq('id', postId);
        } catch (e) {}
      }

      showToast('تم تعديل المنشور بنجاح ✨', undefined, 'success');
      return true;
    });
    return Boolean(res);
  };

  // Moderation: Ban User (Strict admin/moderator verification + dual table sync for real-time enforcement)
  const banUser = async (userId: string, reason: string, duration: '24h' | '7d' | '30d' | 'permanent' = 'permanent') => {
    if (!isUserAdmin(currentUser)) {
      showToast('هذا الإجراء مخصص للمشرفين فقط', undefined, 'error');
      return;
    }
    const cleanReason = sanitizeTextInput(reason, TEXT_LIMITS.reportReason) || 'مخالفة شروط الاستخدام';

    await withActionLock(`ban_user:${userId}`, async () => {
      let bannedUntil: string | null = null;
      const now = new Date();
      if (duration === '24h') bannedUntil = new Date(now.getTime() + 24 * 3600 * 1000).toISOString();
      else if (duration === '7d') bannedUntil = new Date(now.getTime() + 7 * 86400 * 1000).toISOString();
      else if (duration === '30d') bannedUntil = new Date(now.getTime() + 30 * 86400 * 1000).toISOString();

      const newStatus = duration === 'permanent' ? ('banned' as const) : ('suspended' as const);

      setUsers((prev) => {
        const updated: EvaUser[] = prev.map((u) => {
          if (u.id === userId) {
            return {
              ...u,
              is_banned: true,
              status: newStatus,
              banReason: cleanReason,
              bannedUntil,
              bannedAt: now.toISOString(),
            };
          }
          return u;
        });
        syncState({ users: updated });
        return updated;
      });

      const target = users.find((u) => u.id === userId);
      addAuditLog('user_ban', target?.handle || userId, `حظر المستخدم (${duration}). السبب: ${cleanReason}`);
      showToast('تم حظر المستخدم بنجاح', undefined, 'success');

      const client = getSupabaseClient(supabaseConfig);
      if (supabaseConfig.mode === 'live' && client) {
        const banPayload = {
          is_banned: true,
          status: newStatus,
          ban_reason: cleanReason,
          banned_until: bannedUntil,
          banned_at: now.toISOString(),
        };
        await Promise.allSettled([
          client.from('eva_users').update(banPayload).eq('id', userId),
          isValidUuid(userId)
            ? client.from('profiles').update({
                is_banned: true,
                status: newStatus,
                ban_reason: cleanReason,
                banned_until: bannedUntil,
              }).eq('id', userId)
            : Promise.resolve(),
        ]);
      }
    });
  };

  // Moderation: Unban User (Strict admin/moderator verification)
  const unbanUser = async (userId: string) => {
    if (!isUserAdmin(currentUser)) {
      showToast('هذا الإجراء مخصص للمشرفين فقط', undefined, 'error');
      return;
    }

    await withActionLock(`unban_user:${userId}`, async () => {
      setUsers((prev) => {
        const updated: EvaUser[] = prev.map((u) => {
          if (u.id === userId) {
            return {
              ...u,
              is_banned: false,
              status: 'active' as const,
              banReason: undefined,
              bannedUntil: null,
              bannedAt: null,
            };
          }
          return u;
        });
        syncState({ users: updated });
        return updated;
      });

      const target = users.find((u) => u.id === userId);
      addAuditLog('user_unban', target?.handle || userId, 'فك الحظر وإعادة تنشيط الحساب');
      showToast('تم فك الحظر بنجاح', 'تمت استعادة نشاط الحساب في قاعدة البيانات', 'success');

      const client = getSupabaseClient(supabaseConfig);
      if (supabaseConfig.mode === 'live' && client) {
        const unbanPayload = {
          is_banned: false,
          status: 'active',
          ban_reason: null,
          banned_until: null,
          banned_at: null,
        };
        await Promise.allSettled([
          client.from('eva_users').update(unbanPayload).eq('id', userId),
          isValidUuid(userId)
            ? client.from('profiles').update({
                is_banned: false,
                status: 'active',
                ban_reason: null,
                banned_until: null,
              }).eq('id', userId)
            : Promise.resolve(),
        ]);
      }
    });
  };

  const updateUserRole = async (userId: string, role: UserRole) => {
    if (!isUserAdmin(currentUser)) {
      showToast('هذا الإجراء مخصص للمشرفين فقط', undefined, 'error');
      return;
    }

    setUsers((prev) => {
      const updated = prev.map((u) => (u.id === userId ? { ...u, role } : u));
      syncState({ users: updated });
      return updated;
    });

    const client = getSupabaseClient(supabaseConfig);
    if (supabaseConfig.mode === 'live' && client) {
      await client.from('eva_users').update({ role }).eq('id', userId);
    }
    showToast('تم تعديل رتبة العضو بنجاح', undefined, 'success');
  };

  const resolveReport = async (reportId: string, action: 'delete_post' | 'ban_user' | 'dismiss', note: string) => {
    if (!isUserAdmin(currentUser)) {
      showToast('هذا الإجراء مخصص للمشرفين فقط', undefined, 'error');
      return;
    }
    const report = reports.find((r) => r.id === reportId);
    if (!report) return;

    if (action === 'delete_post' && report.targetType === 'post') {
      await deletePost(report.targetId, `إجراء بلاغ #${reportId}`);
    } else if (action === 'ban_user') {
      await banUser(report.accusedId, `إجراء بلاغ #${reportId}: ${report.reason}`);
    }

    setReports((prev) => {
      const updated = prev.map((r) => (r.id === reportId ? { ...r, status: 'resolved' as const, resolutionNote: note } : r));
      syncState({ reports: updated });
      return updated;
    });

    const client = getSupabaseClient(supabaseConfig);
    if (supabaseConfig.mode === 'live' && client) {
      client.from('eva_reports').update({
        status: 'resolved',
        resolution_note: note,
        resolved_by: currentUser?.username || 'مدير النظام',
        resolved_at: new Date().toISOString(),
      }).eq('id', reportId).then(() => {});
    }

    showToast('تمت معالجة البلاغ بنجاح', undefined, 'success');
  };

  // Supabase Save Config
  const saveConfig = async (url: string, anonKey: string, mode: 'live' | 'sandbox'): Promise<boolean> => {
    const newConfig: SupabaseConfig = {
      url: url.trim(),
      anonKey: anonKey.trim(),
      isConnected: false,
      mode,
      lastTestedAt: new Date().toISOString(),
    };

    saveStoredConfig(newConfig);
    setSupabaseConfig(newConfig);

    showToast('تم حفظ إعدادات Supabase', `الوضع الحالي: ${mode === 'live' ? 'اتصال حي سحابي (Anon Key)' : 'الوضع التجريبي'}`, 'success');
    await refreshData();
    return true;
  };

  const resetToDemo = () => {
    resetLocalDataToDefault();
    const local = loadAllLocalData();
    setUsers(local.users);
    setPosts(local.posts);
    setStories(local.stories);
    setComments(local.comments);
    setNotifications(local.notifications);
    setReports(local.reports);
    setAuditLogs(local.auditLogs);
    showToast('تمت استعادة البيانات الافتراضية', undefined, 'info');
  };

  const openUserProfile = (userOrId: any) => {
    if (!userOrId) {
      pushNavigation({
        tab: 'profile',
        activeChatUserId: null,
        activeChatUser: null,
        viewingProfileId: null,
        viewingProfileUser: null,
      });
      return;
    }

    let id = '';
    let username = '';

    if (typeof userOrId === 'string') {
      id = userOrId.trim();
    } else {
      // Robust ID extraction from multiple possible fields
      id = String(userOrId.id || userOrId.user_id || userOrId.author_id || userOrId.userId || userOrId.profiles?.id || '').trim();
      username = userOrId.username || userOrId.author?.username || userOrId.profiles?.username || '';
    }

    if (!id || id === 'undefined' || id === 'null') {
      pushNavigation({
        tab: 'profile',
        activeChatUserId: null,
        activeChatUser: null,
        viewingProfileId: null,
        viewingProfileUser: null,
      });
      return;
    }

    // إذا كان الحساب هو نفس المستخدم الحالي
    if (currentUser?.id === id || (username && currentUser?.username === username)) {
      pushNavigation({
        tab: 'profile',
        activeChatUserId: null,
        activeChatUser: null,
        viewingProfileId: null,
        viewingProfileUser: null,
      });
    } else {
      // فتح صفحة البروفايل الخاصة بهذا المستخدم المحدد
      let found: EvaUser | null = null;
      if (typeof userOrId === 'object' && userOrId.id) {
        found = userOrId as EvaUser;
      } else {
        found =
          profilesMap[id] ||
          profileCacheRef.current[id]?.user ||
          users.find((u) => u.id === id || u.handle?.toLowerCase() === id.toLowerCase()) ||
          null;
      }

      if (found) {
        profileCacheRef.current[id] = {
          ...(profileCacheRef.current[id] || {}),
          user: found,
        };
        setProfilesMap((prev) => ({ ...prev, [id]: { ...(prev[id] || {}), ...found! } }));
      }

      pushNavigation({
        tab: 'profile',
        activeChatUserId: null,
        activeChatUser: null,
        viewingProfileId: id,
        viewingProfileUser: found,
      });
    }
  };

  return (
    <EvaContext.Provider
      value={{
        theme,
        setTheme,
        toggleTheme,
        activeTab,
        setActiveTab: (tab: AppTab) => {
          if (tab === 'profile') {
            if (!viewedProfileIdRef.current && !requireAuth('سجّل دخولك للوصول إلى ملفك الشخصي')) {
              return;
            }
            pushNavigation({
              tab: 'profile',
              activeChatUserId: null,
              activeChatUser: null,
              viewingProfileId: viewedProfileIdRef.current,
              viewingProfileUser: viewedProfileUserRef.current,
            });
            return;
          }

          if (tab === 'notifications') {
            if (!requireAuth('سجّل دخولك لعرض إشعاراتك')) {
              return;
            }
            void markNotificationsAsRead();
            pushNavigation({
              tab: 'notifications',
              activeChatUserId: null,
              activeChatUser: null,
              viewingProfileId: null,
              viewingProfileUser: null,
            });
            return;
          }

          if (tab === 'chat') {
            if (!requireAuth('سجّل دخولك لفتح المحادثات والرسائل')) {
              return;
            }
          }

          // Main root tab selection (Bottom Navigation Bar: Home, Reels, Chat list, Explore, etc.)
          // Clear navStack cleanly and switch directly to that root tab
          clearNavStack();
          setNavDirection('tab');
          setPreviousTab(tab);
          const rootSnap: NavSnapshot = {
            tab,
            activeChatUserId: null,
            activeChatUser: null,
            viewingProfileId: null,
            viewingProfileUser: null,
          };
          applyNavSnapshot(rootSnap);
          if (typeof window !== 'undefined' && !isSpecialAuthPath()) {
            try {
              window.history.replaceState(null, '', buildPathForSnapshot(rootSnap));
            } catch {}
          }
        },
        isDevLabOpen,
        devLabInitialTab,
        openDevLab,
        closeDevLab,
        navStack,
        navDirection,
        pushNavigation,
        goBack,
        clearNavStack,
        registerBackHandler,
        previousTab,
        lang,
        toggleLanguage,
        toasts,
        showToast,
        dismissToast,
        liveNotification,
        dismissLiveNotification,
        isCreateHubOpen,
        setIsCreateHubOpen,
        isCreatePostOpen,
        setIsCreatePostOpen,
        isStoryCreatorOpen,
        setIsStoryCreatorOpen,
        isUploadReelOpen,
        setIsUploadReelOpen,
        isSupabaseModalOpen,
        setIsSupabaseModalOpen,
        isAdminConsoleOpen,
        setIsAdminConsoleOpen,
        isAuthModalOpen,
        setIsAuthModalOpen,
        authPromptMessage,
        setAuthPromptMessage,
        isGuest: !Boolean(activeUserObject?.id),
        requireAuth,
        isCompletingSignUp,
        setIsCompletingSignUp,
        activeStory,
        setActiveStory,
        activeCommentsPost,
        setActiveCommentsPost,
        isReelCommentsOpen,
        setIsReelCommentsOpen,
        isAnyCommentsOpen,
        activeReportTarget,
        setActiveReportTarget,
        activeShareTarget,
        setActiveShareTarget,
        sharePostToUser,
        currentUser: activeUserObject,
        setCurrentUser,
        setCurrentUserId,
        users,
        setUsers,
        profilesMap,
        setProfilesMap,
        conversations,
        setConversations,
        profileCacheRef,
        messagesCacheRef,
        posts,
        setPosts,
        stories,
        allStories,
        hasActiveStory:
          optimisticHasActiveStory ||
          dbHasActiveStory ||
          Boolean(activeUserObject && getStoriesForUser(activeUserObject, allStories).length > 0),
        setHasActiveStory: setGlobalHasActiveStory,
        addOptimisticStory,
        confirmOptimisticStory,
        rollbackOptimisticStory,
        refreshAllStories,
        getStoriesForUser: (targetUser: any, storiesList?: any[]) =>
          getStoriesForUser(targetUser, storiesList || allStories),
        comments,
        notifications,
        reports,
        auditLogs,
        chatMessages,
        setChatMessages,
        reels,
        setReels,
        activeChatId,
        setActiveChatId,
        activeChatUser,
        setActiveChatUser,
        openChatWithUser,
        viewedProfileId,
        setViewedProfileId,
        viewedProfileUser,
        setViewedProfileUser,
        openUserProfile,
        selectedReelId,
        setSelectedReelId,
        activeReelIdToOpen: selectedReelId,
        setActiveReelIdToOpen: setSelectedReelId,
        openCommentsOnReelLoad: isReelCommentsOpen,
        setOpenCommentsOnReelLoad: setIsReelCommentsOpen,
        selectedPostId,
        setSelectedPostId,
        isFollowsListOpen,
        setIsFollowsListOpen,
        followsListConfig,
        setFollowsListConfig,
        openFollowsList,
        supabaseConfig,
        authInitializing,
        isLoading,
        isAuthLoading,
        isLoggingOut,
        isProfileLoaded,
        user: activeUserObject,
        session,
        refreshUserProfile,
        resetToHomeView,
        closeAllModalsAndOverlays,
        login,
        register,
        logout,
        switchUser,
        updateProfile,
        createPost,
        toggleLikePost,
        toggleBookmarkPost,
        addComment,
        deleteComment,
        addStory,
        toggleLikeReel,
        addReelComment,
        createReel,
        publishReel: createReel,
        followingIds,
        pendingFollowingIds,
        isUserFollowing,
        getFollowStatus,
        toggleFollowUser,
        checkFollowStatus,
        sendNotification,
        markNotificationAsRead,
        markNotificationsAsRead,
        fetchNotifications,
        sendChatMessage,
        markChatAsRead,
        editChatMessage,
        deleteChatMessage,
        toggleMuteUser,
        isUserMuted,
        togglePinChat,
        isChatPinned,
        toggleBlockUser,
        blockUser,
        unblockUser,
        isUserBlocked,
        isBlockedByMe,
        hasBlockedMe,
        blockedByMeIds,
        blockedMeIds,
        blockedUsers,
        setBlockedUsers,
        onlineUserIds,
        updateOnlineStatusPreference,
        updatePrivateAccountPreference,
        isUserOnline,
        getUserPresenceText,
        submitReport,
        deletePost,
        editPost,
        banUser,
        unbanUser,
        updateUserXp,
        updateUserRole,
        resolveReport,
        saveConfig,
        refreshData,
        refreshAllData,
        resetToDemo,
        messages: chatMessages,
        unreadNotificationsCount,
        toggleLike,
        isLikedByMe,
        getCommentsForTarget,
        sendMessage,
        getConversation,
        getConversationMessages: getConversation,
        isFollowing: isUserFollowing,
        toggleFollow: toggleFollowUser,
      }}
    >
      {children}
    </EvaContext.Provider>
  );
};

export const useEva = () => {
  const context = useContext(EvaContext);
  if (!context) throw new Error('useEva must be used within an EvaProvider');
  return context;
};
