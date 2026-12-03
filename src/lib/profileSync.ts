import { EvaUser } from '../types';
import { getStoredSessionUser, saveStoredSessionUser, isValidUuid } from './supabase';
import { normalizeUser, sanitizeAvatarUrl } from './normalize';
import { getLevelInfo } from './feedAlgorithm';
import { stripBase64Url } from '../services/cloudinaryService';
import { markWelcomeIntroPendingForNewUser } from './welcomeIntro';
import { FOUNDER_EMAIL } from '../components/FounderBadge';

export interface EnsureProfileResult {
  status: 'existing' | 'created' | 'error';
  user: EvaUser | null;
  profileRow?: Record<string, any> | null;
  error?: any;
}

const DEFAULT_BIO = 'عضو في مجتمع вιѕнσ ✦';

function isNonEmptyString(val: unknown): val is string {
  return typeof val === 'string' && val.trim().length > 0;
}

function cleanSlug(raw: string): string {
  return (
    raw
      .replace(/^@+/, '')
      .replace(/[^a-zA-Z0-9._]/g, '')
      .toLowerCase()
      .trim() || 'member'
  );
}

function mergeStatsPreservingRealCounts(
  prevStats?: EvaUser['stats'] | null,
  dbRow?: Record<string, any> | null,
  secondaryRow?: Record<string, any> | null
): EvaUser['stats'] {
  const prev = prevStats || {
    postsCount: 0,
    commentsCount: 0,
    followersCount: 0,
    followingCount: 0,
    likesReceived: 0,
  };

  const pickCount = (
    prevVal: number | undefined,
    ...candidates: Array<unknown>
  ): number => {
    for (const c of candidates) {
      if (typeof c === 'number' && Number.isFinite(c) && c > 0) {
        return c;
      }
    }
    return typeof prevVal === 'number' && Number.isFinite(prevVal) && prevVal > 0 ? prevVal : 0;
  };

  return {
    postsCount: pickCount(
      prev.postsCount,
      dbRow?.posts_count,
      dbRow?.stats?.postsCount,
      secondaryRow?.posts_count,
      secondaryRow?.stats?.postsCount
    ),
    commentsCount: pickCount(
      prev.commentsCount,
      dbRow?.comments_count,
      dbRow?.stats?.commentsCount,
      secondaryRow?.comments_count,
      secondaryRow?.stats?.commentsCount
    ),
    followersCount: pickCount(
      prev.followersCount,
      dbRow?.followers_count,
      dbRow?.stats?.followersCount,
      secondaryRow?.followers_count,
      secondaryRow?.stats?.followersCount
    ),
    followingCount: pickCount(
      prev.followingCount,
      dbRow?.following_count,
      dbRow?.stats?.followingCount,
      secondaryRow?.following_count,
      secondaryRow?.stats?.followingCount
    ),
    likesReceived: pickCount(
      prev.likesReceived,
      dbRow?.likes_count,
      dbRow?.stats?.likesReceived,
      secondaryRow?.likes_count,
      secondaryRow?.stats?.likesReceived
    ),
  };
}

/**
 * Builds the authoritative EvaUser object strictly treating `profiles` (`profileRow`)
 * as the Single Source of Truth for identity fields (username, full_name, avatar_url, bio, is_private).
 *
 * Secondary fields (role, xp, points, level, ban state, email) may be supplemented from `eva_users`
 * without ever overwriting `profiles` identity fields or resetting live counters to 0.
 */
export function buildAuthoritativeUserFromProfile(
  profileRow: Record<string, any>,
  secondaryEvaRow: Record<string, any> | null,
  previousUser: EvaUser | null,
  authEmail?: string | null
): EvaUser {
  const uid = String(profileRow.id || previousUser?.id || '').trim();
  const prevSame = previousUser && String(previousUser.id) === uid ? previousUser : null;

  // Identity fields strictly from `profiles` (Single Source of Truth)
  const rawProfileUsername = isNonEmptyString(profileRow.username) ? profileRow.username.trim() : '';
  const rawProfileFullName =
    (isNonEmptyString(profileRow.full_name) && profileRow.full_name.trim()) ||
    (isNonEmptyString(profileRow.display_name) && profileRow.display_name.trim()) ||
    (isNonEmptyString(profileRow.name) && profileRow.name.trim()) ||
    '';

  const resolvedHandleSlug = cleanSlug(
    rawProfileUsername ||
      (prevSame?.handle ? prevSame.handle.replace(/^@+/, '') : '') ||
      'member'
  );

  const resolvedUsername =
    rawProfileUsername ||
    rawProfileFullName ||
    prevSame?.username ||
    resolvedHandleSlug;

  const resolvedFullName =
    rawProfileFullName ||
    (prevSame && isNonEmptyString((prevSame as any).full_name) ? String((prevSame as any).full_name).trim() : '') ||
    (prevSame && isNonEmptyString((prevSame as any).display_name) ? String((prevSame as any).display_name).trim() : '') ||
    resolvedUsername;

  // Avatar strictly from `profiles.avatar_url` when present; preserve previous valid avatar only if profiles column is undefined
  const profileAvatar = sanitizeAvatarUrl(profileRow.avatar_url);
  const resolvedAvatar =
    profileRow.avatar_url !== undefined
      ? profileAvatar
      : sanitizeAvatarUrl(prevSame?.avatar_url || prevSame?.avatar || secondaryEvaRow?.avatar_url || secondaryEvaRow?.avatar);

  // Bio strictly from `profiles.bio` when column exists on profileRow
  const resolvedBio =
    profileRow.bio !== undefined && profileRow.bio !== null
      ? String(profileRow.bio)
      : isNonEmptyString(secondaryEvaRow?.bio)
      ? String(secondaryEvaRow?.bio)
      : prevSame?.bio || DEFAULT_BIO;

  // Non-identity secondary metadata (points, level, role, ban status, email)
  const profilePoints = Number(profileRow.points ?? profileRow.xp ?? NaN);
  const evaPoints = Number(secondaryEvaRow?.points ?? secondaryEvaRow?.xp ?? NaN);
  const prevPoints = Number((prevSame as any)?.points ?? prevSame?.xp ?? 0);
  const validPointCandidates = [profilePoints, evaPoints].filter((n) => Number.isFinite(n) && n >= 0);
  const resolvedXp =
    validPointCandidates.length > 0 ? Math.max(...validPointCandidates) : Math.max(0, prevPoints || 0);

  const rawLevel =
    typeof profileRow.level === 'number'
      ? profileRow.level
      : typeof secondaryEvaRow?.level === 'number'
      ? secondaryEvaRow.level
      : getLevelInfo(resolvedXp).level;

  const resolvedEmail =
    (isNonEmptyString(profileRow.email) && profileRow.email.trim().toLowerCase()) ||
    (isNonEmptyString(secondaryEvaRow?.email) && secondaryEvaRow.email.trim().toLowerCase()) ||
    (isNonEmptyString(authEmail) && authEmail.trim().toLowerCase()) ||
    prevSame?.email ||
    '';

  const resolvedIsPrivate = Boolean(
    profileRow.is_private ?? secondaryEvaRow?.is_private ?? prevSame?.is_private ?? false
  );

  const resolvedShowOnline =
    profileRow.show_online_status !== undefined && profileRow.show_online_status !== null
      ? Boolean(profileRow.show_online_status)
      : secondaryEvaRow?.show_online_status !== undefined && secondaryEvaRow?.show_online_status !== null
      ? Boolean(secondaryEvaRow.show_online_status)
      : prevSame?.show_online_status ?? true;

  const combinedIsBanned = Boolean(
    profileRow.is_banned ||
      secondaryEvaRow?.is_banned ||
      profileRow.status === 'banned' ||
      secondaryEvaRow?.status === 'banned'
  );

  const normalizedSecondary = secondaryEvaRow ? normalizeUser(secondaryEvaRow) : null;

  const mergedUser: EvaUser = {
    ...(prevSame || {}),
    ...(normalizedSecondary || {}),
    id: uid,
    username: resolvedUsername,
    display_name: resolvedFullName,
    full_name: resolvedFullName,
    name: resolvedFullName,
    handle: `@${resolvedHandleSlug}`,
    email: resolvedEmail,
    avatar: resolvedAvatar,
    avatar_url: resolvedAvatar,
    bio: resolvedBio,
    xp: resolvedXp,
    points: resolvedXp,
    level: rawLevel,
    role: (profileRow.role || normalizedSecondary?.role || prevSame?.role || 'user') as EvaUser['role'],
    status: combinedIsBanned
      ? 'banned'
      : profileRow.status || normalizedSecondary?.status || prevSame?.status || 'active',
    is_banned: combinedIsBanned,
    isVerified: Boolean(profileRow.is_verified ?? normalizedSecondary?.isVerified ?? prevSame?.isVerified ?? false),
    isVip: Boolean(profileRow.is_vip ?? normalizedSecondary?.isVip ?? prevSame?.isVip ?? false),
    is_private: resolvedIsPrivate,
    show_online_status: resolvedShowOnline,
    media_violations_count: Number(
      profileRow.media_violations_count ?? prevSame?.media_violations_count ?? 0
    ),
    is_safety_flagged: Boolean(
      profileRow.is_safety_flagged ?? prevSame?.is_safety_flagged ?? false
    ),
    safety_flagged_at:
      profileRow.safety_flagged_at ?? prevSame?.safety_flagged_at ?? null,
    createdAt:
      profileRow.created_at ||
      normalizedSecondary?.createdAt ||
      prevSame?.createdAt ||
      new Date().toISOString(),
    lastActiveAt:
      profileRow.last_seen ||
      prevSame?.lastActiveAt ||
      new Date().toISOString(),
    stats: mergeStatsPreservingRealCounts(prevSame?.stats, profileRow, secondaryEvaRow),
    badges:
      Array.isArray(normalizedSecondary?.badges) && normalizedSecondary!.badges.length > 0
        ? normalizedSecondary!.badges
        : prevSame?.badges || ['عضو موثق'],
    ...(profileRow.character_url !== undefined
      ? { character_url: profileRow.character_url || null }
      : (prevSame as any)?.character_url !== undefined
      ? { character_url: (prevSame as any).character_url }
      : {}),
    ...(profileRow.character_config !== undefined
      ? { character_config: profileRow.character_config || null }
      : (prevSame as any)?.character_config !== undefined
      ? { character_config: (prevSame as any).character_config }
      : {}),
  } as EvaUser;

  return mergedUser;
}

function extractMissingColumnName(error: any): string | null {
  const msg = String(error?.message || error?.details || '');
  const m1 = msg.match(/Could not find the ['"]([^'"]+)['"] column/i);
  if (m1?.[1]) return m1[1];
  const m2 = msg.match(/column\s+["']?([a-zA-Z0-9_]+)["']?\s+of\s+relation/i);
  if (m2?.[1]) return m2[1];
  const m3 = msg.match(/column\s+["']?([a-zA-Z0-9_.]+)["']?\s+does not exist/i);
  if (m3?.[1]) return m3[1].split('.').pop() || null;
  return null;
}

/**
 * Safely inserts a profile row ONLY if it does not already exist in `public.profiles`.
 * Rejects non-UUID legacy IDs, checks `public.profiles` by `id` first, and uses
 * `{ onConflict: 'id', ignoreDuplicates: true }` so an existing row's
 * username, full_name, avatar_url, bio, or role is NEVER overwritten.
 */
export async function ensureProfileRowIfMissing(
  client: any,
  payload: {
    id: string;
    username: string;
    full_name?: string | null;
    avatar_url?: string | null;
    bio?: string | null;
    email?: string | null;
    role?: string | null;
  }
): Promise<{ ok: boolean; error?: any }> {
  if (!client || !payload?.id) return { ok: false };
  const uid = String(payload.id).trim();
  if (!uid || !isValidUuid(uid)) return { ok: false };

  // Strict read-before-write protection: if a row already exists for `user.id`, exit untouched
  try {
    const { data: existingRow, error: checkError } = await client
      .from('profiles')
      .select('id')
      .eq('id', uid)
      .maybeSingle();
    if (checkError) {
      return { ok: false, error: checkError };
    }
    if (existingRow) {
      return { ok: true };
    }
  } catch (err) {
    return { ok: false, error: err };
  }

  const candidate: Record<string, any> = {
    id: uid,
    username: String(payload.username || 'member').trim() || 'member',
    avatar_url: stripBase64Url(payload.avatar_url || '') || null,
  };
  if (isNonEmptyString(payload.full_name)) {
    candidate.full_name = payload.full_name.trim();
  }
  if (isNonEmptyString(payload.bio)) {
    candidate.bio = payload.bio.trim();
  }
  if (isNonEmptyString(payload.email)) {
    candidate.email = payload.email.trim().toLowerCase();
  }
  if (isNonEmptyString(payload.role)) {
    candidate.role = payload.role.trim().toLowerCase();
  }

  const mutable = { ...candidate };
  for (let attempt = 0; attempt < 5; attempt++) {
    const { error } = await client
      .from('profiles')
      .upsert(mutable, { onConflict: 'id', ignoreDuplicates: true });

    if (!error) return { ok: true };

    const code = String(error?.code || '');
    if (code === 'PGRST204' || code === '42703' || /column/i.test(String(error?.message || ''))) {
      const missingCol = extractMissingColumnName(error);
      if (missingCol && missingCol !== 'id' && missingCol !== 'username' && missingCol in mutable) {
        delete mutable[missingCol];
        continue;
      }
      // Fallback strictly to minimal schema-verified columns, still with ignoreDuplicates: true
      const minimalRes = await client
        .from('profiles')
        .upsert(
          {
            id: uid,
            username: mutable.username,
            avatar_url: mutable.avatar_url ?? null,
          },
          { onConflict: 'id', ignoreDuplicates: true }
        );
      return { ok: !minimalRes.error, error: minimalRes.error };
    }

    return { ok: false, error };
  }

  return { ok: false };
}

/**
 * Persists explicit user-initiated profile edits to `public.profiles` (full_name, username, bio, avatar_url)
 * while gracefully stripping any column that does not exist in the current database schema.
 */
export async function saveProfileToPublicProfiles(
  client: any,
  payload: {
    id: string;
    username?: string | null;
    full_name?: string | null;
    avatar_url?: string | null;
    bio?: string | null;
    email?: string | null;
  }
): Promise<{ ok: boolean; error?: any }> {
  if (!client || !payload?.id) return { ok: false };
  const uid = String(payload.id).trim();
  if (!uid) return { ok: false };

  const record: Record<string, any> = { id: uid };
  if (payload.username !== undefined && isNonEmptyString(payload.username)) {
    record.username = payload.username.trim();
  }
  if (payload.full_name !== undefined && isNonEmptyString(payload.full_name)) {
    record.full_name = payload.full_name.trim();
  }
  if (payload.bio !== undefined && payload.bio !== null) {
    record.bio = String(payload.bio);
  }
  if (payload.avatar_url !== undefined) {
    record.avatar_url = stripBase64Url(payload.avatar_url || '') || null;
  }
  if (payload.email !== undefined && isNonEmptyString(payload.email)) {
    record.email = payload.email.trim().toLowerCase();
  }

  const mutable = { ...record };
  for (let attempt = 0; attempt < 6; attempt++) {
    const { error } = await client
      .from('profiles')
      .upsert(mutable, { onConflict: 'id' });

    if (!error) return { ok: true };

    const code = String(error?.code || '');
    if (code === 'PGRST204' || code === '42703' || /column/i.test(String(error?.message || ''))) {
      const missingCol = extractMissingColumnName(error);
      if (missingCol && missingCol !== 'id' && missingCol in mutable) {
        delete mutable[missingCol];
        continue;
      }
      const minimalRecord: Record<string, any> = { id: uid };
      if (mutable.username) minimalRecord.username = mutable.username;
      if ('avatar_url' in mutable) minimalRecord.avatar_url = mutable.avatar_url;
      const minimalRes = await client
        .from('profiles')
        .upsert(minimalRecord, { onConflict: 'id' });
      return { ok: !minimalRes.error, error: minimalRes.error };
    }

    return { ok: false, error };
  }

  return { ok: false };
}

/**
 * Overwrites stale Google/OAuth user_metadata inside Supabase Auth (`supabase.auth.updateUser`)
 * whenever the user edits their profile or avatar so Google's old name/photo never resurface.
 */
export async function syncAuthSessionMetadata(
  client: any,
  fields: {
    full_name?: string | null;
    username?: string | null;
    avatar_url?: string | null;
  }
): Promise<void> {
  if (!client?.auth?.updateUser) return;
  try {
    const { data: sessionData } = await client.auth.getSession();
    if (!sessionData?.session?.user) return;

    const cleanFullName = isNonEmptyString(fields.full_name) ? fields.full_name.trim() : undefined;
    const cleanUsername = isNonEmptyString(fields.username)
      ? fields.username.trim().replace(/^@+/, '')
      : undefined;
    const hasAvatarField = fields.avatar_url !== undefined;
    const cleanAvatar = hasAvatarField
      ? stripBase64Url(fields.avatar_url || '') || null
      : undefined;

    const dataPayload: Record<string, any> = {};
    if (cleanFullName !== undefined) {
      dataPayload.full_name = cleanFullName;
      dataPayload.name = cleanFullName;
      dataPayload.display_name = cleanFullName;
    }
    if (cleanUsername !== undefined) {
      dataPayload.username = cleanUsername;
    }
    if (hasAvatarField) {
      dataPayload.avatar_url = cleanAvatar;
      dataPayload.picture = cleanAvatar;
    }

    if (Object.keys(dataPayload).length === 0) return;
    const { error } = await client.auth.updateUser({ data: dataPayload });
    if (error) {
      console.warn('[profileSync] supabase.auth.updateUser metadata sync note:', error.message);
    }
  } catch (err) {
    console.warn('[profileSync] Non-blocking auth metadata sync note:', err);
  }
}

/**
 * Single Source of Truth profile initializer & synchronizer (`ensureProfile` / `syncUserProfile`).
 *
 * Rules enforced:
 * 1. Always checks `profiles` FIRST via `select('*').eq('id', user.id).maybeSingle()`.
 * 2. If a row ALREADY exists in `profiles`, returns it AS-IS without modifying any field
 *    from email or `session.user.user_metadata`.
 * 3. Email and `user_metadata` are used ONCE ONLY when creating a brand-new `profiles` row
 *    (confirmed `!selectError && !existingProfile`), using `ignoreDuplicates: true`.
 * 4. If `select` fails due to a network/transient error, returns `status: 'error'` with the
 *    last known valid profile (from state or user-scoped localStorage cache) — NEVER builds
 *    or overwrites state with an `email.split('@')[0]` fallback!
 */
export async function ensureProfile(
  client: any,
  authUser: { id: string; email?: string | null; created_at?: string; user_metadata?: Record<string, any> },
  existingValidUser?: EvaUser | null
): Promise<EnsureProfileResult> {
  const uid = String(authUser?.id || '').trim();
  if (!uid) {
    return { status: 'error', user: null, error: new Error('Missing user ID') };
  }

  const cachedSameUser = getStoredSessionUser(uid);
  const lastValidUser =
    existingValidUser && String(existingValidUser.id) === uid
      ? existingValidUser
      : cachedSameUser && String(cachedSameUser.id) === uid
      ? cachedSameUser
      : null;

  if (!client) {
    return { status: 'error', user: lastValidUser, error: new Error('Supabase client unavailable') };
  }

  try {
    // 1. Check `profiles` FIRST — Single Source of Truth
    const { data: existingProfile, error: selectError } = await client
      .from('profiles')
      .select('*')
      .eq('id', uid)
      .maybeSingle();

    if (selectError) {
      console.warn('[profileSync] Temporary error fetching profiles row (preserving last valid profile):', selectError);
      return {
        status: 'error',
        user: lastValidUser,
        error: selectError,
      };
    }

    // Fetch secondary non-identity metadata from `eva_users` (best-effort, never overrides `profiles`)
    const fetchSecondaryEvaRow = async (): Promise<Record<string, any> | null> => {
      try {
        const { data } = await client
          .from('eva_users')
          .select('*')
          .eq('id', uid)
          .maybeSingle();
        return data || null;
      } catch {
        return null;
      }
    };

    // 2. Row ALREADY exists in `profiles` -> return AS-IS! NEVER overwrite with email/metadata!
    if (existingProfile) {
      const secondaryEvaRow = await fetchSecondaryEvaRow();
      const resolvedUser = buildAuthoritativeUserFromProfile(
        existingProfile,
        secondaryEvaRow,
        lastValidUser,
        authUser.email
      );
      saveStoredSessionUser(resolvedUser);
      return {
        status: 'existing',
        user: resolvedUser,
        profileRow: existingProfile,
      };
    }

    // 3. Confirmed NO row in `profiles` (first-time account setup ONLY) -> create once from metadata/email
    const meta = authUser.user_metadata || {};
    const emailStr = String(authUser.email || '').trim().toLowerCase();
    const emailLocalPart = cleanSlug(emailStr.split('@')[0] || 'member');
    const rawMetaHandle = isNonEmptyString(meta.username || meta.handle)
      ? cleanSlug(String(meta.username || meta.handle))
      : '';
    const initialUsername = rawMetaHandle || emailLocalPart;
    const initialFullName =
      (isNonEmptyString(meta.full_name) && meta.full_name.trim()) ||
      (isNonEmptyString(meta.name) && meta.name.trim()) ||
      (isNonEmptyString(meta.display_name) && meta.display_name.trim()) ||
      initialUsername;
    const rawMetaAvatar = meta.avatar_url || meta.picture || null;
    const initialAvatar =
      typeof rawMetaAvatar === 'string' && /^https?:\/\//i.test(rawMetaAvatar.trim())
        ? rawMetaAvatar.trim()
        : null;

    if (isValidUuid(uid)) {
      const insertRes = await ensureProfileRowIfMissing(client, {
        id: uid,
        username: initialUsername,
        full_name: initialFullName,
        avatar_url: initialAvatar,
        bio: DEFAULT_BIO,
        email: emailStr || null,
        role: emailStr === FOUNDER_EMAIL ? 'founder' : 'user',
      });

      if (!insertRes.ok && insertRes.error) {
        console.warn('[profileSync] Initial profiles insert note:', insertRes.error);
      }

      // Re-fetch authoritative row from `profiles` (in case a DB trigger or concurrent tab inserted first)
      const { data: createdOrConcurrentRow, error: reselectError } = await client
        .from('profiles')
        .select('*')
        .eq('id', uid)
        .maybeSingle();

      if (!reselectError && createdOrConcurrentRow) {
        const secondaryEvaRow = await fetchSecondaryEvaRow();
        const resolvedUser = buildAuthoritativeUserFromProfile(
          createdOrConcurrentRow,
          secondaryEvaRow,
          lastValidUser,
          authUser.email
        );
        saveStoredSessionUser(resolvedUser);
        markWelcomeIntroPendingForNewUser(uid, authUser.user_metadata);
        return {
          status: 'created',
          user: resolvedUser,
          profileRow: createdOrConcurrentRow,
        };
      }
    }

    // If re-fetch failed temporarily after insert, still prefer any lastValidUser before initial record
    if (lastValidUser) {
      return { status: 'error', user: lastValidUser };
    }

    const newlyCreatedFallback = buildAuthoritativeUserFromProfile(
      {
        id: uid,
        username: initialUsername,
        full_name: initialFullName,
        avatar_url: initialAvatar,
        bio: DEFAULT_BIO,
        email: emailStr,
        created_at: authUser.created_at || new Date().toISOString(),
      },
      null,
      null,
      authUser.email
    );
    saveStoredSessionUser(newlyCreatedFallback);
    markWelcomeIntroPendingForNewUser(uid, authUser.user_metadata);
    return {
      status: 'created',
      user: newlyCreatedFallback,
      profileRow: null,
    };
  } catch (err) {
    console.warn('[profileSync] Network/runtime error in ensureProfile (preserving last valid profile):', err);
    return {
      status: 'error',
      user: lastValidUser,
      error: err,
    };
  }
}
