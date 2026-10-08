export type UserRole = 'admin' | 'moderator' | 'user';
export type UserStatus = 'active' | 'banned' | 'suspended';

export interface EvaUser {
  id: string;
  username: string;
  handle: string;
  email: string;
  avatar?: string;
  bio: string;
  xp: number;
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
}

export type PostCategory = 'general' | 'contests' | 'gaming' | 'tech' | 'design';
export type PostStatus = 'published' | 'hidden' | 'deleted' | 'under_review';

export interface EvaPost {
  id: string;
  authorId: string;
  author: EvaUser;
  content: string;
  mediaUrl?: string;
  mediaType?: 'image' | 'video' | 'none';
  category: PostCategory;
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  viewsCount: number;
  status: PostStatus;
  isPinned: boolean;
  isFeatured: boolean;
  reportsCount: number;
  createdAt: string;
  tags: string[];
  isLikedByMe?: boolean;
  isBookmarked?: boolean;
}

export interface EvaStory {
  id: string;
  authorId: string;
  author: EvaUser;
  mediaUrl: string;
  caption?: string;
  createdAt: string;
  isViewed?: boolean;
}

export interface EvaComment {
  id: string;
  postId: string;
  authorId: string;
  author: EvaUser;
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
}

export interface EvaChatMessage {
  id: string;
  senderId: string;
  receiverId: string;
  conversationId?: string;
  text: string;
  createdAt: string;
  isRead: boolean;
  isEdited?: boolean;
  isDeleted?: boolean;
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
  authorId: string;
  author: EvaUser;
  videoUrl: string;
  caption: string;
  musicTitle?: string;
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  isLikedByMe?: boolean;
  createdAt: string;
  comments?: EvaReelComment[];
}

export type AppTab = 'feed' | 'reels' | 'explore' | 'create' | 'discussions' | 'profile' | 'chat';
