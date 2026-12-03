import {
  EvaUser,
  EvaPost,
  EvaReport,
  EvaAuditLog,
  EvaComment,
  EvaStory,
  EvaNotification,
  EvaChatMessage,
  EvaReel,
} from '../types';
import { extractStoryEdits, toLegacyStoryOverlays } from '../utils/storyEdits';
import { formatAtUsername, pickAuthenticName } from './usernameUtils';
import { getLevelInfo } from './feedAlgorithm';

/**
 * Clean Instagram-style default user silhouette icon (Data URI SVG).
 * Renders a neutral person silhouette on a dark circular background with zero external network requests.
 */
export const DEFAULT_USER_AVATAR_SVG =
  "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none'%3E%3Crect width='24' height='24' rx='12' fill='%2327272a'/%3E%3Cpath fill='%23a1a1aa' d='M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z'/%3E%3C/svg%3E";

const BLOCKED_AVATAR_PATTERNS = [
  'unsplash.com',
  'pravatar.cc',
  'picsum.photos',
  'randomuser.me',
  'dicebear.com',
  'ui-avatars.com',
  'robohash.org',
  'placehold.co',
  'via.placeholder.com',
  '/default-avatar.png',
];

export function sanitizeAvatarUrl(url?: string | null): string | undefined {
  if (!url || typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  const lower = trimmed.toLowerCase();
  for (const pattern of BLOCKED_AVATAR_PATTERNS) {
    if (lower.includes(pattern)) {
      return undefined;
    }
  }
  return trimmed;
}

/**
 * Generates an SVG Data URI featuring the first letter of the user's name
 * centered on a sleek, vibrant gradient background.
 */
export function generateLetterAvatarSvg(name?: string, id?: string): string {
  const safeName = String(name || id || 'EVA').trim();
  // Safe Unicode character extraction supporting multi-byte glyphs and emojis without splitting surrogates
  let letter = 'E';
  try {
    const chars = Array.from(safeName);
    letter = (chars[0] || 'E').toUpperCase();
    // Sanitize letter to ensure XML/SVG safety
    letter = letter.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  } catch {
    letter = 'E';
  }

  const gradients = [
    { from: '#7c3aed', to: '#4f46e5' }, // violet to indigo
    { from: '#2563eb', to: '#06b6d4' }, // blue to cyan
    { from: '#db2777', to: '#e11d48' }, // pink to rose
    { from: '#059669', to: '#0d9488' }, // emerald to teal
    { from: '#d97706', to: '#ea580c' }, // amber to orange
    { from: '#9333ea', to: '#c026d3' }, // purple to fuchsia
    { from: '#3b82f6', to: '#8b5cf6' }, // sky to violet
    { from: '#0284c7', to: '#38bdf8' }, // blue to sky
  ];

  let hash = 0;
  const key = id || safeName;
  for (let i = 0; i < key.length; i++) {
    hash = (hash << 5) - hash + key.charCodeAt(i);
    hash |= 0;
  }
  const color = gradients[Math.abs(hash) % gradients.length];

  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'>
    <defs>
      <linearGradient id='grad' x1='0%' y1='0%' x2='100%' y2='100%'>
        <stop offset='0%' stop-color='${color.from}' />
        <stop offset='100%' stop-color='${color.to}' />
      </linearGradient>
    </defs>
    <rect width='100' height='100' rx='50' fill='url(#grad)' />
    <text x='50%' y='55%' text-anchor='middle' dominant-baseline='middle' fill='#ffffff' font-family='system-ui, -apple-system, sans-serif' font-weight='800' font-size='44' letter-spacing='-0.5px'>${letter}</text>
  </svg>`.replace(/\s+/g, ' ');

  try {
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  } catch {
    try {
      return `data:image/svg+xml;utf8,${encodeURI(svg)}`;
    } catch {
      return 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="50" fill="%234f46e5"/><text x="50%" y="55%" text-anchor="middle" dominant-baseline="middle" fill="%23ffffff" font-family="system-ui" font-weight="800" font-size="44">E</text></svg>';
    }
  }
}

export function getAvatarOrDefault(url?: string | null, name?: string, id?: string): string {
  const clean = sanitizeAvatarUrl(url);
  if (clean) return clean;
  return generateLetterAvatarSvg(name, id);
}

export function normalizeUser(raw: any): EvaUser {
  if (!raw) {
    return {
      id: `usr-${Math.random().toString(36).substring(2, 7)}`,
      username: 'مستخدم',
      handle: '@user',
      email: 'user@eva.social',
      bio: '',
      xp: 0,
      level: 1,
      role: 'user',
      status: 'active',
      is_banned: false,
      isVerified: false,
      isVip: false,
      createdAt: new Date().toISOString(),
      lastActiveAt: new Date().toISOString(),
      stats: {
        postsCount: 0,
        commentsCount: 0,
        followersCount: 0,
        followingCount: 0,
        likesReceived: 0,
      },
      badges: [],
    };
  }

  const isBanned =
    raw.is_banned === true ||
    raw.status === 'banned' ||
    Boolean(
      raw.banned_at &&
        (!raw.banned_until || new Date(raw.banned_until) > new Date())
    );

  const cleanAvatar = sanitizeAvatarUrl(raw.avatar_url || raw.avatar || raw.photoURL);

  const resolvedFullName =
    pickAuthenticName(raw.full_name, raw.fullName, raw.display_name, raw.displayName, raw.name) || undefined;
  const resolvedUsername =
    pickAuthenticName(raw.username, raw.display_name, raw.full_name, raw.name, raw.handle) || 'مستخدم';

  const hasExplicitPoints =
    raw.points !== undefined && raw.points !== null && raw.points !== '' && !Number.isNaN(Number(raw.points));
  const hasExplicitXp =
    raw.xp !== undefined && raw.xp !== null && raw.xp !== '' && !Number.isNaN(Number(raw.xp));
  const resolvedXp = hasExplicitPoints
    ? Math.max(0, Number(raw.points))
    : hasExplicitXp
    ? Math.max(0, Number(raw.xp))
    : 0;
  const rawLevelNum = typeof raw.level === 'number' ? raw.level : parseInt(raw.level, 10);
  const resolvedLevel =
    hasExplicitPoints || hasExplicitXp
      ? getLevelInfo(resolvedXp).level
      : Number.isFinite(rawLevelNum) && rawLevelNum >= 1 && rawLevelNum <= 24
      ? Math.floor(rawLevelNum)
      : 1;

  return {
    id: String(raw.id || `usr-${Math.random().toString(36).substring(2, 7)}`),
    username: resolvedUsername,
    ...(resolvedFullName
      ? {
          display_name: String(resolvedFullName),
          full_name: String(resolvedFullName),
          name: String(resolvedFullName),
        }
      : {}),
    handle: formatAtUsername(raw, 'user'),
    email: String(raw.email || `${raw.id || 'user'}@eva.social`),
    avatar: cleanAvatar,
    avatar_url: cleanAvatar,
    bio: String(raw.bio || ''),
    xp: resolvedXp,
    ...(hasExplicitPoints ? { points: resolvedXp } : {}),
    level: resolvedLevel,
    role:
      raw.role === 'founder'
        ? ('founder' as any)
        : raw.role === 'admin'
        ? 'admin'
        : raw.role === 'moderator'
        ? 'moderator'
        : 'user',
    ...(raw.is_founder !== undefined ? { is_founder: Boolean(raw.is_founder) } : {}),
    ...(raw.badge !== undefined ? { badge: raw.badge } : {}),
    status: isBanned ? 'banned' : raw.status || 'active',
    is_banned: isBanned,
    isVerified: Boolean(raw.is_verified ?? raw.isVerified),
    isVip: Boolean(raw.is_vip ?? raw.isVip),
    banReason: raw.ban_reason || raw.banReason,
    bannedUntil: raw.banned_until || raw.bannedUntil || null,
    bannedAt: raw.banned_at || raw.bannedAt || null,
    createdAt: raw.created_at || raw.createdAt || new Date().toISOString(),
    lastActiveAt: raw.last_seen || raw.last_active_at || raw.lastActiveAt || '',
    stats: {
      postsCount: Number(raw.stats?.postsCount ?? raw.posts_count ?? 0),
      commentsCount: Number(raw.stats?.commentsCount ?? raw.comments_count ?? 0),
      followersCount: Number(raw.stats?.followersCount ?? raw.followers_count ?? 0),
      followingCount: Number(raw.stats?.followingCount ?? raw.following_count ?? 0),
      likesReceived: Number(raw.stats?.likesReceived ?? raw.likes_count ?? 0),
    },
    badges: Array.isArray(raw.badges) ? raw.badges : [],
    is_private: Boolean(raw.is_private ?? raw.isPrivate ?? false),
    show_online_status:
      raw.show_online_status !== undefined && raw.show_online_status !== null
        ? Boolean(raw.show_online_status)
        : true,
    media_violations_count: Number(raw.media_violations_count ?? raw.mediaViolationsCount ?? 0),
    is_safety_flagged: Boolean(raw.is_safety_flagged ?? raw.isSafetyFlagged ?? false),
    safety_flagged_at: raw.safety_flagged_at ?? raw.safetyFlaggedAt ?? null,
    ...(raw.character_url !== undefined ? { character_url: raw.character_url || null } : {}),
    ...(raw.character_config !== undefined ? { character_config: raw.character_config || null } : {}),
  } as EvaUser;
}

export function normalizeComment(raw: any, authorFallback?: EvaUser): EvaComment {
  const fallbackUser: EvaUser = authorFallback || {
    id: String(raw?.author_id || raw?.authorId || 'usr-anonymous'),
    username: raw?.author_name || raw?.authorName || 'مستخدم',
    handle: raw?.author_handle || raw?.authorHandle || '@user',
    email: 'user@eva.social',
    avatar: sanitizeAvatarUrl(raw?.author_avatar || raw?.authorAvatar),
    bio: '',
    xp: 0,
    level: 1,
    role: 'user',
    status: 'active',
    is_banned: false,
    isVerified: false,
    isVip: false,
    createdAt: new Date().toISOString(),
    lastActiveAt: new Date().toISOString(),
    stats: { postsCount: 0, commentsCount: 0, followersCount: 0, followingCount: 0, likesReceived: 0 },
    badges: [],
  };

  if (!raw) {
    return {
      id: `cmt-${Math.random().toString(36).substring(2, 7)}`,
      postId: '',
      authorId: fallbackUser.id,
      author: fallbackUser,
      content: '',
      createdAt: new Date().toISOString(),
      likesCount: 0,
    };
  }

  const joinedUser =
    raw?.user && typeof raw.user === 'object'
      ? Array.isArray(raw.user)
        ? raw.user[0]
        : raw.user
      : null;

  const resolvedAuthor = raw.author
    ? normalizeUser(raw.author)
    : joinedUser
    ? normalizeUser(joinedUser)
    : fallbackUser;

  return {
    id: String(raw.id || `cmt-${Math.random().toString(36).substring(2, 7)}`),
    postId: String(raw.post_id || raw.postId || ''),
    authorId: String(raw.author_id || raw.authorId || raw.user_id || resolvedAuthor.id),
    author: resolvedAuthor,
    user: {
      id: resolvedAuthor.id,
      username: resolvedAuthor.username,
      avatar_url: resolvedAuthor.avatar_url || resolvedAuthor.avatar,
      avatar: resolvedAuthor.avatar || resolvedAuthor.avatar_url,
    },
    content: String(raw.content || ''),
    createdAt: raw.created_at || raw.createdAt || new Date().toISOString(),
    likesCount: Number(raw.likes_count ?? raw.likesCount ?? 0),
  };
}

export const isPixabayOrExternalItem = (item: any): boolean => {
  if (!item || typeof item !== 'object') return false;
  try {
    const rawStr = JSON.stringify(item).toLowerCase();
    return (
      rawStr.includes('pixabay.com') ||
      rawStr.includes('cdn.pixabay') ||
      rawStr.includes('graufilter') ||
      rawStr.includes('reddit.com') ||
      rawStr.includes('redd.it') ||
      rawStr.includes('rapidapi')
    );
  } catch {
    return false;
  }
};

export const getMediaUrl = (post: any): string | null => {
  if (!post) return null;

  const isBlockedExternalUrl = (url: string) => {
    const lower = url.toLowerCase();
    return (
      lower.includes('pixabay.com') ||
      lower.includes('cdn.pixabay') ||
      lower.includes('commondatastorage.googleapis.com')
    );
  };

  // 1. If it's a direct URL (Standard)
  const directCandidates = [
    post.video_url,
    post.videoUrl,
    post.media_url,
    post.image_url,
    post.mediaUrl,
    post.imageUrl,
    post.url,
    post.file_url,
    post.content_url,
  ];

  for (const candidate of directCandidates) {
    if (
      typeof candidate === 'string' &&
      (candidate.startsWith('http') || candidate.startsWith('blob:') || candidate.startsWith('data:'))
    ) {
      if (isBlockedExternalUrl(candidate)) return null;
      return candidate.trim();
    }
  }

  // 2. If the legacy app stored it as an array or JSON string (e.g., '["https://..."]')
  let candidatePath: string | null = null;
  const isFromVideoField = Boolean(
    (typeof post.video_url === 'string' && post.video_url.trim()) ||
    (typeof post.videoUrl === 'string' && post.videoUrl.trim())
  );

  try {
    const rawMedia =
      post.video_url ||
      post.videoUrl ||
      post.media ||
      post.media_url ||
      post.image_url ||
      post.mediaUrl ||
      post.imageUrl ||
      post.images ||
      post.url ||
      post.file_url ||
      post.content_url;

    if (typeof rawMedia === 'string' && rawMedia.trim().startsWith('[')) {
      const parsedMedia = JSON.parse(rawMedia.trim());
      if (Array.isArray(parsedMedia) && parsedMedia.length > 0) {
        const first = parsedMedia[0];
        const extracted =
          typeof first === 'string'
            ? first
            : first?.video_url || first?.url || first?.media_url || first?.image_url || first?.path || null;
        if (typeof extracted === 'string') {
          if (isBlockedExternalUrl(extracted)) return null;
          if (extracted.startsWith('http')) return extracted.trim();
          candidatePath = extracted.trim();
        }
      }
    } else if (Array.isArray(rawMedia) && rawMedia.length > 0) {
      const first = rawMedia[0];
      const extracted =
        typeof first === 'string'
          ? first
          : first?.video_url || first?.url || first?.media_url || first?.image_url || first?.path || null;
      if (typeof extracted === 'string') {
        if (isBlockedExternalUrl(extracted)) return null;
        if (extracted.startsWith('http')) return extracted.trim();
        candidatePath = extracted.trim();
      }
    } else if (typeof rawMedia === 'string' && rawMedia.trim() !== '') {
      if (isBlockedExternalUrl(rawMedia)) return null;
      candidatePath = rawMedia.trim();
    }
  } catch (e) {
    console.warn('Failed to parse legacy media JSON', e);
  }

  // 3. If it's just a file path, prepend the Supabase Storage public URL
  if (
    candidatePath &&
    !candidatePath.startsWith('http') &&
    !candidatePath.startsWith('data:') &&
    !candidatePath.startsWith('blob:')
  ) {
    const SUPABASE_PROJECT_URL = 'https://epxvbkekdzzwmdrxrxru.supabase.co';
    const cleanPath = candidatePath.replace(/^\/+/, '');
    if (cleanPath.startsWith('storage/v1/object/public/')) {
      return `${SUPABASE_PROJECT_URL}/${cleanPath}`;
    }
    if (/^(eva_videos|posts|media|images|uploads|avatars|public)\//i.test(cleanPath)) {
      return `${SUPABASE_PROJECT_URL}/storage/v1/object/public/${cleanPath}`;
    }
    if (isFromVideoField) {
      return `${SUPABASE_PROJECT_URL}/storage/v1/object/public/eva_videos/${cleanPath}`;
    }
    return `${SUPABASE_PROJECT_URL}/storage/v1/object/public/posts/${cleanPath}`;
  }

  return null;
};

export function normalizePost(raw: any, authorFallback?: EvaUser): EvaPost {
  const joinedUser =
    raw?.user && typeof raw.user === 'object'
      ? Array.isArray(raw.user)
        ? raw.user[0]
        : raw.user
      : null;

  const fallbackAvatar = sanitizeAvatarUrl(
    joinedUser?.avatar ||
      joinedUser?.avatar_url ||
      raw.user_avatar ||
      raw.userAvatar ||
      raw.author_avatar ||
      raw.authorAvatar
  );

  let author: EvaUser = authorFallback || {
    id: String(
      joinedUser?.id ||
        raw.user_id ||
        raw.userId ||
        raw.author_id ||
        raw.authorId ||
        'usr-anonymous'
    ),
    username:
      pickAuthenticName(
        joinedUser?.display_name,
        joinedUser?.full_name,
        joinedUser?.username,
        joinedUser?.name,
        raw.display_name,
        raw.username,
        raw.user_name,
        raw.author_name,
        raw.authorName
      ) || 'مستخدم',
    handle:
      joinedUser?.handle ||
      raw.author_handle ||
      raw.authorHandle ||
      (pickAuthenticName(joinedUser?.username, raw.username)
        ? `@${pickAuthenticName(joinedUser?.username, raw.username).replace(/^@+/, '')}`
        : '@user'),
    email: joinedUser?.email || raw.email || 'user@eva.social',
    avatar: fallbackAvatar,
    avatar_url: fallbackAvatar,
    bio: joinedUser?.bio || '',
    xp: 100,
    level: 2,
    role: 'user',
    status: 'active',
    is_banned: false,
    isVerified: false,
    isVip: false,
    createdAt: new Date().toISOString(),
    lastActiveAt: new Date().toISOString(),
    stats: {
      postsCount: 1,
      commentsCount: 0,
      followersCount: 10,
      followingCount: 5,
      likesReceived: 12,
    },
    badges: [],
  };

  if (raw.author && typeof raw.author === 'object') {
    author = normalizeUser(raw.author);
  } else if (joinedUser && typeof joinedUser === 'object') {
    author = normalizeUser(joinedUser);
  }

  const joinedLikesCount = Array.isArray(raw.likes)
    ? Number(raw.likes[0]?.count ?? raw.likes.length ?? 0)
    : raw.likes && typeof raw.likes === 'object' && 'count' in raw.likes
    ? Number(raw.likes.count ?? 0)
    : undefined;

  const joinedCommentsCount = Array.isArray(raw.comments)
    ? Number(raw.comments[0]?.count ?? raw.comments.length ?? 0)
    : raw.comments && typeof raw.comments === 'object' && 'count' in raw.comments
    ? Number(raw.comments.count ?? 0)
    : undefined;

  const isLiked = Boolean(
    raw.userHasLiked ?? raw.user_has_liked ?? raw.isLiked ?? raw.isLikedByMe
  );
  const resolvedLikesCount = Number(joinedLikesCount ?? raw.likes_count ?? raw.likesCount ?? 0);
  const topic = raw.topic || raw.category || 'general';
  const resolvedMediaUrl = getMediaUrl(raw) || undefined;
  const isVideoMedia = Boolean(resolvedMediaUrl && resolvedMediaUrl.match(/\.(mp4|webm|ogg)$/i));

  return {
    id: String(raw.id || `post-${Math.random().toString(36).substring(2, 7)}`),
    authorId: author.id,
    author,
    user: {
      id: author.id,
      username: author.username,
      avatar_url: author.avatar_url || author.avatar,
      avatar: author.avatar || author.avatar_url,
    },
    content: String(raw.content || raw.caption || ''),
    mediaUrl: resolvedMediaUrl,
    mediaType:
      raw.media_type ||
      raw.mediaType ||
      (isVideoMedia || raw.video_url ? 'video' : resolvedMediaUrl ? 'image' : 'none'),
    category: topic,
    likesCount: resolvedLikesCount,
    likes_count: resolvedLikesCount,
    commentsCount: Number(joinedCommentsCount ?? raw.comments_count ?? raw.commentsCount ?? 0),
    sharesCount: Number(raw.shares_count ?? raw.sharesCount ?? 0),
    viewsCount: Number(raw.views_count ?? raw.viewsCount ?? 0),
    status: raw.status || 'published',
    isPinned: Boolean(raw.is_pinned ?? raw.isPinned),
    isFeatured: Boolean(raw.is_featured ?? raw.isFeatured),
    reportsCount: Number(raw.reports_count ?? raw.reportsCount ?? 0),
    createdAt: raw.created_at || raw.createdAt || new Date().toISOString(),
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    userHasLiked: isLiked,
    user_has_liked: isLiked,
    isLikedByMe: isLiked,
    isBookmarked: Boolean(raw.isBookmarked),
    moderationStatus: (raw.moderation_status || raw.moderationStatus || 'approved') as 'approved' | 'pending_review' | 'rejected',
    moderation_status: raw.moderation_status ?? raw.moderationStatus ?? 'approved',
    moderationReason: raw.moderation_reason || raw.moderationReason || undefined,
    moderation_reason: raw.moderation_reason || raw.moderationReason || undefined,
    is_reel: Boolean(raw.is_reel ?? raw.isReel ?? (String(raw.type || '').trim().toLowerCase() === 'reel')),
    ...(raw.type !== undefined ? { type: raw.type } : {}),
    user_id: String(raw.user_id || raw.author_id || raw.authorId || author.id),
    author_id: String(raw.author_id || raw.user_id || raw.authorId || author.id),
  };
}

export function normalizeStory(raw: any, authorFallback?: EvaUser): EvaStory {
  const joinedUser =
    raw?.user && typeof raw.user === 'object'
      ? Array.isArray(raw.user)
        ? raw.user[0]
        : raw.user
      : null;

  const baseAuthor = joinedUser ? normalizeUser(joinedUser) : authorFallback;
  const storyFallbackAvatar = sanitizeAvatarUrl(raw.authorAvatar || raw.author_avatar || raw.user_avatar);
  const author = baseAuthor || {
    id: String(raw.user_id || raw.author_id || raw.authorId || 'usr-109'),
    username:
      pickAuthenticName(raw.display_name, raw.authorName, raw.author_name, raw.user_name, raw.username) ||
      'مستخدم',
    handle: raw.authorHandle || raw.author_handle || '@user',
    email: 'user@eva.social',
    avatar: storyFallbackAvatar,
    avatar_url: storyFallbackAvatar,
    bio: '',
    xp: 0,
    level: 1,
    role: raw.authorRole || 'user',
    status: 'active',
    is_banned: false,
    isVerified: false,
    isVip: false,
    createdAt: new Date().toISOString(),
    lastActiveAt: new Date().toISOString(),
    stats: { postsCount: 0, commentsCount: 0, followersCount: 0, followingCount: 0, likesReceived: 0 },
    badges: [],
  };

  const edits = extractStoryEdits(raw);
  return {
    id: String(raw.id || `story-${Math.random().toString(36).substring(2, 7)}`),
    authorId: author.id,
    author,
    user: {
      id: author.id,
      username: author.username,
      avatar_url: author.avatar_url || author.avatar,
      avatar: author.avatar || author.avatar_url,
    },
    mediaUrl: raw.media_url || raw.mediaUrl || '',
    caption: edits.cleanCaption || '',
    createdAt: raw.created_at || raw.createdAt || new Date().toISOString(),
    isViewed: Boolean(raw.is_viewed ?? raw.isViewed),
    filterCss: edits.filterCss,
    filter_css: edits.filterCss,
    overlays: edits.overlays.length > 0 ? toLegacyStoryOverlays(edits.overlays) : undefined,
    moderationStatus: (raw.moderation_status || raw.moderationStatus || 'approved') as 'approved' | 'pending_review' | 'rejected',
    moderation_status: raw.moderation_status || raw.moderationStatus || 'approved',
    moderationReason: raw.moderation_reason || raw.moderationReason || undefined,
    moderation_reason: raw.moderation_reason || raw.moderationReason || undefined,
  };
}

export function normalizeNotification(raw: any): EvaNotification {
  const recipientId = String(raw.recipient_id || raw.recipientId || raw.user_id || raw.userId || '');
  const actionType = raw.action_type || raw.actionType || raw.type || '';
  const isLike = actionType.includes('like') || raw.type === 'like';
  const isComment = actionType.includes('comment') || raw.type === 'comment';
  const isFollow = actionType === 'follow' || raw.type === 'follow';

  let defaultTitle = 'تفاعل معك في إيفا';
  if (isLike) defaultTitle = 'أعجب بمقطعك';
  else if (isComment) defaultTitle = 'علق على مقطعك';
  else if (isFollow) defaultTitle = 'بدأ بمتابعتك';

  const type = (isLike ? 'like' : isComment ? 'comment' : isFollow ? 'follow' : raw.type || 'system') as any;

  return {
    id: String(raw.id || `notif-${Math.random().toString(36).substring(2, 7)}`),
    userId: recipientId,
    recipientId,
    actorId: raw.actor_id || raw.actorId,
    actorName: raw.actor_name || raw.actorName,
    actorAvatar: sanitizeAvatarUrl(raw.actor_avatar || raw.actorAvatar),
    actionType,
    title: String(raw.title || defaultTitle),
    message: String(raw.message || defaultTitle),
    type,
    isRead: Boolean(raw.is_read ?? raw.isRead),
    createdAt: raw.created_at || raw.createdAt || new Date().toISOString(),
    targetId: raw.reel_id || raw.post_id || raw.target_id || raw.targetId,
    targetType: raw.target_type || raw.targetType || (raw.reel_id || actionType.includes('reel') ? 'reel' : 'post'),
  };
}

export function normalizeReport(raw: any): EvaReport {
  return {
    id: String(raw.id || `rep-${Math.random().toString(36).substring(2, 7)}`),
    targetType: raw.target_type || raw.targetType || 'post',
    targetId: String(raw.target_id || raw.targetId || ''),
    targetSummary: String(raw.target_summary || raw.targetSummary || ''),
    reporterId: String(raw.reporter_id || raw.reporterId || ''),
    reporterName: String(raw.reporter_name || raw.reporterName || 'مبلغ'),
    reporterHandle: String(raw.reporter_handle || raw.reporterHandle || '@reporter'),
    accusedId: String(raw.accused_id || raw.accusedId || ''),
    accusedName: String(raw.accused_name || raw.accusedName || 'مستخدم'),
    accusedHandle: String(raw.accused_handle || raw.accusedHandle || '@accused'),
    category: raw.category || 'spam',
    severity: raw.severity || 'medium',
    reason: String(raw.reason || ''),
    status: raw.status || 'pending',
    resolutionNote: raw.resolution_note || raw.resolutionNote,
    resolvedBy: raw.resolved_by || raw.resolvedBy,
    resolvedAt: raw.resolved_at || raw.resolvedAt,
    createdAt: raw.created_at || raw.createdAt || new Date().toISOString(),
    evidenceSnippet: raw.evidence_snippet || raw.evidenceSnippet,
  };
}

export function normalizeAuditLog(raw: any): EvaAuditLog {
  return {
    id: String(raw.id || `audit-${Math.random().toString(36).substring(2, 7)}`),
    adminId: String(raw.admin_id || raw.adminId || 'usr-admin'),
    adminName: String(raw.admin_name || raw.adminName || 'إدارة إيفا'),
    action: raw.action || 'post_deleted',
    target: String(raw.target || ''),
    details: String(raw.details || ''),
    timestamp: raw.timestamp || new Date().toISOString(),
    metadata: raw.metadata,
  };
}

export function normalizeMessage(raw: any): EvaChatMessage {
  const rawMedia =
    typeof (raw.media_url || raw.mediaUrl || raw.audio_url || raw.voice_url) === 'string'
      ? (raw.media_url || raw.mediaUrl || raw.audio_url || raw.voice_url).trim()
      : '';
  const safeMediaUrl =
    rawMedia && !rawMedia.startsWith('data:') && !rawMedia.startsWith('blob:')
      ? rawMedia
      : undefined;

  const rawStoryMedia =
    typeof (raw.story_media_url || raw.storyMediaUrl) === 'string'
      ? (raw.story_media_url || raw.storyMediaUrl).trim()
      : undefined;
  const safeStoryMediaUrl =
    rawStoryMedia && !rawStoryMedia.startsWith('data:') && !rawStoryMedia.startsWith('blob:')
      ? rawStoryMedia
      : rawStoryMedia;
  const storyId = raw.story_id || raw.storyId ? String(raw.story_id || raw.storyId) : undefined;

  const rawText = String(
    raw.content !== undefined && raw.content !== null && String(raw.content).trim() !== ''
      ? raw.content
      : raw.text !== undefined && raw.text !== null && String(raw.text).trim() !== ''
      ? raw.text
      : safeMediaUrl || raw.message || ''
  );
  const messageText =
    rawText.startsWith('data:') || rawText.startsWith('blob:') ? safeMediaUrl || '' : rawText;
  const senderId = String(raw.sender_id || raw.senderId || '');
  const receiverId = String(
    raw.receiver_id || raw.receiverId || raw.recipient_id || raw.recipientId || ''
  );
  const conversationId =
    raw.conversation_id ||
    raw.conversationId ||
    (senderId && receiverId ? [senderId, receiverId].sort().join('_') : undefined);

  const combinedUrlCheck = `${safeMediaUrl || ''} ${messageText}`.toLowerCase();
  const inferredAudio =
    raw.message_type === 'audio' ||
    raw.messageType === 'audio' ||
    raw.type === 'audio' ||
    combinedUrlCheck.includes('/storage/v1/object/public/voices/') ||
    /\.(webm|mp3|wav|ogg|m4a)(\?|#|$)/i.test(safeMediaUrl || messageText.trim());

  const inferredVideo =
    raw.message_type === 'video' ||
    raw.messageType === 'video' ||
    raw.type === 'video' ||
    combinedUrlCheck.includes('#sticker_money') ||
    combinedUrlCheck.includes('/stickers/money_') ||
    /\.(mp4|mov|webm)(\?|#|$)/i.test(safeMediaUrl || messageText.trim());

  const inferredStoryReply =
    raw.message_type === 'story_reply' ||
    raw.messageType === 'story_reply' ||
    Boolean(safeStoryMediaUrl);

  const resolvedType =
    inferredStoryReply
      ? 'story_reply'
      : raw.message_type ||
        raw.messageType ||
        raw.type ||
        (inferredAudio ? 'audio' : inferredVideo ? 'video' : safeMediaUrl ? 'image' : 'text');

  return {
    id: String(raw.id || `msg-${Math.random().toString(36).substring(2, 7)}`),
    senderId,
    receiverId,
    conversationId,
    text: messageText,
    mediaUrl: safeMediaUrl,
    media_url: safeMediaUrl,
    story_media_url: safeStoryMediaUrl,
    storyMediaUrl: safeStoryMediaUrl,
    story_id: storyId,
    storyId,
    messageType: resolvedType,
    message_type: resolvedType,
    isRead: Boolean(raw.is_read ?? raw.isRead),
    readAt: raw.read_at || raw.readAt || undefined,
    createdAt: raw.created_at || raw.createdAt || new Date().toISOString(),
    isEdited: Boolean(raw.is_edited ?? raw.isEdited),
    isDeleted: Boolean(raw.is_deleted ?? raw.isDeleted),
  };
}

export function normalizeReel(raw: any, authorFallback?: EvaUser): EvaReel {
  const joinedUser =
    raw?.user && typeof raw.user === 'object'
      ? Array.isArray(raw.user)
        ? raw.user[0]
        : raw.user
      : null;

  const authorId = String(joinedUser?.id || raw.user_id || raw.userId || raw.author_id || raw.authorId || 'usr-anonymous');
  const authorName =
    pickAuthenticName(
      joinedUser?.display_name,
      joinedUser?.username,
      raw.display_name,
      raw.username,
      raw.user_name,
      raw.userName,
      raw.author_name,
      raw.authorName
    ) || 'مستخدم';
  const authorAvatar = sanitizeAvatarUrl(
    joinedUser?.avatar_url || joinedUser?.avatar || raw.user_avatar || raw.userAvatar || raw.author_avatar || raw.authorAvatar
  );

  let author: EvaUser = authorFallback || {
    id: authorId,
    username: authorName,
    handle: `@${authorName.replace(/\s+/g, '_').toLowerCase()}`,
    email: 'user@eva.social',
    avatar: authorAvatar,
    avatar_url: authorAvatar,
    bio: '',
    xp: 100,
    level: 2,
    role: 'user',
    status: 'active',
    is_banned: false,
    isVerified: false,
    isVip: false,
    createdAt: new Date().toISOString(),
    lastActiveAt: new Date().toISOString(),
    stats: { postsCount: 1, commentsCount: 0, followersCount: 10, followingCount: 5, likesReceived: 12 },
    badges: [],
  };

  if (raw.author && typeof raw.author === 'object') {
    author = normalizeUser(raw.author);
  } else if (joinedUser && typeof joinedUser === 'object') {
    author = normalizeUser(joinedUser);
  }

  const music = String(raw.audio_name || raw.audioName || raw.music_title || raw.musicTitle || 'صوت أصلي 🎵');
  const thumbnailUrl = raw.thumbnail_url || raw.thumbnailUrl || raw.thumbnail || raw.poster_url || raw.posterUrl || raw.cover_url || raw.coverUrl || undefined;

  return {
    id: String(raw.id || `reel-${Math.random().toString(36).substring(2, 7)}`),
    user_id: author.id,
    authorId: author.id,
    author,
    user: {
      id: author.id,
      username: author.username,
      avatar_url: author.avatar_url || author.avatar,
      avatar: author.avatar || author.avatar_url,
    },
    videoUrl: raw.video_url || raw.videoUrl || raw.media_url || raw.mediaUrl || '',
    thumbnailUrl,
    caption: String(raw.caption || raw.content || ''),
    musicTitle: music,
    likesCount: Number(raw.likes_count ?? raw.likesCount ?? 0),
    commentsCount: Number(raw.comments_count ?? raw.commentsCount ?? 0),
    sharesCount: Number(raw.shares_count ?? raw.sharesCount ?? 0),
    isLikedByMe: Boolean(raw.is_liked ?? raw.isLikedByMe),
    createdAt: raw.created_at || raw.createdAt || new Date().toISOString(),
    comments: Array.isArray(raw.comments)
      ? raw.comments.map((c: any) => ({
          id: String(c.id || `rcom-${Math.random().toString(36).substring(2, 7)}`),
          reelId: String(c.reel_id || c.reelId || raw.id),
          authorId: String(c.author_id || c.authorId || c.user_id || 'usr-anon'),
          author: c.author ? normalizeUser(c.author) : author,
          content: String(c.content || ''),
          createdAt: c.created_at || c.createdAt || new Date().toISOString(),
        }))
      : [],
    moderationStatus: (raw.moderation_status || raw.moderationStatus || 'approved') as 'approved' | 'pending_review' | 'rejected',
    moderation_status: raw.moderation_status || raw.moderationStatus || 'approved',
    moderationReason: raw.moderation_reason || raw.moderationReason || undefined,
    moderation_reason: raw.moderation_reason || raw.moderationReason || undefined,
  };
}
