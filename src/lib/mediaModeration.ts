import { getSupabaseClient, supabase } from './supabase';

export type MediaContext = 'reel' | 'story' | 'post' | 'avatar' | 'chat';
export type ModerationDecision = 'approve' | 'review' | 'reject';
export type ModerationStatus = 'approved' | 'pending_review' | 'rejected';

export interface ModerationResult {
  decision: ModerationDecision;
  confidence: number;
  category: string;
  reason_ar: string;
  aborted?: boolean;
}

export interface ModerateMediaOptions {
  signal?: AbortSignal;
  onProgress?: (percent: number) => void;
}

export const MEDIA_MODERATION_CHECKING_LABEL = 'جارٍ فحص المحتوى...';
export const MEDIA_MODERATION_UNAVAILABLE_REASON =
  'تعذّر إتمام فحص المحتوى حالياً، يُرجى المحاولة لاحقاً.';

const VIDEO_SAMPLE_PERCENTS = [0.1, 0.3, 0.5, 0.7, 0.9];
const MAX_FRAME_DIM = 512;
const JPEG_QUALITY = 0.7;

function createAbortResult(): ModerationResult {
  return {
    decision: 'reject',
    confidence: 0,
    category: 'aborted',
    reason_ar: '',
    aborted: true,
  };
}

/**
 * Compress an image file via <canvas> to max 512px (longest side), JPEG quality 0.7,
 * returning a Data URL (base64 JPEG) and releasing the temporary Object URL cleanly.
 */
async function compressImageToBase64(file: File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.crossOrigin = 'anonymous';

    const cleanup = () => {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {}
    };

    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error('Image decode timeout'));
    }, 8000);

    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const naturalW = img.naturalWidth || img.width || MAX_FRAME_DIM;
        const naturalH = img.naturalHeight || img.height || MAX_FRAME_DIM;
        const scale = Math.min(1, MAX_FRAME_DIM / Math.max(naturalW, naturalH));
        const width = Math.max(1, Math.round(naturalW * scale));
        const height = Math.max(1, Math.round(naturalH * scale));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          cleanup();
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
        cleanup();
        resolve(dataUrl);
      } catch (err) {
        cleanup();
        reject(err);
      }
    };

    img.onerror = () => {
      window.clearTimeout(timer);
      cleanup();
      reject(new Error('Failed to load image for moderation'));
    };

    img.src = objectUrl;
  });
}

/**
 * Extract 5 frames evenly distributed across a video's duration (10%, 30%, 50%, 70%, 90%)
 * with muted & playsInline enabled for iOS Safari / Android WebView support.
 * Always revokes URL.createObjectURL cleanly.
 */
async function extractVideoFrames(
  file: File | Blob,
  signal?: AbortSignal,
  onProgress?: (percent: number) => void
): Promise<string[]> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    video.preload = 'auto';
    video.crossOrigin = 'anonymous';
    video.src = objectUrl;

    let finished = false;
    const cleanup = () => {
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {}
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {}
    };

    const fail = (err: Error) => {
      if (finished) return;
      finished = true;
      window.clearTimeout(overallTimer);
      cleanup();
      reject(err);
    };

    const succeed = (frames: string[]) => {
      if (finished) return;
      finished = true;
      window.clearTimeout(overallTimer);
      cleanup();
      resolve(frames);
    };

    const onAbort = () => fail(new DOMException('Aborted', 'AbortError'));
    signal?.addEventListener('abort', onAbort, { once: true });

    const overallTimer = window.setTimeout(() => {
      fail(new Error('Video frame extraction timeout'));
    }, 15000);

    const captureCurrentFrame = (): string | null => {
      const vw = video.videoWidth || MAX_FRAME_DIM;
      const vh = video.videoHeight || MAX_FRAME_DIM;
      if (vw <= 0 || vh <= 0) return null;
      const scale = Math.min(1, MAX_FRAME_DIM / Math.max(vw, vh));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(vw * scale));
      canvas.height = Math.max(1, Math.round(vh * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', JPEG_QUALITY);
    };

    const seekToTime = (targetTime: number): Promise<void> =>
      new Promise((res) => {
        let done = false;
        const finishSeek = () => {
          if (done) return;
          done = true;
          window.clearTimeout(seekTimer);
          video.removeEventListener('seeked', finishSeek);
          res();
        };
        const seekTimer = window.setTimeout(finishSeek, 2500);
        video.addEventListener('seeked', finishSeek, { once: true });
        try {
          video.currentTime = targetTime;
        } catch {
          finishSeek();
        }
      });

    video.onloadedmetadata = async () => {
      try {
        const rawDuration = video.duration;
        const duration =
          Number.isFinite(rawDuration) && rawDuration > 0.2 ? rawDuration : 1;

        // Ensure first decoded frame is ready on iOS/Android
        if (video.readyState < 2) {
          await new Promise<void>((res) => {
            const t = window.setTimeout(res, 2000);
            video.addEventListener(
              'loadeddata',
              () => {
                window.clearTimeout(t);
                res();
              },
              { once: true }
            );
          });
        }

        const frames: string[] = [];
        for (let i = 0; i < VIDEO_SAMPLE_PERCENTS.length; i++) {
          if (signal?.aborted) {
            fail(new DOMException('Aborted', 'AbortError'));
            return;
          }
          const pct = VIDEO_SAMPLE_PERCENTS[i];
          const targetTime = Math.min(
            Math.max(0.05, duration * pct),
            Math.max(0.05, duration - 0.05)
          );
          await seekToTime(targetTime);
          const frame = captureCurrentFrame();
          if (frame && frame.length > 100) {
            frames.push(frame);
          }
          onProgress?.(Math.round(12 + ((i + 1) / VIDEO_SAMPLE_PERCENTS.length) * 43));
        }

        if (frames.length === 0) {
          const fallbackFrame = captureCurrentFrame();
          if (fallbackFrame) frames.push(fallbackFrame);
        }

        signal?.removeEventListener('abort', onAbort);
        succeed(frames);
      } catch (err: any) {
        signal?.removeEventListener('abort', onAbort);
        fail(err instanceof Error ? err : new Error(String(err)));
      }
    };

    video.onerror = () => {
      signal?.removeEventListener('abort', onAbort);
      fail(new Error('Failed to decode video for moderation'));
    };

    try {
      video.load();
    } catch {}
  });
}

function applyClientThresholds(
  raw: Partial<ModerationResult> | null | undefined,
  context: MediaContext
): ModerationResult {
  if (!raw || typeof raw !== 'object') {
    return {
      decision: context === 'chat' || context === 'avatar' ? 'reject' : 'review',
      confidence: 0,
      category: 'service_unavailable',
      reason_ar: MEDIA_MODERATION_UNAVAILABLE_REASON,
    };
  }

  let decision: ModerationDecision =
    raw.decision === 'approve' || raw.decision === 'review' || raw.decision === 'reject'
      ? raw.decision
      : 'review';

  let confidence = Number(raw.confidence);
  if (!Number.isFinite(confidence)) {
    confidence = decision === 'reject' ? 90 : decision === 'review' ? 65 : 10;
  }
  confidence = Math.max(0, Math.min(100, Math.round(confidence)));

  const category =
    typeof raw.category === 'string' && raw.category.trim()
      ? raw.category.trim()
      : decision === 'approve'
      ? 'safe'
      : 'policy_violation';

  let reason_ar = typeof raw.reason_ar === 'string' ? raw.reason_ar.trim() : '';

  // Unified threshold policy:
  // - >= 80% violation => reject
  // - 50%..79% => review
  // - < 50% => approve
  if (decision !== 'approve') {
    if (confidence >= 80) {
      decision = 'reject';
    } else if (confidence >= 50) {
      decision = 'review';
    } else if (category !== 'service_unavailable' && category !== 'error') {
      decision = 'approve';
      reason_ar = '';
    }
  } else if (category !== 'safe' && confidence >= 80) {
    decision = 'reject';
  } else if (category !== 'safe' && confidence >= 50) {
    decision = 'review';
  }

  // Stricter rules for chat & avatars per specification:
  // - Chat: reject if decision === 'reject' OR confidence >= 75 (or service error)
  if (context === 'chat') {
    if (
      decision === 'reject' ||
      (decision === 'review' && (confidence >= 75 || category === 'service_unavailable' || category === 'error'))
    ) {
      decision = 'reject';
    }
  }

  // - Avatar: reject BOTH 'reject' and 'review' directly before changing avatar
  if (context === 'avatar' && decision !== 'approve') {
    decision = 'reject';
  }

  if (decision !== 'approve' && !reason_ar) {
    if (category === 'dancing') {
      reason_ar = 'يُمنع نشر مقاطع الرقص أو الحركات الاستعراضية حسب سياسة التطبيق.';
    } else if (category === 'revealing_clothing' || category === 'suggestive_body') {
      reason_ar = 'يُمنع نشر الصور أو المقاطع ذات الملابس الكاشفة أو الإيحاءات غير المحتشمة.';
    } else if (category === 'adult_explicit') {
      reason_ar = 'يُمنع نشر المحتوى الإباحي أو غير اللائق على المنصة.';
    } else if (category === 'violence_gore') {
      reason_ar = 'يُمنع نشر مشاهد العنف الدموي أو المحتوى المؤذي.';
    } else if (category === 'service_unavailable' || category === 'error') {
      reason_ar = MEDIA_MODERATION_UNAVAILABLE_REASON;
    } else {
      reason_ar = 'المحتوى مخالف لسياسة التطبيق ولا يمكن نشره.';
    }
  }

  return {
    decision,
    confidence,
    category: decision === 'approve' ? 'safe' : category,
    reason_ar: decision === 'approve' ? '' : reason_ar,
  };
}

/**
 * Unified pre-upload AI Visual Media Moderation Gate.
 * Must be called before uploading any image/* or video/* in Reels, Stories, Posts, Avatars, or Chats.
 */
export async function moderateMediaBeforeUpload(
  file: File | Blob,
  context: MediaContext,
  options?: ModerateMediaOptions
): Promise<ModerationResult> {
  const signal = options?.signal;
  const onProgress = options?.onProgress;

  if (signal?.aborted) {
    return createAbortResult();
  }

  const mime = (file.type || '').toLowerCase();
  const fileName = file instanceof File ? file.name.toLowerCase() : '';
  const isVideo =
    mime.startsWith('video/') ||
    /\.(mp4|mov|webm|m4v|mkv|3gp|avi)$/i.test(fileName);
  const isImage =
    mime.startsWith('image/') ||
    /\.(jpg|jpeg|png|webp|gif|heic|avif|bmp)$/i.test(fileName);

  if (!isVideo && !isImage) {
    return {
      decision: 'approve',
      confidence: 0,
      category: 'safe',
      reason_ar: '',
    };
  }

  onProgress?.(10);

  let frames: string[] = [];
  try {
    if (isVideo) {
      frames = await extractVideoFrames(file, signal, onProgress);
    } else {
      const compressed = await compressImageToBase64(file);
      frames = compressed ? [compressed] : [];
      onProgress?.(55);
    }
  } catch (extractErr: any) {
    if (signal?.aborted || extractErr?.name === 'AbortError') {
      return createAbortResult();
    }
    console.warn('[mediaModeration] Frame extraction failed:', extractErr);
    return applyClientThresholds(
      {
        decision: context === 'chat' || context === 'avatar' ? 'reject' : 'review',
        confidence: 0,
        category: 'service_unavailable',
        reason_ar: 'تعذّر تجهيز الوسائط للفحص، يُرجى المحاولة بملف آخر.',
      },
      context
    );
  }

  if (signal?.aborted) {
    return createAbortResult();
  }

  if (frames.length === 0) {
    return applyClientThresholds(
      {
        decision: context === 'chat' || context === 'avatar' ? 'reject' : 'review',
        confidence: 0,
        category: 'invalid_media',
        reason_ar: 'تعذّر استخراج لقطات من الملف للفحص.',
      },
      context
    );
  }

  onProgress?.(65);

  // 1. Primary path: Express backend /api/gemini/moderate-media (runs on same origin with GEMINI_API_KEY)
  //    or Supabase Edge Function `moderate-media`.
  //    We try Supabase Edge Function when available and configured, and seamlessly fall back to
  //    /api/gemini/moderate-media so both standalone Supabase deploys and AI Studio previews work reliably.
  const invokeBackendFallback = async (): Promise<ModerationResult | null> => {
    try {
      const res = await fetch('/api/gemini/moderate-media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ frames, context }),
        signal,
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => null);
        if (errBody && typeof errBody.decision === 'string') {
          return applyClientThresholds(errBody, context);
        }
        return null;
      }
      const data = await res.json();
      if (data && typeof data.decision === 'string') {
        return applyClientThresholds(data, context);
      }
      return null;
    } catch (fetchErr: any) {
      if (signal?.aborted || fetchErr?.name === 'AbortError') {
        return createAbortResult();
      }
      console.warn('[mediaModeration] /api/gemini/moderate-media fallback error:', fetchErr);
      return null;
    }
  };

  const finalizeVerdict = (verdict: ModerationResult): ModerationResult => {
    // Only record a safety strike for genuine AI policy rejections (never on network/service outages or user cancel)
    if (
      verdict.decision === 'reject' &&
      !verdict.aborted &&
      verdict.category !== 'service_unavailable' &&
      verdict.category !== 'invalid_media' &&
      verdict.category !== 'error'
    ) {
      void recordMediaViolationForCurrentUser();
    }
    return verdict;
  };

  // Try Express server proxy first when running with our integrated server (fast, zero CORS, uses server GEMINI_API_KEY),
  // and if unavailable, invoke Supabase Edge Function `moderate-media`.
  const serverVerdict = await invokeBackendFallback();
  if (serverVerdict?.aborted) return serverVerdict;
  if (
    serverVerdict &&
    serverVerdict.category !== 'service_unavailable' &&
    serverVerdict.category !== 'error'
  ) {
    onProgress?.(100);
    return finalizeVerdict(serverVerdict);
  }

  if (signal?.aborted) {
    return createAbortResult();
  }

  // Try Supabase Edge Function `moderate-media`
  try {
    const client = getSupabaseClient() || supabase;
    if (client?.functions) {
      const { data, error } = await client.functions.invoke('moderate-media', {
        body: { frames, context },
      });
      if (signal?.aborted) return createAbortResult();
      if (!error && data && typeof data.decision === 'string') {
        onProgress?.(100);
        return finalizeVerdict(applyClientThresholds(data, context));
      }
    }
  } catch (edgeErr) {
    console.warn('[mediaModeration] Supabase edge function note:', edgeErr);
  }

  onProgress?.(100);
  if (serverVerdict) {
    return finalizeVerdict(serverVerdict);
  }

  return applyClientThresholds(
    {
      decision: context === 'chat' || context === 'avatar' ? 'reject' : 'review',
      confidence: 0,
      category: 'service_unavailable',
      reason_ar: MEDIA_MODERATION_UNAVAILABLE_REASON,
    },
    context
  );
}

async function resolveCurrentUserIdForViolation(): Promise<string | null> {
  try {
    const client = getSupabaseClient() || supabase;
    if (client?.auth) {
      const { data } = await client.auth.getSession();
      const authUid = data?.session?.user?.id;
      if (authUid) return String(authUid).trim();
    }
  } catch {}

  if (typeof window !== 'undefined') {
    try {
      const direct = localStorage.getItem('eva_current_user_id');
      if (direct && direct.trim()) return direct.trim();
      for (const key of ['eva_persistent_user_session', 'eva_session_user', 'eva_user_session']) {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (parsed?.id) return String(parsed.id).trim();
      }
    } catch {}
  }

  return null;
}

/**
 * Invokes the secure database RPC `record_media_violation` whenever AI visual moderation
 * returns `decision === "reject"`. Falls back to `/api/supabase/safety/record-violation`
 * if the SQL RPC has not been applied yet. Never blocks or throws into the UI.
 */
export async function recordMediaViolationForCurrentUser(explicitUserId?: string | null): Promise<void> {
  try {
    const userId = (explicitUserId && String(explicitUserId).trim()) || (await resolveCurrentUserIdForViolation());
    if (!userId) return;

    const client = getSupabaseClient() || supabase;
    if (client) {
      try {
        const { data, error } = await client.rpc('record_media_violation', {
          p_user_id: userId,
        });
        if (!error && data && (data as any).success !== false) {
          if (typeof window !== 'undefined' && (data as any).is_safety_flagged) {
            window.dispatchEvent(
              new CustomEvent('eva_user_safety_updated', {
                detail: {
                  userId,
                  is_safety_flagged: true,
                  media_violations_count: Number((data as any).violations_count || 3),
                },
              })
            );
          }
          return;
        }
      } catch {}
    }

    // Backend fallback route (uses parameterized Supabase Admin/Service query)
    const res = await fetch('/api/supabase/safety/record-violation', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    });
    if (res.ok) {
      const payload = await res.json().catch(() => null);
      if (typeof window !== 'undefined' && payload?.is_safety_flagged) {
        window.dispatchEvent(
          new CustomEvent('eva_user_safety_updated', {
            detail: {
              userId,
              is_safety_flagged: true,
              media_violations_count: Number(payload.violations_count || 3),
            },
          })
        );
      }
    }
  } catch (err) {
    console.warn('[mediaModeration] recordMediaViolation non-blocking warning:', err);
  }
}

/**
 * Visibility check for public feeds (Reels, Stories, Posts):
 * - 'approved' or undefined/null (legacy items) => visible to everyone
 * - 'pending_review' => hidden from public; visible ONLY to the item's author (with badge) or admin
 * - 'rejected' => hidden from everyone
 */
export function isApprovedOrOwnedByUser(
  item: any,
  currentUserId?: string | null,
  currentUserRole?: string | null
): boolean {
  if (!item) return false;
  const rawStatus = String(
    item.moderationStatus || item.moderation_status || 'approved'
  )
    .trim()
    .toLowerCase();

  if (!rawStatus || rawStatus === 'approved') {
    return true;
  }

  if (rawStatus === 'rejected') {
    return false;
  }

  if (rawStatus === 'pending_review') {
    const viewerId = String(currentUserId || '').trim().toLowerCase();
    if (!viewerId) return false;

    const ownerIds = [
      item.authorId,
      item.author_id,
      item.userId,
      item.user_id,
      item.creator_id,
      item.author?.id,
      item.user?.id,
    ]
      .filter(Boolean)
      .map((id) => String(id).trim().toLowerCase());

    if (ownerIds.includes(viewerId)) {
      return true;
    }

    const role = String(currentUserRole || '').trim().toLowerCase();
    if (role === 'admin' || role === 'super_admin' || role === 'moderator') {
      return true;
    }
    return false;
  }

  return true;
}

export function isPendingReviewItem(item: any): boolean {
  if (!item) return false;
  const status = String(
    item.moderationStatus || item.moderation_status || ''
  )
    .trim()
    .toLowerCase();
  return status === 'pending_review';
}

/**
 * Parse a Supabase Storage public/authenticated URL into { bucket, path }
 * so Admin Console can permanently delete the underlying file on rejection.
 */
export function extractSupabaseStorageRef(
  mediaUrl?: string | null
): { bucket: string; path: string } | null {
  if (!mediaUrl || typeof mediaUrl !== 'string') return null;
  const cleanUrl = mediaUrl.trim();
  const match = cleanUrl.match(
    /\/storage\/v1\/object\/(?:public|authenticated|sign)\/([^/?#]+)\/([^?#]+)/i
  );
  if (!match) return null;
  const bucket = decodeURIComponent(match[1]);
  const path = decodeURIComponent(match[2]);
  if (!bucket || !path) return null;
  return { bucket, path };
}
