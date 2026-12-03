import {
  moderateSubmission,
  notifyModerationBlocked,
  ModerationResult,
  ModerateSubmissionParams,
  MODERATION_CHECKING_LABEL,
  MODERATION_DEFAULT_REJECT_REASON,
  MODERATION_FAIL_CLOSED_REASON,
  CONTENT_MODERATION_EVENT_NAME,
  CONTENT_MODERATION_CHECKING_EVENT,
  CONTENT_MODERATION_PROGRESS_EVENT,
  formatModerationProgressLabel,
} from '../utils/contentModeration';
import { GeminiImageModerationResult } from '../services/geminiFailoverService';

export const IMAGE_MODERATION_WARNING_MESSAGE = MODERATION_DEFAULT_REJECT_REASON;
export const IMAGE_MODERATION_ERROR_MESSAGE = MODERATION_FAIL_CLOSED_REASON;
export const IMAGE_MODERATION_CHECKING_LABEL = MODERATION_CHECKING_LABEL;
export const IMAGE_MODERATION_EVENT_NAME = CONTENT_MODERATION_EVENT_NAME;
export const IMAGE_MODERATION_CHECKING_EVENT_NAME = CONTENT_MODERATION_CHECKING_EVENT;
export const IMAGE_MODERATION_PROGRESS_EVENT_NAME = CONTENT_MODERATION_PROGRESS_EVENT;

export {
  moderateSubmission,
  notifyModerationBlocked,
  formatModerationProgressLabel,
  type ModerationResult,
  type ModerateSubmissionParams,
};

/**
 * Global notify helper for blocked or failed moderation attempts.
 * Directly surfaces the exact Arabic reason from Gemini Vision in the UI modal.
 */
export function notifyImageModerationBlocked(
  reasonOrResult?: string | GeminiImageModerationResult | ModerationResult
): void {
  if (typeof reasonOrResult === 'object' && reasonOrResult !== null) {
    if ('category' in reasonOrResult && typeof reasonOrResult.category === 'string') {
      notifyModerationBlocked(reasonOrResult as ModerationResult);
      return;
    }
    const isError = (reasonOrResult as GeminiImageModerationResult).reason === 'error';
    const message = isError
      ? IMAGE_MODERATION_ERROR_MESSAGE
      : (reasonOrResult as GeminiImageModerationResult).reason_ar || IMAGE_MODERATION_WARNING_MESSAGE;
    notifyModerationBlocked({
      allowed: false,
      category: 'inappropriate_other',
      reason_ar: message,
    });
    return;
  }

  const message =
    typeof reasonOrResult === 'string' && reasonOrResult.trim()
      ? reasonOrResult.trim()
      : IMAGE_MODERATION_WARNING_MESSAGE;

  notifyModerationBlocked({
    allowed: false,
    category: 'inappropriate_other',
    reason_ar: message,
  });
}

/**
 * Reusable pre-upload AI media moderation gate for images (File / Blob / dataURL) and videos.
 * Routes directly through the strict fail-closed module (`src/utils/contentModeration.ts`).
 * Returns `{ safe: boolean; allowed: boolean; reason?: 'explicit' | 'error'; reason_ar: string }`.
 */
export async function moderateImage(
  file: File | Blob | string,
  text?: string | null,
  signal?: AbortSignal,
  onProgress?: (percent: number, stageLabel?: string) => void
): Promise<GeminiImageModerationResult & { aborted?: boolean }> {
  const cleanText = typeof text === 'string' ? text.trim() : '';
  if (!file && !cleanText) {
    return {
      safe: false,
      allowed: false,
      reason: 'error',
      reason_ar: IMAGE_MODERATION_ERROR_MESSAGE,
    };
  }

  const res = await moderateSubmission({
    file: file || undefined,
    text: cleanText || undefined,
    signal,
    onProgress,
  });

  if (res.aborted) {
    return {
      safe: false,
      allowed: false,
      aborted: true,
      reason: 'error',
      reason_ar: '',
    };
  }

  if (res.allowed) {
    return {
      safe: true,
      allowed: true,
      reason_ar: '',
    };
  }

  return {
    safe: false,
    allowed: false,
    reason: 'explicit',
    reason_ar: res.reason_ar || IMAGE_MODERATION_WARNING_MESSAGE,
  };
}

export const moderateMedia = moderateImage;
export default moderateImage;
