import { StoryOverlay } from '../types';

export type StoryTextBgStyle = 'none' | 'dark' | 'white';
export type StoryTextFontStyle = 'modern' | 'bold' | 'soft';
export type StoryStickerKind = 'emoji' | 'time' | 'mood';

export interface StoryOverlayItem {
  id: string;
  type: 'text' | 'sticker' | 'mention';
  /** Normalized horizontal coordinate (0..100%) */
  x: number;
  /** Normalized vertical coordinate (0..100%) */
  y: number;
  /** Uniform scale multiplier (0.55..2.4) */
  scale: number;
  rotation?: number;
  // Text overlay fields
  text?: string;
  color?: string;
  bgStyle?: StoryTextBgStyle;
  fontStyle?: StoryTextFontStyle;
  fontSize?: number;
  // Sticker overlay fields
  sticker?: string;
  stickerKind?: StoryStickerKind;
  // Mention overlay fields
  mentionedUserId?: string;
  mentionedUsername?: string;
  mentionedDisplayName?: string;
  mentionedAvatar?: string;
}

export interface StoryFilterPreset {
  id: string;
  label: string;
  css: string;
}

export const STORY_FILTERS: readonly StoryFilterPreset[] = [
  { id: 'original', label: 'أصلي', css: 'none' },
  { id: 'warm', label: 'دافئ', css: 'sepia(0.18) saturate(1.25) brightness(1.04)' },
  { id: 'cinematic', label: 'سينمائي', css: 'contrast(1.15) saturate(0.88) brightness(0.95)' },
  { id: 'night', label: 'ليلي', css: 'brightness(0.88) contrast(1.18) hue-rotate(-8deg) saturate(1.1)' },
  { id: 'pearl', label: 'لؤلؤي', css: 'brightness(1.08) contrast(0.94) saturate(1.08)' },
  { id: 'classic', label: 'كلاسيك', css: 'grayscale(1) contrast(1.12)' },
  { id: 'vivid', label: 'حيوي', css: 'saturate(1.38) contrast(1.06)' },
] as const;

export interface StoryTextColorSwatch {
  id: string;
  label: string;
  hex: string;
}

export const STORY_TEXT_COLORS: readonly StoryTextColorSwatch[] = [
  { id: 'white', label: 'أبيض', hex: '#FFFFFF' },
  { id: 'black', label: 'أسود', hex: '#111111' },
  { id: 'coral', label: 'وردي مرجاني', hex: '#FB7185' },
  { id: 'gold', label: 'ذهبي', hex: '#FACC15' },
  { id: 'sky', label: 'سماوي', hex: '#38BDF8' },
  { id: 'emerald', label: 'زمردي', hex: '#34D399' },
  { id: 'violet', label: 'بنفسجي', hex: '#A78BFA' },
] as const;

export const STORY_TEXT_FONT_STYLES: readonly {
  id: StoryTextFontStyle;
  label: string;
  className: string;
}[] = [
  { id: 'modern', label: 'عصري', className: 'font-sans font-bold tracking-normal' },
  { id: 'bold', label: 'عريض', className: 'font-sans font-black tracking-tight' },
  { id: 'soft', label: 'ناعم', className: 'font-serif font-medium tracking-wide' },
] as const;

export const STORY_EMOJI_STICKERS: readonly string[] = [
  '✨',
  '🤍',
  '🌙',
  '🔥',
  '💫',
  '🌸',
  '☕',
  '🎧',
  '👑',
  '🦋',
  '⭐',
  '🫶',
] as const;

export const STORY_MOOD_STICKERS: readonly string[] = [
  'رايق ✨',
  'أجواء ليلية 🌙',
  'في الاستوديو 🎨',
] as const;

export function formatArabicCurrentTime(date: Date = new Date()): string {
  const rawHours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const period = rawHours >= 12 ? 'م' : 'ص';
  const hours12 = rawHours % 12 || 12;
  const hh = String(hours12).padStart(2, '0');
  return `${hh}:${minutes} ${period}`;
}

export function getStoryFontClass(fontStyle?: string): string {
  switch (fontStyle) {
    case 'bold':
      return 'font-sans font-black tracking-tight';
    case 'soft':
    case 'classic':
    case 'elegant':
      return 'font-serif font-medium tracking-wide';
    case 'neon':
      return 'font-mono font-extrabold tracking-wide';
    case 'modern':
    default:
      return 'font-sans font-bold tracking-normal';
  }
}

export function collectOverlayTextsForModeration(overlays: StoryOverlayItem[]): string {
  if (!Array.isArray(overlays) || overlays.length === 0) return '';
  const parts: string[] = [];
  for (const item of overlays) {
    if (item.type === 'text' && item.text?.trim()) {
      parts.push(item.text.trim());
    } else if (item.type === 'sticker' && item.stickerKind === 'mood' && item.sticker?.trim()) {
      parts.push(item.sticker.trim());
    } else if (item.type === 'mention' && item.mentionedUsername?.trim()) {
      parts.push(`@${item.mentionedUsername.trim()}`);
    }
  }
  return parts.join(' | ');
}

/**
 * Magic prefix used to persist filter_css + overlays inside `stories.caption`
 * whenever the remote Supabase table doesn't yet have dedicated `filter_css` or `overlays` columns.
 */
const STORY_META_PREFIX = '__EVA_STORY_META_V1__:';
const LOCAL_EDITS_STORAGE_KEY = 'eva_story_edits_cache_v1';

interface EncodedStoryMeta {
  f?: string;
  o?: StoryOverlayItem[];
  c?: string;
}

export function encodeStoryCaptionWithMeta(
  cleanCaption: string,
  filterCss: string,
  overlays: StoryOverlayItem[]
): string {
  const safeFilter = filterCss && filterCss !== 'none' ? filterCss : '';
  const safeOverlays = Array.isArray(overlays) ? overlays : [];
  const trimmedCaption = (cleanCaption || '').trim();

  if (!safeFilter && safeOverlays.length === 0) {
    return trimmedCaption;
  }

  const payload: EncodedStoryMeta = {};
  if (safeFilter) payload.f = safeFilter;
  if (safeOverlays.length > 0) payload.o = safeOverlays;
  if (trimmedCaption) payload.c = trimmedCaption;

  try {
    return `${STORY_META_PREFIX}${JSON.stringify(payload)}`;
  } catch {
    return trimmedCaption;
  }
}

function normalizeRawOverlayArray(raw: unknown): StoryOverlayItem[] {
  if (!raw) return [];
  let arr: any[] = [];
  if (Array.isArray(raw)) {
    arr = raw;
  } else if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) arr = parsed;
    } catch {
      return [];
    }
  } else {
    return [];
  }

  return arr
    .filter((item) => item && typeof item === 'object')
    .map((item, index): StoryOverlayItem => {
      const rawType = item.type === 'mention' || item.type === 'sticker' ? item.type : 'text';
      const x = typeof item.x === 'number' && Number.isFinite(item.x) ? item.x : 50;
      const y = typeof item.y === 'number' && Number.isFinite(item.y) ? item.y : 50;
      const scale =
        typeof item.scale === 'number' && Number.isFinite(item.scale)
          ? Math.min(2.6, Math.max(0.5, item.scale))
          : 1;

      if (rawType === 'mention') {
        const uname = String(item.mentionedUsername || item.username || item.text || item.content || '')
          .replace(/^@+/, '')
          .trim();
        return {
          id: String(item.id || `ov_${index}`),
          type: 'mention',
          x,
          y,
          scale,
          mentionedUserId: String(item.mentionedUserId || item.userId || '').trim(),
          mentionedUsername: uname,
          mentionedDisplayName: item.mentionedDisplayName ? String(item.mentionedDisplayName) : undefined,
          mentionedAvatar: item.mentionedAvatar ? String(item.mentionedAvatar) : undefined,
        };
      }

      if (rawType === 'sticker') {
        const legacyType = item.style?.stickerType;
        const kind: StoryStickerKind =
          item.stickerKind === 'time' || item.stickerKind === 'mood' || item.stickerKind === 'emoji'
            ? item.stickerKind
            : legacyType === 'clock'
              ? 'time'
              : legacyType === 'eva_badge'
                ? 'mood'
                : 'emoji';
        return {
          id: String(item.id || `ov_${index}`),
          type: 'sticker',
          x,
          y,
          scale,
          sticker: String(item.sticker ?? item.content ?? item.text ?? ''),
          stickerKind: kind,
        };
      }

      const rawBg = item.bgStyle;
      const bgStyle: StoryTextBgStyle =
        rawBg === 'none' || rawBg === 'dark' || rawBg === 'white'
          ? rawBg
          : item.style?.backgroundColor
            ? 'dark'
            : 'none';
      const rawFont = item.fontStyle || item.style?.fontStyle;
      const fontStyle: StoryTextFontStyle =
        rawFont === 'bold' || rawFont === 'soft' || rawFont === 'modern'
          ? rawFont
          : rawFont === 'classic' || rawFont === 'elegant'
            ? 'soft'
            : 'modern';

      return {
        id: String(item.id || `ov_${index}`),
        type: 'text',
        x,
        y,
        scale,
        text: String(item.text ?? item.content ?? ''),
        color: String(item.color || item.style?.color || '#FFFFFF'),
        bgStyle,
        fontStyle,
        fontSize:
          typeof item.fontSize === 'number'
            ? item.fontSize
            : typeof item.style?.fontSize === 'number'
              ? item.style.fontSize
              : 28,
      };
    })
    .filter((item) => {
      if (item.type === 'text') return Boolean(item.text && item.text.trim());
      if (item.type === 'sticker') return Boolean(item.sticker && item.sticker.trim());
      if (item.type === 'mention') return Boolean(item.mentionedUsername && item.mentionedUsername.trim());
      return false;
    });
}

export function cacheStoryEditsLocally(
  keys: Array<string | undefined | null>,
  filterCss: string,
  overlays: StoryOverlayItem[]
): void {
  if (typeof window === 'undefined') return;
  const safeFilter = filterCss && filterCss !== 'none' ? filterCss : 'none';
  const safeOverlays = Array.isArray(overlays) ? overlays : [];
  if (safeFilter === 'none' && safeOverlays.length === 0) return;

  try {
    const raw = localStorage.getItem(LOCAL_EDITS_STORAGE_KEY);
    const map: Record<string, { f: string; o: StoryOverlayItem[]; ts: number }> = raw ? JSON.parse(raw) : {};
    const now = Date.now();
    // Prune entries older than 48h to keep storage lean
    for (const k of Object.keys(map)) {
      if (now - (map[k]?.ts || 0) > 48 * 60 * 60 * 1000) {
        delete map[k];
      }
    }
    for (const key of keys) {
      if (key && typeof key === 'string' && key.trim()) {
        map[key.trim()] = { f: safeFilter, o: safeOverlays, ts: now };
      }
    }
    localStorage.setItem(LOCAL_EDITS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function readCachedStoryEdits(
  keys: Array<string | undefined | null>
): { filterCss: string; overlays: StoryOverlayItem[] } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(LOCAL_EDITS_STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw);
    if (!map || typeof map !== 'object') return null;
    for (const key of keys) {
      if (key && typeof key === 'string' && map[key.trim()]) {
        const entry = map[key.trim()];
        return {
          filterCss: typeof entry.f === 'string' && entry.f ? entry.f : 'none',
          overlays: normalizeRawOverlayArray(entry.o),
        };
      }
    }
  } catch {}
  return null;
}

export interface ExtractedStoryEdits {
  filterCss: string;
  overlays: StoryOverlayItem[];
  cleanCaption: string;
}

/**
 * Extracts persisted filter_css, overlays, and clean caption from ANY story shape
 * (Supabase row with dedicated columns, caption-embedded metadata fallback, or local cache).
 */
export function extractStoryEdits(story: any): ExtractedStoryEdits {
  if (!story || typeof story !== 'object') {
    return { filterCss: 'none', overlays: [], cleanCaption: '' };
  }

  let filterCss =
    (typeof story.filter_css === 'string' && story.filter_css.trim()) ||
    (typeof story.filterCss === 'string' && story.filterCss.trim()) ||
    '';

  let overlays = normalizeRawOverlayArray(story.overlays ?? story.overlays_json);
  let cleanCaption = typeof story.caption === 'string' ? story.caption : '';

  // Check metadata JSON column if present
  if (story.metadata && typeof story.metadata === 'object') {
    if (!filterCss && typeof story.metadata.filter_css === 'string') {
      filterCss = story.metadata.filter_css.trim();
    } else if (!filterCss && typeof story.metadata.filterCss === 'string') {
      filterCss = story.metadata.filterCss.trim();
    }
    if (overlays.length === 0 && story.metadata.overlays) {
      overlays = normalizeRawOverlayArray(story.metadata.overlays);
    }
  }

  // Decode caption-embedded metadata marker if present (always strips marker from displayed caption)
  if (cleanCaption.startsWith(STORY_META_PREFIX)) {
    const jsonStr = cleanCaption.slice(STORY_META_PREFIX.length);
    try {
      const parsed: EncodedStoryMeta = JSON.parse(jsonStr);
      if (!filterCss && typeof parsed.f === 'string' && parsed.f.trim()) {
        filterCss = parsed.f.trim();
      }
      if (overlays.length === 0 && Array.isArray(parsed.o)) {
        overlays = normalizeRawOverlayArray(parsed.o);
      }
      cleanCaption = typeof parsed.c === 'string' ? parsed.c : '';
    } catch {
      cleanCaption = '';
    }
  }

  // Fallback to local edits cache if DB stripped custom columns
  if ((!filterCss || filterCss === 'none') && overlays.length === 0) {
    const cached = readCachedStoryEdits([story.id, story.media_url, story.mediaUrl]);
    if (cached) {
      filterCss = cached.filterCss;
      overlays = cached.overlays;
    }
  }

  return {
    filterCss: filterCss || 'none',
    overlays,
    cleanCaption,
  };
}

export function toLegacyStoryOverlays(overlays: StoryOverlayItem[]): StoryOverlay[] {
  return overlays.map((item) => ({
    ...item,
    content:
      item.type === 'text'
        ? item.text || ''
        : item.type === 'sticker'
          ? item.sticker || ''
          : `@${item.mentionedUsername || ''}`,
  }));
}
