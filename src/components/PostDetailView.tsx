import React, { useState, useEffect, useMemo } from 'react';
import { useEva } from '../context/EvaContext';
import { ArrowRight, MessageSquare, Send, Loader2 } from 'lucide-react';
import { PostCard } from './PostCard';
import { UserAvatar } from './UserAvatar';
import { LevelBadge } from './LevelBadge';
import { getSupabaseClient } from '../lib/supabase';
import { normalizePost, normalizeUser } from '../lib/normalize';
import { EvaPost } from '../types';

export const PostDetailView: React.FC = () => {
  const { 
    selectedPostId, 
    setSelectedPostId, 
    posts, 
    comments, 
    addComment, 
    currentUser,
    openUserProfile,
    supabaseConfig
  } = useEva();

  const [localPost, setLocalPost] = useState<EvaPost | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // 1. Try to find post in memory first
  const existingPost = useMemo(() => {
    return posts.find(p => p.id === selectedPostId) || null;
  }, [posts, selectedPostId]);

  // 2. Fetch from Supabase if not found in memory
  useEffect(() => {
    if (!selectedPostId) {
      setLocalPost(null);
      return;
    }

    if (existingPost) {
      setLocalPost(existingPost);
      return;
    }

    const fetchPost = async () => {
      setIsLoading(true);
      try {
        const supabase = getSupabaseClient(supabaseConfig) || getSupabaseClient();
        if (!supabase) throw new Error('No supabase client');

        // Fetch post with author profile
        const { data, error } = await supabase
          .from('eva_posts')
          .select('*, eva_users!author_id(*)')
          .eq('id', selectedPostId)
          .maybeSingle();

        if (error) throw error;
        if (data) {
          const author = data.eva_users ? normalizeUser(data.eva_users) : null;
          const normalized = normalizePost(data, author || undefined);
          try {
            const [countRes, userLikeRes] = await Promise.allSettled([
              supabase.from('eva_post_likes').select('*', { count: 'exact', head: true }).eq('post_id', normalized.id),
              currentUser?.id
                ? supabase
                    .from('eva_post_likes')
                    .select('id')
                    .match({ post_id: normalized.id, user_id: currentUser.id })
                    .maybeSingle()
                : Promise.resolve({ data: null, error: null }),
            ]);
            if (countRes.status === 'fulfilled' && !countRes.value?.error && typeof countRes.value?.count === 'number') {
              normalized.likesCount = countRes.value.count;
              normalized.likes_count = countRes.value.count;
            }
            if (userLikeRes.status === 'fulfilled' && !userLikeRes.value?.error) {
              const liked = Boolean(userLikeRes.value?.data);
              normalized.userHasLiked = liked;
              normalized.user_has_liked = liked;
              normalized.isLikedByMe = liked;
            }
          } catch {}
          setLocalPost(normalized);
        }
      } catch (err) {
        console.warn('PostDetailView: Error fetching post:', err);
      } finally {
        setIsLoading(false);
      }
    };

    void fetchPost();
  }, [selectedPostId, existingPost, currentUser?.id, supabaseConfig]);

  useEffect(() => {
    const onPostDeleted = (e: any) => {
      const deletedId = String(e?.detail?.postId || e?.detail?.id || '');
      if (deletedId && selectedPostId && String(selectedPostId) === deletedId) {
        setLocalPost(null);
        setSelectedPostId(null);
      }
    };
    window.addEventListener('eva_post_deleted', onPostDeleted);
    return () => window.removeEventListener('eva_post_deleted', onPostDeleted);
  }, [selectedPostId, setSelectedPostId]);

  if (!selectedPostId) return null;

  const currentPost = localPost || existingPost;
  const postComments = comments.filter(c => c.postId === selectedPostId);

  const handleSendComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim() || isSubmitting || !currentPost) return;

    setIsSubmitting(true);
    try {
      await addComment(currentPost.id, commentText.trim());
      setCommentText('');
    } finally {
      setIsSubmitting(false);
    }
  };

  const getCleanName = (n?: string) => (n || 'user').trim().replace(/^@+/, '').split('@')[0].trim() || 'user';

  return (
    <div className="fixed inset-0 z-[100] bg-white dark:bg-black text-[#09090B] dark:text-white flex flex-col animate-in slide-in-from-left duration-300">
      {/* Header */}
      <header className="sticky top-0 z-20 flex items-center h-14 px-4 border-b border-zinc-200/80 dark:border-zinc-800 bg-white/90 dark:bg-black/80 backdrop-blur-md shrink-0">
        <button 
          onClick={() => setSelectedPostId(null)}
          className="p-1 -ms-1 text-[#09090B] dark:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-full transition-colors"
          title="رجوع للمحادثة"
        >
          <ArrowRight className="w-6 h-6" />
        </button>
        <div className="flex-1 text-center font-bold text-base text-[#09090B] dark:text-white">المنشور</div>
        <div className="w-8" />
      </header>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto no-scrollbar bg-white dark:bg-black">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center h-64 space-y-3">
            <Loader2 className="w-8 h-8 text-purple-500 animate-spin" />
            <span className="text-xs text-zinc-500 dark:text-zinc-400">جاري تحميل المنشور...</span>
          </div>
        ) : !currentPost ? (
          <div className="flex-1 flex flex-col items-center justify-center p-10 text-center space-y-4 pt-20">
            <div className="w-16 h-16 rounded-full bg-[#F4F4F8] dark:bg-zinc-900 flex items-center justify-center border border-zinc-200 dark:border-zinc-800">
              <span className="text-2xl">🔍</span>
            </div>
            <h2 className="text-lg font-bold text-[#09090B] dark:text-white">عذراً، المنشور غير موجود</h2>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">قد يكون صاحب المنشور قد قام بحذفه أو انتهت صلاحية الرابط.</p>
            <button 
              onClick={() => setSelectedPostId(null)}
              className="px-6 py-2 bg-[#09090B] dark:bg-white text-white dark:text-black font-bold rounded-full text-sm active:scale-95 transition-transform"
            >
              العودة للمحادثة
            </button>
          </div>
        ) : (
          <div className="max-w-xl mx-auto w-full flex flex-col min-h-full">
            {/* The Post Itself */}
            <PostCard
              post={currentPost}
              disableCommentModal={true}
              onDeletePost={(deletedId) => {
                if (String(deletedId) === String(currentPost.id)) {
                  setLocalPost(null);
                  setSelectedPostId(null);
                }
              }}
            />

            {/* Integrated Comments Section */}
            <div className="flex-1 px-4 py-4 space-y-4 border-t border-zinc-200/80 dark:border-zinc-900 mt-2 pb-24">
              <div className="flex items-center gap-2 mb-2">
                <MessageSquare className="w-4 h-4 text-fuchsia-600 dark:text-purple-400" />
                <h3 className="text-sm font-bold text-[#09090B] dark:text-white">التعليقات والمناقشة ({postComments.length})</h3>
              </div>

              {postComments.length > 0 ? (
                <div className="space-y-4">
                  {postComments.map((c) => {
                    const authorName = getCleanName(c.author?.username || (c as any).username);
                    return (
                      <div key={c.id} className="flex items-start gap-3 group animate-in fade-in duration-300">
                        <div 
                          className="shrink-0 cursor-pointer"
                          onClick={() => {
                            const aid = c.authorId || c.author?.id;
                            if (aid && String(aid) !== 'undefined' && String(aid) !== 'null') openUserProfile(aid);
                          }}
                        >
                          <UserAvatar 
                            userId={c.authorId || c.author?.id}
                            name={authorName} 
                            avatarUrl={c.author?.avatar} 
                            size="sm" 
                            level={c.author?.level}
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-0.5">
                            <span 
                              className="text-[13px] font-bold text-[#09090B] dark:text-white cursor-pointer hover:underline"
                              onClick={() => {
                                const aid = c.authorId || c.author?.id;
                                if (aid && String(aid) !== 'undefined' && String(aid) !== 'null') openUserProfile(aid);
                              }}
                            >
                              {authorName}
                            </span>
                            <LevelBadge
                              user={c.author || { username: authorName }}
                              level={c.author?.level || 1}
                              size="sm"
                            />
                            <span className="text-[10px] text-zinc-500 font-mono">
                              {new Date(c.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                          <p className="text-[13px] text-zinc-700 dark:text-zinc-300 leading-relaxed break-words">{c.content}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="py-12 text-center">
                  <p className="text-xs text-zinc-500">لا توجد تعليقات بعد. كن أول من يعلق!</p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Sticky Input for Post Detail */}
      {currentPost && (
        <div className="sticky bottom-0 left-0 right-0 p-3 bg-white/95 dark:bg-black/96 backdrop-blur-md gpu-layer border-t border-zinc-200/80 dark:border-zinc-800 native-sheet-enter">
          <form onSubmit={handleSendComment} className="max-w-xl mx-auto flex items-center gap-2.5">
            <div className="shrink-0">
              <UserAvatar 
                userId={currentUser?.id}
                name={currentUser?.username} 
                avatarUrl={currentUser?.avatar} 
                size="sm" 
              />
            </div>
            <div className="flex-1 relative">
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="إضافة تعليق..."
                className="w-full bg-[#F4F4F8] dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 focus:border-fuchsia-500 dark:focus:border-purple-600 rounded-full py-2 px-4 text-xs text-[#09090B] dark:text-white placeholder:text-zinc-500 outline-none transition-all"
              />
            </div>
            <button
              type="submit"
              disabled={!commentText.trim() || isSubmitting}
              className={`p-2 rounded-full transition-all ${
                commentText.trim() && !isSubmitting 
                  ? 'bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white shadow-lg shadow-fuchsia-500/30 active:scale-90' 
                  : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-500 opacity-60 dark:opacity-50'
              }`}
            >
              {isSubmitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4 rtl:rotate-180" />
              )}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
