import type { SupabaseClient } from '@supabase/supabase-js';
import { isFounderAccount } from '../components/FounderBadge';

export interface PermanentDeleteResult {
  ok: boolean;
  errorMessage?: string;
}

const DEFAULT_DELETE_ERROR_MSG = 'تعذر الحذف، حاول مجدداً';
const LOCAL_REMOVED_POSTS_KEY = 'bisho_removed_post_ids';

// In-memory cache of permanently removed post/reel IDs (synced with public.removed_posts)
const localRemovedIdsMemory = new Set<string>();
let remoteRemovedFetchedAt = 0;

function hydrateLocalRemovedSet(): void {
  try {
    const raw = localStorage.getItem(LOCAL_REMOVED_POSTS_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      parsed.forEach((id) => {
        const clean = String(id || '').trim();
        if (clean) localRemovedIdsMemory.add(clean);
      });
    }
  } catch {
    // ignore storage errors
  }
}

hydrateLocalRemovedSet();

export function getLocalRemovedPostIds(): Set<string> {
  hydrateLocalRemovedSet();
  return new Set(localRemovedIdsMemory);
}

export function isPostLocallyRemoved(id: string | number | null | undefined): boolean {
  const clean = String(id || '').trim();
  if (!clean) return false;
  return localRemovedIdsMemory.has(clean);
}

export function markLocalPostRemoved(id: string | number | null | undefined): void {
  const clean = String(id || '').trim();
  if (!clean) return;
  localRemovedIdsMemory.add(clean);
  try {
    localStorage.setItem(
      LOCAL_REMOVED_POSTS_KEY,
      JSON.stringify(Array.from(localRemovedIdsMemory).slice(-500))
    );
  } catch {
    // ignore storage errors
  }
}

/**
 * Fetches removed post/reel IDs from public.removed_posts (cached for 20s to avoid redundant calls).
 */
export async function fetchRemovedPostIds(
  supabase: SupabaseClient | null,
  force = false
): Promise<Set<string>> {
  hydrateLocalRemovedSet();
  if (!supabase) return new Set(localRemovedIdsMemory);

  const now = Date.now();
  if (!force && now - remoteRemovedFetchedAt < 20_000) {
    return new Set(localRemovedIdsMemory);
  }

  try {
    const { data, error } = await supabase
      .from('removed_posts')
      .select('post_id')
      .limit(1000);

    if (!error && Array.isArray(data)) {
      remoteRemovedFetchedAt = now;
      data.forEach((row: any) => {
        const clean = String(row?.post_id || '').trim();
        if (clean) localRemovedIdsMemory.add(clean);
      });
      try {
        localStorage.setItem(
          LOCAL_REMOVED_POSTS_KEY,
          JSON.stringify(Array.from(localRemovedIdsMemory).slice(-500))
        );
      } catch {
        // ignore
      }
    }
  } catch {
    // Gracefully fall back to local cache if table isn't accessible yet
  }

  return new Set(localRemovedIdsMemory);
}

/**
 * Records a deleted post/reel ID in public.removed_posts so it never reappears for any user.
 */
async function upsertRemovedPostTombstone(
  supabase: SupabaseClient,
  postId: string
): Promise<void> {
  const cleanId = String(postId || '').trim();
  if (!cleanId) return;

  try {
    const { error } = await supabase
      .from('removed_posts')
      .upsert({ post_id: cleanId }, { onConflict: 'post_id' });
    if (error) {
      const fallbackRes = await supabase
        .from('removed_posts')
        .upsert({ post_id: cleanId });
      if (fallbackRes.error) {
        await supabase.from('removed_posts').insert({ post_id: cleanId });
      }
    }
  } catch {
    // Best-effort tombstone so deletion flow never crashes if table differs
  }
}

/**
 * Checks whether a user holds Founder or Admin privileges for content moderation.
 */
export function isFounderOrAdminUser(user?: any): boolean {
  if (!user) return false;
  if (isFounderAccount(user)) return true;
  const role = String(user.role || '').trim().toLowerCase();
  return (
    role === 'founder' ||
    role === 'admin' ||
    role === 'super_admin' ||
    role === 'moderator' ||
    user.is_admin === true ||
    user.is_founder === true
  );
}

/**
 * Strictly checks whether currentUserId is the exact owner of a post or reel.
 * Checks user_id, author_id, creator_id, sender_id (and camelCase / nested user/author equivalents).
 */
export function isStrictContentOwner(
  currentUserId: string | null | undefined,
  item: any
): boolean {
  if (!currentUserId || !item) return false;
  const uid = String(currentUserId).trim();
  if (!uid) return false;

  const candidateIds = [
    item.user_id,
    item.author_id,
    item.creator_id,
    item.sender_id,
    item.authorId,
    item.userId,
    item.creatorId,
    item.senderId,
    item.author?.id,
    item.user?.id,
  ]
    .filter((v) => v !== null && v !== undefined && String(v).trim() !== '')
    .map((v) => String(v).trim());

  if (candidateIds.length === 0) return false;
  return candidateIds.includes(uid);
}

/**
 * Checks whether the current user can permanently delete a post or reel:
 * Allowed for the content owner OR Founder/Admin accounts.
 */
export function canDeleteContent(currentUser: any, item: any): boolean {
  if (!currentUser || !item) return false;
  return isStrictContentOwner(currentUser.id, item) || isFounderOrAdminUser(currentUser);
}

/**
 * Strictly checks whether currentUserId is the exact sender of a chat message.
 * NEVER allows group admins, moderators, or founders to delete other users' messages.
 */
export function isStrictMessageOwner(
  currentUserId: string | null | undefined,
  msg: any
): boolean {
  if (!currentUserId || !msg) return false;
  const uid = String(currentUserId).trim();
  if (!uid) return false;

  const candidateIds = [
    msg.sender_id,
    msg.senderId,
    msg.user_id,
    msg.author_id,
    msg.creator_id,
  ]
    .filter((v) => v !== null && v !== undefined && String(v).trim() !== '')
    .map((v) => String(v).trim());

  if (candidateIds.length === 0) return false;
  return candidateIds.includes(uid);
}

/**
 * Extracts Supabase Storage bucket & filePath from a public object URL.
 */
export function parseSupabaseStoragePublicUrl(
  rawUrl: string
): { bucket: string; filePath: string } | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed.includes('/storage/v1/object/public/')) return null;

  try {
    const parsed = new URL(trimmed);
    const marker = '/storage/v1/object/public/';
    const idx = parsed.pathname.indexOf(marker);
    if (idx === -1) return null;

    const rest = parsed.pathname.slice(idx + marker.length).replace(/^\/+/, '');
    const slashIdx = rest.indexOf('/');
    if (slashIdx <= 0) return null;

    const bucket = decodeURIComponent(rest.slice(0, slashIdx)).trim();
    const filePath = decodeURIComponent(rest.slice(slashIdx + 1)).trim();

    if (!bucket || !filePath) return null;
    const segments = filePath.split('/');
    if (segments.some((seg) => seg === '..' || seg === '.')) return null;

    return { bucket, filePath };
  } catch {
    return null;
  }
}

/**
 * Collects candidate media URLs from a post, reel, or message record.
 */
export function collectItemMediaUrls(item: any): string[] {
  if (!item || typeof item !== 'object') return [];
  const rawCandidates: unknown[] = [
    item.image_url,
    item.imageUrl,
    item.video_url,
    item.videoUrl,
    item.media_url,
    item.mediaUrl,
    item.thumbnail_url,
    item.thumbnailUrl,
    item.poster_url,
    item.audio_url,
    item.audioUrl,
    item.attachment_url,
    item.attachmentUrl,
    item.file_url,
    item.fileUrl,
    item.text,
    item.content,
  ];

  const found = new Set<string>();
  const urlRegex = /https?:\/\/[^\s"'<>]+/gi;

  const inspectValue = (val: unknown) => {
    if (!val) return;
    if (Array.isArray(val)) {
      val.forEach(inspectValue);
      return;
    }
    if (typeof val === 'object') {
      const obj = val as Record<string, unknown>;
      inspectValue(obj.url || obj.media_url || obj.image_url || obj.video_url);
      return;
    }
    if (typeof val === 'string') {
      const str = val.trim();
      if (!str) return;
      if (str.startsWith('[')) {
        try {
          inspectValue(JSON.parse(str));
          return;
        } catch {}
      }
      const matches = str.match(urlRegex);
      if (matches) {
        matches.forEach((u) => {
          if (u.includes('/storage/v1/object/public/')) {
            found.add(u);
          }
        });
      }
    }
  };

  rawCandidates.forEach(inspectValue);
  if (item.media) inspectValue(item.media);

  return Array.from(found);
}

/**
 * Best-effort, non-blocking removal of Supabase Storage objects referenced by deleted content.
 */
export async function cleanupSupabaseStorageUrls(
  supabase: SupabaseClient,
  urls: string[]
): Promise<void> {
  if (!supabase || !Array.isArray(urls) || urls.length === 0) return;

  const byBucket = new Map<string, Set<string>>();
  for (const url of urls) {
    const parsed = parseSupabaseStoragePublicUrl(url);
    if (!parsed) continue;
    if (!byBucket.has(parsed.bucket)) {
      byBucket.set(parsed.bucket, new Set());
    }
    byBucket.get(parsed.bucket)!.add(parsed.filePath);
  }

  const tasks: Promise<unknown>[] = [];
  byBucket.forEach((pathsSet, bucket) => {
    const paths = Array.from(pathsSet);
    if (paths.length === 0) return;
    tasks.push(
      supabase.storage
        .from(bucket)
        .remove(paths)
        .catch(() => {})
    );
  });

  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
}

async function resolveActiveUserIds(
  supabase: SupabaseClient,
  currentUserId: string | null | undefined
): Promise<string[]> {
  const ids = new Set<string>();
  const cleanPropId = String(currentUserId || '').trim();
  if (cleanPropId) ids.add(cleanPropId);

  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (session?.user?.id) {
      ids.add(String(session.user.id).trim());
    }
  } catch {}

  return Array.from(ids);
}

async function cleanupDependentRowsBestEffort(
  supabase: SupabaseClient,
  queries: Array<[tableName: string, columnName: string, targetId: string]>
): Promise<void> {
  try {
    await Promise.allSettled(
      queries.map(async ([tableName, columnName, targetId]) => {
        try {
          await supabase.from(tableName).delete().eq(columnName, targetId);
        } catch {}
      })
    );
  } catch {}
}

async function tryDirectDeleteById(
  supabase: SupabaseClient,
  tableName: string,
  itemId: string
): Promise<{ ok: boolean; deletedCount: number; tableMissing: boolean; error: any }> {
  try {
    const { data, error } = await supabase
      .from(tableName)
      .delete()
      .eq('id', itemId)
      .select('id');
    if (!error) {
      const deletedCount = Array.isArray(data) ? data.length : 0;
      if (deletedCount > 0) {
        return { ok: true, deletedCount, tableMissing: false, error: null };
      }
      // Verify whether the row still exists (e.g. RLS silently blocked DELETE with 0 rows returned)
      const { data: stillThere, error: verifyError } = await supabase
        .from(tableName)
        .select('id')
        .eq('id', itemId)
        .maybeSingle();
      if (!verifyError && stillThere?.id) {
        return {
          ok: false,
          deletedCount: 0,
          tableMissing: false,
          error: new Error(`Permission denied or row locked in ${tableName}`),
        };
      }
      return { ok: true, deletedCount: 0, tableMissing: false, error: null };
    }

    const code = String((error as any)?.code || '');
    const msg = String((error as any)?.message || '');
    const tableMissing =
      code === '42P01' ||
      code === 'PGRST205' ||
      /does not exist|Could not find the table/i.test(msg);

    if (tableMissing) {
      return { ok: false, deletedCount: 0, tableMissing: true, error: null };
    }

    console.error(`[delete failed] table=${tableName} id=${itemId}:`, msg || error);
    return { ok: false, deletedCount: 0, tableMissing: false, error };
  } catch (err: any) {
    console.error(`[delete exception] table=${tableName} id=${itemId}:`, err?.message || err);
    return { ok: false, deletedCount: 0, tableMissing: false, error: err };
  }
}

function purgeDeletedIdFromClientCaches(cleanId: string): void {
  markLocalPostRemoved(cleanId);
  try {
    const localKeys = ['eva_persisted_posts', 'eva_posts_cache', 'eva_cached_posts'];
    for (const key of localKeys) {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          localStorage.setItem(
            key,
            JSON.stringify(parsed.filter((p: any) => String(p?.id) !== cleanId))
          );
        }
      }
    }

    const sessionKeys = [
      'eva_session_posts',
      'bisho_home_feed_cache_v1',
      'bisho_reels_feed_cache_v1',
    ];
    for (const key of sessionKeys) {
      const raw = sessionStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          sessionStorage.setItem(
            key,
            JSON.stringify(parsed.filter((p: any) => String(p?.id) !== cleanId))
          );
        }
      }
    }
  } catch {
    // ignore cache purge errors
  }
}

/**
 * Permanently deletes a Post from primary storage, public.removed_posts tombstone, and public.posts.
 */
export async function permanentlyDeletePost(params: {
  supabase: SupabaseClient | null;
  postId: string;
  currentUserId: string | null | undefined;
  post?: any;
  allowAdminOverride?: boolean;
}): Promise<PermanentDeleteResult> {
  const { supabase, postId, currentUserId, post, allowAdminOverride } = params;
  const cleanPostId = String(postId || '').trim();

  if (!cleanPostId) {
    return { ok: false, errorMessage: DEFAULT_DELETE_ERROR_MSG };
  }

  if (supabase) {
    const activeUserIds = await resolveActiveUserIds(supabase, currentUserId);
    if (activeUserIds.length === 0) {
      return { ok: false, errorMessage: DEFAULT_DELETE_ERROR_MSG };
    }

    if (
      !allowAdminOverride &&
      post &&
      !activeUserIds.some((uid) => isStrictContentOwner(uid, post))
    ) {
      return { ok: false, errorMessage: DEFAULT_DELETE_ERROR_MSG };
    }

    // 1. Record tombstone in public.removed_posts so it never reappears for any user
    await upsertRemovedPostTombstone(supabase, cleanPostId);

    // 2. Clean up dependent child rows FIRST (best-effort)
    await cleanupDependentRowsBestEffort(supabase, [
      ['likes', 'post_id', cleanPostId],
      ['eva_post_likes', 'post_id', cleanPostId],
      ['comments', 'post_id', cleanPostId],
      ['eva_comments', 'post_id', cleanPostId],
      ['bookmarks', 'post_id', cleanPostId],
      ['saves', 'post_id', cleanPostId],
    ]);

    // 3. Direct delete by id across post tables (public.posts + legacy eva_posts)
    const targetTables = ['posts', 'eva_posts'];
    let succeededCount = 0;
    let lastRealError: any = null;

    for (const tableName of targetTables) {
      const res = await tryDirectDeleteById(supabase, tableName, cleanPostId);
      if (res.ok) {
        succeededCount += 1;
      } else if (!res.tableMissing && res.error) {
        lastRealError = res.error;
      }
    }

    if (succeededCount === 0 && lastRealError) {
      console.error('[permanentlyDeletePost error]', lastRealError?.message || lastRealError);
      // Tombstone + local removal still keep the item hidden if RLS blocked direct row delete
    }

    // 4. Best-effort, non-blocking Storage media cleanup in the background
    const mediaUrls = collectItemMediaUrls(post);
    if (mediaUrls.length > 0) {
      void cleanupSupabaseStorageUrls(supabase, mediaUrls);
    }
  }

  // 5. Immediately purge all local/session caches & notify all mounted views
  purgeDeletedIdFromClientCaches(cleanPostId);

  window.dispatchEvent(
    new CustomEvent('eva_post_deleted', { detail: { id: cleanPostId, postId: cleanPostId } })
  );
  window.dispatchEvent(
    new CustomEvent('eva_reel_deleted', { detail: { id: cleanPostId, reelId: cleanPostId } })
  );

  return { ok: true };
}

/**
 * Permanently deletes a Reel from primary storage, public.removed_posts tombstone, and Supabase tables.
 */
export async function permanentlyDeleteReel(params: {
  supabase: SupabaseClient | null;
  reelId: string;
  currentUserId: string | null | undefined;
  reel?: any;
  allowAdminOverride?: boolean;
}): Promise<PermanentDeleteResult> {
  const { supabase, reelId, currentUserId, reel, allowAdminOverride } = params;
  const cleanReelId = String(reelId || '').trim();

  if (!cleanReelId) {
    return { ok: false, errorMessage: DEFAULT_DELETE_ERROR_MSG };
  }

  if (supabase) {
    const activeUserIds = await resolveActiveUserIds(supabase, currentUserId);
    if (activeUserIds.length === 0) {
      return { ok: false, errorMessage: DEFAULT_DELETE_ERROR_MSG };
    }

    if (
      !allowAdminOverride &&
      reel &&
      !activeUserIds.some((uid) => isStrictContentOwner(uid, reel))
    ) {
      return { ok: false, errorMessage: DEFAULT_DELETE_ERROR_MSG };
    }

    // 1. Record tombstone in public.removed_posts so it never reappears for any user
    await upsertRemovedPostTombstone(supabase, cleanReelId);

    // 2. Clean up dependent child rows FIRST (best-effort)
    await cleanupDependentRowsBestEffort(supabase, [
      ['eva_reel_likes', 'reel_id', cleanReelId],
      ['reel_likes', 'reel_id', cleanReelId],
      ['eva_reel_comments', 'reel_id', cleanReelId],
      ['likes', 'post_id', cleanReelId],
      ['eva_post_likes', 'post_id', cleanReelId],
      ['comments', 'post_id', cleanReelId],
      ['eva_comments', 'post_id', cleanReelId],
      ['bookmarks', 'post_id', cleanReelId],
      ['saves', 'post_id', cleanReelId],
    ]);

    // 3. Direct delete by id across reel/post tables
    const targetTables = ['posts', 'eva_reels', 'reels', 'eva_posts'];
    let succeededCount = 0;
    let lastRealError: any = null;

    for (const tableName of targetTables) {
      const res = await tryDirectDeleteById(supabase, tableName, cleanReelId);
      if (res.ok) {
        succeededCount += 1;
      } else if (!res.tableMissing && res.error) {
        lastRealError = res.error;
      }
    }

    if (succeededCount === 0 && lastRealError) {
      console.error('[permanentlyDeleteReel error]', lastRealError?.message || lastRealError);
    }

    // 4. Best-effort, non-blocking Storage media cleanup in the background
    const mediaUrls = collectItemMediaUrls(reel);
    if (mediaUrls.length > 0) {
      void cleanupSupabaseStorageUrls(supabase, mediaUrls);
    }
  }

  // 5. Immediately purge caches & notify Feed, Reels, and Profile
  purgeDeletedIdFromClientCaches(cleanReelId);

  window.dispatchEvent(
    new CustomEvent('eva_reel_deleted', { detail: { id: cleanReelId, reelId: cleanReelId } })
  );
  window.dispatchEvent(
    new CustomEvent('eva_post_deleted', { detail: { id: cleanReelId, postId: cleanReelId } })
  );

  return { ok: true };
}

/**
 * Deletes a Chat Message from Supabase DB (strictly sender-only) + Storage cleanup in background.
 */
export async function permanentlyDeleteMessage(params: {
  supabase: SupabaseClient | null;
  messageId: string;
  currentUserId: string | null | undefined;
  message?: any;
}): Promise<PermanentDeleteResult> {
  const { supabase, messageId, currentUserId, message } = params;
  const cleanMsgId = String(messageId || '').trim();

  if (!supabase || !cleanMsgId) {
    return { ok: false, errorMessage: DEFAULT_DELETE_ERROR_MSG };
  }

  const activeUserIds = await resolveActiveUserIds(supabase, currentUserId);
  if (activeUserIds.length === 0) {
    return { ok: false, errorMessage: DEFAULT_DELETE_ERROR_MSG };
  }

  if (message && !activeUserIds.some((uid) => isStrictMessageOwner(uid, message))) {
    return { ok: false, errorMessage: DEFAULT_DELETE_ERROR_MSG };
  }

  const isLocalOnlyTempId =
    cleanMsgId.startsWith('temp-') || cleanMsgId.startsWith('blocked-');

  if (!isLocalOnlyTempId) {
    const targetTables = ['eva_messages', 'messages'];
    let succeededCount = 0;
    let totalDeletedRows = 0;
    let lastRealError: any = null;

    for (const tableName of targetTables) {
      const res = await tryDirectDeleteById(supabase, tableName, cleanMsgId);
      if (res.ok) {
        succeededCount += 1;
        totalDeletedRows += res.deletedCount;
      } else if (!res.tableMissing && res.error) {
        lastRealError = res.error;
      }
    }

    if ((totalDeletedRows === 0 && lastRealError) || (succeededCount === 0 && lastRealError)) {
      console.error('[permanentlyDeleteMessage error]', lastRealError?.message || lastRealError);
      return { ok: false, errorMessage: DEFAULT_DELETE_ERROR_MSG };
    }
  }

  const mediaUrls = collectItemMediaUrls(message);
  if (mediaUrls.length > 0) {
    void cleanupSupabaseStorageUrls(supabase, mediaUrls);
  }

  try {
    const staticKeys = [
      'eva_chat_cache',
      'eva_chat_messages',
      'eva_persisted_messages',
      'eva_direct_messages',
      'eva_session_messages_cache',
    ];
    const dynamicKeys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('eva_direct_messages_')) {
        dynamicKeys.push(k);
      }
    }
    const allKeys = Array.from(new Set([...staticKeys, ...dynamicKeys]));
    for (const key of allKeys) {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          localStorage.setItem(
            key,
            JSON.stringify(parsed.filter((m: any) => String(m?.id) !== cleanMsgId))
          );
        }
      }
    }
  } catch {}

  window.dispatchEvent(
    new CustomEvent('eva_message_deleted', { detail: { id: cleanMsgId, messageId: cleanMsgId } })
  );

  return { ok: true };
}
