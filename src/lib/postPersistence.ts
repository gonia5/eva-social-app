import type { SupabaseClient } from '@supabase/supabase-js';
import { isValidUuid } from './supabase';

export interface PersistPostParams {
  id: string;
  authorId: string;
  authorName: string;
  authorHandle: string;
  authorAvatar?: string | null;
  authorLevel?: number;
  authorRole?: string;
  content: string;
  mediaUrl?: string | null;
  mediaType: 'image' | 'video' | 'none';
  category?: string;
  tags?: string[];
  createdAt: string;
  moderationStatus?: 'approved' | 'pending_review' | 'rejected';
  moderationReason?: string | null;
  isReel?: boolean;
}

export interface PersistPostResult {
  ok: boolean;
  data: Record<string, any> | null;
  table: 'posts' | 'eva_posts' | null;
  error: any;
  errorMessage?: string;
}

/**
 * Extracts an unknown/missing column name from PostgREST (PGRST204) or PostgreSQL (42703) error messages
 * so we never fail an INSERT because of an unmigrated optional column.
 */
function extractMissingColumnName(error: any): string | null {
  const combined = `${error?.message || ''} ${error?.details || ''} ${error?.hint || ''}`;
  const patterns = [
    /Could not find the ['"]([a-zA-Z0-9_]+)['"] column/i,
    /column ['"]([a-zA-Z0-9_]+)['"] of relation/i,
    /column [a-zA-Z0-9_]+\.([a-zA-Z0-9_]+) does not exist/i,
    /column "([a-zA-Z0-9_]+)" does not exist/i,
  ];
  for (const regex of patterns) {
    const match = combined.match(regex);
    if (match?.[1]) return match[1];
  }
  return null;
}

function isMissingColumnError(error: any): boolean {
  const code = String(error?.code || '');
  const msg = String(error?.message || '').toLowerCase();
  return (
    code === 'PGRST204' ||
    code === '42703' ||
    msg.includes('could not find the') ||
    (msg.includes('column') && msg.includes('does not exist'))
  );
}

/**
 * Inserts a row into `tableName` using `.select().single()` and automatically prunes
 * any optional columns that do not exist in the target table schema.
 */
async function insertRowWithColumnPruning(
  client: SupabaseClient,
  tableName: 'posts' | 'eva_posts',
  initialPayload: Record<string, any>,
  authorId: string
): Promise<{ data: Record<string, any> | null; error: any }> {
  const payload: Record<string, any> = {};
  for (const [k, v] of Object.entries(initialPayload)) {
    if (v !== undefined) payload[k] = v;
  }

  let lastError: any = null;
  const prunedKeys = new Set<string>();

  for (let attempt = 0; attempt < 10; attempt++) {
    const { data, error } = await client
      .from(tableName)
      .insert(payload)
      .select()
      .single();

    if (!error && data) {
      return { data, error: null };
    }

    lastError = error;

    // Duplicate primary key: fetch the already-inserted row cleanly
    if (error?.code === '23505' && payload.id) {
      const existing = await client
        .from(tableName)
        .select('*')
        .eq('id', payload.id)
        .maybeSingle();
      if (!existing.error && existing.data) {
        return { data: existing.data, error: null };
      }
    }

    if (isMissingColumnError(error)) {
      const missingCol = extractMissingColumnName(error);
      if (missingCol && missingCol in payload && !prunedKeys.has(missingCol)) {
        prunedKeys.add(missingCol);
        delete payload[missingCol];

        // If `user_id` doesn't exist on `posts`, switch to `author_id` (and vice versa)
        if (missingCol === 'user_id' && !('author_id' in payload) && !prunedKeys.has('author_id')) {
          payload.author_id = authorId;
        } else if (missingCol === 'author_id' && !('user_id' in payload) && !prunedKeys.has('user_id')) {
          payload.user_id = authorId;
        }
        continue;
      }

      // Fallback prune for moderation columns when column name wasn't echoed
      if ('moderation_status' in payload || 'moderation_reason' in payload) {
        delete payload.moderation_status;
        delete payload.moderation_reason;
        continue;
      }
    }

    break;
  }

  return { data: null, error: lastError };
}

/**
 * Authoritative Supabase post insert helper:
 * - Never sends unknown columns (auto-prunes schema differences)
 * - Awaits real `.select().single()` confirmation from Supabase
 * - Logs all real Supabase errors clearly to console
 * - Returns the actual persisted DB row on success, or `{ ok: false, error }` on failure
 */
export async function persistPostToSupabase(
  client: SupabaseClient,
  params: PersistPostParams
): Promise<PersistPostResult> {
  const cleanAuthorId = String(params.authorId || '').trim();
  const cleanAuthorName = String(params.authorName || '').trim() || 'عضو EVA';
  const cleanAuthorHandle =
    String(params.authorHandle || '').trim() ||
    `@${cleanAuthorName.replace(/\s+/g, '_')}`;
  const cleanAvatar = params.authorAvatar || null;
  const cleanMediaUrl = params.mediaUrl ? String(params.mediaUrl).trim() : null;
  const resolvedModStatus = params.moderationStatus || 'approved';

  const postsPayload: Record<string, any> = {
    id: params.id,
    user_id: cleanAuthorId,
    username: cleanAuthorName,
    user_avatar: cleanAvatar,
    content: params.content || '',
    media_url: cleanMediaUrl,
    media_type: cleanMediaUrl ? params.mediaType : 'none',
    likes_count: 0,
    comments_count: 0,
    created_at: params.createdAt,
    moderation_status: resolvedModStatus,
    moderation_reason: params.moderationReason || null,
  };

  const evaPostsPayload: Record<string, any> = {
    id: params.id,
    author_id: cleanAuthorId,
    author_name: cleanAuthorName,
    author_handle: cleanAuthorHandle,
    author_avatar: cleanAvatar,
    author_level: Number(params.authorLevel ?? 1),
    author_role: params.authorRole || 'user',
    content: params.content || '',
    media_url: cleanMediaUrl,
    media_type: cleanMediaUrl ? params.mediaType : 'none',
    category: params.category || 'general',
    likes_count: 0,
    comments_count: 0,
    shares_count: 0,
    views_count: 1,
    status: 'published',
    is_pinned: false,
    is_featured: false,
    tags: Array.isArray(params.tags) && params.tags.length > 0 ? params.tags : ['EVA_Post'],
    created_at: params.createdAt,
    moderation_status: resolvedModStatus,
    moderation_reason: params.moderationReason || null,
  };

  let primaryRow: Record<string, any> | null = null;
  let primaryTable: 'posts' | 'eva_posts' | null = null;
  let postsError: any = null;
  let evaPostsError: any = null;

  // 1. Insert into `posts` (skip only if authorId is non-UUID and table requires UUID)
  if (isValidUuid(cleanAuthorId)) {
    const res = await insertRowWithColumnPruning(client, 'posts', postsPayload, cleanAuthorId);
    if (res.data) {
      primaryRow = res.data;
      primaryTable = 'posts';
    } else if (res.error) {
      postsError = res.error;
      console.error('[Supabase Post Insert Error - posts]', res.error);
    }
  }

  // 2. Insert/mirror into `eva_posts` so both Profile and Home Feed stay strictly consistent
  const evaRes = await insertRowWithColumnPruning(client, 'eva_posts', evaPostsPayload, cleanAuthorId);
  if (evaRes.data) {
    if (!primaryRow) {
      primaryRow = evaRes.data;
      primaryTable = 'eva_posts';
    }
  } else if (evaRes.error) {
    evaPostsError = evaRes.error;
    // Only log as error if primary `posts` insert also failed or if it's not a missing-table error
    if (!primaryRow || evaRes.error.code !== 'PGRST205') {
      console.error('[Supabase Post Insert Error - eva_posts]', evaRes.error);
    }
  }

  if (!primaryRow) {
    const finalError = postsError || evaPostsError || new Error('تعذر حفظ المنشور في قاعدة البيانات');
    const errorMessage =
      finalError?.message ||
      finalError?.details ||
      'تعذر حفظ المنشور في قاعدة البيانات. يرجى المحاولة مجدداً.';
    return {
      ok: false,
      data: null,
      table: null,
      error: finalError,
      errorMessage,
    };
  }

  return {
    ok: true,
    data: {
      ...primaryRow,
      // Ensure moderation status from server/payload is faithfully preserved even if column was pruned
      moderation_status: primaryRow.moderation_status ?? resolvedModStatus,
      moderation_reason: primaryRow.moderation_reason ?? (params.moderationReason || null),
      is_reel: Boolean(primaryRow.is_reel ?? params.isReel ?? false),
    },
    table: primaryTable,
    error: null,
  };
}

/**
 * Returns true ONLY for items explicitly marked as a Reel (`is_reel === true` or `type === 'reel'`).
 */
export function isExplicitReelItem(item: any): boolean {
  if (!item || typeof item !== 'object') return false;
  return (
    item.is_reel === true ||
    item.isReel === true ||
    String(item.type || '').trim().toLowerCase() === 'reel'
  );
}

/**
 * Unified moderation visibility predicate:
 * - Own profile (`isOwnProfile === true`): show ALL posts (`approved`, `NULL`, `pending_review`) — never hide the user's own posts!
 * - Visiting another profile (`isOwnProfile === false`): show ONLY `approved` or `NULL` (legacy posts).
 */
export function isPostVisibleForProfileViewer(item: any, isOwnProfile: boolean): boolean {
  const status = String(item?.moderation_status ?? item?.moderationStatus ?? '')
    .trim()
    .toLowerCase();
  if (isOwnProfile) {
    return status !== 'rejected';
  }
  return status === '' || status === 'approved';
}
