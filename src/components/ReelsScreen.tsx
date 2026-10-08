import React, { useState, useRef, useEffect } from 'react';
import { useEva } from '../context/EvaContext';
import { EvaReel } from '../types';
import { UserAvatar } from './UserAvatar';
import { getSupabaseClient, getStoredUserLikes, getLikedReelsFromStorage, saveLikedReelsToStorage } from '../lib/supabase';
import {
  Heart,
  MessageCircle,
  Share2,
  Music,
  Plus,
  Play,
  Pause,
  X,
  Send,
  Camera,
  Check,
  Disc,
  Volume2,
  VolumeX,
  Loader2,
  RotateCcw,
} from 'lucide-react';

const formatTimeAgo = (dateStr: string) => {
  try {
    const diffSec = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
    if (diffSec < 60) return 'الآن';
    if (diffSec < 3600) return `منذ ${Math.floor(diffSec / 60)} دقيقة`;
    if (diffSec < 86400) return `منذ ${Math.floor(diffSec / 3600)} ساعة`;
    return `منذ ${Math.floor(diffSec / 86400)} يوم`;
  } catch {
    return 'الآن';
  }
};

interface ReelCardProps {
  reel: EvaReel;
  isActive: boolean;
  onOpenUpload: () => void;
}

const SingleReelCard: React.FC<ReelCardProps> = ({ reel, isActive, onOpenUpload }) => {
  const {
    toggleLikeReel,
    addReelComment,
    currentUser,
    setIsReelCommentsOpen,
    openUserProfile,
    showToast,
    toggleFollowUser,
    isUserFollowing,
    selectedReelId,
    setSelectedReelId,
    sendNotification,
  } = useEva();

  const videoRef = useRef<HTMLVideoElement>(null);
  const clickTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [isMuted, setIsMuted] = useState<boolean>(true);
  const [isBuffering, setIsBuffering] = useState<boolean>(true);
  const [hasError, setHasError] = useState<boolean>(false);
  const [showPlayStateIcon, setShowPlayStateIcon] = useState<boolean>(false);
  const [showHeartPop, setShowHeartPop] = useState<boolean>(false);
  const [isCommentsDrawerOpen, setIsCommentsDrawerOpen] = useState<boolean>(false);
  const [commentInput, setCommentInput] = useState<string>('');
  const [isTextExpanded, setIsTextExpanded] = useState<boolean>(false);
  const [videoSrc, setVideoSrc] = useState<string>(reel.videoUrl);

  const [isLiked, setIsLiked] = useState<boolean>(Boolean(reel.isLikedByMe));
  const [likesCount, setLikesCount] = useState<number>(reel.likesCount || 0);
  const [commentsList, setCommentsList] = useState<any[]>([]);

  // Sync state if reel prop changes
  useEffect(() => {
    const isLikedLocally = getLikedReelsFromStorage(currentUser?.id).includes(String(reel.id));
    const userReelLikes = getStoredUserLikes(currentUser?.id || '', 'reels');
    const locallyLiked = isLikedLocally || userReelLikes.has(String(reel.id));
    setIsLiked(Boolean(reel.isLikedByMe || locallyLiked));
    setLikesCount(reel.likesCount || 0);

    if (reel.comments) {
      const formatted = reel.comments.map((c: any) => ({
        id: c.id,
        reelId: reel.id,
        authorId: c.authorId || c.author_id || c.author?.id,
        author: {
          id: c.author?.id || c.author_id || c.authorId,
          username: c.author?.username || 'عضو إيفا',
          avatar: c.author?.avatar || '',
        },
        content: c.content,
        createdAt: c.createdAt || c.created_at || new Date().toISOString(),
      }));
      setCommentsList(formatted);
    } else {
      setCommentsList([]);
    }
  }, [reel.isLikedByMe, reel.likesCount, reel.comments, reel.id, currentUser?.id]);

  // Fetch comments from database on mount or when drawer opens
  const fetchComments = async () => {
    const client = getSupabaseClient();
    if (client) {
      try {
        const { data, error } = await client
          .from('eva_comments')
          .select('*')
          .or(`target_id.eq.${reel.id},reel_id.eq.${reel.id}`)
          .order('created_at', { ascending: true });
        
        if (data) {
          const formatted = data.map((item: any) => ({
            id: item.id || `com-${Date.now()}-${Math.random()}`,
            reelId: reel.id,
            reel_id: reel.id,
            target_id: reel.id,
            authorId: item.user_id || item.author_id,
            user_id: item.user_id || item.author_id,
            author_id: item.user_id || item.author_id,
            user_name: item.user_name || item.author_name || 'مستخدم',
            user_avatar: item.user_avatar || item.author_avatar || '',
            comment_text: item.comment_text || item.content,
            content: item.comment_text || item.content,
            author: {
              id: item.user_id || item.author_id,
              username: item.user_name || item.author_name || 'مستخدم',
              avatar: item.user_avatar || item.author_avatar || '',
            },
            createdAt: item.created_at,
            created_at: item.created_at,
          }));
          setCommentsList(formatted);
        }
        if (error) console.error('Fetch Comments Error:', error);
      } catch (err) {
        console.error('Error fetching reel comments:', err);
      }
    }
  };

  useEffect(() => {
    if (isCommentsDrawerOpen) {
      // Fetch immediately
      fetchComments();

      // Poll every 3 seconds to keep comments in perfect sync
      const interval = setInterval(() => {
        fetchComments();
      }, 3000);

      return () => clearInterval(interval);
    }
  }, [isCommentsDrawerOpen, reel.id]);

  // Requirement 1 & 2: Fetch exact like count and check if currentUser liked this reel from eva_reel_likes and localStorage
  useEffect(() => {
    if (!currentUser?.id || !reel.id) return;
    let isMounted = true;

    const isLikedLocally = getLikedReelsFromStorage(currentUser.id).includes(String(reel.id));
    const userReelLikes = getStoredUserLikes(currentUser.id, 'reels');
    const locallyLiked = isLikedLocally || userReelLikes.has(String(reel.id));

    const checkLikeStatus = async () => {
      const client = getSupabaseClient();
      if (client) {
        try {
          // 1. Exact count of likes from database
          const { count } = await client
            .from('eva_reel_likes')
            .select('*', { count: 'exact', head: true })
            .eq('reel_id', String(reel.id));

          // 2. Check if currentUser liked this reel in database
          const { data: liked } = await client
            .from('eva_reel_likes')
            .select('id')
            .eq('reel_id', String(reel.id))
            .eq('user_id', currentUser.id)
            .maybeSingle();

          if (isMounted) {
            const hasLiked = Boolean(liked) || locallyLiked;
            setIsLiked(hasLiked);
            setLikesCount(typeof count === 'number' ? count : (reel.likesCount || 0));
          }
        } catch (e) {
          console.warn('Error checking reel like status:', e);
        }
      } else if (isMounted) {
        setIsLiked(locallyLiked);
      }
    };

    void checkLikeStatus();

    return () => {
      isMounted = false;
    };
  }, [reel.id, currentUser?.id]);

  // Auto-open comment drawer when clicked from notifications
  useEffect(() => {
    if (isActive && selectedReelId && String(reel.id) === String(selectedReelId)) {
      setIsCommentsDrawerOpen(true);
      setSelectedReelId(null);
    }
  }, [isActive, selectedReelId, reel.id, setSelectedReelId]);

  const handleLikeToggle = async (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (!currentUser) return;
    const nextLiked = !isLiked;
    const nextCount = Math.max(0, likesCount + (nextLiked ? 1 : -1));

    // Optimistic UI update
    setIsLiked(nextLiked);
    setLikesCount(nextCount);

    // Instant LocalStorage update for eva_liked_reels_${currentUser.id}
    const currentLikedReels = getLikedReelsFromStorage(currentUser.id);
    let updatedLikedReels: string[];
    if (nextLiked) {
      updatedLikedReels = Array.from(new Set([...currentLikedReels, String(reel.id)]));
    } else {
      updatedLikedReels = currentLikedReels.filter((id) => id !== String(reel.id));
    }
    saveLikedReelsToStorage(currentUser.id, updatedLikedReels);

    void toggleLikeReel(reel.id);

    const targetOwnerId = (reel as any).user_id || (reel as any).userId || (reel as any).author_id || reel.authorId || (reel.author && reel.author.id);

    if (nextLiked && targetOwnerId) {
      const client = getSupabaseClient();
      if (client) {
        try {
          const { error: notifError } = await client.from('eva_notifications').insert({
            recipient_id: String(targetOwnerId),
            actor_id: String(currentUser.id),
            actor_name: (currentUser as any).name || currentUser.username || 'مستخدم',
            actor_avatar: (currentUser as any).avatar_url || currentUser.avatar || '',
            action_type: 'like_reel',
            target_id: String(reel.id),
            message: 'أعجب بمقطع الريلز الخاص بك ❤️🎬',
            is_read: false
          });
          if (notifError) console.error('Notification Error:', notifError);
        } catch (err) {
          console.error('Notification Error:', err);
        }
      }

      // Guaranteed Realtime update and fallback
      void sendNotification({
        recipientId: String(targetOwnerId),
        actionType: 'like_reel',
        message: 'أعجب بمقطع الريلز الخاص بك ❤️🎬',
        targetId: String(reel.id),
        targetType: 'reel',
      });
    }

    const client = getSupabaseClient();
    if (client) {
      try {
        if (nextLiked) {
          // 1. Upsert into eva_reel_likes with conflict resolution
          const { error: likeError } = await client.from('eva_reel_likes').upsert(
            {
              reel_id: String(reel.id),
              user_id: String(currentUser.id),
            },
            { onConflict: 'user_id,reel_id' }
          );
          if (likeError) console.error('Supabase Like Error:', likeError);

          // 2. Update likes_count in eva_reels
          const { error: updateError } = await client.from('eva_reels')
            .update({ likes_count: nextCount })
            .eq('id', String(reel.id));
          if (updateError) console.error('Supabase Update Error:', updateError);
        } else {
          // Delete from eva_reel_likes
          const { error: deleteError } = await client
            .from('eva_reel_likes')
            .delete()
            .eq('reel_id', String(reel.id))
            .eq('user_id', String(currentUser.id));
          if (deleteError) console.error('Supabase Like Error:', deleteError);

          // Update likes_count in eva_reels
          const { error: updateError } = await client.from('eva_reels')
            .update({ likes_count: nextCount })
            .eq('id', String(reel.id));
          if (updateError) console.error('Supabase Update Error:', updateError);
        }
      } catch (err) {
        console.warn('Error syncing reel like in eva_reel_likes:', err);
      }
    }
  };

  const reelAuthorId =
    (reel as any).user_id ||
    (reel as any).userId ||
    reel.authorId ||
    reel.author?.id ||
    (reel as any).author_id;

  const isFollowing = reelAuthorId ? isUserFollowing(reelAuthorId) : false;

  const handleOpenAuthorProfile = (e?: React.MouseEvent) => {
    e?.stopPropagation(); // منع إيقاف أو تشغيل الفيديو عند لمس البروفايل
    if (videoRef.current) {
      videoRef.current.pause();
    }
    setIsPlaying(false);
    const targetUserId =
      (reel as any).user_id ||
      (reel as any).userId ||
      reel.authorId ||
      reel.author?.id ||
      (reel as any).author_id;
    if (targetUserId) {
      openUserProfile(targetUserId);
    }
  };

  const handleVideoError = () => {
    // If original video fails, fallback to guaranteed GCS sample video
    const fallbackUrl = 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4';
    if (videoSrc !== fallbackUrl) {
      setVideoSrc(fallbackUrl);
      if (videoRef.current) {
        videoRef.current.load();
        videoRef.current.play().catch(() => {});
      }
    } else {
      setHasError(true);
      setIsBuffering(false);
    }
  };

  const handleToggleMute = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    setIsMuted((prev) => {
      const next = !prev;
      if (videoRef.current) {
        videoRef.current.muted = next;
        if (!next) {
          videoRef.current.play().catch(() => {});
        }
      }
      return next;
    });
  };

  // Smart Playback control when active in viewport
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (isActive) {
      video.currentTime = 0;
      video.muted = isMuted;
      setIsBuffering(true);
      setHasError(false);

      const playPromise = video.play();
      if (playPromise !== undefined) {
        playPromise
          .then(() => {
            setIsPlaying(true);
          })
          .catch(() => {
            // Auto-play was prevented (browser policy with audio), try muted or handle
            video.muted = true;
            setIsMuted(true);
            video.play().then(() => setIsPlaying(true)).catch(() => {
              setHasError(true);
            });
          });
      }
    } else {
      video.pause();
      setIsPlaying(false);
    }
  }, [isActive, videoSrc]);

  // Handle Tap: Single Tap = Play/Pause, Double Tap = Instant Like + Heart Pop
  const handleTapOverlay = (e: React.MouseEvent) => {
    e.stopPropagation();

    if (clickTimeoutRef.current) {
      // Double Tap detected!
      clearTimeout(clickTimeoutRef.current);
      clickTimeoutRef.current = null;

      // Pop big heart
      setShowHeartPop(true);
      setTimeout(() => setShowHeartPop(false), 900);

      if (!reel.isLikedByMe) {
        toggleLikeReel(reel.id);
      }
    } else {
      // Wait to see if a second tap comes
      clickTimeoutRef.current = setTimeout(() => {
        clickTimeoutRef.current = null;

        // Single Tap = Toggle Play / Pause
        if (videoRef.current) {
          if (videoRef.current.paused) {
            videoRef.current.play();
            setIsPlaying(true);
          } else {
            videoRef.current.pause();
            setIsPlaying(false);
          }
          setShowPlayStateIcon(true);
          setTimeout(() => setShowPlayStateIcon(false), 800);
        }
      }, 250);
    }
  };

  const handleAddCommentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentInput.trim() || !currentUser) return;
    const text = commentInput.trim();

    // Optimistic comment update with complete dual compatibility fields
    const tempId = `temp_${Date.now()}`;
    const newComment = {
      id: tempId,
      target_id: String(reel.id),
      reel_id: String(reel.id),
      user_id: String(currentUser.id),
      user_name: (currentUser as any).name || currentUser.username || 'مستخدم',
      user_avatar: (currentUser as any).avatar_url || currentUser.avatar || '',
      comment_text: text,
      content: text,
      created_at: new Date().toISOString(),

      // Layout compatibility keys
      reelId: reel.id,
      authorId: currentUser.id,
      author: {
        id: currentUser.id,
        username: (currentUser as any).name || currentUser.username || 'مستخدم',
        avatar: (currentUser as any).avatar_url || currentUser.avatar || '',
      },
      createdAt: new Date().toISOString(),
    };

    setCommentsList((prev) => [...prev, newComment]);
    setCommentInput('');

    const client = getSupabaseClient();
    if (client) {
      try {
        // 1. Add comment to Supabase table eva_comments with dual field insertion matching schema exactly
        const { error: insertError } = await client.from('eva_comments').insert({
          target_id: String(reel.id),
          reel_id: String(reel.id),
          user_id: String(currentUser.id),
          user_name: newComment.user_name,
          user_avatar: newComment.user_avatar,
          comment_text: newComment.comment_text,
          content: newComment.comment_text,
        });

        if (insertError) {
          console.error('Insert Comment Error:', insertError);
          // Rollback optimistic update
          setCommentsList((prev) => prev.filter((c) => c.id !== tempId));
        } else {
          // Re-fetch comments list instantly to replace temp ID with real ID
          await fetchComments();

          // Increment comments_count in eva_reels
          const nextCommentsCount = (reel.commentsCount || 0) + 1;
          await client.from('eva_reels')
            .update({ comments_count: nextCommentsCount })
            .eq('id', String(reel.id));

          // 2. Dispatch Comment Notification to the owner of the reel
          let targetOwner = (reel as any).user_id || (reel as any).userId || (reel as any).creator_id || (reel as any).author_id || reel.authorId || (reel.author && reel.author.id);

          if (!targetOwner) {
            try {
              const { data: reelData } = await client
                .from('eva_reels')
                .select('user_id')
                .eq('id', String(reel.id))
                .maybeSingle();
              if (reelData && reelData.user_id) {
                targetOwner = reelData.user_id;
              }
            } catch (err) {
              console.error('Error fetching reel owner from database:', err);
            }
          }

          if (targetOwner) {
            const activeUser = currentUser || JSON.parse(localStorage.getItem('eva_session_user') || '{}');

            // إرسال الإشعار للطرف الآخر مباشرة
            const { error: notifErr } = await client.from('eva_notifications').insert({
              recipient_id: String(targetOwner),
              actor_id: String(activeUser.id),
              actor_name: (activeUser as any).name || activeUser.username || 'مستخدم',
              actor_avatar: activeUser.avatar || (activeUser as any).avatar_url || '',
              action_type: 'comment',
              target_id: String(reel.id),
              message: `علق: "${text.slice(0, 35)}" 💬`,
              is_read: false
            });

            if (notifErr) {
              console.error('Failed to send comment notification:', notifErr);
            } else {
              console.log('Comment notification sent successfully to:', targetOwner);
            }

            // Guaranteed update and fallback
            void sendNotification({
              recipientId: String(targetOwner),
              actionType: 'comment',
              message: `علق: "${text.slice(0, 35)}" 💬`,
              targetId: String(reel.id),
              targetType: 'reel',
            });
          }
        }
      } catch (err) {
        console.warn('Error adding comment to Supabase:', err);
        // Rollback optimistic update on error
        setCommentsList((prev) => prev.filter((c) => c.id !== tempId));
      }
    }

    // Update parent context states (XP awards, confetti, and local arrays)
    addReelComment(reel.id, text);
  };

  const handleShare = async () => {
    try {
      if (navigator.share) {
        await navigator.share({
          title: `شاهد ريلز ${reel.author.username} في EVA`,
          text: reel.caption,
          url: window.location.href,
        });
      } else {
        await navigator.clipboard.writeText(window.location.href);
        showToast('تم نسخ الرابط', 'يمكنك الآن مشاركة الريلز مع أصدقائك', 'info');
      }
    } catch {
      showToast('تم نسخ الرابط', 'يمكنك الآن مشاركة الريلز مع أصدقائك', 'info');
    }
  };

  return (
    <div className="relative w-full h-dvh h-screen snap-start snap-always bg-black flex items-center justify-center overflow-hidden shrink-0 select-none">
      {/* HTML5 Video Player with strict attributes for browser autoplay compliance */}
      <video
        ref={videoRef}
        autoPlay={isActive}
        loop
        muted={isMuted}
        playsInline
        preload="auto"
        onWaiting={() => setIsBuffering(true)}
        onLoadStart={() => setIsBuffering(true)}
        onPlaying={() => setIsBuffering(false)}
        onCanPlay={() => setIsBuffering(false)}
        onError={handleVideoError}
        className="absolute inset-0 w-full h-full object-cover cursor-pointer"
        onClick={handleTapOverlay}
      >
        {videoSrc && <source src={videoSrc} type="video/mp4" onError={handleVideoError} />}
      </video>

      {/* Loading Buffer Spinner */}
      {isBuffering && !hasError && (
        <div className="absolute inset-0 z-15 flex flex-col items-center justify-center pointer-events-none bg-black/30 backdrop-blur-xs">
          <div className="p-4 rounded-3xl bg-black/60 backdrop-blur-md border border-violet-500/30 flex flex-col items-center gap-2 shadow-2xl">
            <Loader2 className="w-8 h-8 text-pink-400 animate-spin" />
            <span className="text-[10px] font-bold text-slate-300">جاري تحميل الريلز...</span>
          </div>
        </div>
      )}

      {/* Error Fallback Card if video fails */}
      {hasError && (
        <div className="absolute inset-0 z-20 bg-[#0A0915] flex flex-col items-center justify-center p-6 text-center gap-3">
          <div className="w-16 h-16 rounded-3xl bg-rose-950/50 border border-rose-500/30 flex items-center justify-center text-rose-400 shadow-xl">
            <VolumeX className="w-8 h-8" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">عذراً، تعذر تحميل هذا الفيديو</h3>
            <p className="text-xs text-slate-400 mt-1 max-w-xs">
              {reel.caption || 'تأكد من اتصالك بالإنترنت أو اسحب للانتقال للريلز التالي'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setHasError(false);
              setVideoSrc('https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4');
            }}
            className="mt-2 px-4 py-2 rounded-xl text-xs font-bold gradient-neon text-white flex items-center gap-2 shadow-lg"
          >
            <RotateCcw className="w-4 h-4" />
            <span>إعادة المحاولة</span>
          </button>
        </div>
      )}

      {/* Tap Overlay Layer for Play/Pause and Double-Tap Heart Pop */}
      <div
        onClick={handleTapOverlay}
        className="absolute inset-0 z-10 flex items-center justify-center pointer-events-auto bg-gradient-to-b from-black/40 via-transparent to-black/85"
      >
        {/* Play / Pause Animated Icon Indicator */}
        {showPlayStateIcon && (
          <div className="p-5 rounded-full bg-black/60 text-white backdrop-blur-md animate-in zoom-in duration-150 border border-white/20 shadow-2xl">
            {isPlaying ? (
              <Play className="w-10 h-10 fill-white text-white translate-x-0.5" />
            ) : (
              <Pause className="w-10 h-10 fill-white text-white" />
            )}
          </div>
        )}

        {/* Double-Tap Heart Pop Animation */}
        {showHeartPop && (
          <div className="animate-bounce-subtle flex flex-col items-center justify-center text-rose-500 drop-shadow-[0_0_25px_rgba(244,63,94,0.9)]">
            <Heart className="w-24 h-24 fill-rose-500 stroke-[1.5] animate-heart-pulse" />
          </div>
        )}
      </div>

      {/* Floating Top Header Bar (Upload Camera Button & Mute Button) */}
      <div className="absolute top-4 inset-x-4 z-20 flex items-center justify-between pointer-events-none safe-top">
        <div className="flex items-center gap-2 pointer-events-auto">
          <span className="px-3.5 py-1 rounded-full bg-black/50 backdrop-blur-md text-white font-black text-xs border border-white/20 shadow-md">
            ريلز EVA ✦
          </span>

          {/* Floating Volume / Mute Toggle Button */}
          <button
            type="button"
            onClick={handleToggleMute}
            className="pointer-events-auto p-2 rounded-full bg-black/60 hover:bg-black/80 text-white backdrop-blur-md border border-white/20 transition-transform active:scale-90 shadow-lg"
            title={isMuted ? 'تشغيل الصوت' : 'كتم الصوت'}
          >
            {isMuted ? (
              <VolumeX className="w-4 h-4 text-rose-400 animate-pulse" />
            ) : (
              <Volume2 className="w-4 h-4 text-emerald-400" />
            )}
          </button>
        </div>

        {/* Floating Upload Camera Button */}
        <button
          type="button"
          onClick={onOpenUpload}
          className="pointer-events-auto p-2.5 rounded-full gradient-neon text-white shadow-lg shadow-purple-600/50 hover:scale-110 active:scale-95 transition-all border border-white/30 flex items-center gap-1.5 px-3.5"
          title="رفع فيديو ريلز جديد"
        >
          <Camera className="w-4 h-4" />
          <span className="text-xs font-bold">رفع ريلز</span>
        </button>
      </div>

      {/* Right Side Interaction Overlay (TikTok / Reels Style) - Elevated above floating bottom nav */}
      <div className="absolute end-3.5 bottom-20 sm:bottom-24 z-30 flex flex-col items-center gap-4.5 pointer-events-auto">
        {/* Author Avatar with Level & (+ Follow) Badge */}
        <div className="relative group relative z-30 pointer-events-auto cursor-pointer">
          <div
            onClick={(e) => {
              e.stopPropagation();
              handleOpenAuthorProfile(e);
            }}
            className="p-0.5 rounded-full bg-gradient-to-tr from-violet-500 via-pink-500 to-amber-400 p-[2px] shadow-lg shadow-purple-900/50 cursor-pointer active:scale-95 transition-transform"
            title={`عرض ملف ${reel.author.username}`}
          >
            <UserAvatar
              name={reel.author.username}
              avatarUrl={reel.author.avatar}
              size="md"
              isVerified={reel.author.isVerified}
              isVip={reel.author.isVip}
            />
          </div>

          {/* Quick Follow (+) Button */}
          {reelAuthorId && currentUser && reelAuthorId !== currentUser.id && (
            <button
              type="button"
              onClick={async (e) => {
                e.stopPropagation();
                const newState = await toggleFollowUser(reelAuthorId);
                showToast(
                  newState ? 'تمت المتابعة بنجاح ✨' : 'تم إلغاء المتابعة',
                  `أنت الآن ${newState ? 'تتابع' : 'لا تتابع'} ${reel.author.username}`,
                  newState ? 'success' : 'info'
                );
              }}
              className={`absolute -bottom-1.5 start-1/2 -translate-x-1/2 w-5 h-5 rounded-full flex items-center justify-center text-white text-[10px] shadow-md border border-white/40 transition-all ${
                isFollowing ? 'bg-emerald-500' : 'bg-pink-600 hover:scale-110'
              }`}
              title={isFollowing ? 'تتابع الحساب' : 'متابعة الحساب'}
            >
              {isFollowing ? <Check className="w-3 h-3 stroke-[3]" /> : <Plus className="w-3.5 h-3.5 stroke-[3]" />}
            </button>
          )}
        </div>

        {/* Like Button */}
        <div className="flex flex-col items-center gap-1">
          <button
            type="button"
            onClick={handleLikeToggle}
            className={`p-3 rounded-full backdrop-blur-md border transition-all active:scale-90 ${
              isLiked
                ? 'bg-rose-500/30 border-rose-500/60 text-rose-400 shadow-[0_0_20px_rgba(244,63,94,0.6)]'
                : 'bg-black/40 hover:bg-black/60 border-white/20 text-white'
            }`}
          >
            <Heart
              className={`w-6 h-6 transition-transform ${
                isLiked ? 'fill-rose-500 text-rose-500 scale-110' : 'stroke-[2]'
              }`}
            />
          </button>
          <span className="text-[10px] font-extrabold text-white font-mono drop-shadow">
            {likesCount}
          </span>
        </div>

        {/* Comments Button */}
        <div className="flex flex-col items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setIsCommentsDrawerOpen(true);
              setIsReelCommentsOpen(true);
            }}
            className="p-3 rounded-full bg-black/40 hover:bg-black/60 border border-white/20 text-white backdrop-blur-md transition-all active:scale-90"
          >
            <MessageCircle className="w-6 h-6 stroke-[2]" />
          </button>
          <span className="text-[10px] font-extrabold text-white font-mono drop-shadow">
            {reel.commentsCount}
          </span>
        </div>

        {/* Share Button */}
        <div className="flex flex-col items-center gap-1">
          <button
            type="button"
            onClick={handleShare}
            className="p-3 rounded-full bg-black/40 hover:bg-black/60 border border-white/20 text-white backdrop-blur-md transition-all active:scale-90"
          >
            <Share2 className="w-6 h-6 stroke-[2]" />
          </button>
          <span className="text-[10px] font-extrabold text-white font-mono drop-shadow">
            {reel.sharesCount}
          </span>
        </div>

        {/* Rotating Music Disc */}
        <div className="relative mt-1">
          <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-slate-900 via-violet-950 to-slate-900 border-2 border-white/30 p-1 flex items-center justify-center animate-spin-slow shadow-lg shadow-purple-900/60">
            <Disc className="w-6 h-6 text-pink-400 animate-pulse" />
          </div>
        </div>
      </div>

      {/* Bottom Left Information Area - Elevated above floating bottom nav */}
      <div className="absolute start-4 bottom-20 sm:bottom-24 z-30 max-w-[70%] text-white pointer-events-auto space-y-2 safe-bottom">
        {/* User Handle & Level Badge */}
        <div className="flex items-center gap-2 flex-wrap relative z-30 pointer-events-auto cursor-pointer">
          <h3
            onClick={(e) => {
              e.stopPropagation();
              handleOpenAuthorProfile(e);
            }}
            className="text-[15px] font-semibold text-white leading-snug tracking-normal drop-shadow flex items-center gap-1 cursor-pointer active:scale-95 hover:underline transition-transform"
            title={`عرض ملف ${reel.author.username}`}
          >
            <span>{reel.author.username}</span>
            {reel.author.isVerified && (
              <span className="text-cyan-400 text-xs">✓</span>
            )}
          </h3>

          <span className="text-[10px] font-bold font-mono text-violet-300 bg-violet-950/80 border border-violet-500/40 px-2 py-0.5 rounded-full shadow-sm tracking-normal">
            LV{reel.author.level}
          </span>
        </div>

        {/* Caption */}
        <div className="text-[13px] text-slate-100 font-normal leading-relaxed drop-shadow-md tracking-normal break-words">
          <p className={isTextExpanded ? '' : 'line-clamp-2'}>
            {reel.caption}
          </p>
          {reel.caption.length > 70 && (
            <button
              type="button"
              onClick={() => setIsTextExpanded((prev) => !prev)}
              className="text-pink-300 font-semibold text-[12px] mt-0.5 hover:underline tracking-normal"
            >
              {isTextExpanded ? 'عرض أقل' : 'عرض المزيد'}
            </button>
          )}
        </div>

        {/* Animated Sound Track Marquee */}
        <div className="flex items-center gap-2 text-[12px] text-purple-200 font-medium bg-black/40 backdrop-blur-md px-3 py-1 rounded-full border border-white/10 w-fit max-w-full tracking-normal">
          <Music className="w-3.5 h-3.5 text-pink-400 animate-bounce shrink-0" />
          <span className="truncate max-w-[180px] font-mono text-[11px]">
            {reel.musicTitle || 'صوت أصلي - مجتمع EVA النيون 🎵'}
          </span>
        </div>
      </div>

      {/* Bottom Sheet Drawer for Comments (Top-Level Stacking z-[9999] & Sticky Input Bar) */}
      {isCommentsDrawerOpen && (
        <div className="fixed inset-0 z-[9999] bg-black/85 backdrop-blur-md flex flex-col justify-end animate-in fade-in duration-200 pointer-events-auto">
          {/* Backdrop click to dismiss */}
          <div
            className="absolute inset-0"
            onClick={() => {
              setIsCommentsDrawerOpen(false);
              setIsReelCommentsOpen(false);
            }}
          />

          <div className="relative z-10 w-full bg-[#0E0C1F] border-t border-violet-500/30 rounded-t-3xl max-h-[72vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Header */}
            <div className="p-4 pb-3 flex items-center justify-between border-b border-violet-500/20 bg-[#0E0C1F] shrink-0">
              <span className="text-xs font-bold text-white flex items-center gap-2">
                <MessageCircle className="w-4 h-4 text-pink-400" />
                <span>التعليقات ({commentsList.length})</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setIsCommentsDrawerOpen(false);
                  setIsReelCommentsOpen(false);
                }}
                className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Comments List */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar min-h-[160px]">
              {(!commentsList || commentsList.length === 0) ? (
                <div className="py-10 text-center text-[13px] text-slate-400 font-normal leading-relaxed">
                  لا توجد تعليقات بعد، كن أول من يعلق على هذا الريلز!
                </div>
              ) : (
                commentsList.map((c) => (
                  <div key={c.id} className="flex items-start gap-2.5 text-xs bg-[#14122C] p-3 rounded-2xl border border-violet-500/10 shadow-xs">
                    <div
                      onClick={() => {
                        if (videoRef.current) videoRef.current.pause();
                        setIsPlaying(false);
                        setIsCommentsDrawerOpen(false);
                        setIsReelCommentsOpen(false);
                        openUserProfile(c.author?.id || c.authorId);
                      }}
                      className="cursor-pointer shrink-0 hover:opacity-80 active:scale-95 transition-all"
                      title={`عرض ملف ${c.author?.username || 'عضو إيفا'}`}
                    >
                      <UserAvatar
                        name={c.author?.username || 'عضو إيفا'}
                        avatarUrl={c.author?.avatar}
                        size="xs"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          onClick={() => {
                            if (videoRef.current) videoRef.current.pause();
                            setIsPlaying(false);
                            setIsCommentsDrawerOpen(false);
                            setIsReelCommentsOpen(false);
                            openUserProfile(c.author?.id || c.authorId);
                          }}
                          className="font-semibold text-white text-[13px] leading-snug tracking-normal truncate cursor-pointer active:scale-95 hover:underline transition-all"
                          title={`عرض ملف ${c.author?.username || 'عضو إيفا'}`}
                        >
                          {c.author?.username || 'عضو إيفا'}
                        </span>
                        <span className="text-[11px] text-slate-500 font-mono tracking-normal shrink-0">
                          {c.createdAt ? formatTimeAgo(c.createdAt) : 'الآن'}
                        </span>
                      </div>
                      <p className="text-slate-200 mt-1 text-[13px] leading-relaxed tracking-normal break-words">{c.content}</p>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Sticky Bottom Comment Input Bar */}
            <form
              onSubmit={handleAddCommentSubmit}
              className="sticky bottom-0 left-0 right-0 z-50 bg-[#0D0C18] p-3 pb-6 border-t border-violet-500/20 flex items-center gap-2 shrink-0 safe-bottom"
            >
              <UserAvatar
                name={currentUser?.username || 'زائر'}
                avatarUrl={currentUser?.avatar}
                size="xs"
              />
              <input
                type="text"
                value={commentInput}
                onChange={(e) => setCommentInput(e.target.value)}
                placeholder="أضف تعليقاً..."
                className="flex-1 bg-[#16142E] border border-violet-500/30 focus:border-pink-500/60 rounded-full px-4 py-2.5 text-xs text-white placeholder:text-slate-400 focus:outline-none transition-colors"
              />
              <button
                type="submit"
                disabled={!commentInput.trim()}
                className="p-2.5 rounded-full gradient-neon text-white disabled:opacity-40 shadow-md hover:scale-105 active:scale-95 transition-all"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export const ReelsScreen: React.FC = () => {
  const { reels, setIsUploadReelOpen, selectedReelId } = useEva();
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const containerRef = useRef<HTMLDivElement>(null);

  // Scroll to selected reel if navigated via notification
  useEffect(() => {
    if (selectedReelId && reels.length > 0) {
      const targetIndex = reels.findIndex((r) => String(r.id) === String(selectedReelId));
      if (targetIndex !== -1) {
        setActiveIndex(targetIndex);
        setTimeout(() => {
          if (containerRef.current) {
            const cards = containerRef.current.querySelectorAll('.snap-start');
            if (cards[targetIndex]) {
              cards[targetIndex].scrollIntoView({ behavior: 'auto', block: 'start' });
            }
          }
        }, 150);
      }
    }
  }, [selectedReelId, reels]);

  // Monitor scroll snap position with IntersectionObserver
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const cards = container.querySelectorAll('.snap-start');
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const index = Array.from(cards).indexOf(entry.target);
            if (index !== -1) {
              setActiveIndex(index);
            }
          }
        });
      },
      {
        root: container,
        threshold: 0.6,
      }
    );

    cards.forEach((card) => observer.observe(card));

    return () => {
      cards.forEach((card) => observer.unobserve(card));
    };
  }, [reels.length]);

  return (
    <div className="fixed inset-0 z-30 bg-black text-white w-full h-full">
      <div
        ref={containerRef}
        className="w-full h-full overflow-y-scroll snap-y snap-mandatory scroll-smooth no-scrollbar"
      >
        {reels.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center p-6 text-center gap-4 bg-[#07060D]">
            <div className="w-16 h-16 rounded-3xl bg-violet-950/60 border border-violet-500/30 flex items-center justify-center text-pink-400 shadow-2xl">
              <Camera className="w-8 h-8" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">لا توجد مقاطع ريلز متاحة حالياً</h3>
              <p className="text-xs text-slate-400 mt-1 max-w-xs">
                كن أول من ينشر فيديو قصير في مجتمع إيفا الجديد!
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsUploadReelOpen(true)}
              className="px-5 py-2.5 rounded-2xl text-xs font-bold gradient-neon text-white shadow-lg shadow-purple-600/40 hover:scale-105 transition-all"
            >
              رفع فيديو ريلز جديد
            </button>
          </div>
        ) : (
          reels.map((reel, index) => (
            <SingleReelCard
              key={reel.id}
              reel={reel}
              isActive={index === activeIndex}
              onOpenUpload={() => setIsUploadReelOpen(true)}
            />
          ))
        )}
      </div>
    </div>
  );
};
