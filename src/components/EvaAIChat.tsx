import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  ArrowUp,
  RotateCcw,
  Loader2,
  AlertCircle,
  ShieldAlert,
  Sparkles,
  Play,
  Phone,
  Settings,
  BellOff,
} from 'lucide-react';
import { useEva } from '../context/EvaContext';
import { useEvaProfile } from '../context/EvaProfileContext';
import { getSupabaseClient, supabase } from '../lib/supabase';
import { normalizeMessage } from '../lib/normalize';
import { isNotificationPayload } from '../lib/chatUtils';
import {
  persistEvaConversationMessage,
  fetchPaginatedDirectMessages,
  CHAT_PAGE_SIZE,
  MAX_MEMORY_MESSAGES_PER_CHAT,
} from '../services/evaConversationService';
import { VoiceNotePlayer } from './VoiceNotePlayer';
import { EvaVoiceCallOverlay } from './EvaVoiceCallOverlay';
import { OfficialEvaBadge } from './OfficialEvaBadge';
import {
  EvaAISettingsSheet,
  EVA_AI_MUTED_KEY,
  EVA_AI_WALLPAPER_KEY,
  EvaWallpaperId,
  loadSavedEvaMuted,
  loadSavedEvaWallpaper,
  getEvaWallpaperPreset,
} from './EvaAISettingsSheet';

export interface EvaAIMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  createdAt?: string;
  isError?: boolean;
  isVoiceNote?: boolean;
  audioUrl?: string | null;
  isLoadingAudio?: boolean;
  audioError?: boolean;
  audioErrorReason?: string | null;
  autoPlayAudio?: boolean;
}

export interface EvaAIChatProps {
  isOpen: boolean;
  onClose: () => void;
  onEscapeFakeBan?: () => void;
}

interface EvaModerationState {
  ai_strikes: number;
  ai_banned_until: string | null;
}

const MAX_STRIKES = 3;
const BAN_DURATION_MS = 5 * 60 * 60 * 1000; // 5 hours
const FAKE_BAN_DURATION_MS = 5000; // 5 seconds prank
const FAKE_BAN_DISPLAY_START_MS = 5 * 60 * 60 * 1000 - 1000; // 04:59:59
const FAKE_UNBAN_MESSAGE =
  'تعا لهون... عم امزح معك هالمرة ومرقتها، بس وحياة خالي إذا بتعيدها لخلي الحظر أبدي! 😒 يلا شو كنت عم تحكي؟';
const VIOLATION_TAG_REGEX = /\[VIOLATION\]/i;
const VIOLATION_STRIP_REGEX = /\s*\[VIOLATION\]\s*/gi;
const IGNORE_STRIP_REGEX = /\s*\[IGNORE_USER\]\s*/gi;
const NO_REPLY_EXACT_REGEX = /^\[NO_REPLY\]$/i;
const NO_REPLY_STRIP_REGEX = /\s*\[NO_REPLY\]\s*/gi;
const VOICE_NOTE_TAG_REGEX = /\[VOICE_NOTE\]([\s\S]*?)\[\/VOICE_NOTE\]/i;
const VOICE_NOTE_OPEN_REGEX = /\[VOICE_NOTE\]/i;
const VOICE_NOTE_STRIP_REGEX = /\[\/?VOICE_NOTE\]/gi;
const DORMANT_WAVEFORM_BARS = [
  35, 58, 76, 44, 88, 62, 42, 84, 96, 68, 48, 78, 90, 52, 40, 80, 64, 92, 50, 70, 45, 60,
];

const QUICK_SUGGESTIONS = [
  'كيف أرفع مستواي و XP؟',
  'كيف أنشئ مجموعة جديدة؟',
  'كيف أنشر قصة أو Bishot؟',
  'كيف أعدل ملفي الشخصي؟',
];

const FALLBACK_ERROR_TEXT =
  'عذراً، أواجه ضغطاً كبيراً في الطلبات حالياً أو هناك مشكلة في الاتصال. يرجى المحاولة بعد قليل.';

const EVA_CHAT_HISTORY_KEY = 'eva_chat_history';

const createWelcomeMessage = (): EvaAIMessage => ({
  id: 'eva_welcome_msg',
  role: 'model',
  text: 'أنا إيفا، المساعد الذكي لتطبيق EVA. اطرح سؤالك مباشرة.',
});

function loadSavedMessages(): EvaAIMessage[] {
  try {
    if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(EVA_CHAT_HISTORY_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const valid = parsed
            .filter((m: any) => m && typeof m.text === 'string')
            .map((m: any, idx: number) => ({
              id: typeof m.id === 'string' && m.id ? m.id : `eva_hist_${idx}_${Date.now()}`,
              role: (m.role === 'user' ? 'user' : 'model') as 'user' | 'model',
              text: String(m.text),
              ...(m.isError ? { isError: true } : {}),
              ...(m.isVoiceNote
                ? {
                    isVoiceNote: true,
                    audioUrl: null,
                    isLoadingAudio: false,
                    audioError: false,
                    autoPlayAudio: false,
                  }
                : {}),
            }));
          if (valid.length > 0) return valid;
        }
      }
    }
  } catch {
    // Ignore malformed localStorage data and fallback to greeting
  }
  return [createWelcomeMessage()];
}

function formatVoiceErrorReason(code?: string, status?: number, details?: string): string {
  if (code === 'MISSING_KEY') return 'مفتاح API مفقود';
  if (
    code === 'MISSING_TTS_PERMISSION' ||
    (status === 401 &&
      typeof details === 'string' &&
      (details.toLowerCase().includes('text_to_speech') ||
        details.toLowerCase().includes('missing_permissions')))
  ) {
    return 'صلاحية الصوت مفقودة 401';
  }
  if (code === 'QUOTA_EXCEEDED' || status === 429) return 'انتهاء الحصة 429';
  if (status === 401) return 'مفتاح مرفوض 401';
  if (code && code.startsWith('HTTP ')) return code;
  if (typeof status === 'number' && status > 0) return `HTTP ${status}`;
  return code || 'خطأ شبكة';
}

async function generateElevenLabsAudio(text: string): Promise<string> {
  const response = await fetch('/api/elevenlabs/tts', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ text }),
  });

  if (!response.ok) {
    const rawErrorText = await response.text().catch(() => '');
    let errPayload: any = null;
    try {
      errPayload = rawErrorText ? JSON.parse(rawErrorText) : null;
    } catch {
      errPayload = null;
    }

    const detailsText = String(errPayload?.details || errPayload?.error || rawErrorText || '');
    console.error(
      'ElevenLabs API Error Details:',
      response.status,
      detailsText
    );

    const err = new Error(
      `TTS Failed with status ${response.status}: ${detailsText || 'Unknown error'}`
    ) as Error & { reason?: string };
    err.reason = formatVoiceErrorReason(
      errPayload?.code,
      errPayload?.status || response.status,
      detailsText
    );
    throw err;
  }

  const audioBlob = await response.blob();
  if (!audioBlob || audioBlob.size === 0) {
    throw new Error('ELEVENLABS_EMPTY_AUDIO');
  }

  return URL.createObjectURL(audioBlob);
}

function parseSafeBanTimestamp(value: unknown): number | null {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const ts = Date.parse(trimmed);
    return Number.isFinite(ts) ? ts : null;
  } catch {
    return null;
  }
}

function getLocalModerationKey(userId?: string | null): string {
  return `eva_ai_moderation_${userId || 'guest'}`;
}

function readLocalModeration(userId?: string | null): EvaModerationState {
  try {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
      return { ai_strikes: 0, ai_banned_until: null };
    }
    const raw = localStorage.getItem(getLocalModerationKey(userId));
    if (!raw) return { ai_strikes: 0, ai_banned_until: null };
    const parsed = JSON.parse(raw);
    const strikes =
      typeof parsed?.ai_strikes === 'number' && Number.isFinite(parsed.ai_strikes)
        ? Math.max(0, parsed.ai_strikes)
        : 0;
    const bannedUntil =
      parseSafeBanTimestamp(parsed?.ai_banned_until) !== null
        ? String(parsed.ai_banned_until)
        : null;
    return {
      ai_strikes: strikes,
      ai_banned_until: bannedUntil,
    };
  } catch {
    return { ai_strikes: 0, ai_banned_until: null };
  }
}

function writeLocalModeration(userId: string | undefined | null, state: EvaModerationState): void {
  try {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
    localStorage.setItem(getLocalModerationKey(userId), JSON.stringify(state));
  } catch {
    // Ignore storage quota or iframe restrictions
  }
}

function formatCountdown(ms: number): string {
  const safeMs = typeof ms === 'number' && Number.isFinite(ms) ? Math.max(0, ms) : 0;
  const totalSeconds = Math.max(0, Math.ceil(safeMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(
    seconds
  ).padStart(2, '0')}`;
}

// Memoized individual message row so old messages never re-render when new ones arrive
const EvaMessageBubble = React.memo(function EvaMessageBubble({
  msg,
  evaAvatar,
  evaName,
  avatarFailed,
  isAiMuted,
  onAvatarError,
  onSynthesizeVoiceNote,
}: {
  msg: EvaAIMessage;
  evaAvatar: string;
  evaName: string;
  avatarFailed: boolean;
  isAiMuted: boolean;
  onAvatarError: () => void;
  onSynthesizeVoiceNote: (msgId: string, text: string) => void;
}) {
  if (!msg) return null;
  const isUser = msg.role === 'user';

  if (isUser) {
    return (
      <div className="cv-msg flex w-full justify-start mt-6 mb-8 animate-eva-msg-in">
        <div className="bg-[#27272A] rounded-3xl rounded-tr-md px-5 py-3 text-white text-[15px] leading-relaxed shadow-sm max-w-[85%] transform-gpu">
          <p className="whitespace-pre-wrap break-words">{msg.text || ''}</p>
        </div>
      </div>
    );
  }

  // AI Messages: Audio-only waveform capsule for voice notes OR clean unboxed typography
  return (
    <div className="cv-msg flex w-full justify-end mt-6 mb-8 animate-eva-msg-in">
      <div className="flex w-full items-start gap-3 flex-row-reverse max-w-[92%]">
        <div className="relative shrink-0">
          {msg.isError ? (
            <div className="w-9 h-9 rounded-full bg-rose-500/10 border border-rose-500/20 flex items-center justify-center shrink-0">
              <AlertCircle className="w-4 h-4 text-rose-400" />
            </div>
          ) : avatarFailed ? (
            <div className="w-9 h-9 rounded-full bg-zinc-800 border border-white/10 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-purple-300" />
            </div>
          ) : (
            <img
              src={evaAvatar}
              alt={evaName}
              referrerPolicy="no-referrer"
              onError={onAvatarError}
              className="w-9 h-9 rounded-full object-cover border border-white/10 shadow-sm shrink-0"
            />
          )}
        </div>

        {msg.isVoiceNote ? (
          <div className="flex-1 flex justify-start pt-0.5">
            <div className="bg-white/5 border border-white/10 rounded-2xl p-3 inline-flex items-center max-w-full">
              {msg.isLoadingAudio ? (
                <div className="flex items-center gap-2.5 px-1 py-1 text-xs text-zinc-300">
                  <Loader2 className="w-4 h-4 animate-spin text-indigo-400 shrink-0" />
                  <span>جاري تسجيل الصوت...</span>
                </div>
              ) : msg.audioUrl ? (
                <VoiceNotePlayer
                  audioUrl={msg.audioUrl}
                  isMine={false}
                  autoPlay={Boolean(msg.autoPlayAudio && !isAiMuted)}
                />
              ) : msg.audioError ? (
                <div className="flex flex-wrap items-center gap-2.5 text-xs">
                  <span className="text-rose-300">
                    فشل تحميل الصوت
                    {msg.audioErrorReason ? (
                      <span dir="ltr" className="mr-1.5 text-[11px] font-mono text-rose-300/75">
                        ({msg.audioErrorReason})
                      </span>
                    ) : null}
                  </span>
                  <button
                    type="button"
                    onClick={() => onSynthesizeVoiceNote(msg.id, msg.text)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/15 text-white transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>إعادة المحاولة</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onSynthesizeVoiceNote(msg.id, msg.text)}
                  dir="ltr"
                  className="flex items-center gap-3 w-[210px] sm:w-[232px] max-w-full select-none text-left cursor-pointer group"
                  aria-label="تشغيل الرسالة الصوتية"
                >
                  <span className="w-9 h-9 rounded-full bg-white text-indigo-600 group-hover:bg-white/90 flex items-center justify-center shrink-0 transition-transform active:scale-90 shadow-sm">
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  </span>
                  <div className="flex-1 flex flex-col justify-center min-w-0 gap-1.5">
                    <div className="w-full h-5 flex items-center justify-between gap-[2.5px]">
                      {DORMANT_WAVEFORM_BARS.map((heightPct, idx) => (
                        <div
                          key={idx}
                          style={{ height: `${Math.max(24, heightPct)}%` }}
                          className="w-[2px] shrink-0 rounded-full bg-white/35 group-hover:bg-white/55 transition-colors"
                        />
                      ))}
                    </div>
                    <span dir="rtl" className="text-[10px] leading-none text-white/70 text-right">
                      اضغط للتشغيل
                    </span>
                  </div>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div
            className={`flex-1 text-[15px] leading-[1.7] tracking-wide pt-1 whitespace-pre-wrap break-words text-right ${
              msg.isError ? 'text-rose-300/90' : 'text-zinc-300'
            }`}
          >
            {msg.text || ''}
          </div>
        )}
      </div>
    </div>
  );
});

// Decoupled floating minimalist pill so typing never re-renders the message list
// and never programmatically focuses the input (mobile keyboard only opens on user tap)
const EvaChatInput = React.memo(function EvaChatInput({
  isTyping,
  onSendMessage,
}: {
  isTyping: boolean;
  onSendMessage: (text: string) => void;
}) {
  const [inputText, setInputText] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed || isTyping) return;
    setInputText('');
    onSendMessage(trimmed);
  };

  return (
    <div className="fixed bottom-6 left-4 right-4 max-w-2xl mx-auto z-30 pointer-events-none">
      <form
        onSubmit={handleSubmit}
        className="pointer-events-auto bg-[#18181B]/92 backdrop-blur-md gpu-layer border border-white/10 rounded-full flex items-center gap-2 p-1.5 pr-5 pl-1.5 shadow-2xl"
      >
        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder={isTyping ? 'عم تفكر، طول بالك...' : 'اسأل إيفا أي شيء...'}
          disabled={isTyping}
          className={`bg-transparent border-none outline-none text-white placeholder:text-zinc-500 w-full text-[15px] min-w-0 transition-opacity ${
            isTyping ? 'opacity-50 cursor-not-allowed' : ''
          }`}
        />
        <button
          type="submit"
          disabled={!inputText.trim() || isTyping}
          aria-label="إرسال"
          className={`w-9 h-9 rounded-full bg-white text-black flex items-center justify-center hover:bg-zinc-200 transition-all shrink-0 ${
            isTyping
              ? 'opacity-50 cursor-not-allowed hover:bg-white'
              : !inputText.trim()
              ? 'opacity-30 cursor-not-allowed hover:bg-white'
              : 'cursor-pointer'
          }`}
        >
          {isTyping ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <ArrowUp className="w-4 h-4 stroke-[2.25]" />
          )}
        </button>
      </form>
    </div>
  );
});

export const EvaAIChat: React.FC<EvaAIChatProps> = ({
  isOpen,
  onClose,
  onEscapeFakeBan,
}) => {
  const { currentUser, supabaseConfig } = useEva();
  const { evaName, evaAvatar, evaUserId, isOfficialEvaAccount } = useEvaProfile();

  const [messages, setMessages] = useState<EvaAIMessage[]>(() =>
    loadSavedMessages().slice(-CHAT_PAGE_SIZE)
  );
  const [hasMoreOlder, setHasMoreOlder] = useState(false);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [isVoiceCallOpen, setIsVoiceCallOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isAiMuted, setIsAiMuted] = useState<boolean>(loadSavedEvaMuted);
  const [activeWallpaper, setActiveWallpaper] = useState<EvaWallpaperId>(loadSavedEvaWallpaper);

  useEffect(() => {
    setAvatarFailed(false);
  }, [evaAvatar]);

  const [aiStrikes, setAiStrikes] = useState<number>(0);
  const [aiBannedUntil, setAiBannedUntil] = useState<string | null>(null);
  const [remainingMs, setRemainingMs] = useState<number>(0);
  const [isFakeBanned, setIsFakeBanned] = useState(false);
  const [fakeRemainingMs, setFakeRemainingMs] = useState<number>(FAKE_BAN_DISPLAY_START_MS);

  const chatContainerRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const messagesRef = useRef<EvaAIMessage[]>(messages);
  messagesRef.current = messages;

  const isPrependingOlderRef = useRef(false);
  const lastBottomMessageIdRef = useRef<string | null>(null);
  const persistedMessageIdsRef = useRef<Set<string>>(new Set());

  const isAiMutedRef = useRef<boolean>(isAiMuted);
  isAiMutedRef.current = isAiMuted;

  const isTypingRef = useRef<boolean>(isTyping);
  isTypingRef.current = isTyping;

  const aiStrikesRef = useRef<number>(aiStrikes);
  aiStrikesRef.current = aiStrikes;

  const aiBannedUntilRef = useRef<string | null>(aiBannedUntil);
  aiBannedUntilRef.current = aiBannedUntil;

  const isFakeBannedRef = useRef<boolean>(isFakeBanned);
  isFakeBannedRef.current = isFakeBanned;

  const onEscapeFakeBanRef = useRef(onEscapeFakeBan);
  onEscapeFakeBanRef.current = onEscapeFakeBan;

  const fakeBanTimeoutRef = useRef<number | null>(null);
  const createdBlobUrlsRef = useRef<Set<string>>(new Set());

  const revokeAllVoiceBlobUrls = useCallback(() => {
    createdBlobUrlsRef.current.forEach((url) => {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore revoke errors
      }
    });
    createdBlobUrlsRef.current.clear();
  }, []);

  useEffect(() => {
    return () => {
      revokeAllVoiceBlobUrls();
    };
  }, [revokeAllVoiceBlobUrls]);

  const handleAvatarError = useCallback(() => {
    setAvatarFailed(true);
  }, []);

  const persistModerationState = useCallback(
    async (userId: string | undefined | null, nextState: EvaModerationState) => {
      writeLocalModeration(userId, nextState);
      if (!userId || !supabase) return;

      try {
        await supabase
          .from('profiles')
          .update({
            ai_strikes: nextState.ai_strikes,
            ai_banned_until: nextState.ai_banned_until,
          })
          .eq('id', userId);
      } catch {
        // Resilient fallback: localStorage keeps moderation intact if DB update fails
      }
    },
    []
  );

  // Sync user's AI moderation strikes & ban expiration on open / user switch
  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    const userId = currentUser?.id;

    const applyModeration = async (rawStrikes: number, rawBannedUntil: string | null) => {
      if (cancelled) return;
      const safeStrikes =
        typeof rawStrikes === 'number' && Number.isFinite(rawStrikes)
          ? Math.max(0, rawStrikes)
          : 0;
      const banTime = parseSafeBanTimestamp(rawBannedUntil);

      if (banTime !== null && rawBannedUntil) {
        const diff = banTime - Date.now();
        if (diff <= 0) {
          setAiStrikes(0);
          setAiBannedUntil(null);
          setRemainingMs(0);
          await persistModerationState(userId, { ai_strikes: 0, ai_banned_until: null });
          return;
        }
        setAiStrikes(safeStrikes);
        setAiBannedUntil(rawBannedUntil);
        setRemainingMs(diff);
        writeLocalModeration(userId, { ai_strikes: safeStrikes, ai_banned_until: rawBannedUntil });
        return;
      }

      setAiStrikes(safeStrikes);
      setAiBannedUntil(null);
      setRemainingMs(0);
      writeLocalModeration(userId, { ai_strikes: safeStrikes, ai_banned_until: null });
    };

    const syncModeration = async () => {
      const localState = readLocalModeration(userId);
      await applyModeration(localState.ai_strikes, localState.ai_banned_until);

      if (!userId || !supabase) return;

      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('ai_strikes, ai_banned_until')
          .eq('id', userId)
          .maybeSingle();

        if (cancelled || error || !data) return;

        const dbStrikes =
          typeof data.ai_strikes === 'number' && Number.isFinite(data.ai_strikes)
            ? data.ai_strikes
            : 0;
        const dbBannedUntil =
          parseSafeBanTimestamp(data.ai_banned_until) !== null
            ? String(data.ai_banned_until)
            : null;

        await applyModeration(dbStrikes, dbBannedUntil);
      } catch {
        // Keep local fallback
      }
    };

    void syncModeration();

    return () => {
      cancelled = true;
    };
  }, [isOpen, currentUser?.id, persistModerationState]);

  // Live 1-second countdown timer while banned; auto-lifts ban at 0
  useEffect(() => {
    const banTimestamp = parseSafeBanTimestamp(aiBannedUntil);
    if (banTimestamp === null) {
      setRemainingMs(0);
      return;
    }

    const tick = () => {
      const diff = banTimestamp - Date.now();
      if (diff <= 0) {
        setAiStrikes(0);
        setAiBannedUntil(null);
        setRemainingMs(0);
        void persistModerationState(currentUser?.id, {
          ai_strikes: 0,
          ai_banned_until: null,
        });
        return false;
      }
      setRemainingMs(diff);
      return true;
    };

    if (!tick()) return;
    if (typeof window === 'undefined') return;

    const intervalId = window.setInterval(() => {
      if (!tick()) {
        window.clearInterval(intervalId);
      }
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [aiBannedUntil, currentUser?.id, persistModerationState]);

  // Clean up pending fake-ban timeout on unmount and notify if escaped mid-ban
  useEffect(() => {
    return () => {
      if (fakeBanTimeoutRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(fakeBanTimeoutRef.current);
        fakeBanTimeoutRef.current = null;
      }
      if (isFakeBannedRef.current) {
        onEscapeFakeBanRef.current?.();
      }
    };
  }, []);

  // Slowly tick down the fake 5-hour countdown during the 5-second prank
  useEffect(() => {
    if (!isFakeBanned) return;
    setFakeRemainingMs(FAKE_BAN_DISPLAY_START_MS);
    if (typeof window === 'undefined') return;

    const intervalId = window.setInterval(() => {
      setFakeRemainingMs((prev) => Math.max(0, prev - 1000));
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [isFakeBanned]);

  const isRealBanned = Boolean(aiBannedUntil && remainingMs > 0);
  const isBanned = isFakeBanned || isRealBanned;

  // Paginated Supabase Sync (latest 25 messages only) + Scoped Realtime for owner manual replies + strict cleanup
  useEffect(() => {
    if (!isOpen) {
      revokeAllVoiceBlobUrls();
      setHasMoreOlder(false);
      setIsLoadingOlder(false);
      // Trim in-memory messages on close so RAM never accumulates across opens
      setMessages((prev) =>
        prev.length > CHAT_PAGE_SIZE ? prev.slice(-CHAT_PAGE_SIZE) : prev
      );
      return;
    }

    const myId = currentUser?.id ? String(currentUser.id).trim() : '';
    const officialEvaId = evaUserId ? String(evaUserId).trim() : '';
    const client = supabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();

    if (!myId || !officialEvaId || isOfficialEvaAccount || myId === officialEvaId || !client) {
      return;
    }

    let isMounted = true;
    persistedMessageIdsRef.current.clear();

    const mapDbRowToEvaMessage = (row: any): EvaAIMessage => {
      const normalized = normalizeMessage(row);
      const isMine = String(normalized.senderId) === myId;
      const isVoice =
        String(row?.message_type || (normalized as any).message_type || '').toLowerCase() ===
        'ai_voice_note';
      return {
        id: String(normalized.id),
        role: isMine ? 'user' : 'model',
        text: normalized.text,
        createdAt: normalized.createdAt,
        ...(isVoice && !isMine
          ? {
              isVoiceNote: true,
              audioUrl: null,
              isLoadingAudio: false,
              audioError: false,
              autoPlayAudio: false,
            }
          : {}),
      };
    };

    const loadLatestPage = async () => {
      try {
        const result = await fetchPaginatedDirectMessages({
          client,
          myId,
          partnerId: officialEvaId,
          limit: CHAT_PAGE_SIZE,
        });
        if (!isMounted) return;

        setHasMoreOlder(result.hasMore);
        if (result.messages.length > 0) {
          const mapped = result.messages
            .map((m) => mapDbRowToEvaMessage(m))
            .slice(-MAX_MEMORY_MESSAGES_PER_CHAT);
          mapped.forEach((m) => persistedMessageIdsRef.current.add(m.id));
          setMessages(mapped);
        }
      } catch (err) {
        console.warn('EvaAIChat initial paginated fetch note:', err);
      }
    };

    void loadLatestPage();

    const handleRealtimeInsert = (payload: any) => {
      if (!isMounted || !payload?.new) return;
      const raw = payload.new;
      const incomingSender = String(raw.sender_id || '').trim();
      const incomingReceiver = String(raw.receiver_id || '').trim();
      if (incomingSender !== officialEvaId || incomingReceiver !== myId) return;

      const normalized = normalizeMessage(raw);
      if (!normalized.text || isNotificationPayload(normalized.text)) return;

      const incomingId = String(normalized.id);
      if (persistedMessageIdsRef.current.has(incomingId)) return;
      persistedMessageIdsRef.current.add(incomingId);

      const incomingMsg = mapDbRowToEvaMessage(raw);
      const incomingTs = Date.parse(incomingMsg.createdAt || '') || Date.now();

      setMessages((prev) => {
        const list = Array.isArray(prev) ? prev : [];
        // Dedupe against recently appended local AI reply with identical text
        const alreadyExists = list.some((m) => {
          if (m.id === incomingMsg.id) return true;
          if (m.role !== 'model') return false;
          if (m.text.trim() !== incomingMsg.text.trim()) return false;
          const mTs = m.createdAt ? Date.parse(m.createdAt) : Date.now();
          return Math.abs(incomingTs - mTs) < 8000;
        });
        if (alreadyExists) return list;

        const cleaned =
          list.length === 1 && list[0]?.id === 'eva_welcome_msg' ? [] : list;
        return [...cleaned, incomingMsg].slice(-MAX_MEMORY_MESSAGES_PER_CHAT);
      });
    };

    const channel = client
      .channel(`eva_ai_chat_${myId}_${officialEvaId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'eva_messages',
          filter: `receiver_id=eq.${myId}`,
        },
        handleRealtimeInsert
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `receiver_id=eq.${myId}`,
        },
        handleRealtimeInsert
      )
      .subscribe();

    return () => {
      isMounted = false;
      void client.removeChannel(channel);
    };
  }, [
    isOpen,
    currentUser?.id,
    evaUserId,
    isOfficialEvaAccount,
    supabaseConfig,
    revokeAllVoiceBlobUrls,
  ]);

  // Load older chunk of 25 messages ONLY when scrolling to the top (preserving exact scroll position)
  const handleMessagesScroll = useCallback(async () => {
    const el = scrollContainerRef.current;
    if (
      !el ||
      el.scrollTop > 48 ||
      !hasMoreOlder ||
      isLoadingOlder ||
      isOfficialEvaAccount
    ) {
      return;
    }

    const myId = currentUser?.id ? String(currentUser.id).trim() : '';
    const officialEvaId = evaUserId ? String(evaUserId).trim() : '';
    const client = supabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (!myId || !officialEvaId || myId === officialEvaId || !client) return;

    const currentList = Array.isArray(messagesRef.current) ? messagesRef.current : [];
    const oldestWithTimestamp = currentList.find((m) => Boolean(m?.createdAt));
    if (!oldestWithTimestamp?.createdAt) {
      setHasMoreOlder(false);
      return;
    }

    const prevScrollHeight = el.scrollHeight;
    const prevScrollTop = el.scrollTop;
    isPrependingOlderRef.current = true;
    setIsLoadingOlder(true);

    try {
      const result = await fetchPaginatedDirectMessages({
        client,
        myId,
        partnerId: officialEvaId,
        limit: CHAT_PAGE_SIZE,
        beforeCreatedAt: oldestWithTimestamp.createdAt,
      });

      setHasMoreOlder(result.hasMore);

      if (result.messages.length > 0) {
        const olderMapped: EvaAIMessage[] = result.messages.map((m) => {
          const isMine = String(m.senderId) === myId;
          const isVoice =
            String((m as any).message_type || '').toLowerCase() === 'ai_voice_note';
          persistedMessageIdsRef.current.add(String(m.id));
          return {
            id: String(m.id),
            role: isMine ? 'user' : 'model',
            text: m.text,
            createdAt: m.createdAt,
            ...(isVoice && !isMine
              ? {
                  isVoiceNote: true,
                  audioUrl: null,
                  isLoadingAudio: false,
                  audioError: false,
                  autoPlayAudio: false,
                }
              : {}),
          };
        });

        setMessages((prev) => {
          const existing = Array.isArray(prev) ? prev : [];
          const existingIds = new Set(existing.map((m) => m.id));
          const uniqueOlder = olderMapped.filter((m) => !existingIds.has(m.id));
          if (uniqueOlder.length === 0) return existing;
          // Enforce memory cap while keeping the newly scrolled older messages visible
          return [...uniqueOlder, ...existing].slice(0, MAX_MEMORY_MESSAGES_PER_CHAT);
        });

        requestAnimationFrame(() => {
          const container = scrollContainerRef.current;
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
      setIsLoadingOlder(false);
    }
  }, [hasMoreOlder, isLoadingOlder, isOfficialEvaAccount, currentUser?.id, evaUserId, supabaseConfig]);

  // Scroll to bottom smoothly ONLY when new messages arrive at the bottom — NEVER when prepending older chunks
  useEffect(() => {
    if (!isOpen || isPrependingOlderRef.current) return;
    const latestId = messages.length > 0 ? messages[messages.length - 1]?.id || null : null;
    const bottomChanged = latestId !== lastBottomMessageIdRef.current;
    lastBottomMessageIdRef.current = latestId;

    if (!bottomChanged && !isTyping && !isBanned) return;
    const timer = setTimeout(() => {
      if (!isPrependingOlderRef.current) {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }
    }, 80);
    return () => clearTimeout(timer);
  }, [isOpen, messages, isTyping, isBanned]);

  // Sync compact chat cache to localStorage (capped to latest 25 lightweight text entries — zero Base64/blob URLs)
  useEffect(() => {
    try {
      if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
      if (messages.length === 1 && messages[0]?.id === 'eva_welcome_msg') {
        localStorage.removeItem(EVA_CHAT_HISTORY_KEY);
      } else {
        const serializable = messages.slice(-CHAT_PAGE_SIZE).map((m) => ({
          id: m.id,
          role: m.role,
          text: m.text,
          ...(m.createdAt ? { createdAt: m.createdAt } : {}),
          ...(m.isError ? { isError: true } : {}),
          ...(m.isVoiceNote ? { isVoiceNote: true } : {}),
        }));
        localStorage.setItem(EVA_CHAT_HISTORY_KEY, JSON.stringify(serializable));
      }
    } catch {
      // Ignore storage quota or iframe restrictions
    }
  }, [messages]);

  const handleResetChat = useCallback(() => {
    try {
      if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
        localStorage.removeItem(EVA_CHAT_HISTORY_KEY);
      }
    } catch {
      // Ignore storage errors
    }
    revokeAllVoiceBlobUrls();
    setMessages([createWelcomeMessage()]);
    setIsTyping(false);
  }, [revokeAllVoiceBlobUrls]);

  const handleToggleAiMuted = useCallback(() => {
    setIsAiMuted((prev) => {
      const next = !prev;
      isAiMutedRef.current = next;
      try {
        if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
          localStorage.setItem(EVA_AI_MUTED_KEY, String(next));
        }
      } catch {
        // Ignore storage errors
      }
      // Pause any active audio players inside EVA AI chat immediately when muted
      if (next && chatContainerRef.current) {
        chatContainerRef.current.querySelectorAll('audio').forEach((audioEl) => {
          try {
            audioEl.pause();
          } catch {
            // Ignore pause errors
          }
        });
      }
      return next;
    });
  }, []);

  const handleSelectWallpaper = useCallback((wallpaperId: EvaWallpaperId) => {
    setActiveWallpaper(wallpaperId);
    try {
      if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
        localStorage.setItem(EVA_AI_WALLPAPER_KEY, wallpaperId);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const synthesizeVoiceNoteForMessage = useCallback(async (msgId: string, spokenText: string) => {
    const cleanText = spokenText.trim();
    if (!cleanText) return;

    const existing = messagesRef.current.find((m) => m.id === msgId);
    if (existing?.isLoadingAudio) return;

    const shouldAutoPlay = !isAiMutedRef.current;

    setMessages((prev) =>
      (Array.isArray(prev) ? prev : []).map((m) =>
        m.id === msgId
          ? {
              ...m,
              isLoadingAudio: true,
              audioError: false,
              audioErrorReason: null,
              autoPlayAudio: shouldAutoPlay,
            }
          : m
      )
    );

    try {
      const audioUrl = await generateElevenLabsAudio(cleanText);
      createdBlobUrlsRef.current.add(audioUrl);
      setMessages((prev) =>
        (Array.isArray(prev) ? prev : []).map((m) =>
          m.id === msgId
            ? {
                ...m,
                audioUrl,
                isLoadingAudio: false,
                audioError: false,
                audioErrorReason: null,
                autoPlayAudio: !isAiMutedRef.current,
              }
            : m
        )
      );
    } catch (ttsErr: any) {
      console.error('EVA Voice Note TTS Error:', ttsErr);
      setMessages((prev) =>
        (Array.isArray(prev) ? prev : []).map((m) =>
          m.id === msgId
            ? {
                ...m,
                audioUrl: null,
                isLoadingAudio: false,
                audioError: true,
                audioErrorReason:
                  typeof ttsErr?.reason === 'string' && ttsErr.reason
                    ? ttsErr.reason
                    : 'خطأ غير متوقع',
                autoPlayAudio: false,
              }
            : m
        )
      );
    }
  }, []);

  const handleClose = useCallback(() => {
    if (isFakeBannedRef.current) {
      if (fakeBanTimeoutRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(fakeBanTimeoutRef.current);
        fakeBanTimeoutRef.current = null;
      }
      setIsFakeBanned(false);
      onEscapeFakeBan?.();
    }
    onClose();
  }, [onClose, onEscapeFakeBan]);

  const handleSendMessage = useCallback(
    async (rawText: string) => {
      const textToSend = rawText.trim();
      const activeBanTime = parseSafeBanTimestamp(aiBannedUntilRef.current);
      if (
        !textToSend ||
        isTypingRef.current ||
        isFakeBannedRef.current ||
        (activeBanTime !== null && activeBanTime > Date.now())
      ) {
        return;
      }

      const nowIso = new Date().toISOString();
      const userMsg: EvaAIMessage = {
        id: `user_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        role: 'user',
        text: textToSend,
        createdAt: nowIso,
      };

      const historySnapshot = (Array.isArray(messagesRef.current) ? messagesRef.current : [])
        .filter((m) => m && !m.isError && m.id !== 'eva_welcome_msg')
        .slice(-20);

      setMessages((prev) =>
        [...(Array.isArray(prev) ? prev : []), userMsg].slice(-MAX_MEMORY_MESSAGES_PER_CHAT)
      );

      // Persist user message to Supabase linked to EVA's official account (run.egg@gmail.com)
      const myId = currentUser?.id ? String(currentUser.id).trim() : '';
      const officialEvaId = evaUserId ? String(evaUserId).trim() : '';
      const dbClient = supabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
      if (myId && officialEvaId && !isOfficialEvaAccount && myId !== officialEvaId && dbClient) {
        void persistEvaConversationMessage({
          client: dbClient,
          senderId: myId,
          receiverId: officialEvaId,
          text: textToSend,
        }).then((saved) => {
          if (saved?.id) persistedMessageIdsRef.current.add(saved.id);
        });
      }

      setIsTyping(true);

      try {
        const requestPayload = JSON.stringify({
          messages: historySnapshot.map((m) => ({ role: m.role, text: m.text })),
          userMessage: textToSend,
          userName: currentUser?.username || '',
        });

        let response: Response | null = null;
        let data: any = null;

        for (let attempt = 0; attempt < 2; attempt += 1) {
          response = await fetch('/api/gemini/eva-chat', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: requestPayload,
          });

          data = await response.json().catch(() => null);

          if ((response.status === 503 || response.status === 429) && attempt === 0) {
            // Wait 1.5 seconds and silently retry once on 503/429 rate-limit or high demand
            await new Promise((resolve) => setTimeout(resolve, 1500));
            continue;
          }

          break;
        }

        if (!response || !response.ok || !data?.success || !data?.reply) {
          console.error('Gemini API Error:', { status: response?.status, data });
          throw new Error('EVA_AI_REQUEST_FAILED');
        }

        const rawReply = String(data.reply).trim();
        if (NO_REPLY_EXACT_REGEX.test(rawReply)) {
          // Intentional silent response (farewell/closing or pure spam): no bubble, no error, no lockout
          return;
        }

        const hasViolation = VIOLATION_TAG_REGEX.test(rawReply);
        const strippedControlReply = rawReply
          .replace(VIOLATION_STRIP_REGEX, ' ')
          .replace(IGNORE_STRIP_REGEX, '')
          .replace(NO_REPLY_STRIP_REGEX, '')
          .trim();

        const voiceNoteMatch = strippedControlReply.match(VOICE_NOTE_TAG_REGEX);
        let isVoiceNote = false;
        let cleanReply = strippedControlReply;

        if (voiceNoteMatch) {
          const extractedVoiceText = voiceNoteMatch[1].replace(VOICE_NOTE_STRIP_REGEX, '').trim();
          if (extractedVoiceText) {
            isVoiceNote = true;
            cleanReply = extractedVoiceText;
          } else {
            cleanReply = strippedControlReply.replace(VOICE_NOTE_STRIP_REGEX, '').trim();
          }
        } else if (VOICE_NOTE_OPEN_REGEX.test(strippedControlReply)) {
          const fallbackVoiceText = strippedControlReply.replace(VOICE_NOTE_STRIP_REGEX, '').trim();
          if (fallbackVoiceText) {
            isVoiceNote = true;
            cleanReply = fallbackVoiceText;
          } else {
            cleanReply = '';
          }
        }

        const resolvedText =
          cleanReply ||
          (hasViolation
            ? 'التزم بالاحترام في حديثك، تكرار هذه الألفاظ سيعرضك للحظر من الدردشة.'
            : '');

        if (!resolvedText) {
          // Never render an empty bubble or trigger an error if control tags left no text
          return;
        }

        const aiMsgId = `eva_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const aiCreatedAt = new Date().toISOString();
        const aiMsg: EvaAIMessage = isVoiceNote
          ? {
              id: aiMsgId,
              role: 'model',
              text: resolvedText,
              createdAt: aiCreatedAt,
              isVoiceNote: true,
              audioUrl: null,
              isLoadingAudio: true,
              audioError: false,
              autoPlayAudio: !isAiMutedRef.current,
            }
          : {
              id: aiMsgId,
              role: 'model',
              text: resolvedText,
              createdAt: aiCreatedAt,
            };

        setMessages((prev) =>
          [...(Array.isArray(prev) ? prev : []), aiMsg].slice(-MAX_MEMORY_MESSAGES_PER_CHAT)
        );

        // Persist EVA's reply to Supabase (text-only + lightweight voice flag — NEVER Base64 audio)
        if (myId && officialEvaId && !isOfficialEvaAccount && myId !== officialEvaId && dbClient) {
          void persistEvaConversationMessage({
            client: dbClient,
            senderId: officialEvaId,
            receiverId: myId,
            text: resolvedText,
            isVoiceNote,
          }).then((saved) => {
            if (saved?.id) persistedMessageIdsRef.current.add(saved.id);
          });
        }

        if (isVoiceNote) {
          setIsTyping(false);
          void synthesizeVoiceNoteForMessage(aiMsgId, resolvedText);
        }

        if (hasViolation) {
          const nextStrikes = aiStrikesRef.current + 1;
          setAiStrikes(nextStrikes);

          if (nextStrikes >= MAX_STRIKES) {
            // Real 5-hour ban on 3rd strike
            if (fakeBanTimeoutRef.current !== null && typeof window !== 'undefined') {
              window.clearTimeout(fakeBanTimeoutRef.current);
              fakeBanTimeoutRef.current = null;
            }
            setIsFakeBanned(false);

            const nextBannedUntil = new Date(Date.now() + BAN_DURATION_MS).toISOString();
            setAiBannedUntil(nextBannedUntil);
            setRemainingMs(BAN_DURATION_MS);

            void persistModerationState(currentUser?.id, {
              ai_strikes: nextStrikes,
              ai_banned_until: nextBannedUntil,
            });
          } else {
            // Fake 5-second ban joke (displays 5-hour countdown then lifts with sassy message)
            void persistModerationState(currentUser?.id, {
              ai_strikes: nextStrikes,
              ai_banned_until: null,
            });

            setIsFakeBanned(true);

            if (typeof window !== 'undefined') {
              if (fakeBanTimeoutRef.current !== null) {
                window.clearTimeout(fakeBanTimeoutRef.current);
              }
              fakeBanTimeoutRef.current = window.setTimeout(() => {
                fakeBanTimeoutRef.current = null;
                setIsFakeBanned(false);
                const unbanIso = new Date().toISOString();
                setMessages((prev) =>
                  [
                    ...(Array.isArray(prev) ? prev : []),
                    {
                      id: `eva_unban_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                      role: 'model' as const,
                      text: FAKE_UNBAN_MESSAGE,
                      createdAt: unbanIso,
                    },
                  ].slice(-MAX_MEMORY_MESSAGES_PER_CHAT)
                );
                if (myId && officialEvaId && !isOfficialEvaAccount && myId !== officialEvaId && dbClient) {
                  void persistEvaConversationMessage({
                    client: dbClient,
                    senderId: officialEvaId,
                    receiverId: myId,
                    text: FAKE_UNBAN_MESSAGE,
                  }).then((saved) => {
                    if (saved?.id) persistedMessageIdsRef.current.add(saved.id);
                  });
                }
              }, FAKE_BAN_DURATION_MS);
            }
          }
        }
      } catch (error) {
        console.error('Gemini API Error:', error);
        const fallbackMessage: EvaAIMessage = {
          id: `eva_err_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          role: 'model',
          text: FALLBACK_ERROR_TEXT,
          isError: true,
        };
        setMessages((prev) =>
          [...(Array.isArray(prev) ? prev : []), fallbackMessage].slice(-MAX_MEMORY_MESSAGES_PER_CHAT)
        );
      } finally {
        setIsTyping(false);
      }
    },
    [
      currentUser?.id,
      currentUser?.username,
      evaUserId,
      isOfficialEvaAccount,
      supabaseConfig,
      persistModerationState,
      synthesizeVoiceNoteForMessage,
    ]
  );

  if (!isOpen) return null;

  const safeMessages = Array.isArray(messages) ? messages : [];
  const wallpaperPreset = getEvaWallpaperPreset(activeWallpaper);

  const modalContent = (
    <div
      dir="rtl"
      className="fixed inset-0 z-[95000] flex justify-center bg-[#0a0a0c]"
    >
      <div
        ref={chatContainerRef}
        style={wallpaperPreset.chatStyle}
        className="relative flex flex-col w-full max-w-2xl h-[100dvh] text-white overflow-hidden transition-colors duration-200"
      >
        {/* Invisible Glass Sticky Top Header */}
        <header className="sticky top-0 z-50 bg-[#09090B]/75 backdrop-blur-md gpu-layer border-b border-white/[0.06] px-4 py-3 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleClose}
              aria-label="رجوع"
              className="w-8 h-8 rounded-full text-zinc-400 hover:text-white hover:bg-white/[0.06] flex items-center justify-center transition-colors cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" />
            </button>

            <div className="relative shrink-0">
              {avatarFailed ? (
                <div className="w-9 h-9 rounded-full bg-zinc-800 border border-white/10 flex items-center justify-center">
                  <Sparkles className="w-4 h-4 text-purple-300" />
                </div>
              ) : (
                <img
                  src={evaAvatar}
                  alt={evaName}
                  referrerPolicy="no-referrer"
                  onError={handleAvatarError}
                  className="w-9 h-9 rounded-full object-cover border border-white/10 shadow-sm shrink-0"
                />
              )}
              <span
                className={`absolute bottom-0 right-0 w-2.5 h-2.5 border-2 border-[#09090B] rounded-full ${
                  isBanned ? 'bg-red-500' : 'bg-green-500'
                }`}
              />
            </div>

            <div className="flex flex-col">
              <div className="flex items-center gap-1.5">
                <h2 className="text-sm font-semibold tracking-tight text-zinc-100">
                  {evaName}
                </h2>
                <OfficialEvaBadge size="xs" />
                {isAiMuted && (
                  <BellOff
                    className="w-3.5 h-3.5 text-zinc-400 shrink-0"
                    aria-label="تم كتم الرسائل"
                  />
                )}
              </div>
              <span className="text-[11px] text-zinc-400">
                {isBanned
                  ? 'الدردشة محظورة مؤقتاً'
                  : isTyping
                  ? 'عم تفكر...'
                  : isAiMuted
                  ? 'الرسائل مكتومة'
                  : 'المساعد الذكي'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isBanned}
              onClick={() => setIsVoiceCallOpen(true)}
              title={`مكالمة صوتية مع ${evaName}`}
              aria-label={`مكالمة صوتية مع ${evaName}`}
              className={`w-10 h-10 rounded-full flex items-center justify-center transition-[transform,background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-90 ${
                isBanned
                  ? 'text-zinc-600 cursor-not-allowed opacity-40 border border-white/5'
                  : 'bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/25 text-emerald-300 hover:text-emerald-200 cursor-pointer'
              }`}
            >
              <Phone className="w-[18px] h-[18px]" />
            </button>

            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              title={`إعدادات ${evaName}`}
              aria-label={`إعدادات ${evaName}`}
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/15 border border-white/10 text-zinc-200 hover:text-white flex items-center justify-center transition-[transform,background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-90 cursor-pointer"
            >
              <Settings className="w-[18px] h-[18px]" />
            </button>
          </div>
        </header>

        {/* Scrollable Messages Feed (ultra-clean spacing, hidden scrollbar, scroll-up pagination) */}
        <div
          ref={scrollContainerRef}
          onScroll={handleMessagesScroll}
          className={`flex-1 overflow-y-auto px-4 pt-2 ${
            isBanned ? 'pb-36' : 'pb-28'
          } scroll-container [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden`}
        >
          {isLoadingOlder && (
            <div className="flex items-center justify-center py-3 text-zinc-400">
              <Loader2 className="w-4 h-4 animate-spin" />
            </div>
          )}
          {/* Minimal Quick Suggestions on Fresh Chat (Hidden if Banned) */}
          {safeMessages.length === 1 && !isBanned && (
            <div className="mt-2 mb-6 flex flex-wrap gap-2">
              {QUICK_SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  disabled={isTyping}
                  onClick={() => void handleSendMessage(suggestion)}
                  className="text-xs px-3.5 py-2 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-300 hover:text-zinc-100 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          )}

          {safeMessages.map((msg) => (
            <EvaMessageBubble
              key={msg.id}
              msg={msg}
              evaAvatar={evaAvatar}
              evaName={evaName}
              avatarFailed={avatarFailed}
              isAiMuted={isAiMuted}
              onAvatarError={handleAvatarError}
              onSynthesizeVoiceNote={synthesizeVoiceNoteForMessage}
            />
          ))}

          {/* CSS-Animated Thinking Indicator using live EVA Avatar */}
          {isTyping && (
            <div className="flex w-full justify-end mt-6 mb-8 animate-eva-msg-in animate-in fade-in slide-in-from-bottom-2 duration-300">
              <div className="flex w-full items-start gap-3 flex-row-reverse max-w-[92%]">
                <div className="relative shrink-0">
                  {avatarFailed ? (
                    <div className="w-10 h-10 rounded-full bg-zinc-800 border border-purple-500/30 shadow-[0_0_15px_rgba(168,85,247,0.4)] flex items-center justify-center animate-[pulse_1.5s_ease-in-out_infinite]">
                      <Sparkles className="w-4 h-4 text-purple-300" />
                    </div>
                  ) : (
                    <img
                      src={evaAvatar}
                      alt={evaName}
                      referrerPolicy="no-referrer"
                      onError={handleAvatarError}
                      className="w-10 h-10 rounded-full object-cover border border-purple-500/30 shadow-[0_0_15px_rgba(168,85,247,0.4)] animate-[pulse_1.5s_ease-in-out_infinite]"
                    />
                  )}
                </div>
                <div className="flex-1 text-zinc-400 text-[14px] leading-[1.7] pt-1 flex items-center justify-start gap-1">
                  <span className="animate-pulse">عم تفكر، طول بالك</span>
                  <span dir="ltr" className="flex space-x-0.5 ml-1">
                    <span className="animate-bounce" style={{ animationDelay: '0ms' }}>
                      .
                    </span>
                    <span className="animate-bounce" style={{ animationDelay: '150ms' }}>
                      .
                    </span>
                    <span className="animate-bounce" style={{ animationDelay: '300ms' }}>
                      .
                    </span>
                  </span>
                </div>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Conditionally render Ban Countdown Box OR Floating Minimalist Input Pill */}
        {isFakeBanned || isRealBanned ? (
          <div className="fixed bottom-6 left-4 right-4 max-w-2xl mx-auto z-30">
            <div className="bg-red-950/65 backdrop-blur-md gpu-layer border border-red-500/30 rounded-2xl p-4 text-center animate-eva-msg-in">
              <div className="flex items-center justify-center gap-2 mb-1.5">
                <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
                <p className="text-sm font-medium text-red-100">
                  🚫 تم حظرك مؤقتاً بسبب مخالفة شروط مجتمع إيفا.
                </p>
              </div>
              <p className="text-xs text-red-300/75 mb-2">
                سيتم رفع الحظر تلقائياً بعد انتهاء المهلة:
              </p>
              <div
                dir="ltr"
                className="inline-flex items-center justify-center px-4 py-1.5 rounded-xl bg-red-950/60 border border-red-500/30 text-xl font-mono font-bold tracking-widest text-red-400 drop-shadow-[0_0_10px_rgba(248,113,113,0.7)]"
              >
                {formatCountdown(isFakeBanned ? fakeRemainingMs : remainingMs)}
              </div>
            </div>
          </div>
        ) : (
          <EvaChatInput isTyping={isTyping} onSendMessage={handleSendMessage} />
        )}
      </div>

      {isSettingsOpen && (
        <EvaAISettingsSheet
          isOpen={isSettingsOpen}
          onClose={() => setIsSettingsOpen(false)}
          isMuted={isAiMuted}
          onToggleMute={handleToggleAiMuted}
          activeWallpaperId={activeWallpaper}
          onSelectWallpaper={handleSelectWallpaper}
          onResetChat={handleResetChat}
          avatarFailed={avatarFailed}
          onAvatarError={handleAvatarError}
        />
      )}

      {isVoiceCallOpen && (
        <EvaVoiceCallOverlay
          isOpen={isVoiceCallOpen}
          onClose={() => setIsVoiceCallOpen(false)}
          userName={currentUser?.username}
        />
      )}
    </div>
  );

  return typeof document !== 'undefined' && document.body
    ? createPortal(modalContent, document.body)
    : modalContent;
};

export default EvaAIChat;
