/**
 * Strict AI Content Moderation Gate (Pre-Upload & Pre-Insert Validation)
 * Enforces zero romance, hugging, kissing, revealing clothes, and exposed body
 * across real photos, anime/illustrations, video frames, and text captions.
 *
 * FAIL-CLOSED SECURITY GUARANTEE:
 * If the moderation API fails, times out, or errors, it ALWAYS returns
 * { allowed: false } with polite Arabic notice. NEVER allows content on error.
 */

export type ModerationCategory =
  | 'safe'
  | 'hugging_romance'
  | 'kissing'
  | 'revealing_clothing'
  | 'exposed_body'
  | 'inappropriate_other';

export interface ModerationResult {
  allowed: boolean;
  category: ModerationCategory;
  reason_ar: string;
  aborted?: boolean;
}

export interface ModerateSubmissionParams {
  file?: File | Blob | string | null;
  text?: string | null;
  mediaType?: 'image' | 'video' | 'auto';
  signal?: AbortSignal;
  onProgress?: (percent: number, stageLabel?: string) => void;
}

export const MODERATION_CHECKING_LABEL = 'جاري الفحص الأمني... 🛡️';
export const MODERATION_REJECTED_TITLE = 'تم رفض المحتوى لحماية المجتمع 🛡️';
export const MODERATION_DEFAULT_REJECT_REASON =
  'المحتوى يتضمن تفاصيل تخالف معايير الاحتشام وأمان المجتمع';
export const MODERATION_FAIL_CLOSED_REASON =
  'تعذر إتمام الفحص الأمني حالياً، يرجى المحاولة بعد قليل';

export const CONTENT_MODERATION_EVENT_NAME = 'eva_image_moderation_blocked';
export const CONTENT_MODERATION_CHECKING_EVENT = 'eva_image_moderation_checking';
export const CONTENT_MODERATION_PROGRESS_EVENT = 'eva_image_moderation_progress';

export function formatModerationProgressLabel(percent: number): string {
  const safePercent = Math.min(100, Math.max(0, Math.round(percent || 0)));
  return `جاري الفحص الأمني ${safePercent}%`;
}

// Lightweight inspection-only payload dimensions (original high-res File is NEVER modified)
const MAX_IMAGE_MODERATION_DIMENSION = 512;
const IMAGE_MODERATION_JPEG_QUALITY = 0.68;
const MAX_VIDEO_FRAME_DIMENSION = 448;
const VIDEO_FRAME_JPEG_QUALITY = 0.60;
const VIDEO_FRAME_PERCENTAGES = [0.15, 0.50, 0.85] as const;
const VIDEO_PER_FRAME_TIMEOUT_MS = 2500;
const VIDEO_METADATA_TIMEOUT_MS = 3500;
const VIDEO_EXTRACTION_OVERALL_TIMEOUT_MS = 8500;
const MODERATION_REQUEST_TIMEOUT_MS = 12000;

const VIDEO_EXT_REGEX = /\.(mp4|webm|mov|m4v|mkv|3gp|avi|ogv)$/i;
const IMAGE_EXT_REGEX = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i;

// In-memory weak cache ONLY for blobs that strictly passed inspection. Never cache rejections.
const passedCache = new WeakMap<Blob, ModerationResult>();

function createAbortedError(): Error {
  const err = new Error('Moderation aborted');
  err.name = 'AbortError';
  return err;
}

function isAbortError(err: unknown): boolean {
  return Boolean(
    err &&
      typeof err === 'object' &&
      ('name' in err && (err as any).name === 'AbortError')
  );
}

function setCheckingState(checking: boolean): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(CONTENT_MODERATION_CHECKING_EVENT, {
      detail: { checking, label: MODERATION_CHECKING_LABEL },
    })
  );
  if (!checking) {
    window.dispatchEvent(
      new CustomEvent(CONTENT_MODERATION_PROGRESS_EVENT, {
        detail: { percent: 0, stageLabel: '' },
      })
    );
  }
}

function dispatchGlobalModerationProgress(percent: number, stageLabel?: string): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(CONTENT_MODERATION_PROGRESS_EVENT, {
      detail: {
        percent: Math.min(100, Math.max(0, Math.round(percent))),
        stageLabel: stageLabel || '',
      },
    })
  );
}

export function notifyModerationBlocked(
  resultOrReason: ModerationResult | string | null | undefined
): void {
  if (typeof window === 'undefined') return;

  let message = MODERATION_DEFAULT_REJECT_REASON;
  let category: ModerationCategory = 'inappropriate_other';

  if (typeof resultOrReason === 'string' && resultOrReason.trim()) {
    message = resultOrReason.trim();
  } else if (resultOrReason && typeof resultOrReason === 'object') {
    if (resultOrReason.aborted) return;
    if (resultOrReason.reason_ar && resultOrReason.reason_ar.trim()) {
      message = resultOrReason.reason_ar.trim();
    }
    if (resultOrReason.category) {
      category = resultOrReason.category;
    }
  }

  window.dispatchEvent(
    new CustomEvent(CONTENT_MODERATION_EVENT_NAME, {
      detail: {
        message,
        category,
        title: MODERATION_REJECTED_TITLE,
        kind: 'explicit',
      },
    })
  );
}

function detectMediaKind(
  input: File | Blob | string
): 'image' | 'video' | 'audio' | 'unknown' {
  if (typeof input === 'string') {
    const lower = input.trim().toLowerCase();
    if (lower.startsWith('data:video/') || VIDEO_EXT_REGEX.test(lower)) return 'video';
    if (lower.startsWith('data:audio/')) return 'audio';
    return 'image';
  }

  const type = (input.type || '').toLowerCase();
  if (type.startsWith('image/')) return 'image';
  if (type.startsWith('video/')) return 'video';
  if (type.startsWith('audio/')) return 'audio';

  const name = 'name' in input && typeof input.name === 'string' ? input.name : '';
  if (VIDEO_EXT_REGEX.test(name)) return 'video';
  if (IMAGE_EXT_REGEX.test(name)) return 'image';
  return 'unknown';
}

function drawToResizedJpegBase64(
  source: CanvasImageSource,
  naturalW: number,
  naturalH: number,
  maxDimension: number = MAX_IMAGE_MODERATION_DIMENSION,
  jpegQuality: number = IMAGE_MODERATION_JPEG_QUALITY
): string {
  if (!naturalW || !naturalH) {
    throw new Error('Image source has zero dimensions');
  }

  const scale = Math.min(1, maxDimension / Math.max(naturalW, naturalH));
  const targetW = Math.max(1, Math.round(naturalW * scale));
  const targetH = Math.max(1, Math.round(naturalH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }

  // Solid white background prevents black transparency artifacts when converting PNG/WebP to JPEG
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(source, 0, 0, targetW, targetH);

  const dataUrl = canvas.toDataURL('image/jpeg', jpegQuality);
  const base64 = dataUrl.split(',')[1] || '';
  if (!base64) {
    throw new Error('Failed to extract base64 from canvas');
  }
  return base64;
}

function loadImgToBase64(
  src: string,
  isRemote = false,
  maxDimension: number = MAX_IMAGE_MODERATION_DIMENSION,
  jpegQuality: number = IMAGE_MODERATION_JPEG_QUALITY,
  signal?: AbortSignal
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortedError());
      return;
    }

    const img = new Image();
    if (isRemote) img.crossOrigin = 'anonymous';

    let settled = false;
    const cleanup = () => {
      window.clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(createAbortedError());
    };

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Image decode timed out'));
    }, 6000);

    signal?.addEventListener('abort', onAbort, { once: true });

    img.onload = () => {
      if (settled) return;
      settled = true;
      cleanup();
      try {
        resolve(
          drawToResizedJpegBase64(img, img.naturalWidth, img.naturalHeight, maxDimension, jpegQuality)
        );
      } catch (e) {
        reject(e);
      }
    };

    img.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Image load failed'));
    };

    img.src = src;
  });
}

/**
 * Downscales an image strictly into a lightweight 512px JPEG copy (quality 0.68)
 * for fast Gemini Vision moderation without ever mutating the original File.
 * Uses createImageBitmap first (<30ms on mobile) with Image element fallback.
 */
async function compressImageToJpegBase64(
  input: File | Blob | string,
  signal?: AbortSignal
): Promise<string> {
  if (signal?.aborted) throw createAbortedError();

  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) throw new Error('Empty image input');
    const isDataOrBlob = trimmed.startsWith('data:') || trimmed.startsWith('blob:');
    return loadImgToBase64(
      trimmed,
      !isDataOrBlob,
      MAX_IMAGE_MODERATION_DIMENSION,
      IMAGE_MODERATION_JPEG_QUALITY,
      signal
    );
  }

  // Fast path: createImageBitmap decodes off the main thread in <30ms on modern mobile browsers
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(input);
      try {
        if (signal?.aborted) throw createAbortedError();
        return drawToResizedJpegBase64(
          bitmap,
          bitmap.width,
          bitmap.height,
          MAX_IMAGE_MODERATION_DIMENSION,
          IMAGE_MODERATION_JPEG_QUALITY
        );
      } finally {
        bitmap.close();
      }
    } catch (err) {
      if (isAbortError(err) || signal?.aborted) throw createAbortedError();
      // Fall through cleanly to HTMLImageElement fallback
    }
  }

  const objectUrl = URL.createObjectURL(input);
  try {
    return await loadImgToBase64(
      objectUrl,
      false,
      MAX_IMAGE_MODERATION_DIMENSION,
      IMAGE_MODERATION_JPEG_QUALITY,
      signal
    );
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function seekVideo(
  video: HTMLVideoElement,
  time: number,
  timeoutMs = VIDEO_PER_FRAME_TIMEOUT_MS,
  signal?: AbortSignal
): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve(false);
      return;
    }

    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.removeEventListener('seeked', onSeeked);
      video.removeEventListener('error', onError);
      signal?.removeEventListener('abort', onAbort);
      resolve(ok);
    };

    const onSeeked = () => finish(true);
    const onError = () => finish(false);
    const onAbort = () => finish(false);
    const timer = window.setTimeout(() => finish(false), timeoutMs);

    video.addEventListener('seeked', onSeeked, { once: true });
    video.addEventListener('error', onError, { once: true });
    signal?.addEventListener('abort', onAbort, { once: true });

    try {
      video.currentTime = Math.max(0, time);
    } catch {
      finish(false);
    }
  });
}

function captureVideoFrame(video: HTMLVideoElement): string | null {
  const w = video.videoWidth;
  const h = video.videoHeight;
  if (!w || !h) return null;
  try {
    return drawToResizedJpegBase64(
      video,
      w,
      h,
      MAX_VIDEO_FRAME_DIMENSION,
      VIDEO_FRAME_JPEG_QUALITY
    );
  } catch {
    return null;
  }
}

/**
 * Extracts 3 fast lightweight frames (15%, 50%, 85% of duration)
 * resized to max 448px JPEG (quality 0.60) using preload='metadata'
 * with a strict 2.5s per-frame timeout guard and immediate AbortSignal cleanup.
 */
async function extractVideoTimelineFrames(
  file: File | Blob,
  signal?: AbortSignal,
  onFrameProgress?: (percent: number) => void
): Promise<string[]> {
  if (signal?.aborted) throw createAbortedError();

  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'metadata';
  video.crossOrigin = 'anonymous';

  try {
    return await new Promise<string[]>((resolve, reject) => {
      let settled = false;
      let startedExtraction = false;
      const extractedFrames: string[] = [];
      const seen = new Set<string>();

      const addFrame = (frame: string | null) => {
        if (!frame) return;
        const hash = `${frame.length}:${frame.slice(0, 48)}:${frame.slice(-48)}`;
        if (!seen.has(hash)) {
          seen.add(hash);
          extractedFrames.push(frame);
        }
      };

      const clearListeners = () => {
        window.clearTimeout(overallTimer);
        window.clearTimeout(metaTimer);
        video.onloadedmetadata = null;
        video.onloadeddata = null;
        video.onerror = null;
        signal?.removeEventListener('abort', onAbort);
      };

      const onAbort = () => {
        if (settled) return;
        settled = true;
        clearListeners();
        reject(createAbortedError());
      };

      const overallTimer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        if (extractedFrames.length === 0) {
          addFrame(captureVideoFrame(video));
        }
        clearListeners();
        if (extractedFrames.length > 0) resolve(extractedFrames);
        else reject(new Error('Video frame extraction timed out'));
      }, VIDEO_EXTRACTION_OVERALL_TIMEOUT_MS);

      const metaTimer = window.setTimeout(() => {
        if (settled || startedExtraction) return;
        // If metadata stalled on mobile Chrome, attempt to capture current frame immediately
        const frame = captureVideoFrame(video);
        if (frame) {
          settled = true;
          clearListeners();
          resolve([frame]);
        }
      }, VIDEO_METADATA_TIMEOUT_MS);

      signal?.addEventListener('abort', onAbort, { once: true });

      video.onerror = () => {
        if (settled) return;
        settled = true;
        clearListeners();
        reject(new Error('Failed to load video element'));
      };

      const runExtraction = async () => {
        if (settled || startedExtraction) return;
        startedExtraction = true;
        window.clearTimeout(metaTimer);
        onFrameProgress?.(15);

        try {
          const duration = video.duration;
          const validDuration = Number.isFinite(duration) && duration > 0;

          // 3 evenly spaced fast sample points: 15%, 50%, 85%
          const timestamps = validDuration
            ? VIDEO_FRAME_PERCENTAGES.map((pct) => {
                const maxT = Math.max(0.02, duration - 0.05);
                return Math.max(0.02, Math.min(maxT, duration * pct));
              })
            : [0.25, 1.0, 2.0];

          const frameMilestones = [25, 35, 45];
          for (let idx = 0; idx < timestamps.length; idx += 1) {
            const t = timestamps[idx];
            if (settled || signal?.aborted) break;
            const ok = await seekVideo(video, t, VIDEO_PER_FRAME_TIMEOUT_MS, signal);
            if (signal?.aborted) break;
            if (ok) {
              addFrame(captureVideoFrame(video));
            } else {
              // If seek stalled on mobile Chrome, grab currently decoded frame immediately & move on
              addFrame(captureVideoFrame(video));
            }
            onFrameProgress?.(frameMilestones[Math.min(idx, frameMilestones.length - 1)]);
            if (extractedFrames.length >= 3) break;
          }

          if (signal?.aborted) {
            if (!settled) {
              settled = true;
              clearListeners();
              reject(createAbortedError());
            }
            return;
          }

          // Final fallback to currently decoded frame if all seeks timed out
          if (extractedFrames.length === 0) {
            addFrame(captureVideoFrame(video));
          }

          if (settled) return;
          settled = true;
          clearListeners();

          if (extractedFrames.length === 0) {
            reject(new Error('No frames extracted from video'));
          } else {
            resolve(extractedFrames);
          }
        } catch (err) {
          if (settled) return;
          settled = true;
          clearListeners();
          reject(err);
        }
      };

      video.onloadedmetadata = () => {
        void runExtraction();
      };
      video.onloadeddata = () => {
        void runExtraction();
      };

      video.src = objectUrl;
      try {
        video.load();
      } catch {}
    });
  } finally {
    try {
      video.pause();
      video.removeAttribute('src');
      video.load();
    } catch {}
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Primary pre-upload moderation function.
 * Evaluates lightweight resized images (512px), 3 fast video frames (448px),
 * and text/captions against strict family-safe guidelines without touching the original upload file.
 *
 * ABORT SAFETY:
 * If `signal` is aborted (user closed modal), exits silently with { allowed: false, aborted: true }
 * and emits ZERO alerts, ZERO toasts, and ZERO state noise.
 *
 * FAIL-CLOSED:
 * If the network fails, times out (12s), or the server errors, ALWAYS returns { allowed: false }.
 */
export async function moderateSubmission({
  file,
  text,
  mediaType = 'auto',
  signal,
  onProgress,
}: ModerateSubmissionParams): Promise<ModerationResult> {
  if (signal?.aborted) {
    return { allowed: false, aborted: true, category: 'inappropriate_other', reason_ar: '' };
  }

  const cleanText = typeof text === 'string' ? text.trim() : '';

  // Check if blob is already verified safe in this session
  if (file instanceof Blob && !cleanText) {
    const cached = passedCache.get(file);
    if (cached && cached.allowed === true) {
      onProgress?.(100, 'اكتمل الفحص');
      return cached;
    }
  }

  // If completely empty submission (no media, no text), return safe pass-through
  if (!file && !cleanText) {
    return { allowed: true, category: 'safe', reason_ar: '' };
  }

  let currentPercent = 0;
  const emitProgress = (percent: number, stageLabel?: string) => {
    if (signal?.aborted) return;
    const clamped = Math.min(100, Math.max(currentPercent, Math.round(percent)));
    currentPercent = clamped;
    try {
      onProgress?.(clamped, stageLabel);
    } catch {}
    dispatchGlobalModerationProgress(clamped, stageLabel);
  };

  setCheckingState(true);
  // Stage 1 — Media Preparation (0% -> 35%/45%)
  emitProgress(10, 'تجهيز الوسائط...');

  let analysisInterval: number | null = null;
  const clearAnalysisInterval = () => {
    if (analysisInterval !== null) {
      window.clearInterval(analysisInterval);
      analysisInterval = null;
    }
  };

  try {
    let imageBase64 = '';
    let frames: string[] = [];
    let detectedType: 'image' | 'video' = 'image';

    if (file) {
      const kind = mediaType !== 'auto' ? mediaType : detectMediaKind(file);

      // Voice note / audio files contain no visual frames
      if (kind === 'audio') {
        if (!cleanText) {
          emitProgress(100, 'اكتمل الفحص');
          return { allowed: true, category: 'safe', reason_ar: '' };
        }
        emitProgress(35, 'تجهيز الوسائط...');
      } else if (kind === 'video' && file instanceof Blob) {
        detectedType = 'video';
        frames = await extractVideoTimelineFrames(file, signal, (videoPct) => {
          emitProgress(videoPct, 'تجهيز الوسائط...');
        });
      } else {
        detectedType = 'image';
        imageBase64 = await compressImageToJpegBase64(file, signal);
        emitProgress(35, 'تجهيز الوسائط...');
      }
    } else {
      emitProgress(35, 'تجهيز الوسائط...');
    }

    if (signal?.aborted) {
      return { allowed: false, aborted: true, category: 'inappropriate_other', reason_ar: '' };
    }

    const payload: Record<string, any> = {
      mediaType: detectedType,
      text: cleanText || undefined,
    };

    if (frames.length > 0) {
      payload.frames = frames;
    } else if (imageBase64) {
      payload.imageBase64 = imageBase64;
    }

    // Stage 2 — AI Security Analysis (45% -> 92% smooth easing while awaiting network response)
    emitProgress(45, 'جاري الفحص الأمني...');

    // Link caller AbortSignal + internal 12s timeout AbortController
    const controller = new AbortController();
    const onCallerAbort = () => {
      clearAnalysisInterval();
      controller.abort();
    };
    signal?.addEventListener('abort', onCallerAbort, { once: true });
    const timer = window.setTimeout(() => controller.abort(), MODERATION_REQUEST_TIMEOUT_MS);

    let simulatedPercent = Math.max(currentPercent, 45);
    analysisInterval = window.setInterval(() => {
      if (signal?.aborted || controller.signal.aborted) {
        clearAnalysisInterval();
        return;
      }
      const remaining = 92 - simulatedPercent;
      if (remaining <= 0.4) return;
      const step = Math.max(1, Math.round(remaining * 0.14));
      simulatedPercent = Math.min(92, simulatedPercent + step);
      emitProgress(simulatedPercent, 'جاري الفحص الأمني...');
    }, 180);

    let rawData: any = null;
    try {
      const response = await fetch('/api/gemini/moderate-submission', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify(payload),
      });

      rawData = await response.json().catch(() => null);
    } catch {
      // Only retry alternate route if neither caller aborted nor 12s timeout elapsed
      if (!controller.signal.aborted && !signal?.aborted) {
        try {
          const retryRes = await fetch('/api/gemini/moderate-image', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify(payload),
          });
          rawData = await retryRes.json().catch(() => null);
        } catch {
          rawData = null;
        }
      } else {
        rawData = null;
      }
    } finally {
      clearAnalysisInterval();
      window.clearTimeout(timer);
      signal?.removeEventListener('abort', onCallerAbort);
    }

    // If modal was closed while request was in flight, exit completely silently!
    if (signal?.aborted) {
      return { allowed: false, aborted: true, category: 'inappropriate_other', reason_ar: '' };
    }

    // Stage 3 — Completion (100%)
    emitProgress(100, 'اكتمل الفحص');

    // FAIL-CLOSED VALIDATION: If server timed out or returned invalid structure, fail closed
    if (!rawData || typeof rawData !== 'object') {
      const failClosedResult: ModerationResult = {
        allowed: false,
        category: 'inappropriate_other',
        reason_ar: MODERATION_FAIL_CLOSED_REASON,
      };
      notifyModerationBlocked(failClosedResult);
      return failClosedResult;
    }

    const isAllowed = rawData.allowed === true && rawData.safe !== false;
    const rawCategory = typeof rawData.category === 'string' ? rawData.category : 'inappropriate_other';
    const category: ModerationCategory = isAllowed
      ? 'safe'
      : (['hugging_romance', 'kissing', 'revealing_clothing', 'exposed_body', 'inappropriate_other'].includes(rawCategory)
          ? (rawCategory as ModerationCategory)
          : 'inappropriate_other');

    const reasonAr =
      typeof rawData.reason_ar === 'string' && rawData.reason_ar.trim()
        ? rawData.reason_ar.trim()
        : isAllowed
          ? ''
          : MODERATION_DEFAULT_REJECT_REASON;

    const result: ModerationResult = {
      allowed: isAllowed,
      category,
      reason_ar: reasonAr,
    };

    if (result.allowed) {
      if (file instanceof Blob && !cleanText) {
        passedCache.set(file, result);
      }
    } else if (!signal?.aborted) {
      notifyModerationBlocked(result);
    }

    return result;
  } catch (err) {
    // Silent clean exit on user cancellation / modal close
    if (signal?.aborted || isAbortError(err)) {
      return { allowed: false, aborted: true, category: 'inappropriate_other', reason_ar: '' };
    }
    console.error('[moderateSubmission error - fail closed]', err);
    // FAIL-CLOSED: Any exception or timeout returns allowed: false
    const failClosedResult: ModerationResult = {
      allowed: false,
      category: 'inappropriate_other',
      reason_ar: MODERATION_FAIL_CLOSED_REASON,
    };
    notifyModerationBlocked(failClosedResult);
    return failClosedResult;
  } finally {
    clearAnalysisInterval();
    setCheckingState(false);
  }
}

/**
 * Convenient boolean check for upload pipelines.
 */
export async function isContentAllowed(
  file?: File | Blob | string | null,
  text?: string | null
): Promise<boolean> {
  const res = await moderateSubmission({ file, text });
  return res.allowed;
}
