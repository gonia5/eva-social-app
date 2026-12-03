import { getSupabaseClient } from './supabase';
import { isRecentlyCreatedAccount } from './welcomeIntro';

export const THEME_PROMPT_TRIGGER_EVENT = 'bisho:trigger-theme-prompt';

const THEME_PROMPT_DONE_PREFIX = 'bisho_theme_prompt_done_';
const THEME_PROMPT_PENDING_PREFIX = 'bisho_theme_prompt_pending_';

// In-memory guard to avoid redundant Supabase auth metadata writes in the same session
const syncedThemePromptUsers = new Set<string>();

export function getThemePromptDoneKey(userId: string): string {
  return `${THEME_PROMPT_DONE_PREFIX}${userId}`;
}

export function getThemePromptPendingKey(userId: string): string {
  return `${THEME_PROMPT_PENDING_PREFIX}${userId}`;
}

/**
 * Returns true if this user account has already chosen/dismissed the initial theme prompt.
 */
export function hasCompletedThemePrompt(
  userId?: string | null,
  authUserMetadata?: Record<string, any> | null
): boolean {
  if (!userId) return true;

  if (authUserMetadata?.bisho_theme_prompt_done === true) {
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(getThemePromptDoneKey(userId), 'true');
      }
    } catch {}
    return true;
  }

  if (typeof window !== 'undefined') {
    try {
      if (window.localStorage.getItem(getThemePromptDoneKey(userId)) === 'true') {
        return true;
      }
    } catch {}
  }

  return false;
}

export function hasPendingThemePrompt(userId?: string | null): boolean {
  if (!userId || typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(getThemePromptPendingKey(userId)) === 'true';
  } catch {
    return false;
  }
}

export function clearPendingThemePrompt(userId?: string | null): void {
  if (!userId || typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(getThemePromptPendingKey(userId));
  } catch {}
}

/**
 * Queues the one-time Theme Selection Bottom Sheet strictly for a brand-new account.
 */
export function markThemePromptPendingForNewUser(
  userId?: string | null,
  authUserMetadata?: Record<string, any> | null
): void {
  if (!userId || typeof window === 'undefined') return;
  if (hasCompletedThemePrompt(userId, authUserMetadata)) return;

  try {
    window.sessionStorage.setItem(getThemePromptPendingKey(userId), 'true');
  } catch {}

  try {
    window.dispatchEvent(
      new CustomEvent(THEME_PROMPT_TRIGGER_EVENT, {
        detail: { userId },
      })
    );
  } catch {}
}

/**
 * Strictly determines whether the current user should see the one-time Theme Selection sheet.
 *
 * Unlike the welcome intro, this NEVER falls back to showing for older existing accounts on regular sign-in:
 * - Returns false if `bisho_theme_prompt_done_<user.id> === 'true'` or `user_metadata.bisho_theme_prompt_done === true`.
 * - Returns true ONLY if the account was explicitly queued during signup OR was created within the last 5 minutes
 *   (which covers full-page Google OAuth new account signups).
 */
export function shouldShowThemePromptForUser(params: {
  userId?: string | null;
  authUser?: {
    id?: string;
    created_at?: string;
    user_metadata?: Record<string, any>;
  } | null;
}): boolean {
  const { userId, authUser } = params;
  if (!userId) return false;

  const matchingAuthUser = authUser && authUser.id === userId ? authUser : null;
  const authMeta = matchingAuthUser?.user_metadata;

  // Hard one-time guard
  if (hasCompletedThemePrompt(userId, authMeta)) {
    return false;
  }

  // Case 1: Explicitly queued from a brand-new account creation flow
  if (hasPendingThemePrompt(userId)) {
    return true;
  }

  // Require authoritative Supabase Auth user before evaluating created_at
  if (!matchingAuthUser) {
    return false;
  }

  // Case 2: Brand-new OAuth/trigger account created within the last 5 minutes
  if (isRecentlyCreatedAccount(matchingAuthUser.created_at)) {
    return true;
  }

  // Existing accounts signing in normally NEVER trigger the post-signup theme sheet
  return false;
}

/**
 * Permanently records that the user completed (selected or dismissed) the one-time theme prompt.
 */
export async function markThemePromptCompleted(userId?: string | null): Promise<void> {
  if (!userId) return;

  clearPendingThemePrompt(userId);

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(getThemePromptDoneKey(userId), 'true');
    } catch {}
  }

  if (syncedThemePromptUsers.has(userId)) return;
  syncedThemePromptUsers.add(userId);

  try {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const { data } = await supabase.auth.getSession();
    const activeAuthUser = data?.session?.user;
    if (!activeAuthUser || activeAuthUser.id !== userId) return;
    if (activeAuthUser.user_metadata?.bisho_theme_prompt_done === true) return;

    await supabase.auth.updateUser({
      data: { bisho_theme_prompt_done: true },
    });
  } catch {
    // Non-fatal: localStorage already guarantees one-time persistence on this device
  }
}
