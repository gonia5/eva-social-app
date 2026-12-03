import { EvaUser } from '../types';

/**
 * Centralized Security, Validation, Authorization & Anti-Exploit Utilities for вιѕнσ
 */

// 1. In-Flight Action Lock Registry (Prevents duplicate mutations, rapid double-clicks & XP inflation)
const activeLocks = new Map<string, number>();
const DEFAULT_LOCK_TIMEOUT_MS = 15_000;

export function isActionLocked(key: string): boolean {
  const expiresAt = activeLocks.get(key);
  if (!expiresAt) return false;
  if (Date.now() > expiresAt) {
    activeLocks.delete(key);
    return false;
  }
  return true;
}

export function acquireActionLock(key: string, timeoutMs = DEFAULT_LOCK_TIMEOUT_MS): boolean {
  if (isActionLocked(key)) return false;
  activeLocks.set(key, Date.now() + timeoutMs);
  return true;
}

export function releaseActionLock(key: string): void {
  activeLocks.delete(key);
}

export async function withActionLock<T>(
  key: string,
  fn: () => Promise<T>,
  fallbackValue?: T,
  timeoutMs = DEFAULT_LOCK_TIMEOUT_MS
): Promise<T | undefined> {
  if (!acquireActionLock(key, timeoutMs)) {
    return fallbackValue;
  }
  try {
    return await fn();
  } finally {
    releaseActionLock(key);
  }
}

// 2. Sane Character Limits & Input Sanitization
export const TEXT_LIMITS = {
  post: 2200,
  caption: 1000,
  storyCaption: 300,
  comment: 600,
  message: 2000,
  bio: 300,
  username: 40,
  groupName: 60,
  reportReason: 500,
} as const;

/**
 * Trims input, strips unsafe invisible control characters (preserving tabs/newlines & all Unicode/Arabic/emoji),
 * and enforces a strict maximum character length.
 */
export function sanitizeTextInput(raw: unknown, maxLength: number): string {
  if (typeof raw !== 'string') return '';
  // Remove NULL bytes and non-printable ASCII control chars except \n, \r, \t
  const cleaned = raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
  if (!cleaned) return '';
  return cleaned.length > maxLength ? cleaned.slice(0, maxLength).trim() : cleaned;
}

// 3. Strict Media File Validation (MIME & Max File Size)
export const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/heic',
  'image/heif',
]);

export const ALLOWED_VIDEO_MIMES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-m4v',
  'video/ogg',
  'video/3gpp',
]);

export const ALLOWED_AUDIO_MIMES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/webm',
  'audio/ogg',
  'audio/wav',
  'audio/aac',
  'audio/x-m4a',
]);

export const MAX_FILE_SIZES = {
  image: 15 * 1024 * 1024, // 15 MB
  video: 100 * 1024 * 1024, // 100 MB
  audio: 20 * 1024 * 1024, // 20 MB
} as const;

export interface MediaValidationResult {
  valid: boolean;
  error?: string;
}

export function validateMediaFile(
  file: File | Blob | null | undefined,
  kind: 'image' | 'video' | 'audio' | 'media' | 'any'
): MediaValidationResult {
  if (!file) {
    return { valid: false, error: 'لم يتم اختيار ملف صالح' };
  }

  const mime = String(file.type || '').toLowerCase().trim();
  const size = Number(file.size || 0);

  if (size <= 0) {
    return { valid: false, error: 'الملف المختار فارغ أو تالف' };
  }

  const isImg = mime.startsWith('image/') && (ALLOWED_IMAGE_MIMES.has(mime) || mime === 'image/*');
  const isVid = mime.startsWith('video/') && (ALLOWED_VIDEO_MIMES.has(mime) || mime === 'video/*');
  const isAud = mime.startsWith('audio/') && (ALLOWED_AUDIO_MIMES.has(mime) || mime === 'audio/*');

  if (kind === 'image') {
    if (!isImg) {
      return { valid: false, error: 'يرجى اختيار صورة بصيغة مدعومة (JPG, PNG, WebP, GIF)' };
    }
    if (size > MAX_FILE_SIZES.image) {
      return { valid: false, error: 'حجم الصورة يتجاوز الحد المسموح به (15 ميجابايت)' };
    }
    return { valid: true };
  }

  if (kind === 'video') {
    if (!isVid) {
      return { valid: false, error: 'يرجى اختيار فيديو بصيغة مدعومة (MP4, WebM, MOV)' };
    }
    if (size > MAX_FILE_SIZES.video) {
      return { valid: false, error: 'حجم الفيديو يتجاوز الحد المسموح به (100 ميجابايت)' };
    }
    return { valid: true };
  }

  if (kind === 'audio') {
    if (!isAud) {
      return { valid: false, error: 'صيغة الملف الصوتي غير مدعومة' };
    }
    if (size > MAX_FILE_SIZES.audio) {
      return { valid: false, error: 'حجم الملف الصوتي يتجاوز الحد المسموح به (20 ميجابايت)' };
    }
    return { valid: true };
  }

  // kind === 'media' (image or video)
  if (isImg) {
    if (size > MAX_FILE_SIZES.image) {
      return { valid: false, error: 'حجم الصورة يتجاوز الحد المسموح به (15 ميجابايت)' };
    }
    return { valid: true };
  }
  if (isVid) {
    if (size > MAX_FILE_SIZES.video) {
      return { valid: false, error: 'حجم الفيديو يتجاوز الحد المسموح به (100 ميجابايت)' };
    }
    return { valid: true };
  }

  return { valid: false, error: 'يرجى اختيار صورة أو فيديو بصيغة مدعومة' };
}

// 4. Role & Ownership Verification Helpers
export function isUserAdmin(user: Partial<EvaUser> | null | undefined): boolean {
  if (!user) return false;
  const role = String(user.role || '').toLowerCase();
  return role === 'admin' || role === 'moderator';
}

export function canModifyContent(
  user: Partial<EvaUser> | null | undefined,
  ownerId: string | null | undefined
): boolean {
  if (!user?.id) return false;
  if (isUserAdmin(user)) return true;
  if (!ownerId) return false;
  return String(user.id).trim() === String(ownerId).trim();
}

// 5. Real-Time Account Suspension / Ban Gate Helpers
export function isAccountSuspended(user: any): boolean {
  if (!user) return false;
  if (user.is_banned === true || user.isBanned === true) return true;
  const status = String(user.status || '').toLowerCase().trim();
  if (status === 'banned') return true;

  const bannedUntilRaw = user.bannedUntil ?? user.banned_until;
  if (bannedUntilRaw) {
    const untilMs = Date.parse(String(bannedUntilRaw));
    if (Number.isFinite(untilMs) && untilMs > Date.now()) {
      return true;
    }
  }

  if (status === 'suspended' && !bannedUntilRaw) {
    return true;
  }

  return false;
}

export function getRemainingBanLabel(bannedUntilRaw?: string | null): string {
  if (!bannedUntilRaw) return 'حظر دائم';
  const untilMs = Date.parse(String(bannedUntilRaw));
  if (!Number.isFinite(untilMs)) return 'حظر دائم';

  const diffMs = untilMs - Date.now();
  if (diffMs <= 0) return 'انتهت مدة التعليق';

  const totalMinutes = Math.ceil(diffMs / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) {
    return hours > 0 ? `متبقي ${days} يوم و ${hours} ساعة` : `متبقي ${days} يوم`;
  }
  if (hours > 0) {
    return minutes > 0 ? `متبقي ${hours} ساعة و ${minutes} دقيقة` : `متبقي ${hours} ساعة`;
  }
  return `متبقي ${Math.max(1, minutes)} دقيقة`;
}

// 6. Safe Object URL Revocation Helper (Prevents blob memory leaks)
export function safeRevokeObjectUrl(url: string | null | undefined): void {
  if (!url || typeof url !== 'string' || !url.startsWith('blob:')) return;
  try {
    URL.revokeObjectURL(url);
  } catch {}
}
