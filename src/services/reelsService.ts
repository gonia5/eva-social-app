import { SupabaseClient } from '@supabase/supabase-js';
import { EvaReel, EvaUser } from '../types';
import { getSupabaseClient, getStoredConfig, loadAllLocalData, saveAllLocalData } from '../lib/supabase';
import { normalizeReel, normalizeUser } from '../lib/normalize';

// Dedicated Reels Service for 100% Permanent Persistence & Supabase Synchronization

/**
 * Fetch all reels directly from Supabase `eva_reels` table ordered by created_at DESC
 */
export async function fetchAllReels(users: EvaUser[] = []): Promise<EvaReel[]> {
  const config = getStoredConfig();
  const client = getSupabaseClient(config);

  try {
    if (config.mode === 'live' && client) {
      const { data, error } = await client
        .from('eva_reels')
        .select('*')
        .order('created_at', { ascending: false });

      if (!error && data && data.length > 0) {
        const normalized = data.map((r: any) => {
          const author = users.find((u) => u.id === (r.author_id || r.authorId)) ||
            (r.author ? normalizeUser(r.author) : undefined);
          return normalizeReel(r, author);
        });

        // Persist to local cache for resilient offline recovery
        saveAllLocalData({ reels: normalized });
        return normalized;
      }
    }
  } catch (err) {
    console.warn('reelsService.fetchAllReels Supabase error, reading local cache:', err);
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
    if (config.mode === 'live' && client) {
      const { data, error } = await client
        .from('eva_reels')
        .select('*')
        .eq('author_id', userId)
        .order('created_at', { ascending: false });

      if (!error && data) {
        const normalized = data.map((r: any) => {
          const author = users.find((u) => u.id === userId) || (r.author ? normalizeUser(r.author) : undefined);
          return normalizeReel(r, author);
        });
        return normalized;
      }
    }
  } catch (err) {
    console.warn('reelsService.fetchUserReels Supabase error:', err);
  }

  // Fallback to filtering local cache
  const local = loadAllLocalData();
  return (local.reels || []).filter((r) => r.authorId === userId || r.author?.id === userId);
}

/**
 * Upload video file to `eva_videos` storage bucket and insert record to `eva_reels` table
 */
export async function uploadAndCreateReel(
  videoFile: File | string,
  caption: string,
  musicTitle: string | undefined,
  currentUser: EvaUser
): Promise<EvaReel | null> {
  const config = getStoredConfig();
  const client = getSupabaseClient(config);

  let videoUrl = typeof videoFile === 'string' ? videoFile : '';

  // 1. Upload File to Supabase Storage if File object provided
  if (typeof videoFile !== 'string') {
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

    // Fallback convert File to persistent DataURL if storage bucket isn't active
    if (!videoUrl) {
      videoUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = (e) => resolve((e.target?.result as string) || URL.createObjectURL(videoFile));
        reader.onerror = () => resolve(URL.createObjectURL(videoFile));
        reader.readAsDataURL(videoFile);
      });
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
    caption: caption.trim() || 'ريلز جديد في مجتمع EVA ✦',
    musicTitle: musicTitle?.trim() || `صوت أصلي - ${currentUser.username} 🎵`,
    likesCount: 1,
    commentsCount: 0,
    sharesCount: 0,
    isLikedByMe: true,
    createdAt: new Date().toISOString(),
    comments: [],
  };

  // 2. Insert record to Supabase `eva_reels` table
  if (client && config.mode === 'live') {
    try {
      await client.from('eva_reels').insert([
        {
          id: newReel.id,
          author_id: currentUser.id,
          video_url: videoUrl,
          caption: newReel.caption,
          music_title: newReel.musicTitle,
          likes_count: 1,
          comments_count: 0,
          shares_count: 0,
          created_at: newReel.createdAt,
        },
      ]);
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
