import { isFounderAccount } from '../components/FounderBadge';
import { getCachedProfile, setCachedProfile } from './profileCache';
import { isDummyUsername } from './usernameUtils';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuidString(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  return UUID_REGEX.test(value.trim());
}

/**
 * Strips empty strings, raw URLs, and legacy dummy fallbacks (such as 'مستخدم إيفا' / 'مستخدم').
 */
export function cleanProfileText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (isDummyUsername(trimmed)) return '';
  return trimmed;
}

export function cleanHandleSlug(raw: unknown): string {
  const cleaned = cleanProfileText(raw);
  if (!cleaned) return '';
  return cleaned.replace(/^@+/, '').trim();
}

export function extractAuthorId(item: any): string {
  if (!item || typeof item !== 'object') return '';
  const raw =
    item.user_id ||
    item.author_id ||
    item.creator_id ||
    item.authorId ||
    item.userId ||
    item.profiles?.id ||
    item.users?.id ||
    item.user?.id ||
    item.author?.id ||
    '';
  const normalized = String(raw || '').trim();
  if (!normalized || normalized === 'undefined' || normalized === 'null') return '';
  return normalized;
}

/**
 * Deduplicates and normalizes a raw list of user IDs into trimmed strings,
 * removing null/undefined/empty/placeholder values.
 */
export function normalizeUniqueIds(rawIds: Array<unknown>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of rawIds) {
    if (raw === null || raw === undefined) continue;
    const id = String(raw).trim();
    if (!id || id === 'undefined' || id === 'null') continue;
    if (!seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }
  return result;
}

/**
 * Merges a `public.profiles` row (authoritative) with an `eva_users` row (supplementary)
 * while preserving every identity, avatar, privacy, and founder field.
 */
export function mergeProfileRows(primary?: any | null, secondary?: any | null): any | null {
  if (!primary && !secondary) return null;
  const p = primary || {};
  const s = secondary || {};

  const id = String(p.id || s.id || '').trim();
  if (!id) return null;

  const username =
    cleanHandleSlug(p.username) ||
    cleanHandleSlug(s.username) ||
    cleanHandleSlug(p.handle) ||
    cleanHandleSlug(s.handle) ||
    '';

  const displayName =
    cleanProfileText(p.display_name) ||
    cleanProfileText(p.name) ||
    cleanProfileText(p.full_name) ||
    cleanProfileText(s.display_name) ||
    cleanProfileText(s.name) ||
    cleanProfileText(s.full_name) ||
    username;

  const handle =
    cleanHandleSlug(p.handle) ||
    cleanHandleSlug(s.handle) ||
    username;

  const avatarUrl = String(
    p.avatar_url || p.avatar || s.avatar_url || s.avatar || ''
  ).trim();

  const role =
    p.role === 'founder' || s.role === 'founder'
      ? 'founder'
      : p.role || s.role || 'user';

  const badge = p.badge || s.badge || undefined;
  const isFounder = Boolean(
    p.is_founder ||
      s.is_founder ||
      role === 'founder' ||
      badge === 'founder' ||
      isFounderAccount({
        id,
        email: p.email || s.email,
        username,
        handle,
        role,
        badge,
      })
  );

  const isPrivate =
    typeof p.is_private === 'boolean'
      ? p.is_private
      : typeof s.is_private === 'boolean'
      ? s.is_private
      : false;

  const hasPoints =
    p.points !== undefined && p.points !== null && !Number.isNaN(Number(p.points));
  const hasXp =
    p.xp !== undefined && p.xp !== null && !Number.isNaN(Number(p.xp));
  const sPoints =
    s.points !== undefined && s.points !== null && !Number.isNaN(Number(s.points));
  const sXp =
    s.xp !== undefined && s.xp !== null && !Number.isNaN(Number(s.xp));

  const points = hasPoints
    ? Number(p.points)
    : sPoints
    ? Number(s.points)
    : hasXp
    ? Number(p.xp)
    : sXp
    ? Number(s.xp)
    : undefined;

  const level =
    p.level !== undefined && p.level !== null && Number.isFinite(Number(p.level))
      ? Number(p.level)
      : s.level !== undefined && s.level !== null && Number.isFinite(Number(s.level))
      ? Number(s.level)
      : undefined;

  return {
    ...s,
    ...p,
    id,
    username: username || p.username || s.username || '',
    display_name: displayName || undefined,
    full_name: cleanProfileText(p.full_name) || cleanProfileText(s.full_name) || displayName || undefined,
    name: cleanProfileText(p.name) || cleanProfileText(s.name) || displayName || undefined,
    handle: handle ? `@${handle.replace(/\s+/g, '_')}` : undefined,
    avatar_url: avatarUrl,
    avatar: avatarUrl,
    email: p.email || s.email || undefined,
    bio: p.bio ?? s.bio ?? '',
    role,
    badge,
    is_founder: isFounder,
    is_private: isPrivate,
    ...(points !== undefined ? { points, xp: points } : {}),
    ...(level !== undefined ? { level } : {}),
  };
}

function storeProfileInMapAndCache(map: Map<string, any>, merged: any): void {
  if (!merged?.id) return;
  const exactId = String(merged.id).trim();
  const lowerId = exactId.toLowerCase();
  map.set(exactId, merged);
  if (lowerId !== exactId) {
    map.set(lowerId, merged);
  }

  setCachedProfile(exactId, {
    username: merged.username || merged.display_name || 'مستخدم',
    display_name: merged.display_name,
    full_name: merged.full_name,
    name: merged.name,
    handle: merged.handle,
    avatar: merged.avatar_url || merged.avatar || '',
    avatar_url: merged.avatar_url || merged.avatar || '',
    email: merged.email,
    bio: merged.bio,
    role: merged.role,
    badge: merged.badge,
    is_founder: Boolean(merged.is_founder),
    is_private: Boolean(merged.is_private),
    ...(typeof merged.level === 'number' ? { level: merged.level } : {}),
    ...(typeof merged.points === 'number' ? { points: merged.points, xp: merged.points } : {}),
  });
}

/**
 * Bulletproof batch fetcher for `public.profiles` (and supplementary `eva_users`).
 * - Always queries `.select('*')` so missing optional columns NEVER cause PostgREST 400 failures.
 * - Normalizes every key as `String(id).trim()` (and lowercase alias).
 * - If `.in('id', ...)` ever errors, logs clearly with `console.error` and falls back to individual
 *   `.eq('id', id).maybeSingle()` calls via `Promise.allSettled` so one bad ID never breaks others.
 */
export async function fetchProfilesByIds(
  supabase: any,
  rawIds: Array<unknown>
): Promise<Map<string, any>> {
  const profilesById = new Map<string, any>();
  if (!supabase) return profilesById;

  const uniqueIds = normalizeUniqueIds(rawIds);
  if (uniqueIds.length === 0) return profilesById;

  const uuidIds = uniqueIds.filter(isUuidString);
  const nonUuidIds = uniqueIds.filter((id) => !isUuidString(id));

  const profilesRows = new Map<string, any>();
  const evaUsersRows = new Map<string, any>();

  const queryBatchWithFallback = async (
    table: 'profiles' | 'eva_users',
    idsToQuery: string[],
    targetMap: Map<string, any>
  ) => {
    if (idsToQuery.length === 0) return;

    try {
      const { data, error } = await supabase
        .from(table)
        .select('*')
        .in('id', idsToQuery);

      if (!error && Array.isArray(data)) {
        data.forEach((row: any) => {
          if (row?.id) {
            targetMap.set(String(row.id).trim(), row);
          }
        });
        return;
      }

      if (error) {
        console.error(`[fetchProfilesByIds] ${table}.in(id) error:`, error.message || error, {
          count: idsToQuery.length,
        });
      }
    } catch (err: any) {
      console.error(`[fetchProfilesByIds] ${table}.in(id) exception:`, err?.message || err);
    }

    // Individual fallback via Promise.allSettled so one bad ID NEVER breaks other accounts
    const individualResults = await Promise.allSettled(
      idsToQuery.map((id) =>
        supabase.from(table).select('*').eq('id', id).maybeSingle()
      )
    );

    individualResults.forEach((res, idx) => {
      if (res.status === 'fulfilled') {
        const val = res.value;
        if (val?.error) {
          console.error(
            `[fetchProfilesByIds] ${table}.eq(id=${idsToQuery[idx]}) error:`,
            val.error.message || val.error
          );
        } else if (val?.data?.id) {
          targetMap.set(String(val.data.id).trim(), val.data);
        }
      }
    });
  };

  await Promise.allSettled([
    // Query `profiles` safely: UUIDs in batch (prevents Postgres UUID cast 400 on mixed IDs)
    queryBatchWithFallback('profiles', uuidIds, profilesRows),
    // Also attempt non-UUID IDs individually only if `profiles.id` accepts text in custom schemas
    nonUuidIds.length > 0 && uuidIds.length === 0
      ? queryBatchWithFallback('profiles', nonUuidIds, profilesRows)
      : Promise.resolve(),
    // Query `eva_users` safely across all IDs
    queryBatchWithFallback('eva_users', uniqueIds, evaUsersRows),
  ]);

  const allFoundIds = new Set<string>([
    ...Array.from(profilesRows.keys()),
    ...Array.from(evaUsersRows.keys()),
  ]);

  allFoundIds.forEach((id) => {
    const merged = mergeProfileRows(profilesRows.get(id), evaUsersRows.get(id));
    if (merged) {
      storeProfileInMapAndCache(profilesById, merged);
    }
  });

  return profilesById;
}

/**
 * Fetches a single live user profile row via `profiles.select('*').eq('id', authorId).maybeSingle()`
 * plus `eva_users.select('*').eq('id', authorId).maybeSingle()`, with safe username fallback.
 */
export async function fetchSingleProfileById(
  supabase: any,
  rawAuthorId: string
): Promise<any | null> {
  if (!supabase || !rawAuthorId) return null;
  const authorId = String(rawAuthorId).trim();
  if (!authorId || authorId === 'undefined' || authorId === 'null') return null;

  let profRow: any = null;
  let evaRow: any = null;

  const isUuid = isUuidString(authorId);

  const [profRes, evaRes] = await Promise.allSettled([
    isUuid
      ? supabase.from('profiles').select('*').eq('id', authorId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase.from('eva_users').select('*').eq('id', authorId).maybeSingle(),
  ]);

  if (profRes.status === 'fulfilled') {
    if (profRes.value?.error) {
      console.error('[fetchSingleProfileById] profiles.eq(id) error:', profRes.value.error.message || profRes.value.error);
    } else if (profRes.value?.data) {
      profRow = profRes.value.data;
    }
  }

  if (evaRes.status === 'fulfilled') {
    if (evaRes.value?.error) {
      console.error('[fetchSingleProfileById] eva_users.eq(id) error:', evaRes.value.error.message || evaRes.value.error);
    } else if (evaRes.value?.data) {
      evaRow = evaRes.value.data;
    }
  }

  // Fallback by username/handle if ID wasn't a UUID or matched nothing
  if (!profRow && !evaRow) {
    const cleanName = authorId.replace(/^@+/, '').trim();
    if (cleanName && !/[(),"]/.test(cleanName)) {
      const [profByName, evaByName] = await Promise.allSettled([
        supabase.from('profiles').select('*').ilike('username', cleanName).maybeSingle(),
        supabase.from('eva_users').select('*').or(`username.ilike.${cleanName},handle.ilike.@${cleanName}`).maybeSingle(),
      ]);

      if (profByName.status === 'fulfilled' && !profByName.value?.error && profByName.value?.data) {
        profRow = profByName.value.data;
      }
      if (evaByName.status === 'fulfilled' && !evaByName.value?.error && evaByName.value?.data) {
        evaRow = evaByName.value.data;
      }
    }
  }

  const merged = mergeProfileRows(profRow, evaRow);
  if (merged) {
    const tempMap = new Map<string, any>();
    storeProfileInMapAndCache(tempMap, merged);
  }
  return merged;
}

export interface ResolvedProfileMeta {
  authorId: string;
  isMe: boolean;
  displayName: string;
  username: string;
  handle: string;
  avatar: string;
  isFounder: boolean;
  email: string;
  profile: any | null;
}

function lookupFromProfilesMap(
  profilesMap: Map<string, any> | Record<string, any> | null | undefined,
  authorId: string
): any | null {
  if (!profilesMap || !authorId) return null;
  const trimmed = authorId.trim();
  const lower = trimmed.toLowerCase();

  if (profilesMap instanceof Map) {
    return profilesMap.get(trimmed) || profilesMap.get(lower) || null;
  }
  return profilesMap[trimmed] || profilesMap[lower] || null;
}

/**
 * Unified Author Resolver for ALL users (both own account and other accounts across devices).
 * Resolves Display Name, @username handle, real Avatar URL, and Founder status strictly from
 * the author's resolved profile (never leaking currentUser's identity onto other authors).
 */
export function resolveProfileMeta(
  rawAuthorId: unknown,
  profilesMap?: Map<string, any> | Record<string, any> | null,
  item?: any,
  currentUser?: any,
  sessionUser?: any
): ResolvedProfileMeta {
  const authorId =
    String(rawAuthorId || '').trim() ||
    extractAuthorId(item);

  const activeSessionId = String(sessionUser?.id || currentUser?.id || '').trim();
  const isMe = Boolean(
    authorId &&
      activeSessionId &&
      authorId.toLowerCase() === activeSessionId.toLowerCase()
  );

  const mapProfile = lookupFromProfilesMap(profilesMap, authorId);
  const cachedProfile = authorId ? getCachedProfile(authorId) : null;
  const profile =
    mapProfile ||
    cachedProfile ||
    (isMe ? currentUser : null);

  const effectiveProfile = isMe
    ? mergeProfileRows(currentUser, profile) || currentUser || profile
    : profile;

  const displayName =
    cleanProfileText(effectiveProfile?.full_name) ||
    cleanProfileText(effectiveProfile?.display_name) ||
    cleanProfileText(effectiveProfile?.name) ||
    cleanProfileText(effectiveProfile?.username) ||
    cleanProfileText(item?.profiles?.full_name) ||
    cleanProfileText(item?.profiles?.display_name) ||
    cleanProfileText(item?.profiles?.name) ||
    cleanProfileText(item?.profiles?.username) ||
    cleanProfileText(item?.users?.display_name) ||
    cleanProfileText(item?.users?.name) ||
    cleanProfileText(item?.users?.username) ||
    cleanProfileText(item?.user?.display_name) ||
    cleanProfileText(item?.user?.name) ||
    cleanProfileText(item?.user?.full_name) ||
    cleanProfileText(item?.user?.username) ||
    cleanProfileText(item?.author?.display_name) ||
    cleanProfileText(item?.author?.name) ||
    cleanProfileText(item?.author?.full_name) ||
    cleanProfileText(item?.author?.username) ||
    cleanProfileText(item?.author_name) ||
    cleanProfileText(item?.authorName) ||
    cleanProfileText(item?.user_name) ||
    cleanProfileText(item?.username) ||
    (isMe ? 'أنا' : 'مستخدم');

  const username =
    cleanHandleSlug(effectiveProfile?.username) ||
    cleanHandleSlug(effectiveProfile?.handle) ||
    cleanHandleSlug(item?.profiles?.username) ||
    cleanHandleSlug(item?.users?.username) ||
    cleanHandleSlug(item?.user?.username) ||
    cleanHandleSlug(item?.user?.handle) ||
    cleanHandleSlug(item?.author?.handle) ||
    cleanHandleSlug(item?.author?.username) ||
    cleanHandleSlug(item?.author_handle) ||
    cleanHandleSlug(item?.handle) ||
    cleanHandleSlug(item?.username) ||
    '';

  const handle = username ? `@${username.replace(/\s+/g, '_')}` : '';

  const avatar = String(
    (isMe ? currentUser?.avatar_url || currentUser?.avatar : '') ||
      effectiveProfile?.avatar_url ||
      effectiveProfile?.avatar ||
      item?.profiles?.avatar_url ||
      item?.profiles?.avatar ||
      item?.users?.avatar_url ||
      item?.users?.avatar ||
      item?.user?.avatar_url ||
      item?.user?.avatar ||
      item?.author?.avatar_url ||
      item?.author?.avatar ||
      item?.user_avatar ||
      item?.author_avatar ||
      item?.avatar_url ||
      item?.avatar ||
      ''
  ).trim();

  const email = String(
    (isMe ? currentUser?.email || sessionUser?.email : '') ||
      effectiveProfile?.email ||
      item?.profiles?.email ||
      item?.users?.email ||
      item?.user?.email ||
      item?.author?.email ||
      item?.author_email ||
      item?.user_email ||
      ''
  ).trim();

  // Strictly determine Founder status from the AUTHOR'S own resolved profile/item (NEVER from currentUser when !isMe)
  const isFounder = Boolean(
    effectiveProfile?.is_founder ||
      effectiveProfile?.role === 'founder' ||
      effectiveProfile?.badge === 'founder' ||
      item?.is_founder ||
      item?.author?.is_founder ||
      item?.author?.role === 'founder' ||
      item?.author?.badge === 'founder' ||
      item?.user?.is_founder ||
      item?.user?.role === 'founder' ||
      item?.user?.badge === 'founder' ||
      item?.profiles?.is_founder ||
      item?.profiles?.role === 'founder' ||
      item?.profiles?.badge === 'founder' ||
      isFounderAccount({
        email,
        username,
        handle,
        role: effectiveProfile?.role || item?.author?.role || item?.user?.role,
        badge: effectiveProfile?.badge || item?.author?.badge || item?.user?.badge,
        is_founder: effectiveProfile?.is_founder,
      })
  );

  return {
    authorId,
    isMe,
    displayName: displayName.replace(/^@+/, '').trim() || (isMe ? 'أنا' : 'مستخدم'),
    username,
    handle,
    avatar,
    isFounder,
    email,
    profile: effectiveProfile || null,
  };
}
