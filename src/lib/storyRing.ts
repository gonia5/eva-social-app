import { useEffect, useState } from 'react';

const LEGACY_VIEWED_STORIES_KEY = 'bisho_viewed_story_ids_v1';
const VIEWED_STORIES_KEY_PREFIX = 'bisho_viewed_stories_';
const STORY_VIEWED_EVENT = 'bisho_story_viewed';
const MAX_STORED_VIEWED_IDS = 500;

let activeViewedUserId: string | null = null;

export const STORY_RING_UNSEEN_CLASS =
  'p-[2px] bg-gradient-to-tr from-[#7C3AED] via-[#C026D3] to-[#F472B6]';

export const STORY_RING_VIEWED_CLASS =
  'p-[2px] bg-zinc-300 dark:bg-zinc-700';

export const STORY_RING_CUTOUT_CLASS =
  'p-[2px] bg-white dark:bg-[#000000]';

export function getStoryRingClass(isViewed: boolean): string {
  return isViewed ? STORY_RING_VIEWED_CLASS : STORY_RING_UNSEEN_CLASS;
}

export function setActiveViewedStoryUser(userId?: string | null): void {
  const clean = String(userId || '').trim();
  activeViewedUserId = clean || null;
}

function getStorageKey(userId?: string | null): string {
  const resolved = String(userId || activeViewedUserId || '').trim();
  return resolved ? `${VIEWED_STORIES_KEY_PREFIX}${resolved}` : LEGACY_VIEWED_STORIES_KEY;
}

export function readViewedStoryIdsForUser(userId?: string | null): Set<string> {
  try {
    const key = getStorageKey(userId);
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return new Set(parsed.map((id) => String(id).trim()).filter(Boolean));
      }
    }
    if (key !== LEGACY_VIEWED_STORIES_KEY) {
      const legacyRaw = localStorage.getItem(LEGACY_VIEWED_STORIES_KEY);
      if (legacyRaw) {
        const parsedLegacy = JSON.parse(legacyRaw);
        if (Array.isArray(parsedLegacy) && parsedLegacy.length > 0) {
          const migrated = parsedLegacy
            .map((id) => String(id).trim())
            .filter(Boolean)
            .slice(-MAX_STORED_VIEWED_IDS);
          localStorage.setItem(key, JSON.stringify(migrated));
          return new Set(migrated);
        }
      }
    }
    return new Set();
  } catch {
    return new Set();
  }
}

export function mergeViewedStoryIdsLocal(
  storyIds: Iterable<string | number | null | undefined>,
  userId?: string | null
): Set<string> {
  const existing = readViewedStoryIdsForUser(userId);
  let changed = false;
  for (const rawId of storyIds) {
    const cleanId = String(rawId || '').trim();
    if (cleanId && !existing.has(cleanId)) {
      existing.add(cleanId);
      changed = true;
    }
  }
  if (changed) {
    try {
      const trimmed = Array.from(existing).slice(-MAX_STORED_VIEWED_IDS);
      localStorage.setItem(getStorageKey(userId), JSON.stringify(trimmed));
      window.dispatchEvent(
        new CustomEvent(STORY_VIEWED_EVENT, {
          detail: { userId: String(userId || activeViewedUserId || '').trim() },
        })
      );
      return new Set(trimmed);
    } catch {}
  }
  return existing;
}

export function isStoryViewedLocal(
  storyId?: string | number | null,
  userId?: string | null
): boolean {
  const cleanId = String(storyId || '').trim();
  if (!cleanId) return false;
  return readViewedStoryIdsForUser(userId).has(cleanId);
}

export function areStoriesAllViewedLocal(
  stories: Array<{ id?: string | number | null }>,
  userId?: string | null
): boolean {
  if (!Array.isArray(stories) || stories.length === 0) return false;
  const viewedSet = readViewedStoryIdsForUser(userId);
  return stories.every((s) => {
    const sid = String(s?.id || '').trim();
    return Boolean(sid) && viewedSet.has(sid);
  });
}

export function markStoryViewedLocal(
  storyId?: string | number | null,
  userId?: string | null
): void {
  const cleanId = String(storyId || '').trim();
  if (!cleanId) return;
  try {
    const set = readViewedStoryIdsForUser(userId);
    if (set.has(cleanId)) return;
    set.add(cleanId);
    const trimmed = Array.from(set).slice(-MAX_STORED_VIEWED_IDS);
    localStorage.setItem(getStorageKey(userId), JSON.stringify(trimmed));
    window.dispatchEvent(
      new CustomEvent(STORY_VIEWED_EVENT, {
        detail: {
          storyId: cleanId,
          userId: String(userId || activeViewedUserId || '').trim(),
        },
      })
    );
  } catch {}
}

export function getLatestStoryTimestamp(
  stories: Array<{ created_at?: string | null; createdAt?: string | null }> | undefined | null
): number {
  if (!Array.isArray(stories) || stories.length === 0) return 0;
  let latest = 0;
  for (const st of stories) {
    const raw = st?.created_at || st?.createdAt;
    if (!raw) continue;
    const ts = new Date(raw).getTime();
    if (!Number.isNaN(ts) && ts > latest) {
      latest = ts;
    }
  }
  return latest;
}

export function useViewedStorySync(): number {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const handleViewed = () => setVersion((v) => v + 1);
    window.addEventListener(STORY_VIEWED_EVENT, handleViewed);
    return () => window.removeEventListener(STORY_VIEWED_EVENT, handleViewed);
  }, []);
  return version;
}
