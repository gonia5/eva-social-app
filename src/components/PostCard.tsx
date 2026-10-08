import React, { useState } from 'react';
import { EvaPost } from '../types';
import { useEva } from '../context/EvaContext';
import { UserAvatar } from './UserAvatar';
import {
  Heart,
  MessageSquare,
  Share2,
  Bookmark,
  MoreHorizontal,
  Pin,
  Sparkles,
  Trash2,
  Flag,
  Check,
  User,
} from 'lucide-react';

interface PostCardProps {
  post: EvaPost;
}

export const PostCard: React.FC<PostCardProps> = ({ post }) => {
  const {
    currentUser,
    toggleLikePost,
    toggleBookmarkPost,
    setActiveCommentsPost,
    setActiveReportTarget,
    deletePost,
    openUserProfile,
    showToast,
  } = useEva();

  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [likeAnim, setLikeAnim] = useState(false);
  const [mediaFailed, setMediaFailed] = useState(false);

  const isAuthor = currentUser?.id === post.authorId;
  const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'moderator';
  const postAuthorId =
    (post as any).user_id ||
    post.authorId ||
    post.author?.id ||
    (post as any).author_id;

  const handleLike = () => {
    setLikeAnim(true);
    toggleLikePost(post.id);
    setTimeout(() => setLikeAnim(false), 500);
  };

  const handleShare = () => {
    navigator.clipboard?.writeText(window.location.href);
    showToast('تم نسخ رابط المنشور!', undefined, 'success');
  };

  const handleDelete = async () => {
    if (confirm('هل أنت متأكد من رغبتك في حذف هذا المنشور نهائياً؟')) {
      await deletePost(post.id, 'حذف بواسطة الكاتب أو الإدارة');
    }
  };

  const categoryLabels: Record<string, { label: string; color: string }> = {
    general: { label: 'نقاش مفتوح', color: 'text-violet-400 bg-violet-950/40 border-violet-500/20' },
    contests: { label: 'مسابقات وجوائز', color: 'text-amber-400 bg-amber-950/40 border-amber-500/20' },
    gaming: { label: 'ألعاب وجيمينج', color: 'text-emerald-400 bg-emerald-950/40 border-emerald-500/20' },
    tech: { label: 'تقنية وبرمجة', color: 'text-blue-400 bg-blue-950/40 border-blue-500/20' },
    design: { label: 'تصميم وفنون', color: 'text-pink-400 bg-pink-950/40 border-pink-500/20' },
  };

  const currentCat = categoryLabels[post.category] || categoryLabels.general;

  const timeAgo = (dateStr: string) => {
    const diff = Date.now() - new Date(dateStr).getTime();
    const hours = Math.floor(diff / (1000 * 60 * 60));
    if (hours < 1) return 'الآن';
    if (hours < 24) return `منذ ${hours} ساعات`;
    const days = Math.floor(hours / 24);
    return `منذ ${days} يوم`;
  };

  // Determine post image URL from mediaUrl or image_url (raw Supabase fallback)
  const rawMedia = post.mediaUrl || (post as any).image_url || (post as any).media_url || '';
  const postImageUrl = typeof rawMedia === 'string' ? rawMedia.trim() : '';
  const hasValidMedia = !mediaFailed && Boolean(postImageUrl && postImageUrl !== '' && post.mediaType !== 'none');

  return (
    <article className="glass-card rounded-2xl p-4 sm:p-5 mb-4 border border-violet-500/18 relative overflow-hidden transition-all hover:border-violet-500/35">
      {/* Pinned Tag if pinned */}
      {post.isPinned && (
        <div className="flex items-center gap-1.5 text-xs text-violet-300 font-semibold mb-2.5 pb-2 border-b border-violet-500/10">
          <Pin className="w-3.5 h-3.5 text-violet-400 rotate-45" />
          <span>منشور مثبت في المجتمع</span>
        </div>
      )}

      {/* Header: Author Info & Options */}
      <div className="flex items-start justify-between gap-3 mb-3">
        <div
          onClick={(e) => {
            e.stopPropagation();
            if (postAuthorId) {
              openUserProfile(postAuthorId);
            }
          }}
          className="flex items-center gap-3 cursor-pointer transition-transform active:scale-95 group/author min-w-0"
          title={`عرض ملف ${post.author?.username || 'الناشر'}`}
        >
          <div className="shrink-0 transition-transform group-hover/author:scale-105">
            <UserAvatar
              name={post.author?.username || 'عضو إيفا'}
              avatarUrl={post.author?.avatar}
              size="md"
              level={post.author?.level}
              isVerified={post.author?.isVerified}
              isVip={post.author?.isVip}
              role={post.author?.role}
            />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-[15px] sm:text-[16px] text-white group-hover/author:text-pink-300 transition-colors leading-snug tracking-normal truncate max-w-[200px]">
                {post.author?.username || 'عضو إيفا'}
              </span>
              <span className="text-[13px] font-mono text-slate-400 group-hover/author:text-slate-300 leading-normal tracking-normal truncate">
                {post.author?.handle || '@eva_user'}
              </span>
            </div>

            {/* Metadata line */}
            <div className="flex items-center gap-2 text-[12px] text-slate-400 mt-1 leading-normal tracking-normal">
              <span className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${currentCat.color}`}>
                {currentCat.label}
              </span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span className="text-slate-400">{timeAgo(post.createdAt)}</span>
            </div>
          </div>
        </div>

        {/* Post Options Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setIsMenuOpen(!isMenuOpen)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-violet-500/10 transition-colors"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>

          {isMenuOpen && (
            <div className="absolute end-0 top-8 w-44 rounded-xl glass-panel border border-violet-500/30 p-1.5 shadow-2xl z-20 space-y-1 animate-in fade-in zoom-in-95 duration-100">
              <button
                type="button"
                onClick={() => {
                  setIsMenuOpen(false);
                  openUserProfile(post.authorId || post.author?.id);
                }}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs text-slate-200 hover:text-white hover:bg-violet-500/20 rounded-lg transition-colors text-start"
              >
                <User className="w-3.5 h-3.5 text-violet-400" />
                <span>عرض الملف الشخصي</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsMenuOpen(false);
                  handleShare();
                }}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs text-slate-300 hover:text-white hover:bg-violet-500/20 rounded-lg transition-colors text-start"
              >
                <Share2 className="w-3.5 h-3.5 text-blue-400" />
                <span>مشاركة الرابط</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsMenuOpen(false);
                  setActiveReportTarget({ type: 'post', id: post.id, name: `منشور ${post.author.username}` });
                }}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs text-slate-300 hover:text-rose-300 hover:bg-rose-950/30 rounded-lg transition-colors text-start"
              >
                <Flag className="w-3.5 h-3.5 text-rose-400" />
                <span>إبلاغ عن مخالفة</span>
              </button>

              {(isAuthor || isAdmin) && (
                <button
                  type="button"
                  onClick={() => {
                    setIsMenuOpen(false);
                    handleDelete();
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs text-rose-400 hover:text-rose-200 hover:bg-rose-950/50 rounded-lg transition-colors font-medium border-t border-violet-500/15 mt-1 text-start"
                >
                  <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                  <span>حذف المنشور</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Post Content */}
      <p className="text-[14px] sm:text-[15px] text-slate-100 leading-relaxed whitespace-pre-line break-words mb-3 font-normal tracking-normal">
        {post.content}
      </p>

      {/* Media Viewer if attached & not failed */}
      {hasValidMedia && (
        <div className="post-media-container mb-3.5 rounded-2xl overflow-hidden border border-violet-500/20 bg-black/40 max-h-[450px] flex items-center justify-center">
          <img
            src={postImageUrl}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            className="w-full max-h-[450px] object-cover rounded-2xl hover:scale-[1.01] transition-transform duration-300"
            onError={(e) => {
              setMediaFailed(true);
              e.currentTarget.closest('.post-media-container')?.remove();
            }}
          />
        </div>
      )}

      {/* Hashtags */}
      {post.tags && post.tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-3.5">
          {post.tags.map((t, idx) => (
            <span key={idx} className="text-xs text-violet-400 hover:text-violet-300 cursor-pointer">
              #{t}
            </span>
          ))}
        </div>
      )}

      {/* Action Footer: Like, Comment, Share, Bookmark */}
      <div className="flex items-center justify-between pt-2 border-t border-violet-500/15 text-xs text-slate-400">
        <div className="flex items-center gap-4">
          {/* Like */}
          <button
            type="button"
            onClick={handleLike}
            className={`flex items-center gap-1.5 py-1 px-2 rounded-lg transition-all ${
              post.isLikedByMe
                ? 'text-rose-400 bg-rose-950/30'
                : 'text-slate-400 hover:text-rose-300 hover:bg-rose-950/20'
            }`}
          >
            <Heart
              className={`w-4 h-4 transition-transform ${
                post.isLikedByMe ? 'fill-rose-500 text-rose-500' : ''
              } ${likeAnim ? 'animate-heart-pulse text-rose-500 scale-125' : ''}`}
            />
            <span className="font-semibold tabular-nums">{post.likesCount}</span>
          </button>

          {/* Comment */}
          <button
            type="button"
            onClick={() => setActiveCommentsPost(post)}
            className="flex items-center gap-1.5 py-1 px-2 rounded-lg text-slate-400 hover:text-blue-300 hover:bg-blue-950/20 transition-colors"
          >
            <MessageSquare className="w-4 h-4 text-blue-400" />
            <span className="font-semibold tabular-nums">{post.commentsCount}</span>
          </button>

          {/* Share */}
          <button
            type="button"
            onClick={handleShare}
            className="flex items-center gap-1.5 py-1 px-2 rounded-lg text-slate-400 hover:text-violet-300 hover:bg-violet-950/20 transition-colors"
          >
            <Share2 className="w-4 h-4 text-violet-400" />
            <span className="font-semibold tabular-nums">{post.sharesCount}</span>
          </button>
        </div>

        {/* Bookmark */}
        <button
          type="button"
          onClick={() => toggleBookmarkPost(post.id)}
          className={`p-1.5 rounded-lg transition-colors ${
            post.isBookmarked
              ? 'text-amber-400 bg-amber-950/30'
              : 'text-slate-400 hover:text-amber-300 hover:bg-amber-950/20'
          }`}
          title="حفظ في المفضلة"
        >
          <Bookmark className={`w-4 h-4 ${post.isBookmarked ? 'fill-amber-400' : ''}`} />
        </button>
      </div>
    </article>
  );
};
