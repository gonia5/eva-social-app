import { doc, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { getSupabaseClient } from '../supabaseClient';
import { optimizeCloudinaryVideoUrl, generateCloudinaryVideoPoster, optimizeCloudinaryImage } from './cloudinaryService';
import { compressImage } from '../lib/imageCompression';
import {
  moderateMediaBeforeUpload,
  ModerationStatus,
} from '../lib/mediaModeration';
import { persistPostToSupabase } from '../lib/postPersistence';

// Hardcoded Cloudinary Configuration
export const CLOUD_NAME = 'vpnyjb3i';
export const UPLOAD_PRESET = 'eva.storb';

export interface UploadTask {
  id: string;
  type: 'reels' | 'post' | 'story';
  status: 'uploading' | 'completed' | 'error';
  progress: number;
  previewUrl: string;
  title: string;
  error?: string;
}

type UploadListener = (task: UploadTask | null) => void;
const listeners = new Set<UploadListener>();

let currentTask: UploadTask | null = null;

export const subscribeToUploads = (listener: UploadListener) => {
  listeners.add(listener);
  listener(currentTask);
  return () => {
    listeners.delete(listener);
  };
};

const notify = (task: UploadTask | null) => {
  currentTask = task;
  listeners.forEach((l) => {
    try {
      l(task);
    } catch (e) {
      console.warn('Listener error:', e);
    }
  });

  if (task) {
    if (task.status === 'uploading') {
      window.dispatchEvent(new CustomEvent('eva_upload_start', { detail: task }));
      window.dispatchEvent(new CustomEvent('eva_upload_progress', { detail: task }));
    } else if (task.status === 'completed') {
      window.dispatchEvent(new CustomEvent('eva_upload_complete', { detail: task }));
    } else if (task.status === 'error') {
      window.dispatchEvent(new CustomEvent('eva_upload_error', { detail: task }));
    }
  }
};

/**
 * Direct unsigned upload with real XHR progress tracking
 */
export const uploadWithProgress = (
  file: File | Blob,
  resourceType: 'image' | 'video',
  onProgress: (percent: number) => void
): Promise<string> => {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('upload_preset', UPLOAD_PRESET);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/${resourceType}/upload`);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        // Map upload progress from 15% to 85%
        const percent = Math.round(15 + (event.loaded / event.total) * 70);
        onProgress(percent);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const res = JSON.parse(xhr.responseText);
          if (res.secure_url) {
            resolve(res.secure_url);
          } else {
            reject(new Error('No secure_url returned'));
          }
        } catch {
          reject(new Error('Invalid response from Cloudinary'));
        }
      } else {
        try {
          const res = JSON.parse(xhr.responseText);
          reject(new Error(res.error?.message || `Upload failed with status ${xhr.status}`));
        } catch {
          reject(new Error(`Upload failed with status ${xhr.status}`));
        }
      }
    };

    xhr.onerror = () => {
      reject(new Error('Network error during upload'));
    };

    xhr.send(formData);
  });
};

export interface StartUploadOptions {
  type: 'post' | 'reels' | 'story';
  file?: File | null;
  alreadyModerated?: boolean;
  moderationStatus?: ModerationStatus;
  moderationReason?: string;
  previewUrl?: string;
  caption?: string;
  storyText?: string;
  storyBgIndex?: number;
  user: {
    id: string;
    username: string;
    avatar?: string;
  };
  onSuccess?: (item: any) => void;
  updateUserXp?: (userId: string, xp: number, reason: string) => void;
}

export const startBackgroundUpload = async (options: StartUploadOptions) => {
  const taskId = crypto.randomUUID();
  const title =
    options.type === 'reels'
      ? 'جاري نشر Bishot...'
      : options.type === 'story'
      ? 'جاري نشر القصة...'
      : 'جاري نشر المنشور...';

  const preview = options.previewUrl || (options.file ? URL.createObjectURL(options.file) : '');

  const task: UploadTask = {
    id: taskId,
    type: options.type,
    status: 'uploading',
    progress: 15,
    previewUrl: preview,
    title,
  };
  notify(task);

  try {
    let mediaUrl = '';
    let resolvedModStatus: ModerationStatus = options.moderationStatus || 'approved';
    let resolvedModReason: string | undefined = options.moderationReason;

    if (options.file) {
      const isVideoFile = options.file.type.startsWith('video/') || options.type === 'reels';
      const resourceType = isVideoFile ? 'video' : 'image';
      if (!options.alreadyModerated) {
        const ctx = options.type === 'reels' ? 'reel' : options.type === 'story' ? 'story' : 'post';
        const visualMod = await moderateMediaBeforeUpload(options.file, ctx);
        if (visualMod.aborted || visualMod.decision === 'reject') {
          notify(null);
          throw new Error(visualMod.reason_ar || 'المحتوى مخالف لسياسة التطبيق.');
        }
        if (visualMod.decision === 'review') {
          resolvedModStatus = 'pending_review';
          resolvedModReason = visualMod.reason_ar;
        }
      }
      const fileToUpload =
        resourceType === 'image' && options.file.type.startsWith('image/')
          ? await compressImage(options.file)
          : options.file;
      mediaUrl = await uploadWithProgress(fileToUpload, resourceType, (prog) => {
        notify({ ...task, progress: prog });
      });
    }

    notify({ ...task, progress: 90 });

    const authorId = options.user.id;
    const authorName = options.user.username;
    const authorAvatar = options.user.avatar || '';

    if (options.type === 'post') {
      const postId = crypto.randomUUID();
      const optimizedUrl = optimizeCloudinaryImage(mediaUrl);
      const createdAtIso = new Date().toISOString();
      const mediaType: 'image' | 'video' | 'none' = optimizedUrl
        ? options.file?.type.startsWith('video/')
          ? 'video'
          : 'image'
        : 'none';

      let persistedRow: Record<string, any> | null = null;
      const supabase = getSupabaseClient();
      if (supabase) {
        const persistRes = await persistPostToSupabase(supabase, {
          id: postId,
          authorId,
          authorName,
          authorHandle: `@${String(authorName || 'user').replace(/\s+/g, '_')}`,
          authorAvatar: authorAvatar || null,
          content: (options.caption || '').trim(),
          mediaUrl: optimizedUrl || null,
          mediaType,
          category: 'general',
          tags: ['EVA_Post'],
          createdAt: createdAtIso,
          moderationStatus: resolvedModStatus,
          moderationReason: resolvedModReason || null,
          isReel: false,
        });

        if (!persistRes.ok || !persistRes.data) {
          throw new Error(persistRes.errorMessage || 'تعذر حفظ المنشور في قاعدة البيانات');
        }
        persistedRow = persistRes.data;
      }

      const confirmedPostId = String(persistedRow?.id || postId);
      const postPayload = {
        id: confirmedPostId,
        user_id: authorId,
        author_id: authorId,
        username: authorName,
        user_avatar: authorAvatar,
        content: String(persistedRow?.content ?? (options.caption || '').trim()),
        media_url: persistedRow?.media_url ?? optimizedUrl,
        media_type: mediaType,
        likes_count: Number(persistedRow?.likes_count ?? 0),
        comments_count: Number(persistedRow?.comments_count ?? 0),
        shares_count: Number(persistedRow?.shares_count ?? 0),
        created_at: String(persistedRow?.created_at || createdAtIso),
        moderation_status: persistedRow?.moderation_status ?? resolvedModStatus,
        moderation_reason: persistedRow?.moderation_reason ?? (resolvedModReason || null),
        moderationStatus: persistedRow?.moderation_status ?? resolvedModStatus,
        moderationReason: persistedRow?.moderation_reason ?? resolvedModReason,
        is_reel: Boolean(persistedRow?.is_reel ?? false),
      };

      const newPost = {
        ...postPayload,
        authorId,
        authorAvatar,
      };

      try {
        await setDoc(doc(db, 'posts', confirmedPostId), postPayload);
      } catch (fbErr) {
        console.warn('Firestore post fallback:', fbErr);
      }

      try {
        const existingPosts = JSON.parse(localStorage.getItem('eva_persisted_posts') || '[]');
        localStorage.setItem(
          'eva_persisted_posts',
          JSON.stringify([
            newPost,
            ...(Array.isArray(existingPosts) ? existingPosts.filter((p: any) => String(p?.id) !== confirmedPostId) : []),
          ])
        );
      } catch {}

      window.dispatchEvent(new CustomEvent('eva_post_created', { detail: newPost }));
      options.onSuccess?.(newPost);
      options.updateUserXp?.(authorId, 20, 'نشر منشور جديد');
    } else if (options.type === 'reels') {
      if (!mediaUrl || typeof mediaUrl !== 'string' || mediaUrl.trim().length === 0) {
        throw new Error('فشل رفع الفيديو إلى السحابة. تم إلغاء الحفظ لتجنب الشاشة السوداء.');
      }
      const videoUrl = optimizeCloudinaryVideoUrl(mediaUrl) || mediaUrl;
      const posterUrl = generateCloudinaryVideoPoster(mediaUrl) || '';
      const reelId = crypto.randomUUID();

      const reelPayload = {
        id: reelId,
        user_id: authorId,
        author_id: authorId,
        username: authorName,
        user_name: authorName,
        user_avatar: authorAvatar,
        video_url: videoUrl,
        media_url: videoUrl,
        videoUrl: videoUrl,
        url: videoUrl,
        thumbnail_url: posterUrl,
        poster: posterUrl,
        poster_url: posterUrl,
        cover_url: posterUrl,
        caption: (options.caption || '').trim(),
        audio_name: `صوت أصلي - ${authorName} 🎵`,
        music_title: `صوت أصلي - ${authorName} 🎵`,
        likes_count: 0,
        comments_count: 0,
        shares_count: 0,
        created_at: new Date().toISOString(),
        moderation_status: resolvedModStatus,
        moderation_reason: resolvedModReason || null,
        moderationStatus: resolvedModStatus,
        moderationReason: resolvedModReason,
      };

      const newReel = {
        ...reelPayload,
        authorId,
      };

      const supabase = getSupabaseClient();
      if (!supabase) throw new Error("Supabase client not initialized (تعذر الاتصال بـ Supabase)");

      let insertPayload: Record<string, any> = {
        id: reelId,
        user_id: authorId,
        author_id: authorId,
        username: authorName || 'مستخدم EVA',
        user_avatar: authorAvatar || '',
        video_url: videoUrl,
        caption: (options.caption || '').trim(),
        likes_count: 0,
        comments_count: 0,
        moderation_status: resolvedModStatus,
        moderation_reason: resolvedModReason || null,
      };

      const {
        isColumnUnsupported: isColUnsupported,
        isSchemaMissingError: isMissingErr,
        recordSupabaseSchemaError: recordSchemaErr,
        stripKnownUnsupportedColumns: stripUnsupported,
      } = await import('../lib/supabaseResilience');

      let cleanInsertPayload = stripUnsupported('eva_reels', insertPayload);
      let { error: dbError } = await supabase.from('eva_reels').insert([cleanInsertPayload]);

      for (let retryAttempt = 0; dbError && retryAttempt < 5 && isMissingErr(dbError); retryAttempt++) {
        const missingCol = recordSchemaErr('eva_reels', dbError);
        if (missingCol && missingCol in cleanInsertPayload) {
          delete cleanInsertPayload[missingCol];
          if (missingCol === 'username' && !isColUnsupported('eva_reels', 'user_name')) {
            cleanInsertPayload.user_name = authorName || 'مستخدم EVA';
          }
          const retryRes = await supabase.from('eva_reels').insert([cleanInsertPayload]);
          dbError = retryRes.error;
        } else {
          break;
        }
      }

      if (dbError) {
        const detail = dbError.message || dbError.details || JSON.stringify(dbError);
        throw new Error(`خطأ Supabase (${dbError.code || 'DB'}): ${detail}`);
      }

      try {
        const existingReels = JSON.parse(localStorage.getItem('eva_persisted_reels') || '[]');
        localStorage.setItem('eva_persisted_reels', JSON.stringify([newReel, ...existingReels]));
      } catch {}

      window.dispatchEvent(new CustomEvent('eva_reel_created', { detail: newReel }));
      options.onSuccess?.(newReel);
      options.updateUserXp?.(authorId, 30, 'نشر مقطع Bishot');
    } else if (options.type === 'story') {
      const storyId = crypto.randomUUID();
      const nowIso = new Date().toISOString();
      const expiresIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      const isVidStory = Boolean(options.file?.type?.startsWith('video/') || /\.(mp4|webm|ogg|mov)($|\?)/i.test(mediaUrl));
      const storyPayload: Record<string, any> = {
        id: storyId,
        user_id: authorId,
        author_id: authorId,
        username: authorName,
        user_name: authorName,
        user_avatar: authorAvatar,
        media_url: mediaUrl,
        media_type: isVidStory ? 'video' : 'image',
        caption: (options.storyText || '').trim(),
        text_content: (options.storyText || '').trim(),
        bg_index: options.storyBgIndex || 0,
        created_at: nowIso,
        expires_at: expiresIso,
        moderation_status: resolvedModStatus,
        moderation_reason: resolvedModReason || null,
        moderationStatus: resolvedModStatus,
        moderationReason: resolvedModReason,
      };

      try {
        const sbClient = getSupabaseClient();
        if (sbClient) {
          const { error: storyErr } = await sbClient.from('stories').insert({
            id: storyId,
            user_id: authorId,
            user_name: authorName,
            user_avatar: authorAvatar,
            media_url: mediaUrl,
            media_type: isVidStory ? 'video' : 'image',
            caption: (options.storyText || '').trim(),
            created_at: nowIso,
            expires_at: expiresIso,
            moderation_status: resolvedModStatus,
            ...(resolvedModReason ? { moderation_reason: resolvedModReason } : {}),
          });
          if (storyErr) {
            await sbClient.from('stories').insert({
              id: storyId,
              user_id: authorId,
              media_url: mediaUrl,
              media_type: isVidStory ? 'video' : 'image',
              caption: (options.storyText || '').trim(),
              created_at: nowIso,
            });
          }
        }
      } catch (sbStoryErr) {
        console.warn('Supabase story insert fallback:', sbStoryErr);
      }

      try {
        await setDoc(doc(db, 'stories', storyId), storyPayload);
      } catch (fbErr) {
        console.warn('Firestore story fallback:', fbErr);
      }
      try {
        const existingStories = JSON.parse(localStorage.getItem('eva_persisted_stories') || '[]');
        localStorage.setItem('eva_persisted_stories', JSON.stringify([...existingStories, storyPayload]));
      } catch {}

      window.dispatchEvent(new CustomEvent('eva_story_created', { detail: storyPayload }));
      options.onSuccess?.(storyPayload);
      options.updateUserXp?.(authorId, 10, 'نشر قصة جديدة');
    }

    notify({
      ...task,
      status: 'completed',
      progress: 100,
    });
  } catch (err: any) {
    console.error('Background upload error:', err);
    const techError = String(err?.message || (typeof err === 'object' ? JSON.stringify(err) : String(err)) || 'خطأ غير معروف');
    notify({
      ...task,
      status: 'error',
      error: techError,
    });
    window.dispatchEvent(
      new CustomEvent('eva_upload_error', {
        detail: {
          task,
          error: `فشل النشر: ${techError}`,
        },
      })
    );
  }
};
