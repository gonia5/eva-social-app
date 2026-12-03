/**
 * Instagram-grade @username formatting, display-name resolution, and dual-search ranking utilities.
 * Guarantees clean lowercase handles without spaces, a single leading '@' (never '@@'),
 * and consistent LTR rendering across Arabic RTL layouts.
 */

export const USERNAME_PRIMARY_CLASS =
  'inline-block font-sans font-semibold tracking-tight text-[14px] leading-tight';

export const USERNAME_SUBTLE_CLASS =
  'inline-block font-sans font-medium tracking-tight text-[12px] text-zinc-400 leading-tight';

const DUMMY_USERNAMES_SET = new Set([
  'مستخدم إيفا',
  'مستخدم ايفا',
  'عضو إيفا',
  'عضو ايفا',
  'مستخدم eva',
  'عضو eva',
  'عضو في إيفا',
  'eva_user',
  '@eva_user',
  'مستخدم_إيفا',
  'مستخدم_ايفا',
  'عضو_eva',
  'مستخدم_eva',
  'eva user',
  'مستخدم вιѕнσ',
  'عضو вιѕнσ',
  'مستخدم',
  'user',
  'anonymous',
  'unknown',
]);

export function isDummyUsername(raw?: unknown): boolean {
  if (typeof raw !== 'string') return true;
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (/^https?:\/\//i.test(trimmed) || trimmed.includes('supabase.co')) return true;
  const lower = trimmed.replace(/^@+/, '').trim().toLowerCase();
  return !lower || DUMMY_USERNAMES_SET.has(lower);
}

export function pickAuthenticName(...candidates: Array<unknown>): string {
  for (const cand of candidates) {
    if (typeof cand !== 'string') continue;
    const trimmed = cand.trim();
    if (!isDummyUsername(trimmed)) {
      return trimmed;
    }
  }
  return '';
}

export interface ResolvedRealAuthor {
  authorId: string;
  isMe: boolean;
  displayName: string;
  username: string;
  handle: string;
  avatar: string;
}

export function resolveRealAuthorName(params: {
  item?: any;
  profile?: any;
  currentUser?: any;
  sessionUser?: any;
}): ResolvedRealAuthor {
  const { item, profile, currentUser, sessionUser } = params;
  const rawAuthorId = String(
    item?.user_id ||
      item?.author_id ||
      item?.creator_id ||
      item?.authorId ||
      item?.userId ||
      item?.user?.id ||
      item?.author?.id ||
      item?.profiles?.id ||
      item?.users?.id ||
      profile?.id ||
      ''
  ).trim();

  const activeSessionId = String(sessionUser?.id || currentUser?.id || '').trim();
  const isMe = Boolean(
    rawAuthorId &&
      activeSessionId &&
      rawAuthorId.toLowerCase() === activeSessionId.toLowerCase()
  );

  const displayName = isMe
    ? pickAuthenticName(
        currentUser?.full_name,
        currentUser?.display_name,
        currentUser?.name,
        currentUser?.username,
        currentUser?.handle,
        profile?.full_name,
        profile?.display_name,
        profile?.username
      ) || 'أنا'
    : pickAuthenticName(
        profile?.full_name,
        profile?.display_name,
        profile?.name,
        profile?.username,
        profile?.handle,
        item?.profiles?.full_name,
        item?.profiles?.display_name,
        item?.profiles?.username,
        item?.users?.display_name,
        item?.users?.username,
        item?.user?.display_name,
        item?.user?.full_name,
        item?.user?.name,
        item?.user?.username,
        item?.author?.display_name,
        item?.author?.full_name,
        item?.author?.name,
        item?.author?.username,
        item?.username,
        item?.user_name,
        item?.author_name,
        item?.authorName,
        item?.handle,
        item?.author_handle
      ) || 'مستخدم';

  const rawHandleCandidate = isMe
    ? pickAuthenticName(
        currentUser?.username,
        currentUser?.handle,
        profile?.username,
        profile?.handle,
        displayName
      )
    : pickAuthenticName(
        profile?.username,
        profile?.handle,
        item?.profiles?.username,
        item?.users?.username,
        item?.user?.handle,
        item?.user?.username,
        item?.author?.handle,
        item?.author?.username,
        item?.author_handle,
        item?.username,
        displayName
      );

  const cleanUsernameSlug = (rawHandleCandidate || displayName)
    .replace(/^@+/, '')
    .trim();
  const handle = `@${cleanUsernameSlug.replace(/\s+/g, '_')}`;

  const avatar = String(
    (isMe ? currentUser?.avatar_url || currentUser?.avatar : '') ||
      profile?.avatar_url ||
      profile?.avatar ||
      item?.profiles?.avatar_url ||
      item?.users?.avatar_url ||
      item?.user?.avatar_url ||
      item?.user?.avatar ||
      item?.author?.avatar_url ||
      item?.author?.avatar ||
      item?.user_avatar ||
      item?.author_avatar ||
      item?.avatar_url ||
      item?.avatar ||
      ''
  ).trim();

  return {
    authorId: rawAuthorId,
    isMe,
    displayName: displayName.replace(/^@+/, '').trim() || (isMe ? 'أنا' : 'مستخدم'),
    username: cleanUsernameSlug || (isMe ? 'أنا' : 'مستخدم'),
    handle,
    avatar,
  };
}

/**
 * Normalizes any raw username/handle into a clean handle slug WITHOUT leading '@'.
 * Trims whitespace, strips any leading '@'s, strips accidental email domains,
 * replaces whitespace with underscores, and lowercases.
 */
export function normalizeCleanUsername(raw?: string | null, fallback = 'user'): string {
  if (!raw || typeof raw !== 'string') return fallback;
  let cleaned = raw.trim();
  if (!cleaned) return fallback;

  // Reject raw URLs accidentally stored as usernames
  if (/^https?:\/\//i.test(cleaned) || cleaned.includes('supabase.co')) {
    return fallback;
  }

  // Strip any leading '@' symbols first
  cleaned = cleaned.replace(/^@+/, '').trim();

  // If an email was passed (e.g. "john.doe@gmail.com"), take the local part
  if (cleaned.includes('@')) {
    cleaned = cleaned.split('@')[0].trim();
  }

  // Collapse internal spaces into underscores and lowercase
  cleaned = cleaned.replace(/\s+/g, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, '').toLowerCase();

  return cleaned || fallback;
}

export const ENGLISH_USERNAME_REGEX = /^[a-zA-Z0-9._]+$/;

/**
 * Strips any characters outside [a-zA-Z0-9._], removes leading '@', and lowercases.
 */
export function sanitizeEnglishUsername(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw.trim().replace(/^@+/, '').replace(/[^a-zA-Z0-9._]/g, '').toLowerCase();
}

/**
 * Resolves a clean English-only username WITHOUT leading '@' for profile headers & handles.
 * Never returns an Arabic display name if an English username/handle or email local part exists.
 */
export function getEnglishUsername(userOrRaw: any, fallback = 'user'): string {
  if (!userOrRaw) return fallback;
  if (typeof userOrRaw === 'string') {
    const cleaned = sanitizeEnglishUsername(userOrRaw);
    return cleaned || fallback;
  }

  const rawCandidates = [
    userOrRaw.username,
    userOrRaw.user_name,
    userOrRaw.userName,
    userOrRaw.author_username,
    userOrRaw.user?.username,
    userOrRaw.author?.username,
    userOrRaw.handle,
    userOrRaw.author_handle,
    userOrRaw.authorHandle,
    userOrRaw.user?.handle,
    userOrRaw.author?.handle,
  ];

  // 1. Prefer an exact clean English username/handle (excluding generic 'user')
  for (const cand of rawCandidates) {
    if (typeof cand !== 'string') continue;
    const stripped = cand.trim().replace(/^@+/, '');
    if (!stripped || /^https?:\/\//i.test(stripped) || stripped.includes('supabase.co')) continue;
    if (ENGLISH_USERNAME_REGEX.test(stripped) && stripped.toLowerCase() !== 'user') {
      return stripped.toLowerCase();
    }
  }

  // 2. Fallback to sanitized email local part if valid English
  const email = userOrRaw.email || userOrRaw.user?.email;
  if (typeof email === 'string' && email.includes('@')) {
    const localPart = sanitizeEnglishUsername(email.split('@')[0]);
    if (localPart && localPart.length >= 2 && localPart !== 'user') {
      return localPart;
    }
  }

  // 3. Fallback to stripping non-English chars from any candidate
  for (const cand of rawCandidates) {
    if (typeof cand !== 'string') continue;
    const cleaned = sanitizeEnglishUsername(cand);
    if (cleaned && cleaned !== 'user') {
      return cleaned;
    }
  }

  return fallback;
}

/**
 * Extracts the canonical raw handle slug (without '@') from a user object or string.
 */
export function extractRawUsername(userOrRaw: any, fallback = 'user'): string {
  if (!userOrRaw) return fallback;
  if (typeof userOrRaw === 'string') {
    return normalizeCleanUsername(userOrRaw, fallback);
  }

  const candidateUsername =
    userOrRaw.username ||
    userOrRaw.user_name ||
    userOrRaw.userName ||
    userOrRaw.author_username ||
    userOrRaw.user?.username ||
    userOrRaw.author?.username ||
    '';

  const candidateHandle =
    userOrRaw.handle ||
    userOrRaw.author_handle ||
    userOrRaw.authorHandle ||
    userOrRaw.user?.handle ||
    userOrRaw.author?.handle ||
    '';

  const cleanedHandle = normalizeCleanUsername(candidateHandle, '');
  const cleanedUsername = normalizeCleanUsername(candidateUsername, '');

  // Prefer valid English username first, then valid English handle (so Arabic legacy usernames don't override English handles)
  if (cleanedUsername && ENGLISH_USERNAME_REGEX.test(cleanedUsername) && cleanedUsername !== 'user') {
    return cleanedUsername;
  }
  if (cleanedHandle && ENGLISH_USERNAME_REGEX.test(cleanedHandle) && cleanedHandle !== 'user') {
    return cleanedHandle;
  }
  if (cleanedUsername && !isDummyUsername(cleanedUsername)) {
    return cleanedUsername;
  }
  if (cleanedHandle && !isDummyUsername(cleanedHandle)) {
    return cleanedHandle;
  }

  return normalizeCleanUsername(
    userOrRaw.full_name || userOrRaw.fullName || userOrRaw.name || userOrRaw.display_name || userOrRaw.displayName,
    fallback
  );
}

/**
 * Formats a user object or raw string into a crisp '@username' handle.
 * Guaranteed single leading '@' (never '@@'), trimmed, lowercase, no spaces.
 */
export function formatAtUsername(userOrRaw: any, fallback = 'user'): string {
  const slug = extractRawUsername(userOrRaw, fallback);
  return `@${slug.replace(/^@+/, '')}`;
}

/**
 * Resolves a user's human display name (full_name / display_name / name / username).
 */
export function getUserDisplayName(user: any, fallback = 'مستخدم'): string {
  if (!user) return fallback;
  if (typeof user === 'string') {
    const trimmed = user.trim();
    return !isDummyUsername(trimmed) ? trimmed : fallback;
  }

  const candidates = [
    user.full_name,
    user.fullName,
    user.display_name,
    user.displayName,
    user.name,
    user.username,
    user.user?.full_name,
    user.user?.name,
    user.user?.username,
    user.author?.full_name,
    user.author?.name,
    user.author?.username,
  ];

  for (const val of candidates) {
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (!isDummyUsername(trimmed)) {
        return trimmed;
      }
    }
  }

  return fallback;
}

/**
 * Strips leading '@' and whitespace from search queries for dual username + display name matching.
 */
export function sanitizeSearchQuery(query: string): string {
  return String(query || '').trim().replace(/^@+/, '').trim();
}

/**
 * Scores how well a user matches a search query across BOTH username/handle and full_name/display_name.
 * Strictly ranks exact & prefix username matches ahead of display-name matches.
 * Returns 0 when there is no match.
 */
export function scoreUserSearchMatch(user: any, rawQuery: string): number {
  const cleanQ = sanitizeSearchQuery(rawQuery).toLowerCase();
  if (!cleanQ || !user) return 0;

  const cleanNoSpaceQ = cleanQ.replace(/\s+/g, '_');
  const uname = extractRawUsername(user, '').toLowerCase();
  const rawHandle = normalizeCleanUsername(user.handle || '', '').toLowerCase();
  const displayName = getUserDisplayName(user, '').toLowerCase();
  const fullName = String(user.full_name || user.fullName || user.name || user.display_name || '').trim().toLowerCase();

  // 1. Exact username / handle match (highest priority)
  if ((uname && (uname === cleanQ || uname === cleanNoSpaceQ)) || (rawHandle && (rawHandle === cleanQ || rawHandle === cleanNoSpaceQ))) {
    return 100;
  }

  // 2. Prefix username / handle match
  if ((uname && (uname.startsWith(cleanQ) || uname.startsWith(cleanNoSpaceQ))) || (rawHandle && (rawHandle.startsWith(cleanQ) || rawHandle.startsWith(cleanNoSpaceQ)))) {
    return 85;
  }

  // 3. Substring username / handle match
  if ((uname && (uname.includes(cleanQ) || uname.includes(cleanNoSpaceQ))) || (rawHandle && (rawHandle.includes(cleanQ) || rawHandle.includes(cleanNoSpaceQ)))) {
    return 65;
  }

  // 4. Exact display/full name match
  if ((fullName && fullName === cleanQ) || (displayName && displayName === cleanQ)) {
    return 55;
  }

  // 5. Prefix display/full name match
  if ((fullName && fullName.startsWith(cleanQ)) || (displayName && displayName.startsWith(cleanQ))) {
    return 45;
  }

  // 6. Substring display/full name match
  if ((fullName && fullName.includes(cleanQ)) || (displayName && displayName.includes(cleanQ))) {
    return 30;
  }

  return 0;
}

/**
 * Filters and ranks a list of users by dual username + display name matching,
 * prioritizing exact and prefix @username matches first.
 */
export function filterAndRankUsers<T = any>(users: T[], rawQuery: string, limit = 10): T[] {
  if (!Array.isArray(users) || users.length === 0) return [];
  const cleanQ = sanitizeSearchQuery(rawQuery);
  if (!cleanQ) return [];

  const scored: Array<{ user: T; score: number }> = [];
  for (const user of users) {
    const score = scoreUserSearchMatch(user, cleanQ);
    if (score > 0) {
      scored.push({ user, score });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const unameA = extractRawUsername(a.user, '');
    const unameB = extractRawUsername(b.user, '');
    return unameA.localeCompare(unameB);
  });

  return scored.slice(0, limit).map((item) => item.user);
}
