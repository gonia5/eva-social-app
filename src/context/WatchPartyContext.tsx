import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useEva } from './EvaContext';
import { useAppSync } from './AppSyncContext';
import { getSupabaseClient, supabase as defaultSupabase } from '../lib/supabase';
import { getUserDisplayName } from '../lib/usernameUtils';
import { feedVideoCoordinator } from '../lib/feedVideoCoordinator';
import {
  ActiveWatchPartyRoom,
  WATCH_PARTY_MAX_VIEWERS,
  WATCH_PARTY_REMIND_COOLDOWN_SEC,
  WatchPartyMediaType,
  computeSyncedRoomTime,
} from '../services/watchPartyService';
import {
  ParsedWatchMedia,
  WatchPendingInvite,
  WatchPresenceUser,
  WatchSyncCommand,
  parseWatchMediaUrl,
} from '../components/WatchTogetherCinema';

export type WatchPartyViewMode = 'expanded' | 'pip';

export interface WatchPartyPartnerInfo {
  id: string;
  username: string;
  avatar?: string;
  avatar_url?: string;
  isGroup?: boolean;
  type?: string;
  group_name?: string;
  participants?: string[];
  rawUser?: any;
}

export interface ActiveWatchPartySession {
  roomId: string;
  chatId: string;
  isGroup: boolean;
  partnerInfo: WatchPartyPartnerInfo;
  participantIds: string[];
  videoUrl: string;
  mediaType: WatchPartyMediaType;
  videoId?: string;
  videoTitle: string;
  thumbnail?: string;
  channelName?: string;
  isHost: boolean;
  startedById: string;
  startedByName: string;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  isMuted: boolean;
  viewMode: WatchPartyViewMode;
  participantsCount: number;
  maxViewers: number;
  sessionKey: string;
  initialTime: number;
  initialPlaying: boolean;
}

export interface WatchPartyDockRect {
  top: number;
  left: number;
  width: number;
}

export interface WatchPartyLaunchTarget {
  roomId: string;
  chatId: string;
  isGroup: boolean;
  partnerInfo: WatchPartyPartnerInfo;
  participantIds: string[];
}

interface WatchPartyContextValue {
  activeWatchParty: ActiveWatchPartySession | null;
  activeWatchers: WatchPresenceUser[];
  remoteSyncCommand: WatchSyncCommand | null;
  remindCooldownSec: number;
  dockRect: WatchPartyDockRect | null;
  isLaunchSheetOpen: boolean;
  launchTarget: WatchPartyLaunchTarget | null;
  isHostEndConfirmOpen: boolean;
  isAutoMutedForBishot: boolean;
  registerDockElement: (el: HTMLElement | null) => void;
  openLaunchSheetForChat: (target: WatchPartyLaunchTarget) => void;
  closeLaunchSheet: () => void;
  startWatchParty: (parsed: ParsedWatchMedia, target?: WatchPartyLaunchTarget) => void;
  joinWatchParty: (params: {
    roomId: string;
    chatId: string;
    isGroup: boolean;
    partnerInfo: WatchPartyPartnerInfo;
    participantIds: string[];
    invite: WatchPendingInvite;
  }) => void;
  minimizeToPip: () => void;
  expandToRoom: () => void;
  requestCloseWatchParty: () => void;
  confirmEndRoomForEveryone: () => void;
  keepRoomInPip: () => void;
  broadcastSync: (action: 'play' | 'pause' | 'seek', currentTime: number) => void;
  updatePlaybackSnapshot: (currentTime: number, isPlaying: boolean, duration?: number) => void;
  setMutedState: (muted: boolean, source?: 'user' | 'system') => void;
  remindWatchParty: () => void;
}

const WatchPartyContext = createContext<WatchPartyContextValue>({
  activeWatchParty: null,
  activeWatchers: [],
  remoteSyncCommand: null,
  remindCooldownSec: 0,
  dockRect: null,
  isLaunchSheetOpen: false,
  launchTarget: null,
  isHostEndConfirmOpen: false,
  isAutoMutedForBishot: false,
  registerDockElement: () => {},
  openLaunchSheetForChat: () => {},
  closeLaunchSheet: () => {},
  startWatchParty: () => {},
  joinWatchParty: () => {},
  minimizeToPip: () => {},
  expandToRoom: () => {},
  requestCloseWatchParty: () => {},
  confirmEndRoomForEveryone: () => {},
  keepRoomInPip: () => {},
  broadcastSync: () => {},
  updatePlaybackSnapshot: () => {},
  setMutedState: () => {},
  remindWatchParty: () => {},
});

const YT_VIDEO_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;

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

export const WatchPartyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    currentUser,
    activeTab,
    activeChatId,
    activeChatUser,
    viewedProfileId,
    isDevLabOpen,
    openChatWithUser,
    supabaseConfig,
    showToast,
  } = useEva();

  const {
    activeWatchRooms,
    publishWatchRoomState,
    updateWatchRoomPlayback,
    joinWatchRoomPresence,
    leaveWatchRoomPresence,
    sendWatchPartyReminder,
  } = useAppSync();

  const myId = String(currentUser?.id || '').trim();
  const myName =
    (currentUser ? getUserDisplayName(currentUser) : '') ||
    currentUser?.username ||
    'صديقك';
  const myAvatar = String(
    currentUser?.avatar || (currentUser as any)?.avatar_url || ''
  );

  const [activeWatchParty, setActiveWatchParty] = useState<ActiveWatchPartySession | null>(null);
  const [activeWatchers, setActiveWatchers] = useState<WatchPresenceUser[]>([]);
  const [remoteSyncCommand, setRemoteSyncCommand] = useState<WatchSyncCommand | null>(null);
  const [remindCooldownSec, setRemindCooldownSec] = useState<number>(0);
  const [dockRect, setDockRect] = useState<WatchPartyDockRect | null>(null);
  const [isLaunchSheetOpen, setIsLaunchSheetOpen] = useState<boolean>(false);
  const [launchTarget, setLaunchTarget] = useState<WatchPartyLaunchTarget | null>(null);
  const [isHostEndConfirmOpen, setIsHostEndConfirmOpen] = useState<boolean>(false);
  const [isAutoMutedForBishot, setIsAutoMutedForBishot] = useState<boolean>(false);

  const activePartyRef = useRef<ActiveWatchPartySession | null>(null);
  const activeWatchersRef = useRef<WatchPresenceUser[]>([]);
  const activeWatchRoomsRef = useRef(activeWatchRooms);
  const channelRef = useRef<any>(null);
  const channelRoomIdRef = useRef<string>('');
  const channelSubscribedRef = useRef<boolean>(false);
  const isTrackedRef = useRef<boolean>(false);
  const presentOtherIdsRef = useRef<Set<string>>(new Set());
  const syncSeqRef = useRef<number>(0);
  const lastGlobalSeekSyncRef = useRef<number>(0);
  const localPlaybackSnapshotRef = useRef<{ currentTime: number; isPlaying: boolean; duration: number }>({
    currentTime: 0,
    isPlaying: false,
    duration: 0,
  });
  const dockElRef = useRef<HTMLElement | null>(null);
  const dockResizeObserverRef = useRef<ResizeObserver | null>(null);
  const expandingGuardTimerRef = useRef<number | null>(null);
  const expandingGuardRef = useRef<boolean>(false);
  const autoMutedForBishotRef = useRef<boolean>(false);
  const showToastRef = useRef(showToast);
  const openChatWithUserRef = useRef(openChatWithUser);
  const currentUserMetaRef = useRef({ userId: myId, name: myName, avatar: myAvatar });

  useEffect(() => {
    activePartyRef.current = activeWatchParty;
  }, [activeWatchParty]);

  useEffect(() => {
    activeWatchersRef.current = activeWatchers;
  }, [activeWatchers]);

  useEffect(() => {
    activeWatchRoomsRef.current = activeWatchRooms;
  }, [activeWatchRooms]);

  useEffect(() => {
    showToastRef.current = showToast;
  }, [showToast]);

  useEffect(() => {
    openChatWithUserRef.current = openChatWithUser;
  }, [openChatWithUser]);

  useEffect(() => {
    currentUserMetaRef.current = { userId: myId, name: myName, avatar: myAvatar };
  }, [myId, myName, myAvatar]);

  // Measure dock slot cleanly whenever DirectChatView mounts or resizes
  const measureDockRect = useCallback(() => {
    const el = dockElRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    setDockRect((prev) => {
      if (
        prev &&
        Math.abs(prev.top - rect.top) < 0.5 &&
        Math.abs(prev.left - rect.left) < 0.5 &&
        Math.abs(prev.width - rect.width) < 0.5
      ) {
        return prev;
      }
      return { top: rect.top, left: rect.left, width: rect.width };
    });
  }, []);

  const registerDockElement = useCallback(
    (el: HTMLElement | null) => {
      if (dockResizeObserverRef.current) {
        dockResizeObserverRef.current.disconnect();
        dockResizeObserverRef.current = null;
      }
      dockElRef.current = el;
      if (!el) return;
      measureDockRect();
      if (typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(() => measureDockRect());
        ro.observe(el);
        dockResizeObserverRef.current = ro;
      }
    },
    [measureDockRect]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => measureDockRect();
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      if (dockResizeObserverRef.current) {
        dockResizeObserverRef.current.disconnect();
        dockResizeObserverRef.current = null;
      }
      if (expandingGuardTimerRef.current !== null) {
        window.clearTimeout(expandingGuardTimerRef.current);
      }
    };
  }, [measureDockRect]);

  // Host remind cooldown timer (15s -> 0)
  useEffect(() => {
    if (remindCooldownSec <= 0) return;
    const timer = window.setTimeout(() => {
      setRemindCooldownSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [remindCooldownSec]);

  const sendRoomBroadcast = useCallback((event: string, payload: Record<string, any>) => {
    const chan = channelRef.current;
    if (!chan) return;
    try {
      void chan.send({
        type: 'broadcast',
        event,
        payload,
      });
    } catch (err) {
      console.warn('[WatchPartyContext] Broadcast send failed:', err);
    }
  }, []);

  const trackRoomPresence = useCallback((chan?: any) => {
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
    } catch {}
  }, []);

  const untrackRoomPresence = useCallback((chan?: any) => {
    const target = chan || channelRef.current;
    if (!target || !isTrackedRef.current) return;
    isTrackedRef.current = false;
    try {
      void target.untrack();
    } catch {}
  }, []);

  const clearLocalSessionState = useCallback(() => {
    untrackRoomPresence();
    setActiveWatchParty(null);
    setActiveWatchers([]);
    setRemoteSyncCommand(null);
    setRemindCooldownSec(0);
    setIsHostEndConfirmOpen(false);
    setIsAutoMutedForBishot(false);
    autoMutedForBishotRef.current = false;
    presentOtherIdsRef.current.clear();
    localPlaybackSnapshotRef.current = { currentTime: 0, isPlaying: false, duration: 0 };
  }, [untrackRoomPresence]);

  // Clear Watch Party completely on logout
  useEffect(() => {
    if (!myId && activePartyRef.current) {
      const oldRoomId = activePartyRef.current.roomId;
      const wasHost = activePartyRef.current.isHost;
      clearLocalSessionState();
      if (oldRoomId) {
        void leaveWatchRoomPresence(oldRoomId, { closeRoom: wasHost });
      }
    }
  }, [myId, clearLocalSessionState, leaveWatchRoomPresence]);

  // Keep global Watch Party room Realtime channel alive across ALL navigation!
  const activeRoomId = activeWatchParty?.roomId || '';

  useEffect(() => {
    if (!activeRoomId || !myId) {
      channelRoomIdRef.current = '';
      channelSubscribedRef.current = false;
      isTrackedRef.current = false;
      return;
    }

    const supabase = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (!supabase) return;

    channelSubscribedRef.current = false;
    isTrackedRef.current = false;
    presentOtherIdsRef.current.clear();
    channelRoomIdRef.current = activeRoomId;

    const channelName = `bisho-watch-${activeRoomId}`;
    const channel = supabase
      .channel(channelName, {
        config: {
          broadcast: { self: false },
          presence: { key: myId },
        },
      })
      .on('presence', { event: 'sync' }, () => {
        try {
          const state = channel.presenceState?.() || {};
          const watchers = extractWatchersFromPresenceState(state, myId);
          setActiveWatchers(watchers);
          setActiveWatchParty((prev) => {
            if (!prev || prev.roomId !== activeRoomId) return prev;
            const nextCount = Math.max(1, watchers.length);
            return prev.participantsCount === nextCount
              ? prev
              : { ...prev, participantsCount: nextCount };
          });
        } catch {}
      })
      .on('presence', { event: 'join' }, ({ key, newPresences }: any) => {
        try {
          const state = channel.presenceState?.() || {};
          const watchers = extractWatchersFromPresenceState(state, myId);
          setActiveWatchers(watchers);
          setActiveWatchParty((prev) => {
            if (!prev || prev.roomId !== activeRoomId) return prev;
            return { ...prev, participantsCount: Math.max(1, watchers.length) };
          });

          const list = Array.isArray(newPresences) ? newPresences : [];
          for (const entry of list) {
            const uid = String(entry?.userId || key || '').trim();
            if (!uid || uid === myId) continue;
            const alreadyPresent = presentOtherIdsRef.current.has(uid);
            presentOtherIdsRef.current.add(uid);
            if (!alreadyPresent && activePartyRef.current) {
              const name = String(entry?.name || 'صديقك').trim() || 'صديقك';
              showToastRef.current?.(`انضم ${name} إلى السينما ✨`, undefined, 'success');
            }
          }
        } catch {}
      })
      .on('presence', { event: 'leave' }, ({ key, leftPresences }: any) => {
        try {
          const state = channel.presenceState?.() || {};
          const remaining = extractWatchersFromPresenceState(state, myId);
          setActiveWatchers(remaining);
          setActiveWatchParty((prev) => {
            if (!prev || prev.roomId !== activeRoomId) return prev;
            return { ...prev, participantsCount: Math.max(1, remaining.length) };
          });
          const remainingIds = new Set(remaining.map((w) => w.userId));

          const list = Array.isArray(leftPresences) ? leftPresences : [];
          for (const entry of list) {
            const uid = String(entry?.userId || key || '').trim();
            if (!uid || uid === myId) continue;
            if (remainingIds.has(uid)) continue;
            const wasPresent = presentOtherIdsRef.current.has(uid);
            presentOtherIdsRef.current.delete(uid);
            if (wasPresent && activePartyRef.current) {
              const name = String(entry?.name || 'صديقك').trim() || 'صديقك';
              showToastRef.current?.(`غادر ${name} غرفة المشاهدة`, undefined, 'info');
            }
          }
        } catch {}
      })
      .on('broadcast', { event: 'watch_start' }, ({ payload }: any) => {
        if (!payload || String(payload.senderId || '') === myId) return;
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
        const elapsed = isPlaying ? Math.min(3, Math.max(0, (Date.now() - sentAt) / 1000)) : 0;

        setActiveWatchParty((prev) => {
          if (!prev || prev.roomId !== activeRoomId) return prev;
          // Ignore duplicate remind broadcasts for the exact same video already playing
          if (prev.videoUrl === parsed.url) {
            return prev;
          }
          showToastRef.current?.(
            title ? `قام ${senderName} بتشغيل: ${title}` : `قام ${senderName} بتغيير الفيديو`,
            undefined,
            'info'
          );
          return {
            ...prev,
            videoUrl: parsed.url,
            mediaType: parsed.mediaType,
            videoId: parsed.videoId,
            videoTitle: title,
            thumbnail,
            channelName: channelNameText,
            startedById: senderId,
            startedByName: senderName,
            isHost: senderId === myId,
            initialTime: currentTime + elapsed,
            initialPlaying: isPlaying,
            currentTime: currentTime + elapsed,
            isPlaying,
            sessionKey: `${parsed.url}_${Date.now()}`,
          };
        });
      })
      .on('broadcast', { event: 'watch_sync' }, ({ payload }: any) => {
        if (!payload || String(payload.senderId || '') === myId) return;
        const action = payload.action as 'play' | 'pause' | 'seek';
        if (action !== 'play' && action !== 'pause' && action !== 'seek') return;

        const currentTime = Math.max(0, Number(payload.currentTime) || 0);
        const sentAt = Number(payload.sentAt) || Date.now();
        const senderId = String(payload.senderId || '');

        if (activePartyRef.current?.roomId === activeRoomId) {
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
        if (!payload || String(payload.senderId || '') === myId) return;
        if (!activePartyRef.current || activePartyRef.current.roomId !== activeRoomId) return;
        const snap = localPlaybackSnapshotRef.current;
        sendRoomBroadcast('watch_sync', {
          action: snap.isPlaying ? 'play' : 'pause',
          currentTime: snap.currentTime,
          senderId: myId,
          sentAt: Date.now(),
        });
      })
      .on('broadcast', { event: 'watch_end' }, ({ payload }: any) => {
        if (!payload || String(payload.senderId || '') === myId) return;
        const senderId = String(payload.senderId || '');
        const current = activePartyRef.current;
        if (current && current.roomId === activeRoomId && String(current.startedById) === senderId) {
          clearLocalSessionState();
          void leaveWatchRoomPresence(activeRoomId, { closeRoom: false });
          showToastRef.current?.('تم إنهاء غرفة المشاهدة', undefined, 'info');
        }
      })
      .subscribe((status: string) => {
        if (status === 'SUBSCRIBED') {
          channelSubscribedRef.current = true;
          if (activePartyRef.current?.roomId === activeRoomId) {
            trackRoomPresence(channel);
            // If joined as viewer, immediately ask host for pinpoint live timestamp
            if (!activePartyRef.current.isHost) {
              sendRoomBroadcast('watch_state_req', {
                senderId: myId,
                sentAt: Date.now(),
              });
            }
          }
        } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          channelSubscribedRef.current = false;
        }
      });

    channelRef.current = channel;

    return () => {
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
    activeRoomId,
    myId,
    supabaseConfig,
    sendRoomBroadcast,
    trackRoomPresence,
    clearLocalSessionState,
    leaveWatchRoomPresence,
  ]);

  // Listen to global host-room-closed events (e.g., host confirmed ending room from anywhere in the app)
  useEffect(() => {
    const handleRoomClosed = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      const closedRoomId = String(detail?.roomId || '').trim();
      const current = activePartyRef.current;
      if (!closedRoomId || !current || current.roomId !== closedRoomId) return;
      if (detail?.closedByHost && !current.isHost) {
        clearLocalSessionState();
        void leaveWatchRoomPresence(closedRoomId, { closeRoom: false });
        showToastRef.current?.('تم إنهاء غرفة المشاهدة', undefined, 'info');
      }
    };
    window.addEventListener('bisho_watch_room_closed', handleRoomClosed as EventListener);
    return () => {
      window.removeEventListener('bisho_watch_room_closed', handleRoomClosed as EventListener);
    };
  }, [clearLocalSessionState, leaveWatchRoomPresence]);

  // Keep participant count synced with global AppSyncContext room state as well
  useEffect(() => {
    if (!activeWatchParty) return;
    const globalRoom = activeWatchRooms[activeWatchParty.roomId];
    if (!globalRoom) return;
    const mergedCount = Math.max(
      1,
      activeWatchers.length,
      globalRoom.viewerCount || 1
    );
    if (mergedCount !== activeWatchParty.participantsCount) {
      setActiveWatchParty((prev) =>
        prev && prev.roomId === activeWatchParty.roomId
          ? { ...prev, participantsCount: mergedCount }
          : prev
      );
    }
  }, [activeWatchRooms, activeWatchers.length, activeWatchParty]);

  // Auto-minimize to PiP whenever user leaves the Watch Party's chat screen!
  const openChatKey = String(activeChatId || activeChatUser?.id || '').trim();
  const isChatOverlayVisible =
    Boolean(activeChatId || activeChatUser) && !viewedProfileId && !isDevLabOpen;

  useEffect(() => {
    if (!activeWatchParty) return;
    const isViewingPartyChat =
      isChatOverlayVisible && openChatKey === String(activeWatchParty.chatId);

    if (isViewingPartyChat && expandingGuardRef.current) {
      expandingGuardRef.current = false;
      if (expandingGuardTimerRef.current !== null) {
        window.clearTimeout(expandingGuardTimerRef.current);
        expandingGuardTimerRef.current = null;
      }
    }

    if (
      activeWatchParty.viewMode === 'expanded' &&
      !isViewingPartyChat &&
      !expandingGuardRef.current
    ) {
      setActiveWatchParty((prev) =>
        prev && prev.viewMode === 'expanded' ? { ...prev, viewMode: 'pip' } : prev
      );
    }
  }, [activeWatchParty, isChatOverlayVisible, openChatKey, activeTab]);

  // Smart Audio Priority 1: Keep Home Feed auto-playing videos muted while Watch Party has active audio
  const watchPartyHasLiveAudio = Boolean(activeWatchParty && !activeWatchParty.isMuted);
  useEffect(() => {
    feedVideoCoordinator.setWatchPartyAudioActive(watchPartyHasLiveAudio);
    return () => {
      if (watchPartyHasLiveAudio) {
        feedVideoCoordinator.setWatchPartyAudioActive(false);
      }
    };
  }, [watchPartyHasLiveAudio]);

  // Smart Audio Priority 2: Auto-mute PiP when entering full-screen Bishot tab, restore on exit
  const isBishotActive =
    activeTab === 'reels' && !viewedProfileId && !activeChatId && !activeChatUser && !isDevLabOpen;

  useEffect(() => {
    if (!activeWatchParty) {
      autoMutedForBishotRef.current = false;
      setIsAutoMutedForBishot(false);
      return;
    }

    if (isBishotActive) {
      if (!activeWatchParty.isMuted) {
        autoMutedForBishotRef.current = true;
        setIsAutoMutedForBishot(true);
        setActiveWatchParty((prev) => (prev ? { ...prev, isMuted: true } : prev));
      }
    } else if (autoMutedForBishotRef.current) {
      autoMutedForBishotRef.current = false;
      setIsAutoMutedForBishot(false);
      setActiveWatchParty((prev) => (prev ? { ...prev, isMuted: false } : prev));
    }
  }, [isBishotActive, activeWatchParty?.roomId]);

  const buildActiveRoomPayload = useCallback(
    (party: ActiveWatchPartySession, overrideTime?: number, overridePlaying?: boolean): ActiveWatchPartyRoom => {
      const existing = activeWatchRoomsRef.current[party.roomId];
      const viewerIds = Array.from(
        new Set(
          [
            ...(existing?.viewerIds || []),
            myId,
            ...activeWatchersRef.current.map((w) => w.userId),
          ].filter(Boolean)
        )
      );
      return {
        roomId: party.roomId,
        chatId: party.chatId || party.roomId,
        isGroup: party.isGroup,
        hostId: party.startedById || myId,
        hostName: party.startedByName || myName,
        hostAvatar: party.isHost ? myAvatar : existing?.hostAvatar || '',
        participantIds: Array.from(new Set([myId, ...(party.participantIds || [])].filter(Boolean))),
        url: party.videoUrl,
        mediaType: party.mediaType,
        videoId: party.videoId,
        title: party.videoTitle,
        thumbnail: party.thumbnail,
        channelName: party.channelName,
        currentTime: Math.max(0, Number(overrideTime ?? party.currentTime) || 0),
        isPlaying: Boolean(overridePlaying ?? party.isPlaying),
        updatedAt: Date.now(),
        viewerIds,
        viewerCount: Math.max(1, viewerIds.length),
        maxViewers: party.maxViewers || WATCH_PARTY_MAX_VIEWERS,
      };
    },
    [myAvatar, myId, myName]
  );

  const openLaunchSheetForChat = useCallback((target: WatchPartyLaunchTarget) => {
    setLaunchTarget(target);
    setIsLaunchSheetOpen(true);
  }, []);

  const closeLaunchSheet = useCallback(() => {
    setIsLaunchSheetOpen(false);
  }, []);

  const startWatchParty = useCallback(
    (parsed: ParsedWatchMedia, explicitTarget?: WatchPartyLaunchTarget) => {
      const target =
        explicitTarget ||
        launchTarget ||
        (activePartyRef.current
          ? {
              roomId: activePartyRef.current.roomId,
              chatId: activePartyRef.current.chatId,
              isGroup: activePartyRef.current.isGroup,
              partnerInfo: activePartyRef.current.partnerInfo,
              participantIds: activePartyRef.current.participantIds,
            }
          : null);

      if (!target || !target.roomId || !myId) return;

      // If switching from another room cleanly, leave/close the previous room first
      const prevParty = activePartyRef.current;
      if (prevParty && prevParty.roomId !== target.roomId) {
        if (prevParty.isHost) {
          sendRoomBroadcast('watch_end', { senderId: myId, senderName: myName });
        }
        void leaveWatchRoomPresence(prevParty.roomId, { closeRoom: prevParty.isHost });
      }

      const nextParty: ActiveWatchPartySession = {
        roomId: target.roomId,
        chatId: target.chatId,
        isGroup: target.isGroup,
        partnerInfo: target.partnerInfo,
        participantIds: Array.from(new Set([myId, ...(target.participantIds || [])].filter(Boolean))),
        videoUrl: parsed.url,
        mediaType: parsed.mediaType,
        videoId: parsed.videoId,
        videoTitle: parsed.title || '',
        thumbnail: parsed.thumbnail || '',
        channelName: parsed.channelName || '',
        isHost: true,
        startedById: myId,
        startedByName: myName,
        isPlaying: true,
        currentTime: 0,
        duration: 0,
        isMuted: false,
        viewMode: 'expanded',
        participantsCount: prevParty?.roomId === target.roomId ? Math.max(1, prevParty.participantsCount) : 1,
        maxViewers: WATCH_PARTY_MAX_VIEWERS,
        sessionKey: `${parsed.url}_${Date.now()}`,
        initialTime: 0,
        initialPlaying: true,
      };

      autoMutedForBishotRef.current = false;
      setIsAutoMutedForBishot(false);
      setIsLaunchSheetOpen(false);
      setIsHostEndConfirmOpen(false);
      setActiveWatchParty(nextParty);
      localPlaybackSnapshotRef.current = { currentTime: 0, isPlaying: true, duration: 0 };

      // If same room channel is already subscribed, broadcast switch immediately
      if (channelRoomIdRef.current === target.roomId && channelRef.current) {
        sendRoomBroadcast('watch_start', {
          url: parsed.url,
          mediaType: parsed.mediaType,
          videoId: parsed.videoId || '',
          title: parsed.title || '',
          thumbnail: parsed.thumbnail || '',
          channelName: parsed.channelName || '',
          senderId: myId,
          senderName: myName,
          currentTime: 0,
          isPlaying: true,
          sentAt: Date.now(),
        });
      }

      const roomPayload = buildActiveRoomPayload(nextParty, 0, true);
      void publishWatchRoomState(roomPayload);
    },
    [
      buildActiveRoomPayload,
      launchTarget,
      leaveWatchRoomPresence,
      myId,
      myName,
      publishWatchRoomState,
      sendRoomBroadcast,
    ]
  );

  const joinWatchParty = useCallback(
    ({
      roomId,
      chatId,
      isGroup,
      partnerInfo,
      participantIds,
      invite,
    }: {
      roomId: string;
      chatId: string;
      isGroup: boolean;
      partnerInfo: WatchPartyPartnerInfo;
      participantIds: string[];
      invite: WatchPendingInvite;
    }) => {
      if (!roomId || !myId || !invite) return;

      // Leave previous room cleanly if joining a different Watch Party
      const prevParty = activePartyRef.current;
      if (prevParty && prevParty.roomId !== roomId) {
        if (prevParty.isHost) {
          sendRoomBroadcast('watch_end', { senderId: myId, senderName: myName });
        }
        void leaveWatchRoomPresence(prevParty.roomId, { closeRoom: prevParty.isHost });
      }

      const syncedTime = computeSyncedRoomTime({
        currentTime: invite.currentTime,
        isPlaying: invite.isPlaying,
        updatedAt: invite.sentAt,
      });

      const isHost = String(invite.senderId) === myId;
      const existingGlobal = activeWatchRoomsRef.current[roomId];

      const nextParty: ActiveWatchPartySession = {
        roomId,
        chatId,
        isGroup,
        partnerInfo,
        participantIds: Array.from(new Set([myId, ...(participantIds || [])].filter(Boolean))),
        videoUrl: invite.url,
        mediaType: invite.mediaType,
        videoId: invite.videoId,
        videoTitle: invite.title || '',
        thumbnail: invite.thumbnail || '',
        channelName: invite.channelName || '',
        isHost,
        startedById: invite.senderId,
        startedByName: invite.senderName,
        isPlaying: invite.isPlaying,
        currentTime: syncedTime,
        duration: 0,
        isMuted: false,
        viewMode: 'expanded',
        participantsCount: Math.max(
          1,
          invite.viewerCount || existingGlobal?.viewerCount || 1
        ),
        maxViewers: invite.maxViewers || existingGlobal?.maxViewers || WATCH_PARTY_MAX_VIEWERS,
        sessionKey: `${invite.url}_${Date.now()}`,
        initialTime: syncedTime,
        initialPlaying: invite.isPlaying,
      };

      autoMutedForBishotRef.current = false;
      setIsAutoMutedForBishot(false);
      setIsHostEndConfirmOpen(false);
      setActiveWatchParty(nextParty);
      localPlaybackSnapshotRef.current = {
        currentTime: syncedTime,
        isPlaying: invite.isPlaying,
        duration: 0,
      };

      const roomToTrack = existingGlobal || buildActiveRoomPayload(nextParty, syncedTime, invite.isPlaying);
      joinWatchRoomPresence(roomToTrack);
    },
    [
      buildActiveRoomPayload,
      joinWatchRoomPresence,
      leaveWatchRoomPresence,
      myId,
      myName,
      sendRoomBroadcast,
    ]
  );

  const minimizeToPip = useCallback(() => {
    setActiveWatchParty((prev) => (prev ? { ...prev, viewMode: 'pip' } : prev));
  }, []);

  const expandToRoom = useCallback(() => {
    const current = activePartyRef.current;
    if (!current) return;

    expandingGuardRef.current = true;
    if (expandingGuardTimerRef.current !== null) {
      window.clearTimeout(expandingGuardTimerRef.current);
    }
    expandingGuardTimerRef.current = window.setTimeout(() => {
      expandingGuardRef.current = false;
      expandingGuardTimerRef.current = null;
    }, 650);

    setActiveWatchParty((prev) => (prev ? { ...prev, viewMode: 'expanded' } : prev));

    const currentlyViewingSame =
      Boolean(activeChatId || activeChatUser) &&
      !viewedProfileId &&
      String(activeChatId || activeChatUser?.id || '') === String(current.chatId);

    if (!currentlyViewingSame) {
      const targetUser = current.partnerInfo.rawUser || {
        id: current.chatId,
        username: current.partnerInfo.group_name || current.partnerInfo.username || 'محادثة',
        avatar: current.partnerInfo.avatar || current.partnerInfo.avatar_url || '',
        avatar_url: current.partnerInfo.avatar_url || current.partnerInfo.avatar || '',
        isGroup: current.isGroup,
        type: current.isGroup ? 'group' : undefined,
        group_name: current.partnerInfo.group_name,
        participants: current.partnerInfo.participants || current.participantIds,
      };
      openChatWithUserRef.current?.(targetUser as any);
    }
  }, [activeChatId, activeChatUser, viewedProfileId]);

  const confirmEndRoomForEveryone = useCallback(() => {
    const current = activePartyRef.current;
    if (!current) {
      setIsHostEndConfirmOpen(false);
      return;
    }
    sendRoomBroadcast('watch_end', {
      senderId: myId,
      senderName: myName,
    });
    const targetRoomId = current.roomId;
    clearLocalSessionState();
    void leaveWatchRoomPresence(targetRoomId, { closeRoom: true });
  }, [clearLocalSessionState, leaveWatchRoomPresence, myId, myName, sendRoomBroadcast]);

  const keepRoomInPip = useCallback(() => {
    setIsHostEndConfirmOpen(false);
    setActiveWatchParty((prev) => (prev ? { ...prev, viewMode: 'pip' } : prev));
  }, []);

  const requestCloseWatchParty = useCallback(() => {
    const current = activePartyRef.current;
    if (!current) return;

    if (current.isHost) {
      setIsHostEndConfirmOpen(true);
      return;
    }

    // Viewer: immediately leave room and close player without terminating host's room
    const targetRoomId = current.roomId;
    clearLocalSessionState();
    void leaveWatchRoomPresence(targetRoomId, { closeRoom: false });
  }, [clearLocalSessionState, leaveWatchRoomPresence]);

  const broadcastSync = useCallback(
    (action: 'play' | 'pause' | 'seek', currentTime: number) => {
      const current = activePartyRef.current;
      if (!current) return;
      const safeTime = Math.max(0, Number(currentTime) || 0);
      const nextIsPlaying =
        action === 'play'
          ? true
          : action === 'pause'
          ? false
          : localPlaybackSnapshotRef.current.isPlaying;

      localPlaybackSnapshotRef.current = {
        ...localPlaybackSnapshotRef.current,
        currentTime: safeTime,
        isPlaying: nextIsPlaying,
      };

      setActiveWatchParty((prev) =>
        prev
          ? {
              ...prev,
              currentTime: safeTime,
              isPlaying: nextIsPlaying,
            }
          : prev
      );

      sendRoomBroadcast('watch_sync', {
        action,
        currentTime: safeTime,
        senderId: myId,
        sentAt: Date.now(),
      });

      const now = Date.now();
      if (action !== 'seek' || now - lastGlobalSeekSyncRef.current > 800) {
        lastGlobalSeekSyncRef.current = now;
        void updateWatchRoomPlayback(current.roomId, safeTime, nextIsPlaying);
      }
    },
    [myId, sendRoomBroadcast, updateWatchRoomPlayback]
  );

  const updatePlaybackSnapshot = useCallback(
    (currentTime: number, isPlaying: boolean, duration?: number) => {
      const safeTime = Math.max(0, Number(currentTime) || 0);
      const safeDur =
        typeof duration === 'number' && Number.isFinite(duration) && duration > 0
          ? duration
          : localPlaybackSnapshotRef.current.duration;
      localPlaybackSnapshotRef.current = {
        currentTime: safeTime,
        isPlaying,
        duration: safeDur,
      };
      setActiveWatchParty((prev) => {
        if (!prev) return prev;
        if (
          prev.isPlaying === isPlaying &&
          Math.abs(prev.currentTime - safeTime) < 0.45 &&
          prev.duration === safeDur
        ) {
          return prev;
        }
        return {
          ...prev,
          currentTime: safeTime,
          isPlaying,
          duration: safeDur,
        };
      });
    },
    []
  );

  const setMutedState = useCallback((muted: boolean, source: 'user' | 'system' = 'user') => {
    if (source === 'user') {
      autoMutedForBishotRef.current = false;
      setIsAutoMutedForBishot(false);
    }
    setActiveWatchParty((prev) =>
      prev && prev.isMuted !== muted ? { ...prev, isMuted: muted } : prev
    );
  }, []);

  const remindWatchParty = useCallback(() => {
    const current = activePartyRef.current;
    if (!current || remindCooldownSec > 0) return;
    setRemindCooldownSec(WATCH_PARTY_REMIND_COOLDOWN_SEC);
    const snap = localPlaybackSnapshotRef.current;

    sendRoomBroadcast('watch_start', {
      url: current.videoUrl,
      mediaType: current.mediaType,
      videoId: current.videoId || '',
      title: current.videoTitle || '',
      thumbnail: current.thumbnail || '',
      channelName: current.channelName || '',
      senderId: myId,
      senderName: myName,
      currentTime: snap.currentTime,
      isPlaying: snap.isPlaying,
      sentAt: Date.now(),
    });

    const roomPayload = buildActiveRoomPayload(current, snap.currentTime, snap.isPlaying);
    void sendWatchPartyReminder(roomPayload);
    showToastRef.current?.('تم إرسال دعوة الانضمام', undefined, 'success');
  }, [
    buildActiveRoomPayload,
    myId,
    myName,
    remindCooldownSec,
    sendRoomBroadcast,
    sendWatchPartyReminder,
  ]);

  const value = useMemo<WatchPartyContextValue>(
    () => ({
      activeWatchParty,
      activeWatchers,
      remoteSyncCommand,
      remindCooldownSec,
      dockRect,
      isLaunchSheetOpen,
      launchTarget,
      isHostEndConfirmOpen,
      isAutoMutedForBishot,
      registerDockElement,
      openLaunchSheetForChat,
      closeLaunchSheet,
      startWatchParty,
      joinWatchParty,
      minimizeToPip,
      expandToRoom,
      requestCloseWatchParty,
      confirmEndRoomForEveryone,
      keepRoomInPip,
      broadcastSync,
      updatePlaybackSnapshot,
      setMutedState,
      remindWatchParty,
    }),
    [
      activeWatchParty,
      activeWatchers,
      remoteSyncCommand,
      remindCooldownSec,
      dockRect,
      isLaunchSheetOpen,
      launchTarget,
      isHostEndConfirmOpen,
      isAutoMutedForBishot,
      registerDockElement,
      openLaunchSheetForChat,
      closeLaunchSheet,
      startWatchParty,
      joinWatchParty,
      minimizeToPip,
      expandToRoom,
      requestCloseWatchParty,
      confirmEndRoomForEveryone,
      keepRoomInPip,
      broadcastSync,
      updatePlaybackSnapshot,
      setMutedState,
      remindWatchParty,
    ]
  );

  return <WatchPartyContext.Provider value={value}>{children}</WatchPartyContext.Provider>;
};

export const useWatchParty = () => useContext(WatchPartyContext);
