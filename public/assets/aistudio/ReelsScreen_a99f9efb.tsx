import React, { useState, useEffect, useRef } from 'react';
import { 
  Heart, 
  MessageCircle, 
  Send, 
  Volume2, 
  VolumeX, 
  Play, 
  Trash2, 
  Sparkles,
  Loader2 
} from 'lucide-react';
import { 
  collection, 
  doc, 
  onSnapshot, 
  updateDoc, 
  deleteDoc,
  query,
  orderBy
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import Avatar from './common/Avatar';
import CommentsModal from './CommentsModal';
import { useEva } from '../context/EvaContext';

interface ReelItem {
  id: string;
  user_id?: string;
  author_id?: string;
  username: string;
  user_avatar?: string;
  video_url: string;
  caption?: string;
  likes_count?: number;
  comments_count?: number;
  created_at?: any;
}

// Layout offsets: keep reel UI clear of the app's bottom bar and the phone's status bar / gesture area
// Inline styles (not Tailwind arbitrary classes) so the offsets can never silently fail to generate
const BOTTOM_OFFSET_STYLE: React.CSSProperties = { bottom: 'calc(env(safe-area-inset-bottom, 0px) + 6rem)' };
const TOP_OFFSET_STYLE: React.CSSProperties = { top: 'calc(env(safe-area-inset-top, 0px) + 2.5rem)' };

// Converts Firestore Timestamp / cached {seconds} object / number / ISO string into milliseconds safely
const toMillis = (value: any): number => {
  if (!value) return 0;
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const t = new Date(value).getTime();
    return Number.isNaN(t) ? 0 : t;
  }
  if (typeof value.toMillis === 'function') return value.toMillis();
  if (typeof value.seconds === 'number') return value.seconds * 1000 + Math.floor((value.nanoseconds || 0) / 1e6);
  if (typeof value._seconds === 'number') return value._seconds * 1000;
  if (value instanceof Date) return value.getTime();
  return 0;
};

// Cloudinary: ask for H.264 + automatic quality so every phone browser can decode and stream faster.
// Applies only to Cloudinary video URLs that have no transformation yet. If it fails, the player falls back to the original URL.
const optimizeVideoUrl = (url: string): string => {
  if (!url) return url;
  try {
    if (url.includes('res.cloudinary.com') && url.includes('/video/upload/')) {
      const [head, tail] = url.split('/video/upload/');
      const firstSegment = tail.split('/')[0];
      const hasTransformation = /^[a-z]{1,3}_[^/]*$/i.test(firstSegment) && !/^v\d+$/.test(firstSegment);
      if (!hasTransformation) {
        return `${head}/video/upload/q_auto,vc_h264/${tail}`;
      }
    }
  } catch {}
  return url;
};

export const ReelsScreen: React.FC<{ currentUser?: any; onNavigateProfile?: (id: string) => void }> = ({
  currentUser: propCurrentUser,
  onNavigateProfile: propOnNavigateProfile
}) => {
  let contextUser: any = null;
  let contextOpenProfile: ((uid: string) => void) | null = null;
  let contextSelectedReelId: string | null = null;
  let contextOpenCreate: (() => void) | null = null;
  try {
    const eva = useEva();
    contextUser = eva?.currentUser;
    contextOpenProfile = eva?.openUserProfile;
    contextSelectedReelId = eva?.selectedReelId;
    contextOpenCreate = () => eva?.setIsCreateHubOpen?.(true);
  } catch {}

  const currentUser = propCurrentUser || contextUser;
  const onNavigateProfile = propOnNavigateProfile || contextOpenProfile;

  const [reels, setReels] = useState<ReelItem[]>(() => {
    try {
      const cached = localStorage.getItem('eva_persisted_reels');
      return cached ? JSON.parse(cached) : [];
    } catch {
      return [];
    }
  });

  // Loading state starts true if no cached reels, but ALWAYS ends (via snapshot, fallback, or safety timeout)
  const [loading, setLoading] = useState<boolean>(() => {
    try {
      const cached = localStorage.getItem('eva_persisted_reels');
      const parsed = cached ? JSON.parse(cached) : [];
      return parsed.length === 0;
    } catch {
      return true;
    }
  });

  const [activeIndex, setActiveIndex] = useState(0);
  const [isMuted, setIsMuted] = useState(true);
  const [isPlaying, setIsPlaying] = useState(true);
  const [showPlayIcon, setShowPlayIcon] = useState(false);
  const [showHeartBurst, setShowHeartBurst] = useState(false);
  const [activeCommentsReel, setActiveCommentsReel] = useState<ReelItem | null>(null);
  const [bufferingId, setBufferingId] = useState<string | null>(null);
  const [fallbackIds, setFallbackIds] = useState<Set<string>>(new Set());

  const [likedReels, setLikedReels] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem(`eva_liked_reels_${currentUser?.id || 'guest'}`);
      return new Set(saved ? JSON.parse(saved) : []);
    } catch {
      return new Set();
    }
  });

  const containerRef = useRef<HTMLDivElement>(null);
  const videoRefs = useRef<{ [key: number]: HTMLVideoElement | null }>({});
  const lastTapRef = useRef<number>(0);
  const tapTimerRef = useRef<number | null>(null);

  // Reload liked reels when the logged-in user becomes known / changes
  useEffect(() => {
    try {
      const saved = localStorage.getItem(`eva_liked_reels_${currentUser?.id || 'guest'}`);
      setLikedReels(new Set(saved ? JSON.parse(saved) : []));
    } catch {
      setLikedReels(new Set());
    }
  }, [currentUser?.id]);

  // Real-time Firestore Sync with error recovery and 10s safety timeout
  useEffect(() => {
    // 10-second safety timeout that guarantees loading ends in all paths
    const safetyTimeout = setTimeout(() => {
      setLoading(false);
    }, 10000);

    let unsubscribe: (() => void) | null = null;

    const setupListener = (useQuery: boolean = true) => {
      try {
        const reelsCol = collection(db, 'reels');
        // If the ordered query fails (e.g. index required), fall back to a simple query
        const targetQuery = useQuery 
          ? query(reelsCol, orderBy('created_at', 'desc')) 
          : reelsCol;

        unsubscribe = onSnapshot(
          targetQuery,
          (snapshot) => {
            clearTimeout(safetyTimeout);
            const fetched: ReelItem[] = [];
            snapshot.forEach((docSnap) => {
              fetched.push({ id: docSnap.id, ...docSnap.data() } as ReelItem);
            });

            // Client-side sort fallback ensures newest reels are always first (handles Firestore Timestamps correctly)
            fetched.sort((a, b) => {
              const tA = toMillis(a.created_at || (a as any).createdAt);
              const tB = toMillis(b.created_at || (b as any).createdAt);
              return tB - tA;
            });

            setReels(fetched);
            try {
              localStorage.setItem('eva_persisted_reels', JSON.stringify(fetched));
            } catch {}
            setLoading(false);
          },
          (err) => {
            console.error('[Reels]', err);
            // If query fails (e.g. index required), retry with simple collection query
            if (useQuery) {
              console.warn('[Reels] Query failed, falling back to simple collection query...');
              setupListener(false);
            } else {
              setLoading(false);
            }
          }
        );
      } catch (err) {
        console.error('[Reels]', err);
        setLoading(false);
      }
    };

    setupListener(true);

    const handleLocalReel = (e: any) => {
      const newReel = e.detail;
      if (newReel) {
        setReels((prev) => [newReel, ...prev.filter((r) => r.id !== newReel.id)]);
        setActiveIndex(0);
        setLoading(false);
      }
    };

    window.addEventListener('eva_reel_created', handleLocalReel);
    return () => {
      clearTimeout(safetyTimeout);
      if (unsubscribe) unsubscribe();
      window.removeEventListener('eva_reel_created', handleLocalReel);
    };
  }, []);

  // Keep activeIndex valid if reels are deleted
  useEffect(() => {
    if (reels.length > 0 && activeIndex > reels.length - 1) {
      setActiveIndex(reels.length - 1);
    }
  }, [reels.length, activeIndex]);

  // Sync with selected reel from Explore or direct navigation
  useEffect(() => {
    const targetId = contextSelectedReelId || (typeof window !== 'undefined' ? localStorage.getItem('eva_selected_reel_id') : null);
    if (targetId && reels.length > 0) {
      const targetIdx = reels.findIndex((r) => r.id === targetId);
      if (targetIdx !== -1) {
        setActiveIndex(targetIdx);
        try {
          localStorage.removeItem('eva_selected_reel_id');
        } catch {}
        setTimeout(() => {
          const el = containerRef.current?.children[targetIdx] as HTMLElement;
          if (el) {
            el.scrollIntoView({ behavior: 'auto' });
          }
        }, 50);
      }
    }
  }, [contextSelectedReelId, reels]);

  // Play only the active reel (muted autoplay is allowed by mobile browsers), pause and rewind the others.
  // Runs on active reel change only, so toggling the sound never restarts the video.
  useEffect(() => {
    Object.keys(videoRefs.current).forEach((key) => {
      const idx = Number(key);
      const vid = videoRefs.current[idx];
      if (!vid) return;

      if (idx === activeIndex) {
        vid.muted = isMuted;
        try {
          vid.currentTime = 0;
        } catch {}
        const p = vid.play();
        if (p !== undefined) {
          p.then(() => setIsPlaying(true)).catch((err) => {
            // If sound was on and the browser blocked autoplay, mute and retry immediately
            console.warn('[Reels] Autoplay retry with mute:', err);
            vid.muted = true;
            setIsMuted(true);
            vid.play().then(() => setIsPlaying(true)).catch((e) => {
              console.error('[Reels] Autoplay blocked:', e);
              setIsPlaying(false);
            });
          });
        }
      } else {
        vid.pause();
        try {
          vid.currentTime = 0;
        } catch {}
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex, reels.length]);

  // Apply mute changes to the active video WITHOUT restarting it
  useEffect(() => {
    const v = videoRefs.current[activeIndex];
    if (v) v.muted = isMuted;
  }, [isMuted, activeIndex]);

  // Pause when the browser tab/app goes to background, resume when it returns
  useEffect(() => {
    const onVisibility = () => {
      const v = videoRefs.current[activeIndex];
      if (!v) return;
      if (document.hidden) v.pause();
      else if (isPlaying) v.play().catch(() => {});
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [activeIndex, isPlaying]);

  // Clear pending tap timer on unmount
  useEffect(() => {
    return () => {
      if (tapTimerRef.current) window.clearTimeout(tapTimerRef.current);
    };
  }, []);

  const handleScroll = () => {
    if (!containerRef.current) return;
    const h = containerRef.current.clientHeight;
    if (!h) return;
    const top = containerRef.current.scrollTop;
    const newIdx = Math.round(top / h);
    if (newIdx !== activeIndex && newIdx >= 0 && newIdx < reels.length) {
      setActiveIndex(newIdx);
    }
  };

  const handleTogglePlay = () => {
    const activeVid = videoRefs.current[activeIndex];
    if (activeVid) {
      if (activeVid.paused) {
        activeVid.play().catch(() => {});
        setIsPlaying(true);
      } else {
        activeVid.pause();
        setIsPlaying(false);
      }
      setShowPlayIcon(true);
      setTimeout(() => setShowPlayIcon(false), 400);
    }
  };

  const handleToggleLike = async (reel: ReelItem) => {
    if (!currentUser?.id) return;
    const isLiked = likedReels.has(reel.id);
    const updated = new Set(likedReels);
    const nextCount = isLiked ? Math.max(0, (reel.likes_count || 1) - 1) : (reel.likes_count || 0) + 1;

    if (isLiked) updated.delete(reel.id);
    else updated.add(reel.id);

    setLikedReels(updated);
    try {
      localStorage.setItem(`eva_liked_reels_${currentUser.id}`, JSON.stringify(Array.from(updated)));
    } catch {}
    setReels((prev) => prev.map((r) => (r.id === reel.id ? { ...r, likes_count: nextCount } : r)));

    try {
      await updateDoc(doc(db, 'reels', reel.id), { likes_count: nextCount });
    } catch (e) {
      console.error('[Reels] Like update error:', e);
    }
  };

  // Single tap = play/pause (after a short delay), double tap = like. The two never fire together.
  const handleScreenTap = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 300) {
      if (tapTimerRef.current) {
        window.clearTimeout(tapTimerRef.current);
        tapTimerRef.current = null;
      }
      lastTapRef.current = 0;
      const r = reels[activeIndex];
      if (r && currentUser?.id) {
        if (!likedReels.has(r.id)) handleToggleLike(r);
        setShowHeartBurst(true);
        setTimeout(() => setShowHeartBurst(false), 600);
      }
      return;
    }
    lastTapRef.current = now;
    tapTimerRef.current = window.setTimeout(() => {
      handleTogglePlay();
      tapTimerRef.current = null;
    }, 300);
  };

  const handleDelete = async (reelId: string) => {
    if (!window.confirm('حذف هذا المقطع نهائياً؟')) return;
    setReels((prev) => prev.filter((r) => r.id !== reelId));
    try {
      await deleteDoc(doc(db, 'reels', reelId));
    } catch (e) {
      console.error('[Reels] Delete reel error:', e);
    }
  };

  const handleShare = () => {
    if (navigator.share) {
      navigator.share({ title: 'EVA Reel', url: window.location.href }).catch(() => {});
    } else {
      try {
        navigator.clipboard.writeText(window.location.href);
      } catch {}
    }
  };

  return (
    <div className="relative w-full h-[100dvh] bg-black select-none font-sans overflow-hidden">
      <style>{`.eva-reels-scroll::-webkit-scrollbar{display:none}`}</style>

      {/* Sound Button */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setIsMuted((prev) => !prev);
        }}
        style={TOP_OFFSET_STYLE}
        className={`absolute left-4 z-40 p-2.5 rounded-full bg-black/60 backdrop-blur-md border border-white/15 text-white active:scale-90 transition-transform cursor-pointer`}
        title={isMuted ? 'تشغيل الصوت' : 'كتم الصوت'}
      >
        {isMuted ? <VolumeX className="w-5 h-5 text-red-400"/> : <Volume2 className="w-5 h-5 text-green-400"/>}
      </button>

      {/* Loading state - always terminates */}
      {loading && reels.length === 0 ? (
        <div className="w-full h-full flex flex-col items-center justify-center text-center p-6 bg-black text-zinc-400">
          <Loader2 className="w-8 h-8 text-purple-500 animate-spin mb-3" />
          <p className="text-xs text-zinc-400 font-medium">جاري تحميل مقاطع الريلز...</p>
        </div>
      ) : reels.length === 0 ? (
        /* Arabic empty state when collection is empty */
        <div className="w-full h-full flex flex-col items-center justify-center text-center p-6 bg-black text-zinc-400">
          <div className="w-16 h-16 rounded-2xl bg-zinc-900/80 border border-zinc-800 flex items-center justify-center text-purple-400 mb-4 shadow-lg shadow-purple-900/20">
            <Sparkles className="w-8 h-8" />
          </div>
          <p className="text-base font-bold text-white mb-1.5">لا توجد ريلز بعد</p>
          <p className="text-xs text-zinc-400 max-w-xs leading-relaxed mb-5">
            كن أول من يشارك أفكاره وإبداعه عبر مقاطع الريلز في منصة EVA
          </p>
          <button
            type="button"
            onClick={() => {
              contextOpenCreate?.();
            }}
            className="py-2.5 px-6 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 text-white font-bold text-xs flex items-center gap-2 shadow-[0_0_15px_rgba(147,51,234,0.4)] active:scale-95 transition-all cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            <span>نشر مقطع ريلز (+15 XP)</span>
          </button>
        </div>
      ) : (
        <div
          ref={containerRef}
          onScroll={handleScroll}
          className="eva-reels-scroll w-full h-full overflow-y-scroll snap-y snap-mandatory"
          style={{ scrollSnapType: 'y mandatory', scrollbarWidth: 'none', msOverflowStyle: 'none' }}
        >
          {reels.map((reel, idx) => {
            const authorId = reel.user_id || reel.author_id;
            const isOwner = currentUser?.id && (authorId === currentUser.id || reel.username === currentUser.username);
            const isLiked = likedReels.has(reel.id);
            const isActive = idx === activeIndex;

            // Only the active reel and its two neighbours get a video source: faster start, far less data and memory on phones
            const shouldLoad = Math.abs(idx - activeIndex) <= 1;
            const videoSrc = fallbackIds.has(reel.id) ? reel.video_url : optimizeVideoUrl(reel.video_url);

            return (
              <div
                key={reel.id}
                onClick={handleScreenTap}
                className="relative w-full h-[100dvh] snap-start flex items-center justify-center bg-black overflow-hidden cursor-pointer"
              >
                {/* Video: muted + playsInline for mobile autoplay, windowed loading, buffering indicator, automatic fallback to original URL */}
                <video
                  ref={(el) => {
                    videoRefs.current[idx] = el;
                  }}
                  src={shouldLoad ? videoSrc : undefined}
                  loop
                  muted={isMuted}
                  playsInline
                  webkit-playsinline="true"
                  disablePictureInPicture
                  preload={isActive ? 'auto' : 'metadata'}
                  onLoadedData={() => {
                    if (idx === activeIndex) {
                      const v = videoRefs.current[idx];
                      if (v && v.paused && isPlaying) {
                        v.play().catch(() => {});
                      }
                    }
                  }}
                  onWaiting={() => {
                    if (isActive) setBufferingId(reel.id);
                  }}
                  onCanPlay={() => {
                    setBufferingId((cur) => (cur === reel.id ? null : cur));
                  }}
                  onPlaying={() => {
                    setBufferingId((cur) => (cur === reel.id ? null : cur));
                    if (isActive) setIsPlaying(true);
                  }}
                  onError={(e) => {
                    console.error('[Reels] Video load error on item:', reel.id, e);
                    // If the optimized URL failed, retry once with the original URL
                    if (!fallbackIds.has(reel.id) && videoSrc !== reel.video_url) {
                      setFallbackIds((prev) => {
                        const next = new Set(prev);
                        next.add(reel.id);
                        return next;
                      });
                    }
                    setBufferingId((cur) => (cur === reel.id ? null : cur));
                  }}
                  className="w-full h-full object-cover"
                />

                {/* Buffering spinner (replaces the silent black screen) */}
                {isActive && bufferingId === reel.id && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20">
                    <Loader2 className="w-9 h-9 text-purple-400 animate-spin drop-shadow-[0_0_12px_rgba(168,85,247,0.8)]" />
                  </div>
                )}

                {/* Bottom gradient for readable text, never blocks touches */}
                <div className="absolute inset-x-0 bottom-0 h-64 bg-gradient-to-t from-black/70 via-black/20 to-transparent pointer-events-none z-10" />

                {showPlayIcon && isActive && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-30">
                    <div className="p-4 rounded-full bg-black/60 backdrop-blur-md border border-white/20 text-white">
                      <Play className="w-10 h-10 fill-white"/>
                    </div>
                  </div>
                )}

                {showHeartBurst && isActive && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-30">
                    <div className="animate-ping drop-shadow-[0_0_20px_#ec4899]">
                      <Heart className="w-24 h-24 fill-white text-white"/>
                    </div>
                  </div>
                )}

                {/* Bottom row: action rail and publisher details live in separate flex columns, so they can never overlap each other */}
                <div
                  dir="rtl"
                  style={BOTTOM_OFFSET_STYLE}
                  className="absolute inset-x-0 z-30 flex items-end gap-3 px-4 pointer-events-none"
                >
                  {/* Action rail (right side in RTL) */}
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="shrink-0 flex flex-col items-center gap-4 text-white pointer-events-auto"
                  >
                    <button type="button" onClick={() => handleToggleLike(reel)} className="flex flex-col items-center gap-1 active:scale-75 transition-transform cursor-pointer">
                      <div className="p-2.5 rounded-full bg-black/50 backdrop-blur-md border border-white/10">
                        <Heart className={`w-6 h-6 ${isLiked ? 'fill-red-500 text-red-500' : 'text-white'}`}/>
                      </div>
                      <span className="text-[11px] font-bold">{reel.likes_count || 0}</span>
                    </button>

                    <button type="button" onClick={() => setActiveCommentsReel(reel)} className="flex flex-col items-center gap-1 active:scale-75 transition-transform cursor-pointer">
                      <div className="p-2.5 rounded-full bg-black/50 backdrop-blur-md border border-white/10">
                        <MessageCircle className="w-6 h-6 text-white"/>
                      </div>
                      <span className="text-[11px] font-bold">{reel.comments_count || 0}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleShare}
                      className="p-2.5 rounded-full bg-black/50 backdrop-blur-md border border-white/10 active:scale-75 transition-transform cursor-pointer"
                    >
                      <Send className="w-6 h-6 text-white rotate-180"/>
                    </button>

                    {isOwner && (
                      <button type="button" onClick={() => handleDelete(reel.id)} className="p-2.5 rounded-full bg-black/50 border border-white/10 text-red-400 active:scale-75 cursor-pointer">
                        <Trash2 className="w-5 h-5"/>
                      </button>
                    )}
                  </div>

                  {/* Publisher details: takes the remaining width only. Empty areas let taps through to play/pause */}
                  <div className="flex-1 min-w-0 flex flex-col items-start text-right pb-1">
                    <div
                      onClick={(e) => {
                        e.stopPropagation();
                        onNavigateProfile?.(authorId || reel.username);
                      }}
                      className="flex items-center gap-2 mb-1.5 cursor-pointer pointer-events-auto max-w-full"
                    >
                      <Avatar size="sm" src={reel.user_avatar}/>
                      <span className="text-sm font-bold text-white drop-shadow truncate">{reel.username}</span>
                    </div>
                    {reel.caption && (
                      <p
                        onClick={(e) => e.stopPropagation()}
                        className="text-xs text-zinc-100 line-clamp-2 leading-relaxed drop-shadow select-text pointer-events-auto break-words max-w-full"
                      >
                        {reel.caption}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {activeCommentsReel && (
        <CommentsModal
          isOpen={Boolean(activeCommentsReel)}
          onClose={() => setActiveCommentsReel(null)}
          reel={activeCommentsReel}
          currentUser={currentUser}
          onNavigateProfile={onNavigateProfile || undefined}
          onCommentAdded={(newCount) => {
            setReels((prev) => prev.map((r) => r.id === activeCommentsReel.id ? { ...r, comments_count: newCount } : r));
          }}
        />
      )}
    </div>
  );
};

export default ReelsScreen;
