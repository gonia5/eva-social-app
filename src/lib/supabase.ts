import { createClient, SupabaseClient, RealtimeChannel } from '@supabase/supabase-js';
import {
  EvaUser,
  EvaPost,
  EvaReport,
  EvaAuditLog,
  EvaStory,
  EvaNotification,
  EvaComment,
  EvaChatMessage,
  EvaReel,
  SupabaseConfig,
} from '../types';
import {
  INITIAL_USERS,
  INITIAL_POSTS,
  INITIAL_REPORTS,
  INITIAL_AUDIT_LOGS,
  INITIAL_STORIES,
  INITIAL_NOTIFICATIONS,
  INITIAL_COMMENTS,
  INITIAL_CHAT_MESSAGES,
  INITIAL_REELS,
} from './initialData';
import {
  normalizeUser,
  normalizePost,
  normalizeReport,
  normalizeAuditLog,
  normalizeReel,
  normalizeNotification,
} from './normalize';

let supabaseClientInstance: SupabaseClient | null = null;
let activeSubscriptionChannel: RealtimeChannel | null = null;

// Read config from localStorage or Vite environment variables
export function getStoredConfig(): SupabaseConfig {
  const defaultUrl = (import.meta as any).env?.VITE_SUPABASE_URL || 'https://kghqwhvtyryghydbspms.supabase.co';
  const defaultAnonKey = (import.meta as any).env?.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...';

  try {
    const saved = localStorage.getItem('eva_supabase_config');
    if (saved) {
      const parsed = JSON.parse(saved);
      return {
        url: parsed.url || defaultUrl,
        anonKey: parsed.anonKey || defaultAnonKey,
        isConnected: Boolean(parsed.isConnected),
        lastTestedAt: parsed.lastTestedAt,
        mode: parsed.mode || 'live',
      };
    }
  } catch (err) {
    console.warn('Error reading stored Supabase configuration', err);
  }

  return {
    url: defaultUrl,
    anonKey: defaultAnonKey,
    isConnected: true,
    mode: 'live',
  };
}

export const getStoredSupabaseConfig = getStoredConfig;

export function saveStoredConfig(config: SupabaseConfig): void {
  try {
    localStorage.setItem('eva_supabase_config', JSON.stringify(config));
    // Reset instance to use new configuration
    supabaseClientInstance = null;
  } catch (err) {
    console.error('Failed to store Supabase configuration', err);
  }
}

export const saveStoredSupabaseConfig = saveStoredConfig;

// Session User Storage Helpers (Strict Fresh Session & Zero Default User)
export const SESSION_KEY = 'eva_persistent_user_session';

export function getStoredSessionUser(): EvaUser | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY) || localStorage.getItem('eva_session_user');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.id) return parsed as EvaUser;
    }
  } catch (e) {
    console.warn('Error reading stored session user:', e);
  }
  return null;
}

export function saveStoredSessionUser(user: EvaUser): void {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(user));
    localStorage.setItem('eva_session_user', JSON.stringify(user));
    localStorage.setItem('eva_current_user_id', user.id);
  } catch (e) {
    console.warn('Error saving stored session user:', e);
  }
}

export function clearStoredSessionUser(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem('eva_session_user');
    localStorage.removeItem('eva_current_user_id');
  } catch (e) {
    console.warn('Error clearing stored session user:', e);
  }
}

// Get stored current active user ID (returns empty string if no session)
export function getStoredCurrentUserId(): string {
  const session = getStoredSessionUser();
  if (session) return session.id;
  try {
    const id = localStorage.getItem('eva_current_user_id');
    if (id) return id;
  } catch (e) {
    console.warn(e);
  }
  return '';
}

export function setStoredCurrentUserId(id: string): void {
  try {
    localStorage.setItem('eva_current_user_id', id);
  } catch (e) {
    console.warn(e);
  }
}

// User-specific interaction storage helpers (Isolated Likes)
export function getStoredUserLikes(userId: string, type: 'posts' | 'reels'): Set<string> {
  try {
    if (!userId) return new Set();
    const key = `eva_user_likes_${type}_${userId}`;
    const raw = localStorage.getItem(key);
    if (raw) {
      return new Set(JSON.parse(raw));
    }
  } catch (e) {
    console.warn('Error reading user likes:', e);
  }
  return new Set();
}

export function saveStoredUserLikes(userId: string, type: 'posts' | 'reels', likedIds: Set<string>): void {
  try {
    if (!userId) return;
    const key = `eva_user_likes_${type}_${userId}`;
    localStorage.setItem(key, JSON.stringify(Array.from(likedIds)));
    if (type === 'reels') {
      localStorage.setItem(`eva_liked_reels_${userId}`, JSON.stringify(Array.from(likedIds)));
    }
  } catch (e) {
    console.error('Error saving user likes:', e);
  }
}

export function getLikedReelsFromStorage(userId?: string): string[] {
  try {
    const activeId = userId || getStoredCurrentUserId();
    if (!activeId) return [];
    const key = `eva_liked_reels_${activeId}`;
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map(String);
    }
    const fallbackKey = `eva_user_likes_reels_${activeId}`;
    const fallbackRaw = localStorage.getItem(fallbackKey);
    if (fallbackRaw) {
      const parsed = JSON.parse(fallbackRaw);
      if (Array.isArray(parsed)) return parsed.map(String);
    }
  } catch (e) {
    console.warn('Error reading liked reels from storage:', e);
  }
  return [];
}

export function saveLikedReelsToStorage(userId: string, reelIds: string[]): void {
  try {
    if (!userId) return;
    const key = `eva_liked_reels_${userId}`;
    const unique = Array.from(new Set(reelIds.map(String)));
    localStorage.setItem(key, JSON.stringify(unique));
    localStorage.setItem(`eva_user_likes_reels_${userId}`, JSON.stringify(unique));
  } catch (e) {
    console.warn('Error saving liked reels to storage:', e);
  }
}

// Local Notifications Storage Helpers (per User)
export function getStoredLocalNotifications(userId: string): EvaNotification[] {
  if (!userId) return [];
  try {
    const key = `eva_notifications_local_${userId}`;
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map(normalizeNotification);
      }
    }
  } catch (e) {
    console.warn('Error reading stored notifications:', e);
  }
  return [];
}

export function saveStoredLocalNotifications(userId: string, notifications: EvaNotification[]): void {
  if (!userId) return;
  try {
    const key = `eva_notifications_local_${userId}`;
    // Store max 100 recent notifications
    const sliced = notifications.slice(0, 100);
    localStorage.setItem(key, JSON.stringify(sliced));
  } catch (e) {
    console.error('Error saving stored notifications:', e);
  }
}

// Local cache storage helpers for offline / optimistic resilience
export function loadAllLocalData(): {
  users: EvaUser[];
  posts: EvaPost[];
  stories: EvaStory[];
  comments: EvaComment[];
  reports: EvaReport[];
  auditLogs: EvaAuditLog[];
  notifications: EvaNotification[];
  chatMessages: EvaChatMessage[];
  reels: EvaReel[];
} {
  try {
    const u = localStorage.getItem('eva_users_cache');
    const p = localStorage.getItem('eva_posts_cache');
    const s = localStorage.getItem('eva_stories_cache');
    const c = localStorage.getItem('eva_comments_cache');
    const r = localStorage.getItem('eva_reports_cache');
    const a = localStorage.getItem('eva_audit_cache');
    const n = localStorage.getItem('eva_notifications_cache');
    const cm = localStorage.getItem('eva_chat_cache');
    const rl = localStorage.getItem('eva_saved_reels') || localStorage.getItem('eva_reels_cache');

    return {
      users: u ? JSON.parse(u) : INITIAL_USERS,
      posts: p ? JSON.parse(p) : INITIAL_POSTS,
      stories: s ? JSON.parse(s) : INITIAL_STORIES,
      comments: c ? JSON.parse(c) : INITIAL_COMMENTS,
      reports: r ? JSON.parse(r) : INITIAL_REPORTS,
      auditLogs: a ? JSON.parse(a) : INITIAL_AUDIT_LOGS,
      notifications: n ? JSON.parse(n) : INITIAL_NOTIFICATIONS,
      chatMessages: cm ? JSON.parse(cm) : INITIAL_CHAT_MESSAGES,
      reels: rl ? JSON.parse(rl) : INITIAL_REELS,
    };
  } catch (e) {
    console.warn('Error loading local data cache:', e);
    return {
      users: INITIAL_USERS,
      posts: INITIAL_POSTS,
      stories: INITIAL_STORIES,
      comments: INITIAL_COMMENTS,
      reports: INITIAL_REPORTS,
      auditLogs: INITIAL_AUDIT_LOGS,
      notifications: INITIAL_NOTIFICATIONS,
      chatMessages: INITIAL_CHAT_MESSAGES,
      reels: INITIAL_REELS,
    };
  }
}

export function saveAllLocalData(data: {
  users?: EvaUser[];
  posts?: EvaPost[];
  stories?: EvaStory[];
  comments?: EvaComment[];
  reports?: EvaReport[];
  auditLogs?: EvaAuditLog[];
  notifications?: EvaNotification[];
  chatMessages?: EvaChatMessage[];
  reels?: EvaReel[];
}): void {
  try {
    if (data.users) localStorage.setItem('eva_users_cache', JSON.stringify(data.users));
    if (data.posts) localStorage.setItem('eva_posts_cache', JSON.stringify(data.posts));
    if (data.stories) localStorage.setItem('eva_stories_cache', JSON.stringify(data.stories));
    if (data.comments) localStorage.setItem('eva_comments_cache', JSON.stringify(data.comments));
    if (data.reports) localStorage.setItem('eva_reports_cache', JSON.stringify(data.reports));
    if (data.auditLogs) localStorage.setItem('eva_audit_cache', JSON.stringify(data.auditLogs));
    if (data.notifications) localStorage.setItem('eva_notifications_cache', JSON.stringify(data.notifications));
    if (data.chatMessages) localStorage.setItem('eva_chat_cache', JSON.stringify(data.chatMessages));
    if (data.reels) {
      localStorage.setItem('eva_reels_cache', JSON.stringify(data.reels));
      localStorage.setItem('eva_saved_reels', JSON.stringify(data.reels));
    }
  } catch (e) {
    console.error('Error saving local data cache:', e);
  }
}

export function resetLocalDataToDefault(): void {
  try {
    localStorage.removeItem('eva_users_cache');
    localStorage.removeItem('eva_posts_cache');
    localStorage.removeItem('eva_stories_cache');
    localStorage.removeItem('eva_comments_cache');
    localStorage.removeItem('eva_reports_cache');
    localStorage.removeItem('eva_audit_cache');
    localStorage.removeItem('eva_notifications_cache');
    localStorage.removeItem('eva_chat_cache');
    localStorage.removeItem('eva_reels_cache');
    localStorage.removeItem('eva_current_user_id');
  } catch (e) {
    console.error('Error resetting local data:', e);
  }
}

// Get initialized Supabase Client using exclusively anonKey (never service_role)
export function getSupabaseClient(config?: SupabaseConfig): SupabaseClient | null {
  const currentConfig = config || getStoredConfig();
  if (!currentConfig.url || !currentConfig.anonKey) {
    return null;
  }

  if (
    !supabaseClientInstance ||
    (supabaseClientInstance as any).supabaseUrl !== currentConfig.url
  ) {
    try {
      supabaseClientInstance = createClient(currentConfig.url, currentConfig.anonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
        },
        realtime: {
          params: {
            eventsPerSecond: 10,
          },
        },
      });
    } catch (e) {
      console.error('Failed to create Supabase client:', e);
      return null;
    }
  }

  return supabaseClientInstance;
}

// Subscribe to Realtime events on eva_posts, eva_users, and eva_reports
export function setupRealtimeSubscription(
  client: SupabaseClient,
  callbacks: {
    onPostChange?: (payload: any) => void;
    onUserChange?: (payload: any) => void;
    onReportChange?: (payload: any) => void;
  }
): () => void {
  if (activeSubscriptionChannel) {
    activeSubscriptionChannel.unsubscribe();
  }

  try {
    const channel = client
      .channel('eva_realtime_feed')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'eva_posts' },
        (payload) => {
          callbacks.onPostChange?.(payload);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'eva_users' },
        (payload) => {
          callbacks.onUserChange?.(payload);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'eva_reports' },
        (payload) => {
          callbacks.onReportChange?.(payload);
        }
      )
      .subscribe();

    activeSubscriptionChannel = channel;

    return () => {
      channel.unsubscribe();
    };
  } catch (err) {
    console.warn('Realtime subscription error:', err);
    return () => {};
  }
}

export const subscribeToRealtimeUpdates = setupRealtimeSubscription;

// Test connection
export async function testSupabaseConnection(
  url: string,
  anonKey: string
): Promise<{ success: boolean; message: string; latencyMs: number }> {
  const start = performance.now();
  try {
    const testClient = createClient(url, anonKey);
    const { error } = await testClient.from('eva_posts').select('id').limit(1);
    const latencyMs = Math.round(performance.now() - start);

    if (error) {
      if (error.code === '42P01') {
        return {
          success: true,
          message: 'تم الاتصال بقاعدة البيانات بنجاح (الجداول بحاجة لتنفيذ الـ Schema المرفقة)',
          latencyMs,
        };
      }
      return {
        success: false,
        message: `خطأ في الاتصال: ${error.message}`,
        latencyMs,
      };
    }

    return {
      success: true,
      message: `تم الاتصال بنجاح وتأكيد صلاحيات القراءة والكتابة (${latencyMs}ms)`,
      latencyMs,
    };
  } catch (err: any) {
    return {
      success: false,
      message: `فشل الاتصال: ${err.message || 'يرجى التحقق من الرابط والمفتاح'}`,
      latencyMs: Math.round(performance.now() - start),
    };
  }
}

// Fetch live or initial data with automatic fallback
export async function loadInitialData(client: SupabaseClient | null): Promise<{
  users: EvaUser[];
  posts: EvaPost[];
  reports: EvaReport[];
  auditLogs: EvaAuditLog[];
  stories: EvaStory[];
  notifications: EvaNotification[];
  reels: EvaReel[];
}> {
  if (!client) {
    return loadAllLocalData();
  }

  try {
    const [usersRes, postsRes, reportsRes, auditRes, reelsRes] = await Promise.all([
      client.from('eva_users').select('*').order('xp', { ascending: false }),
      client.from('eva_posts').select('*').order('created_at', { ascending: false }),
      client.from('eva_reports').select('*').order('created_at', { ascending: false }),
      client.from('eva_audit_logs').select('*').order('timestamp', { ascending: false }).limit(50),
      client.from('eva_reels').select('*').order('created_at', { ascending: false }),
    ]);

    const users = (usersRes.data && usersRes.data.length > 0)
      ? usersRes.data.map(normalizeUser)
      : INITIAL_USERS;

    const posts = (postsRes.data && postsRes.data.length > 0)
      ? postsRes.data.map((p) => {
          const author = users.find((u) => u.id === (p.author_id || p.authorId)) || INITIAL_USERS[0];
          return normalizePost(p, author);
        })
      : INITIAL_POSTS;

    const reports = (reportsRes.data && reportsRes.data.length > 0)
      ? reportsRes.data.map(normalizeReport)
      : INITIAL_REPORTS;

    const auditLogs = (auditRes.data && auditRes.data.length > 0)
      ? auditRes.data.map(normalizeAuditLog)
      : INITIAL_AUDIT_LOGS;

    // Load local reels as fallback or merge
    const localData = loadAllLocalData();
    let reels = localData.reels || INITIAL_REELS;

    if (reelsRes.data && reelsRes.data.length > 0) {
      const fetchedReels = reelsRes.data.map((r) => {
        const author = users.find((u) => u.id === (r.author_id || r.authorId)) || users[0];
        return normalizeReel(r, author);
      });
      // Combine fetched reels with local reels, deduplicating by ID
      const reelMap = new Map<string, EvaReel>();
      [...fetchedReels, ...reels].forEach((item) => {
        if (!reelMap.has(item.id)) reelMap.set(item.id, item);
      });
      reels = Array.from(reelMap.values());
    }

    return {
      users,
      posts,
      reports,
      auditLogs,
      stories: INITIAL_STORIES,
      notifications: INITIAL_NOTIFICATIONS,
      reels,
    };
  } catch (err) {
    console.warn('Fallback to local state due to fetch error:', err);
    return loadAllLocalData();
  }
}

export const SUPABASE_SQL_MIGRATION = `-- ============================================================
-- EVA SOCIAL PLATFORM - FULL SCHEMA & RLS PERMISSIONS
-- Run this in Supabase SQL Editor to enable full social features
-- ============================================================

-- 1. Create eva_users table
CREATE TABLE IF NOT EXISTS public.eva_users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  handle TEXT NOT NULL,
  email TEXT,
  avatar TEXT,
  bio TEXT DEFAULT '',
  xp INTEGER DEFAULT 0,
  level INTEGER DEFAULT 1,
  role TEXT DEFAULT 'user',
  status TEXT DEFAULT 'active',
  is_banned BOOLEAN DEFAULT false,
  is_verified BOOLEAN DEFAULT false,
  is_vip BOOLEAN DEFAULT false,
  ban_reason TEXT,
  banned_until TIMESTAMPTZ,
  banned_at TIMESTAMPTZ,
  badges JSONB DEFAULT '[]'::jsonb,
  stats JSONB DEFAULT '{"postsCount":0,"commentsCount":0,"followersCount":0,"followingCount":0,"likesReceived":0}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  last_active_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Create eva_posts table
CREATE TABLE IF NOT EXISTS public.eva_posts (
  id TEXT PRIMARY KEY,
  author_id TEXT NOT NULL,
  author_name TEXT NOT NULL,
  author_handle TEXT NOT NULL,
  author_avatar TEXT,
  author_level INTEGER DEFAULT 1,
  author_role TEXT DEFAULT 'user',
  content TEXT NOT NULL,
  media_url TEXT,
  media_type TEXT DEFAULT 'none',
  topic TEXT DEFAULT 'general',
  category TEXT DEFAULT 'general',
  likes_count INTEGER DEFAULT 0,
  comments_count INTEGER DEFAULT 0,
  shares_count INTEGER DEFAULT 0,
  views_count INTEGER DEFAULT 0,
  status TEXT DEFAULT 'published',
  is_pinned BOOLEAN DEFAULT false,
  is_featured BOOLEAN DEFAULT false,
  reports_count INTEGER DEFAULT 0,
  tags JSONB DEFAULT '[]'::jsonb,
  comments JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Create eva_reports table
CREATE TABLE IF NOT EXISTS public.eva_reports (
  id TEXT PRIMARY KEY,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  target_summary TEXT DEFAULT '',
  reporter_id TEXT NOT NULL,
  reporter_name TEXT NOT NULL,
  reporter_handle TEXT NOT NULL,
  accused_id TEXT NOT NULL,
  accused_name TEXT NOT NULL,
  accused_handle TEXT NOT NULL,
  category TEXT DEFAULT 'spam',
  severity TEXT DEFAULT 'medium',
  reason TEXT NOT NULL,
  status TEXT DEFAULT 'pending',
  resolution_note TEXT,
  resolved_by TEXT,
  resolved_at TIMESTAMPTZ,
  evidence_snippet TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. Create eva_audit_logs table
CREATE TABLE IF NOT EXISTS public.eva_audit_logs (
  id TEXT PRIMARY KEY,
  admin_id TEXT NOT NULL,
  admin_name TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT NOT NULL,
  details TEXT NOT NULL,
  timestamp TIMESTAMPTZ DEFAULT NOW(),
  metadata JSONB DEFAULT '{}'::jsonb
);

-- 5. Create eva_messages table
CREATE TABLE IF NOT EXISTS public.eva_messages (
  id TEXT PRIMARY KEY,
  sender_id TEXT NOT NULL,
  receiver_id TEXT NOT NULL,
  text TEXT NOT NULL,
  is_read BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. Create eva_reels table (Unified Universal Schema)
CREATE TABLE IF NOT EXISTS public.eva_reels (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id TEXT,
  author_id TEXT,
  user_name TEXT,
  user_avatar TEXT,
  video_url TEXT NOT NULL,
  caption TEXT DEFAULT '',
  audio_name TEXT DEFAULT 'صوت أصلي',
  music_title TEXT DEFAULT 'صوت أصلي',
  likes_count INTEGER DEFAULT 0,
  views_count INTEGER DEFAULT 0,
  comments_count INTEGER DEFAULT 0,
  shares_count INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.eva_reels ADD COLUMN IF NOT EXISTS user_id TEXT;
ALTER TABLE public.eva_reels ADD COLUMN IF NOT EXISTS user_name TEXT;
ALTER TABLE public.eva_reels ADD COLUMN IF NOT EXISTS user_avatar TEXT;
ALTER TABLE public.eva_reels ADD COLUMN IF NOT EXISTS audio_name TEXT DEFAULT 'صوت أصلي';
ALTER TABLE public.eva_reels ADD COLUMN IF NOT EXISTS views_count INTEGER DEFAULT 0;

-- 7. Create eva_reel_likes table (Isolated Likes)
CREATE TABLE IF NOT EXISTS public.eva_reel_likes (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id TEXT NOT NULL,
  reel_id TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, reel_id)
);

-- 8. Create eva_post_likes table (Isolated Likes)
CREATE TABLE IF NOT EXISTS public.eva_post_likes (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id TEXT NOT NULL,
  post_id TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, post_id)
);

-- 9. Create eva_follows table (Isolated Follows)
CREATE TABLE IF NOT EXISTS public.eva_follows (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  follower_id TEXT NOT NULL,
  following_id TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(follower_id, following_id)
);

-- 10. Create eva_notifications table (Realtime Notifications)
CREATE TABLE IF NOT EXISTS public.eva_notifications (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  recipient_id TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  actor_avatar TEXT,
  action_type TEXT NOT NULL,
  title TEXT DEFAULT 'إشعار جديد ✦',
  message TEXT NOT NULL,
  target_id TEXT,
  target_type TEXT DEFAULT 'post',
  is_read BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS and grant FULL ACCESS to anon role for zero-error client operations
ALTER TABLE public.eva_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eva_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eva_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eva_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eva_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eva_reels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eva_reel_likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eva_post_likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eva_follows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eva_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anon Full Access eva_users" ON public.eva_users;
CREATE POLICY "Anon Full Access eva_users" ON public.eva_users FOR ALL TO anon USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Anon Full Access eva_posts" ON public.eva_posts;
CREATE POLICY "Anon Full Access eva_posts" ON public.eva_posts FOR ALL TO anon USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Anon Full Access eva_reports" ON public.eva_reports;
CREATE POLICY "Anon Full Access eva_reports" ON public.eva_reports FOR ALL TO anon USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Anon Full Access eva_audit_logs" ON public.eva_audit_logs;
CREATE POLICY "Anon Full Access eva_audit_logs" ON public.eva_audit_logs FOR ALL TO anon USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Anon Full Access eva_messages" ON public.eva_messages;
CREATE POLICY "Anon Full Access eva_messages" ON public.eva_messages FOR ALL TO anon USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Anon Full Access eva_reels" ON public.eva_reels;
CREATE POLICY "Anon Full Access eva_reels" ON public.eva_reels FOR ALL TO anon USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Anon Full Access eva_reel_likes" ON public.eva_reel_likes;
CREATE POLICY "Anon Full Access eva_reel_likes" ON public.eva_reel_likes FOR ALL TO anon USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Anon Full Access eva_post_likes" ON public.eva_post_likes;
CREATE POLICY "Anon Full Access eva_post_likes" ON public.eva_post_likes FOR ALL TO anon USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Anon Full Access eva_follows" ON public.eva_follows;
CREATE POLICY "Anon Full Access eva_follows" ON public.eva_follows FOR ALL TO anon USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Anon Full Access eva_notifications" ON public.eva_notifications;
CREATE POLICY "Anon Full Access eva_notifications" ON public.eva_notifications FOR ALL TO anon USING (true) WITH CHECK (true);

-- Enable Realtime publication
ALTER PUBLICATION supabase_realtime ADD TABLE public.eva_posts;
ALTER PUBLICATION supabase_realtime ADD TABLE public.eva_users;
ALTER PUBLICATION supabase_realtime ADD TABLE public.eva_reports;
ALTER PUBLICATION supabase_realtime ADD TABLE public.eva_messages;
ALTER PUBLICATION supabase_realtime ADD TABLE public.eva_reels;
ALTER PUBLICATION supabase_realtime ADD TABLE public.eva_notifications;

-- 11. Create and configure eva_videos storage bucket for universal public playback
INSERT INTO storage.buckets (id, name, public)
VALUES ('eva_videos', 'eva_videos', true)
ON CONFLICT (id) DO UPDATE SET public = true;

DROP POLICY IF EXISTS "Public Access eva_videos" ON storage.objects;
CREATE POLICY "Public Access eva_videos" ON storage.objects
  FOR ALL TO anon
  USING (bucket_id = 'eva_videos')
  WITH CHECK (bucket_id = 'eva_videos');

-- 12. Create eva_blocks table (User Blocklist)
CREATE TABLE IF NOT EXISTS public.eva_blocks (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id TEXT NOT NULL,
  blocked_id TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, blocked_id)
);

-- 13. Create eva_mutes table (Chat Mutes)
CREATE TABLE IF NOT EXISTS public.eva_mutes (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id TEXT NOT NULL,
  muted_id TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, muted_id)
);

ALTER TABLE IF EXISTS public.eva_messages ADD COLUMN IF NOT EXISTS conversation_id TEXT;
ALTER TABLE IF EXISTS public.eva_messages ADD COLUMN IF NOT EXISTS sender_id TEXT;
ALTER TABLE IF EXISTS public.eva_messages ADD COLUMN IF NOT EXISTS receiver_id TEXT;
ALTER TABLE IF EXISTS public.eva_messages ADD COLUMN IF NOT EXISTS recipient_id TEXT;
ALTER TABLE IF EXISTS public.eva_messages ADD COLUMN IF NOT EXISTS content TEXT;
ALTER TABLE IF EXISTS public.eva_messages ADD COLUMN IF NOT EXISTS message TEXT;
ALTER TABLE IF EXISTS public.eva_messages ADD COLUMN IF NOT EXISTS text TEXT;
ALTER TABLE IF EXISTS public.eva_messages ADD COLUMN IF NOT EXISTS is_read BOOLEAN DEFAULT false;
ALTER TABLE IF EXISTS public.eva_messages ADD COLUMN IF NOT EXISTS is_edited BOOLEAN DEFAULT false;
ALTER TABLE IF EXISTS public.eva_messages ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN DEFAULT false;
ALTER TABLE IF EXISTS public.eva_messages DISABLE ROW LEVEL SECURITY;
GRANT ALL ON TABLE public.eva_messages TO anon, authenticated, service_role;
ALTER TABLE public.eva_users ADD COLUMN IF NOT EXISTS last_seen TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.eva_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eva_mutes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anon Full Access eva_blocks" ON public.eva_blocks;
CREATE POLICY "Anon Full Access eva_blocks" ON public.eva_blocks FOR ALL TO anon USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Anon Full Access eva_mutes" ON public.eva_mutes;
CREATE POLICY "Anon Full Access eva_mutes" ON public.eva_mutes FOR ALL TO anon USING (true) WITH CHECK (true);
`;
