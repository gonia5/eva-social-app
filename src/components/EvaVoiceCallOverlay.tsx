import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Mic,
  MicOff,
  PhoneOff,
  Volume2,
  Volume1,
  RotateCcw,
  User,
} from 'lucide-react';
import { useEvaProfile } from '../context/EvaProfileContext';

export interface EvaVoiceCallOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  userName?: string;
}

type CallStatus = 'connecting' | 'connected' | 'error';

interface CallHistoryItem {
  role: 'user' | 'model';
  text: string;
}

const SPEECH_SILENCE_MS = 650;
const POST_SPEAK_COOLDOWN_MS = 250;
const MIN_UTTERANCE_MS = 300;
const MAX_UTTERANCE_MS = 20000;
const MIN_AUDIO_BYTES = 256;
const AUDIO_BITRATE_BPS = 48000;
const AMBIENT_CALIBRATION_MS = 350;
const FETCH_TIMEOUT_MS = 15000;
const RING_DURATION_MS = 1250;

function formatCallDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function pickSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return 'audio/webm';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    } catch {
      // Try next MIME type
    }
  }
  return 'audio/webm';
}

function getCleanBaseMimeType(mime: string): string {
  const base = (mime || '').split(';')[0].trim().toLowerCase();
  if (base === 'audio/mp4' || base === 'audio/webm') {
    return base;
  }
  return base.includes('mp4') ? 'audio/mp4' : 'audio/webm';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read recorded audio'));
    reader.readAsDataURL(blob);
  });
}

function computeRms(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const v = samples[i];
    sum += v * v;
  }
  return Math.sqrt(sum / samples.length);
}

function isIgnoreSignal(text: string | undefined | null): boolean {
  if (!text) return true;
  const trimmed = text.trim();
  if (!trimmed) return true;
  return /^\[?\s*IGNORE\s*\]?[.!؟،]*$/i.test(trimmed);
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  parentSignal?: AbortSignal,
  timeoutMs = FETCH_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

  const onParentAbort = () => controller.abort();
  if (parentSignal) {
    if (parentSignal.aborted) {
      window.clearTimeout(timeoutId);
      controller.abort();
    } else {
      parentSignal.addEventListener('abort', onParentAbort, { once: true });
    }
  }

  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    window.clearTimeout(timeoutId);
    if (parentSignal) {
      parentSignal.removeEventListener('abort', onParentAbort);
    }
  }
}

export const EvaVoiceCallOverlay: React.FC<EvaVoiceCallOverlayProps> = ({
  isOpen,
  onClose,
  userName,
}) => {
  const { evaName, evaAvatar } = useEvaProfile();
  const [callStatus, setCallStatus] = useState<CallStatus>('connecting');
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeakerOn, setIsSpeakerOn] = useState(true);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [bootNonce, setBootNonce] = useState(0);

  useEffect(() => {
    setAvatarFailed(false);
  }, [evaAvatar]);

  // Core call lifecycle refs
  const callActiveRef = useRef(false);
  const callConnectedRef = useRef(false);
  const isMutedRef = useRef(false);
  const isSpeakerOnRef = useRef(true);
  const turnIdRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const callHistoryRef = useRef<CallHistoryItem[]>([]);

  // Always-on audio engine refs (zero mic restarts)
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const micAnalyserRef = useRef<AnalyserNode | null>(null);
  const outputAnalyserRef = useRef<AnalyserNode | null>(null);
  const outputGainNodeRef = useRef<GainNode | null>(null);
  const activeSourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const fallbackAudioRef = useRef<HTMLAudioElement | null>(null);
  const fallbackBlobUrlRef = useRef<string | null>(null);
  const ringNodesRef = useRef<{ stop: () => void } | null>(null);

  // VAD & MediaRecorder refs
  const rafIdRef = useRef<number | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recorderChunksRef = useRef<Blob[]>([]);
  const recorderMimeRef = useRef<string>('audio/webm');
  const discardOnStopRef = useRef(false);
  const isCapturingRef = useRef(false);
  const isSpeakingOutRef = useRef(false);
  const isProcessingRef = useRef(false);
  const speechStartTimeRef = useRef(0);
  const lastVoiceTimeRef = useRef(0);
  const noiseFloorRef = useRef(0.008);
  const speechThresholdRef = useRef(0.015);
  const postSpeakCooldownUntilRef = useRef(0);

  // Direct DOM refs for 60/120fps GPU sound-reactive portrait rings (zero React re-renders)
  const ring1Ref = useRef<HTMLSpanElement | null>(null);
  const ring2Ref = useRef<HTMLSpanElement | null>(null);
  const ring3Ref = useRef<HTMLSpanElement | null>(null);
  const micRingRef = useRef<HTMLSpanElement | null>(null);
  const portraitGlowRef = useRef<HTMLDivElement | null>(null);
  const smoothedOutputLevelRef = useRef(0);
  const smoothedMicLevelRef = useRef(0);

  isMutedRef.current = isMuted;
  isSpeakerOnRef.current = isSpeakerOn;

  const resetPortraitRings = useCallback(() => {
    smoothedOutputLevelRef.current = 0;
    smoothedMicLevelRef.current = 0;
    const rings = [ring1Ref.current, ring2Ref.current, ring3Ref.current, micRingRef.current];
    rings.forEach((el) => {
      if (el) {
        el.style.transform = 'scale(1)';
        el.style.opacity = '0';
      }
    });
    if (portraitGlowRef.current) {
      portraitGlowRef.current.style.opacity = '0';
      portraitGlowRef.current.style.transform = 'scale(1)';
    }
  }, []);

  const stopRingtone = useCallback(() => {
    if (ringNodesRef.current) {
      try {
        ringNodesRef.current.stop();
      } catch {
        // Ignore oscillator stop errors
      }
      ringNodesRef.current = null;
    }
  }, []);

  const revokeFallbackBlob = useCallback(() => {
    if (fallbackBlobUrlRef.current) {
      try {
        URL.revokeObjectURL(fallbackBlobUrlRef.current);
      } catch {
        // Ignore revoke errors
      }
      fallbackBlobUrlRef.current = null;
    }
  }, []);

  const stopEvaPlayback = useCallback(() => {
    isSpeakingOutRef.current = false;

    const srcNode = activeSourceNodeRef.current;
    activeSourceNodeRef.current = null;
    if (srcNode) {
      try {
        srcNode.onended = null;
        srcNode.stop();
        srcNode.disconnect();
      } catch {
        // Ignore already-stopped node
      }
    }

    const fallbackAudio = fallbackAudioRef.current;
    if (fallbackAudio) {
      try {
        fallbackAudio.onended = null;
        fallbackAudio.onerror = null;
        fallbackAudio.pause();
        fallbackAudio.currentTime = 0;
        fallbackAudio.removeAttribute('src');
        fallbackAudio.load();
      } catch {
        // Ignore audio reset errors
      }
    }

    revokeFallbackBlob();
    resetPortraitRings();
  }, [resetPortraitRings, revokeFallbackBlob]);

  const abortInFlight = useCallback(() => {
    if (abortControllerRef.current) {
      try {
        abortControllerRef.current.abort();
      } catch {
        // Ignore abort errors
      }
      abortControllerRef.current = null;
    }
    isProcessingRef.current = false;
  }, []);

  const cancelActiveCapture = useCallback(() => {
    isCapturingRef.current = false;
    discardOnStopRef.current = true;
    const rec = recorderRef.current;
    recorderRef.current = null;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        // Ignore recorder stop errors
      }
    }
    recorderChunksRef.current = [];
  }, []);

  const playSynthesizedRing = useCallback((ctx: AudioContext) => {
    stopRingtone();
    try {
      const now = ctx.currentTime;
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();

      osc1.type = 'sine';
      osc2.type = 'sine';
      osc1.frequency.setValueAtTime(440, now);
      osc2.frequency.setValueAtTime(480, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.055, now + 0.06);
      gain.gain.setValueAtTime(0.055, now + 0.85);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.18);

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(ctx.destination);

      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 1.22);
      osc2.stop(now + 1.22);

      ringNodesRef.current = {
        stop: () => {
          try {
            gain.gain.cancelScheduledValues(ctx.currentTime);
            gain.gain.setValueAtTime(0.0001, ctx.currentTime);
            osc1.stop();
            osc2.stop();
            osc1.disconnect();
            osc2.disconnect();
            gain.disconnect();
          } catch {
            // Ignore cleanup errors
          }
        },
      };
    } catch {
      // Ignore ringtone synthesis failure
    }
  }, [stopRingtone]);

  // Play ElevenLabs lightweight MP3 audio immediately through Web Audio (with HTMLAudio fallback)
  const playEvaAudioBuffer = useCallback(
    async (arrayBuffer: ArrayBuffer, myTurnId: number) => {
      if (!callActiveRef.current || myTurnId !== turnIdRef.current) return;

      // Ensure no recording is running while Eva speaks (strict echo protection)
      cancelActiveCapture();
      stopEvaPlayback();

      const ctx = audioContextRef.current;
      const gainNode = outputGainNodeRef.current;

      if (ctx && gainNode && ctx.state !== 'closed') {
        try {
          if (ctx.state === 'suspended') {
            await ctx.resume();
          }
          const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
          if (!callActiveRef.current || myTurnId !== turnIdRef.current) return;

          const source = ctx.createBufferSource();
          source.buffer = decoded;
          source.connect(gainNode);

          gainNode.gain.setTargetAtTime(
            isSpeakerOnRef.current ? 1.0 : 0.36,
            ctx.currentTime,
            0.02
          );

          activeSourceNodeRef.current = source;
          isSpeakingOutRef.current = true;

          await new Promise<void>((resolve) => {
            // Safety watchdog so playback promise can never hang indefinitely
            const maxPlaybackMs = Math.max(4000, Math.ceil(decoded.duration * 1000) + 2000);
            const safetyTimer = window.setTimeout(() => {
              if (activeSourceNodeRef.current === source) {
                try {
                  source.stop();
                } catch {}
                activeSourceNodeRef.current = null;
              }
              if (myTurnId === turnIdRef.current) {
                isSpeakingOutRef.current = false;
                postSpeakCooldownUntilRef.current = performance.now() + POST_SPEAK_COOLDOWN_MS;
              }
              resolve();
            }, maxPlaybackMs);

            source.onended = () => {
              window.clearTimeout(safetyTimer);
              if (activeSourceNodeRef.current === source) {
                activeSourceNodeRef.current = null;
              }
              if (myTurnId === turnIdRef.current) {
                isSpeakingOutRef.current = false;
                postSpeakCooldownUntilRef.current = performance.now() + POST_SPEAK_COOLDOWN_MS;
              }
              resolve();
            };
            source.start(0);
          });
          return;
        } catch (decodeErr) {
          console.warn('Web Audio decodeAudioData fallback to HTMLAudio:', decodeErr);
        }
      }

      // Fallback to HTMLAudioElement if Web Audio decoding fails
      if (!callActiveRef.current || myTurnId !== turnIdRef.current) return;

      const blob = new Blob([arrayBuffer], { type: 'audio/mpeg' });
      const blobUrl = URL.createObjectURL(blob);
      revokeFallbackBlob();
      fallbackBlobUrlRef.current = blobUrl;

      const audio = fallbackAudioRef.current || new Audio();
      fallbackAudioRef.current = audio;
      audio.volume = isSpeakerOnRef.current ? 1.0 : 0.38;
      audio.src = blobUrl;

      isSpeakingOutRef.current = true;

      await new Promise<void>((resolve) => {
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(safetyTimer);
          if (myTurnId === turnIdRef.current) {
            isSpeakingOutRef.current = false;
            postSpeakCooldownUntilRef.current = performance.now() + POST_SPEAK_COOLDOWN_MS;
          }
          revokeFallbackBlob();
          resolve();
        };
        const safetyTimer = window.setTimeout(done, 15000);
        audio.onended = done;
        audio.onerror = done;
        audio.play().catch(done);
      });
    },
    [cancelActiveCapture, revokeFallbackBlob, stopEvaPlayback]
  );

  // Synthesize & play text with ElevenLabs Turbo v2.5 (optimize_streaming_latency=2&output_format=mp3_44100_64)
  const speakWithElevenLabs = useCallback(
    async (spokenText: string, myTurnId: number, parentSignal: AbortSignal) => {
      const ttsRes = await fetchWithTimeout(
        '/api/elevenlabs/tts',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: spokenText,
            mode: 'voice_call',
          }),
        },
        parentSignal,
        FETCH_TIMEOUT_MS
      );

      if (!callActiveRef.current || myTurnId !== turnIdRef.current) return;
      if (!ttsRes.ok) {
        const errBody = await ttsRes.text().catch(() => '');
        console.error(`ElevenLabs TTS failed (HTTP ${ttsRes.status}):`, errBody);
        throw new Error(`TTS HTTP ${ttsRes.status}`);
      }

      const audioArrayBuffer = await ttsRes.arrayBuffer();
      if (!callActiveRef.current || myTurnId !== turnIdRef.current) return;
      if (!audioArrayBuffer || audioArrayBuffer.byteLength === 0) {
        console.error('ElevenLabs TTS returned empty audio buffer');
        return;
      }

      await playEvaAudioBuffer(audioArrayBuffer, myTurnId);
    },
    [playEvaAudioBuffer]
  );

  // Full User Audio Pipeline (Gemini -> [IGNORE] guard -> ElevenLabs Turbo v2.5 -> Play) with bulletproof recovery
  const processUserAudio = useCallback(
    async (audioBlob: Blob, mimeType: string) => {
      if (!callActiveRef.current || !callConnectedRef.current) return;
      if (isProcessingRef.current || isSpeakingOutRef.current) return;

      const myTurnId = ++turnIdRef.current;
      const controller = new AbortController();
      abortControllerRef.current = controller;
      isProcessingRef.current = true;

      try {
        const base64Audio = await blobToBase64(audioBlob);
        if (!base64Audio || !callActiveRef.current || myTurnId !== turnIdRef.current) return;

        // Keep strictly text-only history (last 6 turns max) — NEVER store or resend audio blobs
        const historySnapshot = callHistoryRef.current.slice(-6);
        const cleanMime = getCleanBaseMimeType(mimeType);

        const aiRes = await fetchWithTimeout(
          '/api/gemini/eva-chat',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              mode: 'voice_call',
              messages: historySnapshot,
              audioBase64: base64Audio,
              audioMimeType: cleanMime,
              userName: userName || '',
            }),
          },
          controller.signal,
          FETCH_TIMEOUT_MS
        );

        if (!callActiveRef.current || myTurnId !== turnIdRef.current) return;

        const aiData = await aiRes.json().catch(() => null);
        if (!aiRes.ok || !aiData?.success) {
          console.error(`Gemini voice call error (HTTP ${aiRes.status}):`, aiData);
          return;
        }

        const spokenReply = typeof aiData.reply === 'string' ? aiData.reply.trim() : '';

        // [IGNORE] Handler: skip ElevenLabs completely and silently resume listening
        if (aiData.ignored || isIgnoreSignal(spokenReply)) {
          return;
        }

        // Keep strictly last 6 text-only turns in memory (zero audio blobs stored)
        const nextHistory: CallHistoryItem[] = [
          ...historySnapshot,
          { role: 'user', text: '[صوت المتصل]' },
          { role: 'model', text: spokenReply },
        ];
        callHistoryRef.current = nextHistory.slice(-6);

        await speakWithElevenLabs(spokenReply, myTurnId, controller.signal);
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          console.error('Voice call turn error (auto-recovering VAD):', err);
        }
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        // Always release processing lock so VAD can NEVER get permanently stuck
        isProcessingRef.current = false;
        if (myTurnId === turnIdRef.current && isSpeakingOutRef.current) {
          isSpeakingOutRef.current = false;
          resetPortraitRings();
        }
      }
    },
    [resetPortraitRings, speakWithElevenLabs, userName]
  );

  // Start capturing a crystal-clear 48kbps user utterance from the ALREADY-OPEN MediaStream
  const startSpeechCapture = useCallback(
    (nowMs: number) => {
      const stream = mediaStreamRef.current;
      if (
        !stream ||
        !callActiveRef.current ||
        isMutedRef.current ||
        isCapturingRef.current ||
        isSpeakingOutRef.current ||
        isProcessingRef.current
      ) {
        return;
      }

      try {
        const mimeType = pickSupportedAudioMimeType();
        recorderMimeRef.current = mimeType;
        recorderChunksRef.current = [];
        discardOnStopRef.current = false;

        let recorder: MediaRecorder;
        try {
          recorder = new MediaRecorder(stream, {
            mimeType,
            audioBitsPerSecond: AUDIO_BITRATE_BPS,
          });
        } catch {
          try {
            recorder = new MediaRecorder(stream, { audioBitsPerSecond: AUDIO_BITRATE_BPS });
            recorderMimeRef.current = recorder.mimeType || 'audio/webm';
          } catch {
            recorder = new MediaRecorder(stream);
            recorderMimeRef.current = recorder.mimeType || 'audio/webm';
          }
        }

        recorder.ondataavailable = (ev: BlobEvent) => {
          if (ev.data && ev.data.size > 0) {
            recorderChunksRef.current.push(ev.data);
          }
        };

        const startedAt = nowMs;

        recorder.onstop = () => {
          const wasDiscarded = discardOnStopRef.current;
          const chunks = recorderChunksRef.current;
          const finalMime = recorder.mimeType || recorderMimeRef.current || 'audio/webm';
          recorderChunksRef.current = [];

          if (recorderRef.current === recorder) {
            recorderRef.current = null;
          }
          isCapturingRef.current = false;

          if (
            wasDiscarded ||
            !callActiveRef.current ||
            !callConnectedRef.current ||
            chunks.length === 0
          ) {
            return;
          }

          const durationMs = performance.now() - startedAt;
          const cleanBaseMime = getCleanBaseMimeType(finalMime);
          const blob = new Blob(chunks, { type: cleanBaseMime });

          // Only discard ultra-short blips (< 300ms) or empty blobs
          if (durationMs < MIN_UTTERANCE_MS || blob.size < MIN_AUDIO_BYTES) {
            return;
          }

          void processUserAudio(blob, cleanBaseMime);
        };

        recorderRef.current = recorder;
        isCapturingRef.current = true;
        speechStartTimeRef.current = nowMs;
        lastVoiceTimeRef.current = nowMs;
        recorder.start(100);
      } catch (recErr) {
        console.error('MediaRecorder start failed:', recErr);
        isCapturingRef.current = false;
      }
    },
    [processUserAudio]
  );

  const finalizeSpeechCapture = useCallback(() => {
    if (!isCapturingRef.current) return;
    isCapturingRef.current = false;
    discardOnStopRef.current = false;
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        // Ignore stop errors
      }
    }
  }, []);

  // Full deterministic cleanup on hang-up or unmount
  const fullTeardown = useCallback(() => {
    callActiveRef.current = false;
    callConnectedRef.current = false;
    turnIdRef.current += 1;

    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }

    stopRingtone();
    abortInFlight();
    cancelActiveCapture();
    stopEvaPlayback();

    const stream = mediaStreamRef.current;
    mediaStreamRef.current = null;
    if (stream) {
      stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      });
    }

    micAnalyserRef.current = null;
    outputAnalyserRef.current = null;
    outputGainNodeRef.current = null;

    const ctx = audioContextRef.current;
    audioContextRef.current = null;
    if (ctx && ctx.state !== 'closed') {
      ctx.close().catch(() => {});
    }
  }, [abortInFlight, cancelActiveCapture, stopEvaPlayback, stopRingtone]);

  // Tap Avatar to Interrupt Eva cleanly & immediately resume listening
  const handleTapAvatarInterrupt = useCallback(() => {
    if (!callActiveRef.current || !callConnectedRef.current) return;
    if (!isSpeakingOutRef.current && !isProcessingRef.current) return;

    turnIdRef.current += 1;
    abortInFlight();
    stopEvaPlayback();
    cancelActiveCapture();
    postSpeakCooldownUntilRef.current = performance.now() + 80;
  }, [abortInFlight, cancelActiveCapture, stopEvaPlayback]);

  // Boot the continuous voice call engine ONCE when overlay opens
  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    callActiveRef.current = true;
    callConnectedRef.current = false;
    isMutedRef.current = false;
    isSpeakerOnRef.current = true;
    isCapturingRef.current = false;
    isSpeakingOutRef.current = false;
    isProcessingRef.current = false;
    noiseFloorRef.current = 0.012;
    postSpeakCooldownUntilRef.current = 0;
    callHistoryRef.current = [];

    setCallStatus('connecting');
    setIsMuted(false);
    setIsSpeakerOn(true);
    setElapsedSeconds(0);
    setErrorMessage(null);
    resetPortraitRings();

    let timerIntervalId: number | null = null;

    const startCallEngine = async () => {
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          throw new Error('المتصفح لا يدعم المكالمات الصوتية');
        }

        // 1. Request Always-On Microphone ONCE with hardware AEC/NS/AGC
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });

        if (cancelled || !callActiveRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        mediaStreamRef.current = stream;

        // 2. Single Web Audio Context for VAD + Ringtone + Output Analyser & Speaker Gain
        const AudioCtxCtor =
          window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtxCtor();
        audioContextRef.current = ctx;
        if (ctx.state === 'suspended') {
          await ctx.resume().catch(() => {});
        }

        // Mic Analyser chain (never routed to destination)
        const micSource = ctx.createMediaStreamSource(stream);
        const micAnalyser = ctx.createAnalyser();
        micAnalyser.fftSize = 1024;
        micAnalyser.smoothingTimeConstant = 0.25;
        micSource.connect(micAnalyser);
        micAnalyserRef.current = micAnalyser;

        // Eva Output chain (Gain -> Output Analyser -> Destination)
        const outputGain = ctx.createGain();
        outputGain.gain.value = 1.0;
        const outputAnalyser = ctx.createAnalyser();
        outputAnalyser.fftSize = 512;
        outputAnalyser.smoothingTimeConstant = 0.65;
        outputGain.connect(outputAnalyser);
        outputAnalyser.connect(ctx.destination);
        outputGainNodeRef.current = outputGain;
        outputAnalyserRef.current = outputAnalyser;

        // 3. Measure ambient room noise for 350ms to auto-calibrate speechThreshold = Math.max(0.015, ambientRms * 2.2)
        const micSamples = new Float32Array(micAnalyser.fftSize);
        const outSamples = new Float32Array(outputAnalyser.fftSize);

        const calibrateAmbientNoise = async (): Promise<void> => {
          const startedCal = performance.now();
          let sumRms = 0;
          let count = 0;
          while (performance.now() - startedCal < AMBIENT_CALIBRATION_MS && callActiveRef.current && !cancelled) {
            micAnalyser.getFloatTimeDomainData(micSamples);
            sumRms += computeRms(micSamples);
            count += 1;
            await new Promise<void>((resolve) => window.setTimeout(resolve, 25));
          }
          const ambientRms = count > 0 ? Math.min(sumRms / count, 0.04) : 0.008;
          noiseFloorRef.current = ambientRms;
          speechThresholdRef.current = Math.max(0.015, ambientRms * 2.2);
        };

        // Start ambient calibration right away (completes before ringtone ends)
        const calibrationPromise = calibrateAmbientNoise();

        // 4. Start Continuous 60fps Adaptive VAD + Organic Portrait Ring + Subtle Mic Feedback Loop
        const tick = () => {
          if (!callActiveRef.current) return;

          const now = performance.now();

          // A. Organic sound-reactive rings driven strictly by Eva's live voice amplitude
          let outputRms = 0;
          if (isSpeakingOutRef.current && outputAnalyserRef.current) {
            outputAnalyserRef.current.getFloatTimeDomainData(outSamples);
            outputRms = computeRms(outSamples);
          }

          const targetLevel = isSpeakingOutRef.current
            ? Math.min(1, Math.max(0.06, outputRms * 5.8))
            : 0;
          const prevLevel = smoothedOutputLevelRef.current;
          const nextLevel =
            targetLevel > prevLevel
              ? prevLevel * 0.58 + targetLevel * 0.42
              : prevLevel * 0.84 + targetLevel * 0.16;
          smoothedOutputLevelRef.current = nextLevel < 0.004 ? 0 : nextLevel;

          const lv = smoothedOutputLevelRef.current;
          if (ring1Ref.current) {
            ring1Ref.current.style.transform = `scale(${(1 + lv * 0.18).toFixed(3)})`;
            ring1Ref.current.style.opacity = `${(lv * 0.58).toFixed(3)}`;
          }
          if (ring2Ref.current) {
            ring2Ref.current.style.transform = `scale(${(1.06 + lv * 0.34).toFixed(3)})`;
            ring2Ref.current.style.opacity = `${(lv * 0.36).toFixed(3)}`;
          }
          if (ring3Ref.current) {
            ring3Ref.current.style.transform = `scale(${(1.12 + lv * 0.52).toFixed(3)})`;
            ring3Ref.current.style.opacity = `${(lv * 0.2).toFixed(3)}`;
          }
          if (portraitGlowRef.current) {
            portraitGlowRef.current.style.opacity = `${(lv * 0.45).toFixed(3)}`;
            portraitGlowRef.current.style.transform = `scale(${(1 + lv * 0.12).toFixed(3)})`;
          }

          // B. Adaptive Echo-Protected RMS VAD + Subtle Visual Mic Ring Feedback
          let micVoiceFeedbackTarget = 0;

          if (
            callConnectedRef.current &&
            !isMutedRef.current &&
            !isSpeakingOutRef.current &&
            !isProcessingRef.current &&
            now >= postSpeakCooldownUntilRef.current &&
            micAnalyserRef.current
          ) {
            micAnalyserRef.current.getFloatTimeDomainData(micSamples);
            const micRms = computeRms(micSamples);

            const speechThreshold = Math.max(0.015, noiseFloorRef.current * 2.2);
            speechThresholdRef.current = speechThreshold;
            const silenceThreshold = Math.max(0.010, speechThreshold * 0.65);

            if (!isCapturingRef.current) {
              if (micRms <= speechThreshold) {
                // Gently adapt ambient noise floor during silence
                noiseFloorRef.current =
                  noiseFloorRef.current * 0.98 + Math.min(micRms, 0.035) * 0.02;
              } else {
                startSpeechCapture(now);
                micVoiceFeedbackTarget = Math.min(1, Math.max(0.35, (micRms / speechThreshold) * 0.45));
              }
            } else {
              if (micRms >= silenceThreshold) {
                lastVoiceTimeRef.current = now;
                micVoiceFeedbackTarget = Math.min(1, Math.max(0.35, (micRms / speechThreshold) * 0.45));
              } else {
                // Keep subtle soft ring lit while utterance is still open
                micVoiceFeedbackTarget = 0.22;
              }
              const silentForMs = now - lastVoiceTimeRef.current;
              const utterDurationMs = now - speechStartTimeRef.current;

              // End recording after 650ms of continuous silence
              if (silentForMs >= SPEECH_SILENCE_MS || utterDurationMs >= MAX_UTTERANCE_MS) {
                finalizeSpeechCapture();
              }
            }
          }

          // Smoothly illuminate outer mic-feedback ring when your voice is detected (zero text labels)
          const prevMicLv = smoothedMicLevelRef.current;
          const nextMicLv =
            micVoiceFeedbackTarget > prevMicLv
              ? prevMicLv * 0.6 + micVoiceFeedbackTarget * 0.4
              : prevMicLv * 0.85 + micVoiceFeedbackTarget * 0.15;
          smoothedMicLevelRef.current = nextMicLv < 0.005 ? 0 : nextMicLv;

          if (micRingRef.current) {
            const m = smoothedMicLevelRef.current;
            micRingRef.current.style.transform = `scale(${(1.03 + m * 0.14).toFixed(3)})`;
            micRingRef.current.style.opacity = `${(m * 0.65).toFixed(3)}`;
          }

          rafIdRef.current = requestAnimationFrame(tick);
        };

        rafIdRef.current = requestAnimationFrame(tick);

        // 4. Play brief phone ring while pre-fetching Eva's fast Syrian pickup greeting in parallel (with 10s timeout)
        playSynthesizedRing(ctx);

        const greetingTurnId = ++turnIdRef.current;
        const greetingController = new AbortController();
        abortControllerRef.current = greetingController;

        const ringDelayPromise = new Promise<void>((resolve) => {
          window.setTimeout(resolve, RING_DURATION_MS);
        });

        const prepareGreetingPromise = (async (): Promise<{
          replyText: string;
          audioBuf: ArrayBuffer | null;
        }> => {
          try {
            const greetRes = await fetchWithTimeout(
              '/api/gemini/eva-chat',
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  mode: 'voice_call',
                  isCallGreeting: true,
                  userName: userName || '',
                  messages: [],
                }),
              },
              greetingController.signal,
              FETCH_TIMEOUT_MS
            );
            const greetData = await greetRes.json().catch(() => null);
            const replyText =
              greetRes.ok && greetData?.success && greetData?.reply
                ? String(greetData.reply).trim()
                : 'ألو؟ أهلين، كيفك؟';

            const ttsRes = await fetchWithTimeout(
              '/api/elevenlabs/tts',
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  text: replyText,
                  mode: 'voice_call',
                }),
              },
              greetingController.signal,
              FETCH_TIMEOUT_MS
            );

            if (!ttsRes.ok) {
              const errText = await ttsRes.text().catch(() => '');
              console.error(`Greeting TTS failed (HTTP ${ttsRes.status}):`, errText);
              return { replyText, audioBuf: null };
            }
            const audioBuf = await ttsRes.arrayBuffer();
            return { replyText, audioBuf };
          } catch (greetErr) {
            console.error('Greeting preparation error:', greetErr);
            return { replyText: 'ألو، أهلين، كيفك؟', audioBuf: null };
          }
        })();

        const [, , greetingResult] = await Promise.all([
          ringDelayPromise,
          calibrationPromise,
          prepareGreetingPromise,
        ]);

        if (cancelled || !callActiveRef.current || greetingTurnId !== turnIdRef.current) {
          return;
        }

        stopRingtone();
        callConnectedRef.current = true;
        setCallStatus('connected');

        timerIntervalId = window.setInterval(() => {
          setElapsedSeconds((prev) => prev + 1);
        }, 1000);

        if (greetingResult.replyText) {
          callHistoryRef.current = [{ role: 'model', text: greetingResult.replyText }];
        }

        if (greetingResult.audioBuf && greetingResult.audioBuf.byteLength > 0) {
          await playEvaAudioBuffer(greetingResult.audioBuf, greetingTurnId);
        }
      } catch (err: any) {
        if (cancelled || !callActiveRef.current) return;
        console.error('Voice call setup error:', err);
        stopRingtone();
        const errName = String(err?.name || '');
        if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
          setErrorMessage('يرجى السماح بالوصول إلى الميكروفون لإجراء المكالمة');
        } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
          setErrorMessage('لم يتم العثور على ميكروفون متصل');
        } else {
          setErrorMessage('تعذر بدء المكالمة، حاول مرة أخرى');
        }
        setCallStatus('error');
      } finally {
        if (abortControllerRef.current && callConnectedRef.current && !isProcessingRef.current) {
          abortControllerRef.current = null;
        }
      }
    };

    void startCallEngine();

    return () => {
      cancelled = true;
      if (timerIntervalId !== null) {
        window.clearInterval(timerIntervalId);
      }
      fullTeardown();
    };
  }, [
    isOpen,
    bootNonce,
    finalizeSpeechCapture,
    fullTeardown,
    playEvaAudioBuffer,
    playSynthesizedRing,
    resetPortraitRings,
    startSpeechCapture,
    stopRingtone,
    userName,
  ]);

  // Toggle Mic Mute without ever restarting or releasing the MediaStream
  const handleToggleMute = useCallback(() => {
    if (!callActiveRef.current) return;
    const nextMuted = !isMutedRef.current;
    isMutedRef.current = nextMuted;
    setIsMuted(nextMuted);

    const stream = mediaStreamRef.current;
    if (stream) {
      stream.getAudioTracks().forEach((track) => {
        track.enabled = !nextMuted;
      });
    }

    if (nextMuted) {
      cancelActiveCapture();
    }
  }, [cancelActiveCapture]);

  // Toggle Speaker / Earpiece output volume
  const handleToggleSpeaker = useCallback(() => {
    if (!callActiveRef.current) return;
    const nextSpeaker = !isSpeakerOnRef.current;
    isSpeakerOnRef.current = nextSpeaker;
    setIsSpeakerOn(nextSpeaker);

    const ctx = audioContextRef.current;
    const gainNode = outputGainNodeRef.current;
    if (ctx && gainNode && ctx.state !== 'closed') {
      gainNode.gain.setTargetAtTime(nextSpeaker ? 1.0 : 0.36, ctx.currentTime, 0.04);
    }
    if (fallbackAudioRef.current) {
      fallbackAudioRef.current.volume = nextSpeaker ? 1.0 : 0.38;
    }
  }, []);

  const handleRetryCall = useCallback(() => {
    fullTeardown();
    setBootNonce((n) => n + 1);
  }, [fullTeardown]);

  const handleHangUp = useCallback(() => {
    fullTeardown();
    onClose();
  }, [fullTeardown, onClose]);

  if (!isOpen) return null;

  const content = (
    <div
      dir="rtl"
      className="fixed inset-0 z-[96000] bg-zinc-950 text-white flex flex-col items-center justify-between overflow-hidden px-6 pt-[max(3rem,env(safe-area-inset-top))] pb-[max(2.75rem,env(safe-area-inset-bottom))] select-none animate-in fade-in duration-200 gpu-layer"
    >
      {/* Blurred Eva Portrait Backdrop (iOS / WhatsApp Call Style) */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        {!avatarFailed && (
          <img
            src={evaAvatar}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover scale-125 blur-xl opacity-45 saturate-125 gpu-layer"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-black/75 via-zinc-950/60 to-black/92" />
      </div>

      {/* Top Caller Identity & Live Call Duration Timer (Zero AI indicators) */}
      <div className="relative z-10 flex flex-col items-center text-center gap-2 mt-2">
        <h2 className="text-3xl font-bold tracking-tight text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.45)]">
          {evaName}
        </h2>
        {callStatus === 'connecting' ? (
          <span className="text-base font-medium text-white/70">جاري الاتصال...</span>
        ) : callStatus === 'connected' ? (
          <span
            dir="ltr"
            className="text-base font-medium text-white/80 tabular-nums tracking-wider"
          >
            {formatCallDuration(elapsedSeconds)}
          </span>
        ) : (
          <span className="text-sm font-medium text-rose-300">تعذر الاتصال</span>
        )}
      </div>

      {/* Center Focal Portrait (Tap to Interrupt cleanly + Organic Sound-Reactive Rings) */}
      <div className="relative z-10 flex flex-col items-center justify-center my-auto">
        <button
          type="button"
          onClick={handleTapAvatarInterrupt}
          aria-label={evaName}
          className="relative w-56 h-56 flex items-center justify-center focus:outline-none cursor-pointer group"
        >
          {/* Soft ambient glow driven by Eva's voice amplitude */}
          <div
            ref={portraitGlowRef}
            style={{ opacity: 0, transform: 'scale(1)' }}
            className="pointer-events-none absolute inset-6 rounded-full bg-white/20 blur-xl will-change-transform"
          />

          {/* Subtle outer ring that softly illuminates when the mic detects your voice */}
          <span
            ref={micRingRef}
            style={{ opacity: 0, transform: 'scale(1)' }}
            className="pointer-events-none absolute inset-5 rounded-full border-2 border-emerald-300/70 shadow-[0_0_24px_rgba(110,231,183,0.45)] will-change-transform"
          />

          {/* Three organic concentric GPU-composited rings driven by Eva's playback RMS */}
          <span
            ref={ring3Ref}
            style={{ opacity: 0, transform: 'scale(1)' }}
            className="pointer-events-none absolute inset-7 rounded-full border border-white/30 will-change-transform"
          />
          <span
            ref={ring2Ref}
            style={{ opacity: 0, transform: 'scale(1)' }}
            className="pointer-events-none absolute inset-7 rounded-full border border-white/45 will-change-transform"
          />
          <span
            ref={ring1Ref}
            style={{ opacity: 0, transform: 'scale(1)' }}
            className="pointer-events-none absolute inset-7 rounded-full border-2 border-white/65 bg-white/[0.06] will-change-transform"
          />

          {/* Eva Circular Portrait */}
          <div className="relative w-36 h-36 sm:w-44 sm:h-44 rounded-full overflow-hidden ring-2 ring-white/25 shadow-[0_24px_60px_rgba(0,0,0,0.65)] bg-zinc-900 gpu-layer transition-transform duration-150 group-active:scale-95">
            {avatarFailed ? (
              <div className="w-full h-full flex items-center justify-center bg-zinc-800">
                <User className="w-16 h-16 text-white/60" />
              </div>
            ) : (
              <img
                src={evaAvatar}
                alt={evaName}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="w-full h-full object-cover"
              />
            )}
          </div>
        </button>

        {/* Minimal inline recovery only if mic permission / fatal setup fails */}
        {callStatus === 'error' && errorMessage && (
          <div className="mt-6 flex flex-col items-center gap-3 text-center max-w-xs">
            <p className="text-sm text-white/80 leading-relaxed">{errorMessage}</p>
            <button
              type="button"
              onClick={handleRetryCall}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/15 hover:bg-white/20 backdrop-blur-md border border-white/15 text-sm font-medium text-white active:scale-95 transition-transform duration-150 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>إعادة الاتصال</span>
            </button>
          </div>
        )}
      </div>

      {/* Bottom Native Phone Controls (Mute / Speaker / Red Hang-Up) */}
      <div className="relative z-10 w-full max-w-xs">
        <div className="flex items-center justify-around px-3 py-2">
          {/* Mute Mic */}
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={isMuted ? 'إلغاء كتم الصوت' : 'كتم الصوت'}
              aria-pressed={isMuted}
              className={`w-16 h-16 rounded-full flex items-center justify-center backdrop-blur-md border transition-[transform,background-color,color,border-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-90 cursor-pointer ${
                isMuted
                  ? 'bg-white text-zinc-950 border-white shadow-lg'
                  : 'bg-white/15 hover:bg-white/20 text-white border-white/15'
              }`}
            >
              {isMuted ? (
                <MicOff className="w-6 h-6" strokeWidth={2} />
              ) : (
                <Mic className="w-6 h-6" strokeWidth={2} />
              )}
            </button>
            <span className="text-xs font-medium text-white/75">
              {isMuted ? 'مكتوم' : 'كتم'}
            </span>
          </div>

          {/* Speaker Toggle */}
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={handleToggleSpeaker}
              aria-label={isSpeakerOn ? 'إيقاف مكبر الصوت' : 'تشغيل مكبر الصوت'}
              aria-pressed={isSpeakerOn}
              className={`w-16 h-16 rounded-full flex items-center justify-center backdrop-blur-md border transition-[transform,background-color,color,border-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-90 cursor-pointer ${
                isSpeakerOn
                  ? 'bg-white text-zinc-950 border-white shadow-lg'
                  : 'bg-white/15 hover:bg-white/20 text-white border-white/15'
              }`}
            >
              {isSpeakerOn ? (
                <Volume2 className="w-6 h-6" strokeWidth={2} />
              ) : (
                <Volume1 className="w-6 h-6" strokeWidth={2} />
              )}
            </button>
            <span className="text-xs font-medium text-white/75">مكبر الصوت</span>
          </div>

          {/* Red Hang-Up */}
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={handleHangUp}
              aria-label="إنهاء المكالمة"
              className="w-16 h-16 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow-[0_12px_32px_rgba(225,29,72,0.5)] transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-90 cursor-pointer"
            >
              <PhoneOff className="w-6 h-6" strokeWidth={2} />
            </button>
            <span className="text-xs font-medium text-rose-300">إنهاء</span>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' && document.body
    ? createPortal(content, document.body)
    : content;
};

export default EvaVoiceCallOverlay;
