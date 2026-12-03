import React, { useEffect } from 'react';
import { useEva } from '../context/EvaContext';
import { UserAvatar } from './UserAvatar';
import { Heart, MessageSquare, Sparkles, X, ChevronLeft, UserPlus } from 'lucide-react';
import { safeEncode } from '../lib/urlUtils';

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

  // Prevent follow notifications from showing in the live banner as requested
  if (isFollow) return null;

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
    const targetReelId = String((liveNotification as any).reel_id || liveNotification.targetId || '').trim();
    if (isFollow && liveNotification.actorId) {
      openUserProfile(liveNotification.actorId);
    } else if (isReel || ((isComment || isLike) && targetReelId && !posts.some((p) => p.id === targetReelId))) {
      if (targetReelId) {
        const actionFlag = isComment ? 'open_comments' : '';
        const queryUrl = `/reels?id=${safeEncode(targetReelId)}${actionFlag ? `&action=${actionFlag}` : ''}`;
        window.history.pushState(
          { id: targetReelId, action: actionFlag || undefined },
          '',
          queryUrl
        );
        window.dispatchEvent(
          new CustomEvent('eva_reel_deeplink', {
            detail: { id: targetReelId, action: actionFlag || undefined }
          })
        );
      }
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
        className="w-full cursor-pointer group glass-card gpu-layer rounded-2xl p-3 bg-white/95 dark:bg-[#0E0C1F]/96 backdrop-blur-md border border-fuchsia-300/60 dark:border-pink-500/40 shadow-[0_12px_32px_rgba(9,9,11,0.14),0_0_20px_rgba(192,38,211,0.16)] dark:shadow-[0_10px_35px_rgba(0,0,0,0.8),0_0_25px_rgba(236,72,153,0.35)] flex items-center justify-between gap-3 transition-transform duration-150 hover:scale-[1.02] active:scale-[0.98]"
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
              className={`absolute -bottom-1 -end-1 p-1 rounded-full border border-white dark:border-[#0E0C1F] shadow-sm ${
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
              <span className="text-[14px] font-semibold text-[#09090B] dark:text-white truncate leading-snug tracking-normal group-hover:text-fuchsia-600 dark:group-hover:text-pink-300 transition-colors">
                {liveNotification.actorName || 'عضو في EVA'}
              </span>
              <span className="text-[11px] px-1.5 py-0.2 rounded-full bg-fuchsia-500/12 dark:bg-pink-500/20 text-fuchsia-700 dark:text-pink-300 border border-fuchsia-300/60 dark:border-pink-500/30 shrink-0 font-medium tracking-normal">
                الآن
              </span>
            </div>
            <p className="text-[13px] text-zinc-600 dark:text-slate-300 truncate mt-0.5 font-normal leading-snug tracking-normal">
              {liveNotification.message}
            </p>
          </div>
        </div>

        {/* Action arrow & dismiss */}
        <div className="flex items-center gap-1 shrink-0">
          <div className="p-1 rounded-xl bg-zinc-100 dark:bg-white/5 text-zinc-500 dark:text-slate-400 group-hover:text-[#09090B] dark:group-hover:text-white transition-colors">
            <ChevronLeft className="w-4 h-4" />
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              dismissLiveNotification();
            }}
            className="p-1.5 rounded-xl text-zinc-500 dark:text-slate-400 hover:text-[#09090B] dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
            title="إغلاق التنبيه"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </aside>
  );
};
