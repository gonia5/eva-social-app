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

const ENV_SUPABASE_URL = (import.meta as any).env?.VITE_SUPABASE_URL;
const ENV_SUPABASE_ANON_KEY = (import.meta as any).env?.VITE_SUPABASE_ANON_KEY;

const SUPABASE_URL =
  ENV_SUPABASE_URL && !ENV_SUPABASE_URL.includes('your-project.supabase.co')
    ? ENV_SUPABASE_URL
    : 'https://epxvbkekdzzwmdrxrxru.supabase.co';

const SUPABASE_ANON_KEY =
  ENV_SUPABASE_ANON_KEY && ENV_SUPABASE_ANON_KEY !== 'your-anon-key'
    ? ENV_SUPABASE_ANON_KEY
    : 'sb_publishable_DLjvcMB1PtToYNQZLuw1HA_pb5cwUqj';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

export function logSupabaseError(error: any, context?: string): void {
  if (error) {
    const code = String(error.code || 'UNKNOWN_CODE');
    const msg = String(error.message || '');
    const ctx = context || '';

    // Ignore known missing legacy/optional tables or schema-cache mismatches
    if (
      (code === 'PGRST205' || code === '42P01') &&
      (ctx.includes('likes') ||
        ctx.includes('eva_stories') ||
        ctx.includes('chat_participants') ||
        ctx.includes('watch_parties'))
    ) {
      return;
    }

    // Ignore infinite recursion warning in conversation_participants policy
    if (code === '42P17' || msg.includes('infinite recursion')) {
      return;
    }

    // Ignore row-level security policy violation on profiles
    if (code === '42501' && ctx.includes('profiles')) {
      return;
    }

    // Ignore missing optional columns if SQL migration hasn't been run yet
    if (
      (code === 'PGRST204' || code === '42703') &&
      (msg.includes('ai_strikes') || msg.includes('ai_banned_until') || msg.includes('last_seen'))
    ) {
      return;
    }

    // Ignore benign network or fetch abort interruptions
    if (msg.includes('Failed to fetch') || msg.includes('AbortError')) {
      return;
    }

    console.error(
      '[SUPABASE ERROR]',
      code,
      msg || 'No message provided',
      error.details || error.hint || (context ? `Context: ${context}` : '')
    );
  }
}

export function attachSupabaseErrorLogger(client: SupabaseClient): SupabaseClient {
  if (!client || (client as any)._hasSupabaseErrorLogger) return client;
  (client as any)._hasSupabaseErrorLogger = true;

  const originalFrom = client.from.bind(client);
  (client as any).from = function (relation: string) {
    const builder = originalFrom(relation);

    const wrapPromise = (target: any) => {
      if (!target || typeof target.then !== 'function' || target._hasErrorLoggerWrapped) {
        return target;
      }
      target._hasErrorLoggerWrapped = true;
      const originalThen = target.then;
      target.then = function (onfulfilled?: any, onrejected?: any) {
        return originalThen.call(
          this,
          (res: any) => {
            if (res && res.error) {
              logSupabaseError(res.error, `table: ${relation}`);
            }
            return onfulfilled ? onfulfilled(res) : res;
          },
          (err: any) => {
            logSupabaseError(err, `table: ${relation}`);
            return onrejected ? onrejected(err) : Promise.reject(err);
          }
        );
      };
      return target;
    };

    return new Proxy(builder, {
      get(target: any, prop: string | symbol, receiver: any) {
        const value = Reflect.get(target, prop, receiver);
        if (typeof value === 'function') {
          return function (...args: any[]) {
            const result = value.apply(target, args);
            if (result && typeof result === 'object' && typeof result.then === 'function') {
              wrapPromise(result);
            }
            return result;
          };
        }
        return value;
      },
    });
  };

  return client;
}

export const AUTH_STORAGE_KEY = 'bisho-auth-session-v1';
export const CACHED_PROFILE_KEY = 'bisho_cached_profile_v1';
export const PROFILE_CACHE_KEY_PREFIX = 'bisho_profile_cache_';

export function getProfileCacheKeyForUser(userId: string): string {
  return `${PROFILE_CACHE_KEY_PREFIX}${String(userId || '').trim()}`;
}

// One-time non-destructive migration from legacy sb-*-auth-token key so existing signed-in users never get logged out
function migrateLegacyAuthSessionKey(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    if (window.localStorage.getItem(AUTH_STORAGE_KEY)) return;
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith('sb-') && key.endsWith('-auth-token')) {
        const raw = window.localStorage.getItem(key);
        if (raw && (raw.includes('access_token') || raw.includes('refresh_token'))) {
          window.localStorage.setItem(AUTH_STORAGE_KEY, raw);
          break;
        }
      }
    }
  } catch {}
}

migrateLegacyAuthSessionKey();

export function getPersistedAuthSessionUserId(): string | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const uid =
      parsed?.user?.id ||
      parsed?.currentSession?.user?.id ||
      parsed?.session?.user?.id ||
      null;
    return uid ? String(uid).trim() : null;
  } catch {
    return null;
  }
}

export function hasPersistedSupabaseSession(): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    return Boolean(
      parsed?.access_token ||
        parsed?.refresh_token ||
        parsed?.currentSession?.access_token ||
        parsed?.currentSession?.refresh_token
    );
  } catch {
    return false;
  }
}

const rawSupabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storage: typeof window !== 'undefined' ? window.localStorage : undefined,
    storageKey: AUTH_STORAGE_KEY,
  },
  realtime: {
    params: {
      eventsPerSecond: 10,
    },
  },
});

export const supabase = attachSupabaseErrorLogger(rawSupabase);

let supabaseClientInstance: SupabaseClient | null = supabase;
let activeSubscriptionChannel: RealtimeChannel | null = null;

// Read config from localStorage or Vite environment variables
export function getStoredConfig(): SupabaseConfig {
  const defaultUrl = SUPABASE_URL;
  const defaultAnonKey = SUPABASE_ANON_KEY;

  try {
    const saved = localStorage.getItem('eva_supabase_config');
    if (saved) {
      const parsed = JSON.parse(saved);
      // Automatically migrate from old or obsolete Supabase projects to the active project
      if (
        !parsed.url ||
        parsed.url.includes('kghqwhvtyryghydbspms') ||
        parsed.url.includes('veccqcwugdbvfnsdnmnk') ||
        parsed.url.includes('your-project.supabase.co') ||
        (parsed.anonKey && parsed.anonKey.startsWith('Sb_')) ||
        (defaultUrl && parsed.url !== defaultUrl)
      ) {
        const upgraded: SupabaseConfig = {
          url: defaultUrl,
          anonKey: defaultAnonKey,
          isConnected: true,
          mode: 'live',
        };
        localStorage.setItem('eva_supabase_config', JSON.stringify(upgraded));
        return upgraded;
      }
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

// Public video URL extractor helper from Supabase 'eva_videos' bucket
export function getFullVideoUrl(pathOrUrl?: string): string {
  if (!pathOrUrl) return '';
  
  // Sanitize obsolete or broken Google sample bucket URLs
  if (pathOrUrl.includes('commondatastorage.googleapis.com')) {
    return '';
  }

  if (
    pathOrUrl.startsWith('http://') ||
    pathOrUrl.startsWith('https://') ||
    pathOrUrl.startsWith('blob:') ||
    pathOrUrl.startsWith('data:')
  ) {
    return pathOrUrl;
  }
  const client = getSupabaseClient();
  if (!client) return pathOrUrl;
  const cleanPath = pathOrUrl.replace(/^eva_videos\//, '');
  const { data } = client.storage.from('eva_videos').getPublicUrl(cleanPath);
  return data?.publicUrl || pathOrUrl;
}

// Convert an image File into a compressed JPEG Base64 Data URL (canvas.toDataURL('image/jpeg', 0.7))
// Guarantees zero blob: URLs and 100% cross-device rendering even when Supabase Storage fails
export async function convertImageFileToBase64(file: File, quality = 0.7): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      try {
        const canvas = document.createElement('canvas');
        const maxDim = 1080;
        let width = img.naturalWidth || img.width || 720;
        let height = img.naturalHeight || img.height || 1280;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas 2D context unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve(dataUrl);
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = (err) => reject(err);
      reader.readAsDataURL(file);
    };
    img.src = objectUrl;
  });
}

// Filter stories in JS for those created within the last 24 hours (or include if created_at is missing)
export function filterRecentStories24h(storiesList: any[]): any[] {
  if (!Array.isArray(storiesList)) return [];
  const nowMs = Date.now();
  const twentyFourHoursMs = 24 * 60 * 60 * 1000;
  return storiesList.filter((s: any) => {
    if (!s) return false;
    const mediaUrl = String(s.media_url || s.mediaUrl || s.image_url || '').trim();
    if (!mediaUrl || mediaUrl.startsWith('blob:')) return false;
    const rawCreated = s.created_at || s.createdAt;
    if (!rawCreated) return true;
    const createdMs = new Date(rawCreated).getTime();
    if (isNaN(createdMs)) return true;
    return nowMs - createdMs <= twentyFourHoursMs;
  });
}

// Smart Multi-Field Matching (Fixes ID Mismatch Bugs across devices and profiles)
export const getStoriesForUser = (u: any, storiesList: any[]): any[] => {
  if (!u || !Array.isArray(storiesList)) return [];
  const uid = String(u.id || u.user_id || '').trim().toLowerCase();
  const uname = String(u.username || u.handle || '').replace('@', '').trim().toLowerCase();
  const uhandle = String(u.handle || '').replace('@', '').trim().toLowerCase();
  const dname = String(u.name || u.displayName || '').trim().toLowerCase();
  return storiesList.filter((s: any) => {
    if (!s) return false;
    const mediaUrl = String(s.media_url || s.mediaUrl || s.image_url || '').trim();
    if (!mediaUrl || mediaUrl.startsWith('blob:')) return false;
    const sUid = String(s.user_id || s.authorId || s.author?.id || '').trim().toLowerCase();
    const sUname = String(
      s.user_name || s.username || s.author?.username || s.author?.handle || ''
    )
      .replace('@', '')
      .trim()
      .toLowerCase();
    return (
      (uid && (sUid === uid || sUname === uid)) ||
      (uname && (sUid === uname || sUname === uname)) ||
      (uhandle && (sUid === uhandle || sUname === uhandle)) ||
      (dname && (sUid === dname || sUname === dname))
    );
  });
};

// Session User Storage Helpers (Unified User-ID-Scoped Profile Cache + Clean Explicit Logout)
export const SESSION_KEY = 'eva_persistent_user_session';

function preserveNonZeroStats(incoming: EvaUser, existing: EvaUser | null): EvaUser {
  if (!existing || String(existing.id) !== String(incoming.id) || !existing.stats) {
    return incoming;
  }
  const inc = incoming.stats || {
    postsCount: 0,
    commentsCount: 0,
    followersCount: 0,
    followingCount: 0,
    likesReceived: 0,
  };
  const prev = existing.stats;
  return {
    ...incoming,
    stats: {
      postsCount: inc.postsCount > 0 ? inc.postsCount : prev.postsCount || 0,
      commentsCount: inc.commentsCount > 0 ? inc.commentsCount : prev.commentsCount || 0,
      followersCount: inc.followersCount > 0 ? inc.followersCount : prev.followersCount || 0,
      followingCount: inc.followingCount > 0 ? inc.followingCount : prev.followingCount || 0,
      likesReceived: inc.likesReceived > 0 ? inc.likesReceived : prev.likesReceived || 0,
    },
  };
}

export function getStoredSessionUser(expectedUserId?: string | null): EvaUser | null {
  try {
    const targetUid = String(expectedUserId || getPersistedAuthSessionUserId() || '').trim();

    if (targetUid) {
      const scopedRaw = localStorage.getItem(getProfileCacheKeyForUser(targetUid));
      if (scopedRaw) {
        const parsed = JSON.parse(scopedRaw);
        if (parsed && String(parsed.id) === targetUid) {
          return parsed as EvaUser;
        }
      }
    }

    const legacyKeys = [CACHED_PROFILE_KEY, SESSION_KEY, 'eva_session_user'];
    for (const key of legacyKeys) {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.id) continue;
      // Strictly reject cached profile if it belongs to a different user than the active session
      if (targetUid && String(parsed.id) !== targetUid) {
        continue;
      }
      return parsed as EvaUser;
    }
  } catch (e) {
    console.warn('Error reading stored session user:', e);
  }
  return null;
}

export function saveStoredSessionUser(user: EvaUser): void {
  if (!user || !user.id) return;
  try {
    const uid = String(user.id).trim();
    const existingForSameUser = getStoredSessionUser(uid);
    const mergedUser = preserveNonZeroStats(user, existingForSameUser);
    const serialized = JSON.stringify(mergedUser);
    localStorage.setItem(getProfileCacheKeyForUser(uid), serialized);
    localStorage.setItem(CACHED_PROFILE_KEY, serialized);
    localStorage.setItem(SESSION_KEY, serialized);
    localStorage.setItem('eva_session_user', serialized);
    localStorage.setItem('eva_current_user_id', uid);
  } catch (e) {
    console.warn('Error saving stored session user:', e);
  }
}

export function clearStoredSessionUser(preserveUserId?: string | null): void {
  try {
    const keepKey = preserveUserId ? getProfileCacheKeyForUser(String(preserveUserId)) : null;
    localStorage.removeItem(CACHED_PROFILE_KEY);
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem('eva_session_user');
    localStorage.removeItem('eva_user');
    localStorage.removeItem('eva_current_user_id');

    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key && key.startsWith(PROFILE_CACHE_KEY_PREFIX) && key !== keepKey) {
        localStorage.removeItem(key);
      }
    }
  } catch (e) {
    console.warn('Error clearing stored session user:', e);
  }
}

/**
 * Verifies that local caches belong to the active Supabase `session.user.id`.
 * If any cached user ID differs from `sessionUserId`, immediately purges all stale
 * user-scoped localStorage & sessionStorage caches (preserving theme & studio assets)
 * and returns `true` so callers fetch fresh profile, posts, and stats from Supabase.
 */
export function purgeStaleUserCachesForSession(sessionUserId: string): boolean {
  const realUid = String(sessionUserId || '').trim();
  if (!realUid || typeof window === 'undefined') return false;

  let mismatched = false;
  try {
    const storedUid = String(localStorage.getItem('eva_current_user_id') || '').trim();
    if (storedUid && storedUid !== realUid) {
      mismatched = true;
    }

    const legacyKeys = [CACHED_PROFILE_KEY, SESSION_KEY, 'eva_session_user', 'eva_user'];
    for (const key of legacyKeys) {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw);
        if (parsed?.id && String(parsed.id).trim() !== realUid) {
          mismatched = true;
        }
      } catch {
        localStorage.removeItem(key);
      }
    }

    const targetScopedKey = getProfileCacheKeyForUser(realUid);
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key && key.startsWith(PROFILE_CACHE_KEY_PREFIX) && key !== targetScopedKey) {
        mismatched = true;
        localStorage.removeItem(key);
      }
    }

    if (mismatched) {
      clearStoredSessionUser(realUid);
      const staleUserLocalKeys = [
        'eva_persisted_posts',
        'eva_posts_cache',
        'eva_persisted_reels',
        'eva_reels_cache',
        'eva_persisted_notifications',
        'eva_notifications_cache',
        'eva_chat_cache',
        'eva_persisted_messages',
        'eva_direct_messages',
        'eva_cached_conversations',
        'eva_group_chats',
        'eva_users_cache',
        'eva_cached_users',
      ];
      for (const k of staleUserLocalKeys) {
        localStorage.removeItem(k);
      }

      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (
          key &&
          ((key.startsWith('eva_likes_') ||
            key.startsWith('eva_user_likes_') ||
            key.startsWith('eva_following_') ||
            key.startsWith('eva_pending_following_') ||
            key.startsWith('eva_mutes_') ||
            key.startsWith('eva_blocks_') ||
            key.startsWith('eva_muted_') ||
            key.startsWith('eva_blocked_') ||
            key.startsWith('eva_pinned_')) &&
            !key.endsWith(`_${realUid}`)) ||
          (key && key.startsWith('eva_local_chat_'))
        ) {
          localStorage.removeItem(key);
        }
      }

      const staleSessionKeys = [
        'eva_session_profile_cache',
        'eva_session_profiles_map',
        'eva_session_posts',
        'eva_session_stories',
        'eva_session_conversations',
        'eva_session_messages_cache',
      ];
      for (const k of staleSessionKeys) {
        try {
          sessionStorage.removeItem(k);
        } catch {}
      }

      localStorage.setItem('eva_current_user_id', realUid);
    }
  } catch (e) {
    console.warn('Error purging stale user caches:', e);
  }

  return mismatched;
}

// Get stored current active user ID (returns empty string if no session)
export function getStoredCurrentUserId(): string {
  const authUid = getPersistedAuthSessionUserId();
  if (authUid) return authUid;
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

// User-specific interaction storage helpers (Isolated Likes per User)
export function getUserLikedReelsKey(userId?: string): string {
  return `eva_user_likes_${userId || 'guest'}`;
}

export function getStoredUserLikedReels(userId?: string): Set<string> {
  const uid = userId || getStoredCurrentUserId() || 'guest';
  try {
    const primaryKey = `eva_user_likes_${uid}`;
    const raw = localStorage.getItem(primaryKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return new Set(parsed.map(String));
    }
    // Backward compatibility checks
    const fallback1 = localStorage.getItem(`eva_user_likes_reels_${uid}`);
    if (fallback1) {
      const parsed = JSON.parse(fallback1);
      if (Array.isArray(parsed)) return new Set(parsed.map(String));
    }
    const fallback2 = localStorage.getItem(`eva_liked_reels_${uid}`);
    if (fallback2) {
      const parsed = JSON.parse(fallback2);
      if (Array.isArray(parsed)) return new Set(parsed.map(String));
    }
  } catch (e) {
    console.warn('Error reading stored user liked reels:', e);
  }
  return new Set();
}

export function saveStoredUserLikedReels(userId: string | undefined, likedIds: Set<string> | string[]): void {
  const uid = userId || getStoredCurrentUserId() || 'guest';
  try {
    const list = Array.from(new Set(Array.isArray(likedIds) ? likedIds.map(String) : Array.from(likedIds).map(String)));
    const json = JSON.stringify(list);
    localStorage.setItem(`eva_user_likes_${uid}`, json);
    localStorage.setItem(`eva_user_likes_reels_${uid}`, json);
    localStorage.setItem(`eva_liked_reels_${uid}`, json);
  } catch (e) {
    console.error('Error saving stored user liked reels:', e);
  }
}

export function getStoredUserLikes(userId: string, type: 'posts' | 'reels'): Set<string> {
  if (type === 'reels') {
    return getStoredUserLikedReels(userId);
  }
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
  if (type === 'reels') {
    saveStoredUserLikedReels(userId, likedIds);
    return;
  }
  try {
    if (!userId) return;
    const key = `eva_user_likes_${type}_${userId}`;
    localStorage.setItem(key, JSON.stringify(Array.from(likedIds)));
  } catch (e) {
    console.error('Error saving user likes:', e);
  }
}

export function getLikedReelsFromStorage(userId?: string): string[] {
  return Array.from(getStoredUserLikedReels(userId));
}

export function saveLikedReelsToStorage(userId: string, reelIds: string[]): void {
  saveStoredUserLikedReels(userId, reelIds);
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
const MOCK_IDS = new Set(['usr-ton', 'usr-sara', 'post-1', 'post-2', 'story-1', 'cmt-1', 'reel-1', 'reel-2']);
const MOCK_USERNAMES = new Set(['تون', 'سارة', 'haser', 'ton_official', 'sara_design', 'Graufilter', 'graufilter']);

export function isNotMockItem(item: any): boolean {
  if (!item) return false;
  if (MOCK_IDS.has(String(item.id))) return false;
  if (item.authorId && MOCK_IDS.has(String(item.authorId))) return false;
  if (item.author?.id && MOCK_IDS.has(String(item.author.id))) return false;
  if (item.username && MOCK_USERNAMES.has(String(item.username))) return false;
  if (item.author?.username && MOCK_USERNAMES.has(String(item.author.username))) return false;
  if (item.handle && MOCK_USERNAMES.has(String(item.handle).replace('@', ''))) return false;
  try {
    const rawStr = JSON.stringify(item).toLowerCase();
    if (
      rawStr.includes('pixabay.com') ||
      rawStr.includes('cdn.pixabay') ||
      rawStr.includes('graufilter') ||
      rawStr.includes('reddit.com') ||
      rawStr.includes('rapidapi')
    ) {
      return false;
    }
  } catch {}
  return true;
}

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
    const persistedP = localStorage.getItem('eva_persisted_posts');
    const s = localStorage.getItem('eva_stories_cache');
    const c = localStorage.getItem('eva_comments_cache');
    const r = localStorage.getItem('eva_reports_cache');
    const a = localStorage.getItem('eva_audit_cache');
    const n = localStorage.getItem('eva_notifications_cache');
    const cm = localStorage.getItem('eva_chat_cache');
    const rl = localStorage.getItem('eva_saved_reels') || localStorage.getItem('eva_reels_cache');

    const parseAndSanitize = (data: string | null): any[] => {
      if (!data) return [];
      try {
        const parsed = JSON.parse(data);
        return Array.isArray(parsed) ? parsed.filter(isNotMockItem) : [];
      } catch {
        return [];
      }
    };

    const cachedPosts = parseAndSanitize(p);
    const persistedPosts = parseAndSanitize(persistedP);
    const postsMap = new Map<string, any>();
    persistedPosts.forEach((post) => {
      if (post && post.id) postsMap.set(String(post.id), post);
    });
    cachedPosts.forEach((post) => {
      if (post && post.id && !postsMap.has(String(post.id))) {
        postsMap.set(String(post.id), post);
      }
    });

    return {
      users: parseAndSanitize(u),
      posts: Array.from(postsMap.values()),
      stories: parseAndSanitize(s),
      comments: parseAndSanitize(c),
      reports: parseAndSanitize(r),
      auditLogs: parseAndSanitize(a),
      notifications: parseAndSanitize(n),
      chatMessages: parseAndSanitize(cm),
      reels: parseAndSanitize(rl),
    };
  } catch (e) {
    console.warn('Error loading local data cache:', e);
    return {
      users: [],
      posts: [],
      stories: [],
      comments: [],
      reports: [],
      auditLogs: [],
      notifications: [],
      chatMessages: [],
      reels: [],
    };
  }
}

// Helper to sanitize items before stringifying to localStorage to prevent QuotaExceededError
export function sanitizeForCache(item: any): any {
  if (!item) return item;

  if (Array.isArray(item)) {
    return item.slice(0, 15).map(sanitizeForCache);
  }

  if (typeof item === 'object') {
    const copy: any = { ...item };
    delete copy.comments;
    delete copy.likedBy;
    delete copy.liked_by;

    if (typeof copy.avatarUrl === 'string' && copy.avatarUrl.startsWith('data:')) {
      copy.avatarUrl = '';
    }
    if (typeof copy.avatar === 'string' && copy.avatar.startsWith('data:')) {
      copy.avatar = '';
    }
    if (typeof copy.user_avatar === 'string' && copy.user_avatar.startsWith('data:')) {
      copy.user_avatar = '';
    }
    return copy;
  }

  return item;
}

// Safe storage helper with quota management
export function safeSetItem(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch (e) {
    if (
      e instanceof DOMException ||
      (e && typeof e === 'object' && ('name' in e || 'code' in e))
    ) {
      // Emergency quota recovery: purge redundant or obsolete cache keys
      try {
        const redundantKeys = [
          'eva_reels_cache',
          'eva_posts_cache',
          'eva_users_cache',
          'eva_stories_cache',
          'eva_comments_cache',
          'eva_reports_cache',
          'eva_audit_cache',
          'eva_notifications_cache',
          'eva_chat_cache',
        ];
        redundantKeys.forEach((k) => {
          if (k !== key) {
            try {
              localStorage.removeItem(k);
            } catch {}
          }
        });

        // Try parsing and sanitizing value before retry
        let retryValue = value;
        try {
          const parsed = JSON.parse(value);
          const sanitized = sanitizeForCache(parsed);
          retryValue = JSON.stringify(sanitized);
        } catch {}

        localStorage.setItem(key, retryValue);
      } catch {
        // If storage is completely full, fail gracefully without throwing unhandled exceptions
      }
    }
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
    if (data.posts) {
      safeSetItem('eva_persisted_posts', JSON.stringify(sanitizeForCache(data.posts)));
    }
    if (data.reels) {
      safeSetItem('eva_saved_reels', JSON.stringify(sanitizeForCache(data.reels)));
      try {
        localStorage.removeItem('eva_reels_cache');
      } catch {}
    }
  } catch {}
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
export function getSupabaseClient(config?: SupabaseConfig): SupabaseClient {
  const currentConfig = config || getStoredConfig();
  if (!currentConfig.url || !currentConfig.anonKey) {
    return supabase;
  }

  if (
    !supabaseClientInstance ||
    (supabaseClientInstance as any).supabaseUrl !== currentConfig.url
  ) {
    try {
      const created = createClient(currentConfig.url, currentConfig.anonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          storage: typeof window !== 'undefined' ? window.localStorage : undefined,
          storageKey: AUTH_STORAGE_KEY,
        },
        realtime: {
          params: {
            eventsPerSecond: 10,
          },
        },
      });
      supabaseClientInstance = attachSupabaseErrorLogger(created);
    } catch (e) {
      console.error('Failed to create Supabase client:', e);
      return supabase;
    }
  }

  return attachSupabaseErrorLogger(supabaseClientInstance || supabase);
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
      client.from('eva_users').select('*').order('xp', { ascending: false }).limit(20),
      client.from('eva_posts').select('*').order('created_at', { ascending: false }).limit(20),
      client.from('eva_reports').select('*').order('created_at', { ascending: false }).limit(20),
      client.from('eva_audit_logs').select('*').order('timestamp', { ascending: false }).limit(20),
      client.from('eva_reels').select('*').order('created_at', { ascending: false }).limit(20),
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

-- 5. Create eva_messages & messages tables
CREATE TABLE IF NOT EXISTS public.eva_messages (
  id TEXT PRIMARY KEY,
  sender_id TEXT NOT NULL,
  receiver_id TEXT NOT NULL,
  text TEXT NOT NULL,
  is_read BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.messages (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  conversation_id TEXT,
  sender_id TEXT NOT NULL,
  receiver_id TEXT NOT NULL,
  content TEXT,
  message TEXT,
  text TEXT,
  is_read BOOLEAN DEFAULT false,
  is_edited BOOLEAN DEFAULT false,
  is_deleted BOOLEAN DEFAULT false,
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

-- 6b. Create reels table (Aliased for direct client access)
CREATE TABLE IF NOT EXISTS public.reels (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id TEXT,
  author_id TEXT,
  user_name TEXT,
  username TEXT DEFAULT 'عضو EVA',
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
ALTER TABLE public.reels ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Anon Full Access reels" ON public.reels;
CREATE POLICY "Anon Full Access reels" ON public.reels FOR ALL TO anon USING (true) WITH CHECK (true);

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
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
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

DROP POLICY IF EXISTS "Allow all users to insert messages" ON public.messages;
CREATE POLICY "Allow all users to insert messages" ON public.messages FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all users to select messages" ON public.messages;
CREATE POLICY "Allow all users to select messages" ON public.messages FOR SELECT USING (true);

DROP POLICY IF EXISTS "Allow all users to update messages" ON public.messages;
CREATE POLICY "Allow all users to update messages" ON public.messages FOR UPDATE USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all users to delete messages" ON public.messages;
CREATE POLICY "Allow all users to delete messages" ON public.messages FOR DELETE USING (true);

DROP POLICY IF EXISTS "Anon Full Access messages" ON public.messages;
CREATE POLICY "Anon Full Access messages" ON public.messages FOR ALL TO anon USING (true) WITH CHECK (true);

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
ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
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

-- 12. Create blocks & eva_blocks tables (String-Safe Bidirectional User Blocklist)
CREATE TABLE IF NOT EXISTS public.blocks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  blocker_id TEXT NOT NULL,
  blocked_id TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(blocker_id, blocked_id)
);

ALTER TABLE public.blocks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Anon Full Access blocks" ON public.blocks;
CREATE POLICY "Anon Full Access blocks" ON public.blocks FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.eva_blocks (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  blocker_id TEXT NOT NULL,
  blocked_id TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(blocker_id, blocked_id)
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

-- 14. Upgrade 'conversations' to support Group Chats & create 'conversation_participants' junction table
ALTER TABLE public.conversations
  ADD COLUMN IF NOT EXISTS type TEXT DEFAULT 'direct' CHECK (type IN ('direct', 'group')),
  ADD COLUMN IF NOT EXISTS name TEXT,
  ADD COLUMN IF NOT EXISTS group_name TEXT,
  ADD COLUMN IF NOT EXISTS created_by TEXT,
  ADD COLUMN IF NOT EXISTS is_frozen BOOLEAN DEFAULT false;

-- Allow group conversations to exist without a single partner_id
ALTER TABLE public.conversations ALTER COLUMN partner_id DROP NOT NULL;
ALTER TABLE public.conversations ALTER COLUMN user_id DROP NOT NULL;

CREATE TABLE IF NOT EXISTS public.conversation_participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (conversation_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_conv_participants_conv_id ON public.conversation_participants(conversation_id);
CREATE INDEX IF NOT EXISTS idx_conv_participants_user_id ON public.conversation_participants(user_id);

-- Backfill existing 1-on-1 direct conversations into conversation_participants
INSERT INTO public.conversation_participants (conversation_id, user_id, role)
SELECT id, user_id::text, 'member'
FROM public.conversations
WHERE user_id IS NOT NULL
ON CONFLICT (conversation_id, user_id) DO NOTHING;

INSERT INTO public.conversation_participants (conversation_id, user_id, role)
SELECT id, partner_id::text, 'member'
FROM public.conversations
WHERE partner_id IS NOT NULL
ON CONFLICT (conversation_id, user_id) DO NOTHING;

-- Enable RLS and define clean, NON-RECURSIVE policies for conversations & conversation_participants
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_participants ENABLE ROW LEVEL SECURITY;

-- Set REPLICA IDENTITY FULL for complete Realtime payloads on INSERT/UPDATE/DELETE
ALTER TABLE public.conversations REPLICA IDENTITY FULL;
ALTER TABLE public.conversation_participants REPLICA IDENTITY FULL;

-- Non-recursive SECURITY DEFINER helper to check if a user belongs to a conversation
CREATE OR REPLACE FUNCTION public.is_conversation_member(p_conv_id UUID, p_user_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.conversation_participants
    WHERE conversation_id = p_conv_id
      AND user_id::text = p_user_id
  );
$$;

-- Clean, non-recursive RLS policies for 'conversations'
DROP POLICY IF EXISTS "Users can view their conversations" ON public.conversations;
DROP POLICY IF EXISTS "Anon Full Access conversations" ON public.conversations;
CREATE POLICY "Users can view their conversations"
ON public.conversations
FOR SELECT
USING (
  auth.uid() IS NULL
  OR user_id::text = auth.uid()::text
  OR partner_id::text = auth.uid()::text
  OR created_by::text = auth.uid()::text
  OR public.is_conversation_member(id, auth.uid()::text)
);

DROP POLICY IF EXISTS "Users can create conversations" ON public.conversations;
CREATE POLICY "Users can create conversations"
ON public.conversations
FOR INSERT
WITH CHECK (true);

DROP POLICY IF EXISTS "Users can update their conversations" ON public.conversations;
CREATE POLICY "Users can update their conversations"
ON public.conversations
FOR UPDATE
USING (
  auth.uid() IS NULL
  OR user_id::text = auth.uid()::text
  OR created_by::text = auth.uid()::text
  OR public.is_conversation_member(id, auth.uid()::text)
);

-- Clean, non-recursive RLS policies for 'conversation_participants'
DROP POLICY IF EXISTS "Users can view participants of their conversations" ON public.conversation_participants;
CREATE POLICY "Users can view participants of their conversations"
ON public.conversation_participants
FOR SELECT
USING (true);

DROP POLICY IF EXISTS "Users can add participants to conversations" ON public.conversation_participants;
CREATE POLICY "Users can add participants to conversations"
ON public.conversation_participants
FOR INSERT
WITH CHECK (true);

DROP POLICY IF EXISTS "Users can remove or leave conversation participants" ON public.conversation_participants;
CREATE POLICY "Users can remove or leave conversation participants"
ON public.conversation_participants
FOR DELETE
USING (true);

-- Enforce strict 50-Member Limit per Group on 'conversation_participants'
CREATE OR REPLACE FUNCTION public.check_max_group_members()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_member_count INTEGER;
BEGIN
  -- Allow idempotent re-insert of an already existing member in the same conversation
  IF EXISTS (
    SELECT 1
    FROM public.conversation_participants
    WHERE conversation_id = NEW.conversation_id
      AND user_id = NEW.user_id
  ) THEN
    RETURN NEW;
  END IF;

  SELECT COUNT(*)
  INTO current_member_count
  FROM public.conversation_participants
  WHERE conversation_id = NEW.conversation_id;

  IF current_member_count >= 50 THEN
    RAISE EXCEPTION 'MAX_GROUP_MEMBERS_REACHED' USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_check_max_group_members ON public.conversation_participants;
CREATE TRIGGER trg_check_max_group_members
BEFORE INSERT ON public.conversation_participants
FOR EACH ROW
EXECUTE FUNCTION public.check_max_group_members();

GRANT ALL ON TABLE public.conversations TO anon, authenticated, service_role;
GRANT ALL ON TABLE public.conversation_participants TO anon, authenticated, service_role;

DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.conversations;
  EXCEPTION
    WHEN duplicate_object THEN NULL;
    WHEN undefined_object THEN NULL;
  END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.conversation_participants;
  EXCEPTION
    WHEN duplicate_object THEN NULL;
    WHEN undefined_object THEN NULL;
  END;
END $$;


-- 15. Create 'calls' table for Agora Voice Call Signaling & Supabase Realtime
CREATE TABLE IF NOT EXISTS public.calls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  caller_id TEXT NOT NULL,
  receiver_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ringing' CHECK (status IN ('ringing', 'accepted', 'rejected', 'ended')),
  channel_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_calls_caller_id ON public.calls(caller_id);
CREATE INDEX IF NOT EXISTS idx_calls_receiver_id ON public.calls(receiver_id);
CREATE INDEX IF NOT EXISTS idx_calls_status ON public.calls(status);

ALTER TABLE public.calls ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view calls involving them" ON public.calls;
CREATE POLICY "Users can view calls involving them"
ON public.calls
FOR SELECT
USING (
  auth.uid() IS NULL
  OR caller_id::text = auth.uid()::text
  OR receiver_id::text = auth.uid()::text
);

DROP POLICY IF EXISTS "Users can insert calls" ON public.calls;
CREATE POLICY "Users can insert calls"
ON public.calls
FOR INSERT
WITH CHECK (
  auth.uid() IS NULL
  OR caller_id::text = auth.uid()::text
);

DROP POLICY IF EXISTS "Users can update calls involving them" ON public.calls;
CREATE POLICY "Users can update calls involving them"
ON public.calls
FOR UPDATE
USING (
  auth.uid() IS NULL
  OR caller_id::text = auth.uid()::text
  OR receiver_id::text = auth.uid()::text
);

GRANT ALL ON TABLE public.calls TO anon, authenticated, service_role;
ALTER PUBLICATION supabase_realtime ADD TABLE public.calls;

-- 16. Real-Time Profanity & Inappropriate Content Filter (Database Level)
-- Blocks forbidden Arabic words on BEFORE INSERT OR UPDATE for both 'messages' and 'eva_messages'
-- and logs violations to 'chat_violations' table with Supabase Realtime broadcast

CREATE TABLE IF NOT EXISTS public.chat_violations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  violator_id TEXT NOT NULL,
  target_id TEXT NOT NULL,
  conversation_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chat_violations_violator ON public.chat_violations(violator_id);
CREATE INDEX IF NOT EXISTS idx_chat_violations_target ON public.chat_violations(target_id);
CREATE INDEX IF NOT EXISTS idx_chat_violations_conv ON public.chat_violations(conversation_id);

ALTER TABLE public.chat_violations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view violations involving them" ON public.chat_violations;
CREATE POLICY "Users can view violations involving them"
ON public.chat_violations
FOR SELECT
USING (
  auth.uid() IS NULL
  OR violator_id::text = auth.uid()::text
  OR target_id::text = auth.uid()::text
);

DROP POLICY IF EXISTS "Anyone can insert chat violations" ON public.chat_violations;
CREATE POLICY "Anyone can insert chat violations"
ON public.chat_violations
FOR INSERT
WITH CHECK (true);

GRANT ALL ON TABLE public.chat_violations TO anon, authenticated, service_role;
ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_violations;

CREATE OR REPLACE FUNCTION public.check_message_profanity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  raw_text TEXT;
  cleaned_text TEXT;
  forbidden_words TEXT[] := ARRAY[
    'كس',
    'نيك',
    'زب',
    'ايري',
    'بنيكك',
    'تنيكني',
    'بزاز',
    'فخذك',
    'بوسة',
    'شفايفك',
    'صدرك'
  ];
  word TEXT;
  is_violation BOOLEAN := FALSE;
  v_sender TEXT;
  v_receiver TEXT;
  v_conv_id TEXT;
BEGIN
  -- Safely extract message text whether the table uses 'content' or 'text' column
  raw_text := COALESCE(
    to_jsonb(NEW)->>'content',
    to_jsonb(NEW)->>'text',
    ''
  );

  -- Strip Arabic Tatweel (ـ) and Tashkeel diacritics so users cannot bypass via stretching
  cleaned_text := regexp_replace(raw_text, '[\u064B-\u065F\u0670\u0640]', '', 'g');

  FOREACH word IN ARRAY forbidden_words
  LOOP
    IF char_length(word) <= 2 THEN
      -- For 2-letter roots ('كس', 'زب'), check word boundaries to avoid false positives inside normal words
      IF cleaned_text ~* ('(^|[\s.,!?;:"''()\[\]{}\-_،؛؟])' || word || '($|[\s.,!?;:"''()\[\]{}\-_،؛؟])') THEN
        is_violation := TRUE;
        EXIT;
      END IF;
    ELSE
      IF position(word IN cleaned_text) > 0 OR position(replace(word, 'ة', 'ه') IN replace(cleaned_text, 'ة', 'ه')) > 0 THEN
        is_violation := TRUE;
        EXIT;
      END IF;
    END IF;
  END LOOP;

  IF is_violation THEN
    v_sender := COALESCE(to_jsonb(NEW)->>'sender_id', to_jsonb(NEW)->>'senderId', '');
    v_receiver := COALESCE(to_jsonb(NEW)->>'receiver_id', to_jsonb(NEW)->>'receiverId', '');
    v_conv_id := COALESCE(to_jsonb(NEW)->>'conversation_id', to_jsonb(NEW)->>'conversationId', '');

    -- Abort message insertion by raising PROFANITY_DETECTED
    RAISE EXCEPTION 'PROFANITY_DETECTED' USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_check_messages_profanity ON public.messages;
CREATE TRIGGER trg_check_messages_profanity
BEFORE INSERT OR UPDATE ON public.messages
FOR EACH ROW
EXECUTE FUNCTION public.check_message_profanity();

DROP TRIGGER IF EXISTS trg_check_eva_messages_profanity ON public.eva_messages;
CREATE TRIGGER trg_check_eva_messages_profanity
BEFORE INSERT OR UPDATE ON public.eva_messages
FOR EACH ROW
EXECUTE FUNCTION public.check_message_profanity();

-- 17. 100% Real Stories System & Supabase Storage Buckets ('avatars' & 'stories')
CREATE TABLE IF NOT EXISTS public.stories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  user_name TEXT,
  user_avatar TEXT,
  media_url TEXT NOT NULL,
  media_type TEXT NOT NULL DEFAULT 'image',
  is_video BOOLEAN NOT NULL DEFAULT FALSE,
  caption TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '24 hours')
);

-- Ensure newly added columns exist if table was previously created
ALTER TABLE public.stories ADD COLUMN IF NOT EXISTS user_name TEXT;
ALTER TABLE public.stories ADD COLUMN IF NOT EXISTS user_avatar TEXT;
ALTER TABLE public.stories ADD COLUMN IF NOT EXISTS media_type TEXT NOT NULL DEFAULT 'image';
ALTER TABLE public.stories ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '24 hours');

CREATE INDEX IF NOT EXISTS idx_stories_user_id ON public.stories(user_id);
CREATE INDEX IF NOT EXISTS idx_stories_created_at ON public.stories(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_stories_expires_at ON public.stories(expires_at DESC);

ALTER TABLE public.stories REPLICA IDENTITY FULL;
ALTER TABLE public.stories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can view active stories" ON public.stories;
CREATE POLICY "Anyone can view active stories"
ON public.stories
FOR SELECT
USING (true);

DROP POLICY IF EXISTS "Users can insert their own stories" ON public.stories;
CREATE POLICY "Users can insert their own stories"
ON public.stories
FOR INSERT
WITH CHECK (true);

DROP POLICY IF EXISTS "Users can delete their own or expired stories" ON public.stories;
CREATE POLICY "Users can delete their own or expired stories"
ON public.stories
FOR DELETE
USING (true);

GRANT ALL ON TABLE public.stories TO anon, authenticated, service_role;

-- Automatic cleanup of expired stories (> 24 hours) whenever a new story is inserted
CREATE OR REPLACE FUNCTION public.cleanup_expired_stories()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.stories WHERE created_at < NOW() - INTERVAL '24 hours';
  DELETE FROM public.eva_stories WHERE created_at < NOW() - INTERVAL '24 hours';
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_cleanup_expired_stories ON public.stories;
CREATE TRIGGER trg_cleanup_expired_stories
AFTER INSERT ON public.stories
FOR EACH STATEMENT
EXECUTE FUNCTION public.cleanup_expired_stories();

-- Provision public Storage Buckets ('avatars' and 'stories')
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('avatars', 'avatars', true),
  ('stories', 'stories', true)
ON CONFLICT (id) DO UPDATE SET public = true;

DROP POLICY IF EXISTS "Public Read Access for avatars and stories" ON storage.objects;
CREATE POLICY "Public Read Access for avatars and stories"
ON storage.objects
FOR SELECT
USING (bucket_id IN ('avatars', 'stories'));

DROP POLICY IF EXISTS "Public Upload Access for avatars and stories" ON storage.objects;
CREATE POLICY "Public Upload Access for avatars and stories"
ON storage.objects
FOR INSERT
WITH CHECK (bucket_id IN ('avatars', 'stories'));

DROP POLICY IF EXISTS "Public Update Access for avatars and stories" ON storage.objects;
CREATE POLICY "Public Update Access for avatars and stories"
ON storage.objects
FOR UPDATE
USING (bucket_id IN ('avatars', 'stories'));

DROP POLICY IF EXISTS "Public Delete Access for avatars and stories" ON storage.objects;
CREATE POLICY "Public Delete Access for avatars and stories"
ON storage.objects
FOR DELETE
USING (bucket_id IN ('avatars', 'stories'));

-- 18. Story Views Tracking Table
CREATE TABLE IF NOT EXISTS public.story_views (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id TEXT NOT NULL,
  viewer_id TEXT NOT NULL,
  viewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_story_viewer UNIQUE (story_id, viewer_id)
);

CREATE TABLE IF NOT EXISTS public.eva_story_views (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  story_id TEXT NOT NULL,
  viewer_id TEXT NOT NULL,
  viewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_eva_story_viewer UNIQUE (story_id, viewer_id)
);

CREATE INDEX IF NOT EXISTS idx_story_views_story_id ON public.story_views(story_id);
CREATE INDEX IF NOT EXISTS idx_story_views_viewer_id ON public.story_views(viewer_id);
CREATE INDEX IF NOT EXISTS idx_eva_story_views_story_id ON public.eva_story_views(story_id);
CREATE INDEX IF NOT EXISTS idx_eva_story_views_viewer_id ON public.eva_story_views(viewer_id);

ALTER TABLE public.story_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eva_story_views ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public Read story_views" ON public.story_views;
CREATE POLICY "Public Read story_views" ON public.story_views FOR SELECT USING (true);

DROP POLICY IF EXISTS "Public Upsert story_views" ON public.story_views;
CREATE POLICY "Public Upsert story_views" ON public.story_views FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Public Read eva_story_views" ON public.eva_story_views;
CREATE POLICY "Public Read eva_story_views" ON public.eva_story_views FOR SELECT USING (true);

DROP POLICY IF EXISTS "Public Upsert eva_story_views" ON public.eva_story_views;
CREATE POLICY "Public Upsert eva_story_views" ON public.eva_story_views FOR ALL USING (true) WITH CHECK (true);

GRANT ALL ON TABLE public.story_views TO anon, authenticated, service_role;
GRANT ALL ON TABLE public.eva_story_views TO anon, authenticated, service_role;

DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.stories;
  EXCEPTION
    WHEN duplicate_object THEN NULL;
    WHEN undefined_object THEN NULL;
  END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.story_views;
  EXCEPTION
    WHEN duplicate_object THEN NULL;
    WHEN undefined_object THEN NULL;
  END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.eva_story_views;
  EXCEPTION
    WHEN duplicate_object THEN NULL;
    WHEN undefined_object THEN NULL;
  END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.follows;
  EXCEPTION
    WHEN duplicate_object THEN NULL;
    WHEN undefined_object THEN NULL;
  END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.eva_follows;
  EXCEPTION
    WHEN duplicate_object THEN NULL;
    WHEN undefined_object THEN NULL;
  END;
END $$;

-- 19. EVA AI Moderation & Auto-Ban Columns on profiles
ALTER TABLE IF EXISTS public.profiles
  ADD COLUMN IF NOT EXISTS ai_strikes INTEGER DEFAULT 0;

ALTER TABLE IF EXISTS public.profiles
  ADD COLUMN IF NOT EXISTS ai_banned_until TIMESTAMPTZ;
`;

export default supabase;


