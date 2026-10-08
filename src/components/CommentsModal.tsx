import React, { useState } from 'react';
import { useEva } from '../context/EvaContext';
import { UserAvatar } from './UserAvatar';
import { X, Send, Heart, MessageSquare } from 'lucide-react';

export const CommentsModal: React.FC = () => {
  const {
    activeCommentsPost,
    setActiveCommentsPost,
    comments,
    currentUser,
    addComment,
    openUserProfile,
  } = useEva();

  const [text, setText] = useState('');

  if (!activeCommentsPost) return null;

  const postComments = comments.filter((c) => c.postId === activeCommentsPost.id);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    await addComment(activeCommentsPost.id, text.trim());
    setText('');
  };

  const handleOpenAuthorProfile = (authorId?: string) => {
    if (!authorId) return;
    setActiveCommentsPost(null);
    openUserProfile(authorId);
  };

  return (
    <div className="fixed inset-0 z-[9999] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-150">
      <div className="w-full max-w-lg h-[78vh] sm:h-[600px] glass-card rounded-t-3xl sm:rounded-3xl border border-violet-500/30 flex flex-col justify-between bg-[#0C0B1B] shadow-2xl animate-in slide-in-from-bottom-6 duration-200 overflow-hidden relative">
        {/* Header */}
        <div className="p-4 pb-3 flex items-center justify-between border-b border-violet-500/20 bg-[#0C0B1B] shrink-0">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-violet-400" />
            <h3 className="text-[15px] font-semibold text-white leading-snug tracking-normal">التعليقات والمناقشة ({postComments.length})</h3>
          </div>
          <button
            type="button"
            onClick={() => setActiveCommentsPost(null)}
            className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Post Snippet */}
        <div className="mx-4 my-2 p-3 rounded-xl bg-[#090814] border border-violet-500/10 text-[13px] text-slate-300 line-clamp-2 leading-relaxed tracking-normal break-words shrink-0">
          <span className="font-semibold text-violet-300 me-1">{activeCommentsPost.author?.username || 'عضو إيفا'}:</span>
          <span>{activeCommentsPost.content}</span>
        </div>

        {/* Comments List */}
        <div className="flex-1 overflow-y-auto px-4 py-2 space-y-3 custom-scrollbar">
          {postComments.length > 0 ? (
            postComments.map((c) => (
              <div
                key={c.id}
                className="p-3 rounded-2xl bg-[#110F24] border border-violet-500/15 flex items-start gap-3"
              >
                <div
                  onClick={() => handleOpenAuthorProfile(c.authorId || c.author?.id)}
                  className="cursor-pointer hover:scale-105 active:scale-95 transition-transform shrink-0"
                  title={`عرض ملف ${c.author?.username || 'المعلق'}`}
                >
                  <UserAvatar
                    name={c.author?.username || 'عضو إيفا'}
                    avatarUrl={c.author?.avatar}
                    size="sm"
                    level={c.author?.level}
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <div
                      onClick={() => handleOpenAuthorProfile(c.authorId || c.author?.id)}
                      className="flex items-center gap-1.5 min-w-0 cursor-pointer group/name"
                      title={`عرض ملف ${c.author?.username || 'المعلق'}`}
                    >
                      <span className="text-[13px] font-semibold text-white group-hover/name:text-pink-300 transition-colors leading-snug tracking-normal truncate">{c.author?.username || 'عضو إيفا'}</span>
                      <span className="text-[11px] text-slate-400 font-mono tracking-normal truncate">{c.author?.handle || '@user'}</span>
                    </div>
                    <span className="text-[11px] text-slate-500 font-mono shrink-0">
                      {new Date(c.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <p className="text-[13px] text-slate-200 mt-1 leading-relaxed tracking-normal break-words">{c.content}</p>
                </div>
              </div>
            ))
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center p-6 text-slate-400 text-xs font-medium">
              <MessageSquare className="w-8 h-8 text-violet-500/40 mb-2" />
              <span>لا توجد تعليقات بعد. كن أول من يشارك برأيه!</span>
            </div>
          )}
        </div>

        {/* Sticky Bottom Comment Input Bar */}
        <form
          onSubmit={handleSubmit}
          className="sticky bottom-0 left-0 right-0 z-50 bg-[#0D0C18] border-t border-white/10 p-3 pb-6 safe-bottom flex items-center gap-2 shrink-0"
        >
          <UserAvatar
            name={currentUser?.username || 'زائر'}
            avatarUrl={currentUser?.avatar}
            size="xs"
          />
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="أضف تعليقاً (+5 XP)..."
            className="flex-1 bg-[#14122A] border border-violet-500/30 focus:border-pink-500/60 rounded-full px-4 py-2.5 text-xs text-white placeholder:text-slate-400 focus:outline-none transition-colors"
          />
          <button
            type="submit"
            disabled={!text.trim()}
            className="p-2.5 rounded-full gradient-neon text-white shadow-md shadow-purple-600/30 disabled:opacity-40 hover:scale-105 active:scale-95 transition-all"
          >
            <Send className="w-4 h-4 stroke-[2.5]" />
          </button>
        </form>
      </div>
    </div>
  );
};
