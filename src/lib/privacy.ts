import { pickAuthenticName } from './usernameUtils';
import { getAvatarOrDefault, sanitizeAvatarUrl } from './normalize';
import { isValidUuid } from './supabase';

export type FollowRelationStatus = 'none' | 'pending' | 'accepted';

export interface PendingFollowRequestItem {
  id?: string;
  followerId: string;
  username: string;
  displayName: string;
  handle: string;
  avatar: string;
  createdAt: string;
}

export interface PrivacyTargetProfile {
  id?: string | null;
  user_id?: string | null;
  author_id?: string | null;
  is_private?: boolean | null;
}

const normalizeId = (value?: string | null): string =>
  value ? String(value).trim().toLowerCase() : '';

/**
 * Shared visibility guard enforced across Profile, Home Feed, Reels, and Stories.
 * Returns true if:
 *  1. targetProfile is the current user (owner always sees own content), OR
 *  2. !targetProfile.is_private (public account), OR
 *  3. acceptedFollowingIdsSet contains targetProfile.id (accepted follower).
 */
export function canViewUserContent(
  targetProfile: PrivacyTargetProfile | null | undefined,
  currentUserId: string | null | undefined,
  acceptedFollowingIdsSet: Set<string> | string[] | null | undefined
): boolean {
  if (!targetProfile) return true;

  const targetId = normalizeId(
    targetProfile.id || targetProfile.user_id || targetProfile.author_id
  );
  const viewerId = normalizeId(currentUserId);

  if (targetId && viewerId && targetId === viewerId) {
    return true;
  }

  if (!targetProfile.is_private) {
    return true;
  }

  if (!targetId || !acceptedFollowingIdsSet) {
    return false;
  }

  if (acceptedFollowingIdsSet instanceof Set) {
    if (acceptedFollowingIdsSet.has(targetId)) return true;
    for (const id of acceptedFollowingIdsSet) {
      if (normalizeId(id) === targetId) return true;
    }
    return false;
  }

  if (Array.isArray(acceptedFollowingIdsSet)) {
    return acceptedFollowingIdsSet.some((id) => normalizeId(id) === targetId);
  }

  return false;
}

const isMissingColumnOrRelationError = (error: any): boolean => {
  const code = String(error?.code || '');
  const msg = String(error?.message || '').toLowerCase();
  return (
    code === '42703' ||
    code === '42P01' ||
    code === 'PGRST204' ||
    code === 'PGRST205' ||
    msg.includes('column') ||
    msg.includes('does not exist') ||
    msg.includes('schema cache')
  );
};

/**
 * Query exact follow relationship status ('none' | 'pending' | 'accepted')
 * prioritizing `public.follows` and falling back cleanly to `eva_follows`.
 */
export async function getFollowRelationship(
  client: any,
  followerId: string,
  followingId: string
): Promise<FollowRelationStatus> {
  if (!client || !followerId || !followingId || followerId === followingId) {
    return 'none';
  }

  try {
    const { data: stdRow, error: stdErr } = await client
      .from('follows')
      .select('id, status')
      .eq('follower_id', String(followerId))
      .eq('following_id', String(followingId))
      .maybeSingle();

    if (!stdErr && stdRow) {
      return stdRow.status === 'pending' ? 'pending' : 'accepted';
    }

    if (stdErr && isMissingColumnOrRelationError(stdErr)) {
      const { data: legacyStd } = await client
        .from('follows')
        .select('id')
        .eq('follower_id', String(followerId))
        .eq('following_id', String(followingId))
        .maybeSingle();
      if (legacyStd) return 'accepted';
    }
  } catch {}

  try {
    const { data: evaRow, error: evaErr } = await client
      .from('eva_follows')
      .select('id')
      .eq('follower_id', String(followerId))
      .eq('following_id', String(followingId))
      .maybeSingle();

    if (!evaErr && evaRow) {
      return 'accepted';
    }
  } catch {}

  return 'none';
}

/**
 * Create a follow or pending follow request depending on `isTargetPrivate`.
 * Private targets insert `status: 'pending'`; public targets insert `status: 'accepted'`.
 */
export async function createFollowRelationship(
  client: any,
  followerId: string,
  followingId: string,
  isTargetPrivate: boolean
): Promise<{ status: FollowRelationStatus; error?: any }> {
  const desiredStatus: FollowRelationStatus = isTargetPrivate ? 'pending' : 'accepted';
  if (!client || !followerId || !followingId || followerId === followingId) {
    return { status: 'none', error: new Error('Invalid follow parameters') };
  }

  let primaryError: any = null;
  let primarySucceeded = false;

  // 1. Primary table: public.follows (with status)
  try {
    const upsertRes = await client.from('follows').upsert(
      {
        follower_id: String(followerId),
        following_id: String(followingId),
        status: desiredStatus,
      },
      { onConflict: 'follower_id,following_id' }
    );
    if (!upsertRes.error) {
      primarySucceeded = true;
    } else if (upsertRes.error.code === '23505') {
      const upd = await client
        .from('follows')
        .update({ status: desiredStatus })
        .eq('follower_id', String(followerId))
        .eq('following_id', String(followingId));
      if (!upd.error) primarySucceeded = true;
      else primaryError = upd.error;
    } else if (isMissingColumnOrRelationError(upsertRes.error)) {
      // Fallback insert without status column ONLY for public accounts
      if (!isTargetPrivate) {
        const plainRes = await client.from('follows').insert({
          follower_id: String(followerId),
          following_id: String(followingId),
        });
        if (!plainRes.error || plainRes.error.code === '23505') {
          primarySucceeded = true;
        } else {
          primaryError = plainRes.error;
        }
      } else {
        primaryError = upsertRes.error;
      }
    } else {
      primaryError = upsertRes.error;
    }
  } catch (err) {
    primaryError = err;
  }

  // 2. Mirror accepted follows into eva_follows (eva_follows has no `status` column;
  //    pending requests live strictly on `public.follows`).
  try {
    if (desiredStatus === 'accepted') {
      const evaUpsert = await client.from('eva_follows').upsert(
        {
          follower_id: String(followerId),
          following_id: String(followingId),
        },
        { onConflict: 'follower_id,following_id' }
      );
      if (!evaUpsert.error || evaUpsert.error.code === '23505') {
        primarySucceeded = true;
      } else {
        const plainEva = await client.from('eva_follows').insert({
          follower_id: String(followerId),
          following_id: String(followingId),
        });
        if (!plainEva.error || plainEva.error.code === '23505') {
          primarySucceeded = true;
        }
      }
    }
  } catch {}

  if (!primarySucceeded && primaryError) {
    return { status: 'none', error: primaryError };
  }

  // 3. Best-effort notification insert
  try {
    const notifType = isTargetPrivate ? 'follow_request' : 'follow';
    await Promise.allSettled([
      client.from('eva_notifications').insert({
        recipient_id: String(followingId),
        actor_id: String(followerId),
        type: notifType,
        is_read: false,
      }),
    ]);
  } catch {}

  return { status: desiredStatus };
}

/**
 * Remove either an accepted follow OR cancel a pending follow request cleanly.
 */
export async function removeFollowRelationship(
  client: any,
  followerId: string,
  followingId: string
): Promise<{ error?: any }> {
  if (!client || !followerId || !followingId) return {};

  const results = await Promise.allSettled([
    client
      .from('follows')
      .delete()
      .eq('follower_id', String(followerId))
      .eq('following_id', String(followingId)),
    client
      .from('eva_follows')
      .delete()
      .eq('follower_id', String(followerId))
      .eq('following_id', String(followingId)),
  ]);

  const anyOk = results.some(
    (r) => r.status === 'fulfilled' && !r.value?.error
  );
  if (anyOk) return {};

  const firstErr = results.find((r) => r.status === 'fulfilled' && r.value?.error);
  return {
    error:
      firstErr && firstErr.status === 'fulfilled'
        ? firstErr.value.error
        : new Error('Failed to remove follow relationship'),
  };
}

/**
 * Authoritative follower/following counts — strictly counting ONLY `status === 'accepted'` rows.
 */
export async function fetchAcceptedFollowCounts(
  client: any,
  userId: string
): Promise<{ followersCount: number | null; followingCount: number | null }> {
  if (!client || !userId) {
    return { followersCount: null, followingCount: null };
  }

  const targetId = String(userId);
  let followersCount: number | null = null;
  let followingCount: number | null = null;

  // 1. Primary: `follows` with status = 'accepted'
  try {
    const [fRes, gRes] = await Promise.all([
      client
        .from('follows')
        .select('id', { count: 'exact', head: true })
        .eq('following_id', targetId)
        .eq('status', 'accepted'),
      client
        .from('follows')
        .select('id', { count: 'exact', head: true })
        .eq('follower_id', targetId)
        .eq('status', 'accepted'),
    ]);

    if (!fRes.error && typeof fRes.count === 'number') {
      followersCount = fRes.count;
    }
    if (!gRes.error && typeof gRes.count === 'number') {
      followingCount = gRes.count;
    }
  } catch {}

  // 2. Fallback to `eva_follows` only if `follows` query didn't return a count
  if (followersCount === null || followingCount === null) {
    try {
      const [efRes, egRes] = await Promise.all([
        followersCount === null
          ? client
              .from('eva_follows')
              .select('id', { count: 'exact', head: true })
              .eq('following_id', targetId)
          : Promise.resolve({ count: null, error: null }),
        followingCount === null
          ? client
              .from('eva_follows')
              .select('id', { count: 'exact', head: true })
              .eq('follower_id', targetId)
          : Promise.resolve({ count: null, error: null }),
      ]);

      if (followersCount === null && !efRes.error && typeof efRes.count === 'number') {
        followersCount = efRes.count;
      }
      if (followingCount === null && !egRes.error && typeof egRes.count === 'number') {
        followingCount = egRes.count;
      }
    } catch {}
  }

  return { followersCount, followingCount };
}

/**
 * Fetch incoming pending follow requests (`following_id = currentUserId` and `status = 'pending'`)
 * joined with live `profiles` (`id, username, display_name, avatar_url`).
 */
export async function fetchPendingFollowRequests(
  client: any,
  currentUserId: string
): Promise<PendingFollowRequestItem[]> {
  if (!client || !currentUserId) return [];

  const targetId = String(currentUserId);
  const rawRows: Array<{ id?: string; follower_id: string; created_at?: string }> = [];
  const seenFollowers = new Set<string>();

  const collectRows = (rows: any[] | null | undefined) => {
    if (!Array.isArray(rows)) return;
    for (const row of rows) {
      const fid = String(row?.follower_id || '').trim();
      if (!fid || fid === targetId || seenFollowers.has(fid)) continue;
      seenFollowers.add(fid);
      rawRows.push({
        id: row?.id ? String(row.id) : undefined,
        follower_id: fid,
        created_at: row?.created_at || new Date().toISOString(),
      });
    }
  };

  try {
    const stdRes = await client
      .from('follows')
      .select('id, follower_id, created_at')
      .eq('following_id', targetId)
      .eq('status', 'pending')
      .order('created_at', { ascending: false });

    if (!stdRes.error) {
      collectRows(stdRes.data);
    }
  } catch {
    return [];
  }

  if (rawRows.length === 0) return [];

  const requesterIds = rawRows.map((r) => r.follower_id);
  const uuidRequesterIds = requesterIds.filter((id) => isValidUuid(id));
  const profileLookup = new Map<string, any>();

  try {
    const [profilesRes, evaUsersRes] = await Promise.allSettled([
      uuidRequesterIds.length > 0
        ? client
            .from('profiles')
            .select('id, username, avatar_url')
            .in('id', uuidRequesterIds)
        : Promise.resolve({ data: null, error: null }),
      client
        .from('eva_users')
        .select('id, username, handle, avatar, avatar_url')
        .in('id', requesterIds),
    ]);

    if (profilesRes.status === 'fulfilled' && Array.isArray(profilesRes.value.data)) {
      profilesRes.value.data.forEach((p: any) => {
        if (p?.id) profileLookup.set(String(p.id), { ...p });
      });
    }
    if (evaUsersRes.status === 'fulfilled' && Array.isArray(evaUsersRes.value.data)) {
      evaUsersRes.value.data.forEach((u: any) => {
        if (!u?.id) return;
        const key = String(u.id);
        const existing = profileLookup.get(key) || {};
        profileLookup.set(key, {
          ...u,
          ...existing,
          username: pickAuthenticName(existing.username, u.username) || existing.username || u.username,
          display_name: pickAuthenticName(existing.display_name, u.display_name, existing.username, u.username),
          handle: pickAuthenticName(u.handle, existing.handle, existing.username, u.username),
          avatar_url: existing.avatar_url || u.avatar_url || u.avatar,
        });
      });
    }
  } catch {}

  return rawRows.map((row) => {
    const prof = profileLookup.get(row.follower_id) || {};
    const username =
      pickAuthenticName(prof.username, prof.handle, prof.display_name) || 'مستخدم';
    const displayName =
      pickAuthenticName(prof.display_name, prof.username, prof.handle) || username;
    const cleanSlug = username.replace(/^@+/, '').replace(/\s+/g, '_');
    const avatar = getAvatarOrDefault(
      sanitizeAvatarUrl(prof.avatar_url || prof.avatar),
      displayName,
      row.follower_id
    );

    return {
      id: row.id,
      followerId: row.follower_id,
      username,
      displayName,
      handle: `@${cleanSlug}`,
      avatar,
      createdAt: row.created_at || new Date().toISOString(),
    };
  });
}

/**
 * Approve a pending follow request (`status = 'accepted'`).
 */
export async function acceptFollowRequest(
  client: any,
  currentUserId: string,
  requesterId: string
): Promise<{ ok: boolean; error?: any }> {
  if (!client || !currentUserId || !requesterId) {
    return { ok: false, error: new Error('Invalid parameters') };
  }

  const targetId = String(currentUserId);
  const followerId = String(requesterId);

  try {
    const stdRes = await client
      .from('follows')
      .update({ status: 'accepted' })
      .eq('following_id', targetId)
      .eq('follower_id', followerId);

    // Mirror accepted row into eva_follows (no `status` column on eva_follows)
    try {
      const evaUpd = await client
        .from('eva_follows')
        .upsert(
          { follower_id: followerId, following_id: targetId },
          { onConflict: 'follower_id,following_id' }
        );
      if (evaUpd.error && evaUpd.error.code !== '23505') {
        await client.from('eva_follows').insert({
          follower_id: followerId,
          following_id: targetId,
        });
      }
    } catch {}

    if (stdRes.error && !isMissingColumnOrRelationError(stdRes.error)) {
      return { ok: false, error: stdRes.error };
    }

    return { ok: true };
  } catch (err) {
    return { ok: false, error: err };
  }
}

/**
 * Decline a pending follow request by deleting the row cleanly.
 */
export async function declineFollowRequest(
  client: any,
  currentUserId: string,
  requesterId: string
): Promise<{ ok: boolean; error?: any }> {
  if (!client || !currentUserId || !requesterId) {
    return { ok: false, error: new Error('Invalid parameters') };
  }

  const targetId = String(currentUserId);
  const followerId = String(requesterId);

  const stdRes = await client
    .from('follows')
    .delete()
    .eq('following_id', targetId)
    .eq('follower_id', followerId)
    .eq('status', 'pending');

  if (!stdRes.error) return { ok: true };

  // Fallback delete without status filter if legacy schema
  const fallback = await client
    .from('follows')
    .delete()
    .eq('following_id', targetId)
    .eq('follower_id', followerId);

  return { ok: !fallback.error, error: fallback.error || undefined };
}

/**
 * Auto-accept ALL pending follow requests when switching a private account to public.
 */
export async function autoAcceptAllPendingRequests(
  client: any,
  currentUserId: string
): Promise<{ acceptedCount: number }> {
  if (!client || !currentUserId) return { acceptedCount: 0 };
  const targetId = String(currentUserId);

  let acceptedFollowerIds: string[] = [];

  try {
    const { data, error } = await client
      .from('follows')
      .update({ status: 'accepted' })
      .eq('following_id', targetId)
      .eq('status', 'pending')
      .select('follower_id');

    if (!error && Array.isArray(data)) {
      acceptedFollowerIds = data
        .map((r: any) => String(r?.follower_id || '').trim())
        .filter(Boolean);
    }
  } catch {}

  // Note: Pending requests live exclusively in `public.follows`; `eva_follows` has no `status` column.

  // Ensure any newly accepted followers from `follows` also exist in `eva_follows`
  if (acceptedFollowerIds.length > 0) {
    try {
      await Promise.allSettled(
        acceptedFollowerIds.map((fid) =>
          client.from('eva_follows').upsert(
            { follower_id: fid, following_id: targetId },
            { onConflict: 'follower_id,following_id' }
          )
        )
      );
    } catch {}
  }

  return { acceptedCount: acceptedFollowerIds.length };
}
