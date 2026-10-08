import React, { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from 'react';
import confetti from 'canvas-confetti';
import {
  EvaUser,
  EvaPost,
  EvaStory,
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
  getStoredUserLikes,
  saveStoredUserLikes,
  getLikedReelsFromStorage,
  saveLikedReelsToStorage,
  getStoredLocalNotifications,
  saveStoredLocalNotifications,
  loadAllLocalData,
  saveAllLocalData,
  resetLocalDataToDefault,
  getSupabaseClient,
} from '../lib/supabase';
import { normalizeUser, normalizePost, normalizeReport, normalizeAuditLog, normalizeMessage, normalizeReel, normalizeNotification } from '../lib/normalize';
import { playNotificationSound } from '../lib/notificationAudio';
import {
  getLocalSavedReels,
  setLocalSavedReels,
  loadDualStorageReels,
  bulletproofUploadAndInsertReel,
} from '../services/reelsStorage';

interface EvaContextType {
  // Navigation & UI State
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  lang: 'ar' | 'en';
  toggleLanguage: () => void;
  toasts: ToastMessage[];
  showToast: (title: string, description?: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
  dismissToast: (id: string) => void;
  liveNotification: EvaNotification | null;
  dismissLiveNotification: () => void;

  // Modals
  isCreatePostOpen: boolean;
  setIsCreatePostOpen: (open: boolean) => void;
  isUploadReelOpen: boolean;
  setIsUploadReelOpen: (open: boolean) => void;
  isSupabaseModalOpen: boolean;
  setIsSupabaseModalOpen: (open: boolean) => void;
  isAdminConsoleOpen: boolean;
  setIsAdminConsoleOpen: (open: boolean) => void;
  isAuthModalOpen: boolean;
  setIsAuthModalOpen: (open: boolean) => void;
  activeStory: EvaStory | null;
  setActiveStory: (story: EvaStory | null) => void;
  activeCommentsPost: EvaPost | null;
  setActiveCommentsPost: (post: EvaPost | null) => void;
  isReelCommentsOpen: boolean;
  setIsReelCommentsOpen: (open: boolean) => void;
  isAnyCommentsOpen: boolean;
  activeReportTarget: { type: 'post' | 'user'; id: string; name: string } | null;
  setActiveReportTarget: (target: { type: 'post' | 'user'; id: string; name: string } | null) => void;

  // Data
  currentUser: EvaUser | null;
  users: EvaUser[];
  posts: EvaPost[];
  stories: EvaStory[];
  comments: EvaComment[];
  notifications: EvaNotification[];
  reports: EvaReport[];
  auditLogs: EvaAuditLog[];
  chatMessages: EvaChatMessage[];
  setChatMessages: React.Dispatch<React.SetStateAction<EvaChatMessage[]>>;
  reels: EvaReel[];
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
  isLoading: boolean;
  selectedReelId: string | null;
  setSelectedReelId: (id: string | null) => void;

  // User Actions (Optimistic 0ms Delay)
  login: (handleOrEmail: string) => boolean;
  register: (username: string, handle: string, bio: string, avatarUrl?: string) => Promise<boolean>;
  logout: () => void;
  switchUser: (userId: string) => void;
  updateProfile: (data: Partial<EvaUser>) => Promise<void>;
  createPost: (content: string, mediaUrl?: string, mediaType?: 'image' | 'video' | 'none', category?: PostCategory, tags?: string[]) => Promise<void>;
  toggleLikePost: (postId: string) => Promise<void>;
  toggleBookmarkPost: (postId: string) => void;
  addComment: (postId: string, content: string) => Promise<void>;
  addStory: (mediaUrl: string, caption?: string) => Promise<void>;
  toggleLikeReel: (reelId: string) => Promise<void>;
  addReelComment: (reelId: string, content: string) => Promise<void>;
  createReel: (videoFile: File | string, caption: string, musicTitle?: string) => Promise<boolean>;
  isUserFollowing: (userId: string) => boolean;
  toggleFollowUser: (targetUserId: string) => Promise<boolean>;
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
  sendChatMessage: (receiverId: string, text: string) => Promise<void>;
  markChatAsRead: (partnerId: string) => void;
  editChatMessage: (messageId: string, newText: string) => Promise<boolean>;
  deleteChatMessage: (messageId: string) => Promise<boolean>;
  toggleMuteUser: (userId: string) => Promise<boolean>;
  isUserMuted: (userId: string) => boolean;
  toggleBlockUser: (userId: string) => Promise<boolean>;
  isUserBlocked: (userId: string) => boolean;
  isUserOnline: (userOrId: EvaUser | string) => boolean;
  getUserPresenceText: (userOrId: EvaUser | string) => { isOnline: boolean; text: string };
  submitReport: (targetType: 'post' | 'user' | 'comment', targetId: string, targetName: string, category: string, reason: string) => Promise<void>;

  // Moderation & Admin (Direct & Fast)
  deletePost: (postId: string, reason?: string) => Promise<void>;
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
  const [activeTab, setActiveTab] = useState<AppTab>('feed');
  const [lang, setLang] = useState<'ar' | 'en'>('ar');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  // Modals state
  const [isCreatePostOpen, setIsCreatePostOpen] = useState(false);
  const [isUploadReelOpen, setIsUploadReelOpen] = useState(false);
  const [isSupabaseModalOpen, setIsSupabaseModalOpen] = useState(false);
  const [isAdminConsoleOpen, setIsAdminConsoleOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [activeStory, setActiveStory] = useState<EvaStory | null>(null);
  const [activeCommentsPost, setActiveCommentsPost] = useState<EvaPost | null>(null);
  const [isReelCommentsOpen, setIsReelCommentsOpen] = useState(false);
  const [activeReportTarget, setActiveReportTarget] = useState<{ type: 'post' | 'user'; id: string; name: string } | null>(null);

  const isAnyCommentsOpen = Boolean(activeCommentsPost !== null || isReelCommentsOpen);

  // Core Data: Instant synchronous initialization from local cache (0ms delay, no blank screen)
  const [initialCache] = useState(() => loadAllLocalData());
  const [users, setUsers] = useState<EvaUser[]>(() => initialCache.users);
  const [posts, setPosts] = useState<EvaPost[]>(() => initialCache.posts);
  const [stories, setStories] = useState<EvaStory[]>(() => initialCache.stories);
  const [comments, setComments] = useState<EvaComment[]>(() => initialCache.comments);
  const [notifications, setNotifications] = useState<EvaNotification[]>(() => initialCache.notifications);
  const [liveNotification, setLiveNotification] = useState<EvaNotification | null>(null);
  const [reports, setReports] = useState<EvaReport[]>(() => initialCache.reports);
  const [auditLogs, setAuditLogs] = useState<EvaAuditLog[]>(() => initialCache.auditLogs);
  const [chatMessages, setChatMessages] = useState<EvaChatMessage[]>(() => initialCache.chatMessages);
  // Initialize reels synchronously from permanent dual-storage (Zero Blank Screen / Zero Rebuild Loss)
  const [reels, setReels] = useState<EvaReel[]>(() => getLocalSavedReels());
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [activeChatUser, setActiveChatUser] = useState<EvaUser | null>(null);
  const [previousTab, setPreviousTab] = useState<AppTab>('feed');
  const [viewedProfileId, setViewedProfileId] = useState<string | null>(null);
  const [viewedProfileUser, setViewedProfileUser] = useState<EvaUser | null>(null);
  const [selectedReelId, setSelectedReelId] = useState<string | null>(null);

  // 1. مفتاح تخزين الجلسة الموحد (Storage Key)
  const SESSION_KEY = 'eva_persistent_user_session';

  // 2. استعادة الجلسة فوراً عند تشغيل التطبيق (Instant Hydration on Mount)
  const [currentUser, setCurrentUser] = useState<EvaUser | null>(() => {
    // قراءة الجلسة فوراً عند أول تشغيل لمنع أي رمشة أو تحويل لصفحة الدخول
    try {
      const saved = localStorage.getItem('eva_persistent_user_session') || localStorage.getItem('eva_session_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [currentUserId, setCurrentUserId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('eva_persistent_user_session') || localStorage.getItem('eva_session_user');
      if (saved) {
        const parsed = JSON.parse(saved);
        return parsed?.id ? String(parsed.id) : '';
      }
    } catch {}
    return '';
  });

  const [isAuthLoading, setIsAuthLoading] = useState(false);

  // تحديث بيانات المستخدم في الخلفية من Supabase
  useEffect(() => {
    if (!currentUser?.id) return;

    const refreshUserData = async () => {
      try {
        const client = getSupabaseClient(supabaseConfig) || getSupabaseClient();
        if (!client) return;

        const { data, error } = await client
          .from('eva_users')
          .select('*')
          .eq('id', String(currentUser.id))
          .single();

        if (data && !error) {
          // دمج وتحديث البيانات مع الحفاظ على الجلسة
          const normalized = normalizeUser(data);
          const updatedUser = { ...currentUser, ...normalized };
          setCurrentUser(updatedUser);
          setCurrentUserId(updatedUser.id);
          localStorage.setItem('eva_persistent_user_session', JSON.stringify(updatedUser));
          localStorage.setItem('eva_session_user', JSON.stringify(updatedUser));
        }
      } catch (err) {
        console.warn('Silent refresh error:', err);
      }
    };

    void refreshUserData();
  }, []);

  // Muted and Blocked Users state (per currentUser)
  const [mutedUserIds, setMutedUserIds] = useState<Set<string>>(() => {
    try {
      const stored = localStorage.getItem(`eva_mutes_${getStoredCurrentUserId()}`);
      return stored ? new Set(JSON.parse(stored)) : new Set();
    } catch {
      return new Set();
    }
  });

  const [blockedUserIds, setBlockedUserIds] = useState<Set<string>>(() => {
    try {
      const stored = localStorage.getItem(`eva_blocks_${getStoredCurrentUserId()}`);
      return stored ? new Set(JSON.parse(stored)) : new Set();
    } catch {
      return new Set();
    }
  });

  // Keep muted, blocked, and following states synchronized on user shift/login/logout
  useEffect(() => {
    if (!currentUserId) {
      setMutedUserIds(new Set());
      setBlockedUserIds(new Set());
      setFollowingIds(new Set());
      return;
    }
    try {
      const storedMutes = localStorage.getItem(`eva_mutes_${currentUserId}`);
      setMutedUserIds(storedMutes ? new Set(JSON.parse(storedMutes)) : new Set());
      
      const storedBlocks = localStorage.getItem(`eva_blocks_${currentUserId}`);
      setBlockedUserIds(storedBlocks ? new Set(JSON.parse(storedBlocks)) : new Set());

      const storedFollowing = localStorage.getItem(`eva_following_${currentUserId}`);
      setFollowingIds(storedFollowing ? new Set(JSON.parse(storedFollowing)) : new Set());
    } catch {
      setMutedUserIds(new Set());
      setBlockedUserIds(new Set());
      setFollowingIds(new Set());
    }
  }, [currentUserId]);

  const showToast = useCallback(
    (title: string, description?: string, type: 'success' | 'error' | 'info' | 'warning' = 'info') => {
      const id = Math.random().toString(36).substring(2, 9);
      setToasts((prev) => [...prev, { id, title, description, type }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4000);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Realtime Following state per currentUser
  const [followingIds, setFollowingIds] = useState<Set<string>>(() => {
    try {
      const stored = localStorage.getItem(`eva_following_${getStoredCurrentUserId()}`);
      return stored ? new Set(JSON.parse(stored)) : new Set();
    } catch {
      return new Set();
    }
  });

  // Dynamic Presence Heartbeat (Every 60s update currentUser last_seen / last_active_at)
  useEffect(() => {
    if (!currentUserId) return;

    const pulsePresence = () => {
      const nowIso = new Date().toISOString();
      setUsers((prev) =>
        prev.map((u) => (u.id === currentUserId ? { ...u, lastActiveAt: nowIso } : u))
      );

      const client = getSupabaseClient(supabaseConfig);
      if (supabaseConfig.mode === 'live' && client) {
        void client
          .from('eva_users')
          .update({
            last_seen: nowIso,
            last_active_at: nowIso,
          })
          .eq('id', currentUserId);
      }
    };

    pulsePresence();
    const interval = setInterval(pulsePresence, 60000);
    return () => clearInterval(interval);
  }, [currentUserId, supabaseConfig.mode]);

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
      client
        .from('eva_mutes')
        .select('muted_id')
        .eq('user_id', currentUserId)
        .then(({ data }) => {
          if (data && data.length > 0) {
            setMutedUserIds((prev) => {
              const next = new Set(prev);
              data.forEach((row: any) => next.add(row.muted_id));
              return next;
            });
          }
        });

      client
        .from('eva_blocks')
        .select('blocked_id')
        .eq('user_id', currentUserId)
        .then(({ data }) => {
          if (data && data.length > 0) {
            setBlockedUserIds((prev) => {
              const next = new Set(prev);
              data.forEach((row: any) => next.add(row.blocked_id));
              return next;
            });
          }
        });

      client
        .from('eva_follows')
        .select('following_id')
        .eq('follower_id', currentUserId)
        .then(({ data }) => {
          if (data && data.length > 0) {
            setFollowingIds((prev) => {
              const next = new Set(prev);
              data.forEach((row: any) => next.add(row.following_id));
              try {
                localStorage.setItem(`eva_following_${currentUserId}`, JSON.stringify(Array.from(next)));
              } catch {}
              return next;
            });
          }
        });
    }
  }, [currentUserId, supabaseConfig]);

  const dismissLiveNotification = useCallback(() => {
    setLiveNotification(null);
  }, []);

    // Sync isolated user interaction states (Strict per-user Likes & Notifications)
  const fetchNotifications = useCallback(async () => {
    if (!currentUserId) return;

    // 1. Read local backup from localStorage
    const storedLocalNotifs = getStoredLocalNotifications(currentUserId);
    if (storedLocalNotifs.length > 0 && notifications.length === 0) {
      setNotifications(storedLocalNotifs);
    }

    const client = getSupabaseClient(supabaseConfig);
    if (supabaseConfig.mode === 'live' && client) {
      try {
        const { data: tableNotifs, error } = await client
          .from('eva_notifications')
          .select('*')
          .eq('recipient_id', currentUserId)
          .order('created_at', { ascending: false })
          .limit(30);

        if (error) {
          console.warn('Fetch Notifications Info:', error);
          return;
        }

        if (tableNotifs) {
          const parsedTableNotifs: EvaNotification[] = tableNotifs.map(normalizeNotification);

          setNotifications((prev) => {
            const prevMap = new Map(prev.map(n => [n.id, n]));
            const newUnreads = parsedTableNotifs.filter(n => !prevMap.has(n.id) && !n.isRead);
            const hasNewUnread = newUnreads.length > 0;
            const latestNewNotif = hasNewUnread ? newUnreads[0] : null;

            if (hasNewUnread && latestNewNotif) {
              const isMuted = latestNewNotif.actorId ? mutedUserIds.has(latestNewNotif.actorId) : false;
              if (!isMuted) {
                playNotificationSound();
                setLiveNotification(latestNewNotif);
                showToast(`${latestNewNotif.actorName || 'عضو إيفا'}`, latestNewNotif.message, 'info');
              }
            }

            // Smart state merging to prevent disappearing/deleted notifications on update
            const ids = new Set(prev.map(p => p.id));
            const combined = [...prev];
            parsedTableNotifs.forEach(item => {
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
            saveStoredLocalNotifications(currentUserId, sorted);
            return sorted;
          });
        }
      } catch (err) {
        console.warn('Error fetching notifications:', err);
      }
    }
  }, [currentUserId, supabaseConfig, mutedUserIds, showToast, notifications.length]);

  useEffect(() => {
    if (!currentUserId) return;
    const userPostLikes = getStoredUserLikes(currentUserId, 'posts');
    const userReelLikes = getStoredUserLikes(currentUserId, 'reels');

    setPosts((prev) =>
      prev.map((p) => ({
        ...p,
        isLikedByMe: userPostLikes.has(p.id),
      }))
    );

    setReels((prev) =>
      prev.map((r) => ({
        ...r,
        isLikedByMe: userReelLikes.has(r.id),
      }))
    );

    void fetchNotifications();
  }, [currentUserId, activeTab, fetchNotifications]);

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
  const activeUserObject: EvaUser | null = currentUser
    ? users.find((u) => u.id === currentUser.id) || currentUser
    : (currentUserId ? users.find((u) => u.id === currentUserId) || null : null);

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
      if (data.reels) {
        setLocalSavedReels(data.reels);
      }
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
    if (!isSilent) {
      setIsLoading(true);
    }
    const currentConfig = getStoredConfig();
    const client = getSupabaseClient(currentConfig);

    try {
      if (currentConfig.mode === 'live' && client) {
        const [uRes, pRes, rRes, aRes, mRes, rlRes, nRes] = await Promise.all([
          client.from('eva_users').select('*').order('created_at', { ascending: false }),
          client.from('eva_posts').select('*').order('created_at', { ascending: false }),
          client.from('eva_reports').select('*').order('created_at', { ascending: false }),
          client.from('eva_audit_logs').select('*').order('timestamp', { ascending: false }),
          client.from('eva_messages').select('*').order('created_at', { ascending: true }),
          client.from('eva_reels').select('*').order('created_at', { ascending: false }),
          client.from('eva_notifications').select('*').eq('recipient_id', currentUserId).order('created_at', { ascending: false }).limit(30),
        ]);

        const local = loadAllLocalData();
        let loadedUsers = local.users;

        if (uRes.data && uRes.data.length > 0) {
          loadedUsers = uRes.data.map(normalizeUser);
        }
        setUsers(loadedUsers);

        if (pRes.data && pRes.data.length > 0) {
          const mappedPosts = pRes.data.map((p: any) =>
            normalizePost(p, loadedUsers.find((u) => u.id === (p.author_id || p.authorId)))
          );
          setPosts(mappedPosts);
        } else {
          setPosts(local.posts);
        }

        setStories(local.stories);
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

        if (mRes?.data && mRes.data.length > 0) {
          setChatMessages(mRes.data.map(normalizeMessage));
        } else {
          setChatMessages(local.chatMessages);
        }

        // Fetch reels via Permanent Dual-Storage Service (Guarantees Strict Persistence & Zero Reset)
        const dualReels = await loadDualStorageReels(loadedUsers);
        setReels(dualReels);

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
        setNotifications(local.notifications);
        setReports(local.reports);
        setAuditLogs(local.auditLogs);
        setChatMessages(local.chatMessages);
        setReels(local.reels);
      }
    } catch (err) {
      console.error('Error fetching Supabase data:', err);
      const local = loadAllLocalData();
      setUsers(local.users);
      setPosts(local.posts);
      setStories(local.stories);
      setComments(local.comments);
      setNotifications(local.notifications);
      setReports(local.reports);
      setAuditLogs(local.auditLogs);
      setChatMessages(local.chatMessages);
      setReels(local.reels);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Initial mount: Direct background sync without blocking UI or artificial delays
  useEffect(() => {
    refreshData(true);
  }, [refreshData]);

  // Realtime subscription to Supabase posts with clean cleanup
  useEffect(() => {
    if (supabaseConfig.mode !== 'live') return;
    const client = getSupabaseClient(supabaseConfig);
    if (!client) return;

    const channel = client
      .channel('public:eva_posts_realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'eva_posts' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const author = usersRef.current.find(
              (u: EvaUser) => u.id === (payload.new.author_id || payload.new.authorId)
            );
            const newPost = normalizePost(payload.new, author);
            setPosts((prev) => (prev.some((p) => p.id === newPost.id) ? prev : [newPost, ...prev]));
          } else if (payload.eventType === 'UPDATE') {
            const author = usersRef.current.find(
              (u: EvaUser) => u.id === (payload.new.author_id || payload.new.authorId)
            );
            const updatedPost = normalizePost(payload.new, author);
            setPosts((prev) => prev.map((p) => (p.id === updatedPost.id ? { ...p, ...updatedPost } : p)));
          } else if (payload.eventType === 'DELETE') {
            const deletedId = String(payload.old?.id);
            setPosts((prev) => prev.filter((p) => p.id !== deletedId));
          }
        }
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

  // Realtime subscription to Supabase messages with clean cleanup
  useEffect(() => {
    if (supabaseConfig.mode !== 'live') return;
    const client = getSupabaseClient(supabaseConfig);
    if (!client) return;

    const channel = client
      .channel('public:eva_messages_realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'eva_messages' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const newMsg = normalizeMessage(payload.new);
            setChatMessages((prev) => (prev.some((m) => m.id === newMsg.id) ? prev : [...prev, newMsg]));
          } else if (payload.eventType === 'UPDATE') {
            const updatedMsg = normalizeMessage(payload.new);
            setChatMessages((prev) => prev.map((m) => (m.id === updatedMsg.id ? { ...m, ...updatedMsg } : m)));
          }
        }
      )
      .subscribe();

    return () => {
      try {
        client.removeChannel(channel);
      } catch (err) {
        console.warn('Realtime messages channel cleanup error:', err);
      }
    };
  }, [supabaseConfig.mode, supabaseConfig.url, supabaseConfig.anonKey]);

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

  // Bulletproof Interval Polling Engine (Every 3 seconds, Zero WebSockets Headache)
  useEffect(() => {
    if (!currentUserId) return;

    // Fetch immediately on mount/user-change
    void fetchNotifications();

    // Set up secure periodic polling interval
    const interval = setInterval(() => {
      void fetchNotifications();
    }, 3000);

    return () => clearInterval(interval);
  }, [currentUserId, fetchNotifications]);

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

  // User XP & Level Calculation
  const updateUserXp = async (userId: string, xpChange: number, reason?: string) => {
    let newLevel = 1;
    let newXp = 0;

    setUsers((prev) => {
      const updated = prev.map((u) => {
        if (u.id === userId) {
          newXp = Math.max(0, u.xp + xpChange);
          newLevel = Math.max(1, Math.floor(Math.sqrt(newXp / 100)) + 1);
          return {
            ...u,
            xp: newXp,
            level: newLevel,
          };
        }
        return u;
      });
      syncState({ users: updated });
      return updated;
    });

    const client = getSupabaseClient(supabaseConfig);
    if (supabaseConfig.mode === 'live' && client) {
      await client.from('eva_users').update({ xp: newXp, level: newLevel }).eq('id', userId);
    }

    if (xpChange > 0 && currentUserId && userId === currentUserId) {
      showToast(`+${xpChange} XP مكافأة خبرة!`, reason || 'تفاعل رائع في مجتمع EVA', 'info');
    }
  };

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
      setCurrentUser(found);
      setCurrentUserId(found.id);
      saveStoredSessionUser(found);
      setIsAuthModalOpen(false);
      showToast(`مرحباً بك مجدداً ${found.username}!`, undefined, 'success');
      return true;
    }

    showToast('لم يتم العثور على الحساب', 'تأكد من كتابة البريد أو المعرف بشكل صحيح', 'error');
    return false;
  };

  // Auth: Register (Unique crypto.randomUUID Identity Generation & Clean Session)
  const register = async (username: string, handle: string, bio: string, avatarUrl?: string): Promise<boolean> => {
    const cleanHandle = handle.startsWith('@') ? handle : `@${handle}`;
    // Strictly generate a unique UUID for every new account
    const newId = typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `usr-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

    // Purge previous user active session completely
    clearStoredSessionUser();

    const newUser: EvaUser = {
      id: newId,
      username: username.trim(),
      handle: cleanHandle.trim().toLowerCase(),
      email: `${cleanHandle.replace('@', '')}@eva.social`,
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

    const client = getSupabaseClient(supabaseConfig);
    if (supabaseConfig.mode === 'live' && client) {
      await client.from('eva_users').insert([{
        id: newUser.id,
        username: newUser.username,
        handle: newUser.handle,
        email: newUser.email,
        avatar: newUser.avatar,
        bio: newUser.bio,
        xp: newUser.xp,
        level: newUser.level,
        role: newUser.role,
        status: newUser.status,
        is_banned: false,
        created_at: newUser.createdAt,
      }]);
    }

    try {
      confetti({ particleCount: 70, spread: 60, origin: { y: 0.6 } });
    } catch {}

    showToast('أهلاً بك في EVA Social!', 'تم إنشاء حسابك المستقل وتوثيق هويتك الفريدة بنجاح ✨', 'success');
    return true;
  };

  // Full Clean Logout
  const logout = () => {
    clearStoredSessionUser();
    setCurrentUser(null);
    setCurrentUserId('');
    setViewedProfileUser(null);
    setIsAuthModalOpen(true);
    showToast('تم تسجيل الخروج بنجاح', 'تم مسح بيانات الجلسة بالكامل، يرجى تسجيل الدخول أو إنشاء حساب جديد', 'info');
  };

  const switchUser = (userId: string) => {
    const target = users.find((u) => u.id === userId);
    if (target) {
      setCurrentUser(target);
      setCurrentUserId(userId);
      saveStoredSessionUser(target);
      setIsAuthModalOpen(false);
      showToast(`تم التبديل إلى: ${target.username}`, `المستوى: LV${target.level} (${target.role})`, 'success');
    }
  };

  const updateProfile = async (data: Partial<EvaUser>) => {
    if (!currentUserId) return;
    setUsers((prev) => {
      const updated = prev.map((u) => (u.id === currentUserId ? { ...u, ...data } : u));
      syncState({ users: updated });
      return updated;
    });

    const client = getSupabaseClient(supabaseConfig);
    if (supabaseConfig.mode === 'live' && client) {
      await client.from('eva_users').update(data).eq('id', currentUserId);
    }

    showToast('تم حفظ الملف الشخصي', undefined, 'success');
  };

  // 0ms Zero-Delay Create Post
  const createPost = async (
    content: string,
    mediaUrl?: string,
    mediaType: 'image' | 'video' | 'none' = 'none',
    category: PostCategory = 'general',
    tags: string[] = []
  ) => {
    if (!currentUser) return;
    const postAuthor: EvaUser = currentUser;
    const newPostId = `post-${Date.now()}`;
    const newPost: EvaPost = {
      id: newPostId,
      authorId: postAuthor.id,
      author: postAuthor,
      content: content.trim(),
      mediaUrl: mediaUrl?.trim() || undefined,
      mediaType: mediaUrl ? (mediaType || 'image') : 'none',
      category,
      likesCount: 0,
      commentsCount: 0,
      sharesCount: 0,
      viewsCount: 1,
      status: 'published',
      isPinned: false,
      isFeatured: false,
      reportsCount: 0,
      createdAt: new Date().toISOString(),
      tags: tags.length > 0 ? tags : ['EVA_Post'],
      isLikedByMe: false,
      isBookmarked: false,
    };

    // Instant UI update
    setPosts((prev) => {
      const updated = [newPost, ...prev];
      syncState({ posts: updated });
      return updated;
    });

    // Reward XP
    await updateUserXp(postAuthor.id, 15, 'نشر محتوى جديد');

    try {
      confetti({ particleCount: 40, spread: 50, origin: { y: 0.7 } });
    } catch {}

    showToast('تم نشر المنشور فوراً!', 'حصلت على +15 XP 🚀', 'success');

    // Sync to Supabase in background
    const client = getSupabaseClient(supabaseConfig);
    if (supabaseConfig.mode === 'live' && client) {
      client.from('eva_posts').insert([{
        id: newPost.id,
        author_id: newPost.authorId,
        content: newPost.content,
        media_url: newPost.mediaUrl,
        media_type: newPost.mediaType,
        category: newPost.category,
        likes_count: 0,
        comments_count: 0,
        shares_count: 0,
        views_count: 1,
        status: 'published',
        is_pinned: false,
        is_featured: false,
        created_at: newPost.createdAt,
        tags: newPost.tags,
      }]).then(({ error }) => {
        if (error) console.error('Supabase background post insert error:', error);
      });
    }
  };

  // 0ms Zero-Delay Isolated Like Toggle for Posts
  const toggleLikePost = async (postId: string) => {
    let nextLiked = false;
    let nextLikesCount = 0;

    const userPostLikes = getStoredUserLikes(currentUserId, 'posts');

    setPosts((prev) => {
      const updated = prev.map((p) => {
        if (p.id === postId) {
          nextLiked = !userPostLikes.has(postId);
          if (nextLiked) {
            userPostLikes.add(postId);
          } else {
            userPostLikes.delete(postId);
          }
          nextLikesCount = Math.max(0, p.likesCount + (nextLiked ? 1 : -1));
          return {
            ...p,
            isLikedByMe: nextLiked,
            likesCount: nextLikesCount,
          };
        }
        return p;
      });
      syncState({ posts: updated });
      return updated;
    });

    saveStoredUserLikes(currentUserId, 'posts', userPostLikes);

    if (nextLiked) {
      updateUserXp(currentUserId, 5, 'تفاعل إعجاب');
      // Trigger notification if post is by another user
      const targetPost = posts.find((p) => p.id === postId);
      const targetAuthorId = targetPost?.authorId || targetPost?.author?.id;
      if (targetAuthorId && targetAuthorId !== currentUserId) {
        void sendNotification({
          recipientId: targetAuthorId,
          actionType: 'like_post',
          title: 'إعجاب بمنشورك ❤️',
          message: 'أعجب بمنشورك ❤️',
          targetId: postId,
          targetType: 'post',
        });
      }
    }

    // Sync likes count and row to Supabase
    const client = getSupabaseClient(supabaseConfig);
    if (supabaseConfig.mode === 'live' && client) {
      void client.from('eva_posts').update({ likes_count: nextLikesCount }).eq('id', postId);
      if (nextLiked) {
        void client.from('eva_post_likes').insert([{ user_id: currentUserId, post_id: postId }]);
      } else {
        void client.from('eva_post_likes').delete().eq('user_id', currentUserId).eq('post_id', postId);
      }
    }
  };

  const toggleBookmarkPost = (postId: string) => {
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

  // Add Comment
  const addComment = async (postId: string, content: string) => {
    if (!content.trim() || !currentUser) return;
    const commentAuthor: EvaUser = currentUser;
    const newComment: EvaComment = {
      id: `com-${Date.now()}`,
      postId,
      authorId: commentAuthor.id,
      author: commentAuthor,
      content: content.trim(),
      createdAt: new Date().toISOString(),
      likesCount: 0,
    };

    setComments((prev) => {
      const updated = [...prev, newComment];
      syncState({ comments: updated });
      return updated;
    });

    setPosts((prev) => {
      const updated = prev.map((p) => (p.id === postId ? { ...p, commentsCount: p.commentsCount + 1 } : p));
      syncState({ posts: updated });
      return updated;
    });

    updateUserXp(commentAuthor.id, 5, 'مشاركة تعليق');
    showToast('تمت إضافة التعليق!', '+5 XP', 'success');

    // Trigger notification if comment is on another user's post
    const targetPost = posts.find((p) => p.id === postId);
    const targetAuthorId = targetPost?.authorId || targetPost?.author?.id;
    if (targetAuthorId && targetAuthorId !== commentAuthor.id) {
      const snippet = content.trim().slice(0, 30);
      void sendNotification({
        recipientId: targetAuthorId,
        actionType: 'comment_post',
        title: 'تعليق جديد 💬',
        message: `علق: "${snippet}${content.trim().length > 30 ? '...' : ''}"`,
        targetId: postId,
        targetType: 'post',
      });
    }
  };

  // Add Story
  const addStory = async (mediaUrl: string, caption?: string) => {
    if (!currentUser) return;
    const storyAuthor: EvaUser = currentUser;
    const newStory: EvaStory = {
      id: `story-${Date.now()}`,
      authorId: storyAuthor.id,
      author: storyAuthor,
      mediaUrl,
      caption: caption?.trim(),
      createdAt: new Date().toISOString(),
      isViewed: false,
    };

    setStories((prev) => {
      const updated = [newStory, ...prev];
      syncState({ stories: updated });
      return updated;
    });

    showToast('تمت إضافة القصة!', 'ستظل ظاهرة لأصدقائك في المنصة', 'success');
  };

  // Reels Actions (Parent State Persistence for Reel Likes)
  const toggleLikeReel = async (reelId: string) => {
    const activeUser = currentUser || JSON.parse(localStorage.getItem('eva_session_user') || 'null');
    if (!activeUser?.id) return;

    let newLikedState = false;
    let newCount = 0;
    let targetOwnerId = '';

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

      const currentlyLiked = Boolean(targetReel.isLikedByMe ?? (targetReel as any).is_liked);
      newLikedState = !currentlyLiked;
      newCount = Math.max(0, ((targetReel as any).likes_count ?? targetReel.likesCount ?? 0) + (newLikedState ? 1 : -1));

      const updated = prev.map((r) => {
        if (String(r.id) === String(reelId)) {
          return {
            ...r,
            isLikedByMe: newLikedState,
            is_liked: newLikedState,
            likesCount: newCount,
            likes_count: newCount,
          };
        }
        return r;
      });

      syncState({ reels: updated });
      return updated;
    });

    const currentLikedArray = getLikedReelsFromStorage(activeUser.id);
    let updatedLikedArray: string[];
    if (newLikedState) {
      updatedLikedArray = Array.from(new Set([...currentLikedArray, String(reelId)]));
      updateUserXp(activeUser.id, 5, 'تفاعل مع ريلز');
    } else {
      updatedLikedArray = currentLikedArray.filter((id) => id !== String(reelId));
    }
    saveLikedReelsToStorage(activeUser.id, updatedLikedArray);
    saveStoredUserLikes(activeUser.id, 'reels', new Set(updatedLikedArray));

    const client = getSupabaseClient(supabaseConfig);
    if (client && supabaseConfig.mode === 'live') {
      try {
        if (newLikedState) {
          // 1. Upsert into eva_reel_likes with conflict resolution
          const { error: likeError } = await client.from('eva_reel_likes').upsert(
            {
              reel_id: String(reelId),
              user_id: String(activeUser.id),
            },
            { onConflict: 'user_id,reel_id' }
          );
          if (likeError) console.error('Supabase Like Error:', likeError);

          // 2. Update likes_count in eva_reels
          const { error: updateError } = await client.from('eva_reels')
            .update({ likes_count: newCount })
            .eq('id', String(reelId));
          if (updateError) console.error('Supabase Update Error:', updateError);

          // 3. Send notification to reel owner
          if (targetOwnerId && targetOwnerId !== String(activeUser.id)) {
            await sendNotification({
              recipientId: targetOwnerId,
              actionType: 'like_reel',
              title: 'إعجاب بالريلز 🎬',
              message: 'أعجب بمقطع الريلز الخاص بك ❤️🎬',
              targetId: String(reelId),
              targetType: 'reel',
            });
          }
        } else {
          // Delete like
          const { error: deleteError } = await client
            .from('eva_reel_likes')
            .delete()
            .eq('reel_id', String(reelId))
            .eq('user_id', String(activeUser.id));
          if (deleteError) console.error('Supabase Like Error:', deleteError);

          const { error: updateError } = await client.from('eva_reels')
            .update({ likes_count: newCount })
            .eq('id', String(reelId));
          if (updateError) console.error('Supabase Update Error:', updateError);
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

    updateUserXp(commentAuthor.id, 5, 'تعليق على ريلز');
    showToast('تمت إضافة التعليق على الريلز', '+5 XP', 'success');

    // Trigger notification if comment is on another user's reel
    const targetReel = reels.find((r) => r.id === reelId);
    const targetAuthorId = targetReel?.authorId || targetReel?.author?.id;
    if (targetAuthorId && targetAuthorId !== commentAuthor.id) {
      const snippet = content.trim().slice(0, 30);
      void sendNotification({
        recipientId: targetAuthorId,
        actionType: 'comment_reel',
        title: 'تعليق على الريلز 🎬',
        message: `علق: "${snippet}${content.trim().length > 30 ? '...' : ''}"`,
        targetId: reelId,
        targetType: 'reel',
      });
    }
  };

  const createReel = async (
    videoFile: File | string,
    caption: string,
    musicTitle?: string
  ): Promise<boolean> => {
    const activeUser = currentUser || JSON.parse(localStorage.getItem('eva_session_user') || 'null');
    if (!activeUser || !activeUser.id) {
      showToast('يرجى تسجيل الدخول أولاً', undefined, 'warning');
      return false;
    }
    const reelAuthor: EvaUser = activeUser;
    try {
      const createdReel = await bulletproofUploadAndInsertReel(videoFile, caption, musicTitle, reelAuthor);
      if (!createdReel) {
        showToast('خطأ في الرفع', 'تعذر معالجة فيديو الريلز', 'error');
        return false;
      }

      setReels((prev) => {
        if (prev.some((r) => r.id === createdReel.id)) return prev;
        const updated = [createdReel, ...prev];
        syncState({ reels: updated });
        return updated;
      });

      updateUserXp(reelAuthor.id, 25, 'نشر ريلز جديد');
      try {
        confetti({ particleCount: 70, spread: 80, origin: { y: 0.6 } });
      } catch {}
      showToast('تم نشر الريلز بنجاح ✨', undefined, 'success');
      return true;
    } catch (err: any) {
      console.error('Error creating reel:', err);
      showToast('فشل رفع الريلز', err?.message || 'حدث خطأ أثناء رفع الريلز إلى السحابة', 'error');
      return false;
    }
  };

  // Mark single notification as read
  const markNotificationAsRead = (notifId: string) => {
    setNotifications((prev) => {
      const updated = prev.map((n) => (n.id === notifId ? { ...n, isRead: true } : n));
      if (currentUserId) {
        saveStoredLocalNotifications(currentUserId, updated);
      }
      return updated;
    });
  };

  // Mark all notifications as read
  const markNotificationsAsRead = () => {
    setNotifications((prev) => {
      const updated = prev.map((n) => ({ ...n, isRead: true }));
      if (currentUserId) {
        saveStoredLocalNotifications(currentUserId, updated);
      }
      return updated;
    });

    const client = getSupabaseClient(supabaseConfig);
    if (client && supabaseConfig.mode === 'live' && currentUserId) {
      void client
        .from('eva_notifications')
        .update({ is_read: true })
        .eq('recipient_id', currentUserId);
    }
  };

  // Realtime Notification Dispatcher via eva_notifications, eva_messages & eva-live-stream
  const sendNotification = async (params: {
    recipientId: string;
    actionType: 'like_post' | 'like_reel' | 'comment_post' | 'comment_reel' | 'follow' | string;
    message: string;
    title?: string;
    targetId?: string;
    targetType?: 'post' | 'reel' | 'user';
  }) => {
    if (!params.recipientId || !currentUser) return;

    const notifRecord = {
      recipient_id: params.recipientId,
      actor_id: currentUser.id,
      actor_name: (currentUser as any).name || currentUser.username || 'عضو إيفا',
      actor_avatar: currentUser.avatar || (currentUser as any).avatar_url || '',
      action_type: params.actionType,
      title:
        params.title ||
        (params.actionType === 'follow'
          ? 'متابع جديد 👤✨'
          : params.actionType.includes('like')
          ? 'إعجاب جديد ❤️'
          : 'تعليق جديد 💬'),
      message: params.message,
      target_id: params.targetId || '',
      target_type: params.targetType || (params.actionType.includes('reel') ? 'reel' : 'post'),
      is_read: false,
      created_at: new Date().toISOString(),
    };

    const client = getSupabaseClient(supabaseConfig);
    if (client) {
      if (supabaseConfig.mode === 'live') {
        try {
          // 1. Direct insert into eva_notifications table (Strip target_type to avoid PGRST204 missing column schema error)
          const { target_type, ...dbNotifRecord } = notifRecord;
          await client.from('eva_notifications').insert([dbNotifRecord]);
        } catch (err) {
          console.warn('Error inserting into eva_notifications:', err);
        }

        try {
          // 2. Insert into eva_messages for zero-SQL fallback
          const contentStr = JSON.stringify({
            isNotification: true,
            ...notifRecord,
            actionType: params.actionType,
            type: params.actionType.includes('like') ? 'like' : params.actionType.includes('comment') ? 'comment' : params.actionType === 'follow' ? 'follow' : 'system',
            targetId: params.targetId || '',
            targetType: params.targetType || (params.actionType.includes('reel') ? 'reel' : 'post'),
          });
          await client.from('eva_messages').insert([
            {
              sender_id: currentUser.id,
              receiver_id: params.recipientId,
              content: contentStr,
              text: contentStr,
              is_read: false,
              created_at: new Date().toISOString(),
            },
          ]);
        } catch (err) {
          console.warn('Error inserting notification record to eva_messages:', err);
        }
      }

      try {
        // 3. Dual broadcast via eva-live-stream
        const notifyChannel = client.channel('eva-live-stream');
        await notifyChannel.send({
          type: 'broadcast',
          event: 'new_notification',
          payload: notifRecord,
        });
      } catch (err) {
        console.warn('Error broadcasting notification via eva-live-stream:', err);
      }
    }
  };

  const sendChatMessage = async (receiverId: string, text: string) => {
    if (!text.trim() || !currentUser) return;
    const msgSender: EvaUser = currentUser;
    const myId = String(msgSender.id || '');
    const partnerId = String(receiverId || '');
    const conversationId = [myId, partnerId].sort().join('_');
    const newMsg: EvaChatMessage = {
      id: `msg-${Date.now()}`,
      senderId: myId,
      receiverId: partnerId,
      conversationId,
      text: text.trim(),
      createdAt: new Date().toISOString(),
      isRead: true,
    };

    setChatMessages((prev) => {
      const updated = [...prev, newMsg];
      syncState({ chatMessages: updated });
      return updated;
    });

    void updateUserXp(msgSender.id, 2, 'مراسلة');

    const client = getSupabaseClient(supabaseConfig);
    if (supabaseConfig.mode === 'live' && client) {
      const payload: Record<string, any> = {
        id: newMsg.id,
        conversation_id: conversationId,
        sender_id: newMsg.senderId,
        receiver_id: newMsg.receiverId,
        recipient_id: newMsg.receiverId,
        content: newMsg.text,
        message: newMsg.text,
        text: newMsg.text,
        is_read: false,
        created_at: newMsg.createdAt,
      };
      client
        .from('eva_messages')
        .insert([payload])
        .then(async ({ error }) => {
          if (error) {
            console.warn('Supabase message insert failed with all-columns payload, attempting fallback:', error.message);
            // Fallback 1: minimal schema with text, conversation_id & receiver_id
            const fallbackPayload: Record<string, any> = {
              id: newMsg.id,
              conversation_id: conversationId,
              sender_id: newMsg.senderId,
              receiver_id: newMsg.receiverId,
              text: newMsg.text,
              is_read: false,
              created_at: newMsg.createdAt,
            };
            const { error: fbErr } = await client.from('eva_messages').insert([fallbackPayload]);
            if (fbErr) {
              // Fallback 2: without conversation_id if column missing in DB
              await client.from('eva_messages').insert([{
                id: newMsg.id,
                sender_id: newMsg.senderId,
                receiver_id: newMsg.receiverId,
                text: newMsg.text,
                content: newMsg.text,
                is_read: false,
                created_at: newMsg.createdAt,
              }]);
            }
          }
        });
    }
  };

  const markChatAsRead = useCallback((partnerId: string) => {
    if (!currentUserId) return;
    setChatMessages((prev) => {
      const hasUnread = prev.some(
        (m) => m.senderId === partnerId && m.receiverId === currentUserId && !m.isRead
      );
      if (!hasUnread) return prev;
      const updated = prev.map((m) => {
        if (m.senderId === partnerId && m.receiverId === currentUserId && !m.isRead) {
          return { ...m, isRead: true };
        }
        return m;
      });
      syncState({ chatMessages: updated });
      return updated;
    });

    const client = getSupabaseClient(supabaseConfig);
    if (supabaseConfig.mode === 'live' && client) {
      client.from('eva_messages')
        .update({ is_read: true })
        .eq('sender_id', partnerId)
        .eq('receiver_id', currentUserId)
        .then(() => {});
    }
  }, [currentUserId, supabaseConfig, syncState]);

  // Edit Chat Message
  const editChatMessage = async (messageId: string, newText: string): Promise<boolean> => {
    if (!newText.trim()) return false;
    const cleanText = newText.trim();
    setChatMessages((prev) => {
      const updated = prev.map((m) =>
        m.id === messageId ? { ...m, text: cleanText, isEdited: true } : m
      );
      syncState({ chatMessages: updated });
      return updated;
    });

    const client = getSupabaseClient(supabaseConfig);
    if (supabaseConfig.mode === 'live' && client) {
      void client
        .from('eva_messages')
        .update({ text: cleanText, is_edited: true })
        .eq('id', messageId);
    }

    showToast('تم تعديل الرسالة بنجاح', undefined, 'success');
    return true;
  };

  // Delete Chat Message
  const deleteChatMessage = async (messageId: string): Promise<boolean> => {
    setChatMessages((prev) => {
      const updated = prev.filter((m) => m.id !== messageId);
      syncState({ chatMessages: updated });
      return updated;
    });

    const client = getSupabaseClient(supabaseConfig);
    if (supabaseConfig.mode === 'live' && client) {
      void client.from('eva_messages').delete().eq('id', messageId);
    }

    showToast('تم حذف الرسالة', undefined, 'info');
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
          await client.from('eva_mutes').insert([{ user_id: currentUserId, muted_id: userId }]);
        } else {
          await client.from('eva_mutes').delete().eq('user_id', currentUserId).eq('muted_id', userId);
        }
      } catch (err) {
        console.warn('Error syncing mute state to Supabase:', err);
      }
    }

    showToast(isNowMuted ? 'تم كتم إشعارات هذه المحادثة 🔕' : 'تم تشغيل تنبيهات المحادثة 🔔', undefined, 'info');
    return isNowMuted;
  };

  const isUserMuted = (userId: string): boolean => {
    return mutedUserIds.has(userId);
  };

  // Toggle Block User
  const toggleBlockUser = async (userId: string): Promise<boolean> => {
    let isNowBlocked = false;
    setBlockedUserIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) {
        next.delete(userId);
        isNowBlocked = false;
      } else {
        next.add(userId);
        isNowBlocked = true;
      }
      try {
        localStorage.setItem(`eva_blocks_${currentUserId}`, JSON.stringify(Array.from(next)));
      } catch {}
      return next;
    });

    const client = getSupabaseClient(supabaseConfig);
    if (supabaseConfig.mode === 'live' && client && currentUserId) {
      try {
        if (isNowBlocked) {
          await client.from('eva_blocks').insert([{ user_id: currentUserId, blocked_id: userId }]);
        } else {
          await client.from('eva_blocks').delete().eq('user_id', currentUserId).eq('blocked_id', userId);
        }
      } catch (err) {
        console.warn('Error syncing block state to Supabase:', err);
      }
    }

    showToast(
      isNowBlocked ? 'تم حظر هذا المستخدم 🚫' : 'تم إلغاء الحظر بنجاح ✅',
      undefined,
      isNowBlocked ? 'warning' : 'success'
    );
    return isNowBlocked;
  };

  const isUserBlocked = (userId: string): boolean => {
    return blockedUserIds.has(userId);
  };

  // Real-time Follow Engine (Follow / Unfollow with eva_follows and eva_notifications)
  const isUserFollowing = (userId: string): boolean => {
    return followingIds.has(userId);
  };

  const checkFollowStatus = async (targetUserId: string): Promise<boolean> => {
    if (!targetUserId || targetUserId === currentUserId) return false;
    const client = getSupabaseClient(supabaseConfig);
    if (supabaseConfig.mode === 'live' && client) {
      try {
        const { data } = await client
          .from('eva_follows')
          .select('id')
          .eq('follower_id', currentUserId)
          .eq('following_id', targetUserId)
          .maybeSingle();
        const isFollow = Boolean(data);
        setFollowingIds((prev) => {
          const next = new Set(prev);
          if (isFollow) next.add(targetUserId);
          else next.delete(targetUserId);
          return next;
        });
        return isFollow;
      } catch {
        return followingIds.has(targetUserId);
      }
    }
    return followingIds.has(targetUserId);
  };

  const toggleFollowUser = async (targetUserId: string): Promise<boolean> => {
    if (!targetUserId || targetUserId === currentUserId) return false;

    const isCurrentlyFollowing = followingIds.has(targetUserId);
    const newFollowState = !isCurrentlyFollowing;

    // 1. Optimistic Set update
    setFollowingIds((prev) => {
      const next = new Set(prev);
      if (newFollowState) {
        next.add(targetUserId);
      } else {
        next.delete(targetUserId);
      }
      try {
        localStorage.setItem(`eva_following_${currentUserId}`, JSON.stringify(Array.from(next)));
      } catch {}
      return next;
    });

    // 2. Optimistic user stats update
    setUsers((prev) =>
      prev.map((u) => {
        if (u.id === targetUserId) {
          const curr = u.stats?.followersCount || 0;
          return {
            ...u,
            stats: {
              ...u.stats,
              followersCount: Math.max(0, curr + (newFollowState ? 1 : -1)),
            },
          };
        }
        if (u.id === currentUserId) {
          const curr = u.stats?.followingCount || 0;
          return {
            ...u,
            stats: {
              ...u.stats,
              followingCount: Math.max(0, curr + (newFollowState ? 1 : -1)),
            },
          };
        }
        return u;
      })
    );

    // Update currently viewed profile if active
    setViewedProfileUser((prev) => {
      if (!prev || prev.id !== targetUserId) return prev;
      const curr = prev.stats?.followersCount || 0;
      return {
        ...prev,
        stats: {
          ...prev.stats,
          followersCount: Math.max(0, curr + (newFollowState ? 1 : -1)),
        },
      };
    });

    // 3. Supabase Database Operations
    const client = getSupabaseClient(supabaseConfig);
    if (supabaseConfig.mode === 'live' && client) {
      try {
        if (newFollowState) {
          // 1. Add follow record in eva_follows
          const { error: insErr } = await client.from('eva_follows').insert({
            follower_id: currentUserId,
            following_id: targetUserId,
          });
          if (insErr && insErr.code !== '23505') {
            await client.from('eva_follows').upsert(
              { follower_id: currentUserId, following_id: targetUserId },
              { onConflict: 'follower_id,following_id' }
            );
          }

          // 2. Dispatch realtime follow notification in eva_notifications
          const followNotif = {
            recipient_id: targetUserId,
            actor_id: currentUserId,
            actor_name: (currentUser as any)?.name || currentUser?.username || 'عضو إيفا',
            actor_avatar: (currentUser as any)?.avatar_url || currentUser?.avatar || '',
            action_type: 'follow',
            title: 'متابع جديد 👤✨',
            message: 'بدأ بمتابعتك الآن 👤✨',
            is_read: false,
          };
          await client.from('eva_notifications').insert([followNotif]);
        } else {
          // Delete from eva_follows
          await client
            .from('eva_follows')
            .delete()
            .eq('follower_id', currentUserId)
            .eq('following_id', targetUserId);
        }
      } catch (err) {
        console.warn('Error syncing follow with Supabase:', err);
      }
    }

    return newFollowState;
  };

  // Real Dynamic Presence Helpers
  const isUserOnline = (userOrId: EvaUser | string): boolean => {
    const user = typeof userOrId === 'string' ? users.find((u) => u.id === userOrId) : userOrId;
    if (!user || !user.lastActiveAt) return false;
    const lastActive = new Date(user.lastActiveAt).getTime();
    if (isNaN(lastActive)) return false;
    return Date.now() - lastActive < 120000; // < 2 minutes (120 seconds)
  };

  const getUserPresenceText = (userOrId: EvaUser | string): { isOnline: boolean; text: string } => {
    const user = typeof userOrId === 'string' ? users.find((u) => u.id === userOrId) : userOrId;
    if (!user || !user.lastActiveAt) {
      return { isOnline: false, text: 'غير متصل' };
    }
    const lastActive = new Date(user.lastActiveAt).getTime();
    if (isNaN(lastActive)) {
      return { isOnline: false, text: 'غير متصل' };
    }

    const diffSec = Math.floor((Date.now() - lastActive) / 1000);
    if (diffSec < 120) {
      return { isOnline: true, text: 'متصل الآن' };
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
    const newReport: EvaReport = {
      id: `rep-${Date.now()}`,
      targetType,
      targetId,
      targetSummary: `بلاغ ضد ${targetName}`,
      reporterId: currentUser?.id || currentUserId || 'usr-reporter',
      reporterName: currentUser?.username || 'عضو إيفا',
      reporterHandle: currentUser?.handle || '@reporter',
      accusedId: targetId,
      accusedName: targetName,
      accusedHandle: `@target_${targetId.slice(-4)}`,
      category: category as any,
      severity: 'medium',
      reason,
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

    showToast('تم إرسال البلاغ للإشراف', 'شكراً لمساعدتك في الحفاظ على مجتمع EVA آمناً', 'success');
  };

  // Moderation: 0ms Delete Post
  const deletePost = async (postId: string, reason?: string) => {
    const target = posts.find((p) => p.id === postId);

    setPosts((prev) => {
      const updated = prev.filter((p) => p.id !== postId);
      syncState({ posts: updated });
      return updated;
    });

    addAuditLog('post_deleted', postId, `حذف منشور لـ ${target?.author?.handle || 'مستخدم'}. السبب: ${reason || 'مخالفة'}`);
    showToast('تم حذف المنشور فوراً!', 'تم تنفيذ أمر الحذف في قاعدة البيانات وإزالته من الواجهة', 'success');

    const client = getSupabaseClient(supabaseConfig);
    if (supabaseConfig.mode === 'live' && client) {
      client.from('eva_posts').delete().eq('id', postId).then(({ error }) => {
        if (error) console.error('Supabase delete post error:', error);
      });
    }
  };

  // Moderation: Ban User
  const banUser = async (userId: string, reason: string, duration: '24h' | '7d' | '30d' | 'permanent' = 'permanent') => {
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
            banReason: reason,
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
    addAuditLog('user_ban', target?.handle || userId, `حظر المستخدم (${duration}). السبب: ${reason}`);
    showToast('تم حظر المستخدم بنجاح', `تم تعيين (is_banned: true) لـ ${target?.handle || userId}`, 'success');

    const client = getSupabaseClient(supabaseConfig);
    if (supabaseConfig.mode === 'live' && client) {
      client.from('eva_users').update({
        is_banned: true,
        status: newStatus,
        ban_reason: reason,
        banned_until: bannedUntil,
        banned_at: now.toISOString(),
      }).eq('id', userId).then(() => {});
    }
  };

  // Moderation: Unban User
  const unbanUser = async (userId: string) => {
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
      client.from('eva_users').update({
        is_banned: false,
        status: 'active',
        ban_reason: null,
        banned_until: null,
        banned_at: null,
      }).eq('id', userId).then(() => {});
    }
  };

  const updateUserRole = async (userId: string, role: UserRole) => {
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

  const openUserProfile = (userOrId: EvaUser | string) => {
    if (activeTab !== 'profile') {
      setPreviousTab(activeTab);
    }
    const id = typeof userOrId === 'string' ? userOrId : userOrId.id;
    setViewedProfileId(id);
    const found =
      typeof userOrId === 'string'
        ? users.find((u) => u.id === id || u.handle?.toLowerCase() === id.toLowerCase())
        : userOrId;
    if (found) {
      setViewedProfileUser(found);
    }
    setActiveTab('profile');
  };

  const openChatWithUser = useCallback((user: EvaUser | null | undefined) => {
    if (!user || !user.id) {
      if (typeof window !== 'undefined') {
        try {
          window.alert('خطأ: لم يتم تحديد المستخدم المستهدف');
        } catch {}
      }
      showToast('خطأ: لم يتم تحديد المستخدم المستهدف', undefined, 'error');
      return;
    }
    setActiveChatUser(user);
    setActiveChatId(String(user.id));
    setActiveTab('chat');
  }, [showToast]);

  return (
    <EvaContext.Provider
      value={{
        activeTab,
        setActiveTab: (tab: AppTab) => {
          if (tab !== 'profile') {
            setViewedProfileId(null);
            setViewedProfileUser(null);
          }
          setActiveTab(tab);
        },
        previousTab,
        lang,
        toggleLanguage,
        toasts,
        showToast,
        dismissToast,
        liveNotification,
        dismissLiveNotification,
        isCreatePostOpen,
        setIsCreatePostOpen,
        isUploadReelOpen,
        setIsUploadReelOpen,
        isSupabaseModalOpen,
        setIsSupabaseModalOpen,
        isAdminConsoleOpen,
        setIsAdminConsoleOpen,
        isAuthModalOpen,
        setIsAuthModalOpen,
        activeStory,
        setActiveStory,
        activeCommentsPost,
        setActiveCommentsPost,
        isReelCommentsOpen,
        setIsReelCommentsOpen,
        isAnyCommentsOpen,
        activeReportTarget,
        setActiveReportTarget,
        currentUser: activeUserObject,
        users,
        posts,
        stories,
        comments,
        notifications,
        reports,
        auditLogs,
        chatMessages,
        setChatMessages,
        reels,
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
        supabaseConfig,
        isLoading,
        login,
        register,
        logout,
        switchUser,
        updateProfile,
        createPost,
        toggleLikePost,
        toggleBookmarkPost,
        addComment,
        addStory,
        toggleLikeReel,
        addReelComment,
        createReel,
        isUserFollowing,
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
        toggleBlockUser,
        isUserBlocked,
        isUserOnline,
        getUserPresenceText,
        submitReport,
        deletePost,
        banUser,
        unbanUser,
        updateUserXp,
        updateUserRole,
        resolveReport,
        saveConfig,
        refreshData,
        resetToDemo,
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
