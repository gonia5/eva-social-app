import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  useCallback,
  ReactNode,
} from 'react';
import { Phone, PhoneOff, PhoneIncoming } from 'lucide-react';
import { useEva } from './EvaContext';
import { EvaUser } from '../types';
import { getSupabaseClient, supabase as defaultSupabase } from '../lib/supabase';
import { stripBase64Url } from '../services/cloudinaryService';
import { DEFAULT_USER_AVATAR_SVG } from '../lib/normalize';
import {
  VoiceCallScreen,
  CallSessionRecord,
  VoiceCallPeerInfo,
} from '../components/VoiceCallScreen';

interface CallContextType {
  activeCall: CallSessionRecord | null;
  incomingCall: CallSessionRecord | null;
  startVoiceCall: (receiver: EvaUser) => Promise<void>;
  acceptIncomingCall: () => Promise<void>;
  declineIncomingCall: () => Promise<void>;
  endActiveCall: () => Promise<void>;
}

const CallContext = createContext<CallContextType | undefined>(undefined);

const DEFAULT_AVATAR = DEFAULT_USER_AVATAR_SVG;

// Gentle Web Audio API ringtone synthesizer (zero external audio asset dependencies)
function startRingtoneLoop(): () => void {
  let audioCtx: AudioContext | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let stopped = false;

  const playChime = () => {
    if (stopped) return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtx) audioCtx = new AudioCtx();
      if (audioCtx.state === 'suspended') {
        void audioCtx.resume();
      }

      const now = audioCtx.currentTime;
      const osc1 = audioCtx.createOscillator();
      const osc2 = audioCtx.createOscillator();
      const gain = audioCtx.createGain();

      osc1.type = 'sine';
      osc2.type = 'sine';
      osc1.frequency.setValueAtTime(523.25, now); // C5
      osc2.frequency.setValueAtTime(659.25, now + 0.18); // E5

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.08, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(audioCtx.destination);

      osc1.start(now);
      osc1.stop(now + 0.25);
      osc2.start(now + 0.18);
      osc2.stop(now + 0.55);
    } catch {}
  };

  playChime();
  timer = setInterval(playChime, 2200);

  return () => {
    stopped = true;
    if (timer) clearInterval(timer);
    if (audioCtx) {
      try {
        void audioCtx.close();
      } catch {}
      audioCtx = null;
    }
  };
}

export const CallProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { currentUser, users, supabaseConfig, showToast } = useEva();

  const [incomingCall, setIncomingCall] = useState<CallSessionRecord | null>(null);
  const [activeCall, setActiveCall] = useState<CallSessionRecord | null>(null);
  const [peerProfile, setPeerProfile] = useState<VoiceCallPeerInfo>({
    id: '',
    username: 'عضو EVA',
    avatar: DEFAULT_AVATAR,
  });

  const ringTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopRingtoneRef = useRef<(() => void) | null>(null);
  const activeCallRef = useRef<CallSessionRecord | null>(null);
  const incomingCallRef = useRef<CallSessionRecord | null>(null);

  activeCallRef.current = activeCall;
  incomingCallRef.current = incomingCall;

  const stopRingingEffects = useCallback(() => {
    if (ringTimeoutRef.current) {
      clearTimeout(ringTimeoutRef.current);
      ringTimeoutRef.current = null;
    }
    if (stopRingtoneRef.current) {
      stopRingtoneRef.current();
      stopRingtoneRef.current = null;
    }
  }, []);

  // Resolve peer user info (caller or receiver) from local users list or Supabase `eva_users`
  const resolvePeerProfile = useCallback(
    async (peerUserId: string): Promise<VoiceCallPeerInfo> => {
      const localMatch = users.find((u) => String(u.id) === String(peerUserId));
      if (localMatch) {
        return {
          id: String(localMatch.id),
          username: localMatch.username || 'عضو EVA',
          avatar:
            stripBase64Url(localMatch.avatar || (localMatch as any).avatar_url || '') ||
            DEFAULT_AVATAR,
          handle: localMatch.handle,
        };
      }

      const client = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
      if (client) {
        try {
          const { data } = await client
            .from('eva_users')
            .select('id, username, handle, avatar, avatar_url')
            .eq('id', peerUserId)
            .maybeSingle();

          if (data) {
            return {
              id: String(data.id),
              username: data.username || 'عضو EVA',
              avatar: stripBase64Url(data.avatar || data.avatar_url || '') || DEFAULT_AVATAR,
              handle: data.handle,
            };
          }
        } catch {}
      }

      return {
        id: String(peerUserId),
        username: 'عضو EVA',
        avatar: DEFAULT_AVATAR,
      };
    },
    [users, supabaseConfig]
  );

  // Clear all call state when user logs out
  useEffect(() => {
    if (!currentUser?.id) {
      stopRingingEffects();
      setIncomingCall(null);
      setActiveCall(null);
    }
  }, [currentUser?.id, stopRingingEffects]);

  // 30-Second Auto-Timeout for unanswered ringing calls (both caller and receiver)
  useEffect(() => {
    const ringingCall =
      activeCall?.status === 'ringing'
        ? activeCall
        : incomingCall?.status === 'ringing'
        ? incomingCall
        : null;

    if (!ringingCall) {
      stopRingingEffects();
      return;
    }

    // Play ringtone chime while ringing
    if (!stopRingtoneRef.current) {
      stopRingtoneRef.current = startRingtoneLoop();
    }

    if (ringTimeoutRef.current) {
      clearTimeout(ringTimeoutRef.current);
    }

    ringTimeoutRef.current = setTimeout(async () => {
      stopRingingEffects();
      const client = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
      if (client && ringingCall.id) {
        try {
          await client
            .from('calls')
            .update({ status: 'ended' })
            .eq('id', ringingCall.id);

          void client.channel('public:calls_signaling').send({
            type: 'broadcast',
            event: 'call_status_changed',
            payload: {
              call_id: ringingCall.id,
              caller_id: ringingCall.caller_id,
              receiver_id: ringingCall.receiver_id,
              status: 'ended',
            },
          });
        } catch {}
      }

      setIncomingCall(null);
      setActiveCall(null);
      showToast('لم يتم الرد على المكالمة الصوتية', undefined, 'info');
    }, 30000);

    return () => {
      if (ringTimeoutRef.current) {
        clearTimeout(ringTimeoutRef.current);
        ringTimeoutRef.current = null;
      }
    };
  }, [
    activeCall?.id,
    activeCall?.status,
    incomingCall?.id,
    incomingCall?.status,
    supabaseConfig,
    showToast,
    stopRingingEffects,
  ]);

  // Global Supabase Realtime Listener on `calls` table
  useEffect(() => {
    if (!currentUser?.id) return;

    const client = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (!client) return;

    let isMounted = true;
    const myId = String(currentUser.id);

    const handleIncomingCallRow = async (row: any) => {
      if (!row || !isMounted) return;
      const callRecord: CallSessionRecord = {
        id: String(row.id),
        caller_id: String(row.caller_id),
        receiver_id: String(row.receiver_id),
        status: row.status,
        channel_name: String(row.channel_name),
        created_at: row.created_at,
      };

      if (callRecord.receiver_id !== myId || callRecord.status !== 'ringing') return;

      // Check if receiver has muted calls from this caller
      try {
        const mutedCallUsers = new Set(
          JSON.parse(localStorage.getItem(`eva_mutes_calls_${myId}`) || '[]').map(String)
        );
        if (mutedCallUsers.has(callRecord.caller_id)) return;
      } catch {}

      // Ignore if already in another active call
      if (activeCallRef.current && activeCallRef.current.id !== callRecord.id) return;

      const callerInfo = await resolvePeerProfile(callRecord.caller_id);
      if (!isMounted) return;

      setPeerProfile(callerInfo);
      setIncomingCall(callRecord);
    };

    const handleCallStatusUpdate = (row: any) => {
      if (!row || !isMounted) return;
      const updatedId = String(row.id || row.call_id || '');
      const updatedStatus = row.status as CallSessionRecord['status'];

      const matchesActive =
        activeCallRef.current && String(activeCallRef.current.id) === updatedId;
      const matchesIncoming =
        incomingCallRef.current && String(incomingCallRef.current.id) === updatedId;

      if (!matchesActive && !matchesIncoming) return;

      if (updatedStatus === 'accepted') {
        stopRingingEffects();
        if (matchesActive && activeCallRef.current) {
          setActiveCall({ ...activeCallRef.current, status: 'accepted' });
        }
        if (matchesIncoming && incomingCallRef.current) {
          const acceptedRecord: CallSessionRecord = {
            ...incomingCallRef.current,
            status: 'accepted',
          };
          setIncomingCall(null);
          setActiveCall(acceptedRecord);
        }
      } else if (updatedStatus === 'rejected' || updatedStatus === 'ended') {
        stopRingingEffects();
        if (updatedStatus === 'rejected' && matchesActive) {
          showToast('تم رفض المكالمة الصوتية', undefined, 'info');
        }
        setIncomingCall(null);
        setActiveCall(null);
      }
    };

    // Subscribe to INSERT and UPDATE events on `calls` table + Broadcast fallback
    const callsChannel = client
      .channel('public:calls_signaling')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'calls',
          filter: `receiver_id=eq.${myId}`,
        },
        (payload) => {
          void handleIncomingCallRow(payload.new);
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'calls',
        },
        (payload) => {
          handleCallStatusUpdate(payload.new);
        }
      )
      .on('broadcast', { event: 'incoming_call' }, (payload) => {
        if (payload?.payload) {
          void handleIncomingCallRow(payload.payload);
        }
      })
      .on('broadcast', { event: 'call_status_changed' }, (payload) => {
        if (payload?.payload) {
          handleCallStatusUpdate(payload.payload);
        }
      })
      .subscribe();

    return () => {
      isMounted = false;
      void client.removeChannel(callsChannel);
    };
  }, [currentUser?.id, supabaseConfig, resolvePeerProfile, showToast, stopRingingEffects]);

  // 1. Start Outgoing Voice Call
  const startVoiceCall = useCallback(
    async (receiver: EvaUser) => {
      if (!currentUser?.id) return;
      if (activeCallRef.current || incomingCallRef.current) {
        showToast('أنت في مكالمة بالفعل', undefined, 'info');
        return;
      }

      const client = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
      if (!client) {
        showToast('تعذر الاتصال بالخادم لبدء المكالمة', undefined, 'error');
        return;
      }

      const callId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `call-${Date.now()}`;
      const channelName = `eva_call_${String(currentUser.id).slice(0, 8)}_${String(
        receiver.id
      ).slice(0, 8)}_${Date.now()}`;

      const newCall: CallSessionRecord = {
        id: callId,
        caller_id: String(currentUser.id),
        receiver_id: String(receiver.id),
        status: 'ringing',
        channel_name: channelName,
        created_at: new Date().toISOString(),
      };

      setPeerProfile({
        id: String(receiver.id),
        username: receiver.username || 'عضو EVA',
        avatar:
          stripBase64Url(receiver.avatar || (receiver as any).avatar_url || '') ||
          DEFAULT_AVATAR,
        handle: receiver.handle,
      });
      setActiveCall(newCall);

      try {
        const { data: insertedRow, error } = await client
          .from('calls')
          .insert([
            {
              id: newCall.id,
              caller_id: newCall.caller_id,
              receiver_id: newCall.receiver_id,
              status: 'ringing',
              channel_name: newCall.channel_name,
            },
          ])
          .select('*')
          .maybeSingle();

        if (error) {
          console.warn('Supabase calls insert warning:', error);
        } else if (insertedRow?.id) {
          setActiveCall((prev) => (prev ? { ...prev, id: String(insertedRow.id) } : prev));
        }

        // Also broadcast for 0ms instant notification
        void client.channel('public:calls_signaling').send({
          type: 'broadcast',
          event: 'incoming_call',
          payload: insertedRow || newCall,
        });
      } catch (err) {
        console.error('Error starting voice call:', err);
      }
    },
    [currentUser?.id, supabaseConfig, showToast]
  );

  // 2. Accept Incoming Voice Call
  const acceptIncomingCall = useCallback(async () => {
    const callToAccept = incomingCallRef.current;
    if (!callToAccept) return;

    stopRingingEffects();
    const acceptedCall: CallSessionRecord = {
      ...callToAccept,
      status: 'accepted',
    };

    setIncomingCall(null);
    setActiveCall(acceptedCall);

    const client = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (client) {
      try {
        await client
          .from('calls')
          .update({ status: 'accepted' })
          .eq('id', callToAccept.id);

        void client.channel('public:calls_signaling').send({
          type: 'broadcast',
          event: 'call_status_changed',
          payload: {
            call_id: callToAccept.id,
            caller_id: callToAccept.caller_id,
            receiver_id: callToAccept.receiver_id,
            status: 'accepted',
          },
        });
      } catch (err) {
        console.warn('Error accepting call:', err);
      }
    }
  }, [supabaseConfig, stopRingingEffects]);

  // 3. Decline Incoming Voice Call
  const declineIncomingCall = useCallback(async () => {
    const callToDecline = incomingCallRef.current;
    if (!callToDecline) return;

    stopRingingEffects();
    setIncomingCall(null);

    const client = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (client) {
      try {
        await client
          .from('calls')
          .update({ status: 'rejected' })
          .eq('id', callToDecline.id);

        void client.channel('public:calls_signaling').send({
          type: 'broadcast',
          event: 'call_status_changed',
          payload: {
            call_id: callToDecline.id,
            caller_id: callToDecline.caller_id,
            receiver_id: callToDecline.receiver_id,
            status: 'rejected',
          },
        });
      } catch (err) {
        console.warn('Error declining call:', err);
      }
    }
  }, [supabaseConfig, stopRingingEffects]);

  // 4. End Active Voice Call
  const endActiveCall = useCallback(async () => {
    const currentActive = activeCallRef.current;
    stopRingingEffects();
    setActiveCall(null);
    setIncomingCall(null);

    if (!currentActive) return;

    const client = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (client) {
      try {
        await client
          .from('calls')
          .update({ status: 'ended' })
          .eq('id', currentActive.id);

        void client.channel('public:calls_signaling').send({
          type: 'broadcast',
          event: 'call_status_changed',
          payload: {
            call_id: currentActive.id,
            caller_id: currentActive.caller_id,
            receiver_id: currentActive.receiver_id,
            status: 'ended',
          },
        });
      } catch {}
    }
  }, [supabaseConfig, stopRingingEffects]);

  return (
    <CallContext.Provider
      value={{
        activeCall,
        incomingCall,
        startVoiceCall,
        acceptIncomingCall,
        declineIncomingCall,
        endActiveCall,
      }}
    >
      {children}

      {/* GLOBAL INCOMING CALL OVERLAY MODAL */}
      {incomingCall && !activeCall && (
        <div
          dir="rtl"
          className="fixed inset-0 z-[99995] flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-200 select-none"
        >
          <div className="w-full max-w-sm rounded-3xl bg-zinc-900/95 border border-white/10 p-6 shadow-2xl flex flex-col items-center text-center">
            <div className="relative mb-4">
              <div className="absolute -inset-2 rounded-full border border-emerald-500/40 animate-ping" />
              <img
                src={peerProfile.avatar || DEFAULT_AVATAR}
                alt={peerProfile.username}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  if (e.currentTarget.src !== DEFAULT_AVATAR) {
                    e.currentTarget.src = DEFAULT_AVATAR;
                  }
                }}
                className="relative w-20 h-20 rounded-full object-cover border-2 border-emerald-400/50"
              />
            </div>

            <div className="flex items-center gap-1.5 text-emerald-400 text-xs font-semibold mb-1">
              <PhoneIncoming className="w-3.5 h-3.5 animate-bounce" />
              <span>مكالمة صوتية واردة...</span>
            </div>

            <h3 className="text-lg font-bold text-white">{peerProfile.username}</h3>
            {peerProfile.handle && (
              <p className="text-xs text-zinc-400 mt-0.5" dir="ltr">
                {peerProfile.handle.startsWith('@')
                  ? peerProfile.handle
                  : `@${peerProfile.handle}`}
              </p>
            )}

            <div className="flex items-center justify-center gap-8 w-full mt-7">
              {/* Accept Call Button */}
              <div className="flex flex-col items-center gap-1.5">
                <button
                  type="button"
                  onClick={acceptIncomingCall}
                  className="w-14 h-14 min-w-[56px] min-h-[56px] rounded-full bg-emerald-500 hover:bg-emerald-400 text-white flex items-center justify-center shadow-lg shadow-emerald-500/30 transition-transform active:scale-95 cursor-pointer"
                  title="قبول المكالمة"
                  aria-label="قبول المكالمة"
                >
                  <Phone className="w-6 h-6" />
                </button>
                <span className="text-xs font-medium text-emerald-400">قبول</span>
              </div>

              {/* Decline Call Button */}
              <div className="flex flex-col items-center gap-1.5">
                <button
                  type="button"
                  onClick={declineIncomingCall}
                  className="w-14 h-14 min-w-[56px] min-h-[56px] rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow-lg shadow-rose-600/30 transition-transform active:scale-95 cursor-pointer"
                  title="رفض المكالمة"
                  aria-label="رفض المكالمة"
                >
                  <PhoneOff className="w-6 h-6" />
                </button>
                <span className="text-xs font-medium text-rose-400">رفض</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* FULL-SCREEN ACTIVE / OUTGOING VOICE CALL SCREEN */}
      {activeCall && (
        <VoiceCallScreen
          call={activeCall}
          peerUser={peerProfile}
          isCaller={String(activeCall.caller_id) === String(currentUser?.id)}
          onCallEnded={() => {
            stopRingingEffects();
            setActiveCall(null);
            setIncomingCall(null);
          }}
        />
      )}
    </CallContext.Provider>
  );
};

export const useCall = (): CallContextType => {
  const ctx = useContext(CallContext);
  if (!ctx) {
    throw new Error('useCall must be used within a CallProvider');
  }
  return ctx;
};
