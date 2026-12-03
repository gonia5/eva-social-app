import { getSupabaseClient } from './supabase';

export const WELCOME_INTRO_TRIGGER_EVENT = 'bisho:trigger-welcome-intro';
export const WELCOME_INTRO_PREVIEW_EVENT = 'bisho:preview-welcome-intro';

const INTRO_SEEN_PREFIX = 'bisho_intro_seen_';
const INTRO_PENDING_PREFIX = 'bisho_intro_pending_';
const RECENT_ACCOUNT_WINDOW_MS = 5 * 60 * 1000; // 5 minutes

// In-memory guard to prevent duplicate Supabase metadata writes in the same page session
const syncedIntroUsers = new Set<string>();

export function getIntroSeenKey(userId: string): string {
  return `${INTRO_SEEN_PREFIX}${userId}`;
}

export function getIntroPendingKey(userId: string): string {
  return `${INTRO_PENDING_PREFIX}${userId}`;
}

/**
 * Returns true if the URL currently includes `?intro=1` for instant quick testing.
 */
export function isWelcomeIntroQueryParamActive(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return new URLSearchParams(window.location.search).get('intro') === '1';
  } catch {
    return false;
  }
}

/**
 * Strips `?intro=1` cleanly from the address bar without reloading the page.
 */
export function stripWelcomeIntroQueryParam(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('intro')) {
      url.searchParams.delete('intro');
      const nextUrl = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }
  } catch {}
}

/**
 * Immediately triggers a full-length preview of the cinematic Welcome Intro
 * (used by the Founder/Admin preview button in Settings — never alters user seen flags).
 */
export function triggerWelcomeIntroPreview(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(WELCOME_INTRO_PREVIEW_EVENT));
  } catch {}
}

/**
 * Checks whether a specific user account has ALREADY seen the First-Time Welcome Intro
 * via either per-user localStorage key OR Supabase auth user_metadata.
 */
export function hasUserSeenWelcomeIntro(
  userId?: string | null,
  authUserMetadata?: Record<string, any> | null
): boolean {
  if (!userId) return true;

  if (authUserMetadata?.bisho_intro_seen === true) {
    // Mirror to localStorage so subsequent checks are instant even offline
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(getIntroSeenKey(userId), 'true');
      }
    } catch {}
    return true;
  }

  if (typeof window !== 'undefined') {
    try {
      if (window.localStorage.getItem(getIntroSeenKey(userId)) === 'true') {
        return true;
      }
    } catch {}
  }

  return false;
}

/**
 * Checks whether an account timestamp is within the last 5 minutes.
 */
export function isRecentlyCreatedAccount(createdAt?: string | null): boolean {
  if (!createdAt) return false;
  const parsedMs = Date.parse(createdAt);
  if (!Number.isFinite(parsedMs)) return false;
  const ageMs = Date.now() - parsedMs;
  return ageMs >= -60_000 && ageMs <= RECENT_ACCOUNT_WINDOW_MS;
}

/**
 * Evaluates reliably (even after full-page Google OAuth redirects!) whether
 * the signed-in user should immediately see the First-Time Welcome Intro.
 *
 * Rules:
 * - Never show if `localStorage.getItem('bisho_intro_seen_' + userId) === 'true'`
 *   or `authUser.user_metadata?.bisho_intro_seen === true`.
 * - Show when the account has NOT seen the intro yet (either newly created within
 *   the last 5 minutes via `created_at`, queued via signup, or missing the seen flag
 *   in both localStorage and Supabase `user_metadata`).
 */
export function shouldShowWelcomeIntroForUser(params: {
  userId?: string | null;
  authUser?: {
    id?: string;
    created_at?: string;
    user_metadata?: Record<string, any>;
  } | null;
  profileCreatedAt?: string | null;
}): boolean {
  const { userId, authUser, profileCreatedAt } = params;
  if (!userId) return false;

  const matchingAuthUser = authUser && authUser.id === userId ? authUser : null;
  const authMeta = matchingAuthUser?.user_metadata;

  // Hard guard: never show twice
  if (hasUserSeenWelcomeIntro(userId, authMeta)) {
    return false;
  }

  // Case 1: Explicitly queued from an active in-session signup flow
  if (hasPendingWelcomeIntro(userId)) {
    return true;
  }

  // Require authoritative Supabase Auth user before evaluating metadata/created_at
  // so we never trigger prematurely from stale cached local profile before session loads
  if (!matchingAuthUser) {
    return false;
  }

  // Case 2: Newly created account within the last 5 minutes (covers Google OAuth redirects
  // and DB-trigger-created profiles seamlessly without relying on memory/sessionStorage)
  if (
    isRecentlyCreatedAccount(matchingAuthUser.created_at) ||
    isRecentlyCreatedAccount(profileCreatedAt)
  ) {
    return true;
  }

  // Case 3: Account has never seen the intro yet (neither in localStorage nor in user_metadata)
  return matchingAuthUser.user_metadata?.bisho_intro_seen !== true;
}

/**
 * Returns true if a brand-new account was just created and is awaiting its one-time Welcome Intro.
 */
export function hasPendingWelcomeIntro(userId?: string | null): boolean {
  if (!userId || typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(getIntroPendingKey(userId)) === 'true';
  } catch {
    return false;
  }
}

export function clearPendingWelcomeIntro(userId?: string | null): void {
  if (!userId || typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(getIntroPendingKey(userId));
  } catch {}
}

/**
 * Marks a brand-new user account to display the one-time Welcome Intro immediately upon entry.
 * Strictly guarded so accounts that have already seen the intro are NEVER queued.
 */
export function markWelcomeIntroPendingForNewUser(
  userId?: string | null,
  authUserMetadata?: Record<string, any> | null
): void {
  if (!userId || typeof window === 'undefined') return;
  if (hasUserSeenWelcomeIntro(userId, authUserMetadata)) return;

  try {
    window.sessionStorage.setItem(getIntroPendingKey(userId), 'true');
  } catch {}

  try {
    window.dispatchEvent(
      new CustomEvent(WELCOME_INTRO_TRIGGER_EVENT, {
        detail: { userId },
      })
    );
  } catch {}
}

/**
 * Permanently marks the Welcome Intro as seen for this specific user:
 * 1. Saves `bisho_intro_seen_<user.id> = 'true'` in localStorage.
 * 2. Saves `{ bisho_intro_seen: true }` in Supabase Auth `user_metadata` via `supabase.auth.updateUser`
 *    (strictly WITHOUT touching `public.profiles` or altering name/username/avatar).
 */
export async function markWelcomeIntroSeen(userId?: string | null): Promise<void> {
  if (!userId) return;

  clearPendingWelcomeIntro(userId);

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(getIntroSeenKey(userId), 'true');
    } catch {}
  }

  if (syncedIntroUsers.has(userId)) return;
  syncedIntroUsers.add(userId);

  try {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const { data } = await supabase.auth.getSession();
    const activeAuthUser = data?.session?.user;
    if (!activeAuthUser || activeAuthUser.id !== userId) return;
    if (activeAuthUser.user_metadata?.bisho_intro_seen === true) return;

    await supabase.auth.updateUser({
      data: { bisho_intro_seen: true },
    });
  } catch {
    // Non-fatal: localStorage already guarantees one-time persistence on this device
  }
}
