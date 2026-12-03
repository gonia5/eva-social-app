export interface GeminiFailoverMessage {
  role: 'user' | 'model';
  text: string;
}

export interface ExecuteGeminiFailoverParams {
  userMessage: string;
  messages?: GeminiFailoverMessage[];
  mode?: 'chat' | 'dm_run_mention' | 'voice_call';
  participants?: {
    senderName: string;
    partnerName: string;
    isGroup?: boolean;
  };
  timeoutMs?: number;
}

const DEFAULT_FALLBACK_REPLY =
  'أهلين يا شباب! صار عندي شوية ضغط ثانية وحدة، نادوني @run مرة تانية وهلق بكون معكن.';

/**
 * Executes a Gemini generation request via the server-side failover route
 * (`/api/gemini/eva-chat`) with automatic retry on transient network/5xx errors
 * and a hard timeout so in-chat AI replies never freeze or hang.
 */
export async function executeWithGeminiFailover({
  userMessage,
  messages = [],
  mode = 'dm_run_mention',
  participants,
  timeoutMs = 18000,
}: ExecuteGeminiFailoverParams): Promise<string> {
  const maxAttempts = 2;
  let lastError: unknown = null;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch('/api/gemini/eva-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          mode,
          userMessage,
          messages,
          participants,
        }),
      });

      const data = await response.json().catch(() => null);

      if (response.ok && data?.success && typeof data.reply === 'string' && data.reply.trim()) {
        return data.reply.trim();
      }

      lastError = new Error(data?.error || `HTTP ${response.status}`);

      // Retry once on transient overload / server errors
      if ((response.status === 429 || response.status >= 500) && attempt < maxAttempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, 450));
        continue;
      }
      break;
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, 450));
        continue;
      }
    } finally {
      window.clearTimeout(timer);
    }
  }

  console.warn('executeWithGeminiFailover fallback triggered:', lastError);
  return DEFAULT_FALLBACK_REPLY;
}

export interface GeminiImageModerationResult {
  safe: boolean;
  allowed?: boolean;
  reason?: 'explicit' | 'error' | string;
  reason_ar?: string;
  blockedBySafetyFilter?: boolean;
  blockReason?: string;
  finishReason?: string;
  text?: string;
  error?: string;
}

export interface ModerationFramePayload {
  imageBase64: string;
  mimeType?: string;
}

function logModerateImageError(err: unknown, context?: string): void {
  console.error('[moderateImage error]', context ? `${context}:` : '', err);
  try {
    const msg =
      err instanceof Error
        ? err.message
        : typeof err === 'string'
          ? err
          : JSON.stringify(err);
    void import('../lib/devQaSandbox')
      .then((mod) => {
        mod.recordDevQaError(
          `[moderateImage error]${context ? ` ${context}` : ''}`,
          msg
        );
      })
      .catch(() => {});
  } catch {}
}

/**
 * Executes a strict media moderation check (single image or multi-frame video)
 * via the server-side Gemini Vision route (`/api/gemini/moderate-image`) with
 * retry on transient network/429/5xx errors and detailed error logging.
 */
export async function executeImageModerationWithGeminiFailover({
  imageBase64,
  frames,
  mediaType = 'image',
  timeoutMs = 28000,
}: {
  imageBase64?: string;
  mimeType?: string;
  frames?: ModerationFramePayload[];
  mediaType?: 'image' | 'video';
  timeoutMs?: number;
}): Promise<GeminiImageModerationResult> {
  const maxAttempts = 2;

  const cleanFrames: ModerationFramePayload[] = [];
  if (Array.isArray(frames) && frames.length > 0) {
    for (const f of frames) {
      const raw = typeof f?.imageBase64 === 'string' ? f.imageBase64.trim() : '';
      const clean = raw.includes(',') ? raw.split(',')[1].trim() : raw;
      if (clean) {
        cleanFrames.push({
          imageBase64: clean,
          mimeType: 'image/jpeg',
        });
      }
    }
  }

  const rawSingle = typeof imageBase64 === 'string' ? imageBase64.trim() : '';
  const cleanBase64 = rawSingle.includes(',') ? rawSingle.split(',')[1].trim() : rawSingle;

  if (cleanFrames.length === 0 && !cleanBase64) {
    logModerateImageError(new Error('Empty base64 payload before request'), 'payload');
    return { safe: false, allowed: false, reason: 'error', reason_ar: '' };
  }

  const requestBody =
    cleanFrames.length > 0
      ? {
          frames: cleanFrames,
          mediaType,
        }
      : {
          imageBase64: cleanBase64,
          mimeType: 'image/jpeg',
          mediaType,
        };

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch('/api/gemini/moderate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify(requestBody),
      });

      // Retry on transient overload / gateway errors
      if (
        (response.status === 429 || response.status === 502 || response.status === 503 || response.status === 504) &&
        attempt < maxAttempts - 1
      ) {
        await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
        continue;
      }

      const rawBodyText = await response.text().catch(() => '');
      let data: any = null;
      if (rawBodyText) {
        try {
          data = JSON.parse(rawBodyText);
        } catch {
          data = null;
        }
      }

      if (response.ok && data?.success === true && typeof data.safe === 'boolean') {
        const isAllowed = data.safe === true && data.allowed !== false;
        const reasonAr = typeof data.reason_ar === 'string' ? data.reason_ar.trim() : '';

        if (!isAllowed && data.reason === 'error') {
          logModerateImageError(
            data.error || data.text || `Moderation returned error (finishReason=${data.finishReason || 'unknown'})`,
            'server-verdict'
          );
        }

        const result: GeminiImageModerationResult = {
          safe: isAllowed,
          allowed: isAllowed,
          reason: isAllowed
            ? undefined
            : data.reason === 'error'
              ? 'error'
              : 'explicit',
          reason_ar: isAllowed ? '' : reasonAr,
          blockedBySafetyFilter: Boolean(data.blockedBySafetyFilter),
          blockReason: typeof data.blockReason === 'string' ? data.blockReason : '',
          finishReason: typeof data.finishReason === 'string' ? data.finishReason : '',
          text: typeof data.text === 'string' ? data.text : '',
          error: typeof data.error === 'string' ? data.error : undefined,
        };
        return result;
      }

      const errDetail =
        data?.error ||
        (rawBodyText ? `HTTP ${response.status}: ${rawBodyText.slice(0, 180)}` : `HTTP ${response.status}`);
      logModerateImageError(new Error(errDetail), 'api');
      return {
        safe: false,
        allowed: false,
        reason: 'error',
        reason_ar: 'تعذر إتمام الفحص الأمني حالياً، يرجى المحاولة بعد قليل',
        error: errDetail,
      };
    } catch (err) {
      if (attempt < maxAttempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
        continue;
      }
      logModerateImageError(err, 'fetch');
      return {
        safe: false,
        allowed: false,
        reason: 'error',
        reason_ar: 'تعذر إتمام الفحص الأمني حالياً، يرجى المحاولة بعد قليل',
        error: err instanceof Error ? err.message : String(err),
      };
    } finally {
      window.clearTimeout(timer);
    }
  }

  return {
    safe: false,
    allowed: false,
    reason: 'error',
    reason_ar: 'تعذر إتمام الفحص الأمني حالياً، يرجى المحاولة بعد قليل',
  };
}


