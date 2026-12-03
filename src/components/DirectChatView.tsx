import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { useEva } from '../context/EvaContext';
import { useAppSync } from '../context/AppSyncContext';
import { useEvaProfile } from '../context/EvaProfileContext';
import { useWatchParty, WatchPartyPartnerInfo } from '../context/WatchPartyContext';
import { EvaChatMessage, EvaUser } from '../types';
import { UserAvatar } from './UserAvatar';
import { BishotIcon } from './BishotIcon';
import { LevelBadge } from './LevelBadge';
import { UsernameHandle } from './UsernameHandle';
import { getUserDisplayName } from '../lib/usernameUtils';
import { getSupabaseClient, isValidUuid, saveAllLocalData, supabase as defaultSupabase } from '../lib/supabase';
import { normalizeMessage, normalizeUser, getAvatarOrDefault, DEFAULT_USER_AVATAR_SVG } from '../lib/normalize';
import {
  getStoryRingClass,
  STORY_RING_CUTOUT_CLASS,
  isStoryViewedLocal,
  useViewedStorySync,
} from '../lib/storyRing';
import { safeId, safeMediaUrl } from '../lib/urlUtils';
import {
  isNotificationPayload,
  parseSharedMedia,
  cleanCorruptedChatStorage,
  RUN_AI_REPLY_PREFIX,
  isRunAiReply,
  stripRunAiReplyPrefix,
  hasRunMention,
  parseGroupSystemEvent,
} from '../lib/chatUtils';
import { uploadImageToCloudinary, uploadVideoToCloudinary, ensureCloudinaryUrl, stripBase64Url } from '../services/cloudinaryService';
import { moderateMediaBeforeUpload, MEDIA_MODERATION_CHECKING_LABEL } from '../lib/mediaModeration';
import { InlineModerationChecking } from './InlineModerationAlert';
import { BishoCamera, consumeAutoOpenCameraForChat } from './BishoCamera';
import {
  executeWithGeminiFailover,
  GeminiFailoverMessage,
} from '../services/geminiFailoverService';
import {
  fetchPaginatedDirectMessages,
  CHAT_PAGE_SIZE,
  MAX_MEMORY_MESSAGES_PER_CHAT,
} from '../services/evaConversationService';
import {
  loadSavedGroupChats,
  groupRecordToChatEntity,
  saveGroupChatRecord,
  MAX_GROUP_MEMBERS,
} from './CreateGroupModal';
import { GroupSettingsModal, GroupParticipantItem } from './GroupSettingsModal';
import { useCall } from '../context/CallContext';
import {
  isProfanityError,
  containsProfanity,
} from '../lib/profanityFilter';
import { BlockedMessageBubble } from './BlockedMessageBubble';
import { SafetyWarningBanner } from './SafetyWarningBanner';
import { isStrictMessageOwner, permanentlyDeleteMessage } from '../lib/permanentDelete';
import {
  ShieldAlert,
  UserPlus,
  ArrowRight,
  ArrowUp,
  MoreVertical,
  Phone,
  User,
  Bell,
  BellOff,
  Ban,
  Camera,
  Image as ImageIcon,
  Mic,
  CornerUpLeft,
  Copy,
  Edit3,
  Trash2,
  X,
  Play,
  Film,
  Check,
  CheckCheck,
  Heart,
  Sticker,
  Loader2,
  Sparkles,
  Tv,
} from 'lucide-react';
import {
  getOpenMojiStickerUrl,
  getOpenMojiSvgUrl,
  handleOpenMojiImageError,
} from '../data/openMojiStickers';
import { VoiceNotePlayer, formatRecordingTimer } from './VoiceNotePlayer';
import { CashBurstOverlay } from './CashBurstOverlay';
import { VideoStickerBubble } from './VideoStickerBubble';
import { ChatStickerSheet } from './ChatStickerSheet';
import { GroupAvatar } from './GroupAvatar';
import {
  WatchPendingInvite,
  WatchTogetherJoinBanner,
} from './WatchTogetherCinema';
import {
  WATCH_PARTY_AUTO_JOIN_EVENT,
  consumeAutoJoinWatchPartyForChat,
} from '../services/watchPartyService';

export interface SoundStickerItem {
  id: string;
  url: string;
  title: string;
}

export const DEFAULT_SOUND_STICKERS: SoundStickerItem[] = [
  {
    id: 'starter-1',
    url: 'https://assets.mixkit.co/videos/preview/mixkit-falling-dollar-bills-animation-43314-large.mp4#sticker_money',
    title: 'أمطار الدولارات 💸',
  },
  {
    id: 'starter-2',
    url: 'https://assets.mixkit.co/videos/preview/mixkit-hands-counting-a-stack-of-us-dollars-40810-large.mp4#sticker_money',
    title: 'عد رزم الفلوس 💰',
  },
  {
    id: 'starter-3',
    url: 'https://assets.mixkit.co/videos/preview/mixkit-counting-hundred-dollar-bills-41122-large.mp4#sticker_money',
    title: 'كاش وملايين 💵',
  },
  {
    id: 'starter-4',
    url: 'https://assets.mixkit.co/videos/preview/mixkit-flying-cash-in-a-green-background-30048-large.mp4#sticker_money',
    title: 'طيران النقود 🦅',
  },
  {
    id: 'starter-5',
    url: 'https://assets.mixkit.co/videos/preview/mixkit-money-falling-from-the-sky-40812-large.mp4#sticker_money',
    title: 'مطرة فلوس من السما 🌧️',
  },
];

export interface DirectChatViewProps {
  onBack?: () => void;
}

interface SharedMediaCardProps {
  type: 'post' | 'reel';
  id: string;
  originalText?: string;
  onNavigate: () => void;
}

interface FallbackSharedMediaRecord {
  videoUrl?: string;
  thumbnailUrl?: string;
  mediaUrl?: string;
  caption?: string;
  authorId?: string;
  authorName?: string;
  authorAvatar?: string;
}

const sharedMediaFallbackCache = new Map<string, FallbackSharedMediaRecord | null>();

const isLikelyVideoUrl = (url?: string | null): boolean => {
  if (!url) return false;
  return /\.(mp4|webm|mov|m4v|ogv)([?#]|$)/i.test(url) || url.includes('/video/upload/');
};

const withFirstFrameFragment = (url?: string | null): string => {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.includes('#')) return trimmed;
  return `${trimmed}#t=0.1`;
};

const ReelsOverlayIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5 text-white drop-shadow' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <rect x="3" y="3" width="18" height="18" rx="5" />
    <line x1="3" y1="8.5" x2="21" y2="8.5" />
    <line x1="8.5" y1="3" x2="10.5" y2="8.5" />
    <line x1="14.5" y1="3" x2="16.5" y2="8.5" />
    <path d="M10.2 12.1L15.1 14.8L10.2 17.5V12.1Z" fill="currentColor" stroke="none" />
  </svg>
);

const SharedMediaCard: React.FC<SharedMediaCardProps> = React.memo(({
  type,
  id,
  onNavigate,
}) => {
  const { posts, reels, users } = useEva();

  const isReel = type === 'reel';
  const targetReel = isReel ? reels.find((r) => String(r.id) === String(id)) : null;
  const targetPost = !isReel ? posts.find((p) => String(p.id) === String(id)) : null;

  const cacheKey = `${type}:${id}`;
  const [fallbackRecord, setFallbackRecord] = useState<FallbackSharedMediaRecord | null>(
    () => sharedMediaFallbackCache.get(cacheKey) ?? null
  );

  // If the shared reel/post is not in the initial context slice (e.g. older than latest 20), fetch it once
  useEffect(() => {
    if ((isReel && targetReel) || (!isReel && targetPost)) return;
    if (sharedMediaFallbackCache.has(cacheKey)) {
      setFallbackRecord(sharedMediaFallbackCache.get(cacheKey) ?? null);
      return;
    }

    let cancelled = false;
    const client = getSupabaseClient() || defaultSupabase;
    if (!client || !id) return;

    const fetchTarget = async () => {
      try {
        const table = isReel ? 'eva_reels' : 'eva_posts';
        const { data } = await client
          .from(table)
          .select('*')
          .eq('id', id)
          .maybeSingle();

        if (cancelled) return;
        if (!data) {
          sharedMediaFallbackCache.set(cacheKey, null);
          return;
        }

        const record: FallbackSharedMediaRecord = {
          videoUrl: data.video_url || data.videoUrl || undefined,
          thumbnailUrl:
            data.thumbnail_url ||
            data.thumbnailUrl ||
            data.poster_url ||
            data.cover_url ||
            undefined,
          mediaUrl: data.media_url || data.mediaUrl || data.image_url || undefined,
          caption: data.caption || data.content || undefined,
          authorId: data.author_id || data.user_id || undefined,
          authorName: data.username || data.author_name || undefined,
          authorAvatar: data.user_avatar || data.avatar_url || data.author_avatar || undefined,
        };

        sharedMediaFallbackCache.set(cacheKey, record);
        setFallbackRecord(record);
      } catch {
        // Ignore network fetch errors; card stays cleanly styled
      }
    };

    void fetchTarget();
    return () => {
      cancelled = true;
    };
  }, [cacheKey, id, isReel, targetPost, targetReel]);

  const resolvedAuthorId = isReel
    ? targetReel?.authorId || targetReel?.user_id || fallbackRecord?.authorId
    : targetPost?.authorId || fallbackRecord?.authorId;

  const author = isReel
    ? targetReel?.author || users.find((u) => String(u.id) === String(resolvedAuthorId))
    : targetPost?.author || users.find((u) => String(u.id) === String(resolvedAuthorId));

  const authorName =
    author?.username ||
    targetReel?.user?.username ||
    fallbackRecord?.authorName ||
    'مستخدم вιѕнσ';
  const authorAvatar =
    author?.avatar ||
    targetReel?.user?.avatar ||
    targetReel?.user?.avatar_url ||
    fallbackRecord?.authorAvatar;
  const authorLevel = author?.level;

  const caption = isReel
    ? targetReel?.caption || fallbackRecord?.caption
    : targetPost?.content || fallbackRecord?.caption;

  // Modern Sleek вιѕнσ Shared Reel Card (4:5 preview, zero heavy bulky borders)
  if (isReel) {
    const rawVideoUrl =
      targetReel?.videoUrl ||
      targetReel?.video_url ||
      fallbackRecord?.videoUrl ||
      '';
    const rawThumbUrl =
      targetReel?.thumbnailUrl ||
      (targetReel as any)?.thumbnail_url ||
      fallbackRecord?.thumbnailUrl ||
      '';

    const videoUrl = safeMediaUrl(rawVideoUrl);
    const posterUrl =
      rawThumbUrl && !isLikelyVideoUrl(rawThumbUrl) ? safeMediaUrl(rawThumbUrl) : '';

    return (
      <div
        onClick={(e) => {
          e.stopPropagation();
          onNavigate();
        }}
        className="w-[260px] sm:w-[275px] max-w-[275px] rounded-[24px] overflow-hidden bg-[#F4F4F8] dark:bg-white/[0.03] border border-zinc-200/80 dark:border-white/[0.07] shadow-md dark:shadow-xl hover:bg-zinc-200/60 dark:hover:bg-white/[0.05] transition-all group cursor-pointer text-start select-none active:scale-[0.98] flex flex-col"
      >
        {/* 4:5 Media Preview with Crisp Author Overlay + Central Play Button */}
        <div className="relative w-full aspect-[4/5] bg-black overflow-hidden">
          {videoUrl ? (
            <video
              src={withFirstFrameFragment(videoUrl)}
              poster={posterUrl || undefined}
              preload="metadata"
              muted
              playsInline
              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300 pointer-events-none"
            />
          ) : posterUrl ? (
            <img
              src={posterUrl}
              alt={`Bishot بواسطة ${authorName}`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300 pointer-events-none"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-[#7C3AED]/15 via-[#0a0a0f] to-[#C026D3]/15" />
          )}

          {/* Header Overlay: Author Avatar + Display Name + вιѕнσ Badge */}
          <div className="absolute inset-x-0 top-0 z-10 px-3.5 pt-3 pb-7 bg-gradient-to-b from-black/75 via-black/30 to-transparent flex items-center justify-between gap-2 pointer-events-none">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <div className="w-7 h-7 rounded-full overflow-hidden bg-zinc-900 shrink-0 ring-1 ring-white/25 shadow-sm">
                {authorAvatar ? (
                  <img
                    src={authorAvatar}
                    alt={authorName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-[11px] font-bold text-white bg-gradient-to-tr from-[#7C3AED] to-[#C026D3]">
                    {authorName.slice(0, 1).toUpperCase()}
                  </div>
                )}
              </div>
              <span className="text-[13px] font-semibold text-white tracking-tight truncate drop-shadow">
                {authorName}
              </span>
            </div>

            <span
              dir="ltr"
              className="inline-flex items-baseline px-2 py-0.5 rounded-full bg-black/45 backdrop-blur-md border border-white/10 text-[10.5px] font-semibold tracking-[0.1em] shrink-0"
            >
              <span className="text-white/95">вιѕн</span>
              <span className="bg-gradient-to-tr from-[#7C3AED] via-[#C026D3] to-[#F472B6] bg-clip-text text-transparent drop-shadow-[0_0_6px_rgba(232,121,249,0.75)]">
                σ
              </span>
            </span>
          </div>

          {/* Central Translucent Play Overlay Button */}
          <div className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none">
            <div className="w-12 h-12 rounded-full bg-black/45 backdrop-blur-md border border-white/20 flex items-center justify-center shadow-[0_6px_24px_rgba(0,0,0,0.45)] group-hover:scale-110 transition-transform">
              <Play className="w-5 h-5 fill-white text-white translate-x-[1px]" />
            </div>
          </div>
        </div>

        {/* Sleek Footer */}
        <div className="text-[12.5px] text-zinc-700 dark:text-zinc-300 px-3.5 py-3 border-t border-zinc-200/70 dark:border-white/[0.04] flex items-center justify-between gap-2">
          <p className="truncate font-medium">
            {caption ? caption : `مقطع Bishot بواسطة ${authorName}`}
          </p>
          <BishotIcon active className="w-4 h-4 text-fuchsia-600 dark:text-fuchsia-400/85 shrink-0" />
        </div>
      </div>
    );
  }

  // Modern Sleek вιѕнσ Shared Post Card
  const postMediaUrl = safeMediaUrl(targetPost?.mediaUrl || fallbackRecord?.mediaUrl || '');
  const isPostVideo = isLikelyVideoUrl(postMediaUrl);

  return (
    <div
      onClick={(e) => {
        e.stopPropagation();
        onNavigate();
      }}
      className="w-[260px] sm:w-[275px] max-w-[275px] rounded-[24px] overflow-hidden bg-[#F4F4F8] dark:bg-white/[0.03] border border-zinc-200/80 dark:border-white/[0.07] shadow-md dark:shadow-xl hover:bg-zinc-200/60 dark:hover:bg-white/[0.05] transition-all group cursor-pointer text-start select-none active:scale-[0.98] flex flex-col"
    >
      {/* 4:5 Media Preview with Crisp Author Overlay */}
      <div className="relative w-full aspect-[4/5] bg-black overflow-hidden flex items-center justify-center">
        {postMediaUrl ? (
          isPostVideo ? (
            <video
              src={withFirstFrameFragment(postMediaUrl)}
              preload="metadata"
              muted
              playsInline
              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300 pointer-events-none"
            />
          ) : (
            <img
              src={postMediaUrl}
              alt="معاينة المنشور"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
            />
          )
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-[#7C3AED]/15 via-[#0a0a0f] to-[#C026D3]/15 flex items-center justify-center">
            <ImageIcon className="w-8 h-8 text-zinc-600" />
          </div>
        )}

        {/* Header Overlay */}
        <div className="absolute inset-x-0 top-0 z-10 px-3.5 pt-3 pb-7 bg-gradient-to-b from-black/75 via-black/30 to-transparent flex items-center justify-between gap-2 pointer-events-none">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <div className="w-7 h-7 rounded-full overflow-hidden bg-zinc-900 shrink-0 ring-1 ring-white/25 shadow-sm">
              {authorAvatar ? (
                <img
                  src={authorAvatar}
                  alt={authorName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-[11px] font-bold text-white bg-gradient-to-tr from-[#7C3AED] to-[#C026D3]">
                  {authorName.slice(0, 1).toUpperCase()}
                </div>
              )}
            </div>
            <span className="text-[13px] font-semibold text-white tracking-tight truncate drop-shadow">
              {authorName}
            </span>
            {(authorLevel !== undefined || author) && (
              <LevelBadge
                user={author || { username: authorName }}
                level={authorLevel}
                size="sm"
              />
            )}
          </div>

          <span
            dir="ltr"
            className="inline-flex items-baseline px-2 py-0.5 rounded-full bg-black/45 backdrop-blur-md border border-white/10 text-[10.5px] font-semibold tracking-[0.1em] shrink-0"
          >
            <span className="text-white/95">вιѕн</span>
            <span className="bg-gradient-to-tr from-[#7C3AED] via-[#C026D3] to-[#F472B6] bg-clip-text text-transparent drop-shadow-[0_0_6px_rgba(232,121,249,0.75)]">
              σ
            </span>
          </span>
        </div>

        {/* Central Play Overlay when Post is Video */}
        {isPostVideo && (
          <div className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none">
            <div className="w-12 h-12 rounded-full bg-black/45 backdrop-blur-md border border-white/20 flex items-center justify-center shadow-[0_6px_24px_rgba(0,0,0,0.45)] group-hover:scale-110 transition-transform">
              <Play className="w-5 h-5 fill-white text-white translate-x-[1px]" />
            </div>
          </div>
        )}
      </div>

      {/* Sleek Footer */}
      <div className="text-[12.5px] text-zinc-700 dark:text-zinc-300 px-3.5 py-3 border-t border-zinc-200/70 dark:border-white/[0.04]">
        {caption ? (
          <p className="line-clamp-2 leading-relaxed">
            <span className="font-semibold text-[#09090B] dark:text-white me-1.5">{authorName}</span>
            {caption}
          </p>
        ) : (
          <p className="truncate font-medium text-zinc-700 dark:text-zinc-300">
            منشور بواسطة {authorName}
          </p>
        )}
      </div>
    </div>
  );
});

const splitMediaAndCaption = (rawText?: string, explicitMediaUrl?: string): { url: string; caption: string } => {
  const txt = String(rawText || '').trim();
  const explicit = String(explicitMediaUrl || '').trim();
  if (!txt) return { url: explicit, caption: '' };
  const lines = txt.split('\n');
  const firstLine = (lines[0] || '').trim();
  const rest = lines.slice(1).join('\n').trim();
  if (
    firstLine.startsWith('http://') ||
    firstLine.startsWith('https://') ||
    firstLine.startsWith('data:image/') ||
    firstLine.startsWith('data:video/') ||
    firstLine.startsWith('blob:')
  ) {
    return { url: explicit || firstLine, caption: rest };
  }
  return { url: explicit || txt, caption: explicit && txt !== explicit ? txt : '' };
};

const isChatVideoUrl = (candidateRaw: string, msgType?: string): boolean => {
  const candidate = String(candidateRaw || '').split('\n')[0].trim();
  if (!candidate) return false;
  if (candidate.includes('/storage/v1/object/public/voices/')) return false;
  if (msgType === 'video') return true;
  return (
    candidate.includes('#bisho_video') ||
    candidate.includes('bisho_cam_video_') ||
    candidate.includes('/video/upload/') ||
    /\.(mp4|mov|m4v)(\?|#|$)/i.test(candidate)
  );
};

const isAudioMessage = (msg: EvaChatMessage) => {
  if (!msg) return false;
  if (msg.messageType === 'video' || msg.message_type === 'video') return false;
  if (msg.messageType === 'audio' || msg.message_type === 'audio') return true;
  const candidate = String(msg.mediaUrl || msg.media_url || msg.text || '').split('\n')[0].trim();
  if (!candidate) return false;
  if (isChatVideoUrl(candidate, msg.messageType || msg.message_type)) return false;
  return (
    candidate.includes('/storage/v1/object/public/voices/') ||
    /\.(webm|mp3|wav|ogg|m4a)([?#]|$)/i.test(candidate)
  );
};

const getAudioMessageUrl = (msg: EvaChatMessage): string => {
  const candidate = String(msg.mediaUrl || msg.media_url || msg.text || '').split('\n')[0].trim();
  if (candidate.startsWith('http') || candidate.startsWith('blob:') || candidate.startsWith('data:audio/')) {
    return candidate;
  }
  const match = candidate.match(/https?:\/\/[^\s]+/);
  return match ? match[0] : candidate;
};

const isImageMessage = (txt: string) => {
  if (!txt) return false;
  const firstLine = txt.split('\n')[0].trim();
  if (
    firstLine.includes('/storage/v1/object/public/voices/') ||
    isChatVideoUrl(firstLine) ||
    /\.(webm|mp3|wav|ogg|m4a)([?#]|$)/i.test(firstLine)
  ) {
    return false;
  }
  return (
    firstLine.startsWith('data:image/') ||
    firstLine.startsWith('blob:') ||
    firstLine.includes('supabase.co/storage/v1/object/public/chat_images') ||
    firstLine.includes('/storage/v1/object/public/chat_images') ||
    firstLine.includes('/storage/v1/object/public/chat_media') ||
    firstLine.includes('bisho_cam_photo_') ||
    firstLine.includes('cloudinary.com') ||
    firstLine.includes('openmoji') ||
    firstLine.includes('/color/618x618/') ||
    firstLine.includes('/color/svg/') ||
    /\.(jpeg|jpg|gif|png|webp|svg)($|\?)/i.test(firstLine)
  );
};

const getMessageImageUrl = (txt: string) => {
  if (!txt) return '';
  const firstLine = txt.split('\n')[0].trim();
  if (firstLine.includes('openmoji') && firstLine.includes('/color/png/')) {
    const code = firstLine.split('/').pop()?.replace('.png', '').toUpperCase() || '';
    return getOpenMojiStickerUrl(code);
  }
  if (firstLine.startsWith('data:image/') || firstLine.startsWith('blob:') || firstLine.startsWith('http')) {
    return firstLine;
  }
  const match = firstLine.match(/https?:\/\/[^\s]+/);
  return match ? match[0] : firstLine;
};

const getMsgDateObj = (m: any) => {
  const raw = m?.createdAt || m?.created_at;
  if (!raw) return null;
  const d = new Date(raw);
  return isNaN(d.getTime()) ? null : d;
};

const getDayKey = (d: Date | null) =>
  d ? `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}` : '';

const formatDateDividerLabel = (d: Date | null): string => {
  if (!d) return 'اليوم';
  const now = new Date();
  const todayKey = getDayKey(now);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const yesterdayKey = getDayKey(yesterday);
  const key = getDayKey(d);

  if (key === todayKey) return 'اليوم';
  if (key === yesterdayKey) return 'أمس';
  return d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' });
};

interface DirectChatMessageItemProps {
  msg: EvaChatMessage;
  isMine: boolean;
  isGroup: boolean;
  isFirstInGroup: boolean;
  isLastInGroup: boolean;
  isGroupedWithPrev: boolean;
  prevHasHeartReaction: boolean;
  isLastSentMessage: boolean;
  isTimestampExpanded: boolean;
  showDateDivider: boolean;
  dateDividerLabel: string;
  senderName: string;
  senderAvatar: string;
  partnerUsername: string;
  partnerAvatar: string;
  evaAvatar: string;
  hasHeartReaction: boolean;
  isHeartPopping: boolean;
  onDoubleTap: (msg: EvaChatMessage, e: React.MouseEvent) => void;
  onContextMenu: (msg: EvaChatMessage) => void;
  onOpenStory: (msg: EvaChatMessage, isMine: boolean, storyMediaUrl: string) => void;
  onNavigateSharedMedia: (type: 'post' | 'reel', id: string) => void;
  onViewFullImage: (url: string) => void;
  onOpenSenderProfile?: (senderId: string) => void;
}

const getGroupedBubbleRadiusClass = (
  isMine: boolean,
  isFirstInGroup: boolean,
  isLastInGroup: boolean
): string => {
  if (isFirstInGroup && isLastInGroup) {
    return 'rounded-[22px]';
  }
  if (isMine) {
    if (isFirstInGroup && !isLastInGroup) return 'rounded-[22px] rounded-ee-[6px]';
    if (!isFirstInGroup && !isLastInGroup) return 'rounded-[22px] rounded-se-[6px] rounded-ee-[6px]';
    return 'rounded-[22px] rounded-se-[6px]';
  }
  if (isFirstInGroup && !isLastInGroup) return 'rounded-[22px] rounded-es-[6px]';
  if (!isFirstInGroup && !isLastInGroup) return 'rounded-[22px] rounded-ss-[6px] rounded-es-[6px]';
  return 'rounded-[22px] rounded-ss-[6px]';
};

const DirectChatMessageItem = React.memo<DirectChatMessageItemProps>(({
  msg,
  isMine,
  isGroup,
  isFirstInGroup,
  isLastInGroup,
  isGroupedWithPrev,
  prevHasHeartReaction,
  isLastSentMessage,
  isTimestampExpanded,
  showDateDivider,
  dateDividerLabel,
  senderName,
  senderAvatar,
  partnerUsername,
  partnerAvatar,
  evaAvatar,
  hasHeartReaction,
  isHeartPopping,
  onDoubleTap,
  onContextMenu,
  onOpenStory,
  onNavigateSharedMedia,
  onViewFullImage,
  onOpenSenderProfile,
}) => {
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressOriginRef = useRef<{ x: number; y: number } | null>(null);
  const longPressTriggeredRef = useRef(false);

  const cancelLongPress = useCallback(() => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressOriginRef.current = null;
  }, []);

  const handlePointerDownBubble = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const targetEl = e.target as HTMLElement | null;
      if (targetEl?.closest('button, a, video, input, textarea')) return;

      cancelLongPress();
      longPressTriggeredRef.current = false;
      longPressOriginRef.current = { x: e.clientX, y: e.clientY };

      longPressTimerRef.current = setTimeout(() => {
        longPressTimerRef.current = null;
        longPressOriginRef.current = null;
        longPressTriggeredRef.current = true;
        try {
          navigator.vibrate?.(12);
        } catch {}
        onContextMenu(msg);
      }, 450);
    },
    [cancelLongPress, msg, onContextMenu]
  );

  const handlePointerMoveBubble = useCallback(
    (e: React.PointerEvent<HTMLElement>) => {
      const origin = longPressOriginRef.current;
      if (!origin || !longPressTimerRef.current) return;
      const dx = e.clientX - origin.x;
      const dy = e.clientY - origin.y;
      if (Math.hypot(dx, dy) > 10) {
        cancelLongPress();
      }
    },
    [cancelLongPress]
  );

  const handleClickCaptureBubble = useCallback((e: React.MouseEvent<HTMLElement>) => {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      e.preventDefault();
      e.stopPropagation();
    }
  }, []);

  useEffect(() => cancelLongPress, [cancelLongPress]);

  const defaultAvatar = DEFAULT_USER_AVATAR_SVG;
  const rawMessageText = msg.text || (msg as any).content || '';
  const groupSystemEventText = isGroup
    ? parseGroupSystemEvent(rawMessageText, (msg as any).message_type || msg.messageType)
    : null;
  const isRunReply = !groupSystemEventText && isRunAiReply(rawMessageText);
  const runReplyText = isRunReply ? stripRunAiReplyPrefix(rawMessageText) : '';
  const sharedMedia = isRunReply || groupSystemEventText ? null : parseSharedMedia(msg.text);
  const { url: resolvedMediaUrl, caption: mediaCaption } = splitMediaAndCaption(
    rawMessageText,
    msg.mediaUrl || (msg as any).media_url
  );
  const msgUrl = resolvedMediaUrl || msg.mediaUrl || (msg as any).media_url || msg.text || '';
  const isSticker = !isRunReply && !groupSystemEventText && (msgUrl.includes('openmoji') || msgUrl.includes('/color/618x618/'));
  const isMoneyVideoSticker =
    !isRunReply &&
    !groupSystemEventText &&
    (msgUrl.includes('#sticker_money') ||
      msgUrl.includes('sticker_money') ||
      msgUrl.includes('/stickers/money_'));
  const isRegularChatVideo =
    !isRunReply &&
    !groupSystemEventText &&
    !isMoneyVideoSticker &&
    isChatVideoUrl(msgUrl, msg.messageType || (msg as any).message_type);

  const storyMediaUrl = (msg as any).story_media_url || (msg as any).storyMediaUrl;
  const isStoryReply =
    !isRunReply &&
    !groupSystemEventText &&
    (msg.messageType === 'story_reply' ||
      (msg as any).message_type === 'story_reply' ||
      Boolean(storyMediaUrl));

  const msgIsAudio = !isRunReply && !groupSystemEventText && isAudioMessage(msg);
  const formattedTime = msg.createdAt
    ? new Date(msg.createdAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

  if (groupSystemEventText) {
    return (
      <React.Fragment>
        {showDateDivider && (
          <div className="flex justify-center my-4">
            <span className="bg-[#F4F4F8] dark:bg-white/[0.04] text-zinc-600 dark:text-zinc-400 text-[11px] px-3 py-1 rounded-full border border-zinc-200/80 dark:border-white/[0.06] backdrop-blur-md">
              {dateDividerLabel}
            </span>
          </div>
        )}
        <div className="flex justify-center my-3 px-4">
          <span className="bg-[#F4F4F8] dark:bg-white/[0.04] text-zinc-600 dark:text-zinc-400 text-[11px] font-medium px-3.5 py-1 rounded-full border border-zinc-200/80 dark:border-white/[0.06] backdrop-blur-md text-center">
            {groupSystemEventText}
          </span>
        </div>
      </React.Fragment>
    );
  }

  if (isRunReply) {
    return (
      <React.Fragment>
        {showDateDivider && (
          <div className="flex justify-center my-4">
            <span className="bg-[#F4F4F8] dark:bg-white/[0.05] text-zinc-600 dark:text-zinc-400 text-[11px] px-3 py-1 rounded-full border border-zinc-200/80 dark:border-white/[0.05]">
              {dateDividerLabel}
            </span>
          </div>
        )}

        <div className="cv-msg flex w-full justify-start gap-2.5 mt-5 animate-in fade-in slide-in-from-bottom-4 duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]">
          <img
            src={evaAvatar || defaultAvatar}
            alt="رين"
            referrerPolicy="no-referrer"
            onError={(e) => {
              if (e.currentTarget.src !== defaultAvatar) {
                e.currentTarget.src = defaultAvatar;
              }
            }}
            className="w-8 h-8 rounded-full object-cover shrink-0 self-end mb-1 ring-2 ring-violet-500/45 shadow-[0_0_12px_rgba(139,92,246,0.35)]"
          />

          <div
            onClick={(e) => onDoubleTap(msg, e)}
            onClickCapture={handleClickCaptureBubble}
            onPointerDown={handlePointerDownBubble}
            onPointerMove={handlePointerMoveBubble}
            onPointerUp={cancelLongPress}
            onPointerCancel={cancelLongPress}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              cancelLongPress();
              onContextMenu(msg);
            }}
            className="relative cursor-pointer select-none [-webkit-touch-callout:none] transform-gpu transition-all duration-200 bg-violet-50 hover:bg-violet-100/80 dark:bg-violet-950/40 dark:hover:bg-violet-950/55 backdrop-blur-md border border-violet-200 dark:border-violet-500/30 rounded-[22px] rounded-bl-sm px-4 py-3 text-[#09090B] dark:text-violet-50 text-[15px] leading-relaxed max-w-[80%] shadow-sm dark:shadow-[0_6px_24px_rgba(139,92,246,0.18)]"
          >
            {isHeartPopping && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-30">
                <span className="text-4xl animate-ping drop-shadow-[0_0_20px_rgba(244,63,94,0.9)]">
                  ❤️
                </span>
              </div>
            )}

            <div className="flex items-center gap-1.5 mb-1.5">
              <Sparkles className="w-3.5 h-3.5 text-violet-600 dark:text-violet-300 shrink-0" />
              <span className="text-[12px] font-bold text-violet-900 dark:text-violet-100 leading-none">رين</span>
              <span
                dir="ltr"
                className="inline-block font-sans font-semibold tracking-tight text-[10.5px] leading-none px-1.5 py-0.5 rounded-md bg-violet-100 text-violet-700 border border-violet-200 dark:bg-violet-500/20 dark:text-violet-200 dark:border-violet-400/30"
              >
                @run
              </span>
            </div>

            <p className="whitespace-pre-line text-[15px] leading-relaxed break-words text-[#09090B] dark:text-violet-50">
              {runReplyText}
            </p>

            <div className="flex items-center justify-start gap-1 mt-1.5 text-[10px] text-violet-600/80 dark:text-violet-300/75 select-none">
              <span>{formattedTime}</span>
            </div>

            {hasHeartReaction && (
              <div
                onClick={(e) => {
                  e.stopPropagation();
                  onDoubleTap(msg, e);
                }}
                className="absolute -bottom-2.5 end-3 px-1.5 py-0.5 rounded-full bg-white dark:bg-[#18181B] border border-violet-200 dark:border-violet-500/30 text-xs shadow-lg flex items-center gap-0.5 cursor-pointer hover:scale-110 active:scale-95 transition-transform z-20"
                title="انقر لإزالة التفاعل"
              >
                <span className="text-red-500 text-[12px] leading-none">❤️</span>
              </div>
            )}
          </div>
        </div>
      </React.Fragment>
    );
  }

  const bubbleRadiusClass = getGroupedBubbleRadiusClass(isMine, isFirstInGroup, isLastInGroup);
  const rowSpacingClass = isGroupedWithPrev
    ? prevHasHeartReaction
      ? 'mt-3'
      : 'mt-[2px]'
    : 'mt-3';
  const sentBubbleTone = 'bg-gradient-to-br from-[#7C3AED] to-[#A855F7] text-white';
  const receivedBubbleTone = 'bg-[#EFEFF4] text-[#09090B] dark:bg-[#1c1c24] dark:text-zinc-100';
  const isImageMsg = Boolean(msg.mediaUrl || isImageMessage(msg.text));

  return (
    <React.Fragment>
      {showDateDivider && (
        <div className="flex justify-center my-4">
          <span className="bg-[#F4F4F8] dark:bg-white/[0.04] text-zinc-600 dark:text-zinc-400 text-[11px] px-3 py-1 rounded-full border border-zinc-200/80 dark:border-white/[0.06] backdrop-blur-md">
            {dateDividerLabel}
          </span>
        </div>
      )}

      <div
        className={`cv-msg relative flex flex-col w-full ${rowSpacingClass} animate-[bisho-bubble-in_220ms_cubic-bezier(0.34,1.56,0.64,1)_both]`}
      >
        <div className="relative flex items-center w-full">
          {/* Left-edge swipe-to-reveal timestamp (visible when swiping right in RTL) */}
          {formattedTime && (
            <span
              aria-hidden="true"
              style={{ opacity: 'var(--swipe-left-opacity, 0)' }}
              className="swipe-ts-fade absolute left-0 top-1/2 -translate-y-1/2 text-[11px] text-zinc-500 whitespace-nowrap select-none pointer-events-none tabular-nums"
            >
              {formattedTime}
            </span>
          )}

          {/* Right-edge swipe-to-reveal timestamp (visible when swiping left) */}
          {formattedTime && (
            <span
              aria-hidden="true"
              style={{ opacity: 'var(--swipe-right-opacity, 0)' }}
              className="swipe-ts-fade absolute right-0 top-1/2 -translate-y-1/2 text-[11px] text-zinc-500 whitespace-nowrap select-none pointer-events-none tabular-nums"
            >
              {formattedTime}
            </span>
          )}

          {/* Horizontally swipeable row content */}
          <div
            style={{ transform: 'translate3d(var(--swipe-x, 0px), 0, 0)' }}
            className={`group swipe-row-track flex w-full will-change-transform items-center ${
              isMine ? 'justify-end gap-1.5' : 'justify-start gap-2'
            }`}
          >
            {/* Receiver Avatar (w-7 h-7 ONLY on the last message in a consecutive group) */}
            {!isMine &&
              (isLastInGroup ? (
                <img
                  src={
                    isGroup
                      ? senderAvatar || defaultAvatar
                      : getAvatarOrDefault(partnerAvatar, partnerUsername, msg.senderId) || defaultAvatar
                  }
                  alt={isGroup ? senderName : partnerUsername}
                  referrerPolicy="no-referrer"
                  onClick={(e) => {
                    if (isGroup && msg.senderId && onOpenSenderProfile) {
                      e.stopPropagation();
                      onOpenSenderProfile(String(msg.senderId));
                    }
                  }}
                  onError={(e) => {
                    if (e.currentTarget.src !== defaultAvatar) {
                      e.currentTarget.src = defaultAvatar;
                    }
                  }}
                  className={`w-7 h-7 rounded-full object-cover shrink-0 self-end mb-0.5 ring-1 ring-zinc-200 dark:ring-white/10 ${
                    isGroup ? 'cursor-pointer active:scale-90 transition-transform' : ''
                  }`}
                />
              ) : (
                <div className="w-7 h-7 shrink-0 self-end" aria-hidden="true" />
              ))}

            <div className={`flex flex-col max-w-[75%] ${isMine ? 'items-end' : 'items-start'}`}>
              {/* Group chat sender label only above the first message of a received group */}
              {!isMine && isGroup && isFirstInGroup && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (msg.senderId && onOpenSenderProfile) {
                      onOpenSenderProfile(String(msg.senderId));
                    }
                  }}
                  className="text-[11px] font-semibold text-purple-600 dark:text-fuchsia-300/90 mb-1 px-1 truncate max-w-full cursor-pointer hover:underline text-right"
                >
                  {senderName}
                </button>
              )}

              {isStoryReply ? (
                <div className={`flex flex-col gap-1 ${isMine ? 'items-end' : 'items-start'}`}>
                  <span className="text-[11px] text-zinc-400 mb-0.5 select-none font-medium">
                    {isMine ? 'لقد قمت بالرد على قصته' : 'رد على قصتك'}
                  </span>

                  {storyMediaUrl && (
                    <img
                      src={storyMediaUrl}
                      alt="Story"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenStory(msg, isMine, storyMediaUrl);
                      }}
                      className="w-24 h-40 rounded-2xl object-cover shadow-sm mb-0.5 cursor-pointer active:scale-95 transition-transform hover:opacity-90"
                    />
                  )}

                  {msg.text && (
                    <div
                      onClick={(e) => onDoubleTap(msg, e)}
                      onClickCapture={handleClickCaptureBubble}
                      onPointerDown={handlePointerDownBubble}
                      onPointerMove={handlePointerMoveBubble}
                      onPointerUp={cancelLongPress}
                      onPointerCancel={cancelLongPress}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        cancelLongPress();
                        onContextMenu(msg);
                      }}
                      className={`relative w-fit max-w-full cursor-pointer select-none [-webkit-touch-callout:none] transform-gpu transition-transform active:scale-[0.98] px-3.5 py-2 text-[15px] leading-[1.35] break-words ${bubbleRadiusClass} ${
                        isMine ? sentBubbleTone : receivedBubbleTone
                      }`}
                    >
                      {isHeartPopping && (
                        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-30">
                          <div className="relative flex items-center justify-center animate-[bisho-heart-pop_620ms_cubic-bezier(0.34,1.56,0.64,1)_forwards]">
                            <span className="absolute -top-2.5 -right-2.5 text-fuchsia-300 text-xs drop-shadow-[0_0_8px_rgba(244,114,182,0.95)]">✦</span>
                            <span className="absolute -bottom-2 -left-2.5 text-pink-300 text-[10px] drop-shadow-[0_0_8px_rgba(244,114,182,0.95)]">✦</span>
                            <span className="text-4xl drop-shadow-[0_0_20px_rgba(244,114,182,0.95)]">💖</span>
                          </div>
                        </div>
                      )}

                      <p className="whitespace-pre-line text-[15px] leading-[1.35] break-words">
                        {msg.text}
                      </p>

                      {hasHeartReaction && (
                        <div
                          onClick={(e) => {
                            e.stopPropagation();
                            onDoubleTap(msg, e);
                          }}
                          className={`absolute -bottom-2.5 ${
                            isMine ? 'start-2.5' : 'end-2.5'
                          } px-1.5 py-0.5 rounded-full bg-[#14141a] border border-fuchsia-400/20 text-xs shadow-lg flex items-center gap-0.5 cursor-pointer hover:scale-110 active:scale-120 transition-transform z-20`}
                        >
                          <span className="text-fuchsia-400 text-[12px] leading-none">❤️</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : sharedMedia ? (
                <div
                  onClick={(e) => onDoubleTap(msg, e)}
                  onClickCapture={handleClickCaptureBubble}
                  onPointerDown={handlePointerDownBubble}
                  onPointerMove={handlePointerMoveBubble}
                  onPointerUp={cancelLongPress}
                  onPointerCancel={cancelLongPress}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    cancelLongPress();
                    onContextMenu(msg);
                  }}
                  className="relative w-fit max-w-full select-none [-webkit-touch-callout:none]"
                >
                  <SharedMediaCard
                    type={sharedMedia.type}
                    id={sharedMedia.id}
                    originalText={msg.text}
                    onNavigate={() => onNavigateSharedMedia(sharedMedia.type, sharedMedia.id)}
                  />

                  {isHeartPopping && (
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-30">
                      <div className="relative flex items-center justify-center animate-[bisho-heart-pop_620ms_cubic-bezier(0.34,1.56,0.64,1)_forwards]">
                        <span className="absolute -top-3 -right-3 text-fuchsia-300 text-sm drop-shadow-[0_0_10px_rgba(244,114,182,0.95)]">✦</span>
                        <span className="absolute -bottom-2.5 -left-3 text-pink-300 text-xs drop-shadow-[0_0_10px_rgba(244,114,182,0.95)]">✦</span>
                        <span className="text-5xl drop-shadow-[0_0_24px_rgba(244,114,182,0.95)]">💖</span>
                      </div>
                    </div>
                  )}

                  {hasHeartReaction && (
                    <div
                      onClick={(e) => {
                        e.stopPropagation();
                        onDoubleTap(msg, e);
                      }}
                      className="absolute -bottom-2.5 end-2.5 px-1.5 py-0.5 rounded-full bg-[#14141a] border border-fuchsia-400/20 text-xs shadow-lg flex items-center gap-0.5 cursor-pointer hover:scale-110 active:scale-120 transition-transform z-20"
                    >
                      <span className="text-fuchsia-400 text-[12px] leading-none">❤️</span>
                    </div>
                  )}
                </div>
              ) : (
                <div
                  onClick={(e) => onDoubleTap(msg, e)}
                  onClickCapture={handleClickCaptureBubble}
                  onPointerDown={handlePointerDownBubble}
                  onPointerMove={handlePointerMoveBubble}
                  onPointerUp={cancelLongPress}
                  onPointerCancel={cancelLongPress}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    cancelLongPress();
                    onContextMenu(msg);
                  }}
                  className={`relative w-fit max-w-full cursor-pointer select-none [-webkit-touch-callout:none] transform-gpu transition-transform active:scale-[0.98] ${
                    isSticker || isMoneyVideoSticker
                      ? 'bg-transparent !p-0 !shadow-none border-0'
                      : (isImageMsg || isRegularChatVideo) && !msgIsAudio
                      ? `p-0 overflow-hidden ${bubbleRadiusClass} ${
                          mediaCaption ? (isMine ? sentBubbleTone : receivedBubbleTone) : ''
                        }`
                      : msgIsAudio
                      ? `px-3.5 py-2 ${bubbleRadiusClass} ${
                          isMine ? sentBubbleTone : receivedBubbleTone
                        }`
                      : `px-3.5 py-2 text-[15px] leading-[1.35] break-words ${bubbleRadiusClass} ${
                          isMine ? sentBubbleTone : receivedBubbleTone
                        }`
                  }`}
                >
                  {isHeartPopping && (
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-30">
                      <div className="relative flex items-center justify-center animate-[bisho-heart-pop_620ms_cubic-bezier(0.34,1.56,0.64,1)_forwards]">
                        <span className="absolute -top-2.5 -right-2.5 text-fuchsia-300 text-xs drop-shadow-[0_0_8px_rgba(244,114,182,0.95)]">✦</span>
                        <span className="absolute -bottom-2 -left-2.5 text-pink-300 text-[10px] drop-shadow-[0_0_8px_rgba(244,114,182,0.95)]">✦</span>
                        <span className="text-4xl drop-shadow-[0_0_20px_rgba(244,114,182,0.95)]">💖</span>
                      </div>
                    </div>
                  )}

                  {isMoneyVideoSticker ? (
                    <VideoStickerBubble
                      messageId={msg.id}
                      createdAt={msg.createdAt || (msg as any).created_at}
                      videoUrl={msgUrl}
                      isMine={isMine}
                    />
                  ) : isRegularChatVideo ? (
                    <div className="flex flex-col overflow-hidden">
                      <video
                        src={msgUrl.replace(/#bisho_video$/i, '')}
                        controls
                        playsInline
                        preload="metadata"
                        onClick={(e) => e.stopPropagation()}
                        className="max-w-[260px] sm:max-w-[300px] max-h-80 rounded-[20px] bg-black object-cover block"
                      />
                      {mediaCaption && (
                        <p className="whitespace-pre-line text-[14px] leading-[1.35] break-words px-3 py-2">
                          {mediaCaption}
                        </p>
                      )}
                    </div>
                  ) : msgIsAudio ? (
                    <VoiceNotePlayer
                      audioUrl={getAudioMessageUrl(msg)}
                      isMine={isMine}
                      timestamp={formattedTime}
                      isRead={Boolean(msg.isRead)}
                    />
                  ) : isImageMsg ? (
                    <div className="flex flex-col overflow-hidden">
                      <img
                        src={getMessageImageUrl(resolvedMediaUrl || msg.mediaUrl || msg.text)}
                        alt={isSticker ? 'ملصق' : 'صورة المحادثة'}
                        className={
                          isSticker
                            ? 'w-28 h-28 object-contain drop-shadow-md select-none transition-transform hover:scale-105 active:scale-95'
                            : 'max-w-full max-h-72 rounded-[20px] object-cover cursor-pointer block'
                        }
                        onError={(e) => handleOpenMojiImageError(e)}
                        onClick={() => {
                          if (!isSticker) {
                            onViewFullImage(getMessageImageUrl(resolvedMediaUrl || msg.mediaUrl || msg.text));
                          }
                        }}
                      />
                      {!isSticker && mediaCaption && (
                        <p className="whitespace-pre-line text-[14px] leading-[1.35] break-words px-3 py-2">
                          {mediaCaption}
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="whitespace-pre-line text-[15px] leading-[1.35] break-words">
                      {msg.text}
                    </p>
                  )}

                  {hasHeartReaction && (
                    <div
                      onClick={(e) => {
                        e.stopPropagation();
                        onDoubleTap(msg, e);
                      }}
                      className={`absolute -bottom-2.5 ${
                        isMine ? 'start-2.5' : 'end-2.5'
                      } px-1.5 py-0.5 rounded-full bg-[#14141a] border border-fuchsia-400/20 text-xs shadow-lg flex items-center gap-0.5 cursor-pointer hover:scale-110 active:scale-120 transition-transform z-20`}
                      title="انقر لإزالة التفاعل"
                    >
                      <span className="text-fuchsia-400 text-[12px] leading-none">❤️</span>
                    </div>
                  )}
                </div>
              )}

              {/* Subtle Single-Tap Timestamp Reveal Underneath Bubble */}
              {isTimestampExpanded && formattedTime && (
                <span
                  className={`text-[10.5px] text-zinc-500 px-1 select-none tabular-nums animate-in fade-in duration-150 ${
                    hasHeartReaction ? 'mt-3' : 'mt-1'
                  }`}
                >
                  {formattedTime}
                </span>
              )}

              {/* Minimal Read Status ONLY Under the Very Last Sent Message */}
              {isMine && isLastSentMessage && (
                <span
                  className={`text-[10px] text-zinc-500 px-1 select-none ${
                    hasHeartReaction && !isTimestampExpanded ? 'mt-3' : 'mt-1'
                  }`}
                >
                  {msg.isRead ? 'تمت المشاهدة' : 'تم الإرسال'}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </React.Fragment>
  );
});

interface DirectChatInputProps {
  canSend: boolean;
  isGroup: boolean;
  editingMessageId: string | null;
  editingMessageText: string | null;
  isStickerMenuOpen: boolean;
  onSubmitText: (text: string) => void;
  onTypingBroadcast: (hasText: boolean) => void;
  onCameraClick: () => void;
  onStartVoiceRecording: () => void;
  onToggleStickerMenu: () => void;
  onImageUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

const DirectChatInput = React.memo<DirectChatInputProps>(({
  canSend,
  isGroup,
  editingMessageId,
  editingMessageText,
  isStickerMenuOpen,
  onSubmitText,
  onTypingBroadcast,
  onCameraClick,
  onStartVoiceRecording,
  onToggleStickerMenu,
  onImageUpload,
}) => {
  const [inputText, setInputText] = useState('');
  const imageFileInputRef = useRef<HTMLInputElement>(null);
  const wasEditingRef = useRef(false);

  useEffect(() => {
    if (editingMessageId !== null) {
      setInputText(editingMessageText ?? '');
      wasEditingRef.current = true;
    } else if (wasEditingRef.current) {
      setInputText('');
      wasEditingRef.current = false;
    }
  }, [editingMessageId, editingMessageText]);

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const nextVal = e.target.value;
    setInputText(nextVal);
    onTypingBroadcast(nextVal.trim().length > 0);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed) return;
    setInputText('');
    onSubmitText(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const trimmed = inputText.trim();
      if (!trimmed || !canSend) return;
      setInputText('');
      onSubmitText(trimmed);
    }
  };

  return (
    <form
      dir="rtl"
      onSubmit={handleFormSubmit}
      className="h-[52px] px-2.5 rounded-full bg-white/95 dark:bg-[#0d0d12]/88 backdrop-blur-xl gpu-layer border border-zinc-200/90 dark:border-white/[0.1] flex items-center gap-3 shadow-[0_6px_24px_rgba(0,0,0,0.08)] dark:shadow-[0_8px_30px_rgba(0,0,0,0.5)] transition-[border-color,background-color] duration-150 focus-within:border-purple-400 dark:focus-within:border-fuchsia-500/35 focus-within:bg-white dark:focus-within:bg-white/[0.06]"
    >
      {/* Right (Input Zone): Fast Circular Camera Button */}
      <button
        type="button"
        disabled={!canSend}
        onClick={onCameraClick}
        className={`w-9 h-9 rounded-full bg-[#F4F4F8] dark:bg-white/[0.06] flex items-center justify-center text-zinc-600 hover:text-[#09090B] dark:text-zinc-400 dark:hover:text-white transition-colors active:scale-90 shrink-0 border-0 outline-none ${
          !canSend ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
        }`}
        title="الكاميرا"
        aria-label="الكاميرا"
      >
        <Camera className="w-[18px] h-[18px]" />
      </button>

      {/* Flex-1 Rich Text Input Field */}
      <textarea
        rows={1}
        value={inputText}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        disabled={!canSend}
        placeholder={
          canSend
            ? editingMessageId
              ? 'اكتب التعديل...'
              : isGroup
              ? 'مراسلة المجموعة...'
              : 'مراسلة...'
            : 'المجموعة مجمدة بواسطة المشرف'
        }
        className="flex-1 bg-transparent border-none outline-none text-[14.5px] text-[#09090B] dark:text-white placeholder-zinc-400 dark:placeholder-zinc-500 focus:placeholder-zinc-500 dark:focus:placeholder-zinc-600 h-full pr-1.5 py-[15px] leading-snug resize-none max-h-24 disabled:opacity-50 min-w-0"
      />

      {/* Left (Media Row OR Luminous Send Button) */}
      {!canSend ? null : inputText.trim() ? (
        <button
          type="submit"
          className="w-9 h-9 rounded-full bg-gradient-to-tr from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white flex items-center justify-center shadow-[0_4px_14px_rgba(192,38,211,0.45)] hover:brightness-110 active:scale-90 transition-all shrink-0 cursor-pointer border-0 outline-none"
          title={editingMessageId ? 'حفظ' : 'إرسال'}
          aria-label={editingMessageId ? 'حفظ' : 'إرسال'}
        >
          <ArrowUp className="w-4 h-4 stroke-[2.5]" />
        </button>
      ) : (
        <div className="flex items-center gap-3 pl-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleStickerMenu}
            className={`flex items-center justify-center transition-colors active:scale-90 shrink-0 cursor-pointer border-0 outline-none ${
              isStickerMenuOpen
                ? 'text-fuchsia-600 dark:text-fuchsia-400'
                : 'text-zinc-500 hover:text-[#09090B] dark:text-zinc-400 dark:hover:text-white'
            }`}
            title="الملصقات والتعبيرات"
            aria-label="الملصقات والتعبيرات"
          >
            <Sticker className="w-[20px] h-[20px]" />
          </button>
          <button
            type="button"
            onClick={() => imageFileInputRef.current?.click()}
            className="text-zinc-500 hover:text-[#09090B] dark:text-zinc-400 dark:hover:text-white flex items-center justify-center transition-colors active:scale-90 shrink-0 cursor-pointer border-0 outline-none"
            title="إرسال صورة"
            aria-label="إرسال صورة"
          >
            <ImageIcon className="w-[20px] h-[20px]" />
          </button>
          <button
            type="button"
            onClick={onStartVoiceRecording}
            className="text-zinc-500 hover:text-[#09090B] dark:text-zinc-400 dark:hover:text-white active:text-purple-600 dark:active:text-purple-400 flex items-center justify-center transition-colors active:scale-90 shrink-0 cursor-pointer border-0 outline-none"
            title="تسجيل رسالة صوتية"
            aria-label="تسجيل رسالة صوتية"
          >
            <Mic className="w-[20px] h-[20px]" />
          </button>
        </div>
      )}

      <input
        ref={imageFileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={onImageUpload}
      />
    </form>
  );
});

export const DirectChatView: React.FC<DirectChatViewProps> = ({ onBack }) => {
  const {
    currentUser,
    users,
    setUsers,
    chatMessages,
    setChatMessages,
    activeChatId,
    setActiveChatId,
    activeChatUser,
    setActiveChatUser,
    sendChatMessage,
    markChatAsRead,
    editChatMessage,
    deleteChatMessage,
    toggleMuteUser,
    isUserMuted,
    toggleBlockUser,
    blockUser,
    unblockUser,
    isUserBlocked,
    isBlockedByMe,
    hasBlockedMe,
    blockedByMeIds,
    blockedMeIds,
    blockedUsers,
    setBlockedUsers,
    isUserOnline,
    getUserPresenceText,
    openUserProfile,
    setActiveTab,
    setSelectedReelId,
    setSelectedPostId,
    showToast,
    supabaseConfig,
    messagesCacheRef,
    profilesMap,
    setActiveStory,
    allStories,
    goBack,
    registerBackHandler,
  } = useEva();
  const { startVoiceCall } = useCall();
  const { evaAvatar } = useEvaProfile();
  const { typingUsersByChat, broadcastTyping, clearUserTyping, activeWatchRooms } = useAppSync();
  const watchParty = useWatchParty();
  useViewedStorySync();

  const initialPartnerKey = String(activeChatUser?.id || activeChatId || '');
  const [messages, setMessages] = useState<any[]>(() => {
    if (initialPartnerKey && messagesCacheRef?.current?.[initialPartnerKey]) {
      return messagesCacheRef.current[initialPartnerKey];
    }
    return [];
  });
  const scrollRef = useRef<HTMLDivElement>(null);
  const [isRunTyping, setIsRunTyping] = useState(false);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTypingSentAtRef = useRef<number>(0);
  const isLocallyTypingRef = useRef<boolean>(false);
  const runTriggerInFlightRef = useRef(false);
  const uniqueDisplayMessagesRef = useRef<EvaChatMessage[]>([]);

  const [isHeaderMenuOpen, setIsHeaderMenuOpen] = useState(false);
  const [isBlocking, setIsBlocking] = useState(false);
  // 'none' | 'i_blocked_them' | 'they_blocked_me'
  const [blockStatus, setBlockStatus] = useState<'none' | 'i_blocked_them' | 'they_blocked_me'>('none');
  const blockStatusRef = useRef<'none' | 'i_blocked_them' | 'they_blocked_me'>('none');
  useEffect(() => {
    blockStatusRef.current = blockStatus;
  }, [blockStatus]);
  const [viewingFullImage, setViewingFullImage] = useState<string | null>(null);
  const [isBishoCameraOpen, setIsBishoCameraOpen] = useState<boolean>(false);

  const getUserActiveStory = (userId: string) => {
    if (!Array.isArray(allStories)) return null;
    const now = new Date().getTime();
    return allStories.find((s: any) => {
      const uid = String(s.user_id || s.authorId || s.author?.id || '').trim();
      if (uid !== String(userId).trim()) return false;
      const createdAt = new Date(s.created_at || s.createdAt || 0).getTime();
      const ageHours = (now - createdAt) / (1000 * 60 * 60);
      return ageHours < 24;
    });
  };

  // Heart pop animation state (for double-tap reaction)
  const [poppingHeartMsgId, setPoppingHeartMsgId] = useState<string | null>(null);

  // Message Bottom Action Sheet & Inline Permanent Delete Confirmation state
  const [selectedContextMessage, setSelectedContextMessage] = useState<EvaChatMessage | null>(null);
  const [actionSheetStep, setActionSheetStep] = useState<'actions' | 'confirm'>('actions');
  const [isDeletingMessage, setIsDeletingMessage] = useState(false);
  const [editingMessage, setEditingMessage] = useState<EvaChatMessage | null>(null);
  const [replyingToMessage, setReplyingToMessage] = useState<EvaChatMessage | null>(null);

  // Local ephemeral blocked messages (sender-only, never persisted to Supabase/localStorage/chat list)
  const [localBlockedMessages, setLocalBlockedMessages] = useState<
    Array<{ id: string; content: string; noticeText?: string; createdAt: number }>
  >([]);
  const [isCheckingChatMedia, setIsCheckingChatMedia] = useState(false);

  const pushLocalBlockedMessage = useCallback((blockedContent: string, noticeText?: string) => {
    const cleanContent = blockedContent.trim();
    if (!cleanContent) return;

    try {
      navigator.vibrate?.([25, 35, 25]);
    } catch {}

    const lastRealMsg = uniqueDisplayMessagesRef.current[uniqueDisplayMessagesRef.current.length - 1];
    const lastRealTime = lastRealMsg
      ? new Date(lastRealMsg.createdAt || (lastRealMsg as any).created_at || 0).getTime()
      : 0;
    const createdAt = Math.max(Date.now(), Number.isFinite(lastRealTime) ? lastRealTime + 1 : 0);

    const entry = {
      id: `blocked-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      content: cleanContent,
      noticeText,
      createdAt,
    };

    setLocalBlockedMessages((prev) => [...prev, entry]);
    requestAnimationFrame(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    });
  }, []);

  const handleExpireBlockedMessage = useCallback((id: string) => {
    setLocalBlockedMessages((prev) => prev.filter((item) => item.id !== id));
  }, []);

  // Mutual Safety Alert: Persistent flag + collapsible banner visibility when partner has safety violations
  const [hasPartnerSafetyWarning, setHasPartnerSafetyWarning] = useState(false);
  const [isSafetyBannerVisible, setIsSafetyBannerVisible] = useState(false);

  // Video Sound Stickers State & Storage integration (Money rain effect is completely isolated to eliminate re-renders)
  const [soundStickers, setSoundStickers] = useState<SoundStickerItem[]>(() => {
    try {
      const saved = localStorage.getItem('eva_sound_stickers');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const map = new Map<string, SoundStickerItem>();
          DEFAULT_SOUND_STICKERS.forEach((s) => map.set(s.url, s));
          parsed.forEach((s: SoundStickerItem) => map.set(s.url, s));
          return Array.from(map.values());
        }
      }
    } catch {}
    return DEFAULT_SOUND_STICKERS;
  });
  const [isUploadingVideoSticker, setIsUploadingVideoSticker] = useState<boolean>(false);
  const videoStickerInputRef = useRef<HTMLInputElement | null>(null);

  // Sticker bottom sheet state
  const [isStickerMenuOpen, setIsStickerMenuOpen] = useState(false);

  useEffect(() => {
    return registerBackHandler(() => {
      if (isBishoCameraOpen) {
        setIsBishoCameraOpen(false);
        return true;
      }
      if (viewingFullImage) {
        setViewingFullImage(null);
        return true;
      }
      if (selectedContextMessage) {
        if (isDeletingMessage) return true;
        if (actionSheetStep === 'confirm') {
          setActionSheetStep('actions');
          return true;
        }
        setSelectedContextMessage(null);
        return true;
      }
      if (isStickerMenuOpen) {
        setIsStickerMenuOpen(false);
        return true;
      }
      return false;
    });
  }, [
    registerBackHandler,
    isBishoCameraOpen,
    viewingFullImage,
    selectedContextMessage,
    actionSheetStep,
    isDeletingMessage,
    isStickerMenuOpen,
  ]);

  // Voice Note Recording State & Refs
  const [isRecordingAudio, setIsRecordingAudio] = useState<boolean>(false);
  const [isUploadingAudio, setIsUploadingAudio] = useState<boolean>(false);
  const [recordingDuration, setRecordingDuration] = useState<number>(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const recordingTimerRef = useRef<NodeJS.Timeout | null>(null);
  const recordingStartTimeRef = useRef<number>(0);
  const shouldSendAudioRef = useRef<boolean>(false);

  const triggerPartnerViolationAlert = useCallback(() => {
    setHasPartnerSafetyWarning(true);
    setIsSafetyBannerVisible(true);
  }, []);

  useEffect(() => {
    return () => {
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
      }
      if (audioStreamRef.current) {
        audioStreamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const lastTapRef = useRef<{ id: string; time: number } | null>(null);
  const singleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [expandedTimestampMsgId, setExpandedTimestampMsgId] = useState<string | null>(null);
  const swipeGestureRef = useRef<{
    startX: number;
    startY: number;
    active: boolean;
    locked: 'none' | 'horizontal' | 'vertical';
  }>({ startX: 0, startY: 0, active: false, locked: 'none' });
  const [hasMoreOlderMessages, setHasMoreOlderMessages] = useState(false);
  const [isLoadingOlderMessages, setIsLoadingOlderMessages] = useState(false);
  const oldestCursorRef = useRef<string | null>(null);
  const isPrependingOlderRef = useRef(false);
  const lastBottomMessageIdRef = useRef<string | null>(null);
  const runTypingChannelRef = useRef<any>(null);
  const globalBroadcastChannelRef = useRef<{ client: any; channel: any } | null>(null);

  const sendGlobalChatBroadcast = useCallback((client: any, payload: Record<string, any>) => {
    if (!client) return;
    try {
      const existingGlobal =
        typeof client.getChannels === 'function'
          ? client.getChannels().find((ch: any) => ch?.topic === 'realtime:global_chat')
          : null;
      let targetChannel = existingGlobal;
      if (!targetChannel) {
        if (
          globalBroadcastChannelRef.current &&
          globalBroadcastChannelRef.current.client === client
        ) {
          targetChannel = globalBroadcastChannelRef.current.channel;
        } else {
          if (globalBroadcastChannelRef.current?.channel) {
            void globalBroadcastChannelRef.current.client?.removeChannel?.(
              globalBroadcastChannelRef.current.channel
            );
          }
          targetChannel = client.channel('global_chat');
          targetChannel.subscribe();
          globalBroadcastChannelRef.current = { client, channel: targetChannel };
        }
      }
      void targetChannel?.send?.({
        type: 'broadcast',
        event: 'shout',
        payload,
      });
    } catch {}
  }, []);

  useEffect(() => {
    return () => {
      if (singleTapTimerRef.current) {
        clearTimeout(singleTapTimerRef.current);
      }
      if (globalBroadcastChannelRef.current?.channel) {
        void globalBroadcastChannelRef.current.client?.removeChannel?.(
          globalBroadcastChannelRef.current.channel
        );
        globalBroadcastChannelRef.current = null;
      }
    };
  }, []);

  // Partner user or Group details
  const matchedGroupRecord = useMemo(() => {
    const targetId = activeChatUser?.id || activeChatId;
    if (!targetId) return null;
    return loadSavedGroupChats().find((g) => String(g.id) === String(targetId)) || null;
  }, [activeChatId, activeChatUser?.id]);

  const activePartner: EvaUser =
    activeChatUser ||
    (matchedGroupRecord ? groupRecordToChatEntity(matchedGroupRecord) : undefined) ||
    (activeChatId ? profilesMap?.[activeChatId] : undefined) ||
    users.find((u) => u.id === activeChatId) ||
    ({
      id: activeChatId || 'unknown',
      username: 'مستخدم',
      handle: '@user',
      avatar: DEFAULT_USER_AVATAR_SVG,
    } as EvaUser);

  const isGroup = Boolean(
    (activePartner as any)?.isGroup ||
    (activePartner as any)?.type === 'group' ||
    (activePartner as any)?.group_name ||
    String(activePartner?.id || '').startsWith('group_')
  );

  const myId = String(currentUser?.id || '');
  const partnerId = String(activePartner.id || '');
  const convId = isGroup
    ? partnerId
    : myId && partnerId
    ? [myId, partnerId].sort().join('_')
    : '';

  // Automatically activate SafetyWarningBanner when the chat partner's account is safety-flagged
  useEffect(() => {
    if (isGroup || !partnerId || partnerId === 'unknown') {
      setHasPartnerSafetyWarning(false);
      setIsSafetyBannerVisible(false);
      return;
    }

    let cancelled = false;
    const cleanPartnerId = String(partnerId).trim();

    // Check in-memory user cache immediately for zero-flicker activation
    const cachedPartner = users.find((u) => String(u.id).trim() === cleanPartnerId);
    const initialFlagged = Boolean(
      (cachedPartner as any)?.is_safety_flagged || (activePartner as any)?.is_safety_flagged
    );
    setHasPartnerSafetyWarning(initialFlagged);
    setIsSafetyBannerVisible(initialFlagged);

    const checkPartnerSafetyFlag = async () => {
      try {
        const client = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
        if (!client) return;
        const [profilesRes, evaUsersRes] = await Promise.allSettled([
          isValidUuid(cleanPartnerId)
            ? client
                .from('profiles')
                .select('*')
                .eq('id', cleanPartnerId)
                .maybeSingle()
            : Promise.resolve({ data: null, error: null }),
          client
            .from('eva_users')
            .select('*')
            .eq('id', cleanPartnerId)
            .maybeSingle(),
        ]);

        if (cancelled) return;
        const pFlag =
          profilesRes.status === 'fulfilled' && Boolean((profilesRes.value.data as any)?.is_safety_flagged);
        const eFlag =
          evaUsersRes.status === 'fulfilled' && Boolean((evaUsersRes.value.data as any)?.is_safety_flagged);

        if (pFlag || eFlag) {
          setHasPartnerSafetyWarning(true);
          setIsSafetyBannerVisible(true);
        }
      } catch {}
    };

    void checkPartnerSafetyFlag();

    const handleSafetyEvent = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (!detail?.userId || String(detail.userId).trim() !== cleanPartnerId) return;
      const flagged = Boolean(detail.is_safety_flagged);
      setHasPartnerSafetyWarning(flagged);
      setIsSafetyBannerVisible(flagged);
    };

    window.addEventListener('eva_user_safety_updated', handleSafetyEvent as EventListener);
    return () => {
      cancelled = true;
      window.removeEventListener('eva_user_safety_updated', handleSafetyEvent as EventListener);
    };
  }, [isGroup, partnerId, activePartner, users, supabaseConfig]);

  const [showGroupSettings, setShowGroupSettings] = useState(false);
  const [openAddMembersDirectly, setOpenAddMembersDirectly] = useState(false);
  const [groupIsFrozen, setGroupIsFrozen] = useState<boolean>(() =>
    Boolean((activePartner as any)?.is_frozen || matchedGroupRecord?.is_frozen)
  );
  const [groupNameState, setGroupNameState] = useState<string>(() =>
    String(
      (activePartner as any)?.group_name ||
        matchedGroupRecord?.group_name ||
        activePartner?.username ||
        'مجموعة'
    )
  );
  const [groupAvatarUrlState, setGroupAvatarUrlState] = useState<string>(() =>
    String(
      (activePartner as any)?.avatar_url ||
        activePartner?.avatar ||
        matchedGroupRecord?.avatar_url ||
        ''
    )
  );

  const defaultAvatarUrl = DEFAULT_USER_AVATAR_SVG;

  const buildInitialParticipants = useCallback((): GroupParticipantItem[] => {
    if (!isGroup) return [];
    const rawIds: string[] = Array.from(
      new Set([
        ...((activePartner as any)?.participants || []),
        ...(matchedGroupRecord?.participants || []),
        ...(myId ? [myId] : []),
      ].map(String).filter(Boolean))
    );
    const adminIdSet = new Set<string>(
      [
        ...((activePartner as any)?.admin_ids || []),
        ...(matchedGroupRecord?.admin_ids || []),
        (activePartner as any)?.created_by || matchedGroupRecord?.created_by || myId,
      ]
        .map(String)
        .filter(Boolean)
    );

    return rawIds.map((uid) => {
      const profile =
        String(currentUser?.id) === uid
          ? currentUser
          : users.find((u) => String(u.id) === uid);
      return {
        id: uid,
        user_id: uid,
        name: profile ? getUserDisplayName(profile, 'مستخدم вιѕнσ') : 'مستخدم вιѕнσ',
        avatar:
          profile?.avatar ||
          (profile as any)?.avatar_url ||
          defaultAvatarUrl,
        is_admin: adminIdSet.has(uid),
        level: profile?.level,
        xp: profile?.xp,
        points: profile?.points,
      };
    });
  }, [isGroup, activePartner, matchedGroupRecord, myId, currentUser, users]);

  const [participants, setParticipants] = useState<GroupParticipantItem[]>(() =>
    buildInitialParticipants()
  );

  const watchParticipantIds = React.useMemo(() => {
    if (isGroup) {
      const fromParticipants = (participants || [])
        .map((p) => String(p.user_id || ''))
        .filter(Boolean);
      const fromActivePartner = Array.isArray((activePartner as any)?.participants)
        ? (activePartner as any).participants.map(String).filter(Boolean)
        : [];
      return Array.from(
        new Set([myId, ...fromParticipants, ...fromActivePartner].filter(Boolean))
      );
    }
    return Array.from(new Set([myId, partnerId].filter(Boolean)));
  }, [isGroup, participants, activePartner, myId, partnerId]);

  const isThisChatWatchActive = Boolean(
    watchParty.activeWatchParty && watchParty.activeWatchParty.roomId === convId
  );
  const isThisChatWatchExpanded = Boolean(
    isThisChatWatchActive && watchParty.activeWatchParty?.viewMode === 'expanded'
  );
  const isThisChatWatchPip = Boolean(
    isThisChatWatchActive && watchParty.activeWatchParty?.viewMode === 'pip'
  );

  const globalLiveWatchRoom = convId ? activeWatchRooms[convId] || null : null;

  const activeWatchInvite = useMemo<WatchPendingInvite | null>(() => {
    if (isThisChatWatchActive || !globalLiveWatchRoom) return null;
    return {
      url: globalLiveWatchRoom.url,
      mediaType: globalLiveWatchRoom.mediaType,
      videoId: globalLiveWatchRoom.videoId,
      title: globalLiveWatchRoom.title,
      thumbnail: globalLiveWatchRoom.thumbnail,
      channelName: globalLiveWatchRoom.channelName,
      senderId: globalLiveWatchRoom.hostId,
      senderName: globalLiveWatchRoom.hostName,
      currentTime: globalLiveWatchRoom.currentTime,
      isPlaying: globalLiveWatchRoom.isPlaying,
      sentAt: globalLiveWatchRoom.updatedAt,
      viewerCount: globalLiveWatchRoom.viewerCount,
      maxViewers: globalLiveWatchRoom.maxViewers,
    };
  }, [isThisChatWatchActive, globalLiveWatchRoom]);

  const [isWatchBannerDismissed, setIsWatchBannerDismissed] = useState<boolean>(false);
  const lastWatchBannerKeyRef = useRef<string>('');

  useEffect(() => {
    const nextKey = activeWatchInvite
      ? `${convId}:${activeWatchInvite.url}`
      : `${convId}:none`;
    if (nextKey !== lastWatchBannerKeyRef.current) {
      lastWatchBannerKeyRef.current = nextKey;
      setIsWatchBannerDismissed(false);
    }
  }, [convId, activeWatchInvite?.url]);

  const watchPartnerInfo = useMemo<WatchPartyPartnerInfo>(
    () => ({
      id: partnerId,
      username: isGroup
        ? groupNameState || (activePartner as any)?.group_name || activePartner?.username || 'مجموعة'
        : getUserDisplayName(activePartner, activePartner.username || 'صديقك'),
      avatar: isGroup
        ? groupAvatarUrlState || (activePartner as any)?.avatar_url || matchedGroupRecord?.avatar_url || ''
        : activePartner.avatar || (activePartner as any).avatar_url || '',
      avatar_url: isGroup
        ? groupAvatarUrlState || (activePartner as any)?.avatar_url || matchedGroupRecord?.avatar_url || ''
        : (activePartner as any).avatar_url || activePartner.avatar || '',
      isGroup,
      type: isGroup ? 'group' : undefined,
      group_name: isGroup
        ? groupNameState || (activePartner as any)?.group_name || activePartner?.username || 'مجموعة'
        : undefined,
      participants: watchParticipantIds,
      rawUser: activePartner,
    }),
    [
      activePartner,
      groupAvatarUrlState,
      groupNameState,
      isGroup,
      matchedGroupRecord?.avatar_url,
      partnerId,
      watchParticipantIds,
    ]
  );

  const handleJoinWatchInvite = useCallback(() => {
    if (!activeWatchInvite || !convId) return;
    setIsWatchBannerDismissed(false);
    watchParty.joinWatchParty({
      roomId: convId,
      chatId: partnerId,
      isGroup,
      partnerInfo: watchPartnerInfo,
      participantIds: watchParticipantIds,
      invite: activeWatchInvite,
    });
  }, [
    activeWatchInvite,
    convId,
    isGroup,
    partnerId,
    watchParticipantIds,
    watchPartnerInfo,
    watchParty,
  ]);

  // Explicit opt-in auto-join when user clicks "انضمام" from Chats List or live toast
  useEffect(() => {
    if (!convId) return;
    const tryAutoJoinOrExpand = () => {
      if (isThisChatWatchPip && consumeAutoJoinWatchPartyForChat(convId)) {
        watchParty.expandToRoom();
        return;
      }
      if (!isThisChatWatchActive && activeWatchInvite && consumeAutoJoinWatchPartyForChat(convId)) {
        handleJoinWatchInvite();
      }
    };

    tryAutoJoinOrExpand();

    const onAutoJoinEvent = (event: Event) => {
      const detail = (event as CustomEvent)?.detail;
      if (String(detail?.roomId || '').trim() === convId) {
        tryAutoJoinOrExpand();
      }
    };
    window.addEventListener(WATCH_PARTY_AUTO_JOIN_EVENT, onAutoJoinEvent as EventListener);
    return () => {
      window.removeEventListener(WATCH_PARTY_AUTO_JOIN_EVENT, onAutoJoinEvent as EventListener);
    };
  }, [
    activeWatchInvite,
    convId,
    handleJoinWatchInvite,
    isThisChatWatchActive,
    isThisChatWatchPip,
    watchParty,
  ]);

  const handleWatchHeaderIconClick = useCallback(() => {
    if (isThisChatWatchPip) {
      watchParty.expandToRoom();
      return;
    }
    if (isThisChatWatchExpanded) {
      watchParty.minimizeToPip();
      return;
    }
    watchParty.openLaunchSheetForChat({
      roomId: convId,
      chatId: partnerId,
      isGroup,
      partnerInfo: watchPartnerInfo,
      participantIds: watchParticipantIds,
    });
  }, [
    convId,
    isGroup,
    isThisChatWatchExpanded,
    isThisChatWatchPip,
    partnerId,
    watchParticipantIds,
    watchPartnerInfo,
    watchParty,
  ]);

  const hasWatchIndicator = isThisChatWatchActive || Boolean(activeWatchInvite);

  // Sync group participants (is_admin) and chat metadata (is_frozen, name, avatar_url) from Supabase
  useEffect(() => {
    if (!isGroup || !partnerId) return;
    setParticipants(buildInitialParticipants());
    setGroupIsFrozen(
      Boolean((activePartner as any)?.is_frozen || matchedGroupRecord?.is_frozen)
    );
    setGroupNameState(
      String(
        (activePartner as any)?.group_name ||
          matchedGroupRecord?.group_name ||
          activePartner?.username ||
          'مجموعة'
      )
    );
    setGroupAvatarUrlState(
      String(
        (activePartner as any)?.avatar_url ||
          activePartner?.avatar ||
          matchedGroupRecord?.avatar_url ||
          ''
      )
    );

    let isMounted = true;
    const supabase = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (!supabase) return;

    const fetchGroupDetails = async () => {
      try {
        // 1. Fetch conversation record (is_frozen, name, group_name, avatar_url, created_by, user_id)
        let { data: chatRow } = await supabase
          .from('conversations')
          .select('*')
          .eq('id', partnerId)
          .maybeSingle();

        if (!chatRow) {
          const fallbackChat = await supabase
            .from('chats')
            .select('*')
            .eq('id', partnerId)
            .maybeSingle();
          chatRow = fallbackChat.data;
        }

        let creatorId = String(
          chatRow?.created_by ||
            chatRow?.user_id ||
            (activePartner as any)?.created_by ||
            matchedGroupRecord?.created_by ||
            myId
        );

        if (chatRow && isMounted) {
          setGroupIsFrozen(Boolean(chatRow.is_frozen));
          const resolvedRowName = chatRow.name || chatRow.group_name;
          if (resolvedRowName) setGroupNameState(String(resolvedRowName));
          const resolvedRowAvatar = chatRow.avatar_url || chatRow.avatar;
          if (resolvedRowAvatar) setGroupAvatarUrlState(String(resolvedRowAvatar));
        }

        // 2. Fetch conversation_participants (conversation_id, user_id, role)
        let partRows: any[] | null = null;
        if (isValidUuid(partnerId)) {
          const res = await supabase
            .from('conversation_participants')
            .select('*')
            .eq('conversation_id', partnerId);
          partRows = res.data;
        }

        if ((!partRows || partRows.length === 0) && isValidUuid(partnerId)) {
          const fallbackParts = await supabase
            .from('chat_participants')
            .select('*')
            .eq('chat_id', partnerId);
          partRows = fallbackParts.data;
        }

        if (partRows && partRows.length > 0 && isMounted) {
          const partUserIds = Array.from(
            new Set(partRows.map((r: any) => String(r.user_id)).filter(Boolean))
          );
          const uuidPartUserIds = partUserIds.filter((id) => isValidUuid(id));

          const [evaUsersRes, profilesRes] = await Promise.allSettled([
            supabase.from('eva_users').select('*').in('id', partUserIds),
            uuidPartUserIds.length > 0
              ? supabase.from('profiles').select('id, username, avatar_url').in('id', uuidPartUserIds)
              : Promise.resolve({ data: null, error: null }),
          ]);

          const profileMap = new Map<string, any>();
          if (profilesRes.status === 'fulfilled' && Array.isArray(profilesRes.value.data)) {
            profilesRes.value.data.forEach((p: any) => {
              if (p?.id) profileMap.set(String(p.id), p);
            });
          }
          if (evaUsersRes.status === 'fulfilled' && Array.isArray(evaUsersRes.value.data)) {
            evaUsersRes.value.data.forEach((p: any) => {
              if (p?.id) profileMap.set(String(p.id), { ...(profileMap.get(String(p.id)) || {}), ...p });
            });
          }

          if (profileMap.size > 0 && isMounted) {
            const hydratedUsers = Array.from(profileMap.values()).map((p: any) =>
              normalizeUser({
                ...p,
                avatar: stripBase64Url(p.avatar || p.avatar_url || '') || undefined,
              })
            );
            setUsers((prev) => {
              const map = new Map(prev.map((u) => [String(u.id), u]));
              hydratedUsers.forEach((hu) => {
                const old = map.get(String(hu.id));
                map.set(String(hu.id), old ? { ...old, ...hu } : hu);
              });
              return Array.from(map.values());
            });
          }

          const resolvedParticipants: GroupParticipantItem[] = partRows.map((r: any) => {
            const uid = String(r.user_id);
            const dbProfile = profileMap.get(uid);
            const localProfile =
              String(currentUser?.id) === uid
                ? currentUser
                : users.find((u) => String(u.id) === uid);
            const isCreatorOrAdmin =
              r.role === 'admin' ||
              r.is_admin === true ||
              uid === creatorId;

            const mergedProfile = dbProfile ? { ...(localProfile || {}), ...dbProfile } : localProfile;

            return {
              id: uid,
              user_id: uid,
              name: mergedProfile
                ? getUserDisplayName(mergedProfile, 'مستخدم вιѕнσ')
                : 'مستخدم вιѕнσ',
              avatar:
                stripBase64Url(
                  dbProfile?.avatar ||
                    dbProfile?.avatar_url ||
                    localProfile?.avatar ||
                    ''
                ) || defaultAvatarUrl,
              is_admin: isCreatorOrAdmin,
              level: dbProfile?.level ?? localProfile?.level,
              xp: dbProfile?.xp ?? localProfile?.xp,
              points: dbProfile?.points ?? localProfile?.points,
            };
          });

          if (isMounted) {
            setParticipants(resolvedParticipants);
            const persistedAvatar =
              chatRow?.avatar_url ||
              chatRow?.avatar ||
              (activePartner as any)?.avatar_url ||
              matchedGroupRecord?.avatar_url ||
              '';
            saveGroupChatRecord({
              id: partnerId,
              type: 'group',
              group_name:
                chatRow?.name ||
                chatRow?.group_name ||
                (activePartner as any)?.group_name ||
                activePartner.username ||
                'مجموعة',
              ...(persistedAvatar ? { avatar_url: persistedAvatar } : {}),
              created_by: creatorId,
              created_at:
                chatRow?.created_at ||
                matchedGroupRecord?.created_at ||
                new Date().toISOString(),
              participants: resolvedParticipants.map((p) => p.user_id),
              admin_ids: resolvedParticipants
                .filter((p) => p.is_admin)
                .map((p) => p.user_id),
              is_frozen:
                chatRow !== null && chatRow !== undefined
                  ? Boolean(chatRow.is_frozen)
                  : Boolean(matchedGroupRecord?.is_frozen),
            });
          }
        }
      } catch (err) {
        console.warn('Error fetching group settings details:', err);
      }
    };

    void fetchGroupDetails();

    // Realtime subscription for freeze, meta & participant changes on this group
    const groupChannel = supabase
      .channel(`group_state:${partnerId}`)
      .on('broadcast', { event: 'freeze_change' }, (payload) => {
        if (payload.payload && typeof payload.payload.is_frozen === 'boolean') {
          setGroupIsFrozen(payload.payload.is_frozen);
        }
      })
      .on('broadcast', { event: 'group_meta_change' }, (payload) => {
        const meta = payload.payload;
        if (!meta) return;
        if (typeof meta.group_name === 'string' && meta.group_name.trim()) {
          setGroupNameState(meta.group_name.trim());
        }
        if (typeof meta.avatar_url === 'string') {
          setGroupAvatarUrlState(meta.avatar_url);
        }
      })
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'conversations',
          filter: `id=eq.${partnerId}`,
        },
        (payload) => {
          const updated = payload.new as any;
          if (!updated) return;
          if (typeof updated.is_frozen === 'boolean') {
            setGroupIsFrozen(updated.is_frozen);
          }
          if (updated.name || updated.group_name) {
            setGroupNameState(String(updated.name || updated.group_name));
          }
          if (updated.avatar_url) {
            setGroupAvatarUrlState(String(updated.avatar_url));
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'conversation_participants',
          filter: `conversation_id=eq.${partnerId}`,
        },
        () => {
          void fetchGroupDetails();
        }
      )
      .subscribe();

    const handleUnifiedGroupState = (e: Event) => {
      const detail = (e as CustomEvent<any>)?.detail;
      if (!detail || String(detail.groupId || '') !== String(partnerId)) return;
      if (typeof detail.is_frozen === 'boolean') {
        setGroupIsFrozen(detail.is_frozen);
      }
      if (typeof detail.group_name === 'string' && detail.group_name.trim()) {
        setGroupNameState(detail.group_name.trim());
      }
      if (typeof detail.avatar_url === 'string' && detail.avatar_url) {
        setGroupAvatarUrlState(detail.avatar_url);
      }
    };
    window.addEventListener('bisho_group_state_updated', handleUnifiedGroupState);

    return () => {
      isMounted = false;
      window.removeEventListener('bisho_group_state_updated', handleUnifiedGroupState);
      void supabase.removeChannel(groupChannel);
    };
  }, [isGroup, partnerId, supabaseConfig]);

  const chatData = {
    id: partnerId,
    group_name: groupNameState || (activePartner as any)?.group_name || activePartner?.username || 'مجموعة',
    avatar_url: groupAvatarUrlState || (activePartner as any)?.avatar_url || matchedGroupRecord?.avatar_url || '',
    type: isGroup ? 'group' : 'direct',
    is_frozen: groupIsFrozen,
    created_by:
      (activePartner as any)?.created_by ||
      matchedGroupRecord?.created_by ||
      myId,
  };

  const isAdmin = useMemo(() => {
    if (!isGroup) return false;
    const myParticipant = participants.find((p) => String(p.user_id) === myId);
    if (myParticipant) return Boolean(myParticipant.is_admin);
    return String(chatData.created_by) === myId;
  }, [isGroup, participants, myId, chatData.created_by]);

  const canSend = !isGroup || !chatData.is_frozen || isAdmin;

  // Local storage reactions key
  const reactionsStorageKey = useMemo(() => `eva_chat_reactions_${convId}`, [convId]);

  // Local reactions map: { [msgId]: { [userId]: '❤️' } }
  const [localReactions, setLocalReactions] = useState<Record<string, Record<string, string>>>(() => {
    try {
      const saved = localStorage.getItem(reactionsStorageKey);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    messagesEndRef.current?.scrollIntoView({ behavior });
  }, []);

  // Check Block Status on Load & keep synced with EvaContext directional sets (string-safe + UUID-safe)
  useEffect(() => {
    if (isGroup) {
      setBlockStatus('none');
      blockStatusRef.current = 'none';
      return;
    }
    const targetChatUser = activeChatUser?.id ? activeChatUser : activePartner;
    const myIdStr = String(currentUser?.id || '').trim();
    const targetIdStr = String(targetChatUser?.id || '').trim();
    if (!myIdStr || !targetIdStr) {
      setBlockStatus('none');
      blockStatusRef.current = 'none';
      return;
    }

    // Immediate optimistic sync from EvaContext directional sets
    if (blockedByMeIds.has(targetIdStr)) {
      setBlockStatus('i_blocked_them');
      blockStatusRef.current = 'i_blocked_them';
    } else if (blockedMeIds.has(targetIdStr)) {
      setBlockStatus('they_blocked_me');
      blockStatusRef.current = 'they_blocked_me';
    } else {
      setBlockStatus('none');
      blockStatusRef.current = 'none';
    }

    let isMounted = true;
    const checkBlockStatus = async () => {
      const supabase = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
      if (!supabase) return;

      try {
        const canQueryUuidBlocks = isValidUuid(myIdStr) && isValidUuid(targetIdStr);
        const [evaByMeRes, evaBlockedMeRes, byMeRes, blockedMeRes] = await Promise.allSettled([
          supabase
            .from('eva_blocks')
            .select('id')
            .eq('blocker_id', myIdStr)
            .eq('blocked_id', targetIdStr)
            .maybeSingle(),
          supabase
            .from('eva_blocks')
            .select('id')
            .eq('blocker_id', targetIdStr)
            .eq('blocked_id', myIdStr)
            .maybeSingle(),
          canQueryUuidBlocks
            ? supabase
                .from('blocks')
                .select('id')
                .eq('blocker_id', myIdStr)
                .eq('blocked_id', targetIdStr)
                .maybeSingle()
            : Promise.resolve({ data: null, error: null }),
          canQueryUuidBlocks
            ? supabase
                .from('blocks')
                .select('id')
                .eq('blocker_id', targetIdStr)
                .eq('blocked_id', myIdStr)
                .maybeSingle()
            : Promise.resolve({ data: null, error: null }),
        ]);

        if (!isMounted) return;
        const iBlocked =
          (evaByMeRes.status === 'fulfilled' && !evaByMeRes.value.error && Boolean(evaByMeRes.value.data)) ||
          (byMeRes.status === 'fulfilled' && !byMeRes.value.error && Boolean(byMeRes.value.data));
        const theyBlocked =
          (evaBlockedMeRes.status === 'fulfilled' &&
            !evaBlockedMeRes.value.error &&
            Boolean(evaBlockedMeRes.value.data)) ||
          (blockedMeRes.status === 'fulfilled' && !blockedMeRes.value.error && Boolean(blockedMeRes.value.data));

        if (iBlocked) {
          setBlockStatus('i_blocked_them');
          blockStatusRef.current = 'i_blocked_them';
        } else if (theyBlocked) {
          setBlockStatus('they_blocked_me');
          blockStatusRef.current = 'they_blocked_me';
        } else if (
          (evaByMeRes.status === 'fulfilled' && !evaByMeRes.value.error) ||
          (canQueryUuidBlocks && byMeRes.status === 'fulfilled' && !byMeRes.value.error)
        ) {
          setBlockStatus('none');
          blockStatusRef.current = 'none';
        }
      } catch {}
    };

    void checkBlockStatus();
    return () => {
      isMounted = false;
    };
  }, [currentUser, activeChatUser, activePartner?.id, isGroup, supabaseConfig, blockedByMeIds, blockedMeIds]);

  // Mark chat as read & smooth auto-scroll on open
  useEffect(() => {
    if (!partnerId) return;
    markChatAsRead(partnerId);
    scrollToBottom('smooth');

    const markAsReadInSupabase = async () => {
      if (!myId || !partnerId || isGroup) return;
      const supabase = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
      if (!supabase) return;
      try {
        await supabase
          .from('eva_messages')
          .update({ is_read: true })
          .eq('sender_id', partnerId)
          .eq('receiver_id', myId)
          .eq('is_read', false);
      } catch {}
      try {
        await supabase
          .from('messages')
          .update({ is_read: true })
          .eq('sender_id', partnerId)
          .eq('receiver_id', myId)
          .eq('is_read', false);
      } catch {}
    };

    void markAsReadInSupabase();
  }, [partnerId, myId, isGroup, markChatAsRead, supabaseConfig, scrollToBottom]);

  // Realtime Mutual Safety Alert: Check existing violations + listen for new violations by the active partner
  useEffect(() => {
    setHasPartnerSafetyWarning(false);
    setIsSafetyBannerVisible(false);

    if (!myId || !partnerId || isGroup) return;
    const supabase = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (!supabase) return;

    let cancelled = false;

    // 0. Check if partner already has logged violations targeting this user
    void (async () => {
      try {
        const { data } = await supabase
          .from('chat_violations')
          .select('id')
          .eq('violator_id', partnerId)
          .eq('target_id', myId)
          .limit(1);
        if (!cancelled && Array.isArray(data) && data.length > 0) {
          triggerPartnerViolationAlert();
        }
      } catch {}
    })();

    // 1. Listen on broadcast channel for instant notification
    const broadcastChan = supabase
      .channel(`violations_broadcast_${myId}_${partnerId}`)
      .on('broadcast', { event: 'chat_violation_alert' }, (event) => {
        const payload = event?.payload;
        if (
          payload &&
          String(payload.violator_id) === String(partnerId) &&
          String(payload.target_id) === String(myId)
        ) {
          triggerPartnerViolationAlert();
        }
      })
      .subscribe();

    // 2. Listen on postgres_changes on table chat_violations
    const dbChan = supabase
      .channel(`violations_db_${myId}_${partnerId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'chat_violations',
          filter: `target_id=eq.${myId}`,
        },
        (payload) => {
          const newViolation = payload.new as any;
          if (newViolation && String(newViolation.violator_id) === String(partnerId)) {
            triggerPartnerViolationAlert();
          }
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      void supabase.removeChannel(broadcastChan);
      void supabase.removeChannel(dbChan);
    };
  }, [myId, partnerId, isGroup, supabaseConfig, triggerPartnerViolationAlert]);

  // Consolidated Paginated Fetch (latest 25 messages ONLY) + Single Scoped Realtime Channel + Immediate Cleanup on Exit
  useEffect(() => {
    cleanCorruptedChatStorage();
    const partnerCleanId = safeId(activePartner?.id || partnerId);
    const userCleanId = safeId(currentUser?.id || myId);
    if (!partnerCleanId || partnerCleanId === 'unknown' || !userCleanId) return;

    let isMounted = true;
    const supabase = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (!supabase) return;

    // Immediately clear previous conversation state so RAM never accumulates when switching chats
    setMessages([]);
    setHasMoreOlderMessages(false);
    setIsLoadingOlderMessages(false);
    oldestCursorRef.current = null;
    isPrependingOlderRef.current = false;
    lastBottomMessageIdRef.current = null;

    const loadInitialPageAndProfiles = async () => {
      try {
        // Step 1: Strictly fetch ONLY the latest 25 messages (`ascending: false` + `.limit(25)` reversed)
        const page = await fetchPaginatedDirectMessages({
          client: supabase,
          myId: userCleanId,
          partnerId: partnerCleanId,
          isGroup,
          limit: CHAT_PAGE_SIZE,
        });

        if (!isMounted) return;

        setHasMoreOlderMessages(page.hasMore);
        if (page.messages.length > 0) {
          const capped = page.messages.slice(-MAX_MEMORY_MESSAGES_PER_CHAT);
          oldestCursorRef.current = capped[0]?.createdAt || null;
          setMessages(capped);

          // Keep global inbox preview lightweight (update ONLY the latest single preview row for this partner)
          const newestMsg = capped[capped.length - 1];
          if (newestMsg) {
            setChatMessages((prev) => {
              const filtered = prev.filter((m) => {
                if (isGroup) {
                  return String(m.receiverId) !== partnerCleanId && String(m.conversationId) !== partnerCleanId;
                }
                const mPartner =
                  String(m.senderId) === userCleanId ? String(m.receiverId) : String(m.senderId);
                return mPartner !== partnerCleanId;
              });
              return [...filtered, newestMsg];
            });
          }

          requestAnimationFrame(() => scrollToBottom('auto'));
        }

        // Step 2: Lightweight two-step profile fetch for ONLY active partner / recent 25 message senders
        const uniqueUserIds = Array.from(
          new Set(
            [
              ...(isGroup ? [] : [partnerCleanId]),
              ...page.messages.flatMap((m) => [String(m.senderId || ''), String(m.receiverId || '')]),
            ].filter(
              (id) =>
                Boolean(id) &&
                id !== 'unknown' &&
                id !== 'undefined' &&
                id !== 'null' &&
                !id.startsWith('group_')
            )
          )
        );

        if (uniqueUserIds.length > 0) {
          const [evaUsersRes, profilesRes] = await Promise.allSettled([
            supabase
              .from('eva_users')
              .select('id, username, handle, avatar, avatar_url, level, email, bio, created_at')
              .in('id', uniqueUserIds),
            supabase
              .from('profiles')
              .select('id, username, avatar_url')
              .in('id', uniqueUserIds),
          ]);

          const mergedProfiles = new Map<string, any>();
          if (profilesRes.status === 'fulfilled' && Array.isArray(profilesRes.value.data)) {
            profilesRes.value.data.forEach((p: any) => {
              if (p?.id) mergedProfiles.set(String(p.id), p);
            });
          }
          if (evaUsersRes.status === 'fulfilled' && Array.isArray(evaUsersRes.value.data)) {
            evaUsersRes.value.data.forEach((u: any) => {
              if (u?.id) {
                const prev = mergedProfiles.get(String(u.id)) || {};
                mergedProfiles.set(String(u.id), { ...prev, ...u });
              }
            });
          }

          if (mergedProfiles.size > 0 && isMounted) {
            const normalizedProfiles = Array.from(mergedProfiles.values()).map((p: any) =>
              normalizeUser({
                ...p,
                avatar: stripBase64Url(p.avatar || p.avatar_url || '') || p.avatar,
              })
            );

            setUsers((prev) => {
              const userMap = new Map<string, EvaUser>();
              prev.forEach((u) => userMap.set(String(u.id), u));
              normalizedProfiles.forEach((u) => {
                const existing = userMap.get(String(u.id));
                userMap.set(String(u.id), existing ? { ...existing, ...u } : u);
              });
              return Array.from(userMap.values());
            });

            if (!isGroup) {
              const freshPartner = normalizedProfiles.find((u) => String(u.id) === partnerCleanId);
              if (freshPartner) {
                setActiveChatUser(freshPartner);
              }
            }
          }
        }
      } catch (err) {
        console.warn('DirectChatView paginated fetch error:', err);
      }
    };

    void loadInitialPageAndProfiles();

    // Step 3: Single Scoped Realtime Subscription ONLY for this active conversation
    const handleScopedRealtimeInsert = (payload: any) => {
      if (!isMounted || !payload?.new) return;
      const raw = payload.new;
      const incoming = normalizeMessage(raw);
      if (isNotificationPayload(incoming.text)) return;

      const incomingSender = String(incoming.senderId || raw.sender_id || '').trim().toLowerCase();
      const incomingReceiver = String(incoming.receiverId || raw.receiver_id || '').trim().toLowerCase();
      const incomingConv = String(
        incoming.conversationId || raw.conversation_id || raw.chat_id || ''
      )
        .trim()
        .toLowerCase();
      const targetPartner = partnerCleanId.toLowerCase();
      const targetMyId = userCleanId.toLowerCase();

      const matchesRoom = isGroup
        ? incomingReceiver === targetPartner || incomingConv === targetPartner
        : (incomingSender === targetMyId && incomingReceiver === targetPartner) ||
          (incomingSender === targetPartner && incomingReceiver === targetMyId);

      if (!matchesRoom) return;
      if (!isGroup && blockStatusRef.current !== 'none') return;

      if (incomingSender && incomingSender !== targetMyId && convId) {
        clearUserTyping(convId, String(incoming.senderId || raw.sender_id || '').trim());
      }

      setMessages((prev) => {
        const incomingText = String(incoming.text || '').trim();
        const incomingMedia = String(incoming.mediaUrl || (incoming as any).media_url || '').trim();
        const incomingTime = new Date(incoming.createdAt || 0).getTime();

        const isMatchingTemp = (m: any) => {
          if (!String(m.id).startsWith('temp-')) return false;
          const localText = String(m.text || m.content || '').trim();
          const localMedia = String(m.mediaUrl || m.media_url || '').trim();
          const localTime = new Date(m.createdAt || m.created_at || 0).getTime();
          const withinWindow = Math.abs(localTime - incomingTime) < 15000;
          if (!withinWindow) return false;
          if (incomingMedia && localMedia && incomingMedia === localMedia) return true;
          return Boolean(incomingText) && localText === incomingText;
        };

        const exactExists = prev.some((m) => String(m.id) === String(incoming.id));
        if (exactExists) return prev;

        const matchingTempIdx = prev.findIndex(isMatchingTemp);
        if (matchingTempIdx !== -1) {
          const next = [...prev];
          next[matchingTempIdx] = incoming;
          return next;
        }
        return [...prev, incoming].slice(-MAX_MEMORY_MESSAGES_PER_CHAT);
      });

      requestAnimationFrame(() => scrollToBottom('smooth'));
    };

    // Instant Realtime Sync for Permanent Message Deletion (vanishes immediately for recipient too)
    const handleScopedRealtimeDelete = (payload: any) => {
      if (!isMounted) return;
      const deletedId = String(payload?.old?.id || '');
      if (!deletedId) return;

      setMessages((prev) =>
        prev.some((m) => String(m.id) === deletedId)
          ? prev.filter((m) => String(m.id) !== deletedId)
          : prev
      );
      setChatMessages((prev) =>
        prev.some((m) => String(m.id) === deletedId)
          ? prev.filter((m) => String(m.id) !== deletedId)
          : prev
      );
      if (messagesCacheRef?.current?.[partnerCleanId]) {
        messagesCacheRef.current[partnerCleanId] = messagesCacheRef.current[partnerCleanId].filter(
          (m: any) => String(m?.id) !== deletedId
        );
      }
      try {
        if (convId) {
          const rawCached = localStorage.getItem(`eva_direct_messages_${convId}`);
          if (rawCached) {
            const parsed = JSON.parse(rawCached);
            if (Array.isArray(parsed)) {
              localStorage.setItem(
                `eva_direct_messages_${convId}`,
                JSON.stringify(parsed.filter((m: any) => String(m?.id) !== deletedId))
              );
            }
          }
        }
      } catch {}
      setReplyingToMessage((prev) => (prev && String(prev.id) === deletedId ? null : prev));
      setEditingMessage((prev) => (prev && String(prev.id) === deletedId ? null : prev));
      setSelectedContextMessage((prev) => {
        if (prev && String(prev.id) === deletedId) {
          setActionSheetStep('actions');
          return null;
        }
        return prev;
      });

      window.dispatchEvent(
        new CustomEvent('eva_message_deleted', { detail: { id: deletedId, messageId: deletedId } })
      );
    };

    const channelName = `chat_room_${userCleanId}_${partnerCleanId}`;
    let roomChannel = supabase.channel(channelName);

    if (isGroup) {
      roomChannel = roomChannel
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'eva_messages',
            filter: `receiver_id=eq.${partnerCleanId}`,
          },
          handleScopedRealtimeInsert
        )
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'messages',
            filter: `receiver_id=eq.${partnerCleanId}`,
          },
          handleScopedRealtimeInsert
        );
    } else {
      roomChannel = roomChannel
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'eva_messages',
            filter: `receiver_id=eq.${userCleanId}`,
          },
          handleScopedRealtimeInsert
        )
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'eva_messages',
            filter: `sender_id=eq.${userCleanId}`,
          },
          handleScopedRealtimeInsert
        )
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'messages',
            filter: `receiver_id=eq.${userCleanId}`,
          },
          handleScopedRealtimeInsert
        )
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'messages',
            filter: `sender_id=eq.${userCleanId}`,
          },
          handleScopedRealtimeInsert
        );
    }

    // Subscribe to DELETE events on both message tables (unfiltered by column so default Postgres replica identity delivers payload.old.id reliably)
    roomChannel = roomChannel
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'eva_messages',
        },
        handleScopedRealtimeDelete
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'messages',
        },
        handleScopedRealtimeDelete
      );

    roomChannel.subscribe();

    return () => {
      isMounted = false;
      void supabase.removeChannel(roomChannel);
      // Immediately clear per-chat memory on exit/switch so RAM stays flat across sessions
      setMessages([]);
      setHasMoreOlderMessages(false);
      setIsLoadingOlderMessages(false);
      oldestCursorRef.current = null;
      if (messagesCacheRef?.current) {
        delete messagesCacheRef.current[partnerCleanId];
      }
    };
  }, [
    activePartner?.id,
    partnerId,
    convId,
    currentUser?.id,
    myId,
    isGroup,
    supabaseConfig,
    setChatMessages,
    setUsers,
    setActiveChatUser,
    scrollToBottom,
    clearUserTyping,
    messagesCacheRef,
  ]);

  // Load older chunk of 25 messages ONLY when scrolling to the top (preserving exact scroll position)
  const handleScrollLoadOlder = useCallback(async () => {
    const el = scrollRef.current;
    if (
      !el ||
      el.scrollTop > 64 ||
      !hasMoreOlderMessages ||
      isLoadingOlderMessages ||
      !oldestCursorRef.current
    ) {
      return;
    }

    const partnerCleanId = safeId(activePartner?.id || partnerId);
    const userCleanId = safeId(currentUser?.id || myId);
    const supabase = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (!partnerCleanId || partnerCleanId === 'unknown' || !userCleanId || !supabase) return;

    const prevScrollHeight = el.scrollHeight;
    const prevScrollTop = el.scrollTop;
    isPrependingOlderRef.current = true;
    setIsLoadingOlderMessages(true);

    try {
      const olderPage = await fetchPaginatedDirectMessages({
        client: supabase,
        myId: userCleanId,
        partnerId: partnerCleanId,
        isGroup,
        limit: CHAT_PAGE_SIZE,
        beforeCreatedAt: oldestCursorRef.current,
      });

      setHasMoreOlderMessages(olderPage.hasMore);
      if (olderPage.messages.length > 0) {
        oldestCursorRef.current = olderPage.messages[0]?.createdAt || oldestCursorRef.current;
        setMessages((prev) => {
          const existingIds = new Set(prev.map((m) => String(m.id)));
          const uniqueOlder = olderPage.messages.filter((m) => !existingIds.has(String(m.id)));
          if (uniqueOlder.length === 0) return prev;
          return [...uniqueOlder, ...prev].slice(0, MAX_MEMORY_MESSAGES_PER_CHAT);
        });

        requestAnimationFrame(() => {
          const container = scrollRef.current;
          if (container) {
            container.scrollTop = container.scrollHeight - prevScrollHeight + prevScrollTop;
          }
          isPrependingOlderRef.current = false;
        });
      } else {
        isPrependingOlderRef.current = false;
      }
    } catch {
      isPrependingOlderRef.current = false;
    } finally {
      setIsLoadingOlderMessages(false);
    }
  }, [
    hasMoreOlderMessages,
    isLoadingOlderMessages,
    activePartner?.id,
    partnerId,
    currentUser?.id,
    myId,
    isGroup,
    supabaseConfig,
  ]);

  // Active typers in this conversation from centralized `bisho-typing` Broadcast engine
  const activeTypers = useMemo(() => {
    if (!convId) return [];
    return (typingUsersByChat[convId] || []).filter((entry) => String(entry.userId) !== myId);
  }, [typingUsersByChat, convId, myId]);

  const activeTypersCount = activeTypers.length;

  // Smart auto-scroll when typing bubble appears ONLY if user is already near the bottom
  useEffect(() => {
    if (activeTypersCount === 0) return;
    const container = scrollRef.current;
    if (!container) return;
    const distanceFromBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight;
    if (distanceFromBottom < 140) {
      requestAnimationFrame(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      });
    }
  }, [activeTypersCount]);

  // Dedicated channel strictly for @run AI typing broadcast
  useEffect(() => {
    if (!activePartner?.id || !currentUser?.id) return;

    const supabase = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (!supabase) return;

    const chatId = isGroup
      ? String(activePartner.id)
      : [currentUser.id, activePartner.id].sort().join('-');
    const runTypingChannel = supabase.channel(`typing:${chatId}`);
    runTypingChannelRef.current = runTypingChannel;

    runTypingChannel
      .on('broadcast', { event: 'run_typing' }, (payload) => {
        setIsRunTyping(Boolean(payload.payload?.isTyping));
      })
      .subscribe();

    return () => {
      if (runTypingChannelRef.current === runTypingChannel) {
        runTypingChannelRef.current = null;
      }
      setIsRunTyping(false);
      void supabase.removeChannel(runTypingChannel);
    };
  }, [activePartner?.id, currentUser?.id, isGroup, supabaseConfig]);

  // Stop local typing broadcast cleanly (on send, clear, 2500ms inactivity, or unmount/chat switch)
  const stopTypingBroadcast = useCallback(() => {
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
    if (isLocallyTypingRef.current && convId) {
      isLocallyTypingRef.current = false;
      lastTypingSentAtRef.current = 0;
      broadcastTyping({
        conversationId: convId,
        isTyping: false,
        isGroup,
      });
    }
  }, [convId, isGroup, broadcastTyping]);

  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = null;
      }
      if (isLocallyTypingRef.current && convId) {
        isLocallyTypingRef.current = false;
        lastTypingSentAtRef.current = 0;
        broadcastTyping({
          conversationId: convId,
          isTyping: false,
          isGroup,
        });
      }
    };
  }, [convId, isGroup, broadcastTyping]);

  // Smart throttled typing broadcast (immediate first true, then max once per 1500ms; auto-false after 2500ms)
  const handleTypingBroadcast = useCallback(
    (hasText: boolean) => {
      if (!currentUser?.id || !convId) return;

      if (!hasText) {
        stopTypingBroadcast();
        return;
      }

      const now = Date.now();
      if (!isLocallyTypingRef.current || now - lastTypingSentAtRef.current >= 1500) {
        isLocallyTypingRef.current = true;
        lastTypingSentAtRef.current = now;
        broadcastTyping({
          conversationId: convId,
          isTyping: true,
          isGroup,
        });
      }

      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
      typingTimeoutRef.current = setTimeout(() => {
        typingTimeoutRef.current = null;
        if (isLocallyTypingRef.current) {
          isLocallyTypingRef.current = false;
          lastTypingSentAtRef.current = 0;
          broadcastTyping({
            conversationId: convId,
            isTyping: false,
            isGroup,
          });
        }
      }, 2500);
    },
    [currentUser?.id, convId, isGroup, broadcastTyping, stopTypingBroadcast]
  );

  // Filter messages for this active chat room
  const roomMessages = useMemo(() => {
    const normalizedRealtime = messages
      .map(normalizeMessage)
      .filter((m) => !isNotificationPayload(m.text));

    const fromContext = chatMessages
      .filter((m) => !isNotificationPayload(m.text))
      .filter((m) => {
        if (isGroup) {
          return (
            String(m.receiverId) === partnerId ||
            String(m.conversationId) === partnerId
          );
        }
        return (
          (String(m.senderId) === myId && String(m.receiverId) === partnerId) ||
          (String(m.senderId) === partnerId && String(m.receiverId) === myId) ||
          (m.conversationId && m.conversationId === convId)
        );
      });

    return [...fromContext, ...normalizedRealtime].sort(
      (a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()
    );
  }, [chatMessages, messages, myId, partnerId, convId, isGroup]);

  // UI Render-Level Deduplication + Strict DOM/Memory Cap (max 120 bubbles rendered)
  const uniqueDisplayMessages = useMemo(() => {
    const deduped = roomMessages.filter((msg, index, self) => {
      return index === self.findIndex((m) => {
        if (m.id === msg.id) return true;
        const msgSender = String(msg.senderId || (msg as any).sender_id || '');
        const mSender = String(m.senderId || (m as any).sender_id || '');
        const sameSender = mSender === msgSender;

        const msgText = (msg.text || (msg as any).content || '').trim();
        const mText = (m.text || (m as any).content || '').trim();
        const sameContent = mText === msgText;

        const msgTime = new Date(msg.createdAt || (msg as any).created_at || 0).getTime();
        const mTime = new Date(m.createdAt || (m as any).created_at || 0).getTime();
        const timeDiff = Math.abs(mTime - msgTime);

        return sameSender && sameContent && timeDiff < 4000;
      });
    });
    return deduped.slice(-MAX_MEMORY_MESSAGES_PER_CHAT);
  }, [roomMessages]);

  // Keep a live ref of recent messages for @run context snapshots
  uniqueDisplayMessagesRef.current = uniqueDisplayMessages;

  // Scroll to bottom ONLY when a new message arrives at the bottom (NEVER jump on scroll-up pagination)
  useEffect(() => {
    if (isPrependingOlderRef.current) return;
    const latestId =
      uniqueDisplayMessages.length > 0
        ? String(uniqueDisplayMessages[uniqueDisplayMessages.length - 1]?.id || '')
        : null;
    const bottomChanged = latestId !== lastBottomMessageIdRef.current;
    lastBottomMessageIdRef.current = latestId;

    if (!bottomChanged && !isRunTyping) return;
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [uniqueDisplayMessages, isRunTyping]);

  // Clear local ephemeral blocked messages when switching conversations
  useEffect(() => {
    setLocalBlockedMessages([]);
  }, [convId]);

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else {
      goBack();
    }
  };

  const usersByIdMap = useMemo(() => {
    const map = new Map<string, EvaUser>();
    for (const u of users) {
      map.set(String(u.id), u);
    }
    return map;
  }, [users]);

  const groupOnlineCount = useMemo(() => {
    if (!isGroup) return 0;
    return participants.filter((p) => {
      const uid = String(p.user_id || p.id);
      if (uid === myId) return true;
      const u = usersByIdMap.get(uid);
      return u ? isUserOnline(u) : false;
    }).length;
  }, [isGroup, participants, myId, usersByIdMap, isUserOnline]);

  const handleOpenSenderProfile = useCallback(
    (senderId: string) => {
      const cleanId = String(senderId || '').trim();
      if (!cleanId || cleanId === 'undefined' || cleanId === 'null') return;
      const resolvedUser = usersByIdMap.get(cleanId);
      openUserProfile(resolvedUser || cleanId);
    },
    [usersByIdMap, openUserProfile]
  );

  // 2. Send Message Logic
  const handleSendMessage = useCallback(
    async (
      eOrText?: React.FormEvent | string,
      attachedMediaUrl?: string,
      explicitMessageType?: 'text' | 'image' | 'audio' | 'video'
    ) => {
      if (eOrText && typeof eOrText !== 'string' && 'preventDefault' in eOrText) {
        eOrText.preventDefault();
      }

      if (!canSend) {
        showToast('المجموعة مجمدة بواسطة المشرف', undefined, 'error');
        return;
      }

      if (
        !isGroup &&
        (blockStatus !== 'none' ||
          blockStatusRef.current !== 'none' ||
          isBlockedByMe(partnerId) ||
          hasBlockedMe(partnerId))
      ) {
        showToast('لا يمكنك إرسال رسائل لهذا الحساب', undefined, 'error');
        return;
      }

      const rawText = typeof eOrText === 'string' ? eOrText : '';
      const rawUserTrimmed = (rawText || '').trim();
      let trimmed = rawUserTrimmed;
      let finalMediaUrl = (attachedMediaUrl || '').trim();

      if ((!trimmed && !finalMediaUrl) || !currentUser) return;
      stopTypingBroadcast();

      const isTextComposerSubmit =
        typeof eOrText === 'string' && !attachedMediaUrl && !explicitMessageType;

      const isPlainTextSubmission =
        !finalMediaUrl &&
        (!explicitMessageType || explicitMessageType === 'text') &&
        !rawUserTrimmed.startsWith('data:') &&
        !rawUserTrimmed.startsWith('blob:') &&
        !rawUserTrimmed.startsWith('https://res.cloudinary.com/');

      // Anti-bypass local profanity check BEFORE any edit, reply wrap, optimistic state, DB write, or broadcast
      if (isPlainTextSubmission && containsProfanity(rawUserTrimmed)) {
        setReplyingToMessage(null);
        setEditingMessage(null);
        pushLocalBlockedMessage(rawUserTrimmed);
        return;
      }

      if (isTextComposerSubmit && editingMessage) {
        editChatMessage(editingMessage.id, trimmed);
        setEditingMessage(null);
        return;
      }

      if (isTextComposerSubmit && replyingToMessage) {
        const cleanReplyPreview = stripRunAiReplyPrefix(replyingToMessage.text || '');
        trimmed = `↩️ رد على "${cleanReplyPreview.slice(0, 30)}...":\n${trimmed}`;
      }

      if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
        try {
          const isVideoOrAudio = trimmed.startsWith('data:video/') || trimmed.startsWith('data:audio/');
          const cloudUrl = await ensureCloudinaryUrl(trimmed, isVideoOrAudio ? 'video' : 'image');
          if (!cloudUrl) {
            showToast('فشل رفع الوسائط إلى Cloudinary', undefined, 'error');
            return;
          }
          trimmed = cloudUrl;
          finalMediaUrl = cloudUrl;
        } catch (err: any) {
          console.error('Error uploading chat media to Cloudinary:', err);
          showToast('فشل رفع الوسائط إلى Cloudinary', err?.message, 'error');
          return;
        }
      }

      if (finalMediaUrl && (finalMediaUrl.startsWith('data:') || finalMediaUrl.startsWith('blob:'))) {
        try {
          const isVideoOrAudio = finalMediaUrl.startsWith('data:video/') || finalMediaUrl.startsWith('data:audio/');
          const cloudUrl = await ensureCloudinaryUrl(finalMediaUrl, isVideoOrAudio ? 'video' : 'image');
          if (!cloudUrl) {
            showToast('فشل رفع الوسائط إلى Cloudinary', undefined, 'error');
            return;
          }
          finalMediaUrl = cloudUrl;
        } catch (err: any) {
          console.error('Error uploading chat media to Cloudinary:', err);
          showToast('فشل رفع الوسائط إلى Cloudinary', err?.message, 'error');
          return;
        }
      }

      if (!finalMediaUrl && trimmed.startsWith('https://res.cloudinary.com/')) {
        finalMediaUrl = trimmed;
      }
      if (!trimmed && finalMediaUrl) {
        trimmed = finalMediaUrl;
      }

      const resolvedMessageType =
        explicitMessageType ||
        (finalMediaUrl.includes('/voices/') || /\.(webm|mp3|wav|ogg|m4a)([?#]|$)/i.test(finalMediaUrl || trimmed)
          ? 'audio'
          : finalMediaUrl
          ? 'image'
          : 'text');

      const nowIso = new Date().toISOString();
      const tempId = 'temp-' + Date.now();

      // Fallback rollback if DB trigger rejects with PROFANITY_DETECTED: remove optimistic message & show local blocked bubble only
      const rollbackBlockedMessage = () => {
        setMessages((prev) => prev.filter((m) => String(m.id) !== tempId));
        setChatMessages((prev) => {
          const updated = prev.filter((m) => String(m.id) !== tempId);
          try {
            localStorage.setItem(`eva_direct_messages_${convId}`, JSON.stringify(updated));
          } catch {}
          return updated;
        });
        setReplyingToMessage(null);
        setEditingMessage(null);
        pushLocalBlockedMessage(rawUserTrimmed || trimmed);
      };

      // Secondary guard if message type resolved to text
      if (resolvedMessageType === 'text' && containsProfanity(trimmed)) {
        setReplyingToMessage(null);
        setEditingMessage(null);
        pushLocalBlockedMessage(rawUserTrimmed || trimmed);
        return;
      }

      const messageData = {
        sender_id: currentUser.id,
        receiver_id: activePartner.id,
        content: trimmed,
        created_at: nowIso,
      };

      // Optimistic UI update
      setMessages((prev) => [
        ...prev,
        {
          ...messageData,
          id: tempId,
          message_type: resolvedMessageType,
          ...(finalMediaUrl ? { media_url: finalMediaUrl } : {}),
        },
      ]);

      const optimisticMsg: EvaChatMessage = {
        id: tempId,
        senderId: myId,
        receiverId: partnerId,
        conversationId: convId,
        text: trimmed,
        mediaUrl: finalMediaUrl || undefined,
        media_url: finalMediaUrl || undefined,
        messageType: resolvedMessageType,
        message_type: resolvedMessageType,
        createdAt: nowIso,
        isRead: false,
        reactions: {},
      };

      setChatMessages((prev) => {
        const updated = [...prev, optimisticMsg];
        try {
          localStorage.setItem(`eva_direct_messages_${convId}`, JSON.stringify(updated));
        } catch {}
        return updated;
      });

      if (isTextComposerSubmit) {
        setReplyingToMessage(null);
        setEditingMessage(null);
      }

      // Send to DB (Primary: eva_messages, Fallback: messages)
      const supabase = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
      if (supabase) {
        const evaInsertPayload: Record<string, any> = {
          ...messageData,
          text: trimmed || finalMediaUrl,
          conversation_id: isGroup ? partnerId : convId,
          is_read: false,
        };

        const broadcastPayload: Record<string, any> = {
          ...evaInsertPayload,
          message_type: resolvedMessageType,
          ...(finalMediaUrl ? { media_url: finalMediaUrl } : {}),
        };

        const applyInsertedRowId = (insertedRow: any) => {
          if (!insertedRow?.id) return;
          const realId = String(insertedRow.id);
          const normalizedRow = normalizeMessage(insertedRow);
          setMessages((prev) => {
            if (prev.some((m) => String(m.id) === realId)) {
              return prev.filter((m) => String(m.id) !== tempId);
            }
            return prev.map((m) =>
              String(m.id) === tempId ? { ...m, ...insertedRow, id: realId } : m
            );
          });
          setChatMessages((prev) => {
            const updated = prev.some((m) => String(m.id) === realId)
              ? prev.filter((m) => String(m.id) !== tempId)
              : prev.map((m) =>
                  String(m.id) === tempId ? { ...m, ...normalizedRow, id: realId } : m
                );
            try {
              localStorage.setItem(`eva_direct_messages_${convId}`, JSON.stringify(updated));
            } catch {}
            return updated;
          });
        };

        const { data: evaInserted, error: evaError } = await supabase
          .from('eva_messages')
          .insert([evaInsertPayload])
          .select('*')
          .maybeSingle();

        if (!evaError) {
          applyInsertedRowId(evaInserted);
        } else {
          if (isProfanityError(evaError)) {
            rollbackBlockedMessage();
            return;
          }

          const { data: evaBaseInserted, error: evaBaseError } = await supabase
            .from('eva_messages')
            .insert([messageData])
            .select('*')
            .maybeSingle();
          if (!evaBaseError) {
            applyInsertedRowId(evaBaseInserted);
          } else {
            if (isProfanityError(evaBaseError)) {
              rollbackBlockedMessage();
              return;
            }

            const { data: msgInserted, error: msgError } = await supabase
              .from('messages')
              .insert([evaInsertPayload])
              .select('*')
              .maybeSingle();
            if (!msgError) {
              applyInsertedRowId(msgInserted);
            } else {
              if (isProfanityError(msgError)) {
                rollbackBlockedMessage();
                return;
              }
              const { data: msgBaseInserted, error: msgBaseError } = await supabase
                .from('messages')
                .insert([messageData])
                .select('*')
                .maybeSingle();
              if (!msgBaseError) {
                applyInsertedRowId(msgBaseInserted);
              } else {
                if (isProfanityError(msgBaseError)) {
                  rollbackBlockedMessage();
                  return;
                }
                if (msgBaseError.code !== '42501') {
                  console.warn('Message insert fallback note:', msgBaseError.message);
                }
              }
            }
          }
        }

        // Only broadcast after database profanity trigger check succeeds
        sendGlobalChatBroadcast(supabase, broadcastPayload);
      }

      // 3. Smart @run / run@ In-Chat AI Trigger (Visible to BOTH users in the exact same 1-on-1 DM)
      if (resolvedMessageType === 'text' && hasRunMention(trimmed) && !runTriggerInFlightRef.current) {
        runTriggerInFlightRef.current = true;

        const broadcastRunTyping = (typingState: boolean) => {
          setIsRunTyping(typingState);
          if (!runTypingChannelRef.current) return;
          try {
            void runTypingChannelRef.current.send({
              type: 'broadcast',
              event: 'run_typing',
              payload: { isTyping: typingState },
            });
          } catch {}
        };

        broadcastRunTyping(true);

        void (async () => {
          try {
            const myDisplayName = getUserDisplayName(currentUser, currentUser.username || 'مستخدم 1');
            const partnerDisplayName = getUserDisplayName(activePartner, activePartner.username || 'مستخدم 2');

            // Build last 10 labeled messages so Rin understands the full conversation between both users
            const recentSnapshot = uniqueDisplayMessagesRef.current
              .filter((m) => m && !isNotificationPayload(m.text))
              .slice(-10);

            const historyForGemini: GeminiFailoverMessage[] = recentSnapshot
              .map((m) => {
                const rawMsgContent = String(m.text || (m as any).content || '').trim();
                if (!rawMsgContent) return null;

                if (isRunAiReply(rawMsgContent)) {
                  const cleanRunText = stripRunAiReplyPrefix(rawMsgContent);
                  return cleanRunText
                    ? ({ role: 'model', text: cleanRunText } as GeminiFailoverMessage)
                    : null;
                }

                const senderIdKey = String(m.senderId || (m as any).sender_id || '').trim();
                let speakerLabel = partnerDisplayName;
                if (senderIdKey === myId) {
                  speakerLabel = myDisplayName;
                } else if (isGroup) {
                  const p = usersByIdMap.get(senderIdKey);
                  speakerLabel = (m as any).sender_name || (p ? getUserDisplayName(p) : 'عضو');
                }

                const cleanContent = isImageMessage(rawMsgContent)
                  ? '[صورة]'
                  : isAudioMessage(m)
                  ? '[رسالة صوتية]'
                  : rawMsgContent;

                return {
                  role: 'user',
                  text: `${speakerLabel}: ${cleanContent}`,
                } as GeminiFailoverMessage;
              })
              .filter((item): item is GeminiFailoverMessage => Boolean(item));

            const aiReplyRaw = await executeWithGeminiFailover({
              mode: 'dm_run_mention',
              messages: historyForGemini,
              userMessage: `${myDisplayName}: ${trimmed}`,
              participants: {
                senderName: myDisplayName,
                partnerName: partnerDisplayName,
                isGroup,
              },
            });

            const cleanAiReply = stripRunAiReplyPrefix(aiReplyRaw).trim();
            if (!cleanAiReply) return;

            const prefixedContent = `${RUN_AI_REPLY_PREFIX}${cleanAiReply}`;
            const replyIso = new Date().toISOString();
            const replyTempId = `temp-run-${Date.now()}`;

            // Guaranteed 1-on-1 DM visibility & RLS compliance:
            // Save using the EXACT same sender_id & receiver_id (and conversation_id) of the active DM
            const runMessageData = {
              sender_id: currentUser.id,
              receiver_id: activePartner.id,
              content: prefixedContent,
              created_at: replyIso,
            };

            const runOptimisticMsg: EvaChatMessage = {
              id: replyTempId,
              senderId: myId,
              receiverId: partnerId,
              conversationId: convId,
              text: prefixedContent,
              messageType: 'text',
              message_type: 'text',
              createdAt: replyIso,
              isRead: false,
              reactions: {},
            };

            setMessages((prev) => [
              ...prev,
              {
                ...runMessageData,
                id: replyTempId,
                text: prefixedContent,
                message_type: 'text',
              },
            ]);

            setChatMessages((prev) => {
              const updated = [...prev, runOptimisticMsg];
              try {
                localStorage.setItem(`eva_direct_messages_${convId}`, JSON.stringify(updated));
              } catch {}
              return updated;
            });

            if (supabase) {
              const runExtendedPayload: Record<string, any> = {
                ...runMessageData,
                text: prefixedContent,
                conversation_id: isGroup ? partnerId : convId,
                is_read: false,
              };

              const { error: runEvaErr } = await supabase.from('eva_messages').insert([runExtendedPayload]);
              if (runEvaErr) {
                const { error: runEvaBaseErr } = await supabase.from('eva_messages').insert([runMessageData]);
                if (runEvaBaseErr) {
                  const { error: runMsgErr } = await supabase.from('messages').insert([runExtendedPayload]);
                  if (runMsgErr) {
                    const { error: runMsgBaseErr } = await supabase.from('messages').insert([runMessageData]);
                    if (runMsgBaseErr && runMsgBaseErr.code !== '42501') {
                      console.warn('Rin DM reply insert fallback note:', runMsgBaseErr.message);
                    }
                  }
                }
              }

              sendGlobalChatBroadcast(supabase, {
                ...runExtendedPayload,
                message_type: 'text',
              });
            }
          } catch (runErr) {
            console.warn('@run DM reply error:', runErr);
          } finally {
            broadcastRunTyping(false);
            runTriggerInFlightRef.current = false;
          }
        })();
      }
    },
    [
      canSend,
      isGroup,
      currentUser,
      activePartner,
      editingMessage,
      replyingToMessage,
      editChatMessage,
      myId,
      partnerId,
      convId,
      usersByIdMap,
      setChatMessages,
      supabaseConfig,
      sendChatMessage,
      stopTypingBroadcast,
      showToast,
      pushLocalBlockedMessage,
    ]
  );

  const handleSubmitText = useCallback(
    (text: string) => {
      void handleSendMessage(text);
    },
    [handleSendMessage]
  );

  // Auto-open BishoCamera immediately if the user tapped a quick camera icon from the chat list
  useEffect(() => {
    if (partnerId && consumeAutoOpenCameraForChat(partnerId)) {
      setIsBishoCameraOpen(true);
    }
  }, [partnerId]);

  const handleCameraClick = useCallback(() => {
    setIsBishoCameraOpen(true);
  }, []);

  const handleBishoCameraMediaSent = useCallback(
    async (payload: { mediaUrl: string; mediaType: 'image' | 'video'; caption: string }) => {
      const contentText = payload.caption
        ? `${payload.mediaUrl}\n${payload.caption}`
        : payload.mediaUrl;
      await handleSendMessage(contentText, payload.mediaUrl, payload.mediaType);
    },
    [handleSendMessage]
  );

  const handleBishoCameraMediaBlocked = useCallback(
    (blockedPlaceholder: string, reasonAr: string) => {
      pushLocalBlockedMessage(blockedPlaceholder, reasonAr);
    },
    [pushLocalBlockedMessage]
  );

  const handleToggleStickerMenu = useCallback(() => {
    setIsStickerMenuOpen((prev) => !prev);
  }, []);

  const handleContextMenuOpen = useCallback((msg: EvaChatMessage) => {
    setActionSheetStep('actions');
    setSelectedContextMessage(msg);
  }, []);

  const handleOpenStoryFromMessage = useCallback(
    (msg: EvaChatMessage, isMine: boolean, storyMediaUrl: string) => {
      const authorId = String(isMine ? activePartner.id : currentUser?.id || 'usr-1');
      setActiveStory({
        id: String((msg as any).story_id || (msg as any).storyId || msg.id),
        mediaUrl: storyMediaUrl,
        authorId: authorId,
        createdAt: new Date().toISOString(),
        author: {
          id: authorId,
          username: isMine ? activePartner.username : currentUser?.username || 'مستخدم вιѕнσ',
          email: 'user@eva.social',
          bio: '',
          avatar: isMine ? activePartner.avatar : currentUser?.avatar || '',
          avatar_url: isMine ? activePartner.avatar : currentUser?.avatar || '',
          handle: isMine ? `@${activePartner.username}` : currentUser?.handle || '@user',
          xp: 100,
          level: 1,
          role: 'user',
          status: 'active',
          is_banned: false,
          isVerified: false,
          isVip: false,
          createdAt: new Date().toISOString(),
          lastActiveAt: new Date().toISOString(),
          stats: { postsCount: 0, commentsCount: 0, followersCount: 0, followingCount: 0, likesReceived: 0 },
          badges: [],
        },
      });
    },
    [activePartner.avatar, activePartner.id, activePartner.username, currentUser?.avatar, currentUser?.handle, currentUser?.id, currentUser?.username, setActiveStory]
  );

  const handleNavigateSharedMedia = useCallback(
    (type: 'post' | 'reel', id: string) => {
      setActiveChatId(null);
      setActiveChatUser(null);
      if (type === 'reel') {
        setSelectedReelId(id);
        setActiveTab('reels');
      } else {
        if (setSelectedPostId) setSelectedPostId(id);
        setActiveTab('feed');
      }
    },
    [setActiveChatId, setActiveChatUser, setActiveTab, setSelectedPostId, setSelectedReelId]
  );

  const handleViewFullImage = useCallback((url: string) => {
    setViewingFullImage(url);
  }, []);

  // Double Tap for Red Heart Reaction (❤️) + Single Tap Timestamp Toggle (non-conflicting)
  const handleMessageDoubleTap = useCallback(
    (msg: EvaChatMessage, e: React.MouseEvent) => {
      const now = Date.now();
      const last = lastTapRef.current;

      if (last && last.id === msg.id && now - last.time < 320) {
        e.preventDefault();
        e.stopPropagation();
        lastTapRef.current = null;
        if (singleTapTimerRef.current) {
          clearTimeout(singleTapTimerRef.current);
          singleTapTimerRef.current = null;
        }

        // Trigger popping heart animation
        setPoppingHeartMsgId(msg.id);
        setTimeout(() => setPoppingHeartMsgId(null), 900);

        // Toggle heart reaction
        setLocalReactions((prev) => {
          const currentMsgReactions = prev[msg.id] || {};
          const alreadyReacted = currentMsgReactions[myId] === '❤️';
          const updatedMsgReactions = { ...currentMsgReactions };

          if (alreadyReacted) {
            delete updatedMsgReactions[myId];
          } else {
            updatedMsgReactions[myId] = '❤️';
          }

          const next = { ...prev, [msg.id]: updatedMsgReactions };
          try {
            localStorage.setItem(reactionsStorageKey, JSON.stringify(next));
          } catch {}
          return next;
        });

        // Update chatMessages state optimistically
        setChatMessages((prev) =>
          prev.map((m) => {
            if (m.id === msg.id) {
              const currentReactions = m.reactions || {};
              const alreadyReacted = currentReactions[myId] === '❤️';
              const nextReactions = { ...currentReactions };
              if (alreadyReacted) {
                delete nextReactions[myId];
              } else {
                nextReactions[myId] = '❤️';
              }
              return { ...m, reactions: nextReactions };
            }
            return m;
          })
        );
      } else {
        lastTapRef.current = { id: msg.id, time: now };
        if (singleTapTimerRef.current) {
          clearTimeout(singleTapTimerRef.current);
        }
        singleTapTimerRef.current = setTimeout(() => {
          singleTapTimerRef.current = null;
          setExpandedTimestampMsgId((prev) => (prev === msg.id ? null : msg.id));
        }, 280);
      }
    },
    [myId, reactionsStorageKey, setChatMessages]
  );

  // Smooth Instagram-style Horizontal Swipe-to-Reveal Timestamps (zero React re-renders during drag)
  const applySwipeOffset = useCallback((offsetX: number, withSpring: boolean) => {
    const el = scrollRef.current;
    if (!el) return;
    if (withSpring) {
      el.classList.add('swipe-spring-active');
    } else {
      el.classList.remove('swipe-spring-active');
    }
    const clamped = Math.max(-60, Math.min(60, offsetX));
    const progress = Math.min(1, Math.abs(clamped) / 48);
    el.style.setProperty('--swipe-x', `${clamped}px`);
    el.style.setProperty('--swipe-left-opacity', clamped > 4 ? String(progress) : '0');
    el.style.setProperty('--swipe-right-opacity', clamped < -4 ? String(progress) : '0');
  }, []);

  const handleListTouchStart = useCallback((e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    swipeGestureRef.current = {
      startX: t.clientX,
      startY: t.clientY,
      active: true,
      locked: 'none',
    };
  }, []);

  const handleListTouchMove = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      const g = swipeGestureRef.current;
      if (!g.active || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - g.startX;
      const dy = t.clientY - g.startY;

      if (g.locked === 'none') {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
          g.locked = 'vertical';
          return;
        }
        if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.15) {
          g.locked = 'horizontal';
        } else {
          return;
        }
      }

      if (g.locked === 'horizontal') {
        // Smooth swipe-to-reveal clamped strictly to 60px
        const sign = dx >= 0 ? 1 : -1;
        const absDx = Math.abs(dx);
        const damped = absDx <= 60 ? absDx : 60;
        applySwipeOffset(sign * damped, false);
      }
    },
    [applySwipeOffset]
  );

  const handleListTouchEnd = useCallback(() => {
    const g = swipeGestureRef.current;
    if (!g.active) return;
    g.active = false;
    if (g.locked === 'horizontal') {
      applySwipeOffset(0, true);
    }
    g.locked = 'none';
  }, [applySwipeOffset]);

  // Media Upload Handler (Moderates BOTH images & videos via Gemini Vision BEFORE upload)
  const handleImageUpload = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;

      const isVideo = file.type.startsWith('video/');
      const isImage = file.type.startsWith('image/');
      if (!isVideo && !isImage) {
        showToast('يرجى اختيار صورة أو فيديو صالح', undefined, 'warning');
        return;
      }

      setIsCheckingChatMedia(true);
      try {
        const modResult = await moderateMediaBeforeUpload(file, 'chat');
        setIsCheckingChatMedia(false);

        if (modResult.decision === 'reject' || modResult.confidence >= 75) {
          // Cancel upload & send completely — show sender-only ephemeral blocked bubble
          pushLocalBlockedMessage(
            isVideo ? '[فيديو محظور]' : '[صورة محظورة]',
            modResult.reason_ar || 'تم حظر الوسائط لمخالفة سياسة المحتوى'
          );
          return;
        }

        const cloudinaryUrl = isVideo
          ? await uploadVideoToCloudinary(file)
          : await uploadImageToCloudinary(file);
        if (cloudinaryUrl && cloudinaryUrl.startsWith('https://res.cloudinary.com/')) {
          await handleSendMessage(cloudinaryUrl, cloudinaryUrl, isVideo ? 'video' : 'image');
        }
      } catch (err: any) {
        setIsCheckingChatMedia(false);
        console.error('Error uploading chat media to Cloudinary:', err);
        showToast('فشل رفع الوسائط إلى السحابة', err?.message, 'error');
      }
    },
    [handleSendMessage, pushLocalBlockedMessage, showToast]
  );

  // Voice Note Recording: Upload Blob to Supabase Storage bucket `voices` & send audio message
  const uploadAndSendRecordedVoice = useCallback(
    async (audioBlob: Blob, recordedDurationSecs: number) => {
      if (!currentUser?.id) return;
      setIsUploadingAudio(true);

      try {
        const timestamp = Date.now();
        const safeDuration = Math.max(1, Math.round(recordedDurationSecs || 1));
        const filePath = `${currentUser.id}/${timestamp}.webm`;
        const audioFile = new File([audioBlob], `${timestamp}.webm`, {
          type: 'audio/webm',
        });

        let publicAudioUrl = '';
        const supabase = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();

        if (supabase) {
          // 1. Upload to Supabase Storage bucket 'voices' as requested
          let { error: uploadError } = await supabase.storage
            .from('voices')
            .upload(filePath, audioFile, {
              contentType: 'audio/webm',
              upsert: true,
            });

          // If bucket 'voices' does not exist yet, attempt to create it and retry
          if (uploadError) {
            try {
              await supabase.storage.createBucket('voices', { public: true });
              const retryRes = await supabase.storage
                .from('voices')
                .upload(filePath, audioFile, {
                  contentType: 'audio/webm',
                  upsert: true,
                });
              uploadError = retryRes.error;
            } catch {}
          }

          if (!uploadError) {
            const { data: urlData } = supabase.storage.from('voices').getPublicUrl(filePath);
            if (urlData?.publicUrl) {
              publicAudioUrl = urlData.publicUrl;
            }
          } else {
            // Secondary Supabase bucket fallback if 'voices' has strict RLS on this project
            for (const fallbackBucket of ['chat_images', 'posts', 'stories']) {
              const { error: fbErr } = await supabase.storage
                .from(fallbackBucket)
                .upload(`voices/${filePath}`, audioFile, {
                  contentType: 'audio/webm',
                  upsert: true,
                });
              if (!fbErr) {
                const { data: fbUrlData } = supabase.storage
                  .from(fallbackBucket)
                  .getPublicUrl(`voices/${filePath}`);
                if (fbUrlData?.publicUrl) {
                  publicAudioUrl = fbUrlData.publicUrl;
                  break;
                }
              }
            }
          }
        }

        // Tertiary fallback to Cloudinary video/audio endpoint if Supabase Storage is unreachable
        if (!publicAudioUrl) {
          const cloudAudioUrl = await uploadVideoToCloudinary(audioFile);
          if (cloudAudioUrl) {
            publicAudioUrl = cloudAudioUrl;
          }
        }

        if (!publicAudioUrl) {
          showToast('تعذر رفع التسجيل الصوتي', 'يرجى التحقق من صلاحيات التخزين في Supabase', 'error');
          return;
        }

        // Append exact recorded duration so both sender and receiver display the accurate duration immediately
        const urlWithDuration = `${publicAudioUrl}${
          publicAudioUrl.includes('?') ? '&' : '?'
        }d=${safeDuration}`;

        await handleSendMessage(urlWithDuration, urlWithDuration, 'audio');
      } catch (err: any) {
        console.error('Error uploading voice note:', err);
        showToast('فشل إرسال الرسالة الصوتية', err?.message, 'error');
      } finally {
        setIsUploadingAudio(false);
      }
    },
    [currentUser?.id, supabaseConfig, handleSendMessage, showToast]
  );

  const stopRecordingResources = useCallback(() => {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (audioStreamRef.current) {
      audioStreamRef.current.getTracks().forEach((track) => track.stop());
      audioStreamRef.current = null;
    }
    setIsRecordingAudio(false);
    setRecordingDuration(0);
  }, []);

  const startVoiceRecording = async () => {
    if (!canSend) {
      showToast('المجموعة مجمدة بواسطة المشرف', undefined, 'error');
      return;
    }
    if (isRecordingAudio || isUploadingAudio) return;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showToast('التسجيل الصوتي غير مدعوم في هذا المتصفح', undefined, 'error');
      return;
    }

    try {
      setIsStickerMenuOpen(false);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioStreamRef.current = stream;
      audioChunksRef.current = [];
      shouldSendAudioRef.current = false;

      const supportedMimeType =
        typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';

      const recorder = supportedMimeType
        ? new MediaRecorder(stream, { mimeType: supportedMimeType })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const shouldSend = shouldSendAudioRef.current;
        const elapsedMs = Date.now() - recordingStartTimeRef.current;
        const exactSeconds = Math.max(1, Math.round(elapsedMs / 1000));
        const chunks = [...audioChunksRef.current];
        audioChunksRef.current = [];
        stopRecordingResources();

        if (shouldSend && chunks.length > 0) {
          const audioBlob = new Blob(chunks, { type: supportedMimeType || 'audio/webm' });
          if (audioBlob.size > 0) {
            void uploadAndSendRecordedVoice(audioBlob, exactSeconds);
          }
        }
      };

      recordingStartTimeRef.current = Date.now();
      recorder.start(200);
      setIsRecordingAudio(true);
      setRecordingDuration(0);

      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
      }
      recordingTimerRef.current = setInterval(() => {
        const elapsed = Math.floor((Date.now() - recordingStartTimeRef.current) / 1000);
        setRecordingDuration(elapsed);
      }, 250);
    } catch (err: any) {
      console.error('Microphone access error:', err);
      stopRecordingResources();
      showToast(
        'تعذر الوصول إلى الميكروفون',
        'يرجى السماح بصلاحية الميكروفون في المتصفح لتسجيل الرسائل الصوتية.',
        'error'
      );
    }
  };

  const cancelVoiceRecording = () => {
    shouldSendAudioRef.current = false;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {}
    } else {
      stopRecordingResources();
    }
  };

  const confirmAndSendVoiceRecording = () => {
    shouldSendAudioRef.current = true;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        stopRecordingResources();
      }
    } else {
      stopRecordingResources();
    }
  };

  // Handle sending OpenMoji sticker
  const handleSendSticker = async (stickerHex: string) => {
    if (!canSend) {
      showToast('المجموعة مجمدة بواسطة المشرف', undefined, 'error');
      return;
    }
    const hex = stickerHex.trim().toUpperCase();
    try {
      const saved = localStorage.getItem('eva_recent_stickers');
      const prev: string[] = saved ? JSON.parse(saved) : [];
      const updated = [hex, ...prev.filter((h) => String(h).toUpperCase() !== hex)].slice(0, 10);
      localStorage.setItem('eva_recent_stickers', JSON.stringify(updated));
    } catch {}
    const cdnUrl = `https://cdn.jsdelivr.net/npm/openmoji@latest/color/png/${hex}.png`;
    setIsStickerMenuOpen(false);
    await handleSendMessage(cdnUrl, cdnUrl, 'image');
  };

  // Fetch video stickers from Supabase Storage 'stickers' bucket
  useEffect(() => {
    let isMounted = true;
    const fetchStorageStickers = async () => {
      try {
        const client = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
        const { data: files, error } = await client.storage.from('stickers').list();
        if (!error && files && files.length > 0 && isMounted) {
          const loaded: SoundStickerItem[] = files
            .filter((f) => f.name.endsWith('.mp4') || f.name.endsWith('.webm'))
            .map((f, idx) => {
              const { data } = client.storage.from('stickers').getPublicUrl(f.name);
              const finalUrl = data.publicUrl.includes('#') ? data.publicUrl : `${data.publicUrl}#sticker_money`;
              return {
                id: f.id || `storage-${idx}-${f.name}`,
                url: finalUrl,
                title: f.name.replace(/_/g, ' ').replace(/\.(mp4|webm)$/i, ''),
              };
            });

          if (loaded.length > 0) {
            setSoundStickers((prev) => {
              const map = new Map<string, SoundStickerItem>();
              DEFAULT_SOUND_STICKERS.forEach((s) => map.set(s.url, s));
              prev.forEach((s) => map.set(s.url, s));
              loaded.forEach((s) => map.set(s.url, s));
              const combined = Array.from(map.values());
              try {
                localStorage.setItem('eva_sound_stickers', JSON.stringify(combined));
              } catch {}
              return combined;
            });
          }
        }
      } catch (e) {
        console.warn('Could not load sound stickers from Supabase storage:', e);
      }
    };

    fetchStorageStickers();
    return () => {
      isMounted = false;
    };
  }, [supabaseConfig]);

  // Handle sending interactive animated video sound sticker
  const handleSendVideoSticker = async (videoUrl: string) => {
    if (!canSend) {
      showToast('المجموعة مجمدة بواسطة المشرف', undefined, 'error');
      return;
    }

    const finalUrl = videoUrl.includes('#sticker_money')
      ? videoUrl
      : `${videoUrl}#sticker_money`;

    // Close bottom sheet drawer
    setIsStickerMenuOpen(false);

    // Send sticker message with explicit 'video' type
    await handleSendMessage(finalUrl, finalUrl, 'video');
  };

  // Handle uploading custom video sound sticker to Supabase Storage 'stickers' bucket
  const handleUploadSoundSticker = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('video/')) {
      showToast('يرجى اختيار ملف فيديو صالح (MP4 أو WebM)', undefined, 'error');
      return;
    }

    setIsUploadingVideoSticker(true);
    try {
      const client = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
      const fileName = `money_agha_${Date.now()}.mp4`;

      let finalVideoUrl = '';

      // 1. Primary: Try uploading directly to Supabase Storage 'stickers' bucket
      try {
        const { error: uploadError } = await client.storage
          .from('stickers')
          .upload(fileName, file, {
            contentType: file.type || 'video/mp4',
            upsert: true,
          });

        if (!uploadError) {
          const { data: pubData } = client.storage.from('stickers').getPublicUrl(fileName);
          if (pubData?.publicUrl) {
            finalVideoUrl = pubData.publicUrl;
          }
        }
      } catch (storageErr) {
        console.warn('Supabase stickers storage upload warning:', storageErr);
      }

      // 2. Resilient Fallback: If Supabase Storage bucket fails or doesn't exist, upload to Cloudinary
      if (!finalVideoUrl) {
        finalVideoUrl = await uploadVideoToCloudinary(file);
      }

      if (!finalVideoUrl) {
        throw new Error('فشل رفع ملف الفيديو');
      }

      const stickerWithTag = finalVideoUrl.includes('#')
        ? finalVideoUrl
        : `${finalVideoUrl}#sticker_money`;

      const newSticker: SoundStickerItem = {
        id: `upload-${Date.now()}`,
        url: stickerWithTag,
        title: 'ملصق كاش مخصص 💸',
      };

      setSoundStickers((prev) => {
        const updated = [newSticker, ...prev];
        try {
          localStorage.setItem('eva_sound_stickers', JSON.stringify(updated));
        } catch {}
        return updated;
      });

      showToast('تمت إضافة ملصق الفيديو بنجاح! 💸🔊', undefined, 'success');
    } catch (err: any) {
      console.error('Error uploading video sticker:', err);
      showToast('فشل رفع ملصق الفيديو', err?.message, 'error');
    } finally {
      setIsUploadingVideoSticker(false);
      if (videoStickerInputRef.current) {
        videoStickerInputRef.current.value = '';
      }
    }
  };

  const partnerBlocked = isBlockedByMe(activePartner.id);
  const isBlocked = blockStatus !== 'none' || isUserBlocked(activePartner.id);
  const partnerMuted = isUserMuted(activePartner.id);
  const canSeeStatus = currentUser?.show_online_status !== false && !isBlocked;
  const partnerOnline = canSeeStatus && isUserOnline(activePartner);

  // 1. Block Action Function (string-safe, immediately updates local UI & persists)
  const handleBlockUser = async () => {
    const targetChatUser = activeChatUser?.id ? activeChatUser : activePartner;
    const myIdStr = String(currentUser?.id || '').trim();
    const targetIdStr = String(targetChatUser?.id || '').trim();

    if (!myIdStr || !targetIdStr || targetIdStr === 'unknown') {
      showToast('بيانات المستخدم غير مكتملة، لا يمكن إتمام الحظر.', undefined, 'error');
      return;
    }

    if (myIdStr === targetIdStr) {
      showToast('لا يمكنك حظر نفسك.', undefined, 'error');
      return;
    }

    setIsHeaderMenuOpen(false);
    setBlockStatus('i_blocked_them');
    blockStatusRef.current = 'i_blocked_them';
    setIsBlocking(true);

    try {
      await blockUser(targetIdStr);
    } catch (err) {
      console.error('Unexpected Block Error:', err);
      showToast('حدث خطأ غير متوقع بالشبكة.', undefined, 'error');
    } finally {
      setIsBlocking(false);
    }
  };

  // Unblock Action Function (deletes only MY block row)
  const handleUnblockUser = async () => {
    const targetChatUser = activeChatUser?.id ? activeChatUser : activePartner;
    const myIdStr = String(currentUser?.id || '').trim();
    const targetIdStr = String(targetChatUser?.id || '').trim();
    if (!myIdStr || !targetIdStr || targetIdStr === 'unknown') return;

    setIsHeaderMenuOpen(false);
    setIsBlocking(true);
    try {
      await unblockUser(targetIdStr);
      if (hasBlockedMe(targetIdStr)) {
        setBlockStatus('they_blocked_me');
        blockStatusRef.current = 'they_blocked_me';
      } else {
        setBlockStatus('none');
        blockStatusRef.current = 'none';
      }
    } finally {
      setIsBlocking(false);
    }
  };

  return (
    /* FULL CHAT SCREEN WRAPPER WITH PURE CRISP WHITE (LIGHT) / OLED #000000 (DARK) CANVAS */
    <div className="fixed inset-0 z-50 flex justify-center bg-white dark:bg-[#000000] text-[#09090B] dark:text-white select-none font-sans smooth-gpu animate-[chat-enter_150ms_ease-out_forwards]">
      <style>{`
        @keyframes chat-enter {
          0% { opacity: 0; transform: scale(0.98) translateY(12px); }
          100% { opacity: 1; transform: scale(1) translateY(0); }
        }
        @keyframes bisho-bubble-in {
          0% { opacity: 0; transform: scale(0.95) translateY(6px); }
          100% { opacity: 1; transform: scale(1) translateY(0); }
        }
        @keyframes bisho-heart-pop {
          0% { opacity: 0; transform: scale(0.45); }
          36% { opacity: 1; transform: scale(1.22); }
          100% { opacity: 0; transform: scale(1.48); }
        }
        .swipe-spring-active .swipe-row-track {
          transition: transform 280ms cubic-bezier(0.22, 1, 0.36, 1);
        }
        .swipe-spring-active .swipe-ts-fade {
          transition: opacity 220ms ease-out;
        }
      `}</style>
      <div className="relative flex flex-col w-full max-w-2xl h-[100dvh] bg-white dark:bg-[#000000] text-[#09090B] dark:text-white overflow-hidden">
      {/* Subtle Ambient Purple/Fuchsia OLED Depth Glows (Dark Mode only) */}
      <div
        aria-hidden="true"
        className="pointer-events-none hidden dark:block absolute top-[20%] -left-24 w-72 h-72 rounded-full blur-[100px] bg-purple-600/10 z-0"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none hidden dark:block absolute bottom-[22%] -right-24 w-72 h-72 rounded-full blur-[100px] bg-fuchsia-600/[0.08] z-0"
      />

      {/* Telegram-Style 3D Cash Burst Overlay (Frame-synced, zero re-renders) */}
      <CashBurstOverlay />

      {/* 1. TOP HEADER (Airy Instagram/iOS Frosted Header — hidden when Watch Together is expanded edge-to-edge) */}
      <header
        dir="rtl"
        className={`${
          isThisChatWatchExpanded
            ? 'hidden'
            : `sticky top-0 ${isHeaderMenuOpen ? 'z-50' : 'z-20'} flex`
        } h-[58px] px-3 backdrop-blur-xl gpu-layer bg-white/90 dark:bg-[#000000]/85 border-b border-zinc-200/70 dark:border-white/[0.06] items-center justify-between gap-2 shrink-0`}
      >
        {/* Right Side: Clean Identity Block */}
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <button
            type="button"
            onClick={handleBack}
            className="w-8 h-8 -mr-1 rounded-full flex items-center justify-center text-zinc-800 dark:text-zinc-200 active:scale-90 active:bg-zinc-100 dark:active:bg-white/[0.08] transition-all cursor-pointer border-0 outline-none shrink-0"
            title="رجوع إلى قائمة المحادثات"
            aria-label="رجوع"
          >
            <ArrowRight className="w-5 h-5" />
          </button>

          {isGroup ? (
            <div
              className="flex items-center gap-2.5 cursor-pointer tap-effect min-w-0 flex-1"
              onClick={() => {
                setOpenAddMembersDirectly(false);
                setShowGroupSettings(true);
              }}
            >
              <GroupAvatar
                avatarUrl={chatData.avatar_url}
                groupName={chatData.group_name}
                members={participants.map((p) => ({
                  id: p.user_id,
                  name: p.name,
                  avatar: p.avatar,
                }))}
                size="sm"
              />
              <div className="min-w-0 flex flex-col justify-center">
                <span className="text-[15px] font-bold text-[#09090B] dark:text-white leading-tight truncate">
                  {chatData.group_name}
                </span>
                {activeTypersCount > 0 ? (
                  <span className="text-[11.5px] leading-tight mt-0.5 truncate font-medium text-[#C026D3] dark:text-[#E879F9]">
                    يكتب الآن...
                  </span>
                ) : (
                  <span className="text-[11.5px] leading-tight mt-0.5 truncate text-zinc-500 tabular-nums">
                    {participants.length} أعضاء
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div
              className="flex items-center gap-2.5 cursor-pointer tap-effect min-w-0 flex-1"
              onClick={() => {
                if (activePartner && activePartner.id && String(activePartner.id) !== 'undefined' && String(activePartner.id) !== 'null') {
                  openUserProfile(activePartner);
                }
              }}
            >
              {(() => {
                const activeStory = getUserActiveStory(activePartner.id);
                const partnerAvatarSrc = getAvatarOrDefault(
                  activePartner.avatar || (activePartner as any).avatar_url,
                  activePartner.username,
                  activePartner.id
                );
                return activeStory ? (
                  <div
                    onClick={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      setActiveStory(activeStory);
                    }}
                    className={`relative w-9 h-9 rounded-full ${getStoryRingClass(
                      isStoryViewedLocal(activeStory.id)
                    )} flex items-center justify-center cursor-pointer shrink-0`}
                    title="عرض القصة"
                  >
                    <div className={`w-full h-full rounded-full ${STORY_RING_CUTOUT_CLASS} flex items-center justify-center overflow-hidden`}>
                      <img
                        src={partnerAvatarSrc}
                        alt="avatar"
                        onError={(e) => {
                          const target = e.currentTarget;
                          if (target.src !== DEFAULT_USER_AVATAR_SVG) {
                            target.src = DEFAULT_USER_AVATAR_SVG;
                          }
                        }}
                        className="w-full h-full object-cover rounded-full"
                      />
                    </div>
                    {partnerOnline && (
                      <span className="absolute bottom-0 right-0 z-10 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-white dark:ring-[#000000]" />
                    )}
                  </div>
                ) : (
                  <div className="relative w-9 h-9 rounded-full shrink-0">
                    <img
                      src={partnerAvatarSrc}
                      alt="avatar"
                      onError={(e) => {
                        const target = e.currentTarget;
                        if (target.src !== DEFAULT_USER_AVATAR_SVG) {
                          target.src = DEFAULT_USER_AVATAR_SVG;
                        }
                      }}
                      className="w-9 h-9 rounded-full object-cover shrink-0 bg-zinc-100 dark:bg-zinc-900"
                    />
                    {partnerOnline && (
                      <span className="absolute bottom-0 right-0 z-10 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-white dark:ring-[#000000]" />
                    )}
                  </div>
                );
              })()}

              {/* Name + Status Stack (Orange LevelBadge position & style untouched) */}
              <div className="min-w-0 flex flex-col justify-center">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[15px] font-bold text-[#09090B] dark:text-white leading-tight truncate">
                    {getUserDisplayName(activePartner)}
                  </span>
                  {hasPartnerSafetyWarning && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsSafetyBannerVisible((prev) => !prev);
                      }}
                      title={isSafetyBannerVisible ? 'إخفاء تنبيه الأمان' : 'إظهار تنبيه الأمان'}
                      aria-label={isSafetyBannerVisible ? 'إخفاء تنبيه الأمان' : 'إظهار تنبيه الأمان'}
                      className="inline-flex items-center justify-center p-0.5 rounded-full text-rose-400 hover:bg-rose-500/15 active:scale-90 transition shrink-0 cursor-pointer"
                    >
                      <ShieldAlert className="w-[14px] h-[14px] text-rose-400" />
                    </button>
                  )}
                  <LevelBadge
                    user={activePartner}
                    level={activePartner.level}
                    xp={(activePartner as any).xp}
                    points={(activePartner as any).points}
                    size="sm"
                  />
                </div>
                {activeTypersCount > 0 ? (
                  <span className="text-[11.5px] leading-tight mt-0.5 truncate font-medium text-[#C026D3] dark:text-[#E879F9]">
                    يكتب الآن...
                  </span>
                ) : partnerOnline ? (
                  <span className="text-[11.5px] leading-tight mt-0.5 truncate font-medium text-emerald-600 dark:text-emerald-400">
                    نشط الآن
                  </span>
                ) : (
                  <span className="text-[11.5px] leading-tight mt-0.5 truncate text-zinc-500">
                    {typeof getUserPresenceText(activePartner) === 'object'
                      ? (getUserPresenceText(activePartner) as any)?.text || 'نشط منذ 3 يوم'
                      : String(getUserPresenceText(activePartner) || 'نشط منذ 3 يوم')}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Left Side: Airy Borderless Minimal Action Icons */}
        <div className="relative flex items-center gap-0.5 shrink-0">
          {/* Dismissed Watch Party Quick-Join Header Pill */}
          {!isThisChatWatchActive && activeWatchInvite && isWatchBannerDismissed && (
            <button
              type="button"
              onClick={handleJoinWatchInvite}
              title="انضمام إلى غرفة المشاهدة المباشرة"
              className="flex items-center gap-1.5 px-2.5 h-7 ml-1 rounded-full bg-purple-500/15 hover:bg-purple-500/25 border border-purple-500/35 text-purple-700 dark:text-purple-300 text-[11px] font-bold active:scale-95 transition-all cursor-pointer whitespace-nowrap"
            >
              <span className="relative flex h-2 w-2 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
              </span>
              <span>مشاهدة مباشرة</span>
            </button>
          )}

          {/* Active PiP Quick-Expand Pill when returning to this room */}
          {isThisChatWatchPip && (
            <button
              type="button"
              onClick={watchParty.expandToRoom}
              title="توسيع غرفة المشاهدة"
              className="flex items-center gap-1.5 px-2.5 h-7 ml-1 rounded-full bg-purple-500/15 hover:bg-purple-500/25 border border-purple-500/35 text-purple-700 dark:text-purple-300 text-[11px] font-bold active:scale-95 transition-all cursor-pointer whitespace-nowrap"
            >
              <span className="relative flex h-2 w-2 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
              </span>
              <span>توسيع الغرفة</span>
            </button>
          )}

          {/* 1. Watch Together ("المشاهدة سوياً") — Borderless Minimal Stroke Icon */}
          <button
            type="button"
            onClick={handleWatchHeaderIconClick}
            className="relative w-9 h-9 rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-200 active:scale-90 active:bg-zinc-100 dark:active:bg-white/[0.08] transition-all cursor-pointer border-0 outline-none"
            title="المشاهدة سوياً"
            aria-label="المشاهدة سوياً"
          >
            <Tv className="w-[20px] h-[20px]" />
            {hasWatchIndicator && (
              <span className="absolute top-1.5 right-1.5 flex h-2 w-2">
                <span
                  className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                    isThisChatWatchActive ? 'bg-emerald-400' : 'bg-[#E879F9]'
                  }`}
                />
                <span
                  className={`relative inline-flex rounded-full h-2 w-2 ring-2 ring-white dark:ring-[#000000] ${
                    isThisChatWatchActive ? 'bg-emerald-400' : 'bg-[#C026D3]'
                  }`}
                />
              </span>
            )}
          </button>

          {/* 2. Call — Borderless Minimal Stroke Icon */}
          {!isGroup && (
            <button
              type="button"
              onClick={() => void startVoiceCall(activePartner)}
              className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-200 active:scale-90 active:bg-zinc-100 dark:active:bg-white/[0.08] transition-all cursor-pointer border-0 outline-none"
              title="بدء مكالمة صوتية"
              aria-label="بدء مكالمة صوتية"
            >
              <Phone className="w-[19px] h-[19px]" />
            </button>
          )}

          {/* 3. More Options (⋮) — Borderless Minimal Stroke Icon */}
          <button
            type="button"
            onClick={() => setIsHeaderMenuOpen(!isHeaderMenuOpen)}
            className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-700 dark:text-zinc-200 active:scale-90 active:bg-zinc-100 dark:active:bg-white/[0.08] transition-all cursor-pointer border-0 outline-none"
            title="خيارات المحادثة"
            aria-label="خيارات المحادثة"
          >
            <MoreVertical className="w-[19px] h-[19px]" />
          </button>
        </div>

        {/* TOP HEADER OPTIONS DROPDOWN MENU */}
        {isHeaderMenuOpen && (
          <>
            {/* Invisible Backdrop to close menu when clicking outside */}
            <div
              className="fixed inset-0 z-[60]"
              onClick={() => setIsHeaderMenuOpen(false)}
            ></div>

            {/* The Dropdown Menu */}
            <div className="absolute top-14 left-4 w-56 bg-white/96 dark:bg-[#151821]/96 backdrop-blur-md gpu-layer border border-zinc-200 dark:border-white/[0.08] rounded-2xl p-1.5 shadow-2xl z-[70] animate-in fade-in zoom-in-95 duration-200">
              <div className="flex flex-col gap-0.5">
                {isGroup ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setIsHeaderMenuOpen(false);
                        setOpenAddMembersDirectly(false);
                        setShowGroupSettings(true);
                      }}
                      className="w-full flex justify-end items-center gap-3 px-4 py-3 text-[#09090B] dark:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-xl transition-colors cursor-pointer"
                    >
                      <span className="text-[14.5px] font-medium">معلومات المجموعة</span>
                      <User className="w-5 h-5 text-purple-600 dark:text-fuchsia-400" />
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsHeaderMenuOpen(false);
                          setOpenAddMembersDirectly(true);
                          setShowGroupSettings(true);
                        }}
                        className="w-full flex justify-end items-center gap-3 px-4 py-3 text-[#09090B] dark:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-xl transition-colors cursor-pointer"
                      >
                        <span className="text-[14.5px] font-medium">إضافة أعضاء ({participants.length}/{MAX_GROUP_MEMBERS})</span>
                        <UserPlus className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                      </button>
                    )}
                  </>
                ) : (
                  /* Option 1: Profile */
                  <button
                    type="button"
                    onClick={() => {
                      setIsHeaderMenuOpen(false);
                      if (activePartner && activePartner.id && String(activePartner.id) !== 'undefined' && String(activePartner.id) !== 'null') {
                        openUserProfile(activePartner);
                      }
                    }}
                    className="w-full flex justify-end items-center gap-3 px-4 py-3 text-[#09090B] dark:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-xl transition-colors cursor-pointer"
                  >
                    <span className="text-[14.5px] font-medium">عرض الملف الشخصي</span>
                    <User className="w-5 h-5 text-purple-600 dark:text-purple-400" />
                  </button>
                )}

                {/* Option 2: Mute */}
                <button
                  type="button"
                  onClick={async () => {
                    setIsHeaderMenuOpen(false);
                    await toggleMuteUser(activePartner.id);
                  }}
                  className="w-full flex justify-end items-center gap-3 px-4 py-3 text-[#09090B] dark:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.06] rounded-xl transition-colors cursor-pointer"
                >
                  <span className="text-[14.5px] font-medium">
                    {partnerMuted ? 'تشغيل التنبيهات' : 'كتم الرسائل'}
                  </span>
                  {partnerMuted ? (
                    <Bell className="w-5 h-5 text-zinc-500 dark:text-zinc-400" />
                  ) : (
                    <BellOff className="w-5 h-5 text-zinc-500 dark:text-zinc-400" />
                  )}
                </button>

                {!isGroup && (
                  <>
                    {/* Divider */}
                    <div className="h-px w-full bg-zinc-200/80 dark:bg-white/[0.06] my-1"></div>

                    {/* Option 3: Block / Unblock (Destructive Action) */}
                    <button
                      type="button"
                      onClick={blockStatus === 'i_blocked_them' ? handleUnblockUser : handleBlockUser}
                      disabled={isBlocking}
                      className={`w-full flex justify-end items-center gap-3 px-4 py-3 rounded-xl transition-colors group ${
                        isBlocking
                          ? 'opacity-50 cursor-not-allowed text-zinc-500'
                          : 'text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 cursor-pointer'
                      }`}
                    >
                      <span className="text-[14.5px] font-medium">
                        {isBlocking
                          ? 'جاري التنفيذ...'
                          : blockStatus === 'i_blocked_them'
                          ? 'إلغاء حظر المستخدم'
                          : 'حظر المستخدم'}
                      </span>
                      <Ban
                        className={`w-5 h-5 ${
                          isBlocking ? 'text-zinc-500' : 'text-red-600 dark:text-red-400 dark:group-hover:text-red-300'
                        }`}
                      />
                    </button>
                  </>
                )}
              </div>
            </div>
          </>
        )}
      </header>

      {/* 1a. COLLAPSIBLE SAFETY WARNING BANNER (Full-width below header, never floating over messages) */}
      {!isGroup && (
        <SafetyWarningBanner
          visible={hasPartnerSafetyWarning && isSafetyBannerVisible}
          isBlocking={isBlocking}
          isAlreadyBlocked={blockStatus === 'i_blocked_them'}
          onDismiss={() => setIsSafetyBannerVisible(false)}
          onBlockUser={() => {
            void handleBlockUser();
            setIsSafetyBannerVisible(false);
          }}
        />
      )}

      {/* 1b. WATCH TOGETHER ("المشاهدة سوياً") — Opt-In Live Banner or Measured Dock Slot for Global Cinema Player */}
      {!isThisChatWatchActive && activeWatchInvite && !isWatchBannerDismissed && (
        <WatchTogetherJoinBanner
          invite={activeWatchInvite}
          onJoin={handleJoinWatchInvite}
          onDismiss={() => setIsWatchBannerDismissed(true)}
        />
      )}

      {isThisChatWatchExpanded && (
        <div
          ref={watchParty.registerDockElement}
          className="w-full shrink-0 pointer-events-none select-none"
          aria-hidden="true"
        >
          <div className="aspect-video w-full" />
          <div className="h-11 w-full" />
        </div>
      )}

      {/* 2. CHAT MESSAGES AREA (Pure OLED #000000 canvas, generous pb-24 pt-4 padding) */}
      <div
        ref={scrollRef}
        dir="rtl"
        onScroll={handleScrollLoadOlder}
        onTouchStart={handleListTouchStart}
        onTouchMove={handleListTouchMove}
        onTouchEnd={handleListTouchEnd}
        onTouchCancel={handleListTouchEnd}
        onClick={() => {
          setIsHeaderMenuOpen(false);
          setIsStickerMenuOpen(false);
        }}
        className="relative z-10 flex-1 overflow-y-auto overflow-x-hidden px-4 pb-24 pt-4 flex flex-col scroll-container smooth-gpu [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
      >
        {isLoadingOlderMessages && (
          <div className="flex items-center justify-center py-2 text-zinc-400">
            <Loader2 className="w-4 h-4 animate-spin" />
          </div>
        )}
        {/* 3. Compact & Elegant Profile Intro Card (Top of chat) */}
        <div className="flex flex-col items-center justify-center mt-4 mb-6">
          {isGroup ? (
            <>
              <GroupAvatar
                avatarUrl={chatData.avatar_url}
                groupName={chatData.group_name}
                members={participants.map((p) => ({
                  id: p.user_id,
                  name: p.name,
                  avatar: p.avatar,
                }))}
                size="xl"
                className="mb-3 shadow-md dark:shadow-xl"
                onClick={() => setShowGroupSettings(true)}
              />
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[#09090B] dark:text-white font-bold text-[19px]">
                  {chatData.group_name}
                </span>
              </div>
              <span className="text-zinc-500 dark:text-zinc-400 text-xs mb-3 tabular-nums">
                مجتمع вιѕнσ · {participants.length} أعضاء
              </span>
              <button
                type="button"
                onClick={() => setShowGroupSettings(true)}
                className="bg-[#F4F4F8] hover:bg-zinc-200/80 dark:bg-white/[0.06] dark:hover:bg-white/[0.1] text-[#09090B] dark:text-white text-xs font-medium px-5 py-2 rounded-full border border-zinc-200 dark:border-white/[0.08] transition cursor-pointer"
              >
                معلومات المجموعة
              </button>
            </>
          ) : (
            <>
              {(() => {
                const activeStory = getUserActiveStory(activePartner.id);
                const partnerAvatarSrc = getAvatarOrDefault(
                  activePartner.avatar || (activePartner as any).avatar_url,
                  activePartner.username,
                  activePartner.id
                );
                return activeStory ? (
                  <div
                    onClick={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      setActiveStory(activeStory);
                    }}
                    className={`relative w-20 h-20 rounded-full ${getStoryRingClass(
                      isStoryViewedLocal(activeStory.id)
                    )} flex items-center justify-center cursor-pointer flex-shrink-0 mb-3`}
                    title="عرض القصة"
                  >
                    <div className={`w-full h-full rounded-full ${STORY_RING_CUTOUT_CLASS} flex items-center justify-center overflow-hidden`}>
                      <img
                        src={partnerAvatarSrc}
                        alt="avatar"
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          const target = e.currentTarget;
                          if (target.src !== DEFAULT_USER_AVATAR_SVG) {
                            target.src = DEFAULT_USER_AVATAR_SVG;
                          }
                        }}
                        className="w-full h-full object-cover rounded-full"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="relative w-20 h-20 rounded-full flex items-center justify-center flex-shrink-0 mb-3 shadow-md dark:shadow-xl">
                    <div className="w-20 h-20 rounded-full bg-zinc-100 dark:bg-[#000000] flex items-center justify-center overflow-hidden ring-1 ring-zinc-200 dark:ring-white/10">
                      <img
                        src={partnerAvatarSrc}
                        alt="avatar"
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          const target = e.currentTarget;
                          if (target.src !== DEFAULT_USER_AVATAR_SVG) {
                            target.src = DEFAULT_USER_AVATAR_SVG;
                          }
                        }}
                        className="w-full h-full object-cover rounded-full"
                      />
                    </div>
                  </div>
                );
              })()}
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[#09090B] dark:text-white font-bold text-base">{activePartner.username}</span>
                <LevelBadge
                  user={activePartner}
                  level={activePartner.level}
                  xp={(activePartner as any).xp}
                  points={(activePartner as any).points}
                  size="sm"
                />
              </div>
              <span className="text-zinc-500 dark:text-zinc-400 text-xs mb-3">مجتمع вιѕнσ • @{activePartner.username}</span>
              <button
                type="button"
                onClick={() => {
                  if (activePartner && activePartner.id && String(activePartner.id) !== 'undefined' && String(activePartner.id) !== 'null') {
                    openUserProfile(activePartner);
                  }
                }}
                className="bg-[#F4F4F8] hover:bg-zinc-200/80 dark:bg-white/[0.06] dark:hover:bg-white/[0.1] text-[#09090B] dark:text-white text-xs font-medium px-5 py-2 rounded-full border border-zinc-200 dark:border-white/[0.08] transition cursor-pointer"
              >
                عرض الملف الشخصي
              </button>
            </>
          )}
          <span className="text-zinc-500 text-[11px] mt-4 text-center">
            انقر مرتين على أي رسالة لإرسال تفاعل القلب 💖
          </span>
        </div>

        {/* Map over memoized message items with Date Dividers & 2-Minute Instagram Grouping */}
        {(() => {
          const GROUP_WINDOW_MS = 2 * 60 * 1000;
          let lastSentMsgIndex = -1;
          for (let i = uniqueDisplayMessages.length - 1; i >= 0; i--) {
            const candidate = uniqueDisplayMessages[i];
            const cid = String(candidate.senderId || (candidate as any).sender_id || '');
            const cIsRun = isRunAiReply(candidate.text || (candidate as any).content);
            if (!cIsRun && cid === myId) {
              lastSentMsgIndex = i;
              break;
            }
          }

          type TimelineEntry =
            | { kind: 'message'; msg: EvaChatMessage; index: number; sortTime: number }
            | { kind: 'blocked'; id: string; content: string; noticeText?: string; sortTime: number };

          const timelineEntries: TimelineEntry[] = [
            ...uniqueDisplayMessages.map((msg, index) => {
              const d = getMsgDateObj(msg);
              return {
                kind: 'message' as const,
                msg,
                index,
                sortTime: d ? d.getTime() : 0,
              };
            }),
            ...localBlockedMessages.map((b) => ({
              kind: 'blocked' as const,
              id: b.id,
              content: b.content,
              noticeText: b.noticeText,
              sortTime: b.createdAt,
            })),
          ];

          if (localBlockedMessages.length > 0) {
            timelineEntries.sort((a, b) => a.sortTime - b.sortTime);
          }

          return timelineEntries.map((entry) => {
            if (entry.kind === 'blocked') {
              return (
                <BlockedMessageBubble
                  key={entry.id}
                  id={entry.id}
                  content={entry.content}
                  noticeText={entry.noticeText}
                  onExpire={handleExpireBlockedMessage}
                />
              );
            }

            const { msg, index } = entry;
            const msgSenderId = String(msg.senderId || (msg as any).sender_id || '');
            const isMine = msgSenderId === myId;

            const prevMsg = uniqueDisplayMessages[index - 1];
            const nextMsg = uniqueDisplayMessages[index + 1];

            const msgDate = getMsgDateObj(msg);
            const prevDate = getMsgDateObj(prevMsg);
            const nextDate = getMsgDateObj(nextMsg);

            const msgDayKey = getDayKey(msgDate);
            const prevDayKey = getDayKey(prevDate);
            const nextDayKey = getDayKey(nextDate);

            const showDateDivider = Boolean(msgDate && (!prevMsg || msgDayKey !== prevDayKey));
            const dateDividerLabel = showDateDivider ? formatDateDividerLabel(msgDate) : '';

            const msgIsRunReply = isRunAiReply(msg.text || (msg as any).content);
            const effectiveSenderKey = msgIsRunReply ? '__RUN_AI__' : msgSenderId;

            const prevSenderId = prevMsg
              ? String(prevMsg.senderId || (prevMsg as any).sender_id || '')
              : '';
            const prevIsRunReply = prevMsg
              ? isRunAiReply(prevMsg.text || (prevMsg as any).content)
              : false;
            const prevEffectiveSenderKey = !prevMsg
              ? ''
              : prevIsRunReply
              ? '__RUN_AI__'
              : prevSenderId;

            const nextSenderId = nextMsg
              ? String(nextMsg.senderId || (nextMsg as any).sender_id || '')
              : '';
            const nextIsRunReply = nextMsg
              ? isRunAiReply(nextMsg.text || (nextMsg as any).content)
              : false;
            const nextEffectiveSenderKey = !nextMsg
              ? ''
              : nextIsRunReply
              ? '__RUN_AI__'
              : nextSenderId;

            const withinPrevWindow =
              Boolean(msgDate && prevDate) &&
              Math.abs((msgDate?.getTime() || 0) - (prevDate?.getTime() || 0)) <= GROUP_WINDOW_MS;
            const withinNextWindow =
              Boolean(msgDate && nextDate) &&
              Math.abs((nextDate?.getTime() || 0) - (msgDate?.getTime() || 0)) <= GROUP_WINDOW_MS;

            const isGroupedWithPrev =
              Boolean(prevMsg) &&
              !showDateDivider &&
              !msgIsRunReply &&
              !prevIsRunReply &&
              prevEffectiveSenderKey === effectiveSenderKey &&
              withinPrevWindow;

            const isGroupedWithNext =
              Boolean(nextMsg) &&
              !msgIsRunReply &&
              !nextIsRunReply &&
              nextEffectiveSenderKey === effectiveSenderKey &&
              (nextDayKey === '' || nextDayKey === msgDayKey) &&
              withinNextWindow;

            const isFirstInGroup = !isGroupedWithPrev;
            const isLastInGroup = !isGroupedWithNext;

            const prevReactions = prevMsg
              ? { ...(localReactions[prevMsg.id] || {}), ...(prevMsg.reactions || {}) }
              : {};
            const prevHasHeartReaction = Object.values(prevReactions).includes('❤️');

            const senderProfile = usersByIdMap.get(msgSenderId);
            const senderName =
              (msg as any).sender_name ||
              senderProfile?.username ||
              (isGroup ? 'عضو' : activePartner.username);
            const senderAvatar =
              (msg as any).sender_avatar ||
              senderProfile?.avatar ||
              (senderProfile as any)?.avatar_url ||
              (isGroup ? DEFAULT_USER_AVATAR_SVG : activePartner.avatar || DEFAULT_USER_AVATAR_SVG);

            const msgReactions = {
              ...(localReactions[msg.id] || {}),
              ...(msg.reactions || {}),
            };
            const hasHeartReaction = Object.values(msgReactions).includes('❤️');
            const isHeartPopping = poppingHeartMsgId === msg.id;

            return (
              <DirectChatMessageItem
                key={msg.id}
                msg={msg}
                isMine={isMine}
                isGroup={isGroup}
                isFirstInGroup={isFirstInGroup}
                isLastInGroup={isLastInGroup}
                isGroupedWithPrev={isGroupedWithPrev}
                prevHasHeartReaction={prevHasHeartReaction}
                isLastSentMessage={index === lastSentMsgIndex}
                isTimestampExpanded={expandedTimestampMsgId === msg.id}
                showDateDivider={showDateDivider}
                dateDividerLabel={dateDividerLabel}
                senderName={senderName}
                senderAvatar={senderAvatar}
                partnerUsername={activePartner.username}
                partnerAvatar={activePartner.avatar || ''}
                evaAvatar={evaAvatar}
                hasHeartReaction={hasHeartReaction}
                isHeartPopping={isHeartPopping}
                onDoubleTap={handleMessageDoubleTap}
                onContextMenu={handleContextMenuOpen}
                onOpenStory={handleOpenStoryFromMessage}
                onNavigateSharedMedia={handleNavigateSharedMedia}
                onViewFullImage={handleViewFullImage}
                onOpenSenderProfile={handleOpenSenderProfile}
              />
            );
          });
        })()}

        {/* LIVE REAL-TIME INSTAGRAM-STYLE TYPING INDICATOR (DM & GROUP CHATS) */}
        {activeTypers.length > 0 && (() => {
          const leadTyper = activeTypers[0];
          const matchedTyperProfile = usersByIdMap.get(String(leadTyper.userId));
          const typerAvatarSrc = getAvatarOrDefault(
            leadTyper.userAvatar ||
              matchedTyperProfile?.avatar ||
              (matchedTyperProfile as any)?.avatar_url ||
              (!isGroup ? (activeChatUser as any)?.avatar_url || activePartner?.avatar : ''),
            leadTyper.userName || (!isGroup ? activePartner?.username : 'عضو'),
            leadTyper.userId
          );
          const groupTypingLabel = isGroup
            ? activeTypers.length > 1
              ? `${activeTypers
                  .slice(0, 2)
                  .map((t) => t.userName || 'عضو')
                  .join(' و ')} يكتبون...`
              : leadTyper.userName || matchedTyperProfile?.username || ''
            : '';

          return (
            <div className="flex items-end gap-2 px-1 mt-1.5 bisho-typing-enter">
              {/* Right (Sender Avatar in RTL) */}
              <img
                src={typerAvatarSrc}
                alt={leadTyper.userName || 'typing'}
                referrerPolicy="no-referrer"
                className="w-7 h-7 rounded-full object-cover ring-1 ring-black/10 dark:ring-white/10 shrink-0"
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = DEFAULT_USER_AVATAR_SVG;
                }}
              />

              <div className="flex flex-col items-start min-w-0">
                {groupTypingLabel && (
                  <span className="text-[11px] text-zinc-500 mb-0.5 px-1 truncate max-w-[200px]">
                    {groupTypingLabel}
                  </span>
                )}
                {/* Compact Received-Style 3-Dot Wave Bubble */}
                <div
                  className="px-3.5 py-2.5 rounded-[20px] rounded-br-[6px] inline-flex items-center gap-[5px] bg-[#EFEFF4] border border-zinc-200/70 dark:bg-[#1c1c24] dark:border-white/[0.06]"
                  aria-label="جارٍ الكتابة"
                >
                  <span
                    className="w-[6px] h-[6px] rounded-full bg-zinc-500 dark:bg-zinc-400 bisho-typing-dot"
                    style={{ animationDelay: '0ms' }}
                  />
                  <span
                    className="w-[6px] h-[6px] rounded-full bg-zinc-500 dark:bg-zinc-400 bisho-typing-dot"
                    style={{ animationDelay: '150ms' }}
                  />
                  <span
                    className="w-[6px] h-[6px] rounded-full bg-zinc-500 dark:bg-zinc-400 bisho-typing-dot"
                    style={{ animationDelay: '300ms' }}
                  />
                </div>
              </div>
            </div>
          );
        })()}

        {/* LIVE @run AI TYPING INDICATOR (Visible to BOTH users via broadcast) */}
        {isRunTyping && (
          <div className="flex w-full justify-start gap-2.5 mt-5 animate-in fade-in slide-in-from-bottom-3 duration-200 ease-out">
            <img
              src={evaAvatar || DEFAULT_USER_AVATAR_SVG}
              alt="رين"
              referrerPolicy="no-referrer"
              onError={(e) => {
                e.currentTarget.onerror = null;
                e.currentTarget.src = DEFAULT_USER_AVATAR_SVG;
              }}
              className="w-8 h-8 rounded-full object-cover shrink-0 self-end mb-1 ring-2 ring-violet-500/50 shadow-[0_0_12px_rgba(139,92,246,0.4)] animate-pulse"
            />
            <div className="bg-violet-50 dark:bg-violet-950/45 backdrop-blur-md border border-violet-200 dark:border-violet-500/35 px-4 py-2.5 rounded-[22px] rounded-bl-sm w-fit flex items-center gap-2.5 shadow-sm dark:shadow-[0_6px_20px_rgba(139,92,246,0.2)]">
              <span className="text-[12.5px] font-medium text-violet-900 dark:text-violet-100">
                ✨ رين دخل المحادثة ويكتب...
              </span>
              <div className="flex items-center gap-1">
                <div className="w-1.5 h-1.5 bg-violet-500 dark:bg-violet-300 rounded-full animate-[bounce_1s_infinite_100ms]" />
                <div className="w-1.5 h-1.5 bg-violet-500 dark:bg-violet-300 rounded-full animate-[bounce_1s_infinite_250ms]" />
                <div className="w-1.5 h-1.5 bg-violet-500 dark:bg-violet-300 rounded-full animate-[bounce_1s_infinite_400ms]" />
              </div>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* 3. BOTTOM INPUT AREA (Modern Glass-Capsule Chat Input Bar) */}
      {blockStatus === 'i_blocked_them' ? (
        <div className="fixed bottom-[14px] left-3.5 right-3.5 max-w-2xl mx-auto z-[25] gpu-layer">
          <div className="px-5 py-4 bg-white/95 dark:bg-[#0e0e13]/95 backdrop-blur-xl border border-zinc-200 dark:border-white/[0.08] rounded-3xl flex flex-col items-center justify-center gap-3 shadow-lg dark:shadow-[0_8px_30px_rgba(0,0,0,0.6)]">
            <span className="text-zinc-700 dark:text-zinc-300 text-[13px] font-medium text-center">
              لقد قمت بحظر هذا الحساب — لا يمكن إرسال رسائل
            </span>
            <button
              type="button"
              disabled={isBlocking}
              onClick={handleUnblockUser}
              className="px-6 py-2.5 bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white text-[13px] font-semibold rounded-full hover:brightness-110 active:scale-95 transition-all shadow-[0_6px_20px_rgba(192,38,211,0.3)] cursor-pointer disabled:opacity-60"
            >
              إلغاء الحظر
            </button>
          </div>
        </div>
      ) : blockStatus === 'they_blocked_me' ? (
        <div className="fixed bottom-[14px] left-3.5 right-3.5 max-w-2xl mx-auto z-[25] gpu-layer">
          <div className="px-5 py-3.5 bg-white/95 dark:bg-[#0e0e13]/95 backdrop-blur-xl border border-zinc-200 dark:border-white/[0.08] rounded-full flex justify-center items-center shadow-lg dark:shadow-[0_8px_30px_rgba(0,0,0,0.6)]">
            <span className="text-zinc-600 dark:text-zinc-400 text-[13px] font-medium">
              لا يمكنك إرسال رسائل لهذا الحساب
            </span>
          </div>
        </div>
      ) : (
        /* Modern Floating Glass-Capsule Input Bar */
        <div className="fixed bottom-[14px] left-3.5 right-3.5 max-w-2xl mx-auto z-[25] gpu-layer">
          {/* Replying banner */}
          {replyingToMessage && (
            <div className="px-4 py-2 bg-white/95 dark:bg-[#121218]/95 backdrop-blur-xl border border-zinc-200 dark:border-white/[0.08] rounded-2xl mb-2 flex items-center justify-between gap-2 text-xs shadow-lg dark:shadow-2xl animate-in fade-in slide-in-from-bottom-2 duration-200">
              <div className="flex items-center gap-2 text-zinc-600 dark:text-zinc-400 truncate">
                <CornerUpLeft className="w-3.5 h-3.5 text-fuchsia-600 dark:text-fuchsia-400 shrink-0" />
                <span className="font-semibold text-[#09090B] dark:text-white">الرد على:</span>
                <span className="truncate">{stripRunAiReplyPrefix(replyingToMessage.text)}</span>
              </div>
              <button
                type="button"
                onClick={() => setReplyingToMessage(null)}
                className="p-1 rounded-full text-zinc-500 hover:text-[#09090B] hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/[0.06] transition border-0 outline-none cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Editing banner */}
          {editingMessage && (
            <div className="px-4 py-2 bg-white/95 dark:bg-[#121218]/95 backdrop-blur-xl border border-zinc-200 dark:border-white/[0.08] rounded-2xl mb-2 flex items-center justify-between gap-2 text-xs shadow-lg dark:shadow-2xl animate-in fade-in slide-in-from-bottom-2 duration-200">
              <div className="flex items-center gap-2 text-zinc-600 dark:text-zinc-400 truncate">
                <Edit3 className="w-3.5 h-3.5 text-fuchsia-600 dark:text-fuchsia-400 shrink-0" />
                <span className="font-semibold text-[#09090B] dark:text-white">تعديل الرسالة:</span>
                <span className="truncate">{editingMessage.text}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingMessage(null);
                }}
                className="p-1 rounded-full text-zinc-500 hover:text-[#09090B] hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/[0.06] transition border-0 outline-none cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Ultra-Modern Portal Sticker & Reactions Tray */}
          <ChatStickerSheet
            isOpen={isStickerMenuOpen}
            onClose={() => setIsStickerMenuOpen(false)}
            soundStickers={soundStickers}
            isUploadingVideoSticker={isUploadingVideoSticker}
            videoStickerInputRef={videoStickerInputRef}
            onUploadSoundSticker={handleUploadSoundSticker}
            onSendSticker={handleSendSticker}
            onSendVideoSticker={handleSendVideoSticker}
          />

          {isCheckingChatMedia && (
            <div className="mb-2 flex justify-center">
              <InlineModerationChecking label={MEDIA_MODERATION_CHECKING_LABEL} />
            </div>
          )}

          {isRecordingAudio || isUploadingAudio ? (
            <div className="h-[52px] flex items-center justify-between gap-3 bg-white/95 dark:bg-white/[0.05] backdrop-blur-xl gpu-layer border border-red-300 dark:border-red-500/30 rounded-full px-2.5 shadow-lg dark:shadow-[0_8px_30px_rgba(0,0,0,0.5)] animate-in fade-in duration-150">
              {/* Cancel Recording Button (Trash Icon) */}
              <button
                type="button"
                disabled={isUploadingAudio}
                onClick={cancelVoiceRecording}
                className="w-9 h-9 rounded-full bg-red-50 hover:bg-red-100 dark:bg-red-500/15 dark:hover:bg-red-500/25 text-red-500 dark:text-red-400 dark:hover:text-red-300 flex items-center justify-center transition-colors shrink-0 active:scale-90 cursor-pointer border-0 outline-none disabled:opacity-50"
                title="إلغاء وحذف التسجيل"
                aria-label="إلغاء وحذف التسجيل"
              >
                <Trash2 className="w-4 h-4" />
              </button>

              {/* Live Recording Timer + Pulsating Red Dot & Animated Waveform */}
              <div className="flex-1 flex items-center justify-center gap-3 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500" />
                  </span>
                  <span className="text-sm font-mono font-semibold text-[#09090B] dark:text-white tabular-nums">
                    {formatRecordingTimer(recordingDuration)}
                  </span>
                </div>

                {/* Animated Waveform Indicator */}
                <div className="hidden xs:flex sm:flex items-center gap-1 h-5 px-2">
                  {[40, 85, 55, 100, 65, 90, 45, 80, 60, 95, 50, 75].map((barH, idx) => (
                    <span
                      key={idx}
                      style={{
                        height: `${isUploadingAudio ? 35 : barH}%`,
                        animationDelay: `${idx * 90}ms`,
                      }}
                      className="w-1 rounded-full bg-gradient-to-t from-red-500 to-rose-400 animate-pulse transition-all"
                    />
                  ))}
                </div>

                <span className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                  {isUploadingAudio ? 'جاري رفع الصوت...' : 'جاري التسجيل...'}
                </span>
              </div>

              {/* Send Recording Button (Check / Arrow Icon) */}
              <button
                type="button"
                disabled={isUploadingAudio}
                onClick={confirmAndSendVoiceRecording}
                className="bg-gradient-to-tr from-indigo-500 to-purple-600 text-white p-2.5 rounded-full shadow-md shadow-indigo-500/20 flex items-center justify-center transition-all shrink-0 active:scale-90 cursor-pointer border-0 outline-none disabled:opacity-60"
                title="إرسال الرسالة الصوتية"
                aria-label="إرسال الرسالة الصوتية"
              >
                {isUploadingAudio ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Check className="w-4 h-4 stroke-[2.5]" />
                )}
              </button>
            </div>
          ) : (
            <DirectChatInput
              canSend={canSend}
              isGroup={isGroup}
              editingMessageId={editingMessage?.id ?? null}
              editingMessageText={editingMessage?.text ?? null}
              isStickerMenuOpen={isStickerMenuOpen}
              onSubmitText={handleSubmitText}
              onTypingBroadcast={handleTypingBroadcast}
              onCameraClick={handleCameraClick}
              onStartVoiceRecording={startVoiceRecording}
              onToggleStickerMenu={handleToggleStickerMenu}
              onImageUpload={handleImageUpload}
            />
          )}
        </div>
      )}

      {/* Sleek Dark Frosted-Glass Long-Press Bottom Action Sheet */}
      {selectedContextMessage && (() => {
        const targetMsg = selectedContextMessage;
        const targetRawText = stripRunAiReplyPrefix(
          String(targetMsg.text || (targetMsg as any).content || '')
        ).trim();
        const { caption: targetMediaCaption } = splitMediaAndCaption(
          String(targetMsg.text || (targetMsg as any).content || ''),
          targetMsg.mediaUrl || (targetMsg as any).media_url
        );
        const isMediaOnlyPayload =
          Boolean(
            targetMsg.mediaUrl ||
              (targetMsg as any).media_url ||
              isImageMessage(targetMsg.text) ||
              isAudioMessage(targetMsg) ||
              isChatVideoUrl(targetMsg.text, targetMsg.messageType || (targetMsg as any).message_type)
          ) && !targetMediaCaption;
        const copyableText = isMediaOnlyPayload
          ? ''
          : (targetMediaCaption || targetRawText).trim();
        const canEditTarget =
          String(targetMsg.senderId) === myId &&
          !isRunAiReply(targetMsg.text) &&
          !isMediaOnlyPayload &&
          Boolean(copyableText);
        const canDeleteTarget = isStrictMessageOwner(currentUser?.id, targetMsg);

        const closeActionSheet = () => {
          if (isDeletingMessage) return;
          setSelectedContextMessage(null);
          setActionSheetStep('actions');
        };

        const handleConfirmPermanentDelete = async () => {
          if (!currentUser?.id || isDeletingMessage) return;
          if (!isStrictMessageOwner(currentUser.id, targetMsg)) {
            closeActionSheet();
            return;
          }

          const targetId = String(targetMsg.id);
          setIsDeletingMessage(true);
          try {
            const sb = getSupabaseClient(supabaseConfig) || defaultSupabase || getSupabaseClient();
            const result = await permanentlyDeleteMessage({
              supabase: sb,
              messageId: targetId,
              currentUserId: String(currentUser.id),
              message: targetMsg,
            });

            if (!result.ok) {
              showToast(
                result.errorMessage || 'تعذر الحذف، حاول مجدداً',
                undefined,
                'error'
              );
              setSelectedContextMessage(null);
              setActionSheetStep('actions');
              return;
            }

            // Remove immediately from active conversation state
            const remainingDisplay = uniqueDisplayMessagesRef.current.filter(
              (m) => String(m.id) !== targetId && !String(m.id).startsWith('blocked-')
            );
            const fallbackLatestMsg =
              remainingDisplay.length > 0
                ? remainingDisplay[remainingDisplay.length - 1]
                : null;

            setMessages((prev) => prev.filter((m) => String(m.id) !== targetId));

            // Keep Chats List preview synced immediately with the new latest remaining message (or empty)
            setChatMessages((prev) => {
              const withoutDeleted = prev.filter((m) => String(m.id) !== targetId);
              if (
                fallbackLatestMsg &&
                !withoutDeleted.some((m) => String(m.id) === String(fallbackLatestMsg.id))
              ) {
                return [...withoutDeleted, fallbackLatestMsg];
              }
              return withoutDeleted;
            });

            if (messagesCacheRef?.current?.[partnerId]) {
              messagesCacheRef.current[partnerId] = messagesCacheRef.current[partnerId].filter(
                (m: any) => String(m?.id) !== targetId
              );
            }

            try {
              if (convId) {
                const rawCached = localStorage.getItem(`eva_direct_messages_${convId}`);
                if (rawCached) {
                  const parsed = JSON.parse(rawCached);
                  if (Array.isArray(parsed)) {
                    localStorage.setItem(
                      `eva_direct_messages_${convId}`,
                      JSON.stringify(parsed.filter((m: any) => String(m?.id) !== targetId))
                    );
                  }
                }
              }
            } catch {}

            if (replyingToMessage && String(replyingToMessage.id) === targetId) {
              setReplyingToMessage(null);
            }
            if (editingMessage && String(editingMessage.id) === targetId) {
              setEditingMessage(null);
            }

            try {
              const savedReactions = JSON.parse(localStorage.getItem(reactionsStorageKey) || '{}');
              delete savedReactions[targetId];
              localStorage.setItem(reactionsStorageKey, JSON.stringify(savedReactions));
              setLocalReactions((prev) => {
                const next = { ...prev };
                delete next[targetId];
                return next;
              });
            } catch {}

            setSelectedContextMessage(null);
            setActionSheetStep('actions');
            showToast('تم حذف الرسالة', undefined, 'success');
          } catch (err: any) {
            console.error('[DirectChatView delete error]', err?.message || err);
            showToast('تعذر الحذف، حاول مجدداً', undefined, 'error');
            setSelectedContextMessage(null);
            setActionSheetStep('actions');
          } finally {
            setIsDeletingMessage(false);
          }
        };

        return (
          <div
            dir="rtl"
            onClick={closeActionSheet}
            className="fixed inset-0 z-[120] flex items-end justify-center bg-black/60 backdrop-blur-sm animate-in fade-in duration-150"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-t-3xl bg-[#121118]/95 backdrop-blur-xl border-t border-white/10 shadow-[0_-18px_50px_rgba(0,0,0,0.75)] px-4 pt-3 pb-7 animate-in slide-in-from-bottom-6 duration-200"
            >
              {/* Top Handle Bar */}
              <div className="w-10 h-1 rounded-full bg-white/20 mx-auto mb-3.5" />

              {actionSheetStep === 'actions' ? (
                <div className="space-y-3">
                  {/* Compact Quick Emoji Reactions Strip */}
                  <div className="flex items-center justify-around px-2 py-2 rounded-2xl bg-white/[0.04] border border-white/[0.06]">
                    {['❤️', '🔥', '👏', '😂', '😍', '✨'].map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => {
                          const msgId = targetMsg.id;
                          setLocalReactions((prev) => ({
                            ...prev,
                            [msgId]: { ...(prev[msgId] || {}), [myId]: emoji },
                          }));
                          closeActionSheet();
                        }}
                        className="text-xl hover:scale-125 active:scale-95 transition-transform cursor-pointer p-1"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>

                  {/* Action Rows */}
                  <div className="rounded-2xl bg-white/[0.04] border border-white/[0.06] overflow-hidden divide-y divide-white/[0.06]">
                    <button
                      type="button"
                      onClick={() => {
                        const textToCopy =
                          copyableText ||
                          stripRunAiReplyPrefix(String(targetMsg.text || (targetMsg as any).content || '')).trim();
                        if (textToCopy) {
                          void navigator.clipboard?.writeText(textToCopy);
                        }
                        showToast('تم نسخ الرسالة', undefined, 'success');
                        closeActionSheet();
                      }}
                      className="w-full flex items-center justify-between px-4 py-3.5 text-[15px] font-medium text-white hover:bg-white/[0.06] active:bg-white/[0.08] transition-colors cursor-pointer text-start"
                    >
                      <span>نسخ النص</span>
                      <Copy className="w-4 h-4 text-white/70 shrink-0" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setReplyingToMessage(targetMsg);
                        closeActionSheet();
                      }}
                      className="w-full flex items-center justify-between px-4 py-3.5 text-[15px] font-medium text-white hover:bg-white/[0.06] active:bg-white/[0.08] transition-colors cursor-pointer text-start"
                    >
                      <span>رد</span>
                      <CornerUpLeft className="w-4 h-4 text-violet-400 shrink-0" />
                    </button>

                    {canEditTarget && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingMessage(targetMsg);
                          closeActionSheet();
                        }}
                        className="w-full flex items-center justify-between px-4 py-3.5 text-[15px] font-medium text-white hover:bg-white/[0.06] active:bg-white/[0.08] transition-colors cursor-pointer text-start"
                      >
                        <span>تعديل</span>
                        <Edit3 className="w-4 h-4 text-violet-400 shrink-0" />
                      </button>
                    )}

                    {/* STRICT sender-only delete action */}
                    {canDeleteTarget && (
                      <button
                        type="button"
                        onClick={() => setActionSheetStep('confirm')}
                        className="w-full flex items-center justify-between px-4 py-3.5 text-[15px] font-semibold text-[#FF3B30] hover:bg-[#FF3B30]/10 active:bg-[#FF3B30]/15 transition-colors cursor-pointer text-start"
                      >
                        <span>حذف الرسالة</span>
                        <Trash2 className="w-4 h-4 text-[#FF3B30] shrink-0" />
                      </button>
                    )}
                  </div>

                  {/* Cancel Row */}
                  <button
                    type="button"
                    onClick={closeActionSheet}
                    className="w-full py-3.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.1] active:scale-[0.99] text-[15px] font-semibold text-white/90 transition-all cursor-pointer"
                  >
                    إلغاء
                  </button>
                </div>
              ) : (
                <div className="space-y-4 pt-1 pb-1 text-center animate-in fade-in duration-150">
                  <div className="w-12 h-12 rounded-2xl bg-[#FF3B30]/15 border border-[#FF3B30]/30 flex items-center justify-center mx-auto text-[#FF3B30]">
                    <Trash2 className="w-5 h-5" />
                  </div>

                  <div className="space-y-1.5 px-2">
                    <h4 className="text-[16px] font-bold text-white">حذف الرسالة</h4>
                    <p className="text-[13.5px] text-white/70 leading-relaxed">
                      هل أنت متأكد من حذف هذه الرسالة نهائياً؟
                    </p>
                  </div>

                  <div className="flex flex-col gap-2.5 pt-1">
                    <button
                      type="button"
                      disabled={isDeletingMessage}
                      onClick={() => void handleConfirmPermanentDelete()}
                      className="w-full py-3.5 rounded-2xl bg-[#FF3B30] hover:bg-[#FF3B30]/90 active:scale-[0.99] disabled:opacity-60 text-[15px] font-bold text-white transition-all cursor-pointer flex items-center justify-center gap-2"
                    >
                      {isDeletingMessage ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>جاري الحذف...</span>
                        </>
                      ) : (
                        <span>حذف نهائي</span>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={isDeletingMessage}
                      onClick={() => setActionSheetStep('actions')}
                      className="w-full py-3.5 rounded-2xl bg-white/[0.07] hover:bg-white/[0.12] active:scale-[0.99] disabled:opacity-50 text-[15px] font-semibold text-white/90 transition-all cursor-pointer"
                    >
                      تراجع
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Group Settings Modal */}
      {isGroup && (
        <GroupSettingsModal
          isOpen={showGroupSettings}
          onClose={() => {
            setShowGroupSettings(false);
            setOpenAddMembersDirectly(false);
          }}
          initialOpenAddMembers={openAddMembersDirectly}
          chatData={chatData}
          participants={participants}
          onParticipantsChange={(nextParticipants) => {
            setParticipants(nextParticipants);
          }}
          onChatDataChange={(patch) => {
            if (typeof patch.is_frozen === 'boolean') {
              setGroupIsFrozen(patch.is_frozen);
            }
            if (typeof patch.group_name === 'string' && patch.group_name.trim()) {
              setGroupNameState(patch.group_name.trim());
            }
            if (typeof patch.avatar_url === 'string') {
              setGroupAvatarUrlState(patch.avatar_url);
            }
          }}
          onLeftGroup={() => {
            handleBack();
          }}
        />
      )}

      {/* Lightbox for full image */}
      {viewingFullImage && (
        <div
          onClick={() => setViewingFullImage(null)}
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-lg flex items-center justify-center p-4 animate-in fade-in duration-200"
        >
          <img
            src={viewingFullImage}
            alt="صورة مكبرة"
            className="max-w-full max-h-full object-contain rounded-xl shadow-2xl"
          />
        </div>
      )}

      {/* BishoCamera Full-Screen Dark Camera Modal */}
      <BishoCamera
        isOpen={isBishoCameraOpen}
        onClose={() => setIsBishoCameraOpen(false)}
        recipientLabel={
          isGroup
            ? groupNameState || activePartner.username || 'المجموعة'
            : activePartner.handle || `@${activePartner.username}`
        }
        currentUserId={currentUser?.id}
        supabaseConfig={supabaseConfig}
        onMediaSent={handleBishoCameraMediaSent}
        onMediaBlocked={handleBishoCameraMediaBlocked}
        onErrorToast={(title, desc) => showToast(title, desc, 'error')}
      />
      </div>
    </div>
  );
};

export const DirectChat = DirectChatView;
export default DirectChatView;
