export type UserRole = 'admin' | 'moderator' | 'user';
export type UserStatus = 'active' | 'banned' | 'suspended';

export interface EvaUser {
  id: string;
  username: string;
  full_name?: string;
  name?: string;
  handle: string;
  email: string;
  avatar?: string;
  avatar_url?: string;
  bio: string;
  xp: number;
  points?: number;
  level: number;
  role: UserRole;
  status: UserStatus;
  is_banned?: boolean;
  isVerified: boolean;
  isVip: boolean;
  banReason?: string;
  bannedUntil?: string | null;
  bannedAt?: string | null;
  createdAt: string;
  lastActiveAt: string;
  stats: {
    postsCount: number;
    commentsCount: number;
    followersCount: number;
    followingCount: number;
    likesReceived: number;
  };
  badges: string[];
  following?: string[];
  followers?: string[];
  is_private?: boolean;
  show_online_status?: boolean;
  ai_strikes?: number;
  ai_banned_until?: string | null;
  media_violations_count?: number;
  is_safety_flagged?: boolean;
  safety_flagged_at?: string | null;
  character_url?: string | null;
  character_config?: Record<string, any> | null;
}

export type PostCategory = 'general' | 'contests' | 'gaming' | 'tech' | 'design';
export type PostStatus = 'published' | 'hidden' | 'deleted' | 'under_review';

export interface EvaPost {
  id: string;
  authorId: string;
  author: EvaUser;
  user?: { id: string; username: string; avatar_url?: string; avatar?: string };
  content: string;
  mediaUrl?: string;
  mediaType?: 'image' | 'video' | 'none';
  category: PostCategory;
  likesCount: number;
  likes_count?: number;
  commentsCount: number;
  sharesCount: number;
  viewsCount: number;
  status: PostStatus;
  isPinned: boolean;
  isFeatured: boolean;
  reportsCount: number;
  createdAt: string;
  tags: string[];
  userHasLiked?: boolean;
  user_has_liked?: boolean;
  isLikedByMe?: boolean;
  isBookmarked?: boolean;
  moderationStatus?: 'approved' | 'pending_review' | 'rejected';
  moderation_status?: string;
  moderationReason?: string;
  moderation_reason?: string;
  is_reel?: boolean;
  type?: string;
  user_id?: string;
  author_id?: string;
}

export interface StoryOverlay {
  id: string;
  type: 'text' | 'sticker' | 'mention';
  content?: string;
  text?: string;
  x: number;
  y: number;
  scale?: number;
  rotation?: number;
  color?: string;
  bgStyle?: 'none' | 'dark' | 'white';
  fontStyle?: 'modern' | 'bold' | 'soft' | 'classic' | 'neon' | 'elegant';
  fontSize?: number;
  sticker?: string;
  stickerKind?: 'emoji' | 'time' | 'mood';
  mentionedUserId?: string;
  mentionedUsername?: string;
  mentionedDisplayName?: string;
  mentionedAvatar?: string;
  style?: {
    color?: string;
    backgroundColor?: string;
    fontSize?: number;
    fontStyle?: 'modern' | 'classic' | 'neon' | 'elegant' | 'bold' | 'soft';
    styleClass?: string;
    stickerType?: 'clock' | 'emoji' | 'eva_badge' | 'time' | 'mood';
  };
}

export interface EvaStory {
  id: string;
  authorId: string;
  author: EvaUser;
  user?: { id: string; username: string; avatar_url?: string; avatar?: string };
  mediaUrl: string;
  caption?: string;
  createdAt: string;
  isViewed?: boolean;
  filterCss?: string;
  filter_css?: string;
  overlays?: StoryOverlay[];
  moderationStatus?: 'approved' | 'pending_review' | 'rejected';
  moderation_status?: string;
  moderationReason?: string;
  moderation_reason?: string;
}

export interface EvaComment {
  id: string;
  postId: string;
  authorId: string;
  author: EvaUser;
  user?: { id: string; username: string; avatar_url?: string; avatar?: string };
  content: string;
  createdAt: string;
  likesCount: number;
}

export type NotificationType =
  | 'like'
  | 'comment'
  | 'follow'
  | 'system'
  | 'badge'
  | 'xp'
  | 'like_post'
  | 'like_reel'
  | 'comment_post'
  | 'comment_reel'
  | 'broadcast';

export interface EvaNotification {
  id: string;
  userId: string;
  recipientId?: string;
  actorId?: string;
  actorName?: string;
  actorAvatar?: string;
  actionType?: 'like_post' | 'like_reel' | 'comment_post' | 'comment_reel' | string;
  title: string;
  message: string;
  type: NotificationType;
  isRead: boolean;
  createdAt: string;
  targetId?: string;
  targetType?: 'post' | 'reel';
}

export type ReportCategory =
  | 'spam'
  | 'harassment'
  | 'hate_speech'
  | 'inappropriate_media'
  | 'copyright'
  | 'misinformation'
  | 'other';

export type ReportSeverity = 'urgent' | 'high' | 'medium' | 'low';
export type ReportStatus = 'pending' | 'investigating' | 'resolved' | 'dismissed';

export interface EvaReport {
  id: string;
  targetType: 'post' | 'user' | 'comment';
  targetId: string;
  targetSummary: string;
  reporterId: string;
  reporterName: string;
  reporterHandle: string;
  accusedId: string;
  accusedName: string;
  accusedHandle: string;
  category: ReportCategory;
  severity: ReportSeverity;
  reason: string;
  status: ReportStatus;
  resolutionNote?: string;
  resolvedBy?: string;
  resolvedAt?: string;
  createdAt: string;
  evidenceSnippet?: string;
}

export type AuditAction =
  | 'user_ban'
  | 'user_unban'
  | 'xp_modified'
  | 'level_modified'
  | 'role_changed'
  | 'post_deleted'
  | 'post_hidden'
  | 'post_pinned'
  | 'post_featured'
  | 'report_resolved'
  | 'report_dismissed'
  | 'settings_updated';

export interface EvaAuditLog {
  id: string;
  adminId: string;
  adminName: string;
  action: AuditAction;
  target: string;
  details: string;
  timestamp: string;
  metadata?: Record<string, unknown>;
}

export interface SupabaseConfig {
  url: string;
  anonKey: string;
  isConnected: boolean;
  lastTestedAt?: string;
  mode: 'live' | 'sandbox';
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  type: 'success' | 'error' | 'info' | 'warning';
  actionLabel?: string;
  onClick?: () => void;
  avatarUrl?: string;
}

export interface EvaChatMessage {
  id: string;
  senderId: string;
  receiverId: string;
  conversationId?: string;
  text: string;
  mediaUrl?: string;
  media_url?: string;
  story_media_url?: string;
  storyMediaUrl?: string;
  story_id?: string;
  storyId?: string;
  messageType?: 'text' | 'image' | 'audio' | 'video' | 'story_reply' | string;
  message_type?: 'text' | 'image' | 'audio' | 'video' | 'story_reply' | string;
  createdAt: string;
  isRead: boolean;
  readAt?: string;
  isEdited?: boolean;
  isDeleted?: boolean;
  reactions?: Record<string, string>;
  reaction?: string;
}

export interface EvaReelComment {
  id: string;
  reelId: string;
  authorId: string;
  author: EvaUser;
  content: string;
  createdAt: string;
}

export interface EvaReel {
  id: string;
  user_id?: string;
  authorId: string;
  author: EvaUser;
  user?: { id: string; username: string; avatar_url?: string; avatar?: string };
  videoUrl: string;
  video_url?: string;
  thumbnailUrl?: string;
  caption: string;
  musicTitle?: string;
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  viewsCount?: number;
  views_count?: number;
  isLikedByMe?: boolean;
  isLiked?: boolean;
  likedBy?: string[];
  createdAt: string;
  comments?: EvaReelComment[];
  moderationStatus?: 'approved' | 'pending_review' | 'rejected';
  moderation_status?: string;
  moderationReason?: string;
  moderation_reason?: string;
}

export type AppTab = 'feed' | 'reels' | 'explore' | 'create' | 'discussions' | 'profile' | 'chat' | 'notifications';
