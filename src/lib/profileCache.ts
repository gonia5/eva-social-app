/**
 * Lightweight TTL In-Memory Profile Cache
 * Prevents redundant repeated Supabase `profiles` / `eva_users` lookups across
 * Feed, Comments, Notifications, Stories, and Chat.
 */

export interface CachedProfileEntry {
  id: string;
  username: string;
  display_name?: string;
  full_name?: string;
  name?: string;
  handle?: string;
  email?: string;
  avatar: string;
  avatar_url?: string;
  level?: number;
  xp?: number;
  points?: number;
  role?: string;
  badge?: string;
  is_founder?: boolean;
  bio?: string;
  is_banned?: boolean;
  is_private?: boolean;
  status?: string;
}

interface CacheRecord {
  data: CachedProfileEntry;
  expiresAt: number;
}

const DEFAULT_TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_CACHE_ENTRIES = 500;

const profileStore = new Map<string, CacheRecord>();

function pruneIfNeeded(): void {
  if (profileStore.size <= MAX_CACHE_ENTRIES) return;
  const now = Date.now();
  for (const [key, entry] of profileStore.entries()) {
    if (entry.expiresAt <= now) {
      profileStore.delete(key);
    }
  }
  // Evict oldest entries if still over cap
  while (profileStore.size > MAX_CACHE_ENTRIES) {
    const firstKey = profileStore.keys().next().value;
    if (firstKey === undefined) break;
    profileStore.delete(firstKey);
  }
}

export function getCachedProfile(userId: string | null | undefined): CachedProfileEntry | null {
  if (!userId) return null;
  const key = String(userId).trim();
  if (!key) return null;
  const lowerKey = key.toLowerCase();
  const record = profileStore.get(key) || profileStore.get(lowerKey);
  if (!record) return null;
  if (Date.now() > record.expiresAt) {
    profileStore.delete(key);
    if (lowerKey !== key) profileStore.delete(lowerKey);
    return null;
  }
  return record.data;
}

type ProfileCachePatch = Partial<CachedProfileEntry> & {
  id?: string;
  avatar_url?: string;
  name?: string;
};

export function setCachedProfile(
  profileWithId: ProfileCachePatch & { id: string },
  ttlMs?: number
): void;
export function setCachedProfile(
  userId: string | null | undefined,
  profile: ProfileCachePatch,
  ttlMs?: number
): void;
export function setCachedProfile(
  userIdOrProfile: string | null | undefined | (ProfileCachePatch & { id: string }),
  profileOrTtl?: ProfileCachePatch | number,
  maybeTtlMs = DEFAULT_TTL_MS
): void {
  let rawUserId: string | null | undefined;
  let profile: ProfileCachePatch;
  let ttlMs = DEFAULT_TTL_MS;

  if (typeof userIdOrProfile === 'object' && userIdOrProfile !== null) {
    rawUserId = userIdOrProfile.id;
    profile = userIdOrProfile;
    ttlMs = typeof profileOrTtl === 'number' ? profileOrTtl : DEFAULT_TTL_MS;
  } else {
    rawUserId = userIdOrProfile;
    profile = (typeof profileOrTtl === 'object' && profileOrTtl !== null ? profileOrTtl : {}) as ProfileCachePatch;
    ttlMs = maybeTtlMs;
  }

  if (!rawUserId) return;
  const key = String(rawUserId).trim();
  if (!key) return;
  const lowerKey = key.toLowerCase();

  const existing = profileStore.get(key)?.data || profileStore.get(lowerKey)?.data;
  const resolvedAvatar =
    (profile.avatar && String(profile.avatar).trim()) ||
    (profile.avatar_url && String(profile.avatar_url).trim()) ||
    existing?.avatar ||
    existing?.avatar_url ||
    '';

  const merged: CachedProfileEntry = {
    id: key,
    username:
      (profile.username && String(profile.username).trim()) ||
      (profile.display_name && String(profile.display_name).trim()) ||
      (profile.name && String(profile.name).trim()) ||
      existing?.username ||
      'مستخدم',
    display_name:
      (profile.display_name && String(profile.display_name).trim()) ||
      existing?.display_name,
    full_name:
      (profile.full_name && String(profile.full_name).trim()) ||
      existing?.full_name,
    name:
      (profile.name && String(profile.name).trim()) ||
      existing?.name,
    handle: profile.handle || existing?.handle,
    email: profile.email || existing?.email,
    avatar: resolvedAvatar,
    avatar_url: resolvedAvatar,
    level: typeof profile.level === 'number' ? profile.level : existing?.level,
    xp: typeof profile.xp === 'number' ? profile.xp : existing?.xp,
    points: typeof profile.points === 'number' ? profile.points : existing?.points,
    role: profile.role || existing?.role,
    badge: profile.badge || existing?.badge,
    is_founder:
      profile.is_founder !== undefined ? Boolean(profile.is_founder) : existing?.is_founder,
    bio: profile.bio !== undefined ? profile.bio : existing?.bio,
    is_banned: profile.is_banned !== undefined ? Boolean(profile.is_banned) : existing?.is_banned,
    is_private: profile.is_private !== undefined ? Boolean(profile.is_private) : existing?.is_private,
    status: profile.status !== undefined ? profile.status : existing?.status,
  };

  const entry: CacheRecord = {
    data: merged,
    expiresAt: Date.now() + ttlMs,
  };
  profileStore.set(key, entry);
  if (lowerKey !== key) {
    profileStore.set(lowerKey, entry);
  }
  pruneIfNeeded();
}

export function seedProfilesCache(users: any[] | null | undefined): void {
  if (!Array.isArray(users) || users.length === 0) return;
  for (const u of users) {
    if (!u?.id) continue;
    setCachedProfile(String(u.id), {
      username: u.username || u.name,
      display_name: u.display_name || u.full_name || u.name,
      full_name: u.full_name,
      name: u.name,
      handle: u.handle,
      email: u.email,
      avatar: u.avatar || u.avatar_url || u.avatarUrl || '',
      level: typeof u.level === 'number' ? u.level : undefined,
      xp: typeof u.xp === 'number' ? u.xp : typeof u.points === 'number' ? u.points : undefined,
      points: typeof u.points === 'number' ? u.points : typeof u.xp === 'number' ? u.xp : undefined,
      role: u.role,
      badge: u.badge,
      ...(u.is_founder !== undefined ? { is_founder: Boolean(u.is_founder) } : {}),
      bio: u.bio,
      ...(u.is_private !== undefined ? { is_private: Boolean(u.is_private) } : {}),
    });
  }
}

export function invalidateCachedProfile(userId: string | null | undefined): void {
  if (!userId) return;
  const key = String(userId).trim();
  profileStore.delete(key);
  profileStore.delete(key.toLowerCase());
}

export function clearProfileCache(): void {
  profileStore.clear();
}
