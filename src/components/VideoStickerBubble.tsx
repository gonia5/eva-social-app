import React, { useRef, useEffect } from 'react';
import { triggerCashBurst, fadeoutCashBurst } from './CashBurstOverlay';

interface VideoStickerBubbleProps {
  videoUrl: string;
  messageId?: string;
  createdAt?: string;
  isMine?: boolean;
  onReplayEffect?: () => void;
}

// Session-level tracker so each sticker message auto-plays strictly ONCE on send/receive
const playedStickerIds = new Set<string>();

export const VideoStickerBubble: React.FC<VideoStickerBubbleProps> = React.memo(({
  videoUrl,
  messageId,
  createdAt,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  // Exact frame-accurate trigger refs per playback cycle
  const wave1TriggeredRef = useRef<boolean>(false);
  const wave2TriggeredRef = useRef<boolean>(false);

  // Extract clean video URL without hash fragments
  const cleanVideoUrl = videoUrl ? videoUrl.split('#')[0] : '';

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !cleanVideoUrl) return;

    // Check if message is newly sent or received within the last 15 seconds
    const msgTime = createdAt ? new Date(createdAt).getTime() : 0;
    const isRecent = msgTime > 0 && Date.now() - msgTime < 15000;
    const isOptimistic = messageId ? messageId.startsWith('temp-') : false;

    // Auto-play with sound ONCE for new stickers only; older history stickers remain paused
    if (messageId && !playedStickerIds.has(messageId)) {
      const msgTime = createdAt ? new Date(createdAt).getTime() : Date.now();
      const isRecent = isNaN(msgTime) || Math.abs(Date.now() - msgTime) < 120000;

      if (isRecent || isOptimistic) {
        playedStickerIds.add(messageId);

        video.muted = false;
        video.currentTime = 0;
        wave1TriggeredRef.current = false;
        wave2TriggeredRef.current = false;

        const playPromise = video.play();
        if (playPromise !== undefined) {
          playPromise.catch(() => {
            // Browser autoplay restriction fallback: play muted first, unmuting on tap
            video.muted = true;
            void video.play();
          });
        }
      }
    }
  }, [cleanVideoUrl, messageId, createdAt]);

  // Frame-accurate video synchronization via onTimeUpdate
  const handleTimeUpdate = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const time = e.currentTarget.currentTime;

    // Reset cycle refs if video rewinds or starts near 0
    if (time < 0.3) {
      wave1TriggeredRef.current = false;
      wave2TriggeredRef.current = false;
      return;
    }

    // Wave 1 (First Throw at 1.45s): 10 stylized mini banknotes burst
    if (time >= 1.45 && !wave1TriggeredRef.current) {
      wave1TriggeredRef.current = true;
      triggerCashBurst(1);
    }

    // Wave 2 (Main Forceful Throw at 2.75s): 16 mini banknotes + 12 golden sparkles burst
    if (time >= 2.75 && !wave2TriggeredRef.current) {
      wave2TriggeredRef.current = true;
      triggerCashBurst(2);
    }
  };

  const handlePlay = () => {
    const video = videoRef.current;
    if (!video) return;

    if (video.currentTime < 0.3) {
      wave1TriggeredRef.current = false;
      wave2TriggeredRef.current = false;
    }
  };

  // Replay only when tapped by the user
  const handleTap = (e: React.MouseEvent | React.TouchEvent) => {
    e.stopPropagation();
    const video = videoRef.current;
    if (!video) return;

    // Reset playback and trigger flags so onTimeUpdate fires waves 1 and 2 at exact action timestamps
    wave1TriggeredRef.current = false;
    wave2TriggeredRef.current = false;
    video.muted = false;
    video.currentTime = 0;

    const playPromise = video.play();
    if (playPromise !== undefined) {
      playPromise.catch(() => {});
    }
  };

  const handleEnded = () => {
    const video = videoRef.current;
    if (!video) return;
    // Stay paused at ended frame, do NOT repeat automatically
    video.pause();
    // Smoothly fade out any remaining particles within 600ms
    fadeoutCashBurst();
  };

  return (
    <div
      onClick={handleTap}
      className="w-36 h-36 rounded-2xl overflow-hidden relative shadow-md cursor-pointer select-none bg-black/40 active:scale-95 transition-transform duration-150"
      title="اضغط لإعادة التشغيل 💸"
    >
      <video
        ref={videoRef}
        src={cleanVideoUrl}
        playsInline
        autoPlay={false}
        loop={false}
        muted={false}
        preload="metadata"
        onPlay={handlePlay}
        onTimeUpdate={handleTimeUpdate}
        onEnded={handleEnded}
        onClick={handleTap}
        className="w-full h-full object-cover rounded-2xl cursor-pointer"
      />
    </div>
  );
});

VideoStickerBubble.displayName = 'VideoStickerBubble';
