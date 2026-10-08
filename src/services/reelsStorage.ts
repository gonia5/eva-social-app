import { EvaReel, EvaUser } from '../types';
import { getSupabaseClient, getStoredConfig } from '../lib/supabase';
import { normalizeReel, normalizeUser } from '../lib/normalize';
import { INITIAL_REELS } from '../lib/initialData';

export const EVA_SAVED_REELS_KEY = 'eva_saved_reels';

/**
 * Filter out invalid temporary blob or data URLs to ensure universal cross-device playback
 */
function isCleanCloudUrl(url?: string): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (trimmed === '') return false;
  if (trimmed.startsWith('blob:') || trimmed.startsWith('data:')) return false;
  return true;
}

/**
 * Read locally saved reels synchronously (Filtering out any legacy temporary blob URLs)
 */
export function getLocalSavedReels(): EvaReel[] {
  try {
    const raw = localStorage.getItem(EVA_SAVED_REELS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        // Exclude any temporary local blob URLs that cannot play on other devices
        const valid = parsed.filter((r) => isCleanCloudUrl(r.videoUrl));
        if (valid.length > 0) {
          return valid;
        }
      }
    }
  } catch (err) {
    console.warn('Error reading from eva_saved_reels in localStorage:', err);
  }

  // Fallback to initial seed reels with verified cloud URLs
  const cleanInitial = (INITIAL_REELS || []).filter((r) => isCleanCloudUrl(r.videoUrl));
  if (cleanInitial.length > 0) {
    try {
      localStorage.setItem(EVA_SAVED_REELS_KEY, JSON.stringify(cleanInitial));
    } catch {}
    return cleanInitial;
  }

  return [];
}

/**
 * Save reels array into localStorage under eva_saved_reels (Clean cloud URLs only)
 */
export function setLocalSavedReels(reels: EvaReel[]): void {
  try {
    if (Array.isArray(reels)) {
      const cleanReels = reels.filter((r) => isCleanCloudUrl(r.videoUrl));
      localStorage.setItem(EVA_SAVED_REELS_KEY, JSON.stringify(cleanReels));
    }
  } catch (err) {
    console.error('Error saving to eva_saved_reels in localStorage:', err);
  }
}

/**
 * Permanent Dual-Storage Loader & Global Feed Fetcher:
 * 1. Checks Supabase eva_reels table globally for all users (order by created_at DESC).
 * 2. Filters out any temporary blob URLs.
 * 3. Updates localStorage cache with fresh cloud records.
 * 4. Guarantees videos are immediately visible on all phones and devices.
 */
export async function loadDualStorageReels(users: EvaUser[] = []): Promise<EvaReel[]> {
  const localReels = getLocalSavedReels();
  const config = getStoredConfig();
  const client = getSupabaseClient(config);

  const activeUser = JSON.parse(localStorage.getItem('eva_session_user') || 'null');

  if (client && config.mode === 'live') {
    try {
      // Global feed fetch: all reels across all users ordered by creation date
      const { data, error } = await client
        .from('eva_reels')
        .select('*')
        .order('created_at', { ascending: false });

      if (!error && data && data.length > 0) {
        // Pre-load all likes for activeUser in one batch query
        let userLikedReelIds = new Set<string>();
        if (activeUser?.id) {
          const { data: userLikes } = await client
            .from('eva_reel_likes')
            .select('reel_id')
            .eq('user_id', String(activeUser.id));

          if (userLikes) {
            userLikedReelIds = new Set(userLikes.map((l: any) => String(l.reel_id)));
          }
        }

        const fetchedReels: EvaReel[] = data
          .filter((r: any) => isCleanCloudUrl(r.video_url || r.videoUrl))
          .map((r: any) => {
            const author =
              users.find((u) => u.id === (r.author_id || r.authorId)) ||
              (r.author ? normalizeUser(r.author) : undefined);
            const normalized = normalizeReel(r, author);
            const isLiked = userLikedReelIds.has(String(r.id)) || userLikedReelIds.has(String(normalized.id));
            const realCount = typeof r.likes_count === 'number' ? r.likes_count : (normalized.likesCount || 0);

            return {
              ...normalized,
              isLikedByMe: isLiked,
              is_liked: isLiked,
              likesCount: realCount,
              likes_count: realCount,
            } as any;
          });

        if (fetchedReels.length > 0) {
          setLocalSavedReels(fetchedReels);
          return fetchedReels;
        }
      }
    } catch (err) {
      console.warn('Supabase fetch failed in loadDualStorageReels, falling back to clean cache:', err);
    }
  }

  return localReels;
}

/**
 * Bulletproof Upload & Insert:
 * 1. Strictly bans blob: and data: URLs.
 * 2. Uploads real video file directly to Supabase Storage bucket 'eva_videos'.
 * 3. Extracts permanent public URL.
 * 4. Inserts record into eva_reels table in Supabase.
 * 5. Returns new reel with permanent cloud URL.
 */
export async function bulletproofUploadAndInsertReel(
  videoFile: File | string,
  caption: string,
  musicTitle: string | undefined,
  currentUser?: EvaUser | null
): Promise<EvaReel> {
  // Requirement 1: Active user check strictly using currentUser or localStorage session
  const activeUser = currentUser || JSON.parse(localStorage.getItem('eva_session_user') || 'null');

  if (!activeUser || !activeUser.id) {
    throw new Error('يرجى تسجيل الدخول أولاً');
  }

  const config = getStoredConfig();
  const client = getSupabaseClient(config);

  if (!client || config.mode !== 'live') {
    throw new Error('يرجى الاتصال بـ Supabase للتمكن من رفع مقاطع الريلز إلى التخزين السحابي العام.');
  }

  let videoUrl = '';

  // Requirement 2: Bulletproof Storage Upload with activeUser.id & random timestamp path
  if (typeof videoFile !== 'string') {
    const fileExt = videoFile.name?.split('.').pop() || 'mp4';
    const filePath = `${activeUser.id}/${Date.now()}.${fileExt}`;

    // Upload directly to eva_videos bucket
    const { data: uploadData, error: uploadError } = await client.storage
      .from('eva_videos')
      .upload(filePath, videoFile, {
        cacheControl: '3600',
        contentType: videoFile.type || 'video/mp4',
        upsert: true,
      });

    if (uploadError) {
      console.error('Upload Error:', uploadError);
      throw new Error('تعذر رفع الفيديو إلى السحابة، تأكد من حجم الملف والاتصال');
    }

    // Extract permanent public URL
    const { data: publicUrlData } = client.storage
      .from('eva_videos')
      .getPublicUrl(filePath);

    const publicUrl = publicUrlData?.publicUrl;

    if (!publicUrl || !isCleanCloudUrl(publicUrl)) {
      throw new Error('تعذر توليد رابط سحابي عام للفيديو المرفوع.');
    }

    videoUrl = publicUrl;
  } else {
    // String URL provided: strictly ban blob: or data: URLs
    if (!isCleanCloudUrl(videoFile)) {
      throw new Error('الروابط المؤقتة (blob:) محظورة تماماً لأنها لا تعمل على الأجهزة الأخرى. يرجى اختيار ملف فيديو حقيقي.');
    }
    videoUrl = videoFile.trim();
  }

  const newReelId = `reel-${Date.now()}`;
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
  } catch (err: any) {
    insertErrorObj = err;
  }

  if (insertErrorObj) {
    console.error('Supabase DB insert error in bulletproofUploadAndInsertReel:', insertErrorObj);
    throw new Error(`فشل إدراج الريلز في قاعدة البيانات: ${insertErrorObj.message || 'خطأ في تطابق الحقول'}`);
  }

  const newReel: EvaReel = {
    id: savedId,
    authorId: activeUser.id,
    author: activeUser,
    videoUrl,
    caption: captionText || 'ريلز جديد في مجتمع EVA ✦',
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
