import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { getSupabaseClient, isValidUuid, supabase as defaultSupabase } from '../lib/supabase';
import {
  isColumnUnsupported,
  runDebouncedSync,
  safeResilientUpdate,
  shouldSkipNetworkRequest,
} from '../lib/supabaseResilience';

interface PresenceContextValue {
  onlineUsers: Set<string>;
  isUserOnline: (userId?: string | null) => boolean;
}

const PresenceContext = createContext<PresenceContextValue>({
  onlineUsers: new Set(),
  isUserOnline: () => false,
});

export function PresenceProvider({
  currentUserId,
  showOnlineStatus = true,
  children,
}: {
  currentUserId?: string | null;
  showOnlineStatus?: boolean;
  children: React.ReactNode;
}) {
  const [onlineUsers, setOnlineUsers] = useState<Set<string>>(new Set());
  const lastDbUpdateRef = useRef<number>(0);

  useEffect(() => {
    const cleanUserId = currentUserId ? String(currentUserId).trim() : '';
    if (!cleanUserId) {
      setOnlineUsers(new Set());
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('eva_presence_sync', { detail: { onlineIds: [] } }));
      }
      return;
    }

    const client = getSupabaseClient() || defaultSupabase;
    if (!client) return;

    const canTrackPresence = showOnlineStatus !== false;

    const touchLastSeen = async (force = false) => {
      if (shouldSkipNetworkRequest('presence')) return;
      const now = Date.now();
      // تقليل الكتابة على قاعدة البيانات: مرة كل دقيقتين كحد أقصى إلا عند المغادرة
      if (!force && now - lastDbUpdateRef.current < 120_000) return;
      lastDbUpdateRef.current = now;

      const execUpdate = async () => {
        if (shouldSkipNetworkRequest('presence')) return;
        const nowIso = new Date().toISOString();
        const tasks: Promise<any>[] = [];

        if (isValidUuid(cleanUserId) && !isColumnUnsupported('profiles', 'last_seen')) {
          tasks.push(
            safeResilientUpdate(client, 'profiles', { last_seen: nowIso }, 'id', cleanUserId, 'presence')
          );
        }
        if (!isColumnUnsupported('eva_users', 'last_seen')) {
          tasks.push(
            safeResilientUpdate(client, 'eva_users', { last_seen: nowIso }, 'id', cleanUserId, 'presence')
          );
        }
        if (tasks.length > 0) {
          await Promise.allSettled(tasks);
        }
      };

      runDebouncedSync(`presence_last_seen_${cleanUserId}`, execUpdate, force ? 250 : 1200);
    };

    const channel = client.channel('bisho-online-presence', {
      config: { presence: { key: cleanUserId } },
    });

    const syncOnlineList = () => {
      const state = channel.presenceState();
      const nextOnline = new Set<string>(
        Object.keys(state).filter(
          (key) => Boolean(key) && key !== 'guest' && key !== 'undefined' && key !== 'null'
        )
      );
      setOnlineUsers(nextOnline);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('eva_presence_sync', {
            detail: { onlineIds: Array.from(nextOnline) },
          })
        );
      }
    };

    const trackNow = async () => {
      if (!canTrackPresence) return;
      try {
        await channel.track({ online_at: new Date().toISOString() });
      } catch {}
    };

    const untrackNow = async () => {
      try {
        await channel.untrack();
      } catch {}
    };

    channel
      .on('presence', { event: 'sync' }, syncOnlineList)
      .on('presence', { event: 'join' }, syncOnlineList)
      .on('presence', { event: 'leave' }, syncOnlineList)
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          if (canTrackPresence && document.visibilityState === 'visible') {
            await trackNow();
            void touchLastSeen(true);
          } else {
            await untrackNow();
          }
        }
      });

    // استجابة فورية عند تبديل التطبيق أو قفل الشاشة على الهاتف
    const handleVisibilityChange = async () => {
      if (document.visibilityState === 'visible') {
        if (canTrackPresence) {
          await trackNow();
          void touchLastSeen();
        }
      } else {
        await untrackNow();
        void touchLastSeen(true);
      }
    };

    const handleOffline = () => {
      void untrackNow();
    };

    const handleOnline = () => {
      if (canTrackPresence && document.visibilityState === 'visible') {
        void trackNow();
        void touchLastSeen();
      }
    };

    const handlePageHide = () => {
      void untrackNow();
      void touchLastSeen(true);
    };

    // نبضة خفيفة كل دقيقتين فقط عندما تكون الشاشة مفتوحة
    const heartbeat = setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void touchLastSeen();
      }
    }, 120_000);

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      clearInterval(heartbeat);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('pagehide', handlePageHide);
      void untrackNow();
      void client.removeChannel(channel);
    };
  }, [currentUserId, showOnlineStatus]);

  const isUserOnline = useCallback(
    (userId?: string | null) => {
      if (!userId) return false;
      return onlineUsers.has(String(userId));
    },
    [onlineUsers]
  );

  return (
    <PresenceContext.Provider value={{ onlineUsers, isUserOnline }}>
      {children}
    </PresenceContext.Provider>
  );
}

export const usePresence = () => useContext(PresenceContext);
