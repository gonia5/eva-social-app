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

export function normalizeUser(raw: any): EvaUser {
  if (!raw) {
    return {
      id: `usr-${Math.random().toString(36).substring(2, 7)}`,
      username: 'مستخدم إيفا',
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

  return {
    id: String(raw.id || `usr-${Math.random().toString(36).substring(2, 7)}`),
    username: String(raw.username || raw.name || 'مستخدم إيفا'),
    handle: String(
      raw.handle ||
        (raw.username
          ? `@${raw.username.replace(/\s+/g, '_').toLowerCase()}`
          : '@user')
    ),
    email: String(raw.email || `${raw.id || 'user'}@eva.social`),
    avatar: raw.avatar || undefined,
    bio: String(raw.bio || ''),
    xp: typeof raw.xp === 'number' ? raw.xp : parseInt(raw.xp, 10) || 0,
    level: typeof raw.level === 'number' ? raw.level : parseInt(raw.level, 10) || 1,
    role:
      raw.role === 'admin'
        ? 'admin'
        : raw.role === 'moderator'
        ? 'moderator'
        : 'user',
    status: isBanned ? 'banned' : raw.status || 'active',
    is_banned: isBanned,
    isVerified: Boolean(raw.is_verified ?? raw.isVerified),
    isVip: Boolean(raw.is_vip ?? raw.isVip),
    banReason: raw.ban_reason || raw.banReason,
    bannedUntil: raw.banned_until || raw.bannedUntil || null,
    bannedAt: raw.banned_at || raw.bannedAt || null,
    createdAt: raw.created_at || raw.createdAt || new Date().toISOString(),
    lastActiveAt: raw.last_seen || raw.last_active_at || raw.lastActiveAt || new Date().toISOString(),
    stats: {
      postsCount: Number(raw.stats?.postsCount ?? raw.posts_count ?? 0),
      commentsCount: Number(raw.stats?.commentsCount ?? raw.comments_count ?? 0),
      followersCount: Number(raw.stats?.followersCount ?? raw.followers_count ?? 0),
      followingCount: Number(raw.stats?.followingCount ?? raw.following_count ?? 0),
      likesReceived: Number(raw.stats?.likesReceived ?? raw.likes_count ?? 0),
    },
    badges: Array.isArray(raw.badges) ? raw.badges : [],
  };
}

export function normalizeComment(raw: any, authorFallback?: EvaUser): EvaComment {
  const fallbackUser: EvaUser = authorFallback || {
    id: String(raw?.author_id || raw?.authorId || 'usr-anonymous'),
    username: raw?.author_name || raw?.authorName || 'مستخدم',
    handle: raw?.author_handle || raw?.authorHandle || '@user',
    email: 'user@eva.social',
    avatar: raw?.author_avatar || raw?.authorAvatar,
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

  return {
    id: String(raw.id || `cmt-${Math.random().toString(36).substring(2, 7)}`),
    postId: String(raw.post_id || raw.postId || ''),
    authorId: String(raw.author_id || raw.authorId || fallbackUser.id),
    author: raw.author ? normalizeUser(raw.author) : fallbackUser,
    content: String(raw.content || ''),
    createdAt: raw.created_at || raw.createdAt || new Date().toISOString(),
    likesCount: Number(raw.likes_count ?? raw.likesCount ?? 0),
  };
}

export function normalizePost(raw: any, authorFallback?: EvaUser): EvaPost {
  let author: EvaUser = authorFallback || {
    id: String(raw.author_id || raw.authorId || 'usr-anonymous'),
    username: raw.author_name || raw.authorName || 'مستخدم إيفا',
    handle: raw.author_handle || raw.authorHandle || '@user',
    email: 'user@eva.social',
    avatar: raw.author_avatar || raw.authorAvatar,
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
  }

  const isLiked = Boolean(raw.isLiked ?? raw.isLikedByMe);
  const topic = raw.topic || raw.category || 'general';

  return {
    id: String(raw.id || `post-${Math.random().toString(36).substring(2, 7)}`),
    authorId: author.id,
    author,
    content: String(raw.content || ''),
    mediaUrl: raw.media_url || raw.mediaUrl || undefined,
    mediaType: raw.media_type || raw.mediaType || (raw.media_url ? 'image' : 'none'),
    category: topic,
    likesCount: Number(raw.likes_count ?? raw.likesCount ?? 0),
    commentsCount: Number(raw.comments_count ?? raw.commentsCount ?? 0),
    sharesCount: Number(raw.shares_count ?? raw.sharesCount ?? 0),
    viewsCount: Number(raw.views_count ?? raw.viewsCount ?? 0),
    status: raw.status || 'published',
    isPinned: Boolean(raw.is_pinned ?? raw.isPinned),
    isFeatured: Boolean(raw.is_featured ?? raw.isFeatured),
    reportsCount: Number(raw.reports_count ?? raw.reportsCount ?? 0),
    createdAt: raw.created_at || raw.createdAt || new Date().toISOString(),
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    isLikedByMe: isLiked,
    isBookmarked: Boolean(raw.isBookmarked),
  };
}

export function normalizeStory(raw: any, authorFallback?: EvaUser): EvaStory {
  const author = authorFallback || {
    id: String(raw.author_id || raw.authorId || 'usr-109'),
    username: raw.authorName || raw.author_name || 'إدارة إيفا',
    handle: raw.authorHandle || raw.author_handle || '@eva_admin',
    email: 'admin@eva.social',
    avatar: raw.authorAvatar || raw.author_avatar,
    bio: '',
    xp: 500,
    level: 10,
    role: raw.authorRole || 'admin',
    status: 'active',
    is_banned: false,
    isVerified: true,
    isVip: true,
    createdAt: new Date().toISOString(),
    lastActiveAt: new Date().toISOString(),
    stats: { postsCount: 10, commentsCount: 5, followersCount: 100, followingCount: 20, likesReceived: 80 },
    badges: ['👑 مسؤول النظام'],
  };

  return {
    id: String(raw.id || `story-${Math.random().toString(36).substring(2, 7)}`),
    authorId: author.id,
    author,
    mediaUrl: raw.media_url || raw.mediaUrl || '',
    caption: raw.caption || '',
    createdAt: raw.created_at || raw.createdAt || new Date().toISOString(),
    isViewed: Boolean(raw.is_viewed ?? raw.isViewed),
  };
}

export function normalizeNotification(raw: any): EvaNotification {
  const recipientId = String(raw.recipient_id || raw.recipientId || raw.user_id || raw.userId || '');
  const actionType = raw.action_type || raw.actionType || '';
  const isLike = actionType.includes('like') || raw.type === 'like';
  const isComment = actionType.includes('comment') || raw.type === 'comment';

  let defaultTitle = 'إشعار جديد ✦';
  if (actionType === 'like_post') defaultTitle = 'إعجاب بمنشورك ❤️';
  else if (actionType === 'like_reel') defaultTitle = 'إعجاب بمقطع الريلز 🎬';
  else if (actionType === 'comment_post') defaultTitle = 'تعليق جديد على منشورك 💬';
  else if (actionType === 'comment_reel') defaultTitle = 'تعليق على الريلز الخاص بك 🎬';
  else if (isLike) defaultTitle = 'إعجاب جديد ❤️';
  else if (isComment) defaultTitle = 'تعليق جديد 💬';

  const type = (isLike ? 'like' : isComment ? 'comment' : raw.type || 'system') as any;

  return {
    id: String(raw.id || `notif-${Math.random().toString(36).substring(2, 7)}`),
    userId: recipientId,
    recipientId,
    actorId: raw.actor_id || raw.actorId,
    actorName: raw.actor_name || raw.actorName,
    actorAvatar: raw.actor_avatar || raw.actorAvatar,
    actionType,
    title: String(raw.title || defaultTitle),
    message: String(raw.message || ''),
    type,
    isRead: Boolean(raw.is_read ?? raw.isRead),
    createdAt: raw.created_at || raw.createdAt || new Date().toISOString(),
    targetId: raw.target_id || raw.targetId,
    targetType: raw.target_type || raw.targetType || (actionType.includes('reel') ? 'reel' : 'post'),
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
  const messageText = String(
    raw.content !== undefined && raw.content !== null
      ? raw.content
      : raw.text !== undefined && raw.text !== null
      ? raw.text
      : raw.message || ''
  );
  const senderId = String(raw.sender_id || raw.senderId || '');
  const receiverId = String(raw.receiver_id || raw.receiverId || raw.recipient_id || raw.recipientId || '');
  const conversationId = raw.conversation_id || raw.conversationId || (senderId && receiverId ? [senderId, receiverId].sort().join('_') : undefined);
  return {
    id: String(raw.id || `msg-${Math.random().toString(36).substring(2, 7)}`),
    senderId,
    receiverId,
    conversationId,
    text: messageText,
    isRead: Boolean(raw.is_read ?? raw.isRead),
    createdAt: raw.created_at || raw.createdAt || new Date().toISOString(),
    isEdited: Boolean(raw.is_edited ?? raw.isEdited),
    isDeleted: Boolean(raw.is_deleted ?? raw.isDeleted),
  };
}

export function normalizeReel(raw: any, authorFallback?: EvaUser): EvaReel {
  const authorId = String(raw.user_id || raw.userId || raw.author_id || raw.authorId || 'usr-anonymous');
  const authorName = String(raw.user_name || raw.userName || raw.author_name || raw.authorName || 'مستخدم إيفا');
  const authorAvatar = raw.user_avatar || raw.userAvatar || raw.author_avatar || raw.authorAvatar;

  let author: EvaUser = authorFallback || {
    id: authorId,
    username: authorName,
    handle: `@${authorName.replace(/\s+/g, '_').toLowerCase()}`,
    email: 'user@eva.social',
    avatar: authorAvatar,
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
  }

  const music = String(raw.audio_name || raw.audioName || raw.music_title || raw.musicTitle || 'صوت أصلي 🎵');

  return {
    id: String(raw.id || `reel-${Math.random().toString(36).substring(2, 7)}`),
    authorId: author.id,
    author,
    videoUrl: raw.video_url || raw.videoUrl || '',
    caption: String(raw.caption || ''),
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
  };
}
