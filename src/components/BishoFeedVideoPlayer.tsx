import React, { useEffect, useLayoutEffect, useRef, useState, useCallback, useId } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { useEva } from '../context/EvaContext';
import { feedVideoCoordinator } from '../lib/feedVideoCoordinator';
import { generateCloudinaryVideoPoster } from '../services/cloudinaryService';
import { BishotIcon } from './BishotIcon';

export interface BishoFeedVideoPlayerProps {
  src: string;
  poster?: string | null;
  postId: string;
  isReel?: boolean;
  fallbackAspectRatio?: number;
  showHeartBurst?: boolean;
  onDoubleTapLike?: () => void;
  onOpenInReels?: (currentTime: number, isMuted: boolean) => void;
}

const DOUBLE_TAP_WINDOW_MS = 220;
const MAX_FEED_VIDEO_HEIGHT_PX = 540;
const MIN_VIDEO_ASPECT_RATIO = 9 / 19.5; // ~0.4615
const MAX_VIDEO_ASPECT_RATIO = 21 / 9;   // ~2.3333

interface CachedVideoMetrics {
  width: number;
  height: number;
  aspectRatio: number;
}

// Persistent module-level cache so scrolling away & back never re-triggers layout shifts
const feedVideoMetricsCache = new Map<string, CachedVideoMetrics>();

const clampAspectRatio = (ratio: number): number => {
  if (!Number.isFinite(ratio) || ratio <= 0) return 9 / 16;
  return Math.min(MAX_VIDEO_ASPECT_RATIO, Math.max(MIN_VIDEO_ASPECT_RATIO, ratio));
};

const formatMediaTime = (seconds: number): string => {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const totalSec = Math.floor(seconds);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
};

export const BishoFeedVideoPlayer: React.FC<BishoFeedVideoPlayerProps> = React.memo(
  ({
    src,
    poster,
    postId,
    isReel = true,
    fallbackAspectRatio,
    showHeartBurst = false,
    onDoubleTapLike,
    onOpenInReels,
  }) => {
    const reactId = useId();
    const playerId = `feed-vid-${postId || reactId}-${reactId}`;
    const metricsCacheKey = String(src || '').trim();

    let activeTab = 'feed';
    let isAuthModalOpen = false;
    let isCreateHubOpen = false;
    let isCreatePostOpen = false;
    let isStoryCreatorOpen = false;
    let isUploadReelOpen = false;
    let viewedProfileId: string | null = null;
    let activeChatId: string | null = null;
    let activeStory: any = null;

    try {
      const eva = useEva();
      activeTab = eva?.activeTab || 'feed';
      isAuthModalOpen = Boolean(eva?.isAuthModalOpen || eva?.isCompletingSignUp);
      isCreateHubOpen = Boolean(eva?.isCreateHubOpen);
      isCreatePostOpen = Boolean(eva?.isCreatePostOpen);
      isStoryCreatorOpen = Boolean(eva?.isStoryCreatorOpen);
      isUploadReelOpen = Boolean(eva?.isUploadReelOpen);
      viewedProfileId = eva?.viewedProfileId || null;
      activeChatId = eva?.activeChatId || null;
      activeStory = eva?.activeStory || null;
    } catch {}

    const containerRef = useRef<HTMLDivElement | null>(null);
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const progressBarRef = useRef<HTMLDivElement | null>(null);

    const [isMuted, setIsMuted] = useState<boolean>(() => feedVideoCoordinator.isMuted);
    const [isOverlayBlocked, setIsOverlayBlocked] = useState<boolean>(
      () => feedVideoCoordinator.isOverlayBlocked
    );
    const [isPlaying, setIsPlaying] = useState<boolean>(false);
    const [isInView, setIsInView] = useState<boolean>(false);
    const [duration, setDuration] = useState<number>(0);
    const [currentTime, setCurrentTime] = useState<number>(0);
    const [isScrubbing, setIsScrubbing] = useState<boolean>(false);
    const [scrubTime, setScrubTime] = useState<number>(0);
    const [lockedMetrics, setLockedMetrics] = useState<CachedVideoMetrics | null>(() =>
      metricsCacheKey ? feedVideoMetricsCache.get(metricsCacheKey) || null : null
    );
    const lockedMetricsRef = useRef<CachedVideoMetrics | null>(lockedMetrics);

    const syncLockedVideoDimensions = useCallback(
      (vid: HTMLVideoElement | null) => {
        if (!vid || lockedMetricsRef.current) return;
        const vw = vid.videoWidth;
        const vh = vid.videoHeight;
        if (vw > 0 && vh > 0) {
          const nextMetrics: CachedVideoMetrics = {
            width: vw,
            height: vh,
            aspectRatio: clampAspectRatio(vw / vh),
          };
          lockedMetricsRef.current = nextMetrics;
          if (metricsCacheKey) {
            feedVideoMetricsCache.set(metricsCacheKey, nextMetrics);
          }
          setLockedMetrics(nextMetrics);
        }
      },
      [metricsCacheKey]
    );

    useLayoutEffect(() => {
      const cached = metricsCacheKey ? feedVideoMetricsCache.get(metricsCacheKey) || null : null;
      lockedMetricsRef.current = cached;
      setLockedMetrics(cached);
      if (!cached && videoRef.current) {
        syncLockedVideoDimensions(videoRef.current);
      }
    }, [metricsCacheKey, syncLockedVideoDimensions]);

    const isScrubbingRef = useRef<boolean>(false);
    const lastScrubEndAtRef = useRef<number>(0);
    const wasPlayingBeforeScrubRef = useRef<boolean>(false);
    const lastTapRef = useRef<number>(0);
    const singleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const rafProgressRef = useRef<number | null>(null);
    const pendingSeekRafRef = useRef<number | null>(null);
    const pendingSeekTimeRef = useRef<number | null>(null);

    const isFeedContextActive =
      activeTab === 'feed' &&
      !viewedProfileId &&
      !activeChatId &&
      !activeStory &&
      !isAuthModalOpen &&
      !isCreateHubOpen &&
      !isCreatePostOpen &&
      !isStoryCreatorOpen &&
      !isUploadReelOpen &&
      !isOverlayBlocked;

    const resolvedPoster = poster || generateCloudinaryVideoPoster(src) || undefined;

    // Sync global feed mute state
    useEffect(() => {
      const unsub = feedVideoCoordinator.subscribeMute(() => {
        const nextMuted = feedVideoCoordinator.isMuted;
        setIsMuted(nextMuted);
        if (videoRef.current) {
          videoRef.current.muted = nextMuted;
        }
      });
      return unsub;
    }, []);

    // Sync external overlay blocker (e.g. Camera / Media Studio / Story Viewer)
    useEffect(() => {
      const unsub = feedVideoCoordinator.subscribeBlock(() => {
        setIsOverlayBlocked(feedVideoCoordinator.isOverlayBlocked);
      });
      return unsub;
    }, []);

    // Enforce single active feed video at any given time
    useEffect(() => {
      const unsub = feedVideoCoordinator.subscribeActive(() => {
        const vid = videoRef.current;
        if (!vid) return;
        if (feedVideoCoordinator.activePlayerId !== playerId && !vid.paused) {
          vid.pause();
          setIsPlaying(false);
        }
      });
      return () => {
        unsub();
        feedVideoCoordinator.releaseActive(playerId);
      };
    }, [playerId]);

    // IntersectionObserver (threshold 0.65): autoplay in view, pause cleanly out of view
    useEffect(() => {
      const el = containerRef.current;
      if (!el || typeof IntersectionObserver === 'undefined') return;

      const observer = new IntersectionObserver(
        ([entry]) => {
          const visibleEnough = Boolean(
            entry.isIntersecting && entry.intersectionRatio >= 0.65
          );
          setIsInView(visibleEnough);
          if (!visibleEnough) {
            feedVideoCoordinator.releaseActive(playerId);
          }
        },
        { threshold: [0, 0.25, 0.65, 0.9] }
      );

      observer.observe(el);
      return () => {
        observer.disconnect();
      };
    }, [playerId]);

    // Master playback lifecycle
    useEffect(() => {
      const vid = videoRef.current;
      if (!vid) return;

      let cancelled = false;

      const safePause = () => {
        if (!vid.paused) {
          try {
            vid.pause();
          } catch {}
        }
        setIsPlaying(false);
      };

      const shouldAutoPlay =
        isInView &&
        isFeedContextActive &&
        !isScrubbingRef.current &&
        (typeof document === 'undefined' || !document.hidden);

      if (shouldAutoPlay) {
        feedVideoCoordinator.claimActive(playerId);

        // Pause any stray videos in DOM to guarantee zero audio overlap (never pause active PiP Watch Party)
        if (typeof document !== 'undefined') {
          document.querySelectorAll('video').forEach((other) => {
            if (
              other !== vid &&
              !other.paused &&
              other.getAttribute('data-bisho-watch-party-video') !== 'true'
            ) {
              try {
                other.pause();
              } catch {}
            }
          });
        }

        vid.muted = feedVideoCoordinator.isMuted;
        const playPromise = vid.play();
        if (playPromise && typeof playPromise.then === 'function') {
          playPromise
            .then(() => {
              if (cancelled || !isInView || !isFeedContextActive || document.hidden) {
                safePause();
              } else {
                setIsPlaying(true);
              }
            })
            .catch(() => {
              // If browser blocked unmuted autoplay, retry muted gracefully so playback never stalls
              if (!cancelled && !vid.muted) {
                vid.muted = true;
                feedVideoCoordinator.setMuted(true);
                vid
                  .play()
                  .then(() => {
                    if (!cancelled) setIsPlaying(true);
                  })
                  .catch(() => {
                    if (!cancelled) setIsPlaying(false);
                  });
              } else if (!cancelled) {
                setIsPlaying(false);
              }
            });
        }
      } else {
        safePause();
        if (!isInView || !isFeedContextActive) {
          feedVideoCoordinator.releaseActive(playerId);
        }
      }

      const handleVisibilityChange = () => {
        if (document.hidden) {
          safePause();
        } else if (isInView && isFeedContextActive && !isScrubbingRef.current) {
          feedVideoCoordinator.claimActive(playerId);
          vid.muted = feedVideoCoordinator.isMuted;
          vid.play().then(() => setIsPlaying(true)).catch(() => {});
        }
      };

      document.addEventListener('visibilitychange', handleVisibilityChange);
      return () => {
        cancelled = true;
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      };
    }, [isInView, isFeedContextActive, playerId]);

    // Smooth 60fps progress tracking while playing
    useEffect(() => {
      if (!isPlaying || isScrubbing) {
        if (rafProgressRef.current !== null) {
          cancelAnimationFrame(rafProgressRef.current);
          rafProgressRef.current = null;
        }
        return;
      }

      const tick = () => {
        const vid = videoRef.current;
        if (vid && !isScrubbingRef.current) {
          setCurrentTime(vid.currentTime || 0);
          if (vid.duration && Number.isFinite(vid.duration) && vid.duration > 0) {
            setDuration((prev) => (prev !== vid.duration ? vid.duration : prev));
          }
        }
        rafProgressRef.current = requestAnimationFrame(tick);
      };

      rafProgressRef.current = requestAnimationFrame(tick);
      return () => {
        if (rafProgressRef.current !== null) {
          cancelAnimationFrame(rafProgressRef.current);
          rafProgressRef.current = null;
        }
      };
    }, [isPlaying, isScrubbing]);

    useEffect(() => {
      return () => {
        if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
        if (rafProgressRef.current !== null) cancelAnimationFrame(rafProgressRef.current);
        if (pendingSeekRafRef.current !== null) cancelAnimationFrame(pendingSeekRafRef.current);
      };
    }, []);

    // Direct single-tap opens full-screen Reels immediately at the exact playback second (auto-unmuted)
    const openDirectlyInReels = useCallback(() => {
      const vid = videoRef.current;
      const exactTime = vid ? vid.currentTime || 0 : currentTime;
      if (vid && !vid.paused) {
        try {
          vid.pause();
        } catch {}
        setIsPlaying(false);
      }
      feedVideoCoordinator.pauseAll();
      onOpenInReels?.(exactTime, false);
    }, [currentTime, onOpenInReels]);

    // Clean ~220ms gesture separation:
    // - Double tap -> Like with glowing BISHO heart animation (NO Reels navigation)
    // - Single tap -> Pause feed video & seamlessly open exact Reel in full-screen Reels view
    const handleSurfaceClick = useCallback(
      (e: React.MouseEvent<HTMLDivElement>) => {
        e.stopPropagation();
        if (isScrubbingRef.current) return;
        if (Date.now() - lastScrubEndAtRef.current < 260) return;

        const now = Date.now();
        if (now - lastTapRef.current <= DOUBLE_TAP_WINDOW_MS) {
          if (singleTapTimerRef.current) {
            clearTimeout(singleTapTimerRef.current);
            singleTapTimerRef.current = null;
          }
          lastTapRef.current = 0;
          onDoubleTapLike?.();
        } else {
          lastTapRef.current = now;
          if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
          singleTapTimerRef.current = setTimeout(() => {
            singleTapTimerRef.current = null;
            openDirectlyInReels();
          }, DOUBLE_TAP_WINDOW_MS);
        }
      },
      [openDirectlyInReels, onDoubleTapLike]
    );

    const handleToggleMute = useCallback(
      (e: React.MouseEvent) => {
        e.stopPropagation();
        e.preventDefault();
        if (singleTapTimerRef.current) {
          clearTimeout(singleTapTimerRef.current);
          singleTapTimerRef.current = null;
        }
        const nextMuted = feedVideoCoordinator.toggleMuted();
        setIsMuted(nextMuted);
        const vid = videoRef.current;
        if (vid) {
          vid.muted = nextMuted;
          if (!nextMuted && vid.paused && isInView && isFeedContextActive) {
            feedVideoCoordinator.claimActive(playerId);
            vid.play().then(() => setIsPlaying(true)).catch(() => {});
          }
        }
      },
      [isInView, isFeedContextActive, playerId]
    );

    // Interactive 60fps LTR pointer scrubbing with RAF video.currentTime throttling
    const getSafeDuration = useCallback((): number => {
      const vid = videoRef.current;
      if (vid?.duration && Number.isFinite(vid.duration) && vid.duration > 0) {
        return vid.duration;
      }
      return duration > 0 ? duration : 0;
    }, [duration]);

    const computeRatioFromClientX = useCallback((clientX: number): number => {
      const bar = progressBarRef.current;
      if (!bar) return 0;
      const rect = bar.getBoundingClientRect();
      if (rect.width <= 0) return 0;
      return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    }, []);

    const scheduleVideoSeek = useCallback((nextTime: number) => {
      pendingSeekTimeRef.current = nextTime;
      if (pendingSeekRafRef.current === null) {
        pendingSeekRafRef.current = requestAnimationFrame(() => {
          pendingSeekRafRef.current = null;
          const vid = videoRef.current;
          const t = pendingSeekTimeRef.current;
          if (vid && t !== null && Number.isFinite(t)) {
            try {
              vid.currentTime = t;
            } catch {}
          }
        });
      }
    }, []);

    const handleScrubPointerDown = useCallback(
      (e: React.PointerEvent<HTMLDivElement>) => {
        e.stopPropagation();
        if (singleTapTimerRef.current) {
          clearTimeout(singleTapTimerRef.current);
          singleTapTimerRef.current = null;
        }
        const vid = videoRef.current;
        const total = getSafeDuration();
        wasPlayingBeforeScrubRef.current = Boolean(vid && !vid.paused);
        isScrubbingRef.current = true;
        setIsScrubbing(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {}
        if (vid && !vid.paused) {
          try {
            vid.pause();
          } catch {}
        }
        const ratio = computeRatioFromClientX(e.clientX);
        const nextTime = total > 0 ? ratio * total : 0;
        if (total > 0) {
          setDuration((prev) => (prev !== total ? total : prev));
        }
        setScrubTime(nextTime);
        setCurrentTime(nextTime);
        if (total > 0) {
          scheduleVideoSeek(nextTime);
        }
      },
      [computeRatioFromClientX, getSafeDuration, scheduleVideoSeek]
    );

    const handleScrubPointerMove = useCallback(
      (e: React.PointerEvent<HTMLDivElement>) => {
        if (!isScrubbingRef.current) return;
        e.stopPropagation();
        const total = getSafeDuration();
        const ratio = computeRatioFromClientX(e.clientX);
        const nextTime = total > 0 ? ratio * total : 0;
        setScrubTime(nextTime);
        if (total > 0) {
          scheduleVideoSeek(nextTime);
        }
      },
      [computeRatioFromClientX, getSafeDuration, scheduleVideoSeek]
    );

    const finishScrub = useCallback(
      (e: React.PointerEvent<HTMLDivElement>) => {
        if (!isScrubbingRef.current) return;
        e.stopPropagation();
        try {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        } catch {}

        if (pendingSeekRafRef.current !== null) {
          cancelAnimationFrame(pendingSeekRafRef.current);
          pendingSeekRafRef.current = null;
        }

        const vid = videoRef.current;
        const total = getSafeDuration();
        const ratio = computeRatioFromClientX(e.clientX);
        const finalTime =
          pendingSeekTimeRef.current !== null && e.type === 'pointercancel'
            ? pendingSeekTimeRef.current
            : total > 0
            ? ratio * total
            : scrubTime;

        pendingSeekTimeRef.current = null;
        if (vid && total > 0 && Number.isFinite(finalTime)) {
          try {
            vid.currentTime = finalTime;
          } catch {}
          setCurrentTime(finalTime);
        }

        isScrubbingRef.current = false;
        lastScrubEndAtRef.current = Date.now();
        setIsScrubbing(false);

        if (vid && wasPlayingBeforeScrubRef.current && isFeedContextActive) {
          feedVideoCoordinator.claimActive(playerId);
          vid.muted = feedVideoCoordinator.isMuted;
          vid.play().then(() => setIsPlaying(true)).catch(() => {});
        }
      },
      [computeRatioFromClientX, getSafeDuration, isFeedContextActive, playerId, scrubTime]
    );

    const activeSeconds = isScrubbing ? scrubTime : currentTime;
    const progressPercent =
      duration > 0
        ? Math.min(100, Math.max(0, (activeSeconds / duration) * 100))
        : 0;

    const resolvedFallbackRatio = clampAspectRatio(
      typeof fallbackAspectRatio === 'number' && fallbackAspectRatio > 0
        ? fallbackAspectRatio
        : isReel
        ? 9 / 16
        : 4 / 5
    );
    const effectiveAspectRatio = lockedMetrics?.aspectRatio ?? resolvedFallbackRatio;
    const maxFrameWidthAtHeightCap = Math.round(
      MAX_FEED_VIDEO_HEIGHT_PX * effectiveAspectRatio
    );

    return (
      <div
        ref={containerRef}
        onClick={handleSurfaceClick}
        style={{
          aspectRatio: `${effectiveAspectRatio}`,
          maxWidth: `min(100%, ${maxFrameWidthAtHeightCap}px)`,
        }}
        className="relative w-full max-h-[540px] mx-auto rounded-2xl overflow-hidden bg-black border border-white/5 select-none group/player cursor-pointer"
      >
        <video
          ref={videoRef}
          data-bisho-feed-video="true"
          src={src}
          poster={resolvedPoster}
          playsInline
          loop
          muted={isMuted}
          preload="metadata"
          disablePictureInPicture
          controlsList="nodownload noplaybackrate"
          onLoadedMetadata={(e) => {
            const vid = e.currentTarget;
            syncLockedVideoDimensions(vid);
            if (vid.duration && Number.isFinite(vid.duration) && vid.duration > 0) {
              setDuration(vid.duration);
            }
          }}
          onLoadedData={(e) => {
            syncLockedVideoDimensions(e.currentTarget);
          }}
          onDurationChange={(e) => {
            const vid = e.currentTarget;
            if (vid.duration && Number.isFinite(vid.duration) && vid.duration > 0) {
              setDuration(vid.duration);
            }
          }}
          onTimeUpdate={(e) => {
            if (!isScrubbingRef.current) {
              setCurrentTime(e.currentTarget.currentTime || 0);
            }
          }}
          onPlay={() => setIsPlaying(true)}
          onPause={() => {
            if (!isScrubbingRef.current) {
              setIsPlaying(false);
            }
          }}
          className="w-full h-full object-contain bg-black"
        />

        {/* Subtle bottom vignette so minimal overlays stay crisp */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent pointer-events-none z-10"
        />

        {/* TOP-RIGHT: Sleek Frosted-Glass BISHO "Bishot" Pill */}
        {isReel && (
          <div
            className={`absolute top-3 right-3 z-20 pointer-events-none transition-opacity duration-150 ${
              isScrubbing ? 'opacity-20' : 'opacity-100'
            }`}
          >
            <div
              dir="ltr"
              className="inline-flex items-center gap-1.5 bg-black/50 backdrop-blur-md border border-purple-400/25 rounded-full px-2.5 py-1 text-[11px] font-extrabold tracking-[0.03em] text-white/95 shadow-[0_2px_12px_rgba(124,58,237,0.3)]"
            >
              <BishotIcon active className="w-3.5 h-3.5 shrink-0" />
              <span>Bishot</span>
            </div>
          </div>
        )}

        {/* Double-Tap Glowing BISHO Heart Burst */}
        {showHeartBurst && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-30">
            <div className="animate-reel-heart-burst drop-shadow-[0_0_28px_rgba(244,114,182,0.9)]">
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
                className="w-24 h-24 drop-shadow-[0_0_24px_rgba(192,38,211,0.9)]"
              >
                <defs>
                  <linearGradient id={`bisho-feed-heart-${reactId}`} x1="0%" y1="100%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#7C3AED" />
                    <stop offset="50%" stopColor="#C026D3" />
                    <stop offset="100%" stopColor="#F472B6" />
                  </linearGradient>
                </defs>
                <path
                  fill={`url(#bisho-feed-heart-${reactId})`}
                  d="M12.001 20.727c-.35 0-.695-.122-.975-.356C7.172 17.152 2.5 13.438 2.5 8.75 2.5 5.654 4.89 3.25 7.9 3.25c1.74 0 3.31.83 4.101 2.138.79-1.308 2.36-2.138 4.1-2.138 3.01 0 5.4 2.404 5.4 5.5 0 4.688-4.672 8.402-8.526 11.621a1.52 1.52 0 0 1-.974.356Z"
                />
              </svg>
            </div>
          </div>
        )}

        {/* BOTTOM-LEFT: Global Mute / Unmute Button (stops propagation — never triggers Reels navigation) */}
        <button
          type="button"
          onClick={handleToggleMute}
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          aria-label={isMuted ? 'تشغيل الصوت' : 'كتم الصوت'}
          title={isMuted ? 'تشغيل الصوت' : 'كتم الصوت'}
          className={`absolute bottom-5 left-3 z-20 w-8 h-8 rounded-full bg-black/50 hover:bg-black/65 backdrop-blur-md border border-white/10 flex items-center justify-center text-white active:scale-90 transition-all duration-150 cursor-pointer shadow-sm ${
            isScrubbing ? 'opacity-20 pointer-events-none' : 'opacity-100'
          }`}
        >
          {isMuted ? (
            <VolumeX className="w-4 h-4 stroke-[2.2]" />
          ) : (
            <Volume2 className="w-4 h-4 stroke-[2.2] text-purple-200" />
          )}
        </button>

        {/* BOTTOM EDGE: Interactive 60fps BISHO Purple Scrubber (Strictly LTR) */}
        <div
          ref={progressBarRef}
          dir="ltr"
          role="slider"
          aria-label="شريط تقدم الفيديو"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration || 0)}
          aria-valuenow={Math.round(activeSeconds || 0)}
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
          onPointerDown={handleScrubPointerDown}
          onPointerMove={handleScrubPointerMove}
          onPointerUp={finishScrub}
          onPointerCancel={finishScrub}
          className="absolute inset-x-0 bottom-0 z-40 h-8 flex items-end cursor-pointer touch-none select-none"
        >
          {/* Floating Frosted-Glass Time Pill While Scrubbing */}
          {isScrubbing && (
            <div
              dir="ltr"
              className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 bg-black/60 backdrop-blur-md border border-white/10 rounded-full px-3.5 py-1 text-[13px] font-semibold text-white tabular-nums whitespace-nowrap shadow-lg pointer-events-none"
            >
              {formatMediaTime(activeSeconds)} / {formatMediaTime(duration)}
            </div>
          )}

          <div
            className={`relative w-full bg-white/20 overflow-visible transition-[height] duration-150 ease-out ${
              isScrubbing ? 'h-[6px]' : 'h-[2.5px]'
            }`}
          >
            <div
              className="h-full bg-gradient-to-r from-[#7C3AED] via-[#A855F7] to-[#E879F9] shadow-[0_0_10px_rgba(168,85,247,0.8)]"
              style={{ width: `${progressPercent}%` }}
            />
            {isScrubbing && (
              <div
                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-white shadow-[0_0_12px_rgba(168,85,247,0.95)] pointer-events-none"
                style={{ left: `${progressPercent}%` }}
              />
            )}
          </div>
        </div>
      </div>
    );
  }
);

BishoFeedVideoPlayer.displayName = 'BishoFeedVideoPlayer';
export default BishoFeedVideoPlayer;
