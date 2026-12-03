import { EvaReel, EvaUser } from '../types';
import {
  getSupabaseClient,
  getStoredConfig,
  getStoredUserLikedReels,
  safeSetItem,
  sanitizeForCache,
} from '../lib/supabase';
import { normalizeReel, normalizeUser, isPixabayOrExternalItem } from '../lib/normalize';

import { uploadVideoToCloudinary } from './cloudinaryService';
import { moderateMediaBeforeUpload, ModerationStatus } from '../lib/mediaModeration';
import {
  isSchemaMissingError,
  isTableUnsupported,
  markNetworkFailure,
  markNetworkSuccess,
  recordSupabaseSchemaError,
  shouldSkipNetworkRequest,
  stripKnownUnsupportedColumns,
} from '../lib/supabaseResilience';

export const EVA_SAVED_REELS_KEY = 'eva_saved_reels';
export const EVA_PERMANENT_REELS_KEY = 'eva_permanent_reels';

export const RELIABLE_REEL_FALLBACK_VIDEOS: string[] = [];

export const DEFAULT_SAFE_REEL_VIDEO = '';

export function getFallbackVideoUrl(_reelId?: string | number): string {
  return '';
}

export function sanitizeReelVideoUrl(url?: string, _reelId?: string | number): string {
  if (!url || typeof url !== 'string' || !url.trim()) {
    return '';
  }
  return url.trim();
}

export function ensureValidReelUrl(reel: EvaReel, index = 0): EvaReel {
  if (!reel) return reel;
  const raw = reel.videoUrl || (reel as any).video_url;
  let finalUrl = typeof raw === 'string' ? sanitizeReelVideoUrl(raw.trim(), reel.id || index) : '';

  // If it's a relative path in Supabase storage (e.g. 1791359258016_aarp2l.mp4)
  if (finalUrl && !finalUrl.startsWith('http') && !finalUrl.startsWith('blob:') && !finalUrl.startsWith('data:')) {
    const config = getStoredConfig();
    const supabase = getSupabaseClient(config);
    if (supabase) {
      const cleanPath = finalUrl.replace(/^eva_videos\//, '');
      const { data } = supabase.storage.from('eva_videos').getPublicUrl(cleanPath);
      if (data?.publicUrl) {
        finalUrl = data.publicUrl;
      }
    }
  }

  return {
    ...reel,
    videoUrl: finalUrl,
    video_url: finalUrl,
  } as any;
}

const MOCK_REEL_IDS = new Set(['reel-1', 'reel-2', 'usr-ton', 'usr-sara']);

function isNotMockReel(r: any): boolean {
  if (!r) return false;
  if (isPixabayOrExternalItem(r)) return false;
  if (MOCK_REEL_IDS.has(String(r.id))) return false;
  if (r.authorId && MOCK_REEL_IDS.has(String(r.authorId))) return false;
  if (r.author?.id && MOCK_REEL_IDS.has(String(r.author.id))) return false;
  if (r.author?.username && (r.author.username === 'تون' || r.author.username === 'سارة' || r.author.username === 'haser' || r.author.username === 'Graufilter')) return false;
  return true;
}

/**
 * Read permanent reels from localStorage ('eva_permanent_reels')
 */
export function getPermanentReels(): EvaReel[] {
  try {
    const raw = localStorage.getItem(EVA_PERMANENT_REELS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.filter(isNotMockReel).map((r, i) => {
          let url = r.videoUrl || (r as any).video_url;
          // Clean expired blob URLs on browser reload
          if (typeof url === 'string' && url.startsWith('blob:')) {
            url = DEFAULT_SAFE_REEL_VIDEO;
          }
          return ensureValidReelUrl({ ...r, videoUrl: url, video_url: url }, i);
        });
      }
    }
  } catch (err) {
    console.warn('Error reading from eva_permanent_reels:', err);
  }
  return [];
}

/**
 * Save reel permanently into 'eva_permanent_reels' in localStorage
 */
export function savePermanentReel(reel: EvaReel): void {
  try {
    const cleanReel = sanitizeForCache(ensureValidReelUrl(reel));
    const existing = getPermanentReels();
    const updated = [cleanReel, ...existing.filter((r) => String(r.id) !== String(cleanReel.id))].slice(0, 15);
    const str = JSON.stringify(updated);
    safeSetItem(EVA_PERMANENT_REELS_KEY, str);
    safeSetItem(EVA_SAVED_REELS_KEY, str);
    try {
      localStorage.removeItem('eva_reels_cache');
    } catch {}
  } catch {}
}

/**
 * Merges permanent reels with an existing reel list to guarantee persistence across accounts
 */
export function mergePermanentReels(currentReels: EvaReel[]): EvaReel[] {
  const perm = getPermanentReels();
  const validCurrent = currentReels.filter(isNotMockReel);
  if (perm.length === 0) {
    return validCurrent.map((r, i) => ensureValidReelUrl(r, i));
  }

  const existingIds = new Set(validCurrent.map((r) => String(r.id)));
  const missingPermReels = perm.filter((r) => !existingIds.has(String(r.id)));

  const merged = [...missingPermReels, ...validCurrent].map((r, i) => ensureValidReelUrl(r, i));
  return merged;
}

/**
 * Validate that video URL is a valid playable string.
 */
export function isCleanCloudUrl(url?: string): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  return trimmed.length > 0 && !trimmed.startsWith('blob:');
}

/**
 * Read locally saved reels synchronously (combines permanent reels and saved reels)
 */
export function getLocalSavedReels(): EvaReel[] {
  const permanentList = getPermanentReels();

  try {
    const raw = localStorage.getItem(EVA_SAVED_REELS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const validated = parsed.filter(isNotMockReel).map((r, i) => {
          let url = r.videoUrl || (r as any).video_url;
          if (typeof url === 'string' && url.startsWith('blob:')) {
            url = DEFAULT_SAFE_REEL_VIDEO;
          }
          return ensureValidReelUrl({ ...r, videoUrl: url, video_url: url }, i);
        });
        return mergePermanentReels(validated);
      }
    }
  } catch (err) {
    console.warn('Error reading from eva_saved_reels in localStorage:', err);
  }

  if (permanentList.length > 0) {
    return permanentList;
  }

  return [];
}

/**
 * Save reels array into localStorage under eva_saved_reels and eva_permanent_reels
 */
export function setLocalSavedReels(reels: EvaReel[]): void {
  try {
    if (Array.isArray(reels)) {
      const sanitized = sanitizeForCache(reels.map((r, i) => ensureValidReelUrl(r, i)));
      const str = JSON.stringify(sanitized);
      safeSetItem(EVA_SAVED_REELS_KEY, str);
      safeSetItem(EVA_PERMANENT_REELS_KEY, str);
      try {
        localStorage.removeItem('eva_reels_cache');
      } catch {}
    }
  } catch {}
}

/**
 * Permanent Dual-Storage Loader & Global Feed Fetcher:
 * 1. Checks Supabase reels table globally for all users (order by created_at DESC).
 * 2. Merges with local optimistic reels so background syncs are never lost.
 * 3. Updates localStorage cache with fresh cloud records.
 * 4. Guarantees videos are immediately visible on all phones and devices.
 */
export async function loadDualStorageReels(users: EvaUser[] = []): Promise<EvaReel[]> {
  const localReels = getLocalSavedReels();
  const config = getStoredConfig();
  const client = getSupabaseClient(config);

  const activeUser = JSON.parse(localStorage.getItem('eva_session_user') || 'null');

  if (client && !shouldSkipNetworkRequest('reels')) {
    try {
      let data: any[] | null = null;
      let reelsError: any = null;

      // 1. Query 'reels' table first as Single Source of Truth
      if (!isTableUnsupported('reels')) {
        const res = await client
          .from('reels')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(20);
        data = res.data;
        reelsError = res.error;
        if (reelsError) {
          if (isSchemaMissingError(reelsError)) {
            recordSupabaseSchemaError('reels', reelsError);
          } else {
            markNetworkFailure(reelsError, 'reels');
          }
        } else {
          markNetworkSuccess('reels');
        }
      }

      // 2. Fallback to 'eva_reels' if reels is empty or table had error
      if ((reelsError || !data || data.length === 0) && !isTableUnsupported('eva_reels') && !shouldSkipNetworkRequest('reels')) {
        const { data: evaReels, error: evaError } = await client
          .from('eva_reels')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(20);
        if (evaError) {
          if (isSchemaMissingError(evaError)) {
            recordSupabaseSchemaError('eva_reels', evaError);
          } else {
            markNetworkFailure(evaError, 'reels');
          }
        } else if (evaReels && evaReels.length > 0) {
          markNetworkSuccess('reels');
          data = evaReels;
        }
      }

      if (data && data.length > 0) {
        // Pre-load all likes for activeUser in one batch query
        let userLikedReelIds = new Set<string>();
        if (activeUser?.id) {
          let { data: userLikes, error } = await client
            .from('eva_reel_likes')
            .select('reel_id')
            .eq('user_id', String(activeUser.id))
            .limit(20);

          if (error && error.message.includes('schema cache')) {
            const fb = await client
              .from('reel_likes')
              .select('reel_id')
              .eq('user_id', String(activeUser.id))
              .limit(20);
            userLikes = fb.data;
          }

          if (userLikes) {
            userLikedReelIds = new Set(userLikes.map((l: any) => String(l.reel_id)));
          }
        }

        const uid = activeUser?.id || 'guest';
        const userLikedReelsSet = getStoredUserLikedReels(uid);

        const fetchedReels: EvaReel[] = data
          .map((r: any, idx: number) => {
            const author =
              users.find((u) => u.id === (r.author_id || r.authorId || r.user_id)) ||
              (r.author ? normalizeUser(r.author) : undefined);
            const normalized = normalizeReel(r, author);
            const rawLikedBy = Array.isArray(r.likedBy) ? r.likedBy : (Array.isArray(r.liked_by) ? r.liked_by : []);
            const isLiked = Boolean(
              userLikedReelsSet.has(String(r.id)) ||
              userLikedReelIds.has(String(r.id)) ||
              (activeUser?.id && rawLikedBy.includes(activeUser.id)) ||
              r.isLikedByMe ||
              r.isLiked ||
              (r as any).is_liked
            );
            const realCount = typeof r.likes_count === 'number' ? r.likes_count : (normalized.likesCount || 0);

            let videoSrc = r.video_url || r.videoUrl || '';
            if (videoSrc && !videoSrc.startsWith('http') && !videoSrc.startsWith('blob:') && !videoSrc.startsWith('data:')) {
              const cleanPath = videoSrc.replace(/^eva_videos\//, '');
              const { data: pubData } = client.storage.from('eva_videos').getPublicUrl(cleanPath);
              if (pubData?.publicUrl) {
                videoSrc = pubData.publicUrl;
              }
            }

            const complete: EvaReel = {
              ...normalized,
              videoUrl: videoSrc,
              video_url: videoSrc,
              isLikedByMe: isLiked,
              isLiked: isLiked,
              is_liked: isLiked,
              likesCount: realCount,
              likes_count: realCount,
              likedBy: isLiked && activeUser?.id && !rawLikedBy.includes(activeUser.id)
                ? [...rawLikedBy, activeUser.id]
                : rawLikedBy,
            } as any;
            return ensureValidReelUrl(complete, idx);
          });

        if (fetchedReels.length > 0) {
          // Preserve local optimistic reels that haven't synced to cloud yet
          const localSaved = getLocalSavedReels();
          const unsynced = localSaved.filter(
            (loc) => !fetchedReels.some((rem) => String(rem.id) === String(loc.id))
          );
          const combined = [...unsynced, ...fetchedReels].map((r, i) => ensureValidReelUrl(r, i));
          setLocalSavedReels(combined);
          return combined;
        }
      }
    } catch (err) {
      console.warn('Supabase fetch failed in loadDualStorageReels, falling back to clean cache:', err);
    }
  }

  return localReels;
}

/**
 * Background Asynchronous Supabase Sync (Non-blocking):
 * Runs the actual Supabase Storage upload in the background with a 15-second safety timeout.
 */
export const uploadToSupabaseBackground = async (
  file: File,
  reelId: string,
  caption?: string,
  currentUser?: EvaUser | null
): Promise<string | null> => {
  try {
    const visualMod = await moderateMediaBeforeUpload(file, 'reel');
    if (visualMod.aborted || visualMod.decision === 'reject') {
      return null;
    }
    const resolvedModStatus: ModerationStatus =
      visualMod.decision === 'review' ? 'pending_review' : 'approved';
    const resolvedModReason =
      visualMod.decision === 'review' ? visualMod.reason_ar : undefined;

    const config = getStoredConfig();
    const supabase = getSupabaseClient(config);

    let publicUrl = '';
    try {
      publicUrl = (await uploadVideoToCloudinary(file)) || '';
    } catch (cloudErr) {
      console.warn('Cloudinary upload error in background, trying Supabase fallback:', cloudErr);
      if (supabase && config.mode === 'live') {
        const fileName = `${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '')}`;
        const { data, error } = (await Promise.race([
          supabase.storage
            .from('eva_videos')
            .upload(fileName, file, { cacheControl: '3600', upsert: true }),
          new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout')), 15000)),
        ])) as any;

        if (!error && data?.path) {
          const { data: urlData } = supabase.storage.from('eva_videos').getPublicUrl(data.path);
          publicUrl = urlData?.publicUrl || '';
        }
      }
    }

    if (publicUrl) {
      const activeUser =
        currentUser || JSON.parse(localStorage.getItem('eva_session_user') || 'null');
      const displayName = activeUser?.name || activeUser?.username || 'عضو EVA';
      const defaultMusic = `صوت أصلي - ${displayName} 🎵`;

      const baseRow: Record<string, any> = {
        id: reelId,
        video_url: publicUrl,
        caption: caption || '',
        user_id: activeUser?.id,
        user_name: displayName,
        user_avatar: activeUser?.avatar || '',
        audio_name: defaultMusic,
        music_title: defaultMusic,
        likes_count: 0,
        views_count: 0,
        comments_count: 0,
        shares_count: 0,
        created_at: new Date().toISOString(),
      };
      const row = {
        ...baseRow,
        moderation_status: resolvedModStatus,
        moderation_reason: resolvedModReason || null,
      };

      if (supabase && config.mode === 'live' && !shouldSkipNetworkRequest('reels')) {
        const cleanReelsRow = stripKnownUnsupportedColumns('reels', row);
        const { error: insertErr } = await supabase.from('reels').insert(cleanReelsRow);
        if (insertErr) {
          recordSupabaseSchemaError('reels', insertErr);
        }
        if (!isTableUnsupported('eva_reels')) {
          const cleanEvaRow = stripKnownUnsupportedColumns('eva_reels', row);
          const { error: evaErr } = await supabase.from('eva_reels').insert(cleanEvaRow);
          if (evaErr && isSchemaMissingError(evaErr)) {
            recordSupabaseSchemaError('eva_reels', evaErr);
            await Promise.resolve(
              supabase.from('eva_reels').insert(stripKnownUnsupportedColumns('eva_reels', baseRow))
            ).catch(() => {});
          }
        }
      }

      // Update local storage permanent reel with Cloudinary URL
      const saved = getPermanentReels();
      const updated = saved.map((r) =>
        r.id === reelId
          ? {
              ...r,
              videoUrl: publicUrl,
              moderationStatus: resolvedModStatus,
              moderation_status: resolvedModStatus,
              moderationReason: resolvedModReason,
            }
          : r
      );
      localStorage.setItem(EVA_PERMANENT_REELS_KEY, JSON.stringify(updated));
      localStorage.setItem(EVA_SAVED_REELS_KEY, JSON.stringify(updated));

      return publicUrl;
    }
  } catch (err) {
    console.warn('Background reel upload failure:', err);
  }
  return null;
};

/**
 * Bulletproof Non-blocking Upload & Insert:
 * 1. Generates local object URL immediately for instant UI display (0ms latency).
 * 2. Launches background asynchronous upload without blocking the UI.
 * 3. Returns new reel immediately.
 */
export async function bulletproofUploadAndInsertReel(
  videoFile: File | string,
  caption: string,
  musicTitle: string | undefined,
  currentUser?: EvaUser | null
): Promise<EvaReel> {
  const activeUser = currentUser || JSON.parse(localStorage.getItem('eva_session_user') || 'null');

  if (!activeUser || !activeUser.id) {
    throw new Error('يرجى تسجيل الدخول أولاً');
  }

  const config = getStoredConfig();
  const client = getSupabaseClient(config);

  const newReelId = `reel-${Date.now()}`;
  let videoUrl = '';

  if (typeof videoFile !== 'string') {
    // Generate immediate high-performance object URL
    videoUrl = URL.createObjectURL(videoFile);
    // Run background upload asynchronously (fire-and-forget)
    void uploadToSupabaseBackground(videoFile, newReelId, caption, activeUser);
  } else {
    videoUrl = videoFile.trim();
  }
  const audioName = musicTitle?.trim() || `صوت أصلي - ${activeUser.username || activeUser.name || 'عضو إيفا'} 🎵`;
  const captionText = caption.trim() || '';

  // Prepare payload
  const reelData: Record<string, any> = {
    user_id: activeUser.id,
    user_name: activeUser.name || activeUser.username || 'عضو إيفا',
    user_avatar: activeUser.avatar_url || activeUser.avatar || '',
    video_url: videoUrl,
    caption: captionText,
    audio_name: audioName,
    likes_count: 0,
    views_count: 0,
    comments_count: 0,
    created_at: new Date().toISOString(),
  };

  let savedId = newReelId;
  let insertErrorObj: any = null;

  try {
    if (client && config.mode === 'live') {
      const { data: insertedRows, error: insertError } = await client
        .from('eva_reels')
        .insert([reelData])
        .select();

      if (insertError) {
        insertErrorObj = insertError;
        console.warn('Initial schema insert failed, trying adaptive schema payload:', insertError.message);

        const adaptiveData: Record<string, any> = {
          ...reelData,
          id: newReelId,
          author_id: activeUser.id,
          music_title: audioName,
          shares_count: 0,
        };

        const { data: adaptiveRows, error: adaptiveError } = await client
          .from('eva_reels')
          .insert([adaptiveData])
          .select();

        if (!adaptiveError) {
          insertErrorObj = null;
          if (adaptiveRows && adaptiveRows[0]?.id) {
            savedId = String(adaptiveRows[0].id);
          }
        } else {
          insertErrorObj = adaptiveError;
          console.warn('Adaptive insert failed, trying minimal payload:', adaptiveError.message);

          const minimalData = {
            video_url: videoUrl,
            caption: captionText,
            created_at: reelData.created_at,
            ...(adaptiveError.message.includes('author_id')
              ? { author_id: activeUser.id }
              : { user_id: activeUser.id }),
          };

          const { data: minRows, error: minError } = await client
            .from('eva_reels')
            .insert([minimalData])
            .select();

          if (!minError) {
            insertErrorObj = null;
            if (minRows && minRows[0]?.id) {
              savedId = String(minRows[0].id);
            }
          } else {
            insertErrorObj = minError;
          }
        }
      } else if (insertedRows && insertedRows[0]?.id) {
        savedId = String(insertedRows[0].id);
      }
    }
  } catch (err: any) {
    insertErrorObj = err;
  }

  if (insertErrorObj) {
    console.error('Supabase DB insert error in bulletproofUploadAndInsertReel:', insertErrorObj);
    const detail = insertErrorObj.message || (typeof insertErrorObj === 'object' ? JSON.stringify(insertErrorObj) : String(insertErrorObj));
    throw new Error(`فشل إدراج Bishot في قاعدة البيانات: ${detail}`);
  }

  const newReel: EvaReel = {
    id: savedId,
    authorId: activeUser.id,
    author: activeUser,
    videoUrl,
    caption: captionText || 'Bishot جديد في مجتمع BISHO ✦',
    musicTitle: audioName,
    likesCount: 0,
    commentsCount: 0,
    sharesCount: 0,
    isLikedByMe: false,
    createdAt: reelData.created_at,
    comments: [],
  };

  // 3. Immediately update clean cache in localStorage
  const currentSaved = getLocalSavedReels();
  const updatedSaved = [newReel, ...currentSaved.filter((r) => r.id !== newReel.id)];
  setLocalSavedReels(updatedSaved);

  return newReel;
}

/**
 * Filter reels for a specific user profile
 */
export function getUserProfileReels(userId: string, allReels: EvaReel[]): EvaReel[] {
  const source = allReels && allReels.length > 0 ? allReels : getLocalSavedReels();
  return source.filter((r) => r.authorId === userId || r.author?.id === userId);
}

/**
 * Silent Background Cloud Synchronization (Optimistic Publishing Engine):
 * Uploads reel video to Supabase Storage bucket 'eva_videos' in the background with timeout.
 * Inserts or updates the record in 'eva_reels' and notifies the UI once permanent cloud URL is ready.
 */
export async function syncReelToCloudSilently(
  reel: EvaReel,
  videoFile: File | string,
  currentUser: EvaUser,
  onSynced?: (cloudUrl: string) => void
): Promise<boolean> {
  const config = getStoredConfig();
  const client = getSupabaseClient(config);

  if (!client || config.mode !== 'live') {
    return false;
  }

  try {
    let cloudUrl = '';

    if (typeof videoFile !== 'string') {
      const fileExt = videoFile.name?.split('.').pop() || 'mp4';
      const filePath = `${currentUser.id}/${Date.now()}_${Math.random().toString(36).substring(2, 6)}.${fileExt}`;

      const uploadTask = client.storage
        .from('eva_videos')
        .upload(filePath, videoFile, {
          cacheControl: '3600',
          contentType: videoFile.type || 'video/mp4',
          upsert: true,
        });

      // Strict timeout: 5 seconds max so background never loops or hangs
      const timeoutTask = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Background upload timeout (slow VPN/network)')), 5000)
      );

      const result: any = await Promise.race([uploadTask, timeoutTask]);

      if (result?.data || !result?.error) {
        const { data: publicUrlData } = client.storage
          .from('eva_videos')
          .getPublicUrl(filePath);

        if (publicUrlData?.publicUrl) {
          cloudUrl = publicUrlData.publicUrl;
        }
      }
    } else {
      cloudUrl = videoFile;
    }

    if (!cloudUrl) {
      cloudUrl = DEFAULT_SAFE_REEL_VIDEO;
    }

    // Insert record to Supabase eva_reels
    const displayName = (currentUser as any).name || currentUser.username || 'عضو إيفا';
    const audioName = reel.musicTitle?.trim() || `صوت أصلي - ${displayName} 🎵`;
    const reelData: Record<string, any> = stripKnownUnsupportedColumns('eva_reels', {
      id: reel.id,
      user_id: currentUser.id,
      user_name: displayName,
      user_avatar: (currentUser as any).avatar_url || currentUser.avatar || '',
      video_url: cloudUrl,
      caption: reel.caption || '',
      audio_name: audioName,
      music_title: audioName,
      likes_count: 1,
      views_count: 1,
      comments_count: 0,
      shares_count: 0,
      created_at: reel.createdAt,
    });

    try {
      const { error: upsertErr } = await client.from('eva_reels').upsert([reelData], { onConflict: 'id' });
      if (upsertErr && isSchemaMissingError(upsertErr)) {
        recordSupabaseSchemaError('eva_reels', upsertErr);
        await client.from('eva_reels').insert([{
          id: reel.id,
          user_id: currentUser.id,
          video_url: cloudUrl,
          caption: reel.caption || '',
          created_at: reel.createdAt,
        }]);
      }
    } catch (insertErr) {
      console.warn('Background db insert retry note:', insertErr);
    }

    if (cloudUrl && onSynced) {
      onSynced(cloudUrl);
    }

    console.log('Reel successfully synchronized to cloud in background:', reel.id, cloudUrl);
    return true;
  } catch (err) {
    console.warn('Background reel sync deferred (VPN / network stall):', err);
    return false;
  }
}
