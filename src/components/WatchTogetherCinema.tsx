import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Crown,
  Link2,
  Maximize,
  Maximize2,
  Minimize,
  Pause,
  Play,
  RefreshCw,
  Search,
  Tv,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { AnimatedSheet } from './MotionPrimitives';
import {
  getSupabaseClient,
  saveStoredSessionUser,
  supabase as defaultSupabase,
} from '../lib/supabase';
import { getLevelInfo } from '../lib/feedAlgorithm';
import { MAX_LEVEL, getLevelConfig } from '../lib/levelConfig';
import { useEva } from '../context/EvaContext';
import { useAppSync } from '../context/AppSyncContext';
import {
  ActiveWatchPartyRoom,
  WATCH_PARTY_AUTO_JOIN_EVENT,
  WATCH_PARTY_MAX_VIEWERS,
  WATCH_PARTY_REMIND_COOLDOWN_SEC,
  computeSyncedRoomTime,
  consumeAutoJoinWatchPartyForChat,
} from '../services/watchPartyService';
import {
  BISHO_CINEMA_CATEGORIES,
  BishoCinemaVideo,
  searchBishoVideos,
} from '../services/bishoCinemaSearch';
import {
  BISHO_QA_MOCK_WATCHER_EVENT,
  BISHO_WATCH_XP_UPDATED_EVENT,
  checkIsDevAccount,
  getQaMockWatcherEnabled,
} from '../lib/devQaSandbox';

export type WatchMediaType = 'youtube' | 'direct';

export interface WatchSessionState {
  url: string;
  mediaType: WatchMediaType;
  videoId?: string;
  title?: string;
  thumbnail?: string;
  channelName?: string;
  startedById: string;
  startedByName: string;
  initialTime: number;
  initialPlaying: boolean;
  sessionKey: string;
}

export interface WatchPendingInvite {
  url: string;
  mediaType: WatchMediaType;
  videoId?: string;
  title?: string;
  thumbnail?: string;
  channelName?: string;
  senderId: string;
  senderName: string;
  currentTime: number;
  isPlaying: boolean;
  sentAt: number;
  viewerCount?: number;
  maxViewers?: number;
}

export interface WatchSyncCommand {
  action: 'play' | 'pause' | 'seek';
  currentTime: number;
  sentAt: number;
  senderId: string;
  seq: number;
}

export interface ParsedWatchMedia {
  ok: true;
  mediaType: WatchMediaType;
  url: string;
  videoId?: string;
  title?: string;
  thumbnail?: string;
  channelName?: string;
}

export interface ParsedWatchMediaError {
  ok: false;
  error: string;
}

const INVALID_URL_AR = 'يرجى إدخال رابط يوتيوب صحيح أو رابط فيديو مباشر (.mp4)';
const YT_VIDEO_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;
const DIRECT_VIDEO_EXT_REGEX = /\.(mp4|webm|ogg|ogv|m4v|mov)(\?.*|#.*)?$/i;

/**
 * Strictly validates and parses YouTube URLs or direct HTTPS/HTTP video URLs.
 * Rejects unsafe schemes (javascript:, data:, blob:, file:) and non-video web links.
 */
export function parseWatchMediaUrl(rawInput: string): ParsedWatchMedia | ParsedWatchMediaError {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) {
    return { ok: false, error: INVALID_URL_AR };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: INVALID_URL_AR };
  }

  const protocol = parsed.protocol.toLowerCase();
  if (protocol !== 'https:' && protocol !== 'http:') {
    return { ok: false, error: INVALID_URL_AR };
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');

  // 1. YouTube detection (watch?v=, youtu.be/, shorts/, embed/, live/, m.youtube.com)
  const isYouTubeHost =
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtube-nocookie.com' ||
    host === 'youtu.be';

  if (isYouTubeHost) {
    let candidateId = '';
    if (host === 'youtu.be') {
      candidateId = parsed.pathname.split('/').filter(Boolean)[0] || '';
    } else {
      const vParam = parsed.searchParams.get('v');
      if (vParam) {
        candidateId = vParam;
      } else {
        const segments = parsed.pathname.split('/').filter(Boolean);
        if (
          segments.length >= 2 &&
          (segments[0] === 'shorts' || segments[0] === 'embed' || segments[0] === 'live')
        ) {
          candidateId = segments[1];
        }
      }
    }

    candidateId = candidateId.trim();
    if (YT_VIDEO_ID_REGEX.test(candidateId)) {
      return {
        ok: true,
        mediaType: 'youtube',
        videoId: candidateId,
        url: `https://www.youtube.com/watch?v=${candidateId}`,
      };
    }
    return { ok: false, error: INVALID_URL_AR };
  }

  // 2. Direct video URL detection (.mp4, .webm, .ogg, .m4v, .mov or known direct video endpoints)
  const pathnameAndQuery = `${parsed.pathname}${parsed.search}`;
  const isDirectVideoExt =
    DIRECT_VIDEO_EXT_REGEX.test(parsed.pathname) || DIRECT_VIDEO_EXT_REGEX.test(pathnameAndQuery);
  const isCloudinaryVideo =
    host.includes('cloudinary.com') && parsed.pathname.includes('/video/upload/');

  if (isDirectVideoExt || isCloudinaryVideo) {
    return {
      ok: true,
      mediaType: 'direct',
      url: parsed.toString(),
    };
  }

  return { ok: false, error: INVALID_URL_AR };
}

// =============================================================================
// Singleton YouTube IFrame Player API Loader (Zero duplicate script tags)
// =============================================================================

declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<any> | null = null;

function loadYouTubeIframeApi(): Promise<any> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window unavailable'));
  }

  if (window.YT && typeof window.YT.Player === 'function') {
    return Promise.resolve(window.YT);
  }

  if (ytApiPromise) {
    return ytApiPromise;
  }

  ytApiPromise = new Promise<any>((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      ytApiPromise = null;
      reject(new Error('YouTube IFrame API load timeout'));
    }, 12000);

    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeoutId);
      try {
        prevReady?.();
      } catch {}
      if (window.YT && typeof window.YT.Player === 'function') {
        resolve(window.YT);
      } else {
        ytApiPromise = null;
        reject(new Error('YouTube Player API unavailable'));
      }
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    if (!existingScript) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        window.clearTimeout(timeoutId);
        ytApiPromise = null;
        reject(new Error('Failed to load YouTube IFrame API'));
      };
      document.head.appendChild(script);
    } else if (window.YT && typeof window.YT.Player === 'function') {
      window.clearTimeout(timeoutId);
      resolve(window.YT);
    }
  });

  return ytApiPromise;
}

// =============================================================================
// Realtime Broadcast & Presence Hook (`bisho-watch-${conversationId}` — ZERO DB writes)
// =============================================================================

export interface WatchPresenceUser {
  userId: string;
  name: string;
  avatar: string;
  joinedAt: number;
}

export interface UseWatchTogetherOptions {
  conversationId: string;
  currentUserId: string;
  currentUserName: string;
  currentUserAvatar?: string;
  isGroup?: boolean;
  participantIds?: string[];
  supabaseConfig?: any;
  onToast?: (
    title: string,
    description?: string,
    type?: 'success' | 'error' | 'info' | 'warning'
  ) => void;
}

function extractWatchersFromPresenceState(
  state: Record<string, any[]> | null | undefined,
  currentUserId: string
): WatchPresenceUser[] {
  if (!state || typeof state !== 'object') return [];
  const byId = new Map<string, WatchPresenceUser>();

  for (const [presenceKey, entries] of Object.entries(state)) {
    if (!Array.isArray(entries)) continue;
    for (const entry of entries) {
      if (!entry || typeof entry !== 'object') continue;
      const uid = String(entry.userId || presenceKey || '').trim();
      if (!uid) continue;
      const candidate: WatchPresenceUser = {
        userId: uid,
        name: String(entry.name || 'صديقك').trim() || 'صديقك',
        avatar: String(entry.avatar || '').trim(),
        joinedAt: Number(entry.joinedAt) || 0,
      };
      const existing = byId.get(uid);
      if (!existing || candidate.joinedAt >= existing.joinedAt) {
        byId.set(uid, candidate);
      }
    }
  }

  return Array.from(byId.values()).sort((a, b) => {
    if (a.userId === currentUserId) return -1;
    if (b.userId === currentUserId) return 1;
    return a.joinedAt - b.joinedAt;
  });
}

export function useWatchTogether({
  conversationId,
  currentUserId,
  currentUserName,
  currentUserAvatar = '',
  isGroup = false,
  participantIds = [],
  supabaseConfig,
  onToast,
}: UseWatchTogetherOptions) {
  const {
    activeWatchRooms,
    publishWatchRoomState,
    updateWatchRoomPlayback,
    joinWatchRoomPresence,
    leaveWatchRoomPresence,
    sendWatchPartyReminder,
  } = useAppSync();

  const [session, setSession] = useState<WatchSessionState | null>(null);
  const [pendingInvite, setPendingInvite] = useState<WatchPendingInvite | null>(null);
  const [isBannerDismissed, setIsBannerDismissed] = useState(false);
  const [remindCooldownSec, setRemindCooldownSec] = useState(0);
  const [isLaunchSheetOpen, setIsLaunchSheetOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [remoteSyncCommand, setRemoteSyncCommand] = useState<WatchSyncCommand | null>(null);
  const [activeWatchers, setActiveWatchers] = useState<WatchPresenceUser[]>([]);

  const channelRef = useRef<any>(null);
  const channelSubscribedRef = useRef<boolean>(false);
  const isTrackedRef = useRef<boolean>(false);
  const presentOtherIdsRef = useRef<Set<string>>(new Set());
  const sessionRef = useRef<WatchSessionState | null>(null);
  const pendingInviteRef = useRef<WatchPendingInvite | null>(null);
  const activeInviteRef = useRef<WatchPendingInvite | null>(null);
  const activeWatchersRef = useRef<WatchPresenceUser[]>([]);
  const pendingAutoJoinRef = useRef<boolean>(false);
  const lastInviteSignatureRef = useRef<string>('');
  const lastGlobalSeekSyncRef = useRef<number>(0);
  const syncSeqRef = useRef(0);
  const localPlaybackSnapshotRef = useRef<{ currentTime: number; isPlaying: boolean }>({
    currentTime: 0,
    isPlaying: false,
  });
  const currentUserMetaRef = useRef({
    userId: currentUserId,
    name: currentUserName,
    avatar: currentUserAvatar,
  });
  const participantIdsRef = useRef<string[]>(participantIds);
  const onToastRef = useRef(onToast);

  useEffect(() => {
    onToastRef.current = onToast;
  }, [onToast]);

  useEffect(() => {
    participantIdsRef.current = participantIds;
  }, [participantIds]);

  useEffect(() => {
    currentUserMetaRef.current = {
      userId: currentUserId,
      name: currentUserName,
      avatar: currentUserAvatar,
    };
  }, [currentUserId, currentUserName, currentUserAvatar]);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    pendingInviteRef.current = pendingInvite;
  }, [pendingInvite]);

  useEffect(() => {
    activeWatchersRef.current = activeWatchers;
  }, [activeWatchers]);

  // Decrement host remind cooldown timer cleanly once per second
  useEffect(() => {
    if (remindCooldownSec <= 0) return;
    const timer = window.setTimeout(() => {
      setRemindCooldownSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [remindCooldownSec]);

  // Reset Watch Together state cleanly when switching conversations
  useEffect(() => {
    setSession(null);
    setPendingInvite(null);
    setIsBannerDismissed(false);
    setRemindCooldownSec(0);
    setIsLaunchSheetOpen(false);
    setIsMinimized(false);
    setRemoteSyncCommand(null);
    setActiveWatchers([]);
    presentOtherIdsRef.current.clear();
    isTrackedRef.current = false;
    pendingAutoJoinRef.current = Boolean(
      conversationId && consumeAutoJoinWatchPartyForChat(conversationId)
    );
    lastInviteSignatureRef.current = '';
    localPlaybackSnapshotRef.current = { currentTime: 0, isPlaying: false };
  }, [conversationId]);

  const sendBroadcast = useCallback((event: string, payload: Record<string, any>) => {
    const chan = channelRef.current;
    if (!chan) return;
    try {
      void chan.send({
        type: 'broadcast',
        event,
        payload,
      });
    } catch (err) {
      console.warn('[WatchTogether] Broadcast send failed:', err);
    }
  }, []);

  const trackSelfPresence = useCallback((chan?: any) => {
    const target = chan || channelRef.current;
    if (!target || !channelSubscribedRef.current) return;
    const meta = currentUserMetaRef.current;
    if (!meta.userId) return;
    isTrackedRef.current = true;
    try {
      void target.track({
        userId: meta.userId,
        name: meta.name || 'صديقك',
        avatar: meta.avatar || '',
        joinedAt: Date.now(),
      });
    } catch (err) {
      console.warn('[WatchTogether] Presence track failed:', err);
    }
  }, []);

  const untrackSelfPresence = useCallback((chan?: any) => {
    const target = chan || channelRef.current;
    if (!target || !isTrackedRef.current) return;
    isTrackedRef.current = false;
    try {
      void target.untrack();
    } catch {}
  }, []);

  // Subscribe to Supabase Realtime Broadcast & Presence channel (`bisho-watch-${conversationId}`) ONLY
  useEffect(() => {
    if (!conversationId || !currentUserId) return;
    const supabase = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (!supabase) return;

    channelSubscribedRef.current = false;
    isTrackedRef.current = false;
    presentOtherIdsRef.current.clear();

    const channelName = `bisho-watch-${conversationId}`;
    const channel = supabase
      .channel(channelName, {
        config: {
          broadcast: { self: false },
          presence: { key: String(currentUserId) },
        },
      })
      .on('presence', { event: 'sync' }, () => {
        try {
          const state = channel.presenceState?.() || {};
          const watchers = extractWatchersFromPresenceState(state, String(currentUserId));
          setActiveWatchers(watchers);
          // Keep baseline of present peers synced so initial room state doesn't spam false join toasts
          if (!sessionRef.current) {
            presentOtherIdsRef.current = new Set(
              watchers.filter((w) => w.userId !== String(currentUserId)).map((w) => w.userId)
            );
          }
        } catch {}
      })
      .on('presence', { event: 'join' }, ({ key, newPresences }: any) => {
        try {
          const state = channel.presenceState?.() || {};
          setActiveWatchers(extractWatchersFromPresenceState(state, String(currentUserId)));

          const list = Array.isArray(newPresences) ? newPresences : [];
          for (const entry of list) {
            const uid = String(entry?.userId || key || '').trim();
            if (!uid || uid === String(currentUserId)) continue;
            const alreadyPresent = presentOtherIdsRef.current.has(uid);
            presentOtherIdsRef.current.add(uid);
            if (!alreadyPresent && sessionRef.current) {
              const name = String(entry?.name || 'صديقك').trim() || 'صديقك';
              onToastRef.current?.(`انضم ${name} إلى السينما ✨`, undefined, 'success');
            }
          }
        } catch {}
      })
      .on('presence', { event: 'leave' }, ({ key, leftPresences }: any) => {
        try {
          const state = channel.presenceState?.() || {};
          const remaining = extractWatchersFromPresenceState(state, String(currentUserId));
          setActiveWatchers(remaining);
          const remainingIds = new Set(remaining.map((w) => w.userId));

          const list = Array.isArray(leftPresences) ? leftPresences : [];
          for (const entry of list) {
            const uid = String(entry?.userId || key || '').trim();
            if (!uid || uid === String(currentUserId)) continue;
            if (remainingIds.has(uid)) continue; // Still connected on another tab/device
            const wasPresent = presentOtherIdsRef.current.has(uid);
            presentOtherIdsRef.current.delete(uid);
            if (wasPresent && sessionRef.current) {
              const name = String(entry?.name || 'صديقك').trim() || 'صديقك';
              onToastRef.current?.(`غادر ${name} غرفة المشاهدة`, undefined, 'info');
            }
          }
        } catch {}
      })
      .on('broadcast', { event: 'watch_start' }, ({ payload }: any) => {
        if (!payload || String(payload.senderId || '') === String(currentUserId)) return;

        const rawUrl =
          typeof payload.url === 'string' && payload.url.trim()
            ? payload.url.trim()
            : typeof payload.videoId === 'string' && YT_VIDEO_ID_REGEX.test(payload.videoId.trim())
              ? `https://www.youtube.com/watch?v=${payload.videoId.trim()}`
              : '';

        const parsed = parseWatchMediaUrl(rawUrl);
        if (!parsed.ok) return;

        const senderId = String(payload.senderId || '');
        const senderName = String(payload.senderName || 'صديقك');
        const title = typeof payload.title === 'string' ? payload.title.trim() : '';
        const thumbnail = typeof payload.thumbnail === 'string' ? payload.thumbnail.trim() : '';
        const channelNameText =
          typeof payload.channelName === 'string' ? payload.channelName.trim() : '';
        const currentTime = Math.max(0, Number(payload.currentTime) || 0);
        const isPlaying = Boolean(payload.isPlaying);
        const sentAt = Number(payload.sentAt) || Date.now();

        if (sessionRef.current) {
          // Receiver is already inside Watch Together: seamlessly switch to new video
          const elapsed = isPlaying ? Math.min(3, Math.max(0, (Date.now() - sentAt) / 1000)) : 0;
          setPendingInvite(null);
          setSession({
            url: parsed.url,
            mediaType: parsed.mediaType,
            videoId: parsed.videoId,
            title,
            thumbnail,
            channelName: channelNameText,
            startedById: senderId,
            startedByName: senderName,
            initialTime: currentTime + elapsed,
            initialPlaying: isPlaying,
            sessionKey: `${parsed.url}_${Date.now()}`,
          });
          onToastRef.current?.(
            title ? `قام ${senderName} بتشغيل: ${title}` : `قام ${senderName} بتغيير الفيديو`,
            undefined,
            'info'
          );
        } else {
          // Receiver has NOT joined yet: ZERO unwanted autoplay — show sleek join banner
          setIsBannerDismissed(false);
          setPendingInvite({
            url: parsed.url,
            mediaType: parsed.mediaType,
            videoId: parsed.videoId,
            title,
            thumbnail,
            channelName: channelNameText,
            senderId,
            senderName,
            currentTime,
            isPlaying,
            sentAt,
          });
        }
      })
      .on('broadcast', { event: 'watch_sync' }, ({ payload }: any) => {
        if (!payload || String(payload.senderId || '') === String(currentUserId)) return;
        const action = payload.action as 'play' | 'pause' | 'seek';
        if (action !== 'play' && action !== 'pause' && action !== 'seek') return;

        const currentTime = Math.max(0, Number(payload.currentTime) || 0);
        const sentAt = Number(payload.sentAt) || Date.now();
        const senderId = String(payload.senderId || '');

        // Keep pending invite timestamp fresh for accurate late joins
        if (!sessionRef.current && pendingInviteRef.current) {
          setPendingInvite((prev) =>
            prev
              ? {
                  ...prev,
                  currentTime,
                  isPlaying: action === 'play' ? true : action === 'pause' ? false : prev.isPlaying,
                  sentAt,
                }
              : null
          );
          return;
        }

        if (sessionRef.current) {
          syncSeqRef.current += 1;
          setRemoteSyncCommand({
            action,
            currentTime,
            sentAt,
            senderId,
            seq: syncSeqRef.current,
          });
        }
      })
      .on('broadcast', { event: 'watch_state_req' }, ({ payload }: any) => {
        if (!payload || String(payload.senderId || '') === String(currentUserId)) return;
        const activeSession = sessionRef.current;
        if (!activeSession) return;
        const snap = localPlaybackSnapshotRef.current;
        sendBroadcast('watch_sync', {
          action: snap.isPlaying ? 'play' : 'pause',
          currentTime: snap.currentTime,
          senderId: currentUserId,
          sentAt: Date.now(),
        });
      })
      .on('broadcast', { event: 'watch_end' }, ({ payload }: any) => {
        if (!payload || String(payload.senderId || '') === String(currentUserId)) return;
        const senderId = String(payload.senderId || '');

        if (!sessionRef.current && pendingInviteRef.current?.senderId === senderId) {
          setPendingInvite(null);
          setIsBannerDismissed(false);
        }
        if (sessionRef.current && sessionRef.current.startedById === senderId) {
          untrackSelfPresence();
          setSession(null);
          setIsMinimized(false);
          setRemoteSyncCommand(null);
          localPlaybackSnapshotRef.current = { currentTime: 0, isPlaying: false };
          onToastRef.current?.('تم إنهاء غرفة المشاهدة', undefined, 'info');
        }
      })
      .subscribe((status: string) => {
        if (status === 'SUBSCRIBED') {
          channelSubscribedRef.current = true;
          if (sessionRef.current) {
            trackSelfPresence(channel);
          }
        } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          channelSubscribedRef.current = false;
        }
      });

    channelRef.current = channel;

    return () => {
      const hadActiveSession = Boolean(sessionRef.current);
      const otherPresent = activeWatchersRef.current.filter(
        (w) => String(w.userId) !== String(currentUserId)
      );
      const shouldCloseOnLeave =
        hadActiveSession &&
        (sessionRef.current?.startedById === currentUserId || otherPresent.length === 0);

      if (hadActiveSession) {
        if (shouldCloseOnLeave) {
          try {
            void channel.send({
              type: 'broadcast',
              event: 'watch_end',
              payload: {
                senderId: currentUserId,
                senderName: currentUserMetaRef.current.name,
              },
            });
          } catch {}
        }
        void leaveWatchRoomPresence(conversationId, { closeRoom: shouldCloseOnLeave });
      }

      channelSubscribedRef.current = false;
      if (isTrackedRef.current) {
        isTrackedRef.current = false;
        try {
          void channel.untrack();
        } catch {}
      }
      if (channelRef.current === channel) {
        channelRef.current = null;
      }
      presentOtherIdsRef.current.clear();
      setActiveWatchers([]);
      void supabase.removeChannel(channel);
    };
  }, [
    conversationId,
    currentUserId,
    supabaseConfig,
    sendBroadcast,
    trackSelfPresence,
    untrackSelfPresence,
    leaveWatchRoomPresence,
  ]);

  // Track/untrack Supabase Presence automatically when entering or leaving the Watch Room
  const hasActiveSession = Boolean(session);
  useEffect(() => {
    if (hasActiveSession) {
      // Seed currently present peers so we only toast on new arrivals/departures
      try {
        const state = channelRef.current?.presenceState?.() || {};
        const current = extractWatchersFromPresenceState(state, String(currentUserId));
        presentOtherIdsRef.current = new Set(
          current.filter((w) => w.userId !== String(currentUserId)).map((w) => w.userId)
        );
      } catch {}
      trackSelfPresence();
    } else {
      untrackSelfPresence();
    }
  }, [
    hasActiveSession,
    conversationId,
    currentUserId,
    currentUserName,
    currentUserAvatar,
    trackSelfPresence,
    untrackSelfPresence,
  ]);

  const globalActiveRoom: ActiveWatchPartyRoom | null = conversationId
    ? activeWatchRooms[conversationId] || null
    : null;

  const activeInvite: WatchPendingInvite | null = React.useMemo(() => {
    if (session) return null;
    if (pendingInvite) {
      return {
        ...pendingInvite,
        viewerCount: Math.max(
          pendingInvite.viewerCount || 1,
          globalActiveRoom?.viewerCount || 1
        ),
        maxViewers:
          globalActiveRoom?.maxViewers ||
          pendingInvite.maxViewers ||
          WATCH_PARTY_MAX_VIEWERS,
      };
    }
    if (globalActiveRoom) {
      return {
        url: globalActiveRoom.url,
        mediaType: globalActiveRoom.mediaType,
        videoId: globalActiveRoom.videoId,
        title: globalActiveRoom.title,
        thumbnail: globalActiveRoom.thumbnail,
        channelName: globalActiveRoom.channelName,
        senderId: globalActiveRoom.hostId,
        senderName:
          String(globalActiveRoom.hostId) === String(currentUserId)
            ? currentUserName || 'أنت'
            : globalActiveRoom.hostName || 'صديقك',
        currentTime: globalActiveRoom.currentTime,
        isPlaying: globalActiveRoom.isPlaying,
        sentAt: globalActiveRoom.updatedAt || Date.now(),
        viewerCount: Math.max(1, globalActiveRoom.viewerCount || 1),
        maxViewers: globalActiveRoom.maxViewers || WATCH_PARTY_MAX_VIEWERS,
      };
    }
    return null;
  }, [session, pendingInvite, globalActiveRoom, currentUserId, currentUserName]);

  useEffect(() => {
    activeInviteRef.current = activeInvite;
    if (!activeInvite) {
      lastInviteSignatureRef.current = '';
      setIsBannerDismissed(false);
      return;
    }
    const sig = `${activeInvite.senderId}::${activeInvite.url}`;
    if (lastInviteSignatureRef.current && lastInviteSignatureRef.current !== sig) {
      setIsBannerDismissed(false);
    }
    lastInviteSignatureRef.current = sig;
  }, [activeInvite]);

  const buildActiveRoomPayload = useCallback(
    (
      src: {
        url: string;
        mediaType: WatchMediaType;
        videoId?: string;
        title?: string;
        thumbnail?: string;
        channelName?: string;
        startedById: string;
        startedByName: string;
      },
      currentTime: number,
      isPlaying: boolean
    ): ActiveWatchPartyRoom => {
      const mergedParticipantIds = Array.from(
        new Set(
          [currentUserId, ...(participantIdsRef.current || [])]
            .map(String)
            .filter(Boolean)
        )
      );
      const existingRoom = conversationId ? activeWatchRooms[conversationId] : undefined;
      const viewerIds = Array.from(
        new Set(
          [
            ...(existingRoom?.viewerIds || []),
            currentUserId,
            ...activeWatchersRef.current.map((w) => w.userId),
          ].filter(Boolean)
        )
      );

      return {
        roomId: conversationId,
        chatId: conversationId,
        isGroup: Boolean(isGroup),
        hostId: src.startedById || currentUserId,
        hostName: src.startedByName || currentUserName || 'صديقك',
        hostAvatar:
          src.startedById === currentUserId
            ? currentUserAvatar || ''
            : existingRoom?.hostAvatar || '',
        participantIds: mergedParticipantIds,
        url: src.url,
        mediaType: src.mediaType,
        videoId: src.videoId,
        title: src.title,
        thumbnail: src.thumbnail,
        channelName: src.channelName,
        currentTime: Math.max(0, Number(currentTime) || 0),
        isPlaying: Boolean(isPlaying),
        updatedAt: Date.now(),
        viewerIds,
        viewerCount: Math.max(1, viewerIds.length),
        maxViewers: existingRoom?.maxViewers || WATCH_PARTY_MAX_VIEWERS,
      };
    },
    [activeWatchRooms, conversationId, currentUserAvatar, currentUserId, currentUserName, isGroup]
  );

  const joinActiveRoomNow = useCallback(
    (invite: WatchPendingInvite | null | undefined) => {
      if (!invite || !conversationId) return;
      const syncedTime = computeSyncedRoomTime({
        currentTime: invite.currentTime,
        isPlaying: invite.isPlaying,
        updatedAt: invite.sentAt,
      });

      const nextSession: WatchSessionState = {
        url: invite.url,
        mediaType: invite.mediaType,
        videoId: invite.videoId,
        title: invite.title,
        thumbnail: invite.thumbnail,
        channelName: invite.channelName,
        startedById: invite.senderId,
        startedByName: invite.senderName,
        initialTime: syncedTime,
        initialPlaying: invite.isPlaying,
        sessionKey: `${invite.url}_${Date.now()}`,
      };

      setSession(nextSession);
      setPendingInvite(null);
      setIsBannerDismissed(false);
      setIsMinimized(false);
      localPlaybackSnapshotRef.current = {
        currentTime: syncedTime,
        isPlaying: invite.isPlaying,
      };

      const roomToTrack =
        globalActiveRoom ||
        buildActiveRoomPayload(
          {
            url: invite.url,
            mediaType: invite.mediaType,
            videoId: invite.videoId,
            title: invite.title,
            thumbnail: invite.thumbnail,
            channelName: invite.channelName,
            startedById: invite.senderId,
            startedByName: invite.senderName,
          },
          syncedTime,
          invite.isPlaying
        );
      joinWatchRoomPresence(roomToTrack);

      // Request exact live timestamp from active peer(s) for pinpoint sync
      sendBroadcast('watch_state_req', {
        senderId: currentUserId,
        sentAt: Date.now(),
      });
    },
    [
      buildActiveRoomPayload,
      conversationId,
      currentUserId,
      globalActiveRoom,
      joinWatchRoomPresence,
      sendBroadcast,
    ]
  );

  // Explicit opt-in auto-join ONLY when user pressed "انضمام" from Chats List or reminder toast
  useEffect(() => {
    if (!conversationId) return;
    if (consumeAutoJoinWatchPartyForChat(conversationId)) {
      pendingAutoJoinRef.current = true;
    }
    if (pendingAutoJoinRef.current && !session && activeInvite) {
      pendingAutoJoinRef.current = false;
      joinActiveRoomNow(activeInvite);
    }
  }, [conversationId, session, activeInvite, joinActiveRoomNow]);

  useEffect(() => {
    if (!conversationId) return;
    const handleAutoJoinEvent = (e: Event) => {
      const targetRoomId = String((e as CustomEvent)?.detail?.roomId || '').trim();
      if (!targetRoomId || targetRoomId !== conversationId) return;
      consumeAutoJoinWatchPartyForChat(conversationId);
      if (!sessionRef.current && activeInviteRef.current) {
        pendingAutoJoinRef.current = false;
        joinActiveRoomNow(activeInviteRef.current);
      } else {
        pendingAutoJoinRef.current = true;
      }
    };

    const handleRoomClosedEvent = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      const targetRoomId = String(detail?.roomId || '').trim();
      if (!targetRoomId || targetRoomId !== conversationId) return;
      pendingAutoJoinRef.current = false;
      setPendingInvite(null);
      setIsBannerDismissed(false);

      if (detail?.closedByHost && sessionRef.current) {
        const isHost = String(sessionRef.current.startedById) === String(currentUserId);
        if (!isHost) {
          untrackSelfPresence();
          setSession(null);
          setIsMinimized(false);
          setRemoteSyncCommand(null);
          localPlaybackSnapshotRef.current = { currentTime: 0, isPlaying: false };
          onToastRef.current?.('تم إنهاء غرفة المشاهدة', undefined, 'info');
        }
      }
    };

    window.addEventListener(WATCH_PARTY_AUTO_JOIN_EVENT, handleAutoJoinEvent as EventListener);
    window.addEventListener('bisho_watch_room_closed', handleRoomClosedEvent as EventListener);
    return () => {
      window.removeEventListener(WATCH_PARTY_AUTO_JOIN_EVENT, handleAutoJoinEvent as EventListener);
      window.removeEventListener('bisho_watch_room_closed', handleRoomClosedEvent as EventListener);
    };
  }, [conversationId, currentUserId, joinActiveRoomNow, untrackSelfPresence]);

  const startWatchParty = useCallback(
    (parsed: ParsedWatchMedia) => {
      const nextSession: WatchSessionState = {
        url: parsed.url,
        mediaType: parsed.mediaType,
        videoId: parsed.videoId,
        title: parsed.title,
        thumbnail: parsed.thumbnail,
        channelName: parsed.channelName,
        startedById: currentUserId,
        startedByName: currentUserName,
        initialTime: 0,
        initialPlaying: true,
        sessionKey: `${parsed.url}_${Date.now()}`,
      };
      setPendingInvite(null);
      setIsBannerDismissed(false);
      setSession(nextSession);
      setIsMinimized(false);
      setIsLaunchSheetOpen(false);
      localPlaybackSnapshotRef.current = { currentTime: 0, isPlaying: true };

      sendBroadcast('watch_start', {
        url: parsed.url,
        mediaType: parsed.mediaType,
        videoId: parsed.videoId || '',
        title: parsed.title || '',
        thumbnail: parsed.thumbnail || '',
        channelName: parsed.channelName || '',
        senderId: currentUserId,
        senderName: currentUserName,
        currentTime: 0,
        isPlaying: true,
        sentAt: Date.now(),
      });

      if (conversationId) {
        const roomPayload = buildActiveRoomPayload(nextSession, 0, true);
        void publishWatchRoomState(roomPayload);
      }
    },
    [
      buildActiveRoomPayload,
      conversationId,
      currentUserId,
      currentUserName,
      publishWatchRoomState,
      sendBroadcast,
    ]
  );

  const joinPendingInvite = useCallback(() => {
    joinActiveRoomNow(activeInviteRef.current);
  }, [joinActiveRoomNow]);

  const dismissPendingInvite = useCallback(() => {
    setIsBannerDismissed(true);
  }, []);

  const restoreBanner = useCallback(() => {
    setIsBannerDismissed(false);
  }, []);

  const broadcastSync = useCallback(
    (action: 'play' | 'pause' | 'seek', currentTime: number) => {
      const safeTime = Math.max(0, Number(currentTime) || 0);
      const nextIsPlaying =
        action === 'play'
          ? true
          : action === 'pause'
            ? false
            : localPlaybackSnapshotRef.current.isPlaying;

      localPlaybackSnapshotRef.current = {
        currentTime: safeTime,
        isPlaying: nextIsPlaying,
      };
      sendBroadcast('watch_sync', {
        action,
        currentTime: safeTime,
        senderId: currentUserId,
        sentAt: Date.now(),
      });

      if (conversationId) {
        const now = Date.now();
        if (action !== 'seek' || now - lastGlobalSeekSyncRef.current > 800) {
          lastGlobalSeekSyncRef.current = now;
          void updateWatchRoomPlayback(conversationId, safeTime, nextIsPlaying);
        }
      }
    },
    [conversationId, currentUserId, sendBroadcast, updateWatchRoomPlayback]
  );

  const updateLocalSnapshot = useCallback((currentTime: number, isPlaying: boolean) => {
    localPlaybackSnapshotRef.current = {
      currentTime: Math.max(0, Number(currentTime) || 0),
      isPlaying,
    };
  }, []);

  const endWatchParty = useCallback(() => {
    const active = sessionRef.current;
    if (active) {
      sendBroadcast('watch_end', {
        senderId: currentUserId,
        senderName: currentUserName,
      });
    }
    const otherPresent = activeWatchersRef.current.filter(
      (w) => String(w.userId) !== String(currentUserId)
    );
    const isHostOrLast = Boolean(
      !active ||
        String(active.startedById) === String(currentUserId) ||
        otherPresent.length === 0
    );
    if (conversationId) {
      void leaveWatchRoomPresence(conversationId, { closeRoom: isHostOrLast });
    }
    untrackSelfPresence();
    setSession(null);
    setPendingInvite(null);
    setIsBannerDismissed(false);
    setRemindCooldownSec(0);
    setIsMinimized(false);
    setRemoteSyncCommand(null);
    localPlaybackSnapshotRef.current = { currentTime: 0, isPlaying: false };
  }, [conversationId, currentUserId, currentUserName, leaveWatchRoomPresence, sendBroadcast, untrackSelfPresence]);

  const remindWatchParty = useCallback(() => {
    const active = sessionRef.current;
    if (!active || remindCooldownSec > 0) return;
    setRemindCooldownSec(WATCH_PARTY_REMIND_COOLDOWN_SEC);
    const snap = localPlaybackSnapshotRef.current;
    sendBroadcast('watch_start', {
      url: active.url,
      mediaType: active.mediaType,
      videoId: active.videoId || '',
      title: active.title || '',
      thumbnail: active.thumbnail || '',
      channelName: active.channelName || '',
      senderId: currentUserId,
      senderName: currentUserName,
      currentTime: snap.currentTime,
      isPlaying: snap.isPlaying,
      sentAt: Date.now(),
    });
    if (conversationId) {
      const roomPayload = buildActiveRoomPayload(active, snap.currentTime, snap.isPlaying);
      void sendWatchPartyReminder(roomPayload);
    }
    onToastRef.current?.('تم إرسال دعوة الانضمام', undefined, 'success');
  }, [
    buildActiveRoomPayload,
    conversationId,
    currentUserId,
    currentUserName,
    remindCooldownSec,
    sendBroadcast,
    sendWatchPartyReminder,
  ]);

  const handleHeaderIconClick = useCallback(() => {
    if (sessionRef.current && isMinimized) {
      setIsMinimized(false);
      return;
    }
    setIsLaunchSheetOpen(true);
  }, [isMinimized]);

  return {
    session,
    pendingInvite: activeInvite,
    activeInvite,
    isBannerDismissed,
    remindCooldownSec,
    activeWatchers,
    isActive: Boolean(session),
    hasIndicator: Boolean(session || activeInvite),
    isLaunchSheetOpen,
    setIsLaunchSheetOpen,
    isMinimized,
    setIsMinimized,
    remoteSyncCommand,
    startWatchParty,
    joinPendingInvite,
    dismissPendingInvite,
    restoreBanner,
    broadcastSync,
    updateLocalSnapshot,
    remindWatchParty,
    endWatchParty,
    handleHeaderIconClick,
  };
}

// =============================================================================
// 1. Custom "سينما вιѕнσ" Video Browser Sheet (`<AnimatedSheet>` — `h-[76dvh]`)
// =============================================================================

interface WatchTogetherLaunchSheetProps {
  isOpen: boolean;
  onClose: () => void;
  onStart: (parsed: ParsedWatchMedia) => void;
  initialUrl?: string;
}

const BishoCinemaGridCard = React.memo(function BishoCinemaGridCard({
  video,
  onSelect,
}: {
  video: BishoCinemaVideo;
  onSelect: (video: BishoCinemaVideo) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onSelect(video)}
      style={{ contentVisibility: 'auto', containIntrinsicSize: '150px' }}
      className="w-full text-right rounded-[16px] overflow-hidden bg-[#F6F6F9] dark:bg-[#12121A] border border-zinc-200/80 dark:border-white/[0.06] active:scale-[0.97] transition-transform duration-100 cursor-pointer flex flex-col"
    >
      {/* Top: Crisp 16:9 Thumbnail + Bottom Gradient + Duration Pill (Zero backdrop-blur) */}
      <div className="relative w-full aspect-video bg-zinc-200 dark:bg-zinc-900 overflow-hidden shrink-0">
        <img
          src={video.thumbnail}
          alt={video.title}
          loading="lazy"
          decoding="async"
          onError={(e) => {
            const img = e.currentTarget;
            const fallback = `https://i.ytimg.com/vi/${video.videoId}/mqdefault.jpg`;
            if (img.src !== fallback) img.src = fallback;
          }}
          className="w-full h-full object-cover"
        />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/75 to-transparent" />
        {video.durationText && (
          <span
            dir="ltr"
            className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-black/80 text-[10px] font-bold text-white tabular-nums leading-none"
          >
            {video.durationText}
          </span>
        )}
      </div>

      {/* Bottom: Clean 2-Line Bold Title Only */}
      <div className="p-2 flex-1">
        <h4 className="text-[12px] font-bold text-[#09090B] dark:text-white leading-snug line-clamp-2">
          {video.title}
        </h4>
      </div>
    </button>
  );
});

export const WatchTogetherLaunchSheet: React.FC<WatchTogetherLaunchSheetProps> = ({
  isOpen,
  onClose,
  onStart,
  initialUrl = '',
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategoryId, setActiveCategoryId] = useState<string>(BISHO_CINEMA_CATEGORIES[0].id);
  const [videos, setVideos] = useState<BishoCinemaVideo[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [fetchError, setFetchError] = useState<string>('');
  const [showLinkInput, setShowLinkInput] = useState<boolean>(false);
  const [directUrlInput, setDirectUrlInput] = useState<string>(initialUrl);
  const [directUrlError, setDirectUrlError] = useState<string>('');

  const requestSeqRef = useRef(0);
  const debounceTimerRef = useRef<number | null>(null);
  const linkInputRef = useRef<HTMLInputElement | null>(null);
  const scrollListRef = useRef<HTMLDivElement | null>(null);
  const lastVideoIdsRef = useRef<string[]>([]);

  const runSearch = useCallback(
    async (queryText: string, categoryId?: string, forceFresh = false) => {
      const seq = ++requestSeqRef.current;
      setIsLoading(true);
      setFetchError('');
      try {
        const items = await searchBishoVideos(queryText, categoryId, {
          forceFresh,
          excludeVideoIds: forceFresh ? lastVideoIdsRef.current : undefined,
        });
        if (seq !== requestSeqRef.current) return;
        lastVideoIdsRef.current = items.map((v) => v.videoId);
        setVideos(items);
        if (scrollListRef.current) {
          scrollListRef.current.scrollTop = 0;
        }
        if (items.length === 0) {
          setFetchError(
            'لم يتم العثور على نتائج مطابقة، جرّب كلمة بحث أخرى أو الصق رابط يوتيوب مباشر'
          );
        }
      } catch {
        if (seq !== requestSeqRef.current) return;
        setVideos([]);
        setFetchError('تعذر تحميل قائمة الفيديو، يمكنك لصق رابط يوتيوب مباشر');
      } finally {
        if (seq === requestSeqRef.current) {
          setIsLoading(false);
        }
      }
    },
    []
  );

  // Load curated category videos locally when the sheet opens (zero external fetch)
  useEffect(() => {
    if (!isOpen) return;
    setDirectUrlInput(initialUrl || '');
    setDirectUrlError('');
    setShowLinkInput(false);
    void runSearch(searchQuery, searchQuery.trim() ? undefined : activeCategoryId, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Instant direct YouTube link preview or smooth local filtering while typing
  useEffect(() => {
    if (!isOpen) return;
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    const trimmed = searchQuery.trim();
    if (!trimmed) return;

    const maybeDirect = parseWatchMediaUrl(trimmed);
    if (maybeDirect.ok && maybeDirect.mediaType === 'youtube') {
      void runSearch(trimmed, undefined, false);
      return;
    }

    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      void runSearch(trimmed, undefined, false);
    }, 180);

    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [searchQuery, isOpen, runSearch]);

  useEffect(() => {
    if (showLinkInput) {
      const timer = window.setTimeout(() => linkInputRef.current?.focus(), 80);
      return () => window.clearTimeout(timer);
    }
  }, [showLinkInput]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const trimmed = searchQuery.trim();
    if (trimmed) {
      const maybeDirect = parseWatchMediaUrl(trimmed);
      if (maybeDirect.ok) {
        onStart(maybeDirect);
        return;
      }
      void runSearch(trimmed, undefined, true);
    } else {
      void runSearch('', activeCategoryId, true);
    }
  };

  const handleCategoryClick = (catId: string) => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    setActiveCategoryId(catId);
    setSearchQuery('');
    // Always pick a fresh query from that category's pool & bypass stale cache
    void runSearch('', catId, true);
  };

  const handleRefreshClick = () => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const trimmed = searchQuery.trim();
    void runSearch(trimmed, trimmed ? undefined : activeCategoryId, true);
  };

  const handleSelectVideo = useCallback(
    (video: BishoCinemaVideo) => {
      onStart({
        ok: true,
        mediaType: 'youtube',
        videoId: video.videoId,
        url: `https://www.youtube.com/watch?v=${video.videoId}`,
        title: video.title,
        thumbnail: video.thumbnail,
        channelName: video.channelName,
      });
    },
    [onStart]
  );

  const handleDirectLinkSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseWatchMediaUrl(directUrlInput);
    if (!parsed.ok) {
      setDirectUrlError(parsed.error);
      return;
    }
    setDirectUrlError('');
    onStart(parsed);
  };

  return (
    <AnimatedSheet
      isOpen={isOpen}
      onClose={onClose}
      dir="rtl"
      ariaLabel="سينما вιѕнσ"
      zIndexClass="z-[140]"
      backdropClassName="bg-black/70"
      panelClassName="w-full max-w-lg mx-auto h-[76dvh] flex flex-col rounded-t-[28px] bg-white dark:bg-[#0B0B0F] border-t border-x border-zinc-200/90 dark:border-white/[0.1] pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-2xl overflow-hidden"
    >
      {/* Top Drag Handle */}
      <div className="flex justify-center mb-2.5 shrink-0">
        <span className="w-10 h-1 rounded-full bg-zinc-300 dark:bg-white/[0.16]" />
      </div>

      {/* Header Bar */}
      <div className="px-4 pb-2 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-[14px] bg-gradient-to-br from-[#7C3AED] via-[#C026D3] to-[#F472B6] p-[1px] shadow-md shadow-[#C026D3]/25 shrink-0">
            <div className="w-full h-full rounded-[13px] bg-white dark:bg-[#0B0B0F] flex items-center justify-center">
              <Tv className="w-[18px] h-[18px] text-[#9333EA] dark:text-[#E879F9]" />
            </div>
          </div>
          <div className="min-w-0">
            <h3 className="text-[16px] font-extrabold text-[#09090B] dark:text-white leading-tight truncate">
              سينما вιѕнσ
            </h3>
            <p className="text-[11.5px] text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
              ابحث وشاهد مع صديقك لحظياً
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleRefreshClick}
            disabled={isLoading}
            title="تحديث المقاطع"
            aria-label="تحديث المقاطع"
            className="w-8 h-8 rounded-full bg-[#F4F4F8] dark:bg-white/[0.06] border border-zinc-200/80 dark:border-white/[0.08] text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-white/[0.12] flex items-center justify-center transition-transform active:scale-90 cursor-pointer disabled:opacity-70"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-[#C026D3] dark:text-[#E879F9]' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => {
              setShowLinkInput((prev) => !prev);
              setDirectUrlError('');
            }}
            title="لصق رابط مباشر"
            aria-label="لصق رابط مباشر"
            className={`w-8 h-8 rounded-full flex items-center justify-center transition-transform active:scale-90 cursor-pointer border ${
              showLinkInput
                ? 'bg-gradient-to-r from-[#7C3AED] to-[#C026D3] text-white border-transparent shadow-sm'
                : 'bg-[#F4F4F8] dark:bg-white/[0.06] text-zinc-600 dark:text-zinc-300 border-zinc-200/80 dark:border-white/[0.08] hover:bg-zinc-200 dark:hover:bg-white/[0.12]'
            }`}
          >
            <Link2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-8 h-8 rounded-full bg-[#F4F4F8] dark:bg-white/[0.06] border border-zinc-200/80 dark:border-white/[0.08] text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-white/[0.12] flex items-center justify-center transition-transform active:scale-90 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Optional Fallback Direct-Link Input (Only shown if user explicitly taps Link icon) */}
      {showLinkInput && (
        <form
          onSubmit={handleDirectLinkSubmit}
          className="mx-4 mt-1.5 mb-1 p-2.5 rounded-[16px] bg-[#F6F6F9] dark:bg-[#12121A] border border-zinc-200/80 dark:border-white/[0.08] space-y-2 shrink-0"
        >
          <div className="flex items-center gap-2">
            <input
              ref={linkInputRef}
              type="url"
              inputMode="url"
              dir="ltr"
              value={directUrlInput}
              onChange={(e) => {
                setDirectUrlInput(e.target.value);
                if (directUrlError) setDirectUrlError('');
              }}
              placeholder="https://youtu.be/... أو رابط .mp4"
              className="flex-1 h-9 rounded-xl bg-white dark:bg-[#0B0B0F] border border-zinc-200/90 dark:border-white/[0.08] focus:border-[#C026D3] px-3 text-[12.5px] text-[#09090B] dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-500 outline-none"
            />
            <button
              type="submit"
              className="h-9 px-3.5 rounded-xl bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white text-[12px] font-bold shrink-0 active:scale-95 transition-transform cursor-pointer"
            >
              تشغيل
            </button>
          </div>
          {directUrlError && (
            <p className="text-[11.5px] font-medium text-rose-600 dark:text-rose-400 text-right">
              {directUrlError}
            </p>
          )}
        </form>
      )}

      {/* Modern Search Bar (Solid opaque surfaces — zero backdrop-blur lag) */}
      <form onSubmit={handleSearchSubmit} className="mx-4 mt-2 shrink-0">
        <div className="h-11 px-3.5 rounded-full bg-[#F4F4F8] dark:bg-[#12121A] border border-zinc-200/90 dark:border-white/[0.08] focus-within:border-[#C026D3]/60 dark:focus-within:border-fuchsia-500/50 flex items-center gap-2.5">
          <Search className="w-4 h-4 text-zinc-400 dark:text-zinc-400 shrink-0" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث عن مسلسل، أنمي، فيلم، أو مقطع..."
            className="flex-1 min-w-0 bg-transparent text-[13.5px] text-[#09090B] dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-500 outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                void runSearch('', activeCategoryId, true);
              }}
              aria-label="مسح البحث"
              className="w-6 h-6 rounded-full bg-zinc-200/90 dark:bg-white/[0.1] text-zinc-600 dark:text-zinc-300 flex items-center justify-center active:scale-90 transition-transform cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </form>

      {/* Horizontal Category Chips */}
      <div className="px-4 mt-3 pb-1 flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0">
        {BISHO_CINEMA_CATEGORIES.map((cat) => {
          const isSelected = !searchQuery.trim() && activeCategoryId === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => handleCategoryClick(cat.id)}
              className={`px-3.5 h-8 rounded-full text-[12.5px] font-bold whitespace-nowrap transition-transform active:scale-95 cursor-pointer shrink-0 ${
                isSelected
                  ? 'bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white shadow-md shadow-[#C026D3]/25'
                  : 'bg-[#F4F4F8] dark:bg-[#12121A] text-zinc-700 dark:text-zinc-300 border border-zinc-200/80 dark:border-white/[0.08]'
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {/* 60fps Zero-Lag 2-Column Cinema Grid (NO backdrop-blur inside scrollable area) */}
      <div
        ref={scrollListRef}
        className="flex-1 overflow-y-auto overscroll-contain will-change-transform px-3.5 py-3 scroll-container [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
      >
        {isLoading ? (
          <div className="grid grid-cols-2 gap-2.5">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="rounded-[16px] overflow-hidden bg-[#F6F6F9] dark:bg-[#12121A] border border-zinc-200/80 dark:border-white/[0.06] animate-pulse"
              >
                <div className="w-full aspect-video bg-zinc-200 dark:bg-white/[0.07]" />
                <div className="p-2 space-y-1.5">
                  <div className="h-3 w-11/12 rounded bg-zinc-200 dark:bg-white/[0.08]" />
                  <div className="h-3 w-2/3 rounded bg-zinc-200 dark:bg-white/[0.06]" />
                </div>
              </div>
            ))}
          </div>
        ) : fetchError ? (
          <div className="h-full min-h-[220px] flex flex-col items-center justify-center text-center px-4 gap-3">
            <div className="w-12 h-12 rounded-2xl bg-[#F4F4F8] dark:bg-[#12121A] border border-zinc-200/80 dark:border-white/[0.08] flex items-center justify-center">
              <Tv className="w-5 h-5 text-[#9333EA] dark:text-[#E879F9]" />
            </div>
            <p className="text-[13px] font-semibold text-zinc-600 dark:text-zinc-300 max-w-[260px] leading-relaxed">
              {fetchError}
            </p>
            <div className="flex items-center gap-2 mt-1">
              <button
                type="button"
                onClick={handleRefreshClick}
                className="px-4 h-9 rounded-full bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white text-[12.5px] font-bold flex items-center gap-1.5 shadow-md shadow-[#C026D3]/25 active:scale-95 transition-transform cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>إعادة المحاولة</span>
              </button>
              <button
                type="button"
                onClick={() => setShowLinkInput(true)}
                className="px-3.5 h-9 rounded-full bg-[#F4F4F8] dark:bg-[#12121A] border border-zinc-200/80 dark:border-white/[0.08] text-zinc-700 dark:text-zinc-200 text-[12.5px] font-bold flex items-center gap-1.5 active:scale-95 transition-transform cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>لصق رابط</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5">
            {videos.map((video) => (
              <BishoCinemaGridCard
                key={video.videoId}
                video={video}
                onSelect={handleSelectVideo}
              />
            ))}
          </div>
        )}
      </div>
    </AnimatedSheet>
  );
};

// =============================================================================
// 2. Non-Intrusive Join Banner (ZERO Unwanted Autoplay)
// =============================================================================

interface WatchTogetherJoinBannerProps {
  invite: WatchPendingInvite | null;
  onJoin: () => void;
  onDismiss: () => void;
}

export const WatchTogetherJoinBanner: React.FC<WatchTogetherJoinBannerProps> = ({
  invite,
  onJoin,
  onDismiss,
}) => {
  if (!invite) return null;

  const viewerCount = Math.max(1, invite.viewerCount || 1);
  const maxViewers = Math.max(1, invite.maxViewers || WATCH_PARTY_MAX_VIEWERS);

  return (
    <div
      dir="rtl"
      className="shrink-0 mx-3 mt-2 px-3.5 py-2.5 rounded-2xl bg-white/95 dark:bg-[#12101A]/90 backdrop-blur-xl border border-purple-300/70 dark:border-purple-500/30 shadow-[0_8px_24px_rgba(0,0,0,0.45)] flex items-center justify-between gap-3 animate-in fade-in slide-in-from-top-2 duration-200"
    >
      {/* Right side: Pulsing live dot + mini TV icon + 2 compact lines */}
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <div className="relative w-8 h-8 rounded-xl bg-purple-500/15 border border-purple-500/30 flex items-center justify-center shrink-0">
          <Tv className="w-4 h-4 text-[#7C3AED] dark:text-[#E879F9]" />
          <span className="absolute -top-0.5 -right-0.5 flex h-2.5 w-2.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-400 ring-2 ring-white dark:ring-[#12101A]" />
          </span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[13px] font-bold text-[#09090B] dark:text-white truncate">
              غرفة مشاهدة قيد التشغيل
            </span>
            <span
              dir="ltr"
              className="tabular-nums text-[10.5px] font-bold px-1.5 py-0.5 rounded-full bg-purple-500/15 border border-purple-500/25 text-purple-700 dark:text-purple-300 shrink-0 leading-none"
            >
              {viewerCount}/{maxViewers}
            </span>
          </div>
          <p className="text-[11.5px] text-zinc-600 dark:text-white/60 truncate mt-0.5">
            {invite.title
              ? `بدأ ${invite.senderName} · ${invite.title}`
              : `بدأ ${invite.senderName}`}
          </p>
        </div>
      </div>

      {/* Left side: Primary "انضمام" pill + dismiss X button */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onJoin}
          className="px-3.5 py-1.5 rounded-full bg-gradient-to-r from-[#7C3AED] to-[#C026D3] text-white text-[12px] font-bold shadow-[0_0_12px_rgba(147,51,234,0.45)] active:scale-95 transition-transform cursor-pointer whitespace-nowrap"
        >
          انضمام
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="إغلاق التنبيه"
          className="w-7 h-7 rounded-full bg-zinc-200/70 dark:bg-white/[0.06] text-zinc-600 dark:text-white/70 hover:text-[#09090B] dark:hover:text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

// =============================================================================
// 3. Docked In-Chat Synchronized Cinema Player (YouTube + Direct Video)
// =============================================================================

interface WatchTogetherPlayerProps {
  session: WatchSessionState;
  isMinimized: boolean;
  viewMode?: 'expanded' | 'pip';
  dockRect?: { top: number; left: number; width: number } | null;
  remoteSyncCommand: WatchSyncCommand | null;
  activeWatchers?: WatchPresenceUser[];
  currentUserId?: string;
  currentUserName?: string;
  currentUserAvatar?: string;
  isGroup?: boolean;
  isHost?: boolean;
  participantsCount?: number;
  maxViewers?: number;
  externalMuted?: boolean;
  onMuteChange?: (muted: boolean) => void;
  onExpandFromPip?: () => void;
  partnerName?: string;
  partnerAvatar?: string;
  remindCooldownSec?: number;
  onRemind?: () => void;
  onToggleMinimize: () => void;
  onChangeVideo: () => void;
  onClose: () => void;
  onLocalSync: (action: 'play' | 'pause' | 'seek', currentTime: number) => void;
  onSnapshotUpdate: (currentTime: number, isPlaying: boolean, duration?: number) => void;
}

const PresenceAvatarCircle: React.FC<{
  src?: string;
  name: string;
  ringClassName: string;
  dimmed?: boolean;
  showOnlineDot?: boolean;
}> = ({ src, name, ringClassName, dimmed = false, showOnlineDot = false }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const initial = (name || '•').trim().charAt(0).toUpperCase() || '•';
  const hasImage = Boolean(src && !imgFailed);

  return (
    <div className="relative shrink-0">
      {hasImage ? (
        <img
          src={src}
          alt={name}
          onError={() => setImgFailed(true)}
          className={`w-7 h-7 rounded-full object-cover transition-all duration-300 ${ringClassName} ${
            dimmed ? 'opacity-35 grayscale' : ''
          }`}
        />
      ) : (
        <div
          className={`w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold text-white transition-all duration-300 ${
            dimmed
              ? 'bg-zinc-600/70 opacity-35 grayscale'
              : 'bg-gradient-to-br from-[#7C3AED] to-[#C026D3]'
          } ${ringClassName}`}
        >
          {initial}
        </div>
      )}
      {showOnlineDot && !dimmed && (
        <span className="absolute -bottom-0.5 -left-0.5 w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-white dark:ring-[#0B0B0F]" />
      )}
    </div>
  );
};

const REMOTE_SYNC_LOCK_MS = 500;
const SEEK_DRIFT_THRESHOLD_SEC = 1.5;
const CONTROLS_AUTO_HIDE_MS = 3200;

function formatPlayerTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) {
    return `${hrs}:${pad(mins)}:${pad(secs)}`;
  }
  return `${pad(mins)}:${pad(secs)}`;
}

const PIP_CARD_WIDTH = 188;
const PIP_CARD_HEIGHT = Math.round((PIP_CARD_WIDTH * 9) / 16);
const PIP_SAFE_TOP = 76;
const PIP_SAFE_BOTTOM = 92;
const PIP_SAFE_SIDE = 12;
const PIP_CONTROLS_AUTO_HIDE_MS = 3000;
const PIP_DRAG_THRESHOLD_PX = 8;

function getPipCorners(vw: number, vh: number): Array<{ x: number; y: number }> {
  const maxX = Math.max(PIP_SAFE_SIDE, vw - PIP_CARD_WIDTH - PIP_SAFE_SIDE);
  const maxY = Math.max(PIP_SAFE_TOP, vh - PIP_CARD_HEIGHT - PIP_SAFE_BOTTOM);
  return [
    { x: PIP_SAFE_SIDE, y: PIP_SAFE_TOP },
    { x: maxX, y: PIP_SAFE_TOP },
    { x: PIP_SAFE_SIDE, y: maxY },
    { x: maxX, y: maxY },
  ];
}

function getDefaultPipPos(): { x: number; y: number } {
  if (typeof window === 'undefined') {
    return { x: PIP_SAFE_SIDE, y: PIP_SAFE_TOP };
  }
  const vh = window.innerHeight || 720;
  return {
    x: PIP_SAFE_SIDE,
    y: Math.max(PIP_SAFE_TOP, vh - PIP_CARD_HEIGHT - PIP_SAFE_BOTTOM),
  };
}

function snapToNearestPipCorner(x: number, y: number): { x: number; y: number } {
  if (typeof window === 'undefined') return { x, y };
  const corners = getPipCorners(window.innerWidth || 390, window.innerHeight || 720);
  let best = corners[0];
  let bestDist = Infinity;
  for (const c of corners) {
    const d = Math.hypot(c.x - x, c.y - y);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}

export const WatchTogetherPlayer: React.FC<WatchTogetherPlayerProps> = ({
  session,
  isMinimized,
  viewMode,
  dockRect,
  remoteSyncCommand,
  activeWatchers = [],
  currentUserId = '',
  currentUserName = '',
  currentUserAvatar = '',
  isGroup = false,
  isHost = true,
  participantsCount,
  maxViewers = WATCH_PARTY_MAX_VIEWERS,
  externalMuted,
  onMuteChange,
  onExpandFromPip,
  partnerName = 'صديقك',
  partnerAvatar = '',
  remindCooldownSec = 0,
  onRemind,
  onToggleMinimize,
  onChangeVideo,
  onClose,
  onLocalSync,
  onSnapshotUpdate,
}) => {
  const {
    currentUser: evaCurrentUser,
    session: evaAuthSession,
    setCurrentUser,
    setUsers,
    setProfilesMap,
    supabaseConfig,
    showToast,
  } = useEva();

  const isFloatingPip = viewMode === 'pip';
  const isGlobalDockedExpanded = viewMode === 'expanded';

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const scrubberRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const ytHostRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<any>(null);
  const ytReadyRef = useRef<boolean>(false);

  const isRemoteSyncRef = useRef<boolean>(false);
  const remoteLockTimerRef = useRef<number | null>(null);
  const autoHideTimerRef = useRef<number | null>(null);
  const pipAutoHideTimerRef = useRef<number | null>(null);
  const ytLastTimeRef = useRef<number>(session.initialTime || 0);
  const ytIsPlayingRef = useRef<boolean>(false);
  const isScrubbingRef = useRef<boolean>(false);
  const scrubTimeRef = useRef<number>(0);
  const lastLocalSeekBroadcastRef = useRef<number>(0);
  const externalMutedRef = useRef<boolean | undefined>(externalMuted);

  const [ytError, setYtError] = useState<string>('');
  const [ytLoading, setYtLoading] = useState<boolean>(session.mediaType === 'youtube');
  const [resolvedTitle, setResolvedTitle] = useState<string>(session.title || '');
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isBuffering, setIsBuffering] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(session.initialTime || 0);
  const [duration, setDuration] = useState<number>(0);
  const [isMuted, setIsMuted] = useState<boolean>(Boolean(externalMuted));
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [controlsVisible, setControlsVisible] = useState<boolean>(true);
  const [isScrubbing, setIsScrubbing] = useState<boolean>(false);
  const [scrubTime, setScrubTime] = useState<number>(0);

  // Floating PiP draggable position & tap-to-reveal overlay state
  const [pipPos, setPipPos] = useState<{ x: number; y: number }>(() => getDefaultPipPos());
  const [isDraggingPip, setIsDraggingPip] = useState<boolean>(false);
  const [pipControlsVisible, setPipControlsVisible] = useState<boolean>(false);
  const pipPosRef = useRef<{ x: number; y: number }>(pipPos);
  const pipDragStartRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);
  const lastPipTapRef = useRef<number>(0);

  useEffect(() => {
    pipPosRef.current = pipPos;
  }, [pipPos]);

  useEffect(() => {
    externalMutedRef.current = externalMuted;
  }, [externalMuted]);

  // Keep PiP anchored inside safe bounds on viewport resize/orientation change
  useEffect(() => {
    if (!isFloatingPip) return;
    const handleResize = () => {
      setPipPos((prev) => snapToNearestPipCorner(prev.x, prev.y));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [isFloatingPip]);

  // Reset PiP overlay visibility cleanly when entering PiP
  useEffect(() => {
    if (!isFloatingPip) {
      if (pipAutoHideTimerRef.current !== null) {
        window.clearTimeout(pipAutoHideTimerRef.current);
        pipAutoHideTimerRef.current = null;
      }
      setPipControlsVisible(false);
      setIsDraggingPip(false);
      pipDragStartRef.current = null;
    } else {
      setPipPos((prev) => snapToNearestPipCorner(prev.x, prev.y));
    }
  }, [isFloatingPip]);

  const schedulePipControlsAutoHide = useCallback(() => {
    if (pipAutoHideTimerRef.current !== null) {
      window.clearTimeout(pipAutoHideTimerRef.current);
    }
    pipAutoHideTimerRef.current = window.setTimeout(() => {
      pipAutoHideTimerRef.current = null;
      setPipControlsVisible(false);
    }, PIP_CONTROLS_AUTO_HIDE_MS);
  }, []);

  // Sync external mute state (e.g., auto-mute on entering Bishot, restore on leaving Bishot)
  useEffect(() => {
    if (externalMuted === undefined) return;
    setIsMuted(externalMuted);
    if (session.mediaType === 'youtube') {
      const player = ytPlayerRef.current;
      if (player && ytReadyRef.current) {
        try {
          if (externalMuted) {
            player.mute();
          } else {
            player.unMute();
          }
        } catch {}
      }
    } else if (videoRef.current) {
      videoRef.current.muted = externalMuted;
    }
  }, [externalMuted, session.mediaType]);

  // Strictly dev-gated QA mock watcher simulation (100% ignored for all non-dev accounts)
  const isDevQaAccount = checkIsDevAccount(evaCurrentUser, evaAuthSession);
  const [qaMockWatcherActive, setQaMockWatcherActive] = useState<boolean>(() =>
    getQaMockWatcherEnabled(evaCurrentUser, evaAuthSession)
  );

  useEffect(() => {
    setQaMockWatcherActive(getQaMockWatcherEnabled(evaCurrentUser, evaAuthSession));
    if (!isDevQaAccount) return;
    const handleQaMockToggle = () => {
      setQaMockWatcherActive(getQaMockWatcherEnabled(evaCurrentUser, evaAuthSession));
    };
    window.addEventListener(BISHO_QA_MOCK_WATCHER_EVENT, handleQaMockToggle);
    return () => {
      window.removeEventListener(BISHO_QA_MOCK_WATCHER_EVENT, handleQaMockToggle);
    };
  }, [evaCurrentUser, evaAuthSession, isDevQaAccount]);

  const effectiveWatchers: WatchPresenceUser[] = React.useMemo(() => {
    if (!isDevQaAccount || !qaMockWatcherActive) {
      return activeWatchers;
    }
    const alreadyHasMock = activeWatchers.some(
      (w) => w.userId === '__bisho_qa_mock_watcher__'
    );
    if (alreadyHasMock) return activeWatchers;
    return [
      ...activeWatchers,
      {
        userId: '__bisho_qa_mock_watcher__',
        name: partnerName || 'صديق اختبار (QA)',
        avatar: partnerAvatar || '',
        joinedAt: Date.now(),
      },
    ];
  }, [activeWatchers, isDevQaAccount, qaMockWatcherActive, partnerName, partnerAvatar]);

  // ---------------------------------------------------------------------------
  // Watch Rewards XP Counter (30 pts/hr solo, 60 pts/hr 2x together, cap at 30)
  // ---------------------------------------------------------------------------
  const WATCH_XP_CAP = 30;
  const SOLO_XP_PER_SEC = 30 / 3600;
  const TOGETHER_XP_PER_SEC = 60 / 3600;

  const resolvedXpUserId = String(currentUserId || evaCurrentUser?.id || '').trim();
  const watchXpStorageKey = resolvedXpUserId ? `bisho_watch_xp_${resolvedXpUserId}` : '';
  const otherWatchersCount = effectiveWatchers.filter((w) => w.userId !== resolvedXpUserId).length;
  const isTogetherBoost = otherWatchersCount > 0;

  const readStoredWatchXp = useCallback((storageKey: string): number => {
    if (!storageKey || typeof window === 'undefined') return 0;
    try {
      const raw = localStorage.getItem(storageKey);
      const parsed = Number(raw);
      if (Number.isFinite(parsed) && parsed > 0) {
        return Math.min(30, parsed);
      }
    } catch {}
    return 0;
  }, []);

  const [watchXpProgress, setWatchXpProgress] = useState<number>(() =>
    readStoredWatchXp(watchXpStorageKey)
  );
  const [isClaimingWatchXp, setIsClaimingWatchXp] = useState<boolean>(false);
  const [isXpPopoverOpen, setIsXpPopoverOpen] = useState<boolean>(false);
  const [xpSpark, setXpSpark] = useState<{ key: number; delta: number } | null>(null);
  const [xpPulseActive, setXpPulseActive] = useState<boolean>(false);
  const [levelUpShimmerActive, setLevelUpShimmerActive] = useState<boolean>(false);

  const userLevelInfo = React.useMemo(() => {
    const rawPoints = (evaCurrentUser as any)?.points ?? evaCurrentUser?.xp;
    if (rawPoints !== undefined && rawPoints !== null && Number.isFinite(Number(rawPoints))) {
      return getLevelInfo(Math.max(0, Number(rawPoints)));
    }
    const rawLevel = Math.floor(Number((evaCurrentUser as any)?.level));
    if (Number.isFinite(rawLevel) && rawLevel >= 1 && rawLevel <= MAX_LEVEL) {
      const cfg = getLevelConfig(rawLevel);
      const isMax = rawLevel >= MAX_LEVEL;
      const nextCfg = isMax ? cfg : getLevelConfig(rawLevel + 1);
      return {
        level: rawLevel,
        isMaxLevel: isMax,
        progressPercentage: isMax ? 100 : 0,
        pointsToNext: isMax ? 0 : Math.max(0, cfg.nextLevelXp - cfg.minXp),
        minXp: cfg.minXp,
        nextLevelXp: cfg.nextLevelXp,
        currentLevelXp: 0,
        levelSpanXp: isMax ? 0 : Math.max(1, cfg.nextLevelXp - cfg.minXp),
        config: cfg,
        nextConfig: nextCfg,
      };
    }
    return getLevelInfo(0);
  }, [evaCurrentUser]);

  const earnedWatchXp = Math.min(WATCH_XP_CAP, Math.floor(watchXpProgress));
  const xpPillContainerRef = useRef<HTMLDivElement | null>(null);
  const prevEarnedWatchXpRef = useRef<number>(earnedWatchXp);
  const prevUserLevelRef = useRef<number>(userLevelInfo.level);

  // Trigger "+1 XP" floating golden spark & border pulse whenever earned Watch XP increments
  useEffect(() => {
    const prev = prevEarnedWatchXpRef.current;
    prevEarnedWatchXpRef.current = earnedWatchXp;
    if (earnedWatchXp > prev) {
      const delta = earnedWatchXp - prev;
      setXpSpark({ key: Date.now(), delta });
      setXpPulseActive(true);
      const timer = window.setTimeout(() => {
        setXpPulseActive(false);
        setXpSpark((curr) => (curr && Date.now() - curr.key >= 850 ? null : curr));
      }, 920);
      return () => window.clearTimeout(timer);
    }
  }, [earnedWatchXp]);

  // Trigger golden light-sweep shimmer & mini LV chip pop whenever user's level increments
  useEffect(() => {
    const prev = prevUserLevelRef.current;
    prevUserLevelRef.current = userLevelInfo.level;
    if (userLevelInfo.level > prev) {
      setLevelUpShimmerActive(true);
      const timer = window.setTimeout(() => {
        setLevelUpShimmerActive(false);
      }, 1150);
      return () => window.clearTimeout(timer);
    }
  }, [userLevelInfo.level]);

  // Auto-dismiss Level Progress Popover on outside tap, Escape, or minimizing to PiP
  useEffect(() => {
    if (!isXpPopoverOpen) return;
    if (isFloatingPip || isMinimized) {
      setIsXpPopoverOpen(false);
      return;
    }

    const handlePointerDownOutside = (e: PointerEvent) => {
      const container = xpPillContainerRef.current;
      if (container && e.target instanceof Node && !container.contains(e.target)) {
        setIsXpPopoverOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsXpPopoverOpen(false);
    };

    document.addEventListener('pointerdown', handlePointerDownOutside, true);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDownOutside, true);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isXpPopoverOpen, isFloatingPip, isMinimized]);

  const watchXpRef = useRef<number>(watchXpProgress);
  const isPlayingForXpRef = useRef<boolean>(false);
  const isTogetherForXpRef = useRef<boolean>(isTogetherBoost);
  const lastXpTickMsRef = useRef<number>(Date.now());
  const isClaimingRef = useRef<boolean>(false);

  useEffect(() => {
    const syncStoredXp = () => {
      const initial = readStoredWatchXp(watchXpStorageKey);
      watchXpRef.current = initial;
      setWatchXpProgress(initial);
      lastXpTickMsRef.current = Date.now();
    };
    syncStoredXp();
    window.addEventListener(BISHO_WATCH_XP_UPDATED_EVENT, syncStoredXp);
    return () => {
      window.removeEventListener(BISHO_WATCH_XP_UPDATED_EVENT, syncStoredXp);
    };
  }, [watchXpStorageKey, readStoredWatchXp]);

  useEffect(() => {
    if (isPlaying && !isPlayingForXpRef.current) {
      lastXpTickMsRef.current = Date.now();
    }
    isPlayingForXpRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    isTogetherForXpRef.current = isTogetherBoost;
  }, [isTogetherBoost]);

  // Single drift-free 1000ms tick using Date.now() deltas (strictly cleaned up on unmount)
  useEffect(() => {
    lastXpTickMsRef.current = Date.now();

    const handleVisibilityChange = () => {
      lastXpTickMsRef.current = Date.now();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const tickInterval = window.setInterval(() => {
      const now = Date.now();
      const deltaSec = Math.min(2.5, Math.max(0, (now - lastXpTickMsRef.current) / 1000));
      lastXpTickMsRef.current = now;

      if (
        !isPlayingForXpRef.current ||
        document.visibilityState !== 'visible' ||
        watchXpRef.current >= WATCH_XP_CAP
      ) {
        return;
      }

      const ratePerSec = isTogetherForXpRef.current ? TOGETHER_XP_PER_SEC : SOLO_XP_PER_SEC;
      const nextProgress = Math.min(WATCH_XP_CAP, watchXpRef.current + deltaSec * ratePerSec);
      watchXpRef.current = nextProgress;
      setWatchXpProgress(nextProgress);

      if (watchXpStorageKey) {
        try {
          localStorage.setItem(watchXpStorageKey, nextProgress.toFixed(4));
        } catch {}
      }
    }, 1000);

    return () => {
      window.clearInterval(tickInterval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [watchXpStorageKey]);

  const handleWatchXpPillClick = useCallback(async () => {
    if (watchXpRef.current < WATCH_XP_CAP) {
      showToast(
        'يكتمل العداد عند 30 نقطة لاستلامها (المشاهدة مع صديق تضاعف السرعة 2x)',
        undefined,
        'info'
      );
      return;
    }

    if (isClaimingRef.current || !resolvedXpUserId) return;
    isClaimingRef.current = true;
    setIsClaimingWatchXp(true);

    try {
      const client = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
      const localPoints = Math.max(
        0,
        Number((evaCurrentUser as any)?.points ?? evaCurrentUser?.xp ?? 0) || 0
      );

      let remotePoints = localPoints;
      if (client) {
        const [profRes, evaRes] = await Promise.allSettled([
          client.from('profiles').select('points').eq('id', resolvedXpUserId).maybeSingle(),
          client.from('eva_users').select('xp').eq('id', resolvedXpUserId).maybeSingle(),
        ]);

        const profPts =
          profRes.status === 'fulfilled' && !profRes.value.error
            ? Number((profRes.value.data as any)?.points) || 0
            : 0;
        const evaXp =
          evaRes.status === 'fulfilled' && !evaRes.value.error
            ? Number((evaRes.value.data as any)?.xp) || 0
            : 0;
        remotePoints = Math.max(localPoints, profPts, evaXp);
      }

      const newPoints = remotePoints + WATCH_XP_CAP;
      const newLevel = getLevelInfo(newPoints).level;

      if (client) {
        try {
          const { error: profErr } = await client
            .from('profiles')
            .update({ points: newPoints, level: newLevel })
            .eq('id', resolvedXpUserId);
          if (profErr) {
            await client
              .from('profiles')
              .update({ points: newPoints })
              .eq('id', resolvedXpUserId);
          }
        } catch {}

        try {
          await client
            .from('eva_users')
            .update({ xp: newPoints, level: newLevel })
            .eq('id', resolvedXpUserId);
        } catch {}
      }

      // Sync global user/profile state so LevelBadge & LevelHub refresh immediately
      setCurrentUser((prev) => {
        if (!prev || String(prev.id) !== resolvedXpUserId) return prev;
        const updatedSelf = {
          ...prev,
          xp: newPoints,
          points: newPoints,
          level: newLevel,
        } as any;
        saveStoredSessionUser(updatedSelf);
        return updatedSelf;
      });

      setUsers((prev) =>
        prev.map((u) =>
          String(u.id) === resolvedXpUserId
            ? ({ ...u, xp: newPoints, points: newPoints, level: newLevel } as any)
            : u
        )
      );

      setProfilesMap((prev) => {
        if (!prev[resolvedXpUserId]) return prev;
        return {
          ...prev,
          [resolvedXpUserId]: {
            ...prev[resolvedXpUserId],
            xp: newPoints,
            points: newPoints,
            level: newLevel,
          } as any,
        };
      });

      // Reset progress so the Watch XP counter immediately starts filling again
      watchXpRef.current = 0;
      setWatchXpProgress(0);
      lastXpTickMsRef.current = Date.now();
      if (watchXpStorageKey) {
        try {
          localStorage.removeItem(watchXpStorageKey);
        } catch {}
      }

      const prevLevel = getLevelInfo(
        Math.max(0, Number((evaCurrentUser as any)?.points ?? evaCurrentUser?.xp ?? 0) || 0)
      ).level;
      if (newLevel > prevLevel) {
        const newRankTitle = getLevelConfig(newLevel).titleAr;
        showToast(`تمت ترقيتك إلى المستوى ${newLevel} (${newRankTitle})! 🎉`, undefined, 'success');
      } else {
        showToast('تمت إضافة +30 نقطة إلى حسابك! 🎉', undefined, 'success');
      }
    } catch {
      showToast('تعذر استلام النقاط حالياً، يرجى المحاولة مرة أخرى', undefined, 'error');
    } finally {
      isClaimingRef.current = false;
      setIsClaimingWatchXp(false);
    }
  }, [
    evaCurrentUser,
    resolvedXpUserId,
    setCurrentUser,
    setProfilesMap,
    setUsers,
    showToast,
    supabaseConfig,
    watchXpStorageKey,
  ]);

  const onLocalSyncRef = useRef(onLocalSync);
  const onSnapshotUpdateRef = useRef(onSnapshotUpdate);

  useEffect(() => {
    onLocalSyncRef.current = onLocalSync;
    onSnapshotUpdateRef.current = onSnapshotUpdate;
  }, [onLocalSync, onSnapshotUpdate]);

  useEffect(() => {
    setResolvedTitle(session.title || '');
    setCurrentTime(session.initialTime || 0);
    setDuration(0);
    setIsPlaying(false);
    setIsBuffering(session.mediaType === 'youtube');
    setControlsVisible(true);
    setIsScrubbing(false);
    isScrubbingRef.current = false;
  }, [session.sessionKey, session.title, session.initialTime, session.mediaType]);

  const clearAutoHideTimer = useCallback(() => {
    if (autoHideTimerRef.current !== null) {
      window.clearTimeout(autoHideTimerRef.current);
      autoHideTimerRef.current = null;
    }
  }, []);

  const scheduleAutoHide = useCallback(
    (playingNow: boolean) => {
      clearAutoHideTimer();
      if (!playingNow || isScrubbingRef.current) return;
      autoHideTimerRef.current = window.setTimeout(() => {
        autoHideTimerRef.current = null;
        if (!isScrubbingRef.current) {
          setControlsVisible(false);
        }
      }, CONTROLS_AUTO_HIDE_MS);
    },
    [clearAutoHideTimer]
  );

  // Auto-hide controls cleanly when playing; keep visible while paused
  useEffect(() => {
    if (!isPlaying) {
      clearAutoHideTimer();
      setControlsVisible(true);
      return;
    }
    if (controlsVisible && !isScrubbing) {
      scheduleAutoHide(true);
    }
    return () => clearAutoHideTimer();
  }, [isPlaying, controlsVisible, isScrubbing, scheduleAutoHide, clearAutoHideTimer]);

  // Keep fullscreen state synced with browser fullscreen events
  useEffect(() => {
    const handleFsChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      const activeEl = document.fullscreenElement || doc.webkitFullscreenElement || null;
      setIsFullscreen(Boolean(activeEl && viewportRef.current && activeEl === viewportRef.current));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('webkitfullscreenchange', handleFsChange as EventListener);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('webkitfullscreenchange', handleFsChange as EventListener);
    };
  }, []);

  const engageRemoteSyncLock = useCallback(() => {
    isRemoteSyncRef.current = true;
    if (remoteLockTimerRef.current !== null) {
      window.clearTimeout(remoteLockTimerRef.current);
    }
    remoteLockTimerRef.current = window.setTimeout(() => {
      remoteLockTimerRef.current = null;
      isRemoteSyncRef.current = false;
    }, REMOTE_SYNC_LOCK_MS);
  }, []);

  useEffect(() => {
    return () => {
      if (remoteLockTimerRef.current !== null) {
        window.clearTimeout(remoteLockTimerRef.current);
      }
      if (pipAutoHideTimerRef.current !== null) {
        window.clearTimeout(pipAutoHideTimerRef.current);
      }
      clearAutoHideTimer();
    };
  }, [clearAutoHideTimer]);

  // ---------------------------------------------------------------------------
  // A. YouTube IFrame Player lifecycle (controls: 0 — 100% custom вιѕнσ chrome)
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (session.mediaType !== 'youtube' || !session.videoId) return;

    let cancelled = false;
    let progressPollInterval: number | null = null;
    ytReadyRef.current = false;
    ytIsPlayingRef.current = false;
    ytLastTimeRef.current = session.initialTime || 0;
    setYtError('');
    setYtLoading(true);

    const mountPlayer = async () => {
      try {
        const YT = await loadYouTubeIframeApi();
        if (cancelled || !ytHostRef.current) return;

        ytHostRef.current.innerHTML = '';
        const mountEl = document.createElement('div');
        mountEl.style.width = '100%';
        mountEl.style.height = '100%';
        ytHostRef.current.appendChild(mountEl);

        const player = new YT.Player(mountEl, {
          width: '100%',
          height: '100%',
          videoId: session.videoId,
          playerVars: {
            controls: 0,
            fs: 0,
            rel: 0,
            iv_load_policy: 3,
            modestbranding: 1,
            disablekb: 1,
            playsinline: 1,
            enablejsapi: 1,
            start: Math.floor(Math.max(0, session.initialTime || 0)),
            origin: typeof window !== 'undefined' ? window.location.origin : undefined,
          },
          events: {
            onReady: (event: any) => {
              if (cancelled) return;
              ytReadyRef.current = true;
              setYtLoading(false);
              setIsBuffering(false);
              try {
                const iframe = event.target?.getIframe?.() as HTMLIFrameElement | undefined;
                if (iframe) {
                  iframe.classList.add('pointer-events-none', 'select-none');
                  iframe.style.pointerEvents = 'none';
                  iframe.style.userSelect = 'none';
                  iframe.tabIndex = -1;
                }
                const dur = Number(event.target?.getDuration?.()) || 0;
                if (dur > 0) setDuration(dur);
                if (externalMutedRef.current === true) {
                  event.target.mute?.();
                  setIsMuted(true);
                } else if (externalMutedRef.current === false) {
                  event.target.unMute?.();
                  setIsMuted(false);
                } else if (typeof event.target?.isMuted === 'function') {
                  setIsMuted(Boolean(event.target.isMuted()));
                }
                const ytTitle = String(event.target?.getVideoData?.()?.title || '').trim();
                if (ytTitle && !session.title) {
                  setResolvedTitle(ytTitle);
                }
                if (session.initialTime > 1) {
                  engageRemoteSyncLock();
                  event.target.seekTo(session.initialTime, true);
                  setCurrentTime(session.initialTime);
                }
                if (session.initialPlaying) {
                  engageRemoteSyncLock();
                  event.target.playVideo();
                }
              } catch {}
            },
            onStateChange: (event: any) => {
              if (cancelled) return;
              const state = event?.data;
              const PLAYING = YT.PlayerState?.PLAYING ?? 1;
              const PAUSED = YT.PlayerState?.PAUSED ?? 2;
              const BUFFERING = YT.PlayerState?.BUFFERING ?? 3;
              const ENDED = YT.PlayerState?.ENDED ?? 0;

              let nowTime = 0;
              try {
                nowTime = Number(event.target?.getCurrentTime?.()) || 0;
                const dur = Number(event.target?.getDuration?.()) || 0;
                if (dur > 0) setDuration(dur);
                if (!session.title) {
                  const ytTitle = String(event.target?.getVideoData?.()?.title || '').trim();
                  if (ytTitle) setResolvedTitle(ytTitle);
                }
              } catch {}

              if (state === PLAYING) {
                ytIsPlayingRef.current = true;
                ytLastTimeRef.current = nowTime;
                setIsPlaying(true);
                setIsBuffering(false);
                if (!isScrubbingRef.current) setCurrentTime(nowTime);
                onSnapshotUpdateRef.current(nowTime, true);
                if (!isRemoteSyncRef.current) {
                  onLocalSyncRef.current('play', nowTime);
                }
              } else if (state === PAUSED || state === ENDED) {
                ytIsPlayingRef.current = false;
                ytLastTimeRef.current = nowTime;
                setIsPlaying(false);
                setIsBuffering(false);
                if (!isScrubbingRef.current) setCurrentTime(nowTime);
                onSnapshotUpdateRef.current(nowTime, false);
                if (!isRemoteSyncRef.current && state === PAUSED) {
                  onLocalSyncRef.current('pause', nowTime);
                }
              } else if (state === BUFFERING) {
                setIsBuffering(true);
              }
            },
            onError: () => {
              if (cancelled) return;
              setYtLoading(false);
              setIsBuffering(false);
              setIsPlaying(false);
              setYtError('تعذر تشغيل هذا الفيديو (قد يمنع صاحب القناة التضمين)');
            },
          },
        });

        ytPlayerRef.current = player;

        // Smooth 250ms UI progress & duration sync (zero DB writes)
        progressPollInterval = window.setInterval(() => {
          if (cancelled || !ytReadyRef.current || !ytPlayerRef.current) return;
          try {
            const nowTime = Number(ytPlayerRef.current.getCurrentTime?.()) || 0;
            const dur = Number(ytPlayerRef.current.getDuration?.()) || 0;
            const playing = ytIsPlayingRef.current;

            if (dur > 0) setDuration(dur);
            if (!isScrubbingRef.current) {
              setCurrentTime(nowTime);
            }
            if (externalMutedRef.current === undefined && typeof ytPlayerRef.current.isMuted === 'function') {
              setIsMuted(Boolean(ytPlayerRef.current.isMuted()));
            }
            ytLastTimeRef.current = nowTime;
            onSnapshotUpdateRef.current(nowTime, playing, dur > 0 ? dur : undefined);
          } catch {}
        }, 250);
      } catch {
        if (!cancelled) {
          setYtLoading(false);
          setIsBuffering(false);
          setYtError('تعذر تحميل المشغل حالياً');
        }
      }
    };

    void mountPlayer();

    return () => {
      cancelled = true;
      ytReadyRef.current = false;
      ytIsPlayingRef.current = false;
      if (progressPollInterval !== null) {
        window.clearInterval(progressPollInterval);
      }
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {}
        ytPlayerRef.current = null;
      }
      if (ytHostRef.current) {
        ytHostRef.current.innerHTML = '';
      }
    };
  }, [
    session.sessionKey,
    session.mediaType,
    session.videoId,
    session.initialTime,
    session.initialPlaying,
    session.title,
    engageRemoteSyncLock,
  ]);

  // ---------------------------------------------------------------------------
  // B. Apply incoming remote `watch_sync` commands (with 500ms anti-loop & 1.5s drift guard)
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (!remoteSyncCommand) return;

    const transitSec =
      remoteSyncCommand.action === 'play'
        ? Math.min(3, Math.max(0, (Date.now() - remoteSyncCommand.sentAt) / 1000))
        : 0;
    const targetTime = Math.max(0, remoteSyncCommand.currentTime + transitSec);

    if (session.mediaType === 'youtube') {
      const player = ytPlayerRef.current;
      if (!player || !ytReadyRef.current) return;

      engageRemoteSyncLock();
      try {
        const localTime = Number(player.getCurrentTime?.()) || 0;
        if (
          remoteSyncCommand.action === 'seek' ||
          Math.abs(localTime - targetTime) > SEEK_DRIFT_THRESHOLD_SEC
        ) {
          player.seekTo(targetTime, true);
          ytLastTimeRef.current = targetTime;
          if (!isScrubbingRef.current) setCurrentTime(targetTime);
        }
        if (remoteSyncCommand.action === 'play') {
          player.playVideo();
          ytIsPlayingRef.current = true;
          setIsPlaying(true);
          onSnapshotUpdateRef.current(targetTime, true);
        } else if (remoteSyncCommand.action === 'pause') {
          player.pauseVideo();
          ytIsPlayingRef.current = false;
          setIsPlaying(false);
          onSnapshotUpdateRef.current(targetTime, false);
        }
      } catch {}
      return;
    }

    // Direct HTML5 <video> sync
    const videoEl = videoRef.current;
    if (!videoEl) return;

    engageRemoteSyncLock();
    try {
      const localTime = Number(videoEl.currentTime) || 0;
      if (
        remoteSyncCommand.action === 'seek' ||
        Math.abs(localTime - targetTime) > SEEK_DRIFT_THRESHOLD_SEC
      ) {
        videoEl.currentTime = targetTime;
        if (!isScrubbingRef.current) setCurrentTime(targetTime);
      }
      if (remoteSyncCommand.action === 'play') {
        void videoEl.play().catch(() => {});
        setIsPlaying(true);
        onSnapshotUpdateRef.current(targetTime, true);
      } else if (remoteSyncCommand.action === 'pause') {
        videoEl.pause();
        setIsPlaying(false);
        onSnapshotUpdateRef.current(targetTime, false);
      }
    } catch {}
  }, [remoteSyncCommand, session.mediaType, engageRemoteSyncLock]);

  // ---------------------------------------------------------------------------
  // C. Direct HTML5 <video> event handlers
  // ---------------------------------------------------------------------------
  const handleDirectLoadedMetadata = () => {
    const videoEl = videoRef.current;
    if (!videoEl) return;
    const dur = Number(videoEl.duration) || 0;
    setDuration(dur);
    if (externalMutedRef.current !== undefined) {
      videoEl.muted = externalMutedRef.current;
      setIsMuted(externalMutedRef.current);
    } else {
      setIsMuted(Boolean(videoEl.muted));
    }
    setIsBuffering(false);
    engageRemoteSyncLock();
    try {
      if (session.initialTime > 0.5) {
        videoEl.currentTime = session.initialTime;
        setCurrentTime(session.initialTime);
      }
      if (session.initialPlaying) {
        void videoEl.play().catch(() => {});
      }
    } catch {}
  };

  const handleDirectPlay = () => {
    const videoEl = videoRef.current;
    const t = Number(videoEl?.currentTime) || 0;
    setIsPlaying(true);
    setIsBuffering(false);
    onSnapshotUpdate(t, true);
    if (isRemoteSyncRef.current) return;
    onLocalSync('play', t);
  };

  const handleDirectPause = () => {
    const videoEl = videoRef.current;
    const t = Number(videoEl?.currentTime) || 0;
    setIsPlaying(false);
    onSnapshotUpdate(t, false);
    if (isRemoteSyncRef.current) return;
    onLocalSync('pause', t);
  };

  const handleDirectSeeked = () => {
    const videoEl = videoRef.current;
    const t = Number(videoEl?.currentTime) || 0;
    setIsBuffering(false);
    if (!isScrubbingRef.current) setCurrentTime(t);
    onSnapshotUpdate(t, !videoEl?.paused);
    if (isRemoteSyncRef.current) return;
    const now = Date.now();
    if (now - lastLocalSeekBroadcastRef.current < 250) return;
    lastLocalSeekBroadcastRef.current = now;
    onLocalSync('seek', t);
  };

  const handleDirectTimeUpdate = () => {
    const videoEl = videoRef.current;
    if (!videoEl) return;
    const t = Number(videoEl.currentTime) || 0;
    if (!isScrubbingRef.current) setCurrentTime(t);
    const dur = Number.isFinite(videoEl.duration) && videoEl.duration > 0 ? videoEl.duration : undefined;
    if (dur) {
      setDuration(dur);
    }
    onSnapshotUpdate(t, !videoEl.paused, dur);
  };

  // ---------------------------------------------------------------------------
  // D. Custom вιѕнσ Glass Overlay Control Actions
  // ---------------------------------------------------------------------------
  const handleTogglePlayPause = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    setControlsVisible(true);

    if (session.mediaType === 'youtube') {
      const player = ytPlayerRef.current;
      if (!player || !ytReadyRef.current) return;
      try {
        if (isPlaying) {
          player.pauseVideo();
          setIsPlaying(false);
          clearAutoHideTimer();
        } else {
          player.playVideo();
          setIsPlaying(true);
          scheduleAutoHide(true);
        }
      } catch {}
      return;
    }

    const videoEl = videoRef.current;
    if (!videoEl) return;
    if (videoEl.paused) {
      void videoEl.play().catch(() => {});
      scheduleAutoHide(true);
    } else {
      videoEl.pause();
      clearAutoHideTimer();
    }
  };

  const handleToggleMute = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    setControlsVisible(true);
    scheduleAutoHide(isPlaying);
    const nextMuted = !isMuted;

    if (session.mediaType === 'youtube') {
      const player = ytPlayerRef.current;
      if (player && ytReadyRef.current) {
        try {
          if (nextMuted) {
            player.mute();
          } else {
            player.unMute();
          }
        } catch {}
      }
      setIsMuted(nextMuted);
      onMuteChange?.(nextMuted);
      return;
    }

    const videoEl = videoRef.current;
    if (videoEl) {
      videoEl.muted = nextMuted;
    }
    setIsMuted(nextMuted);
    onMuteChange?.(nextMuted);
  };

  const handleToggleFullscreen = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setControlsVisible(true);
    scheduleAutoHide(isPlaying);

    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const target = viewportRef.current as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void })
      | null;
    if (!target) return;

    try {
      const activeEl = document.fullscreenElement || doc.webkitFullscreenElement;
      if (activeEl) {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
      } else if (target.requestFullscreen) {
        await target.requestFullscreen();
      } else if (target.webkitRequestFullscreen) {
        await target.webkitRequestFullscreen();
      } else if (
        session.mediaType === 'direct' &&
        videoRef.current &&
        typeof (videoRef.current as any).webkitEnterFullscreen === 'function'
      ) {
        (videoRef.current as any).webkitEnterFullscreen();
      }
    } catch {}
  };

  const computeTimeFromPointer = (clientX: number): number => {
    const bar = scrubberRef.current;
    if (!bar || duration <= 0) return 0;
    const rect = bar.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return ratio * duration;
  };

  const commitSeek = (targetSeconds: number) => {
    const clamped = Math.max(0, Math.min(duration > 0 ? duration : targetSeconds, targetSeconds));
    setCurrentTime(clamped);

    if (session.mediaType === 'youtube') {
      const player = ytPlayerRef.current;
      if (!player || !ytReadyRef.current) return;
      try {
        ytLastTimeRef.current = clamped;
        player.seekTo(clamped, true);
        onSnapshotUpdateRef.current(clamped, ytIsPlayingRef.current);
        lastLocalSeekBroadcastRef.current = Date.now();
        onLocalSyncRef.current('seek', clamped);
      } catch {}
      return;
    }

    const videoEl = videoRef.current;
    if (!videoEl) return;
    try {
      videoEl.currentTime = clamped;
      onSnapshotUpdateRef.current(clamped, !videoEl.paused);
      lastLocalSeekBroadcastRef.current = Date.now();
      onLocalSyncRef.current('seek', clamped);
    } catch {}
  };

  const handleScrubberPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (duration <= 0) return;
    clearAutoHideTimer();
    setControlsVisible(true);
    isScrubbingRef.current = true;
    setIsScrubbing(true);

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}

    const nextSec = computeTimeFromPointer(e.clientX);
    scrubTimeRef.current = nextSec;
    setScrubTime(nextSec);
  };

  const handleScrubberPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrubbingRef.current) return;
    e.stopPropagation();
    const nextSec = computeTimeFromPointer(e.clientX);
    scrubTimeRef.current = nextSec;
    setScrubTime(nextSec);
  };

  const handleScrubberPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrubbingRef.current) return;
    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {}
    const finalSec = computeTimeFromPointer(e.clientX);
    isScrubbingRef.current = false;
    setIsScrubbing(false);
    commitSeek(finalSec);
    scheduleAutoHide(isPlaying);
  };

  const handleVideoSurfaceClick = () => {
    setControlsVisible((prev) => {
      const next = !prev;
      if (next && isPlaying) {
        scheduleAutoHide(true);
      } else {
        clearAutoHideTimer();
      }
      return next;
    });
  };

  const handlePipPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isFloatingPip) return;
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest('button')) return;

    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    pipDragStartRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: pipPosRef.current.x,
      originY: pipPosRef.current.y,
      moved: false,
    };
  };

  const handlePipPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isFloatingPip) return;
    const drag = pipDragStartRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) >= PIP_DRAG_THRESHOLD_PX) {
      drag.moved = true;
      setIsDraggingPip(true);
    }

    if (drag.moved) {
      e.stopPropagation();
      const vw = window.innerWidth || 390;
      const vh = window.innerHeight || 720;
      const maxX = Math.max(PIP_SAFE_SIDE, vw - PIP_CARD_WIDTH - PIP_SAFE_SIDE);
      const maxY = Math.max(PIP_SAFE_TOP, vh - PIP_CARD_HEIGHT - PIP_SAFE_BOTTOM);
      const clampedX = Math.min(maxX, Math.max(PIP_SAFE_SIDE, drag.originX + dx));
      const clampedY = Math.min(maxY, Math.max(PIP_SAFE_TOP, drag.originY + dy));
      setPipPos({ x: clampedX, y: clampedY });
    }
  };

  const handlePipPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isFloatingPip) return;
    const drag = pipDragStartRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {}

    const wasDragged = drag.moved;
    pipDragStartRef.current = null;
    setIsDraggingPip(false);

    if (wasDragged) {
      setPipPos((prev) => snapToNearestPipCorner(prev.x, prev.y));
      return;
    }

    // Tap (< 8px): distinguish double-tap (expand straight back into room) vs single-tap (toggle controls)
    const now = Date.now();
    if (now - lastPipTapRef.current <= 270) {
      lastPipTapRef.current = 0;
      if (pipAutoHideTimerRef.current !== null) {
        window.clearTimeout(pipAutoHideTimerRef.current);
        pipAutoHideTimerRef.current = null;
      }
      setPipControlsVisible(false);
      onExpandFromPip?.();
      return;
    }
    lastPipTapRef.current = now;
    setPipControlsVisible((prev) => {
      const next = !prev;
      if (next) {
        schedulePipControlsAutoHide();
      } else if (pipAutoHideTimerRef.current !== null) {
        window.clearTimeout(pipAutoHideTimerRef.current);
        pipAutoHideTimerRef.current = null;
      }
      return next;
    });
  };

  const displayedTime = isScrubbing ? scrubTime : currentTime;
  const progressPercent =
    duration > 0 ? Math.min(100, Math.max(0, (displayedTime / duration) * 100)) : 0;
  const displayTitle = resolvedTitle || session.title || '';
  const liveViewerCount = Math.max(
    1,
    participantsCount || effectiveWatchers.length || 1
  );

  const showOverlays = controlsVisible || !isPlaying || isScrubbing;

  const outerStyle: React.CSSProperties | undefined = isFloatingPip
    ? {
        transform: `translate3d(${pipPos.x}px, ${pipPos.y}px, 0)`,
        width: `${PIP_CARD_WIDTH}px`,
      }
    : isGlobalDockedExpanded
    ? {
        top: dockRect ? `${dockRect.top}px` : '0px',
        left: dockRect ? `${dockRect.left}px` : '0px',
        width: dockRect && dockRect.width > 0 ? `${dockRect.width}px` : '100%',
      }
    : undefined;

  const outerClassName = isFloatingPip
    ? `fixed top-0 left-0 z-[90] rounded-2xl overflow-hidden bg-black border border-purple-500/40 shadow-[0_14px_34px_rgba(0,0,0,0.78),0_0_20px_rgba(147,51,234,0.22)] touch-none select-none cursor-grab active:cursor-grabbing ${
        isDraggingPip ? 'transition-none' : 'transition-all duration-300 ease-out'
      }`
    : isGlobalDockedExpanded
    ? 'fixed z-[55] bg-black'
    : isMinimized
    ? 'shrink-0 w-full z-30'
    : 'sticky top-0 z-30 shrink-0 w-full bg-black';

  return (
    <div
      dir="rtl"
      style={outerStyle}
      onPointerDown={handlePipPointerDown}
      onPointerMove={handlePipPointerMove}
      onPointerUp={handlePipPointerUp}
      onPointerCancel={handlePipPointerUp}
      className={outerClassName}
    >
      {/* Legacy Local Minimized Bar (only when used outside global PiP architecture) */}
      {!isFloatingPip && !isGlobalDockedExpanded && isMinimized && (
        <div className="w-full h-10 px-3 bg-[#F6F6F9] dark:bg-[#0B0B0F] border-b border-zinc-200/80 dark:border-white/[0.08] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onToggleMinimize}
            className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer text-right"
          >
            <span className="relative flex h-2 w-2 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
            </span>
            <span className="text-[11.5px] font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
              متزامن
            </span>
            <span className="text-[12px] font-semibold text-[#09090B] dark:text-zinc-100 truncate">
              · {displayTitle || 'جاري المشاهدة سوياً'}
            </span>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleMinimize}
              title="توسيع المشغل"
              aria-label="توسيع المشغل"
              className="px-2.5 h-7 rounded-full bg-[#7C3AED]/10 dark:bg-[#C026D3]/20 text-[#7C3AED] dark:text-[#E879F9] hover:bg-[#7C3AED]/20 dark:hover:bg-[#C026D3]/30 text-[11px] font-bold flex items-center gap-1 transition-colors active:scale-95 cursor-pointer"
            >
              <ChevronDown className="w-3.5 h-3.5" />
              <span>توسيع</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              title="إنهاء المشاهدة"
              aria-label="إنهاء المشاهدة"
              className="w-7 h-7 rounded-full text-zinc-600 dark:text-zinc-300 hover:text-rose-500 dark:hover:text-rose-400 hover:bg-rose-500/10 flex items-center justify-center transition-colors active:scale-90 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* 16:9 Edge-to-Edge Video Viewport (SINGLE persistent DOM node across Expanded <-> PiP) */}
      <div
        ref={viewportRef}
        className={
          !isFloatingPip && !isGlobalDockedExpanded && isMinimized
            ? 'h-0 overflow-hidden opacity-0 pointer-events-none'
            : 'aspect-video w-full bg-black relative select-none overflow-hidden'
        }
      >
        {/* Underlying Media Engine (overflow-hidden + pointer-events-none blocks YouTube click overlays) */}
        {session.mediaType === 'youtube' ? (
          <div className="w-full h-full overflow-hidden relative">
            <div ref={ytHostRef} className="w-full h-full pointer-events-none select-none" />
          </div>
        ) : (
          <video
            key={session.sessionKey}
            ref={videoRef}
            data-bisho-watch-party-video="true"
            src={session.url}
            playsInline
            preload="metadata"
            onLoadedMetadata={handleDirectLoadedMetadata}
            onPlay={handleDirectPlay}
            onPause={handleDirectPause}
            onWaiting={() => setIsBuffering(true)}
            onPlaying={() => setIsBuffering(false)}
            onSeeked={handleDirectSeeked}
            onTimeUpdate={handleDirectTimeUpdate}
            className="w-full h-full object-contain bg-black pointer-events-none select-none"
          />
        )}

        {/* FLOATING PiP MICRO-INDICATORS & TAP-TO-REVEAL CONTROLS */}
        {isFloatingPip && !ytError && (
          <div className="absolute inset-0 z-20 pointer-events-none">
            {/* Always-Visible Top-Right Live Pill (hidden only while controls overlay reveals Expand button) */}
            {!pipControlsVisible && (
              <div
                dir="ltr"
                className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-full bg-black/65 backdrop-blur-md border border-white/15 flex items-center gap-1 text-[10px] font-bold text-white tabular-nums shadow-sm"
              >
                <span className="relative flex h-1.5 w-1.5 shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-400" />
                </span>
                <span>
                  {liveViewerCount}/{maxViewers}
                </span>
              </div>
            )}

            {/* Subtle Muted Indicator when PiP is muted (e.g. auto-muted inside Bishot) */}
            {!pipControlsVisible && isMuted && (
              <div
                aria-label="الصوت مكتوم"
                className="absolute bottom-2 left-1.5 w-5 h-5 rounded-full bg-black/65 backdrop-blur-md border border-white/15 flex items-center justify-center text-[#F472B6] shadow-sm"
              >
                <VolumeX className="w-3 h-3" />
              </div>
            )}

            {/* Buffering spinner in PiP */}
            {(ytLoading || isBuffering) && !pipControlsVisible && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/25">
                <span className="w-5 h-5 rounded-full border-2 border-[#C026D3] border-t-transparent animate-spin" />
              </div>
            )}

            {/* Tap-to-Reveal Translucent Dark Controls Overlay (auto-hides after 3s) */}
            <div
              className={`absolute inset-0 bg-black/55 backdrop-blur-[2px] transition-opacity duration-200 flex flex-col justify-between p-1.5 ${
                pipControlsVisible
                  ? 'opacity-100 pointer-events-auto'
                  : 'opacity-0 pointer-events-none'
              }`}
            >
              {/* Top Row: Expand/Return (Top-Right in RTL) & Close X (Top-Left in RTL) */}
              <div className="flex items-center justify-between gap-1">
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onExpandFromPip?.();
                  }}
                  title="العودة إلى الغرفة وتوسيع المشغل"
                  aria-label="توسيع والعودة إلى الغرفة"
                  className="w-7 h-7 rounded-full bg-black/60 hover:bg-[#7C3AED]/85 border border-white/15 text-white flex items-center justify-center active:scale-90 transition-all cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onClose();
                  }}
                  title="إغلاق غرفة المشاهدة"
                  aria-label="إغلاق غرفة المشاهدة"
                  className="w-7 h-7 rounded-full bg-black/60 hover:bg-rose-500/85 border border-white/15 text-white flex items-center justify-center active:scale-90 transition-all cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Center: Play/Pause (Host, synced to room) OR Mute/Unmute (Viewer, never desyncs host) */}
              <div className="flex items-center justify-center">
                {isHost ? (
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleTogglePlayPause(e);
                      schedulePipControlsAutoHide();
                    }}
                    aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
                    className="w-9 h-9 rounded-full bg-black/70 hover:bg-[#7C3AED]/80 border border-white/25 text-white flex items-center justify-center shadow-[0_0_14px_rgba(147,51,234,0.45)] active:scale-90 transition-all cursor-pointer"
                  >
                    {isPlaying ? (
                      <Pause className="w-4 h-4 fill-white" />
                    ) : (
                      <Play className="w-4 h-4 fill-white translate-x-[0.5px]" />
                    )}
                  </button>
                ) : (
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleMute(e);
                      schedulePipControlsAutoHide();
                    }}
                    aria-label={isMuted ? 'إلغاء كتم الصوت' : 'كتم الصوت'}
                    className="w-9 h-9 rounded-full bg-black/70 hover:bg-[#7C3AED]/80 border border-white/25 text-white flex items-center justify-center shadow-[0_0_14px_rgba(147,51,234,0.45)] active:scale-90 transition-all cursor-pointer"
                  >
                    {isMuted ? (
                      <VolumeX className="w-4 h-4 text-[#F472B6]" />
                    ) : (
                      <Volume2 className="w-4 h-4" />
                    )}
                  </button>
                )}
              </div>

              {/* Bottom Row: Viewer count (Right) + Quick Mute/Unmute toggle (Left) */}
              <div className="flex items-center justify-between gap-1">
                <span
                  dir="ltr"
                  className="px-1.5 py-0.5 rounded-full bg-black/60 border border-white/10 text-[9.5px] font-bold text-white/90 tabular-nums flex items-center gap-1"
                >
                  <span className="inline-flex rounded-full h-1.5 w-1.5 bg-emerald-400" />
                  {liveViewerCount}/{maxViewers}
                </span>

                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleToggleMute(e);
                    schedulePipControlsAutoHide();
                  }}
                  aria-label={isMuted ? 'تشغيل الصوت' : 'كتم الصوت'}
                  className="w-7 h-7 rounded-full bg-black/60 hover:bg-white/20 border border-white/15 text-white flex items-center justify-center active:scale-90 transition-all cursor-pointer"
                >
                  {isMuted ? (
                    <VolumeX className="w-3.5 h-3.5 text-[#F472B6]" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            {/* Bottom Edge: Ultra-thin 2px BISHO Purple Live Progress Line (Strictly LTR) */}
            <div dir="ltr" className="absolute inset-x-0 bottom-0 h-[2px] bg-white/20 overflow-hidden">
              <div
                style={{ width: `${progressPercent}%` }}
                className="h-full bg-gradient-to-r from-[#7C3AED] via-[#A855F7] to-[#E879F9] transition-[width] duration-200 ease-linear"
              />
            </div>
          </div>
        )}

        {/* Custom вιѕнσ Interactive Glass Overlay (Expanded Cinema Mode Only) */}
        {!isFloatingPip && !ytError && (
          <div
            onClick={handleVideoSurfaceClick}
            className={`absolute inset-0 z-10 flex flex-col justify-between cursor-pointer transition-colors duration-200 ${
              !isPlaying && !ytLoading ? 'bg-black/35' : 'bg-transparent'
            }`}
          >
            {/* Auto-Hiding Top Gradient Overlay (Masks YouTube top chrome) */}
            <div
              dir="rtl"
              onClick={(e) => e.stopPropagation()}
              className={`bg-gradient-to-b from-black/85 via-black/40 to-transparent px-3 pt-2.5 pb-6 flex items-center justify-between gap-2 transition-all duration-200 ${
                showOverlays
                  ? 'opacity-100 translate-y-0 pointer-events-auto'
                  : 'opacity-0 -translate-y-2 pointer-events-none'
              }`}
            >
              {/* Right: Pulsing Emerald Dot + متزامن + Truncated Video Title */}
              <div className="flex items-center gap-2 min-w-0">
                <span className="relative flex h-2 w-2 shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                </span>
                <span className="text-[11.5px] font-bold text-emerald-400 shrink-0 drop-shadow-sm">
                  متزامن
                </span>
                {displayTitle && (
                  <span className="text-[12px] font-semibold text-white/95 truncate drop-shadow-sm">
                    · {displayTitle}
                  </span>
                )}
              </div>

              {/* Left: 3 Minimal Frosted Circular Icon Buttons (Search/Change Video, Minimize, Close) */}
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={onChangeVideo}
                  title="سينما вιѕнσ — اختيار فيديو آخر"
                  aria-label="سينما вιѕнσ — اختيار فيديو آخر"
                  className="w-8 h-8 rounded-full bg-black/45 hover:bg-black/65 backdrop-blur-md border border-white/10 text-white flex items-center justify-center transition-all active:scale-90 cursor-pointer"
                >
                  <Search className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onToggleMinimize}
                  title="تصغير المشغل"
                  aria-label="تصغير المشغل"
                  className="w-8 h-8 rounded-full bg-black/45 hover:bg-black/65 backdrop-blur-md border border-white/10 text-white flex items-center justify-center transition-all active:scale-90 cursor-pointer"
                >
                  <ChevronUp className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  title="إنهاء المشاهدة"
                  aria-label="إنهاء المشاهدة"
                  className="w-8 h-8 rounded-full bg-black/45 hover:bg-rose-500/75 backdrop-blur-md border border-white/10 text-white flex items-center justify-center transition-all active:scale-90 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Center Play/Pause Glass Pill or Buffering Spinner */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              {ytLoading || isBuffering ? (
                <div className="w-11 h-11 rounded-full bg-black/55 backdrop-blur-md border border-white/15 flex items-center justify-center shadow-lg">
                  <span className="w-5 h-5 rounded-full border-2 border-[#C026D3] border-t-transparent animate-spin" />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleTogglePlayPause}
                  aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
                  className={`w-12 h-12 rounded-full bg-black/55 backdrop-blur-md border border-white/20 text-white shadow-[0_0_24px_rgba(192,38,211,0.35)] flex items-center justify-center transition-all duration-200 active:scale-90 cursor-pointer ${
                    controlsVisible || !isPlaying
                      ? 'opacity-100 scale-100 pointer-events-auto'
                      : 'opacity-0 scale-90 pointer-events-none'
                  }`}
                >
                  {isPlaying ? (
                    <Pause className="w-5 h-5 fill-white" />
                  ) : (
                    <Play className="w-5 h-5 fill-white translate-x-[1px]" />
                  )}
                </button>
              )}
            </div>

            {/* Auto-Hiding Bottom Glass Control Bar */}
            <div
              dir="ltr"
              onClick={(e) => e.stopPropagation()}
              className={`bg-gradient-to-t from-black/90 via-black/45 to-transparent p-2.5 pt-6 transition-all duration-200 ${
                showOverlays
                  ? 'opacity-100 translate-y-0 pointer-events-auto'
                  : 'opacity-0 translate-y-2 pointer-events-none'
              }`}
            >
              {/* Custom Violet-to-Fuchsia Interactive Scrubber (Tap & Drag Seek) */}
              <div
                ref={scrubberRef}
                role="slider"
                aria-label="شريط التقدم"
                aria-valuemin={0}
                aria-valuemax={Math.floor(duration)}
                aria-valuenow={Math.floor(displayedTime)}
                onPointerDown={handleScrubberPointerDown}
                onPointerMove={handleScrubberPointerMove}
                onPointerUp={handleScrubberPointerUp}
                onPointerCancel={handleScrubberPointerUp}
                className="group relative w-full py-2 flex items-center cursor-pointer touch-none"
              >
                <div className="relative w-full h-1.5 rounded-full bg-white/20 overflow-visible">
                  {/* Filled Gradient Track */}
                  <div
                    style={{ width: `${progressPercent}%` }}
                    className="h-full rounded-full bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] shadow-[0_0_10px_rgba(244,114,182,0.55)]"
                  />
                  {/* Glowing Scrubber Handle */}
                  <span
                    style={{ left: `${progressPercent}%` }}
                    className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 rounded-full bg-white ring-2 ring-[#C026D3] shadow-[0_0_10px_rgba(192,38,211,0.85)] transition-transform ${
                      isScrubbing
                        ? 'w-3.5 h-3.5 scale-110'
                        : 'w-3 h-3 scale-95 group-hover:scale-110'
                    }`}
                  />
                </div>
              </div>

              {/* Bottom Controls Row: Play/Pause + Tabular Timer (Left) & Mute + Fullscreen (Right) */}
              <div className="flex items-center justify-between gap-2 mt-0.5">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={handleTogglePlayPause}
                    aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
                    className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 backdrop-blur-md text-white flex items-center justify-center transition-all active:scale-90 cursor-pointer shrink-0"
                  >
                    {isPlaying ? (
                      <Pause className="w-3.5 h-3.5 fill-white" />
                    ) : (
                      <Play className="w-3.5 h-3.5 fill-white translate-x-[0.5px]" />
                    )}
                  </button>

                  <span className="text-[11px] font-semibold text-white/90 tabular-nums tracking-tight whitespace-nowrap select-none">
                    {formatPlayerTime(displayedTime)}
                    <span className="text-white/45 mx-1">/</span>
                    <span className="text-white/70">{formatPlayerTime(duration)}</span>
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleToggleMute}
                    aria-label={isMuted ? 'إلغاء كتم الصوت' : 'كتم الصوت'}
                    className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 backdrop-blur-md text-white flex items-center justify-center transition-all active:scale-90 cursor-pointer"
                  >
                    {isMuted ? (
                      <VolumeX className="w-3.5 h-3.5 text-[#F472B6]" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleFullscreen}
                    aria-label={isFullscreen ? 'إنهاء ملء الشاشة' : 'ملء الشاشة'}
                    className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 backdrop-blur-md text-white flex items-center justify-center transition-all active:scale-90 cursor-pointer"
                  >
                    {isFullscreen ? (
                      <Minimize className="w-3.5 h-3.5" />
                    ) : (
                      <Maximize className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Embed Error Fallback Overlay (Includes Close & Minimize access so user is never trapped) */}
        {ytError && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2.5 bg-black/90 px-4 text-center">
            <button
              type="button"
              onClick={onClose}
              aria-label="إنهاء المشاهدة"
              className="absolute top-2.5 left-3 w-8 h-8 rounded-full bg-white/10 hover:bg-rose-500/75 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <p className="text-xs font-semibold text-rose-400">{ytError}</p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onChangeVideo}
                className="px-3.5 py-1.5 rounded-full bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white text-[11.5px] font-bold transition-colors cursor-pointer"
              >
                اختيار فيديو آخر
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/15 text-white text-[11.5px] font-bold transition-colors cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Real-Time Watch Room Presence Strip (Directly below 16:9 viewport when expanded) */}
      {!isFloatingPip && !isMinimized && (() => {
        const otherWatchers = effectiveWatchers.filter((w) => w.userId !== currentUserId);
        const selfWatcher: WatchPresenceUser =
          effectiveWatchers.find((w) => w.userId === currentUserId) || {
            userId: currentUserId || 'self',
            name: currentUserName || 'أنت',
            avatar: currentUserAvatar || '',
            joinedAt: 0,
          };
        const allPresent = [selfWatcher, ...otherWatchers];
        const totalWatchers = allPresent.length;
        const displayedActiveAvatars = allPresent.slice(0, 4);
        const overflowCount = Math.max(0, totalWatchers - displayedActiveAvatars.length);

        return (
          <div
            dir="rtl"
            className="relative w-full h-11 px-3 flex items-center justify-between gap-2 border-t border-white/10 border-b border-zinc-200/80 dark:border-b-white/[0.08] bg-white/95 dark:bg-[#0B0B0F]/95 backdrop-blur-md overflow-visible"
          >
            {/* Right Side: Visual Avatars + Live Status */}
            <div className="flex items-center gap-2 min-w-0 flex-1">
              {otherWatchers.length > 0 ? (
                <>
                  <div className="flex items-center -space-x-2 space-x-reverse shrink-0">
                    {displayedActiveAvatars.map((watcher) => (
                      <PresenceAvatarCircle
                        key={watcher.userId}
                        src={watcher.avatar}
                        name={watcher.name}
                        ringClassName="ring-2 ring-[#C026D3] shadow-[0_0_10px_rgba(192,38,211,0.45)]"
                        showOnlineDot
                      />
                    ))}
                    {overflowCount > 0 && (
                      <span className="w-7 h-7 rounded-full bg-[#7C3AED]/15 dark:bg-white/10 border border-[#C026D3]/40 text-[10.5px] font-bold text-[#9333EA] dark:text-[#E879F9] flex items-center justify-center shrink-0">
                        +{overflowCount}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <span className="relative flex h-2 w-2 shrink-0">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                    </span>
                    <span className="text-[12px] font-bold text-emerald-600 dark:text-emerald-400 min-w-0 flex-1 truncate">
                      {isGroup ? `${totalWatchers} يشاهدون معاً` : 'تشاهدان معاً الآن'}
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center -space-x-2 space-x-reverse shrink-0">
                    <PresenceAvatarCircle
                      src={selfWatcher.avatar}
                      name={selfWatcher.name}
                      ringClassName="ring-2 ring-[#7C3AED] shadow-[0_0_8px_rgba(124,58,237,0.35)]"
                      showOnlineDot
                    />
                    {!isGroup && (
                      <PresenceAvatarCircle
                        src={partnerAvatar}
                        name={partnerName || 'صديقك'}
                        ringClassName="border border-dashed border-zinc-400 dark:border-zinc-500 ring-1 ring-zinc-500/40"
                        dimmed
                      />
                    )}
                  </div>

                  <span className="text-[12px] font-medium text-zinc-500 dark:text-zinc-400 min-w-0 flex-1 truncate">
                    {isGroup
                      ? 'بانتظار انضمام الأصدقاء...'
                      : `بانتظار انضمام ${partnerName || 'صديقك'}...`}
                  </span>
                </>
              )}
            </div>

            {/* Left Side: Modern Amber Level/XP Pill + Smart Action Pill */}
            <div className="flex items-center gap-1.5 shrink-0">
              {(() => {
                const earnedPoints = earnedWatchXp;
                const isReadyToClaim = watchXpProgress >= WATCH_XP_CAP;
                const fillRatio = Math.min(1, Math.max(0, watchXpProgress / WATCH_XP_CAP));
                const fillPct = Math.round(fillRatio * 100);
                const currentLevel = userLevelInfo.level;
                const nextLevel = Math.min(MAX_LEVEL, currentLevel + 1);
                const remainingToNext = userLevelInfo.pointsToNext;
                const levelCfg = userLevelInfo.config || getLevelConfig(currentLevel);
                const nextLevelCfg = userLevelInfo.nextConfig || getLevelConfig(nextLevel);
                const isMaxLevel = userLevelInfo.isMaxLevel || currentLevel >= MAX_LEVEL;

                return (
                  <div ref={xpPillContainerRef} className="relative shrink-0">
                    {/* Floating "+1 XP" Golden Spark Micro-Reward */}
                    {xpSpark && (
                      <span
                        key={xpSpark.key}
                        dir="ltr"
                        className="pointer-events-none absolute -top-4 left-1/2 whitespace-nowrap z-50 text-[11px] font-black tracking-tight text-amber-300 drop-shadow-[0_2px_8px_rgba(245,158,11,0.85)] animate-bisho-xp-float tabular-nums"
                      >
                        +{xpSpark.delta} XP
                      </span>
                    )}

                    {isReadyToClaim ? (
                      <button
                        type="button"
                        disabled={isClaimingWatchXp}
                        onClick={() => {
                          setIsXpPopoverOpen(false);
                          void handleWatchXpPillClick();
                        }}
                        dir="ltr"
                        aria-label="استلام 30 نقطة XP"
                        style={{
                          background: levelCfg.badgeBg,
                          borderColor: levelCfg.borderColor,
                          boxShadow: levelCfg.glowShadow,
                        }}
                        className="relative overflow-hidden h-[30px] px-2 rounded-full border flex items-center gap-1.5 shrink-0 cursor-pointer active:scale-95 transition-all disabled:opacity-70"
                      >
                        <span
                          style={{
                            backgroundColor: 'rgba(10, 10, 13, 0.22)',
                            color: levelCfg.textColor,
                          }}
                          className="px-1.5 py-[2px] rounded-full text-[10px] font-black tracking-tight flex items-center gap-0.5 leading-none shrink-0 tabular-nums"
                        >
                          {isMaxLevel ? (
                            <Crown className="w-2.5 h-2.5 shrink-0" />
                          ) : (
                            <Zap className="w-2.5 h-2.5 fill-current shrink-0" />
                          )}
                          <span>LV {currentLevel}</span>
                        </span>
                        <span
                          dir="rtl"
                          style={{ color: levelCfg.textColor }}
                          className="text-[11px] font-black leading-none whitespace-nowrap"
                        >
                          {isClaimingWatchXp ? '...' : 'استلام +30'}
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setIsXpPopoverOpen((prev) => !prev)}
                        title="مستوى المشاهدة"
                        aria-label={`المستوى ${currentLevel}، ${earnedPoints} من ${WATCH_XP_CAP} نقطة XP`}
                        aria-expanded={isXpPopoverOpen}
                        dir="ltr"
                        style={{
                          background: levelCfg.tintBg,
                          borderColor: xpPulseActive || levelUpShimmerActive ? levelCfg.color : levelCfg.borderColor,
                          boxShadow: xpPulseActive || levelUpShimmerActive ? levelCfg.glowShadow : undefined,
                        }}
                        className="relative h-[30px] px-2 rounded-full border flex items-center gap-2 shrink-0 cursor-pointer active:scale-95 transition-all"
                      >
                        {/* Golden Light-Sweep Shimmer on Level-Up */}
                        {levelUpShimmerActive && (
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 rounded-full overflow-hidden"
                          >
                            <span
                              className="block w-1/2 h-full animate-bisho-gold-shimmer"
                              style={{
                                background:
                                  'linear-gradient(110deg, transparent 15%, rgba(251,191,36,0.55) 46%, rgba(255,255,255,0.72) 52%, rgba(249,115,22,0.45) 60%, transparent 85%)',
                              }}
                            />
                          </span>
                        )}

                        {/* Mini Glowing Level-Colored LV Chip */}
                        <span
                          style={{
                            background: levelCfg.badgeBg,
                            color: levelCfg.textColor,
                            boxShadow: levelCfg.glowShadow,
                          }}
                          className={`relative z-10 px-1.5 py-[2px] rounded-full text-[10px] font-black tracking-tight flex items-center gap-0.5 leading-none shrink-0 tabular-nums ${
                            levelUpShimmerActive ? 'animate-bisho-lv-pop' : ''
                          }`}
                        >
                          {isMaxLevel ? (
                            <Crown className="w-2.5 h-2.5 shrink-0" />
                          ) : (
                            <Zap className="w-2.5 h-2.5 fill-current shrink-0" />
                          )}
                          <span>LV {currentLevel}</span>
                        </span>

                        {/* XP Counter + Integrated Micro Progress Bar */}
                        <span className="relative z-10 flex flex-col justify-center shrink-0">
                          <span className="flex items-baseline leading-none">
                            <span className="text-[11px] font-bold text-[#09090B] dark:text-white leading-none tabular-nums">
                              {earnedPoints}/{WATCH_XP_CAP}
                            </span>
                            <span className="text-[9px] font-semibold text-zinc-600 dark:text-zinc-300 ml-0.5 leading-none">
                              XP
                            </span>
                          </span>
                          <span className="w-[46px] h-[3px] rounded-full bg-zinc-900/15 dark:bg-white/15 overflow-hidden mt-[3px] block">
                            <span
                              className="block h-full rounded-full transition-all duration-500 ease-out"
                              style={{
                                width: `${fillPct}%`,
                                background: `linear-gradient(90deg, ${levelCfg.color}, ${isMaxLevel ? '#F59E0B' : nextLevelCfg.color})`,
                              }}
                            />
                          </span>
                        </span>
                      </button>
                    )}

                    {/* Tap-to-Inspect Level Progress Popover (Arabic RTL) */}
                    {isXpPopoverOpen && (
                      <div
                        dir="rtl"
                        role="dialog"
                        aria-label="تفاصيل مستوى المشاهدة"
                        style={{ borderColor: levelCfg.borderColor }}
                        className="absolute top-[calc(100%+8px)] left-0 z-50 w-[235px] max-w-[calc(100vw-24px)] p-3.5 rounded-2xl bg-[#121118]/95 backdrop-blur-xl border shadow-[0_14px_32px_rgba(0,0,0,0.65)] animate-in fade-in zoom-in-95 duration-150 text-right"
                      >
                        {/* Header */}
                        <div className="flex items-center justify-between gap-2 mb-3">
                          <div className="flex flex-col min-w-0">
                            <span className="text-[13px] font-extrabold text-white tracking-tight">
                              مستوى المشاهدة
                            </span>
                            <span className="text-[11px] font-medium text-white/65 truncate">
                              {levelCfg.titleAr}
                            </span>
                          </div>
                          <span
                            dir="ltr"
                            style={{
                              background: levelCfg.badgeBg,
                              color: levelCfg.textColor,
                              boxShadow: levelCfg.glowShadow,
                            }}
                            className="px-2 py-[3px] rounded-full text-[10.5px] font-black tracking-tight flex items-center gap-0.5 leading-none shrink-0 tabular-nums"
                          >
                            {isMaxLevel ? (
                              <Crown className="w-2.5 h-2.5 shrink-0" />
                            ) : (
                              <Zap className="w-2.5 h-2.5 fill-current shrink-0" />
                            )}
                            <span>LV {currentLevel}</span>
                          </span>
                        </div>

                        {/* Wider Glowing Level-Colored Progress Bar */}
                        <div
                          dir="ltr"
                          className="w-full h-2 rounded-full bg-white/10 overflow-hidden mb-2.5"
                        >
                          <div
                            className="h-full rounded-full transition-all duration-500 ease-out"
                            style={{
                              width: `${Math.max(earnedPoints > 0 ? 5 : 0, fillPct)}%`,
                              background: `linear-gradient(90deg, ${levelCfg.color}, ${isMaxLevel ? '#F59E0B' : nextLevelCfg.color})`,
                              boxShadow: levelCfg.glowShadow,
                            }}
                          />
                        </div>

                        {/* Exact Arabic Stats */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[12px] font-bold text-white tabular-nums">
                              {earnedPoints} / {WATCH_XP_CAP} نقطة XP
                            </span>
                            {otherWatchers.length > 0 && (
                              <span
                                dir="ltr"
                                className="text-[10px] font-black text-amber-300 bg-amber-400/15 border border-amber-400/25 px-1.5 py-0.5 rounded-full leading-none"
                              >
                                2x
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] font-semibold text-zinc-200 tabular-nums">
                            {isMaxLevel
                              ? 'الحد الأقصى للمستويات — LV 24 (مكتمل 100%)'
                              : `متبقي ${remainingToNext.toLocaleString('en-US')} نقطة للمستوى ${nextLevel}`}
                          </p>
                        </div>

                        <div className="h-px w-full bg-white/[0.07] my-2.5" />

                        {/* Concise Tip */}
                        <p className="text-[11px] text-white/55 leading-relaxed">
                          تزداد نقاط المستوى تلقائياً كلما شاهدتم معاً داخل الغرفة.
                        </p>
                      </div>
                    )}
                  </div>
                );
              })()}

              {otherWatchers.length > 0 ? (
                <span className="text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 whitespace-nowrap shrink-0">
                  متصل بالغرفة 🟢
                </span>
              ) : (
                <button
                  type="button"
                  disabled={remindCooldownSec > 0}
                  onClick={onRemind}
                  className="px-2.5 py-1 rounded-full bg-fuchsia-500/[0.12] hover:bg-fuchsia-500/[0.2] border border-fuchsia-500/25 text-[#9333EA] dark:text-[#E879F9] text-[11px] font-bold active:scale-95 transition-all cursor-pointer shrink-0 disabled:opacity-55 disabled:cursor-not-allowed tabular-nums"
                >
                  {remindCooldownSec > 0 ? `تذكير (${remindCooldownSec})` : 'تذكير'}
                </button>
              )}
            </div>
          </div>
        );
      })()}
    </div>
  );
};
