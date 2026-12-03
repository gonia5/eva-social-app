import React, { useState, useEffect, useCallback } from 'react';
import { UserPlus, Check, X, Loader2 } from 'lucide-react';
import { useEva } from '../context/EvaContext';
import { getSupabaseClient, supabase } from '../lib/supabase';
import {
  PendingFollowRequestItem,
  fetchPendingFollowRequests,
  acceptFollowRequest,
  declineFollowRequest,
} from '../lib/privacy';
import { DEFAULT_USER_AVATAR_SVG } from '../lib/normalize';

interface FollowRequestsSectionProps {
  onOpenProfile?: (userId: string) => void;
  onCountChange?: (count: number) => void;
}

export const FollowRequestsSection: React.FC<FollowRequestsSectionProps> = ({
  onOpenProfile,
  onCountChange,
}) => {
  const {
    currentUser,
    supabaseConfig,
    openUserProfile,
    showToast,
    setCurrentUser,
  } = useEva();

  const [requests, setRequests] = useState<PendingFollowRequestItem[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadPendingRequests = useCallback(async () => {
    if (!currentUser?.id) {
      setRequests([]);
      onCountChange?.(0);
      return;
    }
    const client = getSupabaseClient(supabaseConfig) || supabase;
    if (!client) return;

    const list = await fetchPendingFollowRequests(client, String(currentUser.id));
    setRequests(list);
    onCountChange?.(list.length);
  }, [currentUser?.id, supabaseConfig, onCountChange]);

  useEffect(() => {
    void loadPendingRequests();

    const handleRefresh = () => {
      void loadPendingRequests();
    };
    window.addEventListener('bisho_follow_requests_changed', handleRefresh);

    const client = getSupabaseClient(supabaseConfig) || supabase;
    let channel: any = null;
    if (client && currentUser?.id) {
      channel = client
        .channel(`bisho_follow_reqs_${currentUser.id}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'follows',
            filter: `following_id=eq.${currentUser.id}`,
          },
          () => {
            void loadPendingRequests();
          }
        )
        .subscribe();
    }

    return () => {
      window.removeEventListener('bisho_follow_requests_changed', handleRefresh);
      if (channel && client) {
        client.removeChannel(channel);
      }
    };
  }, [loadPendingRequests, currentUser?.id, supabaseConfig]);

  const handleAccept = async (req: PendingFollowRequestItem) => {
    if (!currentUser?.id || busyId) return;
    setBusyId(req.followerId);

    const previous = requests;
    const next = requests.filter((r) => r.followerId !== req.followerId);
    setRequests(next);
    onCountChange?.(next.length);

    try {
      const client = getSupabaseClient(supabaseConfig) || supabase;
      const res = await acceptFollowRequest(client, String(currentUser.id), req.followerId);
      if (!res.ok) {
        setRequests(previous);
        onCountChange?.(previous.length);
        showToast('تعذر قبول الطلب، حاول مجدداً', undefined, 'error');
        return;
      }

      // Optimistically increment current user's follower count
      setCurrentUser((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          stats: {
            ...prev.stats,
            followersCount: (prev.stats?.followersCount || 0) + 1,
          },
        };
      });

      window.dispatchEvent(new CustomEvent('bisho_follow_requests_changed'));
      showToast('تم قبول طلب المتابعة', `أصبح ${req.displayName} يتابعك الآن`, 'success');
    } catch {
      setRequests(previous);
      onCountChange?.(previous.length);
      showToast('تعذر قبول الطلب، حاول مجدداً', undefined, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDecline = async (req: PendingFollowRequestItem) => {
    if (!currentUser?.id || busyId) return;
    setBusyId(req.followerId);

    const previous = requests;
    const next = requests.filter((r) => r.followerId !== req.followerId);
    setRequests(next);
    onCountChange?.(next.length);

    try {
      const client = getSupabaseClient(supabaseConfig) || supabase;
      const res = await declineFollowRequest(client, String(currentUser.id), req.followerId);
      if (!res.ok) {
        setRequests(previous);
        onCountChange?.(previous.length);
        showToast('تعذر رفض الطلب، حاول مجدداً', undefined, 'error');
        return;
      }

      window.dispatchEvent(new CustomEvent('bisho_follow_requests_changed'));
      showToast('تم رفض طلب المتابعة', undefined, 'info');
    } catch {
      setRequests(previous);
      onCountChange?.(previous.length);
      showToast('تعذر رفض الطلب، حاول مجدداً', undefined, 'error');
    } finally {
      setBusyId(null);
    }
  };

  if (requests.length === 0) return null;

  return (
    <section
      dir="rtl"
      aria-label="طلبات المتابعة"
      className="mx-4 mt-3 mb-2 rounded-[22px] bg-white/90 dark:bg-white/[0.04] backdrop-blur-xl border border-zinc-200/80 dark:border-white/[0.09] shadow-sm dark:shadow-[0_8px_28px_rgba(0,0,0,0.45)] overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 py-3 flex items-center justify-between border-b border-zinc-200/70 dark:border-white/[0.06]">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-xl bg-gradient-to-tr from-[#7C3AED]/15 via-[#C026D3]/15 to-[#F472B6]/15 border border-fuchsia-400/25 flex items-center justify-center">
            <UserPlus className="w-3.5 h-3.5 text-fuchsia-600 dark:text-fuchsia-400" />
          </div>
          <h3 className="text-[13.5px] font-bold text-[#09090B] dark:text-white">
            طلبات المتابعة
          </h3>
        </div>
        <span className="inline-flex items-center justify-center min-w-[24px] h-6 px-2 rounded-full bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white text-[11px] font-bold tabular-nums shadow-[0_2px_10px_rgba(192,38,211,0.35)]">
          {requests.length.toLocaleString('ar-EG')}
        </span>
      </div>

      {/* Pending Requesters List */}
      <div className="divide-y divide-zinc-200/60 dark:divide-white/[0.05]">
        {requests.map((req) => {
          const isRowBusy = busyId === req.followerId;
          const handleViewRequester = (e: React.MouseEvent) => {
            e.stopPropagation();
            if (onOpenProfile) {
              onOpenProfile(req.followerId);
            } else {
              openUserProfile(req.followerId);
            }
          };

          return (
            <div
              key={req.followerId}
              className="px-4 py-3 flex items-center justify-between gap-3"
            >
              {/* Clickable Requester Avatar + Real @username */}
              <button
                type="button"
                onClick={handleViewRequester}
                className="flex items-center gap-3 min-w-0 flex-1 text-right cursor-pointer group active:scale-[0.98] transition-transform"
              >
                <img
                  src={req.avatar || DEFAULT_USER_AVATAR_SVG}
                  alt={req.displayName}
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    if (e.currentTarget.src !== DEFAULT_USER_AVATAR_SVG) {
                      e.currentTarget.src = DEFAULT_USER_AVATAR_SVG;
                    }
                  }}
                  className="w-10 h-10 rounded-full object-cover ring-2 ring-fuchsia-500/25 group-hover:ring-fuchsia-500/60 transition-all shrink-0"
                />
                <div className="min-w-0 flex flex-col">
                  <span className="text-[13.5px] font-semibold text-[#09090B] dark:text-white truncate group-hover:text-fuchsia-600 dark:group-hover:text-fuchsia-400 transition-colors">
                    {req.displayName}
                  </span>
                  <span
                    dir="ltr"
                    className="text-[11.5px] text-zinc-500 dark:text-zinc-400 truncate text-right"
                  >
                    {req.handle}
                  </span>
                </div>
              </button>

              {/* Accept / Decline Buttons */}
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={isRowBusy}
                  onClick={() => void handleAccept(req)}
                  className="h-8 px-3.5 rounded-full bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white text-[12px] font-semibold shadow-[0_2px_12px_rgba(192,38,211,0.35)] hover:brightness-110 active:scale-95 transition-all flex items-center gap-1 cursor-pointer disabled:opacity-60"
                >
                  {isRowBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" strokeWidth={2.4} />
                  )}
                  <span>قبول</span>
                </button>
                <button
                  type="button"
                  disabled={isRowBusy}
                  onClick={() => void handleDecline(req)}
                  className="h-8 px-3 rounded-full bg-[#F4F4F8] hover:bg-zinc-200/80 dark:bg-white/[0.06] dark:hover:bg-white/[0.12] border border-zinc-200/80 dark:border-white/[0.1] text-zinc-700 dark:text-zinc-200 text-[12px] font-semibold active:scale-95 transition-all flex items-center gap-1 cursor-pointer disabled:opacity-60"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={2.2} />
                  <span>رفض</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};

export default FollowRequestsSection;
