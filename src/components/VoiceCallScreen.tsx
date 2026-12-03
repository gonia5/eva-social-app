import React, { useEffect, useRef, useState, useCallback } from 'react';
import AgoraRTC, {
  IAgoraRTCClient,
  IMicrophoneAudioTrack,
  IAgoraRTCRemoteUser,
} from 'agora-rtc-sdk-ng';
import { Mic, MicOff, PhoneOff, Volume2, VolumeX, RefreshCw } from 'lucide-react';
import { getSupabaseClient, supabase as defaultSupabase } from '../lib/supabase';
import { useEva } from '../context/EvaContext';
import { DEFAULT_USER_AVATAR_SVG } from '../lib/normalize';

export interface CallSessionRecord {
  id: string;
  caller_id: string;
  receiver_id: string;
  status: 'ringing' | 'accepted' | 'rejected' | 'ended';
  channel_name: string;
  created_at?: string;
}

export interface VoiceCallPeerInfo {
  id: string;
  username: string;
  avatar?: string;
  handle?: string;
}

interface VoiceCallScreenProps {
  call: CallSessionRecord;
  peerUser: VoiceCallPeerInfo;
  isCaller: boolean;
  onCallEnded: () => void;
}

const DEFAULT_AVATAR = DEFAULT_USER_AVATAR_SVG;

// Retrieve and sanitize Agora App ID from environment variable or localStorage
const getConfiguredAgoraAppId = (): string => {
  const rawEnv = (import.meta as any).env?.VITE_AGORA_APP_ID;
  if (rawEnv && typeof rawEnv === 'string') {
    const cleaned = rawEnv.replace(/['"\s]/g, '').trim();
    if (cleaned && cleaned !== 'your-agora-app-id' && cleaned !== 'ضع_AGORA_APP_ID_هنا') {
      return cleaned;
    }
  }
  try {
    const stored = localStorage.getItem('eva_agora_app_id');
    if (stored) {
      const cleanedStored = stored.replace(/['"\s]/g, '').trim();
      if (cleanedStored) return cleanedStored;
    }
  } catch {}
  return '';
};

export const VoiceCallScreen: React.FC<VoiceCallScreenProps> = ({
  call,
  peerUser,
  isCaller,
  onCallEnded,
}) => {
  const { supabaseConfig, showToast } = useEva();

  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isSpeakerMuted, setIsSpeakerMuted] = useState(false);
  const [isConnectedToAudio, setIsConnectedToAudio] = useState(false);
  const [remoteUserJoined, setRemoteUserJoined] = useState(false);
  const [micPermissionError, setMicPermissionError] = useState<string | null>(null);
  const [callSeconds, setCallSeconds] = useState(0);
  const [connectionStatusText, setConnectionStatusText] = useState<string>(
    call.status === 'accepted' ? 'جاري ربط الصوت...' : 'جاري الاتصال...'
  );

  const rtcClientRef = useRef<IAgoraRTCClient | null>(null);
  const localAudioTrackRef = useRef<IMicrophoneAudioTrack | null>(null);
  const remoteUsersRef = useRef<Map<string, IAgoraRTCRemoteUser>>(new Map());
  const hasJoinedChannelRef = useRef(false);
  const isCleaningUpRef = useRef(false);
  const isSpeakerMutedRef = useRef(isSpeakerMuted);
  const showToastRef = useRef(showToast);

  isSpeakerMutedRef.current = isSpeakerMuted;
  showToastRef.current = showToast;

  // Format seconds as MM:SS with tabular numerals
  const formatDuration = (totalSeconds: number): string => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  // Idempotent cleanup of Agora microphone track and RTC session
  const cleanupAgoraSession = useCallback(async () => {
    if (isCleaningUpRef.current) return;
    isCleaningUpRef.current = true;

    try {
      if (localAudioTrackRef.current) {
        try {
          localAudioTrackRef.current.stop();
          localAudioTrackRef.current.close();
        } catch {}
        localAudioTrackRef.current = null;
      }

      if (rtcClientRef.current) {
        try {
          rtcClientRef.current.removeAllListeners();
          await rtcClientRef.current.leave();
        } catch {}
        rtcClientRef.current = null;
      }
      remoteUsersRef.current.clear();
      hasJoinedChannelRef.current = false;
    } finally {
      isCleaningUpRef.current = false;
    }
  }, []);

  // Dedicated helper to request microphone permission, create local audio track, and publish it
  const initializeAndPublishLocalMic = useCallback(async (client: IAgoraRTCClient) => {
    setMicPermissionError(null);

    // 1. Check Secure Context & mediaDevices support
    if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const msg = 'المتصفح يتطلب اتصال آمن (HTTPS) للوصول إلى الميكروفون';
      console.error('Microphone initialization failed: navigator.mediaDevices is unavailable.');
      setMicPermissionError(msg);
      setIsMicMuted(true);
      return false;
    }

    try {
      // 2. Clean up any previous local track before creating a new one
      if (localAudioTrackRef.current) {
        try {
          localAudioTrackRef.current.stop();
          localAudioTrackRef.current.close();
        } catch {}
        localAudioTrackRef.current = null;
      }

      // 3. Call AgoraRTC.createMicrophoneAudioTrack() without restrictive hardware constraints
      const microphoneTrack = await AgoraRTC.createMicrophoneAudioTrack();
      localAudioTrackRef.current = microphoneTrack;

      // 4. Publish the local microphone track to the connected Agora channel
      if (client.connectionState === 'CONNECTED' || client.connectionState === 'CONNECTING') {
        await client.publish([microphoneTrack]);
      }

      setIsMicMuted(false);
      setMicPermissionError(null);
      setIsConnectedToAudio(true);
      setConnectionStatusText('متصل الآن');
      return true;
    } catch (err: any) {
      const errName = String(err?.name || err?.code || '');
      const errMsg = String(err?.message || '');
      console.error('Agora createMicrophoneAudioTrack error:', {
        name: errName,
        message: errMsg,
        raw: err,
      });

      setIsMicMuted(true);

      if (
        errName.includes('NotAllowedError') ||
        errName.includes('PERMISSION_DENIED') ||
        errMsg.toLowerCase().includes('permission denied') ||
        errMsg.toLowerCase().includes('notallowederror')
      ) {
        const permMsg = 'تم حظر إذن الميكروفون. يرجى السماح للمتصفح باستخدام الميكروفون ثم الضغط على تفعيل.';
        setMicPermissionError(permMsg);
        showToastRef.current('تم رفض صلاحية الميكروفون', permMsg, 'error');
      } else if (
        errName.includes('NotFoundError') ||
        errName.includes('DEVICE_NOT_FOUND') ||
        errMsg.toLowerCase().includes('device not found')
      ) {
        const devMsg = 'لم يتم العثور على ميكروفون متصل بهذا الجهاز (وضع الاستماع فقط).';
        setMicPermissionError(devMsg);
        showToastRef.current('لا يوجد ميكروفون', devMsg, 'warning');
      } else if (
        errName.includes('NotReadableError') ||
        errMsg.toLowerCase().includes('could not start audio source')
      ) {
        const busyMsg = 'الميكروفون قيد الاستخدام من تطبيق أو تبويب آخر حالياً.';
        setMicPermissionError(busyMsg);
        showToastRef.current('الميكروفون مشغول', busyMsg, 'warning');
      } else {
        const fallbackMsg = 'تعذر تشغيل الميكروفون، اضغط لإعادة المحاولة';
        setMicPermissionError(fallbackMsg);
      }
      return false;
    }
  }, []);

  // Join Agora Voice Channel when call is in 'accepted' state
  useEffect(() => {
    let isMounted = true;

    if (call.status !== 'accepted') {
      setConnectionStatusText(isCaller ? 'جاري الرنين...' : 'جاري الاتصال...');
      return;
    }

    const joinAgoraVoiceChannel = async () => {
      if (hasJoinedChannelRef.current) return;
      hasJoinedChannelRef.current = true;

      const appId = getConfiguredAgoraAppId();
      if (!appId) {
        setConnectionStatusText('متصل (يرجى إضافة VITE_AGORA_APP_ID في ملف .env)');
        setIsConnectedToAudio(true);
        return;
      }

      try {
        setConnectionStatusText('جاري الاتصال بقناة الصوت...');
        AgoraRTC.setLogLevel(2);

        const client = AgoraRTC.createClient({ mode: 'rtc', codec: 'vp8' });
        rtcClientRef.current = client;

        // Listen for remote user publishing audio
        client.on('user-published', async (user, mediaType) => {
          try {
            await client.subscribe(user, mediaType);
            if (mediaType === 'audio' && user.audioTrack) {
              remoteUsersRef.current.set(String(user.uid), user);
              user.audioTrack.setVolume(isSpeakerMutedRef.current ? 0 : 100);
              user.audioTrack.play();
              if (isMounted) {
                setRemoteUserJoined(true);
                setIsConnectedToAudio(true);
                setConnectionStatusText('متصل الآن');
              }
            }
          } catch (subErr) {
            console.error('Error subscribing to remote audio:', subErr);
          }
        });

        client.on('user-unpublished', (user, mediaType) => {
          if (mediaType === 'audio') {
            remoteUsersRef.current.delete(String(user.uid));
          }
        });

        client.on('user-left', (user) => {
          remoteUsersRef.current.delete(String(user.uid));
          if (isMounted) {
            setRemoteUserJoined(false);
          }
        });

        // Step 1: Join the Agora channel using numeric auto-assigned UID (null)
        // Passing null for uid avoids string-UID errors and prevents UID_CONFLICT
        const safeChannelName = String(call.channel_name || `call_${call.id}`).slice(0, 60);
        await client.join(appId, safeChannelName, null, null);

        if (!isMounted) {
          await cleanupAgoraSession();
          return;
        }

        setIsConnectedToAudio(true);
        setConnectionStatusText('متصل الآن');

        // Step 2: Initialize and publish local microphone audio track (isolated from channel join)
        await initializeAndPublishLocalMic(client);
      } catch (joinErr: any) {
        console.error('Agora channel join error:', joinErr);
        hasJoinedChannelRef.current = false;
        if (isMounted) {
          const errMessage = String(joinErr?.message || joinErr?.code || '');
          setConnectionStatusText('تعذر الاتصال بخادم الصوت');
          showToastRef.current(
            'خطأ في الاتصال بخادم Agora',
            errMessage.includes('INVALID_VENDOR_KEY') || errMessage.includes('CAN_NOT_GET_GATEWAY_SERVER')
              ? 'تأكد من صحة VITE_AGORA_APP_ID وأن المشروع في وضع Testing Mode (App ID Only)'
              : errMessage || 'تحقق من اتصال الإنترنت وإعدادات Agora',
            'error'
          );
        }
      }
    };

    void joinAgoraVoiceChannel();

    return () => {
      isMounted = false;
    };
  }, [call.status, call.channel_name, call.id, isCaller, cleanupAgoraSession, initializeAndPublishLocalMic]);

  // Cleanup Agora tracks when component unmounts
  useEffect(() => {
    return () => {
      void cleanupAgoraSession();
    };
  }, [cleanupAgoraSession]);

  // Call Duration Timer once call status is 'accepted'
  useEffect(() => {
    if (call.status !== 'accepted') {
      setCallSeconds(0);
      return;
    }

    const interval = setInterval(() => {
      setCallSeconds((prev) => prev + 1);
    }, 1000);

    return () => clearInterval(interval);
  }, [call.status]);

  // Toggle Microphone Mute / Unmute (or re-request microphone permission on user gesture if not yet created)
  const handleToggleMic = async () => {
    if (!localAudioTrackRef.current && rtcClientRef.current) {
      await initializeAndPublishLocalMic(rtcClientRef.current);
      return;
    }

    const nextMuted = !isMicMuted;
    setIsMicMuted(nextMuted);

    if (localAudioTrackRef.current) {
      try {
        await localAudioTrackRef.current.setEnabled(!nextMuted);
      } catch (err) {
        console.warn('Error toggling microphone track:', err);
      }
    }
  };

  // Toggle Speaker Output Volume
  const handleToggleSpeaker = () => {
    const nextSpeakerMuted = !isSpeakerMuted;
    setIsSpeakerMuted(nextSpeakerMuted);

    remoteUsersRef.current.forEach((remoteUser) => {
      try {
        remoteUser.audioTrack?.setVolume(nextSpeakerMuted ? 0 : 100);
      } catch {}
    });
  };

  // End Call: Update Supabase `calls` table status to 'ended' and close screen for both users
  const handleEndCall = async () => {
    await cleanupAgoraSession();

    const sb = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (sb && call.id) {
      try {
        await sb
          .from('calls')
          .update({ status: 'ended' })
          .eq('id', call.id);

        void sb.channel('public:calls_signaling').send({
          type: 'broadcast',
          event: 'call_status_changed',
          payload: {
            call_id: call.id,
            caller_id: call.caller_id,
            receiver_id: call.receiver_id,
            status: 'ended',
          },
        });
      } catch (err) {
        console.warn('Error updating call status to ended:', err);
      }
    }

    onCallEnded();
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[99990] flex flex-col justify-between items-center bg-gradient-to-b from-zinc-950 via-[#0d0b18] to-black text-white px-6 py-12 select-none overflow-hidden"
    >
      {/* Subtle Ambient Background Glow */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
        <div
          className={`w-72 h-72 rounded-full blur-3xl transition-opacity duration-700 ${
            call.status === 'accepted'
              ? 'bg-emerald-500/15 opacity-100'
              : 'bg-blue-500/15 opacity-80'
          }`}
        />
      </div>

      {/* Top Status Header */}
      <div className="relative z-10 flex flex-col items-center gap-1.5 mt-2">
        <span className="text-xs font-medium text-zinc-400 tracking-wide">
          مكالمة صوتية مشفرة · Eva Voice
        </span>
        {call.status === 'accepted' && (
          <span className="text-xs font-medium text-emerald-400">
            {remoteUserJoined || isConnectedToAudio ? 'جودة صوت عالية HD' : connectionStatusText}
          </span>
        )}
      </div>

      {/* Center Peer Avatar, Name & Call Timer */}
      <div className="relative z-10 flex flex-col items-center justify-center my-auto">
        <div className="relative flex items-center justify-center mb-6">
          <div
            className={`absolute w-40 h-40 rounded-full border transition-all duration-700 ${
              call.status === 'accepted'
                ? 'border-emerald-500/25 scale-110'
                : 'border-blue-400/25 animate-ping'
            }`}
          />
          <div
            className={`absolute w-36 h-36 rounded-full border ${
              call.status === 'accepted'
                ? 'border-emerald-500/40'
                : 'border-blue-400/30'
            }`}
          />

          <div className="relative w-32 h-32 rounded-full overflow-hidden border-2 border-white/15 bg-zinc-900 shadow-2xl">
            <img
              src={peerUser.avatar || DEFAULT_AVATAR}
              alt={peerUser.username}
              referrerPolicy="no-referrer"
              onError={(e) => {
                if (e.currentTarget.src !== DEFAULT_AVATAR) {
                  e.currentTarget.src = DEFAULT_AVATAR;
                }
              }}
              className="w-full h-full object-cover"
            />
          </div>
        </div>

        <h2 className="text-2xl font-bold text-white tracking-tight text-center">
          {peerUser.username || 'عضو EVA'}
        </h2>

        {peerUser.handle && (
          <span className="text-xs text-zinc-400 mt-1" dir="ltr">
            {peerUser.handle.startsWith('@') ? peerUser.handle : `@${peerUser.handle}`}
          </span>
        )}

        {/* Call Timer or Ringing Status */}
        <div className="mt-4 flex flex-col items-center gap-2">
          {call.status === 'accepted' ? (
            <span
              className="text-xl font-mono font-semibold text-emerald-400 tracking-wider tabular-nums"
              dir="ltr"
            >
              {formatDuration(callSeconds)}
            </span>
          ) : (
            <span className="text-sm font-medium text-zinc-300">
              {connectionStatusText}
            </span>
          )}

          {/* Actionable Microphone Permission Recovery Banner if blocked */}
          {micPermissionError && (
            <div className="mt-3 max-w-xs px-4 py-2.5 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex flex-col items-center gap-2 text-center">
              <p className="text-xs text-amber-200 leading-relaxed">{micPermissionError}</p>
              {rtcClientRef.current && (
                <button
                  type="button"
                  onClick={() => {
                    if (rtcClientRef.current) {
                      void initializeAndPublishLocalMic(rtcClientRef.current);
                    }
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>تفعيل الميكروفون</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Ergonomic Control Dock (Natural Thumb Zone) */}
      <div className="relative z-10 w-full max-w-xs">
        <div className="flex items-center justify-around px-6 py-4 rounded-3xl bg-zinc-900/75 backdrop-blur-md gpu-layer border border-white/10 shadow-2xl">
          {/* Mute / Unmute Microphone Button */}
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={handleToggleMic}
              className={`w-14 h-14 min-w-[56px] min-h-[56px] rounded-full flex items-center justify-center transition-all duration-150 active:scale-95 cursor-pointer ${
                isMicMuted
                  ? 'bg-white text-zinc-950 shadow-lg'
                  : 'bg-white/10 hover:bg-white/20 text-white'
              }`}
              title={isMicMuted ? 'إلغاء كتم الميكروفون' : 'كتم الميكروفون'}
              aria-label={isMicMuted ? 'إلغاء كتم الميكروفون' : 'كتم الميكروفون'}
            >
              {isMicMuted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
            </button>
            <span className="text-[11px] font-medium text-zinc-300 whitespace-nowrap">
              {isMicMuted ? 'مكتوم' : 'الميكروفون'}
            </span>
          </div>

          {/* Red End Call Button */}
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={handleEndCall}
              className="w-16 h-16 min-w-[64px] min-h-[64px] rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow-lg shadow-rose-600/40 transition-all duration-150 active:scale-95 cursor-pointer"
              title="إنهاء المكالمة"
              aria-label="إنهاء المكالمة"
            >
              <PhoneOff className="w-7 h-7" />
            </button>
            <span className="text-[11px] font-semibold text-rose-400 whitespace-nowrap">
              إنهاء
            </span>
          </div>

          {/* Speaker Volume Toggle Button */}
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={handleToggleSpeaker}
              className={`w-14 h-14 min-w-[56px] min-h-[56px] rounded-full flex items-center justify-center transition-all duration-150 active:scale-95 cursor-pointer ${
                isSpeakerMuted
                  ? 'bg-white text-zinc-950 shadow-lg'
                  : 'bg-white/10 hover:bg-white/20 text-white'
              }`}
              title={isSpeakerMuted ? 'تشغيل السماعة' : 'كتم السماعة'}
              aria-label={isSpeakerMuted ? 'تشغيل السماعة' : 'كتم السماعة'}
            >
              {isSpeakerMuted ? (
                <VolumeX className="w-6 h-6" />
              ) : (
                <Volume2 className="w-6 h-6" />
              )}
            </button>
            <span className="text-[11px] font-medium text-zinc-300 whitespace-nowrap">
              {isSpeakerMuted ? 'صامت' : 'السماعة'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
