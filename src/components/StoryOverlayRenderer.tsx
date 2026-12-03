import React from 'react';
import { Clock } from 'lucide-react';
import { StoryOverlayItem, getStoryFontClass } from '../utils/storyEdits';
import { getAvatarOrDefault, DEFAULT_USER_AVATAR_SVG } from '../lib/normalize';

interface StoryOverlayContentProps {
  item: StoryOverlayItem;
  interactive?: boolean;
  onMentionClick?: (userId: string, username: string) => void;
}

/**
 * Pure visual rendering of a single Story overlay (Text, Sticker, or @Mention).
 * Shared between the Story Editor and Story Viewers so published stories match 1:1.
 */
export const StoryOverlayContent: React.FC<StoryOverlayContentProps> = ({
  item,
  interactive = false,
  onMentionClick,
}) => {
  if (item.type === 'text') {
    const fontClass = getStoryFontClass(item.fontStyle);
    const fontSize = item.fontSize || 28;
    const rawColor = item.color || '#FFFFFF';
    const bgStyle = item.bgStyle || 'none';

    let bgClass = '';
    let resolvedColor = rawColor;
    let textShadow: string | undefined = '0 2px 10px rgba(0, 0, 0, 0.78)';

    if (bgStyle === 'dark') {
      bgClass = 'bg-black/55 backdrop-blur-md border border-white/15 px-4 py-2 rounded-2xl shadow-xl';
      textShadow = '0 1px 4px rgba(0,0,0,0.45)';
    } else if (bgStyle === 'white') {
      bgClass = 'bg-white/95 px-4 py-2 rounded-2xl shadow-xl';
      resolvedColor = rawColor.toUpperCase() === '#FFFFFF' ? '#111111' : rawColor;
      textShadow = undefined;
    }

    return (
      <div
        dir="auto"
        style={{
          color: resolvedColor,
          fontSize: `${fontSize}px`,
          lineHeight: 1.25,
          textShadow,
        }}
        className={`text-center break-words max-w-[82vw] sm:max-w-[340px] whitespace-pre-wrap select-none ${fontClass} ${bgClass}`}
      >
        {item.text}
      </div>
    );
  }

  if (item.type === 'sticker') {
    if (item.stickerKind === 'time') {
      return (
        <div
          dir="rtl"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-black/45 backdrop-blur-xl border border-white/25 text-white shadow-[0_8px_24px_rgba(0,0,0,0.45)] select-none"
        >
          <Clock className="w-4 h-4 text-sky-300 shrink-0" />
          <span className="font-mono tabular-nums font-bold text-base tracking-wide whitespace-nowrap">
            {item.sticker}
          </span>
        </div>
      );
    }

    if (item.stickerKind === 'mood') {
      return (
        <div
          dir="rtl"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-white/15 backdrop-blur-xl border border-white/30 text-white font-bold text-sm shadow-[0_8px_24px_rgba(0,0,0,0.4)] select-none whitespace-nowrap"
        >
          <span>{item.sticker}</span>
        </div>
      );
    }

    return (
      <div className="text-5xl leading-none drop-shadow-[0_6px_16px_rgba(0,0,0,0.55)] select-none">
        {item.sticker}
      </div>
    );
  }

  if (item.type === 'mention') {
    const cleanUsername = String(item.mentionedUsername || '').replace(/^@+/, '');
    const handleTap = (e: React.MouseEvent) => {
      if (!interactive || !onMentionClick) return;
      e.stopPropagation();
      if (item.mentionedUserId) {
        onMentionClick(item.mentionedUserId, cleanUsername);
      }
    };

    const innerContent = (
      <span
        dir="ltr"
        className="inline-flex items-center gap-2 ps-1.5 pe-3.5 py-1.5 rounded-full bg-black/45 backdrop-blur-xl border border-white/30 text-white shadow-[0_8px_24px_rgba(0,0,0,0.45)] select-none whitespace-nowrap"
      >
        {item.mentionedAvatar ? (
          <img
            src={getAvatarOrDefault(item.mentionedAvatar)}
            onError={(e) => {
              e.currentTarget.onerror = null;
              e.currentTarget.src = DEFAULT_USER_AVATAR_SVG;
            }}
            alt={cleanUsername}
            referrerPolicy="no-referrer"
            className="w-6 h-6 rounded-full object-cover border border-white/40 shrink-0"
          />
        ) : (
          <span className="w-6 h-6 rounded-full bg-white/20 flex items-center justify-center text-xs font-bold text-white shrink-0">
            @
          </span>
        )}
        <span className="text-sm font-bold tracking-tight">@{cleanUsername}</span>
      </span>
    );

    if (interactive && onMentionClick && item.mentionedUserId) {
      return (
        <button
          type="button"
          onClick={handleTap}
          className="cursor-pointer active:scale-95 transition-transform focus:outline-none"
          title={`عرض ملف @${cleanUsername}`}
        >
          {innerContent}
        </button>
      );
    }

    return innerContent;
  }

  return null;
};

interface StoryViewerOverlaysProps {
  overlays: StoryOverlayItem[];
  onMentionClick?: (userId: string, username: string) => void;
}

/**
 * Renders persisted story overlays inside Story Viewers (Feed inline viewer & StoryViewerModal).
 * Placed above navigation tap zones so @mention pills are genuinely clickable.
 */
export const StoryViewerOverlays: React.FC<StoryViewerOverlaysProps> = ({
  overlays,
  onMentionClick,
}) => {
  if (!Array.isArray(overlays) || overlays.length === 0) return null;

  return (
    <div className="absolute inset-0 z-20 pointer-events-none overflow-hidden">
      {overlays.map((item) => {
        const isClickableMention = item.type === 'mention' && Boolean(item.mentionedUserId && onMentionClick);
        return (
          <div
            key={item.id}
            style={{
              position: 'absolute',
              left: `${item.x}%`,
              top: `${item.y}%`,
              transform: `translate(-50%, -50%) scale(${item.scale || 1})`,
            }}
            className={isClickableMention ? 'pointer-events-auto z-30' : 'pointer-events-none z-20'}
          >
            <StoryOverlayContent
              item={item}
              interactive={isClickableMention}
              onMentionClick={onMentionClick}
            />
          </div>
        );
      })}
    </div>
  );
};

export default StoryViewerOverlays;
