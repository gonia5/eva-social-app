import { SupabaseClient } from '@supabase/supabase-js';
import { EvaReel, EvaUser } from '../types';
import { getSupabaseClient, getStoredConfig, loadAllLocalData, saveAllLocalData } from '../lib/supabase';
import { normalizeReel, normalizeUser } from '../lib/normalize';
import { uploadVideoToCloudinary, stripBase64Url } from './cloudinaryService';
import { moderateMediaBeforeUpload, ModerationStatus } from '../lib/mediaModeration';

import {
  isColumnUnsupported,
  isSchemaMissingError,
  isTableUnsupported,
  markNetworkFailure,
  markNetworkSuccess,
  recordSupabaseSchemaError,
  shouldSkipNetworkRequest,
} from '../lib/supabaseResilience';

// Dedicated Reels Service for 100% Permanent Persistence & Supabase Synchronization

/**
 * Fetch all reels directly from Supabase `eva_reels` table ordered by created_at DESC
 */
export async function fetchAllReels(users: EvaUser[] = []): Promise<EvaReel[]> {
  const config = getStoredConfig();
  const client = getSupabaseClient(config);

  try {
    if (
      config.mode === 'live' &&
      client &&
      !isTableUnsupported('eva_reels') &&
      !shouldSkipNetworkRequest('reels')
    ) {
      const { data, error } = await client
        .from('eva_reels')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(20);

      if (error) {
        if (isSchemaMissingError(error)) {
          recordSupabaseSchemaError('eva_reels', error);
        } else {
          markNetworkFailure(error, 'reels');
        }
      } else if (data && data.length > 0) {
        markNetworkSuccess('reels');
        const normalized = data.map((r: any) => {
          const author =
            users.find((u) => u.id === (r.user_id || r.author_id || r.authorId)) ||
            (r.author ? normalizeUser(r.author) : undefined);
          return normalizeReel(r, author);
        });

        // Persist to local cache for resilient offline recovery
        saveAllLocalData({ reels: normalized });
        return normalized;
      }
    }
  } catch (err) {
    if (markNetworkFailure(err, 'reels')) {
      console.warn('reelsService.fetchAllReels Supabase notice, reading local cache');
    }
  }

  // Local Storage Fallback Cache (Guarantees Strict Persistence & Zero Reset)
  const local = loadAllLocalData();
  return local.reels || [];
}

/**
 * Fetch user-specific reels for Profile Screen
 */
export async function fetchUserReels(userId: string, users: EvaUser[] = []): Promise<EvaReel[]> {
  const config = getStoredConfig();
  const client = getSupabaseClient(config);

  try {
    if (
      config.mode === 'live' &&
      client &&
      userId &&
      !isTableUnsupported('eva_reels') &&
      !shouldSkipNetworkRequest('reels')
    ) {
      const primaryCol = !isColumnUnsupported('eva_reels', 'user_id') ? 'user_id' : 'author_id';
      if (!isColumnUnsupported('eva_reels', primaryCol)) {
        const { data, error } = await client
          .from('eva_reels')
          .select('*')
          .eq(primaryCol, userId)
          .order('created_at', { ascending: false })
          .limit(20);

        if (!error && data) {
          markNetworkSuccess('reels');
          const normalized = data.map((r: any) => {
            const author =
              users.find((u) => u.id === userId) || (r.author ? normalizeUser(r.author) : undefined);
            return normalizeReel(r, author);
          });
          return normalized;
        }
        if (error) {
          if (isSchemaMissingError(error)) {
            recordSupabaseSchemaError('eva_reels', error, primaryCol);
          } else {
            markNetworkFailure(error, 'reels');
          }
        }
      }
    }
  } catch (err) {
    if (markNetworkFailure(err, 'reels')) {
      console.warn('reelsService.fetchUserReels Supabase notice');
    }
  }

  // Fallback to filtering local cache
  const local = loadAllLocalData();
  return (local.reels || []).filter((r) => r.authorId === userId || r.author?.id === userId);
}

/**
 * Upload video file to Cloudinary or `eva_videos` storage bucket and insert record to `eva_reels` table
 */
export async function uploadAndCreateReel(
  videoFile: File | string,
  caption: string,
  musicTitle: string | undefined,
  currentUser: EvaUser
): Promise<EvaReel | null> {
  const config = getStoredConfig();
  const client = getSupabaseClient(config);

  let videoUrl = typeof videoFile === 'string' ? stripBase64Url(videoFile) : '';

  // 1. Unified pre-upload AI visual moderation BEFORE uploading
  let resolvedModStatus: ModerationStatus = 'approved';
  let resolvedModReason: string | undefined;

  if (typeof videoFile !== 'string') {
    const visualMod = await moderateMediaBeforeUpload(videoFile, 'reel');
    if (visualMod.aborted || visualMod.decision === 'reject') {
      return null;
    }
    if (visualMod.decision === 'review') {
      resolvedModStatus = 'pending_review';
      resolvedModReason = visualMod.reason_ar || 'تم تحويل المقطع للمراجعة الإدارية.';
    }
    try {
      videoUrl = await uploadVideoToCloudinary(videoFile);
    } catch (cloudErr) {
      console.warn('Cloudinary video upload error, trying Supabase storage:', cloudErr);
      if (client && config.mode === 'live') {
        try {
          const fileExt = videoFile.name.split('.').pop() || 'mp4';
          const fileName = `reel_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${fileExt}`;

          const { data, error } = await client.storage
            .from('eva_videos')
            .upload(fileName, videoFile, { cacheControl: '3600', upsert: true });

          if (!error && data) {
            const { data: publicUrlData } = client.storage.from('eva_videos').getPublicUrl(fileName);
            videoUrl = publicUrlData.publicUrl;
          }
        } catch (uploadErr) {
          console.warn('Supabase storage bucket upload error:', uploadErr);
        }
      }
    }
  }

  if (!videoUrl) {
    return null;
  }

  const newReelId = `reel-${Date.now()}`;
  const newReel: EvaReel = {
    id: newReelId,
    authorId: currentUser.id,
    author: currentUser,
    videoUrl,
    caption: caption.trim() || 'Bishot جديد في مجتمع BISHO ✦',
    musicTitle: musicTitle?.trim() || `صوت أصلي - ${currentUser.username} 🎵`,
    likesCount: 1,
    commentsCount: 0,
    sharesCount: 0,
    isLikedByMe: true,
    createdAt: new Date().toISOString(),
    comments: [],
    moderationStatus: resolvedModStatus,
    moderation_status: resolvedModStatus,
    moderationReason: resolvedModReason,
    moderation_reason: resolvedModReason,
  };

  // 2. Insert record to Supabase `eva_reels` table
  if (client && config.mode === 'live') {
    try {
      const baseRow = {
        id: newReel.id,
        author_id: currentUser.id,
        video_url: videoUrl,
        caption: newReel.caption,
        music_title: newReel.musicTitle,
        likes_count: 1,
        comments_count: 0,
        shares_count: 0,
        created_at: newReel.createdAt,
      };
      const { error: insErr } = await client.from('eva_reels').insert([
        {
          ...baseRow,
          moderation_status: resolvedModStatus,
          moderation_reason: resolvedModReason || null,
        },
      ]);
      if (insErr && (insErr.code === 'PGRST204' || insErr.code === '42703')) {
        await client.from('eva_reels').insert([baseRow]);
      }
    } catch (dbErr) {
      console.error('Supabase DB insert error for reel:', dbErr);
    }
  }

  // 3. Update local cache (Strict Persistence)
  const local = loadAllLocalData();
  const updatedReels = [newReel, ...(local.reels || [])];
  saveAllLocalData({ reels: updatedReels });

  return newReel;
}

/**
 * Subscribe to Realtime postgres_changes on `eva_reels`
 */
export function subscribeToReelsRealtime(
  client: SupabaseClient | null,
  onReelInsert: (reel: EvaReel) => void
): () => void {
  if (!client) return () => {};

  try {
    const channel = client
      .channel('public:eva_reels_realtime')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'eva_reels' },
        (payload) => {
          if (payload.new) {
            const newReel = normalizeReel(payload.new);
            onReelInsert(newReel);
          }
        }
      )
      .subscribe();

    return () => {
      try {
        client.removeChannel(channel);
      } catch (err) {
        console.warn('Realtime reels channel cleanup warning:', err);
      }
    };
  } catch (err) {
    console.warn('subscribeToReelsRealtime setup error:', err);
    return () => {};
  }
}
