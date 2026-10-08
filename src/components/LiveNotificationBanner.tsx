import React, { useEffect } from 'react';
import { useEva } from '../context/EvaContext';
import { UserAvatar } from './UserAvatar';
import { Heart, MessageSquare, Sparkles, X, ChevronLeft, UserPlus } from 'lucide-react';

export const LiveNotificationBanner: React.FC = () => {
  const {
    liveNotification,
    dismissLiveNotification,
    setActiveTab,
    setActiveCommentsPost,
    posts,
    markNotificationAsRead,
    openUserProfile,
  } = useEva();

  useEffect(() => {
    if (!liveNotification) return;

    const timer = setTimeout(() => {
      dismissLiveNotification();
    }, 4000);

    return () => clearTimeout(timer);
  }, [liveNotification, dismissLiveNotification]);

  if (!liveNotification) return null;

  const isFollow =
    liveNotification.actionType === 'follow' || liveNotification.type === 'follow';
  const isLike =
    liveNotification.actionType?.includes('like') || liveNotification.type === 'like';
  const isComment =
    liveNotification.actionType?.includes('comment') || liveNotification.type === 'comment';
  const isReel =
    liveNotification.targetType === 'reel' || liveNotification.actionType?.includes('reel');

  const handleClickBanner = () => {
    // 1. Mark as read
    if (liveNotification.id) {
      markNotificationAsRead(liveNotification.id);
    }

    // 2. Dismiss banner
    dismissLiveNotification();

    // 3. Navigate directly to target content
    if (isFollow && liveNotification.actorId) {
      openUserProfile(liveNotification.actorId);
    } else if (isReel) {
      setActiveTab('reels');
    } else {
      if (liveNotification.targetId) {
        const foundPost = posts.find((p) => p.id === liveNotification.targetId);
        if (foundPost) {
          setActiveCommentsPost(foundPost);
        }
      }
      setActiveTab('feed');
    }
  };

  return (
    <aside
      aria-label="إشعار فوري جديد"
      className="fixed top-3 inset-x-0 mx-auto z-[99999] max-w-sm sm:max-w-md px-3 pointer-events-auto animate-in slide-in-from-top-4 fade-in duration-300"
    >
      <div
        onClick={handleClickBanner}
        className="w-full cursor-pointer group glass-card rounded-2xl p-3 bg-[#0E0C1F]/95 backdrop-blur-2xl border border-pink-500/40 shadow-[0_10px_35px_rgba(0,0,0,0.8),0_0_25px_rgba(236,72,153,0.35)] flex items-center justify-between gap-3 transition-all hover:scale-[1.02] active:scale-[0.98]"
      >
        <div className="flex items-center gap-3 min-w-0">
          {/* Avatar with Action Icon Badge */}
          <div className="relative shrink-0">
            <UserAvatar
              name={liveNotification.actorName || 'عضو إيفا'}
              avatarUrl={liveNotification.actorAvatar}
              size="sm"
            />
            <div
              className={`absolute -bottom-1 -end-1 p-1 rounded-full border border-[#0E0C1F] shadow-sm ${
                isFollow
                  ? 'bg-emerald-500 text-white shadow-emerald-500/50'
                  : isLike
                  ? 'bg-rose-500 text-white shadow-rose-500/50'
                  : isComment
                  ? 'bg-blue-500 text-white shadow-blue-500/50'
                  : 'bg-purple-500 text-white shadow-purple-500/50'
              }`}
            >
              {isFollow ? (
                <UserPlus className="w-2.5 h-2.5" />
              ) : isLike ? (
                <Heart className="w-2.5 h-2.5 fill-current" />
              ) : isComment ? (
                <MessageSquare className="w-2.5 h-2.5" />
              ) : (
                <Sparkles className="w-2.5 h-2.5" />
              )}
            </div>
          </div>

          {/* User & Message text */}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="text-[14px] font-semibold text-white truncate leading-snug tracking-normal group-hover:text-pink-300 transition-colors">
                {liveNotification.actorName || 'عضو في EVA'}
              </span>
              <span className="text-[11px] px-1.5 py-0.2 rounded-full bg-pink-500/20 text-pink-300 border border-pink-500/30 shrink-0 font-medium tracking-normal">
                الآن
              </span>
            </div>
            <p className="text-[13px] text-slate-300 truncate mt-0.5 font-normal leading-snug tracking-normal">
              {liveNotification.message}
            </p>
          </div>
        </div>

        {/* Action arrow & dismiss */}
        <div className="flex items-center gap-1 shrink-0">
          <div className="p-1 rounded-xl bg-white/5 text-slate-400 group-hover:text-white transition-colors">
            <ChevronLeft className="w-4 h-4" />
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              dismissLiveNotification();
            }}
            className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
            title="إغلاق التنبيه"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </aside>
  );
};
