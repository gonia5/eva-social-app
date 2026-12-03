import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { useEva } from './EvaContext';
import { getSupabaseClient, supabase as defaultSupabase, isValidUuid, saveStoredSessionUser } from '../lib/supabase';
import { getLevelInfo } from '../lib/feedAlgorithm';
import { isAccountSuspended } from '../lib/security';
import { setCachedProfile, seedProfilesCache, clearProfileCache } from '../lib/profileCache';
import { loadSavedGroupChats, replaceSavedGroupChats, groupRecordToChatEntity } from '../components/CreateGroupModal';
import { logAppOperationError } from '../lib/devQaSandbox';
import {
  isAppOffline,
  markNetworkFailure,
  markNetworkSuccess,
  shouldSkipNetworkRequest,
} from '../lib/supabaseResilience';
import {
  ActiveWatchPartyRoom,
  WATCH_PARTY_GLOBAL_CHANNEL,
  WATCH_PARTY_MAX_VIEWERS,
  WatchPartyRemindPayload,
  closeWatchPartyRoomDb,
  fetchActiveWatchPartiesFromDb,
  isWatchPartiesTableSupported,
  isWatchRoomRelevantToUser,
  normalizeWatchPartyRow,
  requestAutoJoinWatchPartyForChat,
  updateWatchPartyPlaybackDb,
  upsertWatchPartyRoomDb,
} from '../services/watchPartyService';

export interface TypingUserEntry {
  userId: string;
  userName: string;
  userAvatar: string;
  isGroup: boolean;
  updatedAt: number;
}

export type TypingUsersByChatMap = Record<string, TypingUserEntry[]>;

export interface BroadcastTypingParams {
  conversationId: string;
  isTyping: boolean;
  isGroup: boolean;
}

export function buildTypingConversationId(
  myId: string,
  targetId: string,
  isGroup: boolean
): string {
  const cleanTarget = String(targetId || '').trim();
  if (!cleanTarget) return '';
  if (isGroup) return cleanTarget;
  const cleanMe = String(myId || '').trim();
  if (!cleanMe) return cleanTarget;
  return [cleanMe, cleanTarget].sort().join('_');
}

const TYPING_AUTO_EXPIRY_MS = 3500;

interface AppSyncContextType {
  isRealtimeConnected: boolean;
  unreadNotificationsCount: number;
  lastNotificationEventAt: number;
  resetUnreadNotifications: () => void;
  syncCurrentUserProfileNow: () => Promise<void>;
  typingUsersByChat: TypingUsersByChatMap;
  broadcastTyping: (params: BroadcastTypingParams) => void;
  clearUserTyping: (conversationId: string, userId: string) => void;
  activeWatchRooms: Record<string, ActiveWatchPartyRoom>;
  publishWatchRoomState: (room: ActiveWatchPartyRoom) => Promise<void>;
  updateWatchRoomPlayback: (roomId: string, currentTime: number, isPlaying: boolean) => Promise<void>;
  joinWatchRoomPresence: (room: ActiveWatchPartyRoom) => void;
  leaveWatchRoomPresence: (roomId: string, opts?: { closeRoom?: boolean }) => Promise<void>;
  sendWatchPartyReminder: (room: ActiveWatchPartyRoom) => Promise<boolean>;
}

const AppSyncContext = createContext<AppSyncContextType>({
  isRealtimeConnected: false,
  unreadNotificationsCount: 0,
  lastNotificationEventAt: 0,
  resetUnreadNotifications: () => {},
  syncCurrentUserProfileNow: async () => {},
  typingUsersByChat: {},
  broadcastTyping: () => {},
  clearUserTyping: () => {},
  activeWatchRooms: {},
  publishWatchRoomState: async () => {},
  updateWatchRoomPlayback: async () => {},
  joinWatchRoomPresence: () => {},
  leaveWatchRoomPresence: async () => {},
  sendWatchPartyReminder: async () => false,
});

function persistUpdatedUserSession(user: any): void {
  if (!user?.id) return;
  saveStoredSessionUser(user);
}

export const RealtimeSyncProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    currentUser,
    setCurrentUser,
    users,
    setUsers,
    setProfilesMap,
    setConversations,
    activeChatId,
    setActiveChatId,
    setActiveChatUser,
    openChatWithUser,
    isUserMuted,
    supabaseConfig,
    unreadNotificationsCount: evaUnreadCount,
    markNotificationsAsRead,
    showToast,
  } = useEva();

  const [isRealtimeConnected, setIsRealtimeConnected] = useState(false);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState<number>(evaUnreadCount || 0);
  const [lastNotificationEventAt, setLastNotificationEventAt] = useState<number>(0);
  const [typingUsersByChat, setTypingUsersByChat] = useState<TypingUsersByChatMap>({});
  const [activeWatchRooms, setActiveWatchRooms] = useState<Record<string, ActiveWatchPartyRoom>>({});

  const typingChannelRef = useRef<any>(null);
  const watchRoomsChannelRef = useRef<any>(null);
  const watchRoomsSubscribedRef = useRef<boolean>(false);
  const activeWatchRoomsRef = useRef<Record<string, ActiveWatchPartyRoom>>({});
  const trackedWatchRoomRef = useRef<ActiveWatchPartyRoom | null>(null);
  const joinedWatchRoomIdRef = useRef<string | null>(null);
  const presenceRoomIdsRef = useRef<Set<string>>(new Set());
  const typingTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const currentUserRef = useRef(currentUser);
  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  const usersRef = useRef(users);
  useEffect(() => {
    usersRef.current = users;
  }, [users]);

  const openChatWithUserRef = useRef(openChatWithUser);
  useEffect(() => {
    openChatWithUserRef.current = openChatWithUser;
  }, [openChatWithUser]);

  const isUserMutedRef = useRef(isUserMuted);
  useEffect(() => {
    isUserMutedRef.current = isUserMuted;
  }, [isUserMuted]);

  useEffect(() => {
    activeWatchRoomsRef.current = activeWatchRooms;
  }, [activeWatchRooms]);

  const activeChatIdRef = useRef(activeChatId);
  useEffect(() => {
    activeChatIdRef.current = activeChatId;
  }, [activeChatId]);

  // Keep local unread synced with EvaContext's unreadNotificationsCount when marked read
  useEffect(() => {
    setUnreadNotificationsCount((prev) => (evaUnreadCount === 0 ? 0 : Math.max(prev, evaUnreadCount)));
  }, [evaUnreadCount]);

  // Seed TTL profile cache whenever users list updates
  useEffect(() => {
    if (Array.isArray(users) && users.length > 0) {
      seedProfilesCache(users);
    }
    if (currentUser?.id) {
      setCachedProfile(currentUser.id, currentUser as any);
    }
  }, [users, currentUser]);

  const clearAllTypingTimers = useCallback(() => {
    typingTimersRef.current.forEach((timer) => clearTimeout(timer));
    typingTimersRef.current.clear();
  }, []);

  const clearUserTyping = useCallback((conversationId: string, userId: string) => {
    const cleanConv = String(conversationId || '').trim();
    const cleanUid = String(userId || '').trim();
    if (!cleanConv || !cleanUid) return;

    const timerKey = `${cleanConv}::${cleanUid}`;
    const existingTimer = typingTimersRef.current.get(timerKey);
    if (existingTimer) {
      clearTimeout(existingTimer);
      typingTimersRef.current.delete(timerKey);
    }

    setTypingUsersByChat((prev) => {
      const currentList = prev[cleanConv];
      if (!currentList || currentList.length === 0) return prev;
      const filtered = currentList.filter((entry) => entry.userId !== cleanUid);
      if (filtered.length === currentList.length) return prev;
      if (filtered.length === 0) {
        const next = { ...prev };
        delete next[cleanConv];
        return next;
      }
      return { ...prev, [cleanConv]: filtered };
    });
  }, []);

  const broadcastTyping = useCallback(({ conversationId, isTyping, isGroup }: BroadcastTypingParams) => {
    const cleanConv = String(conversationId || '').trim();
    const me = currentUserRef.current;
    const myUid = String(me?.id || '').trim();
    const channel = typingChannelRef.current;
    if (!cleanConv || !myUid || !channel) return;

    try {
      void channel.send({
        type: 'broadcast',
        event: 'typing',
        payload: {
          conversationId: cleanConv,
          userId: myUid,
          userName: String(me?.username || (me as any)?.name || 'مستخدم'),
          userAvatar: String(me?.avatar || (me as any)?.avatar_url || ''),
          isTyping: Boolean(isTyping),
          isGroup: Boolean(isGroup),
        },
      });
    } catch {}
  }, []);

  // Clear profile cache and ephemeral typing/watch state on logout
  useEffect(() => {
    if (!currentUser?.id) {
      clearProfileCache();
      clearAllTypingTimers();
      setTypingUsersByChat({});
      setActiveWatchRooms({});
      trackedWatchRoomRef.current = null;
      joinedWatchRoomIdRef.current = null;
      presenceRoomIdsRef.current.clear();
      setUnreadNotificationsCount(0);
      setIsRealtimeConnected(false);
    }
  }, [currentUser?.id, clearAllTypingTimers]);

  // Apply live user row update cleanly across state:
  // `profiles` is the Single Source of Truth for identity fields (username, full_name, avatar_url, bio, is_private).
  // `eva_users` updates ONLY non-identity metadata (points/xp, level, role, ban status) so stale eva_users rows NEVER overwrite profiles.
  const applyLiveUserRowPatch = useCallback(
    (rawRow: any, source: 'profiles' | 'eva_users' = 'profiles') => {
      if (!rawRow || typeof rawRow !== 'object') return;
      const uid = String(rawRow.id || currentUser?.id || '').trim();
      if (!uid) return;

      const numericPoints =
        typeof rawRow.points === 'number'
          ? rawRow.points
          : typeof rawRow.xp === 'number'
          ? rawRow.xp
          : undefined;
      const resolvedLevel =
        typeof rawRow.level === 'number'
          ? rawRow.level
          : numericPoints !== undefined
          ? getLevelInfo(numericPoints).level
          : undefined;

      const patch: Record<string, any> = {};
      if (source === 'profiles') {
        if (typeof rawRow.username === 'string' && rawRow.username.trim()) {
          const cleanSlug = rawRow.username.trim().replace(/^@+/, '');
          patch.username = cleanSlug;
          patch.handle = `@${cleanSlug}`;
        }
        const resolvedFullName =
          (typeof rawRow.full_name === 'string' && rawRow.full_name.trim()) ||
          (typeof rawRow.display_name === 'string' && rawRow.display_name.trim()) ||
          (typeof rawRow.name === 'string' && rawRow.name.trim()) ||
          '';
        if (resolvedFullName) {
          patch.full_name = resolvedFullName;
          patch.display_name = resolvedFullName;
          patch.name = resolvedFullName;
        }
        if (rawRow.avatar_url) {
          const av = String(rawRow.avatar_url);
          patch.avatar = av;
          patch.avatar_url = av;
        }
        if (rawRow.bio !== undefined && rawRow.bio !== null) patch.bio = rawRow.bio;
        if (rawRow.is_private !== undefined && rawRow.is_private !== null) {
          patch.is_private = Boolean(rawRow.is_private);
        }
      }

      if (rawRow.role) patch.role = rawRow.role;
      if (numericPoints !== undefined) {
        patch.xp = numericPoints;
        patch.points = numericPoints;
      }
      if (resolvedLevel !== undefined) patch.level = resolvedLevel;
      if (rawRow.is_banned !== undefined) patch.is_banned = Boolean(rawRow.is_banned);
      if (rawRow.status !== undefined) patch.status = rawRow.status;
      if (rawRow.ban_reason !== undefined) patch.banReason = rawRow.ban_reason || undefined;
      if (rawRow.banned_until !== undefined) {
        patch.bannedUntil = rawRow.banned_until;
        patch.banned_until = rawRow.banned_until;
      }
      if (rawRow.show_online_status !== undefined) {
        patch.show_online_status = Boolean(rawRow.show_online_status);
      }

      if (Object.keys(patch).length === 0) return;

      setCachedProfile(uid, patch);

      setCurrentUser((prev) => {
        if (!prev || String(prev.id) !== uid) return prev;
        // Preserve existing stats — never zero them out on profile/realtime sync
        const nextUser = { ...prev, ...patch, stats: prev.stats };
        persistUpdatedUserSession(nextUser);
        return nextUser;
      });

      setUsers((prev) =>
        prev.map((u) => (String(u.id) === uid ? { ...u, ...patch, stats: u.stats } : u))
      );

      setProfilesMap((prev) => ({
        ...prev,
        [uid]: { ...(prev[uid] || {}), ...patch },
      }));
    },
    [currentUser?.id, setCurrentUser, setUsers, setProfilesMap]
  );

  const lastProfileSyncAtRef = useRef<number>(0);

  // Explicit initial / on-demand sync of current user's authoritative `profiles` row & security/points state
  const syncCurrentUserProfileNow = useCallback(async (force = false) => {
    const uid = String(currentUser?.id || '').trim();
    if (!uid || shouldSkipNetworkRequest('profile_sync')) return;
    const now = Date.now();
    if (!force && now - lastProfileSyncAtRef.current < 8000) return;
    lastProfileSyncAtRef.current = now;

    const client = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (!client) return;

    try {
      const [profileRes, evaUserRes] = await Promise.allSettled([
        isValidUuid(uid)
          ? client
              .from('profiles')
              .select('*')
              .eq('id', uid)
              .maybeSingle()
          : Promise.resolve({ data: null, error: null }),
        client
          .from('eva_users')
          .select('*')
          .eq('id', uid)
          .maybeSingle(),
      ]);

      const pData: any =
        profileRes.status === 'fulfilled' && !profileRes.value?.error ? profileRes.value?.data : null;
      const eData: any =
        evaUserRes.status === 'fulfilled' && !evaUserRes.value?.error ? evaUserRes.value?.data : null;

      if (profileRes.status === 'fulfilled' && profileRes.value?.error) {
        markNetworkFailure(profileRes.value.error, 'profile_sync');
      } else if (pData || eData) {
        markNetworkSuccess('profile_sync');
      }

      // Apply secondary security/points from eva_users (strictly without touching identity fields)
      if (eData?.id) {
        applyLiveUserRowPatch(eData, 'eva_users');
      }
      // Apply authoritative identity + security/points from `profiles`
      if (pData?.id) {
        const combinedBanned = Boolean(eData?.is_banned || pData.is_banned);
        const evaPts = Number(eData?.points ?? eData?.xp ?? 0);
        const profPts = Number(pData.points ?? pData.xp ?? 0);
        const bestPts = Math.max(evaPts, profPts);
        applyLiveUserRowPatch(
          {
            ...pData,
            ...(combinedBanned ? { is_banned: true } : {}),
            ...(bestPts > 0 ? { points: bestPts, xp: bestPts } : {}),
          },
          'profiles'
        );
      }
    } catch (err) {
      markNetworkFailure(err, 'profile_sync');
    }
  }, [currentUser?.id, supabaseConfig, applyLiveUserRowPatch]);

  // Unified Multiplexed Realtime Channels for Current User (Security, Points, Level, Notifications & Groups)
  useEffect(() => {
    const uid = String(currentUser?.id || '').trim();
    if (!uid) return;

    const client = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (!client) return;

    let isMounted = true;
    let isConnected = false;
    let reconnectTimer: number | null = null;
    let retryAttempt = 0;
    const RECONNECT_BACKOFF_MS = [2000, 5000, 10000];
    let activeSyncChannel: any = null;
    let activeTypingChannel: any = null;
    let activeWatchRoomsChannel: any = null;

    const clearReconnectTimer = () => {
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
    };

    // 1. Initial sync of live user profile (points/level/ban status) & unread notifications count
    void syncCurrentUserProfileNow();

    const loadUnreadNotifications = async () => {
      if (!isValidUuid(uid)) {
        if (isMounted) setUnreadNotificationsCount(0);
        return;
      }
      if (shouldSkipNetworkRequest('notifications')) return;
      try {
        const { count, error } = await client
          .from('eva_notifications')
          .select('id', { count: 'exact', head: true })
          .eq('recipient_id', uid)
          .eq('is_read', false);

        if (error) {
          markNetworkFailure(error, 'notifications');
        } else if (typeof count === 'number' && isMounted) {
          markNetworkSuccess('notifications');
          setUnreadNotificationsCount(count);
        }
      } catch (err) {
        markNetworkFailure(err, 'notifications');
      }
    };

    void loadUnreadNotifications();

    const subscribeSyncChannel = () => {
      if (!isMounted) return;
      clearReconnectTimer();

      if (activeSyncChannel) {
        const oldChannel = activeSyncChannel;
        activeSyncChannel = null;
        try {
          void client.removeChannel(oldChannel).catch(() => {});
        } catch {}
      }

      // 2. Single Multiplexed Channel: Live User Security, Points, Level, Notifications & Group State
      const syncChannel = client
        .channel(`bisho_unified_user_sync_${uid}`)
        // Live UPDATE on `eva_users` for current user (points, level, ban status, role)
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'eva_users',
            filter: `id=eq.${uid}`,
          },
          (payload) => {
            if (!isMounted || !payload.new) return;
            applyLiveUserRowPatch(payload.new, 'eva_users');
            if (isAccountSuspended(payload.new)) {
              showToast('تم تعليق الحساب', 'تم تطبيق إجراء إداري على حسابك', 'error');
            }
          }
        )
        // Live UPDATE on `profiles` for current user (Single Source of Truth for identity + points/ban)
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'profiles',
            filter: `id=eq.${uid}`,
          },
          (payload) => {
            if (!isMounted || !payload.new) return;
            applyLiveUserRowPatch(payload.new, 'profiles');
            if (isAccountSuspended(payload.new)) {
              showToast('تم تعليق الحساب', 'تم تطبيق إجراء إداري على حسابك', 'error');
            }
          }
        )
        // Live INSERT on `eva_notifications` for current user (Single Source for Header bell & badge)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'eva_notifications',
            filter: `recipient_id=eq.${uid}`,
          },
          () => {
            if (!isMounted) return;
            setUnreadNotificationsCount((prev) => prev + 1);
            setLastNotificationEventAt(Date.now());
          }
        )
        // Live DELETE / UPDATE on `eva_notifications` for current user
        .on(
          'postgres_changes',
          {
            event: 'DELETE',
            schema: 'public',
            table: 'eva_notifications',
            filter: `recipient_id=eq.${uid}`,
          },
          () => {
            if (!isMounted) return;
            void loadUnreadNotifications();
          }
        )
        // Live Group Freeze / Name / Avatar sync across all members
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'conversations',
          },
          (payload) => {
            if (!isMounted || !payload.new) return;
            const updated = payload.new as any;
            const groupId = String(updated.id || '').trim();
            if (!groupId) return;

            try {
              const savedGroups = loadSavedGroupChats(uid);
              const hasGroup = savedGroups.some((g) => String(g.id) === groupId);
              if (hasGroup) {
                const nextSaved = savedGroups.map((g) =>
                  String(g.id) === groupId
                    ? {
                        ...g,
                        group_name: updated.name || updated.group_name || g.group_name,
                        avatar_url: updated.avatar_url ?? g.avatar_url,
                        is_frozen:
                          typeof updated.is_frozen === 'boolean'
                            ? updated.is_frozen
                            : g.is_frozen,
                      }
                    : g
                );
                replaceSavedGroupChats(nextSaved, uid);
              }
            } catch {}

            setConversations((prev) =>
              prev.map((c) =>
                String(c.id) === groupId
                  ? {
                      ...c,
                      name: updated.name || updated.group_name || c.name,
                      group_name: updated.name || updated.group_name || c.group_name,
                      avatar_url: updated.avatar_url ?? c.avatar_url,
                      is_frozen:
                        typeof updated.is_frozen === 'boolean' ? updated.is_frozen : c.is_frozen,
                    }
                  : c
              )
            );

            window.dispatchEvent(
              new CustomEvent('bisho_group_state_updated', {
                detail: {
                  groupId,
                  is_frozen: updated.is_frozen,
                  group_name: updated.name || updated.group_name,
                  avatar_url: updated.avatar_url,
                },
              })
            );
          }
        )
        // Live Participant Removal for Current User (immediately ejects user if kicked from a group)
        .on(
          'postgres_changes',
          {
            event: 'DELETE',
            schema: 'public',
            table: 'conversation_participants',
            filter: `user_id=eq.${uid}`,
          },
          (payload) => {
            if (!isMounted) return;
            const removedConvId = String((payload.old as any)?.conversation_id || '').trim();
            if (!removedConvId) return;

            try {
              const saved = loadSavedGroupChats(uid).filter((g) => String(g.id) !== removedConvId);
              replaceSavedGroupChats(saved, uid);
            } catch {}

            setConversations((prev) => prev.filter((c) => String(c.id) !== removedConvId));

            if (String(activeChatIdRef.current || '') === removedConvId) {
              setActiveChatId(null);
              setActiveChatUser(null);
              showToast('تمت إزالتك من المجموعة', undefined, 'warning');
            }
          }
        )
        .subscribe((status, err) => {
          if (!isMounted || activeSyncChannel !== syncChannel) return;

          if (status === 'SUBSCRIBED') {
            isConnected = true;
            retryAttempt = 0;
            clearReconnectTimer();
            setIsRealtimeConnected(true);
            return;
          }

          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            isConnected = false;
            setIsRealtimeConnected(false);

            const errMsg = String((err as any)?.message || err || '');
            const isTransientSocketDisconnect =
              status === 'TIMED_OUT' ||
              status === 'CLOSED' ||
              !errMsg ||
              /1006|socket closed|websocket|network|close|timeout/i.test(errMsg);

            if (reconnectTimer === null && !isAppOffline()) {
              const delayMs =
                RECONNECT_BACKOFF_MS[Math.min(retryAttempt, RECONNECT_BACKOFF_MS.length - 1)];
              retryAttempt += 1;
              reconnectTimer = window.setTimeout(() => {
                reconnectTimer = null;
                if (!isMounted || isAppOffline()) return;
                subscribeSyncChannel();
              }, delayMs);
            }

            // Never spam critical error toasts for transient socket 1006 / reconnectable disconnects
            if (!isTransientSocketDisconnect && retryAttempt > RECONNECT_BACKOFF_MS.length) {
              logAppOperationError(`Realtime: bisho-global-sync (${status})`, err || status, {
                category: 'network',
                source: 'REALTIME',
              });
            }
          }
        });

      activeSyncChannel = syncChannel;
    };

    const subscribeTypingChannel = () => {
      if (!isMounted) return;
      if (activeTypingChannel) {
        const oldTyping = activeTypingChannel;
        activeTypingChannel = null;
        try {
          void client.removeChannel(oldTyping).catch(() => {});
        } catch {}
      }

      // Ephemeral Real-Time Typing Broadcast Channel (ZERO database writes)
      const typingChannel = client
        .channel('bisho-typing', {
          config: {
            broadcast: { self: false },
          },
        })
        .on('broadcast', { event: 'typing' }, ({ payload }) => {
          if (!isMounted || !payload || typeof payload !== 'object') return;
          const convId = String((payload as any).conversationId || '').trim();
          const senderId = String((payload as any).userId || '').trim();
          if (!convId || !senderId || senderId === uid) return;

          const isTypingNow = Boolean((payload as any).isTyping);
          const timerKey = `${convId}::${senderId}`;

          if (!isTypingNow) {
            clearUserTyping(convId, senderId);
            return;
          }

          const entry: TypingUserEntry = {
            userId: senderId,
            userName: String((payload as any).userName || 'مستخدم'),
            userAvatar: String((payload as any).userAvatar || ''),
            isGroup: Boolean((payload as any).isGroup),
            updatedAt: Date.now(),
          };

          setTypingUsersByChat((prev) => {
            const existing = prev[convId] || [];
            const nextList = [
              ...existing.filter((item) => item.userId !== senderId),
              entry,
            ];
            return { ...prev, [convId]: nextList };
          });

          const existingTimer = typingTimersRef.current.get(timerKey);
          if (existingTimer) clearTimeout(existingTimer);
          const expiryTimer = setTimeout(() => {
            typingTimersRef.current.delete(timerKey);
            if (!isMounted) return;
            setTypingUsersByChat((prev) => {
              const list = prev[convId];
              if (!list) return prev;
              const filtered = list.filter((item) => item.userId !== senderId);
              if (filtered.length === list.length) return prev;
              if (filtered.length === 0) {
                const next = { ...prev };
                delete next[convId];
                return next;
              }
              return { ...prev, [convId]: filtered };
            });
          }, TYPING_AUTO_EXPIRY_MS);
          typingTimersRef.current.set(timerKey, expiryTimer);
        })
        .subscribe();

      activeTypingChannel = typingChannel;
      typingChannelRef.current = typingChannel;
    };

    const getRelevantGroupIds = () => {
      try {
        return new Set(loadSavedGroupChats(uid).map((g) => String(g.id)));
      } catch {
        return new Set<string>();
      }
    };

    const loadInitialWatchRoomsFromDb = async () => {
      if (!isWatchPartiesTableSupported() || shouldSkipNetworkRequest('watch_rooms')) return;
      const rooms = await fetchActiveWatchPartiesFromDb(client);
      if (!isMounted || rooms.length === 0) return;
      const groupIds = getRelevantGroupIds();
      setActiveWatchRooms((prev) => {
        const next = { ...prev };
        let changed = false;
        for (const room of rooms) {
          if (!isWatchRoomRelevantToUser(room, uid, groupIds)) continue;
          const existing = next[room.roomId];
          if (!existing || room.updatedAt >= existing.updatedAt) {
            next[room.roomId] = room;
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    };

    const subscribeWatchRoomsChannel = () => {
      if (!isMounted) return;
      watchRoomsSubscribedRef.current = false;
      if (activeWatchRoomsChannel) {
        const oldWatch = activeWatchRoomsChannel;
        activeWatchRoomsChannel = null;
        try {
          void client.removeChannel(oldWatch).catch(() => {});
        } catch {}
      }

      const syncPresenceRooms = (chan: any) => {
        if (!isMounted || !chan) return;
        try {
          const state = chan.presenceState?.() || {};
          const groupIds = getRelevantGroupIds();
          const roomAggMap = new Map<
            string,
            { room: ActiveWatchPartyRoom; viewerIds: Set<string>; latestUpdatedAt: number }
          >();

          for (const [presenceKey, entries] of Object.entries(state)) {
            if (!Array.isArray(entries)) continue;
            for (const entry of entries as any[]) {
              const rawRoom = entry?.watchRoom as ActiveWatchPartyRoom | undefined;
              const viewerId = String(entry?.userId || presenceKey || '').trim();
              if (!rawRoom?.roomId || !rawRoom?.url || !viewerId) continue;

              const existing = roomAggMap.get(rawRoom.roomId);
              if (!existing) {
                const vSet = new Set<string>(
                  Array.isArray(rawRoom.viewerIds) ? rawRoom.viewerIds.map(String) : []
                );
                vSet.add(viewerId);
                roomAggMap.set(rawRoom.roomId, {
                  room: rawRoom,
                  viewerIds: vSet,
                  latestUpdatedAt: Number(rawRoom.updatedAt) || 0,
                });
              } else {
                existing.viewerIds.add(viewerId);
                const candidateTs = Number(rawRoom.updatedAt) || 0;
                if (candidateTs >= existing.latestUpdatedAt) {
                  existing.room = rawRoom;
                  existing.latestUpdatedAt = candidateTs;
                }
              }
            }
          }

          const nextPresenceIds = new Set<string>();
          const prevPresenceIds = presenceRoomIdsRef.current;

          setActiveWatchRooms((prev) => {
            const next = { ...prev };
            let changed = false;

            for (const [roomId, agg] of roomAggMap.entries()) {
              const viewerArr = Array.from(agg.viewerIds);
              const mergedRoom: ActiveWatchPartyRoom = {
                ...agg.room,
                viewerIds: viewerArr,
                viewerCount: Math.max(1, viewerArr.length),
                maxViewers: agg.room.maxViewers || WATCH_PARTY_MAX_VIEWERS,
              };
              if (!isWatchRoomRelevantToUser(mergedRoom, uid, groupIds)) continue;
              nextPresenceIds.add(roomId);
              const current = next[roomId];
              if (
                !current ||
                mergedRoom.updatedAt > current.updatedAt ||
                mergedRoom.viewerCount !== current.viewerCount ||
                mergedRoom.url !== current.url ||
                mergedRoom.isPlaying !== current.isPlaying
              ) {
                next[roomId] = mergedRoom;
                changed = true;
              }
            }

            // Remove rooms that vanished from Presence (host closed tab / disconnected)
            for (const oldId of prevPresenceIds) {
              if (!nextPresenceIds.has(oldId) && next[oldId]) {
                delete next[oldId];
                changed = true;
                try {
                  window.dispatchEvent(
                    new CustomEvent('bisho_watch_room_closed', {
                      detail: { roomId: oldId, closedByHost: false },
                    })
                  );
                } catch {}
              }
            }

            presenceRoomIdsRef.current = nextPresenceIds;
            return changed ? next : prev;
          });
        } catch {}
      };

      const watchChannel = client
        .channel(WATCH_PARTY_GLOBAL_CHANNEL, {
          config: {
            broadcast: { self: false },
            presence: { key: uid },
          },
        })
        .on('presence', { event: 'sync' }, () => syncPresenceRooms(watchChannel))
        .on('presence', { event: 'join' }, () => syncPresenceRooms(watchChannel))
        .on('presence', { event: 'leave' }, () => syncPresenceRooms(watchChannel))
        .on('broadcast', { event: 'room_upsert' }, ({ payload }) => {
          if (!isMounted || !payload) return;
          const room = payload as ActiveWatchPartyRoom;
          const groupIds = getRelevantGroupIds();
          if (!isWatchRoomRelevantToUser(room, uid, groupIds)) return;
          setActiveWatchRooms((prev) => ({
            ...prev,
            [room.roomId]: room,
          }));
        })
        .on('broadcast', { event: 'room_delete' }, ({ payload }) => {
          if (!isMounted || !payload?.roomId) return;
          const targetRoomId = String(payload.roomId);
          presenceRoomIdsRef.current.delete(targetRoomId);
          setActiveWatchRooms((prev) => {
            if (!prev[targetRoomId]) return prev;
            const next = { ...prev };
            delete next[targetRoomId];
            return next;
          });
          try {
            window.dispatchEvent(
              new CustomEvent('bisho_watch_room_closed', {
                detail: { roomId: targetRoomId, closedByHost: true },
              })
            );
          } catch {}
        })
        .on('broadcast', { event: 'room_remind' }, ({ payload }) => {
          if (!isMounted || !payload) return;
          const remind = payload as WatchPartyRemindPayload;
          if (!remind.roomId || String(remind.senderId) === uid) return;

          const groupIds = getRelevantGroupIds();
          const isRecipient =
            (Array.isArray(remind.recipientIds) &&
              remind.recipientIds.some((id) => String(id) === uid)) ||
            (!remind.isGroup && remind.roomId.split('_').includes(uid)) ||
            (remind.isGroup && groupIds.has(String(remind.roomId)));

          if (!isRecipient) return;
          if (isUserMutedRef.current?.(String(remind.senderId))) return;

          // Keep active room cache up-to-date with latest timestamp from host
          const hydratedRoom: ActiveWatchPartyRoom = {
            roomId: remind.roomId,
            chatId: remind.chatId || remind.roomId,
            isGroup: Boolean(remind.isGroup),
            hostId: remind.senderId,
            hostName: remind.senderName || 'صديقك',
            hostAvatar: remind.senderAvatar,
            participantIds: remind.recipientIds || [],
            url: remind.url,
            mediaType: remind.mediaType || 'youtube',
            videoId: remind.videoId,
            title: remind.title,
            thumbnail: remind.thumbnail,
            channelName: remind.channelName,
            currentTime: Math.max(0, Number(remind.currentTime) || 0),
            isPlaying: Boolean(remind.isPlaying),
            updatedAt: Number(remind.sentAt) || Date.now(),
            viewerIds: [remind.senderId],
            viewerCount: 1,
            maxViewers: WATCH_PARTY_MAX_VIEWERS,
          };

          setActiveWatchRooms((prev) => {
            const existing = prev[remind.roomId];
            return {
              ...prev,
              [remind.roomId]: existing
                ? {
                    ...existing,
                    ...hydratedRoom,
                    viewerIds: existing.viewerIds,
                    viewerCount: existing.viewerCount,
                  }
                : hydratedRoom,
            };
          });

          // Skip toast if recipient is already watching inside this exact room
          if (joinedWatchRoomIdRef.current === remind.roomId) return;

          showToast(
            `يدعوك ${remind.senderName || 'صديقك'} للانضمام إلى غرفة المشاهدة`,
            remind.title || 'اضغط للانضمام والمشاهدة سوياً الآن',
            'info',
            {
              avatarUrl: remind.senderAvatar || undefined,
              actionLabel: 'انضمام',
              onClick: () => {
                requestAutoJoinWatchPartyForChat(remind.roomId);
                if (remind.isGroup) {
                  const savedGroup = loadSavedGroupChats(uid).find(
                    (g) => String(g.id) === String(remind.roomId)
                  );
                  const groupEntity = savedGroup
                    ? groupRecordToChatEntity(savedGroup)
                    : ({
                        id: remind.roomId,
                        username: remind.title || 'مجموعة',
                        type: 'group',
                        isGroup: true,
                      } as any);
                  openChatWithUserRef.current(groupEntity);
                } else {
                  const partnerId =
                    remind.roomId.split('_').find((id) => id && id !== uid) ||
                    String(remind.senderId);
                  const matched =
                    usersRef.current.find((u) => String(u.id) === String(partnerId)) ||
                    ({
                      id: partnerId,
                      username: remind.senderName || 'صديقك',
                      avatar: remind.senderAvatar,
                    } as any);
                  openChatWithUserRef.current(matched);
                }
              },
            }
          );
        });

      if (isWatchPartiesTableSupported()) {
        watchChannel.on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'watch_parties' },
          (payload: any) => {
            if (!isMounted) return;
            const groupIds = getRelevantGroupIds();
            if (payload.eventType === 'DELETE') {
              const delId = String(payload.old?.room_id || payload.old?.chat_id || '').trim();
              if (!delId) return;
              presenceRoomIdsRef.current.delete(delId);
              setActiveWatchRooms((prev) => {
                if (!prev[delId]) return prev;
                const next = { ...prev };
                delete next[delId];
                return next;
              });
              return;
            }
            const rawNew = payload.new;
            if (!rawNew) return;
            if (rawNew.is_active === false) {
              const inactiveId = String(rawNew.room_id || rawNew.chat_id || '').trim();
              if (inactiveId) {
                setActiveWatchRooms((prev) => {
                  if (!prev[inactiveId]) return prev;
                  const next = { ...prev };
                  delete next[inactiveId];
                  return next;
                });
              }
              return;
            }
            const normalized = normalizeWatchPartyRow(rawNew);
            if (!normalized || !isWatchRoomRelevantToUser(normalized, uid, groupIds)) return;
            setActiveWatchRooms((prev) => ({
              ...prev,
              [normalized.roomId]: normalized,
            }));
          }
        );
      }

      watchChannel.subscribe((status: string) => {
        if (!isMounted || activeWatchRoomsChannel !== watchChannel) return;
        if (status === 'SUBSCRIBED') {
          watchRoomsSubscribedRef.current = true;
          if (trackedWatchRoomRef.current) {
            try {
              void watchChannel.track({
                userId: uid,
                watchRoom: trackedWatchRoomRef.current,
                updatedAt: Date.now(),
              });
            } catch {}
          }
        } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          watchRoomsSubscribedRef.current = false;
        }
      });

      activeWatchRoomsChannel = watchChannel;
      watchRoomsChannelRef.current = watchChannel;
    };

    subscribeSyncChannel();
    subscribeTypingChannel();
    subscribeWatchRoomsChannel();
    void loadInitialWatchRoomsFromDb();

    // Re-verify security, unread state & re-subscribe Realtime when user returns or network comes back online
    const handleVisibility = () => {
      if (!document.hidden && isMounted && !isAppOffline()) {
        void syncCurrentUserProfileNow(false);
        void loadInitialWatchRoomsFromDb();
        if (!isConnected) {
          retryAttempt = 0;
          subscribeSyncChannel();
          subscribeTypingChannel();
          subscribeWatchRoomsChannel();
        }
      }
    };
    const handleOnline = () => {
      if (!isMounted) return;
      retryAttempt = 0;
      void syncCurrentUserProfileNow(true);
      void loadUnreadNotifications();
      void loadInitialWatchRoomsFromDb();
      subscribeSyncChannel();
      subscribeTypingChannel();
      subscribeWatchRoomsChannel();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);

    return () => {
      isMounted = false;
      clearReconnectTimer();
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
      setIsRealtimeConnected(false);
      typingChannelRef.current = null;
      watchRoomsSubscribedRef.current = false;
      watchRoomsChannelRef.current = null;
      clearAllTypingTimers();
      setTypingUsersByChat({});
      if (activeSyncChannel) {
        void client.removeChannel(activeSyncChannel).catch(() => {});
        activeSyncChannel = null;
      }
      if (activeTypingChannel) {
        void client.removeChannel(activeTypingChannel).catch(() => {});
        activeTypingChannel = null;
      }
      if (activeWatchRoomsChannel) {
        try {
          void activeWatchRoomsChannel.untrack();
        } catch {}
        void client.removeChannel(activeWatchRoomsChannel).catch(() => {});
        activeWatchRoomsChannel = null;
      }
    };
  }, [
    currentUser?.id,
    supabaseConfig,
    applyLiveUserRowPatch,
    syncCurrentUserProfileNow,
    clearUserTyping,
    clearAllTypingTimers,
    setConversations,
    setActiveChatId,
    setActiveChatUser,
    showToast,
  ]);

  const publishWatchRoomState = useCallback(
    async (room: ActiveWatchPartyRoom) => {
      const uid = String(currentUserRef.current?.id || '').trim();
      if (!uid || !room?.roomId) return;

      const normalized: ActiveWatchPartyRoom = {
        ...room,
        updatedAt: room.updatedAt || Date.now(),
        viewerIds: Array.from(new Set([...(room.viewerIds || []), uid])),
        viewerCount: Math.max(1, room.viewerCount || room.viewerIds?.length || 1),
        maxViewers: room.maxViewers || WATCH_PARTY_MAX_VIEWERS,
      };

      trackedWatchRoomRef.current = normalized;
      joinedWatchRoomIdRef.current = normalized.roomId;
      setActiveWatchRooms((prev) => ({
        ...prev,
        [normalized.roomId]: normalized,
      }));

      const chan = watchRoomsChannelRef.current;
      if (chan && watchRoomsSubscribedRef.current) {
        try {
          void chan.track({
            userId: uid,
            watchRoom: normalized,
            updatedAt: Date.now(),
          });
        } catch {}
        try {
          void chan.send({
            type: 'broadcast',
            event: 'room_upsert',
            payload: normalized,
          });
        } catch {}
      }

      const client = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
      if (client) {
        await upsertWatchPartyRoomDb(client, normalized);
      }
    },
    [supabaseConfig]
  );

  const updateWatchRoomPlayback = useCallback(
    async (roomId: string, currentTime: number, isPlaying: boolean) => {
      const uid = String(currentUserRef.current?.id || '').trim();
      const cleanId = String(roomId || '').trim();
      if (!uid || !cleanId) return;

      const existing = activeWatchRoomsRef.current[cleanId] || trackedWatchRoomRef.current;
      if (!existing || existing.roomId !== cleanId) return;

      const updated: ActiveWatchPartyRoom = {
        ...existing,
        currentTime: Math.max(0, Number(currentTime) || 0),
        isPlaying: Boolean(isPlaying),
        updatedAt: Date.now(),
      };
      trackedWatchRoomRef.current = updated;
      setActiveWatchRooms((prev) => ({
        ...prev,
        [cleanId]: updated,
      }));

      const chan = watchRoomsChannelRef.current;
      if (chan && watchRoomsSubscribedRef.current) {
        try {
          void chan.track({
            userId: uid,
            watchRoom: updated,
            updatedAt: Date.now(),
          });
        } catch {}
        try {
          void chan.send({
            type: 'broadcast',
            event: 'room_upsert',
            payload: updated,
          });
        } catch {}
      }

      const client = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
      if (client) {
        await updateWatchPartyPlaybackDb(client, cleanId, {
          currentTime: updated.currentTime,
          isPlaying: updated.isPlaying,
        });
      }
    },
    [supabaseConfig]
  );

  const joinWatchRoomPresence = useCallback(
    (room: ActiveWatchPartyRoom) => {
      const uid = String(currentUserRef.current?.id || '').trim();
      if (!uid || !room?.roomId) return;

      const nextViewerIds = Array.from(new Set([...(room.viewerIds || []), uid]));
      const updated: ActiveWatchPartyRoom = {
        ...room,
        viewerIds: nextViewerIds,
        viewerCount: Math.max(1, nextViewerIds.length),
        updatedAt: Date.now(),
      };
      trackedWatchRoomRef.current = updated;
      joinedWatchRoomIdRef.current = updated.roomId;

      setActiveWatchRooms((prev) => ({
        ...prev,
        [updated.roomId]: updated,
      }));

      const chan = watchRoomsChannelRef.current;
      if (chan && watchRoomsSubscribedRef.current) {
        try {
          void chan.track({
            userId: uid,
            watchRoom: updated,
            updatedAt: Date.now(),
          });
        } catch {}
      }

      const client = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
      if (client) {
        void updateWatchPartyPlaybackDb(client, updated.roomId, {
          viewerIds: nextViewerIds,
          viewerCount: nextViewerIds.length,
        });
      }
    },
    [supabaseConfig]
  );

  const leaveWatchRoomPresence = useCallback(
    async (roomId: string, opts?: { closeRoom?: boolean }) => {
      const uid = String(currentUserRef.current?.id || '').trim();
      const cleanId = String(roomId || '').trim();
      if (!uid || !cleanId) return;

      if (joinedWatchRoomIdRef.current === cleanId) {
        joinedWatchRoomIdRef.current = null;
      }
      if (trackedWatchRoomRef.current?.roomId === cleanId) {
        trackedWatchRoomRef.current = null;
      }

      const chan = watchRoomsChannelRef.current;
      if (chan) {
        try {
          void chan.untrack();
        } catch {}
      }

      const existing = activeWatchRoomsRef.current[cleanId];
      const remainingViewers = (existing?.viewerIds || []).filter((id) => String(id) !== uid);
      const shouldClose = Boolean(
        opts?.closeRoom ||
          !existing ||
          String(existing.hostId) === uid ||
          remainingViewers.length === 0
      );

      const client = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();

      if (shouldClose) {
        presenceRoomIdsRef.current.delete(cleanId);
        setActiveWatchRooms((prev) => {
          if (!prev[cleanId]) return prev;
          const next = { ...prev };
          delete next[cleanId];
          return next;
        });

        if (chan && watchRoomsSubscribedRef.current) {
          try {
            void chan.send({
              type: 'broadcast',
              event: 'room_delete',
              payload: { roomId: cleanId, senderId: uid },
            });
          } catch {}
        }

        if (client) {
          await closeWatchPartyRoomDb(client, cleanId);
        }
      } else if (existing) {
        const updated: ActiveWatchPartyRoom = {
          ...existing,
          viewerIds: remainingViewers,
          viewerCount: Math.max(1, remainingViewers.length),
          updatedAt: Date.now(),
        };
        setActiveWatchRooms((prev) => ({
          ...prev,
          [cleanId]: updated,
        }));
        if (chan && watchRoomsSubscribedRef.current) {
          try {
            void chan.send({
              type: 'broadcast',
              event: 'room_upsert',
              payload: updated,
            });
          } catch {}
        }
        if (client) {
          await updateWatchPartyPlaybackDb(client, cleanId, {
            viewerIds: remainingViewers,
            viewerCount: remainingViewers.length,
          });
        }
      }
    },
    [supabaseConfig]
  );

  const sendWatchPartyReminder = useCallback(
    async (room: ActiveWatchPartyRoom): Promise<boolean> => {
      const me = currentUserRef.current;
      const uid = String(me?.id || '').trim();
      if (!uid || !room?.roomId) return false;

      const recipientIds = Array.from(
        new Set(
          (room.participantIds || [])
            .map(String)
            .filter((id) => Boolean(id) && id !== uid)
        )
      );

      if (!room.isGroup && recipientIds.length === 0 && room.roomId.includes('_')) {
        const inferred = room.roomId.split('_').find((id) => id && id !== uid);
        if (inferred) recipientIds.push(inferred);
      }

      const payload: WatchPartyRemindPayload = {
        roomId: room.roomId,
        chatId: room.chatId || room.roomId,
        isGroup: Boolean(room.isGroup),
        senderId: uid,
        senderName:
          String((me as any)?.full_name || me?.username || room.hostName || 'صديقك').trim() ||
          'صديقك',
        senderAvatar: String(me?.avatar || (me as any)?.avatar_url || room.hostAvatar || ''),
        recipientIds,
        url: room.url,
        mediaType: room.mediaType,
        videoId: room.videoId,
        title: room.title,
        thumbnail: room.thumbnail,
        channelName: room.channelName,
        currentTime: Math.max(0, Number(room.currentTime) || 0),
        isPlaying: Boolean(room.isPlaying),
        sentAt: Date.now(),
      };

      const chan = watchRoomsChannelRef.current;
      if (chan) {
        try {
          await chan.send({
            type: 'broadcast',
            event: 'room_remind',
            payload,
          });
          return true;
        } catch {
          return false;
        }
      }
      return false;
    },
    []
  );

  const resetUnreadNotifications = useCallback(() => {
    setUnreadNotificationsCount(0);
    if (markNotificationsAsRead) {
      void markNotificationsAsRead();
    }
  }, [markNotificationsAsRead]);

  return (
    <AppSyncContext.Provider
      value={{
        isRealtimeConnected,
        unreadNotificationsCount,
        lastNotificationEventAt,
        resetUnreadNotifications,
        syncCurrentUserProfileNow,
        typingUsersByChat,
        broadcastTyping,
        clearUserTyping,
        activeWatchRooms,
        publishWatchRoomState,
        updateWatchRoomPlayback,
        joinWatchRoomPresence,
        leaveWatchRoomPresence,
        sendWatchPartyReminder,
      }}
    >
      {children}
    </AppSyncContext.Provider>
  );
};

export const useAppSync = () => useContext(AppSyncContext);
