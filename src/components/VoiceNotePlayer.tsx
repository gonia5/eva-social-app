import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { Play, Pause, Check, CheckCheck } from 'lucide-react';

interface VoiceNotePlayerProps {
  audioUrl: string;
  isMine: boolean;
  timestamp?: string;
  isRead?: boolean;
  initialDuration?: number;
  autoPlay?: boolean;
}

const WAVEFORM_BARS = [
  35, 58, 76, 44, 88, 62, 42, 84, 96, 68, 48, 78, 90, 52, 40, 80, 64, 92, 50, 70, 45, 60,
];

/**
 * Formats seconds as 00:05 for the live recording bar
 */
export const formatAudioDuration = (seconds: number): string => {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
};

export const formatRecordingTimer = formatAudioDuration;

/**
 * Compact format (e.g. 0:05, 1:24) for inside the voice message bubble
 */
export const formatCompactVoiceDuration = (seconds: number, roundUp = false): string => {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const totalSecs = roundUp ? Math.round(seconds) : Math.floor(seconds);
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
};

/**
 * Extracts clean audio URL and any duration hint encoded in hash (#d=5) or query (?d=5)
 */
const parseAudioUrlAndHint = (rawUrl: string): { cleanUrl: string; hintDuration: number } => {
  if (!rawUrl) return { cleanUrl: '', hintDuration: 0 };
  let hintDuration = 0;

  const hashMatch = rawUrl.match(/#d=([\d.]+)/i);
  const queryMatch = rawUrl.match(/[?&]d=([\d.]+)/i);
  const fileMatch = rawUrl.match(/_(\d+(?:\.\d+)?)s\.(?:webm|mp3|wav|ogg|m4a)/i);

  const rawHint = hashMatch?.[1] || queryMatch?.[1] || fileMatch?.[1];
  if (rawHint) {
    const parsed = parseFloat(rawHint);
    if (Number.isFinite(parsed) && parsed > 0 && parsed < 7200) {
      hintDuration = parsed;
    }
  }

  const cleanUrl = rawUrl.replace(/#d=[\d.]+/i, '');
  return { cleanUrl, hintDuration };
};

// In-memory cache of decoded durations by URL so re-renders never re-fetch
const decodedDurationCache = new Map<string, number>();

export const VoiceNotePlayer: React.FC<VoiceNotePlayerProps> = ({
  audioUrl,
  isMine,
  timestamp,
  isRead,
  initialDuration,
  autoPlay = false,
}) => {
  const { cleanUrl, hintDuration } = useMemo(() => parseAudioUrlAndHint(audioUrl), [audioUrl]);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const progressTrackRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const isDraggingRef = useRef<boolean>(false);
  const autoPlayedUrlRef = useRef<string | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState<number>(() => {
    if (initialDuration && Number.isFinite(initialDuration) && initialDuration > 0) {
      return initialDuration;
    }
    if (hintDuration > 0) {
      return hintDuration;
    }
    const cached = decodedDurationCache.get(cleanUrl);
    return cached && Number.isFinite(cached) && cached > 0 ? cached : 0;
  });
  const [hasError, setHasError] = useState(false);

  // Sync duration when initialDuration or hintDuration changes
  useEffect(() => {
    if (initialDuration && Number.isFinite(initialDuration) && initialDuration > 0) {
      setDuration(initialDuration);
      decodedDurationCache.set(cleanUrl, initialDuration);
    } else if (hintDuration > 0) {
      setDuration((prev) => (prev > 0 ? prev : hintDuration));
      decodedDurationCache.set(cleanUrl, hintDuration);
    } else {
      const cached = decodedDurationCache.get(cleanUrl);
      if (cached && cached > 0) {
        setDuration(cached);
      }
    }
  }, [cleanUrl, hintDuration, initialDuration]);

  // Decode exact audio duration via Web Audio API when browser reports Infinity/NaN for WebM
  const decodeExactWebmDuration = useCallback(async (url: string) => {
    if (!url) return;
    const cached = decodedDurationCache.get(url);
    if (cached && cached > 0) {
      setDuration((prev) => (prev > 0 ? prev : cached));
      return;
    }

    try {
      const response = await fetch(url);
      if (!response.ok) return;
      const arrayBuffer = await response.arrayBuffer();
      if (!arrayBuffer || arrayBuffer.byteLength === 0) return;

      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const audioCtx = new AudioCtx();
      try {
        const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
        if (audioBuffer && Number.isFinite(audioBuffer.duration) && audioBuffer.duration > 0) {
          decodedDurationCache.set(url, audioBuffer.duration);
          setDuration(audioBuffer.duration);
        }
      } finally {
        if (audioCtx.state !== 'closed') {
          void audioCtx.close().catch(() => {});
        }
      }
    } catch {
      // Fallback relies on hintDuration or live timeupdate
    }
  }, []);

  // Smooth 60fps progress sync while audio is actively playing
  const stopAnimationLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const startAnimationLoop = useCallback(() => {
    stopAnimationLoop();
    const tick = () => {
      const audio = audioRef.current;
      if (audio && !audio.paused && !isDraggingRef.current) {
        const cur = audio.currentTime;
        if (Number.isFinite(cur) && cur >= 0) {
          setCurrentTime(cur);
          setDuration((prev) => (cur > prev ? cur : prev));
        }
        rafRef.current = requestAnimationFrame(tick);
      }
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [stopAnimationLoop]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !cleanUrl) return;

    const syncDurationFromElement = () => {
      const elDur = audio.duration;
      if (Number.isFinite(elDur) && elDur > 0 && elDur < 7200) {
        decodedDurationCache.set(cleanUrl, elDur);
        setDuration(elDur);
      } else if (elDur === Infinity || Number.isNaN(elDur) || elDur === 0) {
        void decodeExactWebmDuration(cleanUrl);
      }
    };

    const onLoadedMetadata = () => {
      setHasError(false);
      syncDurationFromElement();
    };

    const onDurationChange = () => {
      syncDurationFromElement();
    };

    const onTimeUpdate = () => {
      if (isDraggingRef.current) return;
      const cur = audio.currentTime;
      if (Number.isFinite(cur) && cur >= 0) {
        setCurrentTime(cur);
        setDuration((prev) => (cur > prev ? cur : prev));
      }
      if (Number.isFinite(audio.duration) && audio.duration > 0 && audio.duration < 7200) {
        setDuration(audio.duration);
      }
    };

    const onPlay = () => {
      setIsPlaying(true);
      startAnimationLoop();
    };

    const onPause = () => {
      setIsPlaying(false);
      stopAnimationLoop();
      if (Number.isFinite(audio.currentTime) && !audio.ended) {
        setCurrentTime(audio.currentTime);
      }
    };

    const onEnded = () => {
      setIsPlaying(false);
      stopAnimationLoop();
      if (Number.isFinite(audio.currentTime) && audio.currentTime > 0) {
        decodedDurationCache.set(cleanUrl, audio.currentTime);
        setDuration((prev) => (prev > 0 ? prev : audio.currentTime));
      }
      setCurrentTime(0);
      try {
        audio.currentTime = 0;
      } catch {}
    };

    const onError = () => {
      setIsPlaying(false);
      stopAnimationLoop();
      setHasError(true);
    };

    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('durationchange', onDurationChange);
    audio.addEventListener('canplay', syncDurationFromElement);
    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);

    // Trigger initial check if metadata is already ready or needs WebM decode
    if (audio.readyState >= 1) {
      syncDurationFromElement();
    } else if (!decodedDurationCache.has(cleanUrl) && hintDuration === 0) {
      void decodeExactWebmDuration(cleanUrl);
    }

    return () => {
      stopAnimationLoop();
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('durationchange', onDurationChange);
      audio.removeEventListener('canplay', syncDurationFromElement);
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
    };
  }, [cleanUrl, hintDuration, decodeExactWebmDuration, startAnimationLoop, stopAnimationLoop]);

  // Optional one-shot auto-play for incoming or freshly re-synthesized voice notes
  useEffect(() => {
    const audio = audioRef.current;
    if (!autoPlay || !audio || !cleanUrl || hasError) return;
    if (autoPlayedUrlRef.current === cleanUrl) return;
    autoPlayedUrlRef.current = cleanUrl;

    document.querySelectorAll('audio').forEach((el) => {
      if (el !== audio && !el.paused) {
        el.pause();
      }
    });

    void audio.play().catch(() => {
      // Gracefully ignore browser autoplay policy rejection; user can tap Play
      setIsPlaying(false);
    });
  }, [autoPlay, cleanUrl, hasError]);

  const togglePlayPause = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const audio = audioRef.current;
    if (!audio || hasError) return;

    try {
      if (!audio.paused) {
        audio.pause();
      } else {
        // Pause any other playing audio elements on the page
        document.querySelectorAll('audio').forEach((el) => {
          if (el !== audio && !el.paused) {
            el.pause();
          }
        });
        if (audio.ended || (duration > 0 && audio.currentTime >= duration - 0.05)) {
          audio.currentTime = 0;
          setCurrentTime(0);
        }
        await audio.play();
      }
    } catch (err) {
      console.error('Audio playback error:', err);
      setIsPlaying(false);
    }
  };

  const seekToClientX = useCallback(
    (clientX: number) => {
      const audio = audioRef.current;
      const container = progressTrackRef.current;
      if (!audio || !container) return;

      const effectiveDuration =
        Number.isFinite(audio.duration) && audio.duration > 0
          ? audio.duration
          : duration > 0
          ? duration
          : 0;

      if (effectiveDuration <= 0) return;

      const rect = container.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const nextTime = ratio * effectiveDuration;

      setCurrentTime(nextTime);
      try {
        audio.currentTime = nextTime;
      } catch {}
    },
    [duration]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    isDraggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    seekToClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    e.stopPropagation();
    seekToClientX(e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    e.stopPropagation();
    isDraggingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
  };

  const effectiveDuration = duration > 0 && Number.isFinite(duration) ? duration : 0;
  const progressPercent =
    effectiveDuration > 0
      ? Math.min(100, Math.max(0, (currentTime / effectiveDuration) * 100))
      : 0;

  const displayedTimer =
    isPlaying || currentTime > 0.05
      ? formatCompactVoiceDuration(currentTime, false)
      : formatCompactVoiceDuration(effectiveDuration, true);

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      dir="ltr"
      className="flex items-center gap-3 w-[210px] sm:w-[232px] max-w-full select-none"
    >
      <audio ref={audioRef} src={cleanUrl} preload="metadata" className="hidden" />

      {/* Left: Clean w-9 h-9 Play / Pause Button */}
      <button
        type="button"
        onClick={togglePlayPause}
        disabled={hasError}
        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-90 cursor-pointer shadow-sm border-0 outline-none ${
          isMine
            ? 'bg-indigo-500 text-white hover:bg-indigo-400'
            : 'bg-white text-indigo-600 hover:bg-white/90'
        }`}
        title={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
        aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
      >
        {isPlaying ? (
          <Pause className="w-4 h-4 fill-current" />
        ) : (
          <Play className="w-4 h-4 fill-current ml-0.5" />
        )}
      </button>

      {/* Middle & Right: Slim 2px Waveform Bars + Neatly Aligned Duration & Timestamp */}
      <div className="flex-1 flex flex-col justify-center min-w-0 gap-1.5">
        {/* Waveform Scrubber */}
        <div
          ref={progressTrackRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="relative w-full h-5 flex items-center justify-between gap-[2.5px] cursor-pointer touch-none group"
          title="اسحب أو انقر للتقديم والتأخير"
        >
          {WAVEFORM_BARS.map((heightPct, idx) => {
            const barThreshold = (idx / Math.max(1, WAVEFORM_BARS.length - 1)) * 100;
            const isPlayed = progressPercent > 0 && progressPercent >= barThreshold;
            return (
              <div
                key={idx}
                style={{ height: `${Math.max(24, heightPct)}%` }}
                className={`w-[2px] shrink-0 rounded-full transition-colors duration-75 ${
                  isPlayed
                    ? isMine
                      ? 'bg-indigo-400'
                      : 'bg-white'
                    : isMine
                    ? 'bg-zinc-600/80 group-hover:bg-zinc-500'
                    : 'bg-white/35 group-hover:bg-white/55'
                }`}
              />
            );
          })}

          {/* Scrubber Playhead Dot */}
          <div
            style={{ left: `${progressPercent}%` }}
            className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full pointer-events-none transition-transform duration-75 shadow ${
              isPlaying ? 'scale-110' : 'scale-95 group-hover:scale-110'
            } ${isMine ? 'bg-indigo-400' : 'bg-white'}`}
          />
        </div>

        {/* Bottom Row: Neatly Aligned Duration (Left) & Timestamp + Read Receipt (Right) */}
        <div
          className={`flex items-center justify-between text-[10px] leading-none ${
            isMine ? 'text-zinc-400' : 'text-white/80'
          }`}
        >
          <span className="font-mono font-medium tabular-nums">
            {displayedTimer}
          </span>

          {timestamp && (
            <div className="flex items-center gap-1">
              <span>{timestamp}</span>
              {isMine && (
                <span className="flex items-center" title={isRead ? 'تمت القراءة' : 'تم الإرسال'}>
                  {isRead ? (
                    <CheckCheck className="w-3 h-3 text-cyan-300" />
                  ) : (
                    <Check className="w-3 h-3 text-zinc-400" />
                  )}
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
