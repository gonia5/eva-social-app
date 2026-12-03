import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  X,
  RefreshCw,
  Zap,
  ZapOff,
  Grid3X3,
  Timer,
  Sparkles,
  Image as ImageIcon,
  Send,
  RotateCcw,
  Camera,
  Loader2,
  Volume2,
  VolumeX,
  Sun,
  Smartphone,
} from 'lucide-react';
import { moderateMediaBeforeUpload } from '../lib/mediaModeration';
import { containsProfanity } from '../lib/profanityFilter';
import { getSupabaseClient, supabase as defaultSupabase } from '../lib/supabase';
import { uploadImageToCloudinary, uploadVideoToCloudinary } from '../services/cloudinaryService';
import {
  AR_FACE_LENSES,
  ArFaceLensRenderer,
  ArLensId,
  FaceLandmarkerLike,
  VideoCropRect,
  ensureFaceLandmarkerLoaded,
  isFaceLandmarkerReady,
} from '../lib/arFaceLenses';
import {
  ALL_BISHO_CAMERA_FILTERS,
  BISHO_LIVE_EFFECTS,
  BishoCanvasCompositor,
  BishoFilterId,
  BishoLiveEffectId,
  bakeBishoPhotoToFile,
  renderBishoPhotoToCanvas,
} from '../lib/bishoSignatureEffects';
import { BishoFilterBar } from './BishoFilterBar';

// Lightweight handoff for opening BishoCamera immediately when tapping a quick camera icon on a chat list row
const PENDING_CAMERA_CHAT_KEY = 'bisho_pending_auto_camera_chat_id';

export function requestAutoOpenCameraForChat(partnerId: string): void {
  const cleanId = String(partnerId || '').trim();
  if (!cleanId) return;
  try {
    sessionStorage.setItem(
      PENDING_CAMERA_CHAT_KEY,
      JSON.stringify({ partnerId: cleanId, ts: Date.now() })
    );
  } catch {
    // ignore storage errors
  }
}

export function consumeAutoOpenCameraForChat(partnerId: string): boolean {
  const cleanId = String(partnerId || '').trim();
  if (!cleanId) return false;
  try {
    const raw = sessionStorage.getItem(PENDING_CAMERA_CHAT_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    const isFresh = parsed?.ts && Date.now() - Number(parsed.ts) < 15_000;
    if (isFresh && String(parsed?.partnerId || '').trim() === cleanId) {
      sessionStorage.removeItem(PENDING_CAMERA_CHAT_KEY);
      return true;
    }
    if (!isFresh) {
      sessionStorage.removeItem(PENDING_CAMERA_CHAT_KEY);
    }
  } catch {
    // ignore storage errors
  }
  return false;
}

const MAX_VIDEO_DURATION_SEC = 30;
const JPEG_CAPTURE_QUALITY = 0.92;
const ZOOM_PRESETS = [1, 2, 3] as const;
const TIMER_OPTIONS = [0, 3, 10] as const;

type TimerOption = (typeof TIMER_OPTIONS)[number];
type CaptureMode = 'photo' | 'video';
type EffectsTrayTab = 'filters' | 'effects' | 'lenses';

interface ExtendedMediaTrackCapabilities extends MediaTrackCapabilities {
  zoom?: { min: number; max: number; step?: number };
  torch?: boolean;
  focusMode?: string[];
  exposureMode?: string[];
  exposureCompensation?: { min: number; max: number; step?: number };
}

interface ExtendedMediaTrackConstraintSet extends MediaTrackConstraintSet {
  zoom?: number;
  torch?: boolean;
  focusMode?: string;
  exposureMode?: string;
  exposureCompensation?: number;
}

export interface BishoCameraProps {
  isOpen: boolean;
  onClose: () => void;
  recipientLabel: string;
  currentUserId?: string;
  supabaseConfig?: any;
  onMediaSent: (payload: {
    mediaUrl: string;
    mediaType: 'image' | 'video';
    caption: string;
    file: File;
  }) => Promise<void> | void;
  onMediaBlocked: (blockedPlaceholder: string, reasonAr: string) => void;
  onErrorToast?: (title: string, description?: string) => void;
}

interface CapturedMediaState {
  file: File;
  previewUrl: string;
  mediaType: 'image' | 'video';
  fromCamera?: boolean;
}

interface FocusOverlayState {
  id: number;
  x: number;
  y: number;
}

function computeCoverCrop(
  videoW: number,
  videoH: number,
  targetW: number,
  targetH: number,
  zoomScale: number
): VideoCropRect {
  const targetAspect = targetW / Math.max(1, targetH);
  const sourceAspect = videoW / Math.max(1, videoH);

  let baseCropW = videoW;
  let baseCropH = videoH;
  if (sourceAspect > targetAspect) {
    baseCropW = videoH * targetAspect;
  } else {
    baseCropH = videoW / targetAspect;
  }

  const effectiveZoom = Math.max(1, zoomScale);
  const cropW = Math.max(2, baseCropW / effectiveZoom);
  const cropH = Math.max(2, baseCropH / effectiveZoom);
  const sx = (videoW - cropW) * 0.5;
  const sy = (videoH - cropH) * 0.5;

  return { sx, sy, cropW, cropH };
}

function triggerHaptic(ms = 15): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // ignore unsupported vibrate
  }
}

async function uploadCameraFileToStorage(
  file: File,
  mediaType: 'image' | 'video',
  userId?: string,
  supabaseConfig?: any
): Promise<string> {
  const client = defaultSupabase || getSupabaseClient(supabaseConfig) || getSupabaseClient();
  const safeUid = String(userId || 'anon').replace(/[^a-zA-Z0-9_-]/g, '') || 'anon';
  const ext =
    mediaType === 'video'
      ? file.type.includes('mp4')
        ? 'mp4'
        : 'webm'
      : file.type.includes('png')
      ? 'png'
      : 'jpg';
  const prefix = mediaType === 'video' ? 'bisho_cam_video_' : 'bisho_cam_photo_';
  const filePath = `${safeUid}/${prefix}${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;

  if (client) {
    const candidateBuckets =
      mediaType === 'video'
        ? ['chat_media', 'chat_images', 'posts', 'stories']
        : ['chat_images', 'chat_media', 'posts', 'stories'];

    for (const bucket of candidateBuckets) {
      try {
        const { error } = await client.storage.from(bucket).upload(filePath, file, {
          contentType: file.type || (mediaType === 'video' ? 'video/webm' : 'image/jpeg'),
          upsert: true,
        });
        if (!error) {
          const { data } = client.storage.from(bucket).getPublicUrl(filePath);
          if (data?.publicUrl) {
            return mediaType === 'video' && ext === 'webm'
              ? `${data.publicUrl}#bisho_video`
              : data.publicUrl;
          }
        }
      } catch {
        // Try next bucket seamlessly
      }
    }
  }

  const cloudUrl =
    mediaType === 'video'
      ? await uploadVideoToCloudinary(file)
      : await uploadImageToCloudinary(file);
  if (cloudUrl) return cloudUrl;

  throw new Error('تعذر رفع الملف إلى التخزين السحابي، يرجى المحاولة مجدداً');
}

export const BishoCamera: React.FC<BishoCameraProps> = ({
  isOpen,
  onClose,
  recipientLabel,
  currentUserId,
  supabaseConfig,
  onMediaSent,
  onMediaBlocked,
  onErrorToast,
}) => {
  // Core camera states
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [captureMode, setCaptureMode] = useState<CaptureMode>('photo');
  const [activeFilterId, setActiveFilterId] = useState<BishoFilterId>('natural');
  const [filterIntensity, setFilterIntensity] = useState<number>(100);
  const [activeEffectId, setActiveEffectId] = useState<BishoLiveEffectId>('none');
  const [activeLensId, setActiveLensId] = useState<ArLensId>('none');
  const [showFiltersTray, setShowFiltersTray] = useState<boolean>(false);
  const [trayTab, setTrayTab] = useState<EffectsTrayTab>('filters');
  const [filterHudLabel, setFilterHudLabel] = useState<string | null>(null);

  // Post-capture & Gallery photo pre-send BISHO editor states
  const [previewFilterId, setPreviewFilterId] = useState<BishoFilterId>('natural');
  const [previewIntensity, setPreviewIntensity] = useState<number>(100);
  const [previewStudioFrame, setPreviewStudioFrame] = useState<boolean>(false);
  const [showPreviewFilterBar, setShowPreviewFilterBar] = useState<boolean>(false);

  // AR Face Lenses lazy-loading & interactive hint state
  const [isArLoading, setIsArLoading] = useState<boolean>(false);
  const [lensPromptText, setLensPromptText] = useState<string | null>(null);

  // Zoom & exposure states
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [cssZoomScale, setCssZoomScale] = useState<number>(1);
  const [exposure, setExposure] = useState<number>(0); // -1 to +1
  const [focusOverlay, setFocusOverlay] = useState<FocusOverlayState | null>(null);
  const [focusContracted, setFocusContracted] = useState<boolean>(false);
  const [isAdjustingExposure, setIsAdjustingExposure] = useState<boolean>(false);

  // Side-rail toggles
  const [flashEnabled, setFlashEnabled] = useState<boolean>(false);
  const [showGrid, setShowGrid] = useState<boolean>(false);
  const [timerSec, setTimerSec] = useState<TimerOption>(0);
  const [countdownRemaining, setCountdownRemaining] = useState<number | null>(null);

  // Micro-interaction visual feedback states
  const [isScreenFlashing, setIsScreenFlashing] = useState<boolean>(false);
  const [isCaptureBlink, setIsCaptureBlink] = useState<boolean>(false);
  const [isShutterPressed, setIsShutterPressed] = useState<boolean>(false);
  const [flipSpinDeg, setFlipSpinDeg] = useState<number>(0);

  // Stream & fallback status
  const [cameraState, setCameraState] = useState<'starting' | 'ready' | 'fallback'>('starting');
  const [fallbackReason, setFallbackReason] = useState<string>('');

  // Video recording state
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordingElapsedMs, setRecordingElapsedMs] = useState<number>(0);

  // Preview & send state
  const [capturedMedia, setCapturedMedia] = useState<CapturedMediaState | null>(null);
  const [caption, setCaption] = useState<string>('');
  const [isPreviewMuted, setIsPreviewMuted] = useState<boolean>(false);
  const [isSending, setIsSending] = useState<boolean>(false);

  // Refs for hardware tracks, unified canvas, AR engine, timers & gestures
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewfinderRef = useRef<HTMLDivElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const tempAudioStreamRef = useRef<MediaStream | null>(null);
  const recordingCanvasStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordingStartTsRef = useRef<number>(0);
  const recordingRafRef = useRef<number | null>(null);
  const renderLoopRafRef = useRef<number | null>(null);
  const isRecordingRef = useRef<boolean>(false);

  // MediaPipe FaceLandmarker & BISHO Signature Compositor refs
  const landmarkerRef = useRef<FaceLandmarkerLike | null>(null);
  const arRendererRef = useRef<ArFaceLensRenderer>(new ArFaceLensRenderer());
  const bishoCompositorRef = useRef<BishoCanvasCompositor>(new BishoCanvasCompositor());
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewLoadedImgRef = useRef<HTMLImageElement | null>(null);
  const lastVideoTimeRef = useRef<number>(-1);
  const lastDetectTsRef = useRef<number>(0);
  const lastDetectionRef = useRef<any>(null);
  const lensPromptTimerRef = useRef<number | null>(null);
  const mouthHintDismissedRef = useRef<boolean>(false);

  const hardwareZoomRangeRef = useRef<{ min: number; max: number } | null>(null);
  const hardwareExposureRangeRef = useRef<{ min: number; max: number } | null>(null);
  const supportsTorchRef = useRef<boolean>(false);

  const focusHideTimerRef = useRef<number | null>(null);
  const filterHudTimerRef = useRef<number | null>(null);
  const countdownIntervalRef = useRef<number | null>(null);
  const singleTapTimerRef = useRef<number | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const lastTouchTsRef = useRef<number>(0);

  // Viewfinder touch gesture refs
  const pinchStartRef = useRef<{ dist: number; startZoom: number } | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number; time: number; moved: boolean } | null>(null);
  const exposureDragStartRef = useRef<{ y: number; startExposure: number } | null>(null);
  const modeSwipeStartXRef = useRef<number | null>(null);

  // Shutter press-and-hold refs
  const holdRecordTimerRef = useRef<number | null>(null);
  const startedViaHoldRef = useRef<boolean>(false);
  const shutterPointerActiveRef = useRef<boolean>(false);

  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const startRequestIdRef = useRef<number>(0);
  const capturedMediaRef = useRef<CapturedMediaState | null>(null);
  const zoomLevelRef = useRef<number>(1);
  const cssZoomScaleRef = useRef<number>(1);
  const exposureRef = useRef<number>(0);
  const facingModeRef = useRef<'user' | 'environment'>('user');
  const activeFilterIndexRef = useRef<number>(0);
  const activeFilterIdRef = useRef<BishoFilterId>('natural');
  const filterIntensityRef = useRef<number>(100);
  const activeEffectIdRef = useRef<BishoLiveEffectId>('none');
  const activeLensIdRef = useRef<ArLensId>('none');
  const trayTabRef = useRef<EffectsTrayTab>('filters');

  useEffect(() => {
    capturedMediaRef.current = capturedMedia;
  }, [capturedMedia]);

  useEffect(() => {
    zoomLevelRef.current = zoomLevel;
  }, [zoomLevel]);

  useEffect(() => {
    cssZoomScaleRef.current = cssZoomScale;
  }, [cssZoomScale]);

  useEffect(() => {
    exposureRef.current = exposure;
  }, [exposure]);

  useEffect(() => {
    facingModeRef.current = facingMode;
  }, [facingMode]);

  useEffect(() => {
    activeFilterIdRef.current = activeFilterId;
  }, [activeFilterId]);

  useEffect(() => {
    filterIntensityRef.current = filterIntensity;
  }, [filterIntensity]);

  useEffect(() => {
    activeEffectIdRef.current = activeEffectId;
  }, [activeEffectId]);

  useEffect(() => {
    activeLensIdRef.current = activeLensId;
    if (activeLensId === 'none') {
      lastDetectionRef.current = null;
      arRendererRef.current.reset();
    }
  }, [activeLensId]);

  useEffect(() => {
    trayTabRef.current = trayTab;
  }, [trayTab]);

  const activeFilterIndex = useMemo(
    () => Math.max(0, ALL_BISHO_CAMERA_FILTERS.findIndex((f) => f.id === activeFilterId)),
    [activeFilterId]
  );

  useEffect(() => {
    activeFilterIndexRef.current = activeFilterIndex;
  }, [activeFilterIndex]);

  // Reset post-capture photo editor whenever capturedMedia changes & load image into canvas preview
  useEffect(() => {
    setPreviewFilterId('natural');
    setPreviewIntensity(100);
    setPreviewStudioFrame(false);
    setShowPreviewFilterBar(Boolean(capturedMedia && !capturedMedia.fromCamera && capturedMedia.mediaType === 'image'));
    previewLoadedImgRef.current = null;

    if (!capturedMedia || capturedMedia.mediaType !== 'image') return;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      previewLoadedImgRef.current = img;
      if (previewCanvasRef.current) {
        renderBishoPhotoToCanvas(previewCanvasRef.current, img, {
          filterId: 'natural',
          intensity: 100,
          studioFrame: false,
        });
      }
    };
    img.src = capturedMedia.previewUrl;
    return () => {
      cancelled = true;
    };
  }, [capturedMedia]);

  // Re-render post-capture/gallery photo preview canvas smoothly when BISHO filter/intensity/frame changes
  useEffect(() => {
    const img = previewLoadedImgRef.current;
    const canvas = previewCanvasRef.current;
    if (!img || !canvas || !capturedMedia || capturedMedia.mediaType !== 'image') return;
    renderBishoPhotoToCanvas(canvas, img, {
      filterId: previewFilterId,
      intensity: previewIntensity,
      studioFrame: previewStudioFrame,
    });
  }, [capturedMedia, previewFilterId, previewIntensity, previewStudioFrame]);

  const clearRecordingLoop = useCallback(() => {
    if (recordingRafRef.current !== null) {
      window.cancelAnimationFrame(recordingRafRef.current);
      recordingRafRef.current = null;
    }
  }, []);

  const stopRenderLoop = useCallback(() => {
    if (renderLoopRafRef.current !== null) {
      window.cancelAnimationFrame(renderLoopRafRef.current);
      renderLoopRafRef.current = null;
    }
  }, []);

  const clearCountdown = useCallback(() => {
    if (countdownIntervalRef.current !== null) {
      window.clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
    setCountdownRemaining(null);
  }, []);

  const clearLensPrompt = useCallback(() => {
    if (lensPromptTimerRef.current !== null) {
      window.clearTimeout(lensPromptTimerRef.current);
      lensPromptTimerRef.current = null;
    }
    setLensPromptText(null);
  }, []);

  const stopTempAudioTracks = useCallback(() => {
    const audioStream = tempAudioStreamRef.current;
    if (audioStream) {
      audioStream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      tempAudioStreamRef.current = null;
    }

    const recCanvasStream = recordingCanvasStreamRef.current;
    if (recCanvasStream) {
      recCanvasStream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      recordingCanvasStreamRef.current = null;
    }
  }, []);

  const revokePreviewUrl = useCallback((media?: CapturedMediaState | null) => {
    if (media?.previewUrl && media.previewUrl.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(media.previewUrl);
      } catch {
        // ignore
      }
    }
  }, []);

  const stopAllTracks = useCallback(() => {
    stopRenderLoop();
    clearRecordingLoop();
    clearCountdown();
    clearLensPrompt();
    arRendererRef.current.reset();
    lastDetectionRef.current = null;
    lastVideoTimeRef.current = -1;

    if (holdRecordTimerRef.current !== null) {
      window.clearTimeout(holdRecordTimerRef.current);
      holdRecordTimerRef.current = null;
    }

    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.ondataavailable = null;
        recorder.onstop = null;
        recorder.stop();
      } catch {
        // ignore
      }
    }
    mediaRecorderRef.current = null;
    isRecordingRef.current = false;
    setIsRecording(false);
    setRecordingElapsedMs(0);

    stopTempAudioTracks();

    const stream = streamRef.current;
    if (stream) {
      stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }

    if (videoRef.current) {
      try {
        videoRef.current.pause();
        videoRef.current.srcObject = null;
      } catch {
        // ignore
      }
    }
  }, [stopRenderLoop, clearRecordingLoop, clearCountdown, clearLensPrompt, stopTempAudioTracks]);

  // Lazy-load MediaPipe FaceLandmarker ONLY when user opens AR Lenses tab or selects a lens
  const triggerLazyLoadArLenses = useCallback(async () => {
    if (landmarkerRef.current) return;
    if (isFaceLandmarkerReady()) {
      try {
        landmarkerRef.current = await ensureFaceLandmarkerLoaded();
      } catch {
        // handled below
      }
      return;
    }

    setIsArLoading(true);
    try {
      const lm = await ensureFaceLandmarkerLoaded();
      landmarkerRef.current = lm;
    } catch (err) {
      console.error('[BishoCamera] Failed to initialize FaceLandmarker:', err);
      onErrorToast?.('تعذر تجهيز عدسات الوجه', 'تحقق من اتصال الإنترنت ثم حاول مجدداً');
    } finally {
      setIsArLoading(false);
    }
  }, [onErrorToast]);

  const handleSelectLens = useCallback(
    (lensId: ArLensId, showHud = false) => {
      triggerHaptic(10);
      setActiveLensId(lensId);
      activeLensIdRef.current = lensId;
      arRendererRef.current.reset();
      clearLensPrompt();
      mouthHintDismissedRef.current = false;

      const def = AR_FACE_LENSES.find((l) => l.id === lensId);
      if (showHud && def) {
        setFilterHudLabel(lensId === 'none' ? 'بدون عدسة' : `${def.emoji} ${def.label}`);
        if (filterHudTimerRef.current !== null) {
          window.clearTimeout(filterHudTimerRef.current);
        }
        filterHudTimerRef.current = window.setTimeout(() => {
          setFilterHudLabel(null);
        }, 1050);
      }

      if (lensId !== 'none') {
        void triggerLazyLoadArLenses();
        if (def?.hintAr) {
          setLensPromptText(def.hintAr);
          lensPromptTimerRef.current = window.setTimeout(() => {
            setLensPromptText(null);
            mouthHintDismissedRef.current = true;
          }, 5000);
        }
      }
    },
    [clearLensPrompt, triggerLazyLoadArLenses]
  );

  // Apply zoom smoothly via hardware zoom when supported + CSS scale fallback
  const applyZoomLevel = useCallback((requestedZoom: number) => {
    const clamped = Math.min(3, Math.max(1, Number(requestedZoom.toFixed(2))));
    setZoomLevel(clamped);
    zoomLevelRef.current = clamped;

    const videoTrack = streamRef.current?.getVideoTracks?.()[0];
    const hwRange = hardwareZoomRangeRef.current;

    if (videoTrack && hwRange && hwRange.max > hwRange.min) {
      const targetHw = Math.min(hwRange.max, Math.max(hwRange.min, clamped));
      const remainingCss = clamped / Math.max(1, targetHw);
      setCssZoomScale(remainingCss > 1.02 ? remainingCss : 1);
      cssZoomScaleRef.current = remainingCss > 1.02 ? remainingCss : 1;

      try {
        const constraints: MediaTrackConstraints = {
          advanced: [{ zoom: targetHw } as ExtendedMediaTrackConstraintSet],
        };
        void videoTrack.applyConstraints(constraints).catch(() => {
          setCssZoomScale(clamped);
          cssZoomScaleRef.current = clamped;
        });
      } catch {
        setCssZoomScale(clamped);
        cssZoomScaleRef.current = clamped;
      }
    } else {
      setCssZoomScale(clamped);
      cssZoomScaleRef.current = clamped;
    }
  }, []);

  // Apply exposure via hardware exposureCompensation when supported + live brightness fallback
  const applyExposureValue = useCallback((nextValue: number) => {
    const clamped = Math.min(1, Math.max(-1, Number(nextValue.toFixed(2))));
    setExposure(clamped);
    exposureRef.current = clamped;

    const videoTrack = streamRef.current?.getVideoTracks?.()[0];
    const expRange = hardwareExposureRangeRef.current;
    if (videoTrack && expRange && expRange.max > expRange.min) {
      const mid = (expRange.max + expRange.min) / 2;
      const halfSpan = (expRange.max - expRange.min) / 2;
      const targetComp = mid + clamped * halfSpan * 0.7;
      try {
        void videoTrack
          .applyConstraints({
            advanced: [{ exposureCompensation: targetComp } as ExtendedMediaTrackConstraintSet],
          })
          .catch(() => {
            // fallback already handled by canvas brightness
          });
      } catch {
        // ignore
      }
    }
  }, []);

  // Apply rear torch constraint if supported
  const applyRearTorch = useCallback(async (enabled: boolean) => {
    const videoTrack = streamRef.current?.getVideoTracks?.()[0];
    if (!videoTrack || !supportsTorchRef.current || facingModeRef.current !== 'environment') return;
    try {
      await videoTrack.applyConstraints({
        advanced: [{ torch: enabled } as ExtendedMediaTrackConstraintSet],
      });
    } catch {
      // ignore unsupported torch
    }
  }, []);

  const showFilterHud = useCallback((label: string) => {
    setFilterHudLabel(label);
    if (filterHudTimerRef.current !== null) {
      window.clearTimeout(filterHudTimerRef.current);
    }
    filterHudTimerRef.current = window.setTimeout(() => {
      setFilterHudLabel(null);
    }, 1000);
  }, []);

  const selectFilterByIndex = useCallback(
    (idx: number, withHud = true) => {
      const normalized =
        ((idx % ALL_BISHO_CAMERA_FILTERS.length) + ALL_BISHO_CAMERA_FILTERS.length) %
        ALL_BISHO_CAMERA_FILTERS.length;
      const next = ALL_BISHO_CAMERA_FILTERS[normalized];
      setActiveFilterId(next.id);
      activeFilterIdRef.current = next.id;
      if (withHud) {
        showFilterHud(next.label);
      }
    },
    [showFilterHud]
  );

  const handleSelectEffect = useCallback(
    (effectId: BishoLiveEffectId, withHud = true) => {
      triggerHaptic(8);
      setActiveEffectId(effectId);
      activeEffectIdRef.current = effectId;
      const def = BISHO_LIVE_EFFECTS.find((e) => e.id === effectId);
      if (withHud && def) {
        showFilterHud(effectId === 'none' ? 'بدون مؤثر' : def.label);
      }
    },
    [showFilterHud]
  );

  const handleResetAllCameraEffects = useCallback(() => {
    triggerHaptic(10);
    setActiveFilterId('natural');
    activeFilterIdRef.current = 'natural';
    setFilterIntensity(100);
    filterIntensityRef.current = 100;
    setActiveEffectId('none');
    activeEffectIdRef.current = 'none';
    setActiveLensId('none');
    activeLensIdRef.current = 'none';
    arRendererRef.current.reset();
    clearLensPrompt();
    showFilterHud('طبيعي');
  }, [clearLensPrompt, showFilterHud]);

  // Unified real-time 60fps Canvas compositor loop (Video + BISHO Pro Color Grading + AR Face Lenses + BISHO Live Visual Effects)
  useEffect(() => {
    if (!isOpen || capturedMedia || cameraState !== 'ready') {
      stopRenderLoop();
      return;
    }

    let cancelled = false;

    const renderFrame = (nowMs: number) => {
      if (cancelled) return;
      renderLoopRafRef.current = window.requestAnimationFrame(renderFrame);

      const videoEl = videoRef.current;
      const canvasEl = canvasRef.current;
      const containerEl = viewfinderRef.current;
      if (!videoEl || !canvasEl || !containerEl || videoEl.readyState < 2) return;

      const vw = videoEl.videoWidth;
      const vh = videoEl.videoHeight;
      if (!vw || !vh) return;

      // Balanced devicePixelRatio (capped at 1.5 and 1280px even dims) for locked 60fps & smooth battery life
      const rect = containerEl.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const rawW = Math.max(2, Math.round(rect.width * dpr));
      const rawH = Math.max(2, Math.round(rect.height * dpr));
      const maxDim = 1280;
      const scaleLimit = Math.min(1, maxDim / Math.max(rawW, rawH));
      const targetW = Math.max(2, Math.round(rawW * scaleLimit) & ~1);
      const targetH = Math.max(2, Math.round(rawH * scaleLimit) & ~1);

      if (canvasEl.width !== targetW || canvasEl.height !== targetH) {
        canvasEl.width = targetW;
        canvasEl.height = targetH;
      }

      const ctx = canvasEl.getContext('2d', { alpha: false });
      if (!ctx) return;

      const crop = computeCoverCrop(vw, vh, targetW, targetH, cssZoomScaleRef.current);
      const isMirrored = facingModeRef.current === 'user';

      // 1. Draw live camera frame with BISHO Pro Color Grading, 0-100% intensity, exposure, zoom crop & front mirror
      bishoCompositorRef.current.drawGradedSource({
        ctx,
        source: videoEl,
        crop,
        targetW,
        targetH,
        isMirrored,
        filterId: activeFilterIdRef.current,
        intensity01: filterIntensityRef.current / 100,
        exposure: exposureRef.current,
      });

      // 2. Run MediaPipe FaceLandmarker detection & draw interactive AR Face Lens onto the same unified canvas
      const currentLens = activeLensIdRef.current;
      const landmarker = landmarkerRef.current;
      if (currentLens !== 'none' && landmarker) {
        if (videoEl.currentTime !== lastVideoTimeRef.current) {
          lastVideoTimeRef.current = videoEl.currentTime;
          try {
            const safeTs = Math.max(Math.floor(nowMs), lastDetectTsRef.current + 1);
            lastDetectTsRef.current = safeTs;
            lastDetectionRef.current = landmarker.detectForVideo(videoEl, safeTs);
          } catch {
            // Silently ignore transient video timestamp hiccups
          }
        }

        arRendererRef.current.updateAndRender({
          ctx,
          canvasW: targetW,
          canvasH: targetH,
          videoW: vw,
          videoH: vh,
          crop,
          isMirrored,
          lensId: currentLens,
          detection: lastDetectionRef.current,
          nowMs,
          onMouthOpened:
            currentLens === 'rainbow_mouth' && !mouthHintDismissedRef.current
              ? () => {
                  mouthHintDismissedRef.current = true;
                  clearLensPrompt();
                }
              : undefined,
        });
      }

      // 3. Draw active BISHO Live Visual Effect (Studio Frame, Pro-Mist, Bokeh Dust, Crystal Prism, BISHO Pulse)
      const currentEffect = activeEffectIdRef.current;
      if (currentEffect !== 'none') {
        bishoCompositorRef.current.drawLiveEffect({
          ctx,
          source: videoEl,
          crop,
          targetW,
          targetH,
          isMirrored,
          effectId: currentEffect,
          nowMs,
        });
      }
    };

    renderLoopRafRef.current = window.requestAnimationFrame(renderFrame);

    return () => {
      cancelled = true;
      stopRenderLoop();
    };
  }, [isOpen, capturedMedia, cameraState, stopRenderLoop, clearLensPrompt]);

  // Start high-quality camera stream with graceful fallback
  const startCameraStream = useCallback(
    async (requestedFacing: 'user' | 'environment') => {
      const reqId = ++startRequestIdRef.current;
      stopAllTracks();
      setCameraState('starting');
      setFallbackReason('');
      hardwareZoomRangeRef.current = null;
      hardwareExposureRangeRef.current = null;
      supportsTorchRef.current = false;

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        if (reqId !== startRequestIdRef.current) return;
        setCameraState('fallback');
        setFallbackReason(
          'البث المباشر للكاميرا غير مدعوم في هذا المتصفح، يمكنك التصوير عبر كاميرا الجهاز مباشرة.'
        );
        return;
      }

      const candidateConstraints: MediaStreamConstraints[] = [
        {
          video: {
            facingMode: { ideal: requestedFacing },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
            frameRate: { ideal: 30, max: 60 },
          },
          audio: false,
        },
        {
          video: {
            facingMode: { ideal: requestedFacing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        },
        {
          video: { facingMode: requestedFacing },
          audio: false,
        },
        {
          video: true,
          audio: false,
        },
      ];

      let acquiredStream: MediaStream | null = null;
      let lastError: any = null;

      for (const constraints of candidateConstraints) {
        try {
          acquiredStream = await navigator.mediaDevices.getUserMedia(constraints);
          if (acquiredStream) break;
        } catch (err: any) {
          lastError = err;
          if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
            break;
          }
        }
      }

      if (reqId !== startRequestIdRef.current) {
        acquiredStream?.getTracks().forEach((t) => t.stop());
        return;
      }

      if (!acquiredStream) {
        const errName = String(lastError?.name || '');
        if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
          setFallbackReason(
            'تم رفض صلاحية الوصول للكاميرا. امنح الإذن أو استخدم كاميرا الهاتف مباشرة.'
          );
        } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
          setFallbackReason('لم يتم العثور على كاميرا متصلة. يمكنك اختيار صورة أو فيديو من المعرض.');
        } else {
          setFallbackReason(
            'تعذر تشغيل البث المباشر للكاميرا، يمكنك التصوير عبر كاميرا الجهاز مباشرة.'
          );
        }
        setCameraState('fallback');
        return;
      }

      streamRef.current = acquiredStream;

      // Inspect hardware capabilities for zoom, torch, continuous focus & exposure
      const videoTrack = acquiredStream.getVideoTracks()[0];
      if (videoTrack) {
        try {
          const caps =
            typeof videoTrack.getCapabilities === 'function'
              ? (videoTrack.getCapabilities() as ExtendedMediaTrackCapabilities)
              : null;

          if (
            caps?.zoom &&
            typeof caps.zoom.min === 'number' &&
            typeof caps.zoom.max === 'number'
          ) {
            hardwareZoomRangeRef.current = { min: caps.zoom.min, max: caps.zoom.max };
          }
          if (
            caps?.exposureCompensation &&
            typeof caps.exposureCompensation.min === 'number' &&
            typeof caps.exposureCompensation.max === 'number'
          ) {
            hardwareExposureRangeRef.current = {
              min: caps.exposureCompensation.min,
              max: caps.exposureCompensation.max,
            };
          }
          supportsTorchRef.current = Boolean(caps?.torch);

          const advancedList: ExtendedMediaTrackConstraintSet[] = [];
          if (caps?.focusMode?.includes('continuous')) {
            advancedList.push({ focusMode: 'continuous' });
          }
          if (caps?.exposureMode?.includes('continuous')) {
            advancedList.push({ exposureMode: 'continuous' });
          }
          if (advancedList.length > 0) {
            void videoTrack.applyConstraints({ advanced: advancedList }).catch(() => {
              // ignore unsupported continuous constraints
            });
          }
        } catch {
          // ignore capability probing failures
        }
      }

      const videoEl = videoRef.current;
      if (videoEl) {
        videoEl.srcObject = acquiredStream;
        try {
          await videoEl.play();
        } catch {
          // autoplay resolves via muted + playsInline
        }
      }

      if (reqId !== startRequestIdRef.current) return;
      setCameraState('ready');
      setZoomLevel(1);
      setCssZoomScale(1);
      zoomLevelRef.current = 1;
      cssZoomScaleRef.current = 1;
      setExposure(0);
      exposureRef.current = 0;

      if (requestedFacing === 'environment' && flashEnabled && supportsTorchRef.current) {
        void applyRearTorch(true);
      }
    },
    [stopAllTracks, flashEnabled, applyRearTorch]
  );

  // Boot camera when opened & not in preview mode; clean up on close
  useEffect(() => {
    if (!isOpen) {
      stopAllTracks();
      revokePreviewUrl(capturedMediaRef.current);
      setCapturedMedia(null);
      setCaption('');
      setIsSending(false);
      setFocusOverlay(null);
      setShowFiltersTray(false);
      setFilterHudLabel(null);
      return;
    }

    if (capturedMedia) {
      stopAllTracks();
      return;
    }

    void startCameraStream(facingMode);

    return () => {
      stopAllTracks();
    };
  }, [isOpen, facingMode, capturedMedia, startCameraStream, stopAllTracks, revokePreviewUrl]);

  // Cleanup dangling timers on unmount
  useEffect(() => {
    return () => {
      if (focusHideTimerRef.current !== null) window.clearTimeout(focusHideTimerRef.current);
      if (filterHudTimerRef.current !== null) window.clearTimeout(filterHudTimerRef.current);
      if (singleTapTimerRef.current !== null) window.clearTimeout(singleTapTimerRef.current);
      if (holdRecordTimerRef.current !== null) window.clearTimeout(holdRecordTimerRef.current);
      if (lensPromptTimerRef.current !== null) window.clearTimeout(lensPromptTimerRef.current);
      stopAllTracks();
      revokePreviewUrl(capturedMediaRef.current);
    };
  }, [stopAllTracks, revokePreviewUrl]);

  const handleCloseCamera = useCallback(() => {
    if (isSending) return;
    stopAllTracks();
    revokePreviewUrl(capturedMediaRef.current);
    setCapturedMedia(null);
    setCaption('');
    onClose();
  }, [isSending, stopAllTracks, revokePreviewUrl, onClose]);

  const handleFlipCamera = useCallback(() => {
    if (isRecordingRef.current || countdownRemaining !== null) return;
    triggerHaptic(12);
    setFlipSpinDeg((prev) => prev + 180);
    setFocusOverlay(null);
    arRendererRef.current.reset();
    lastDetectionRef.current = null;
    setFacingMode((prev) => (prev === 'user' ? 'environment' : 'user'));
  }, [countdownRemaining]);

  const handleToggleFlash = useCallback(() => {
    triggerHaptic(10);
    setFlashEnabled((prev) => {
      const next = !prev;
      if (facingModeRef.current === 'environment') {
        void applyRearTorch(next);
      }
      return next;
    });
  }, [applyRearTorch]);

  const handleCycleTimer = useCallback(() => {
    triggerHaptic(10);
    setTimerSec((prev) => {
      const idx = TIMER_OPTIONS.indexOf(prev);
      return TIMER_OPTIONS[(idx + 1) % TIMER_OPTIONS.length];
    });
  }, []);

  // Capture photo directly from the unified canvas (includes color filter, exposure, mirror, zoom & active AR Face Lens!)
  const executePhotoSnap = useCallback(async () => {
    const canvasEl = canvasRef.current;
    const videoEl = videoRef.current;
    if (!canvasEl || !videoEl || videoEl.readyState < 2 || canvasEl.width < 2) {
      onErrorToast?.('الكاميرا غير جاهزة بعد', 'يرجى الانتظار لحظة ثم المحاولة مجدداً');
      return;
    }

    triggerHaptic(15);

    if (flashEnabled && facingModeRef.current === 'user') {
      setIsScreenFlashing(true);
      await new Promise((resolve) => window.setTimeout(resolve, 160));
    }

    setIsCaptureBlink(true);
    window.setTimeout(() => setIsCaptureBlink(false), 150);

    try {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvasEl.toBlob(resolve, 'image/jpeg', JPEG_CAPTURE_QUALITY)
      );

      setIsScreenFlashing(false);

      if (!blob) {
        throw new Error('فشل التقاط الصورة من العدسة');
      }

      const file = new File([blob], `bisho_photo_${Date.now()}.jpg`, { type: 'image/jpeg' });
      const previewUrl = URL.createObjectURL(blob);

      stopAllTracks();
      revokePreviewUrl(capturedMediaRef.current);
      setCapturedMedia({ file, previewUrl, mediaType: 'image', fromCamera: true });
    } catch (err: any) {
      setIsScreenFlashing(false);
      console.error('[BishoCamera] Capture photo error:', err);
      onErrorToast?.('تعذر التقاط الصورة', err?.message || 'يرجى المحاولة مجدداً');
    }
  }, [flashEnabled, stopAllTracks, revokePreviewUrl, onErrorToast]);

  const handlePhotoTrigger = useCallback(() => {
    if (cameraState !== 'ready') return;
    if (countdownRemaining !== null) {
      clearCountdown();
      return;
    }

    if (timerSec > 0) {
      let current = timerSec;
      setCountdownRemaining(current);
      triggerHaptic(10);
      countdownIntervalRef.current = window.setInterval(() => {
        current -= 1;
        if (current <= 0) {
          clearCountdown();
          void executePhotoSnap();
        } else {
          setCountdownRemaining(current);
          triggerHaptic(10);
        }
      }, 1000);
    } else {
      void executePhotoSnap();
    }
  }, [cameraState, countdownRemaining, timerSec, clearCountdown, executePhotoSnap]);

  const stopVideoRecording = useCallback(() => {
    clearRecordingLoop();
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
    isRecordingRef.current = false;
    setIsRecording(false);
  }, [clearRecordingLoop]);

  // Record video directly from the unified <canvas> so color filters & live AR face lenses are baked into the recorded video!
  const startVideoRecording = useCallback(async () => {
    const rawVideoStream = streamRef.current;
    const canvasEl = canvasRef.current;
    if (!rawVideoStream || !canvasEl || cameraState !== 'ready' || isRecordingRef.current) return;

    if (typeof MediaRecorder === 'undefined') {
      onErrorToast?.('تسجيل الفيديو غير مدعوم', 'استخدم خيار كاميرا الجهاز لتسجيل فيديو');
      return;
    }

    try {
      let videoTracks: MediaStreamTrack[] = [];
      if (typeof canvasEl.captureStream === 'function') {
        const capturedCanvasStream = canvasEl.captureStream(30);
        recordingCanvasStreamRef.current = capturedCanvasStream;
        videoTracks = [...capturedCanvasStream.getVideoTracks()];
      } else {
        videoTracks = [...rawVideoStream.getVideoTracks()];
      }

      // Acquire microphone on demand for audio track
      let audioTracks: MediaStreamTrack[] = [];
      try {
        const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        tempAudioStreamRef.current = audioStream;
        audioTracks = [...audioStream.getAudioTracks()];
      } catch {
        // Record cleanly without audio if mic denied
      }

      const recordingStream = new MediaStream([...videoTracks, ...audioTracks]);
      recordedChunksRef.current = [];

      const preferredTypes = [
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm',
        'video/mp4',
      ];
      const supportedMime =
        preferredTypes.find((mime) => {
          try {
            return MediaRecorder.isTypeSupported(mime);
          } catch {
            return false;
          }
        }) || '';

      const recorder = supportedMime
        ? new MediaRecorder(recordingStream, { mimeType: supportedMime })
        : new MediaRecorder(recordingStream);

      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        clearRecordingLoop();
        stopTempAudioTracks();
        isRecordingRef.current = false;
        setIsRecording(false);
        setRecordingElapsedMs(0);

        const chunks = recordedChunksRef.current;
        recordedChunksRef.current = [];
        if (!chunks.length) return;

        const finalMime = recorder.mimeType || supportedMime || 'video/webm';
        const blob = new Blob(chunks, { type: finalMime });
        if (blob.size < 600) return;

        const ext = finalMime.includes('mp4') ? 'mp4' : 'webm';
        const file = new File([blob], `bisho_video_${Date.now()}.${ext}`, { type: finalMime });
        const previewUrl = URL.createObjectURL(blob);

        stopAllTracks();
        revokePreviewUrl(capturedMediaRef.current);
        setCapturedMedia({ file, previewUrl, mediaType: 'video', fromCamera: true });
      };

      triggerHaptic(20);
      recorder.start(250);
      isRecordingRef.current = true;
      setIsRecording(true);
      setShowFiltersTray(false);
      recordingStartTsRef.current = performance.now();
      setRecordingElapsedMs(0);

      const tick = () => {
        if (!isRecordingRef.current) return;
        const elapsed = performance.now() - recordingStartTsRef.current;
        setRecordingElapsedMs(elapsed);
        if (elapsed >= MAX_VIDEO_DURATION_SEC * 1000) {
          stopVideoRecording();
          return;
        }
        recordingRafRef.current = window.requestAnimationFrame(tick);
      };
      recordingRafRef.current = window.requestAnimationFrame(tick);
    } catch (err) {
      stopTempAudioTracks();
      isRecordingRef.current = false;
      setIsRecording(false);
      console.error('[BishoCamera] MediaRecorder start error:', err);
      onErrorToast?.('تعذر بدء تسجيل الفيديو', 'يرجى المحاولة مجدداً أو استخدام كاميرا الهاتف');
    }
  }, [
    cameraState,
    clearRecordingLoop,
    stopTempAudioTracks,
    stopAllTracks,
    revokePreviewUrl,
    stopVideoRecording,
    onErrorToast,
  ]);

  // Unified Pro Shutter pointer handlers (Tap = Photo / Video toggle; Press & Hold in Photo = Instant Video Recording)
  const handleShutterPointerDown = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      if (cameraState !== 'ready') return;

      shutterPointerActiveRef.current = true;
      startedViaHoldRef.current = false;
      setIsShutterPressed(true);

      if (captureMode === 'photo' && countdownRemaining === null) {
        if (holdRecordTimerRef.current !== null) {
          window.clearTimeout(holdRecordTimerRef.current);
        }
        holdRecordTimerRef.current = window.setTimeout(() => {
          holdRecordTimerRef.current = null;
          if (!shutterPointerActiveRef.current) return;
          startedViaHoldRef.current = true;
          void startVideoRecording();
        }, 280);
      }
    },
    [cameraState, captureMode, countdownRemaining, startVideoRecording]
  );

  const handleShutterPointerUp = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      if (!shutterPointerActiveRef.current) return;

      shutterPointerActiveRef.current = false;
      setIsShutterPressed(false);

      if (holdRecordTimerRef.current !== null) {
        window.clearTimeout(holdRecordTimerRef.current);
        holdRecordTimerRef.current = null;
      }

      if (startedViaHoldRef.current) {
        startedViaHoldRef.current = false;
        if (isRecordingRef.current) {
          stopVideoRecording();
        }
        return;
      }

      if (captureMode === 'photo') {
        handlePhotoTrigger();
      } else if (isRecordingRef.current) {
        stopVideoRecording();
      } else {
        void startVideoRecording();
      }
    },
    [captureMode, handlePhotoTrigger, stopVideoRecording, startVideoRecording]
  );

  const handleShutterPointerCancel = useCallback(() => {
    shutterPointerActiveRef.current = false;
    setIsShutterPressed(false);
    if (holdRecordTimerRef.current !== null) {
      window.clearTimeout(holdRecordTimerRef.current);
      holdRecordTimerRef.current = null;
    }
    if (startedViaHoldRef.current && isRecordingRef.current) {
      startedViaHoldRef.current = false;
      stopVideoRecording();
    }
  }, [stopVideoRecording]);

  // Show tap-to-focus ring + vertical exposure slider with smooth contracting pulse
  const triggerTapFocus = useCallback((clientX: number, clientY: number) => {
    const rect = viewfinderRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = Math.min(rect.width - 42, Math.max(42, clientX - rect.left));
    const y = Math.min(rect.height - 150, Math.max(90, clientY - rect.top));

    setFocusContracted(false);
    setFocusOverlay({ id: Date.now(), x, y });
    window.requestAnimationFrame(() => {
      setFocusContracted(true);
    });
    if (focusHideTimerRef.current !== null) {
      window.clearTimeout(focusHideTimerRef.current);
    }
    focusHideTimerRef.current = window.setTimeout(() => {
      setFocusOverlay(null);
      setFocusContracted(false);
    }, 3400);
  }, []);

  const keepFocusOverlayAlive = useCallback(() => {
    if (focusHideTimerRef.current !== null) {
      window.clearTimeout(focusHideTimerRef.current);
    }
    focusHideTimerRef.current = window.setTimeout(() => {
      setFocusOverlay(null);
    }, 3400);
  }, []);

  // Viewfinder Touch Gestures: Pinch-to-Zoom, Horizontal Swipe for Filters/Lenses, Double-Tap Flip, Single-Tap Focus
  const handleViewfinderTouchStart = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      lastTouchTsRef.current = Date.now();
      if (cameraState !== 'ready' || capturedMedia) return;

      if (e.touches.length === 2) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        pinchStartRef.current = {
          dist: Math.hypot(dx, dy) || 1,
          startZoom: zoomLevelRef.current,
        };
        swipeStartRef.current = null;
        return;
      }

      if (e.touches.length === 1) {
        const t = e.touches[0];
        swipeStartRef.current = {
          x: t.clientX,
          y: t.clientY,
          time: Date.now(),
          moved: false,
        };
      }
    },
    [cameraState, capturedMedia]
  );

  const handleViewfinderTouchMove = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (cameraState !== 'ready' || capturedMedia) return;

      if (e.touches.length === 2 && pinchStartRef.current) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const dist = Math.hypot(dx, dy);
        const ratio = dist / pinchStartRef.current.dist;
        applyZoomLevel(pinchStartRef.current.startZoom * ratio);
        return;
      }

      if (e.touches.length === 1 && swipeStartRef.current) {
        const dx = e.touches[0].clientX - swipeStartRef.current.x;
        const dy = e.touches[0].clientY - swipeStartRef.current.y;
        if (Math.hypot(dx, dy) > 14) {
          swipeStartRef.current.moved = true;
        }
      }
    },
    [cameraState, capturedMedia, applyZoomLevel]
  );

  const handleViewfinderTouchEnd = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      lastTouchTsRef.current = Date.now();
      if (pinchStartRef.current) {
        if (e.touches.length < 2) {
          pinchStartRef.current = null;
        }
        return;
      }

      const start = swipeStartRef.current;
      swipeStartRef.current = null;
      if (!start || e.changedTouches.length === 0) return;

      const endTouch = e.changedTouches[0];
      const dx = endTouch.clientX - start.x;
      const dy = endTouch.clientY - start.y;

      // Horizontal swipe switches lenses (if on lenses tab), live effects (if on effects tab), or BISHO color filters cleanly
      if (Math.abs(dx) > 52 && Math.abs(dx) > Math.abs(dy) * 1.35) {
        const direction = dx < 0 ? 1 : -1;
        if (trayTabRef.current === 'lenses') {
          const curIdx = Math.max(
            0,
            AR_FACE_LENSES.findIndex((l) => l.id === activeLensIdRef.current)
          );
          const nextIdx = (curIdx + direction + AR_FACE_LENSES.length) % AR_FACE_LENSES.length;
          handleSelectLens(AR_FACE_LENSES[nextIdx].id, true);
        } else if (trayTabRef.current === 'effects') {
          const curIdx = Math.max(
            0,
            BISHO_LIVE_EFFECTS.findIndex((ef) => ef.id === activeEffectIdRef.current)
          );
          const nextIdx =
            (curIdx + direction + BISHO_LIVE_EFFECTS.length) % BISHO_LIVE_EFFECTS.length;
          handleSelectEffect(BISHO_LIVE_EFFECTS[nextIdx].id, true);
        } else {
          triggerHaptic(8);
          selectFilterByIndex(activeFilterIndexRef.current + direction, true);
        }
        return;
      }

      // Tap gesture (Single tap = focus + exposure, Double tap = instant flip camera)
      if (!start.moved && Date.now() - start.time < 320) {
        const now = Date.now();
        const prev = lastTapRef.current;
        if (
          prev &&
          now - prev.time < 280 &&
          Math.hypot(endTouch.clientX - prev.x, endTouch.clientY - prev.y) < 46
        ) {
          if (singleTapTimerRef.current !== null) {
            window.clearTimeout(singleTapTimerRef.current);
            singleTapTimerRef.current = null;
          }
          lastTapRef.current = null;
          handleFlipCamera();
        } else {
          lastTapRef.current = { time: now, x: endTouch.clientX, y: endTouch.clientY };
          if (singleTapTimerRef.current !== null) {
            window.clearTimeout(singleTapTimerRef.current);
          }
          const tapX = endTouch.clientX;
          const tapY = endTouch.clientY;
          singleTapTimerRef.current = window.setTimeout(() => {
            singleTapTimerRef.current = null;
            triggerTapFocus(tapX, tapY);
          }, 260);
        }
      }
    },
    [selectFilterByIndex, handleSelectEffect, handleSelectLens, handleFlipCamera, triggerTapFocus]
  );

  // Desktop mouse support for single-tap focus & double-click flip
  const handleViewfinderMouseDown = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (Date.now() - lastTouchTsRef.current < 700) return;
      if (e.button !== 0 || cameraState !== 'ready' || capturedMedia) return;
      const now = Date.now();
      const prev = lastTapRef.current;
      if (
        prev &&
        now - prev.time < 280 &&
        Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 46
      ) {
        if (singleTapTimerRef.current !== null) {
          window.clearTimeout(singleTapTimerRef.current);
          singleTapTimerRef.current = null;
        }
        lastTapRef.current = null;
        handleFlipCamera();
      } else {
        lastTapRef.current = { time: now, x: e.clientX, y: e.clientY };
        if (singleTapTimerRef.current !== null) {
          window.clearTimeout(singleTapTimerRef.current);
        }
        const cx = e.clientX;
        const cy = e.clientY;
        singleTapTimerRef.current = window.setTimeout(() => {
          singleTapTimerRef.current = null;
          triggerTapFocus(cx, cy);
        }, 240);
      }
    },
    [cameraState, capturedMedia, handleFlipCamera, triggerTapFocus]
  );

  // Exposure vertical slider pointer handlers
  const handleExposurePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      setIsAdjustingExposure(true);
      exposureDragStartRef.current = { y: e.clientY, startExposure: exposureRef.current };
      if (focusHideTimerRef.current !== null) {
        window.clearTimeout(focusHideTimerRef.current);
      }
    },
    []
  );

  const handleExposurePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!exposureDragStartRef.current) return;
      e.stopPropagation();
      const dy = exposureDragStartRef.current.y - e.clientY;
      const delta = dy / 72;
      applyExposureValue(exposureDragStartRef.current.startExposure + delta);
    },
    [applyExposureValue]
  );

  const handleExposurePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      exposureDragStartRef.current = null;
      setIsAdjustingExposure(false);
      keepFocusOverlayAlive();
    },
    [keepFocusOverlayAlive]
  );

  // Horizontal swipe on mode switcher bar
  const handleModeBarTouchStart = useCallback((e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 1) {
      modeSwipeStartXRef.current = e.touches[0].clientX;
    }
  }, []);

  const handleModeBarTouchEnd = useCallback((e: React.TouchEvent<HTMLDivElement>) => {
    if (modeSwipeStartXRef.current === null || isRecordingRef.current) return;
    const dx = e.changedTouches[0].clientX - modeSwipeStartXRef.current;
    modeSwipeStartXRef.current = null;
    if (Math.abs(dx) < 28) return;
    triggerHaptic(8);
    setCaptureMode((prev) => (prev === 'photo' ? 'video' : 'photo'));
  }, []);

  const handleExternalFilePicked = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;

      const isVideo = file.type.startsWith('video/');
      const isImage = file.type.startsWith('image/');
      if (!isVideo && !isImage) {
        onErrorToast?.('ملف غير مدعوم', 'يرجى اختيار صورة أو فيديو صالح');
        return;
      }

      stopAllTracks();
      revokePreviewUrl(capturedMediaRef.current);
      const previewUrl = URL.createObjectURL(file);
      setCapturedMedia({
        file,
        previewUrl,
        mediaType: isVideo ? 'video' : 'image',
        fromCamera: false,
      });
    },
    [stopAllTracks, revokePreviewUrl, onErrorToast]
  );

  const handleRetake = useCallback(() => {
    if (isSending) return;
    revokePreviewUrl(capturedMediaRef.current);
    setCapturedMedia(null);
    setCaption('');
  }, [isSending, revokePreviewUrl]);

  const handleSendCaptured = useCallback(async () => {
    if (!capturedMedia || isSending) return;
    setIsSending(true);

    try {
      const trimmedCaption = caption.trim();
      if (trimmedCaption && containsProfanity(trimmedCaption)) {
        stopAllTracks();
        revokePreviewUrl(capturedMedia);
        setCapturedMedia(null);
        setCaption('');
        setIsSending(false);
        onClose();
        onMediaBlocked(trimmedCaption, 'تم حظر الرسالة لاحتواء التعليق على لفظ مخالف');
        return;
      }

      // Bake any post-capture / gallery BISHO filter + Studio Frame onto a crisp JPEG File before moderation & upload
      let finalFileToSend = capturedMedia.file;
      if (
        capturedMedia.mediaType === 'image' &&
        (previewFilterId !== 'natural' || previewStudioFrame)
      ) {
        finalFileToSend = await bakeBishoPhotoToFile(
          capturedMedia.file,
          {
            filterId: previewFilterId,
            intensity: previewIntensity,
            studioFrame: previewStudioFrame,
          },
          'bisho_cam_graded'
        );
      }

      // Mandatory AI visual moderation BEFORE uploading
      const modResult = await moderateMediaBeforeUpload(finalFileToSend, 'chat');

      if (modResult.decision === 'reject' || modResult.confidence >= 75) {
        const placeholder =
          capturedMedia.mediaType === 'video' ? '[فيديو محظور]' : '[صورة محظورة]';
        const reason = modResult.reason_ar || 'تم حظر الوسائط لمخالفة سياسة المحتوى';
        stopAllTracks();
        revokePreviewUrl(capturedMedia);
        setCapturedMedia(null);
        setCaption('');
        setIsSending(false);
        onClose();
        onMediaBlocked(placeholder, reason);
        return;
      }

      const uploadedUrl = await uploadCameraFileToStorage(
        finalFileToSend,
        capturedMedia.mediaType,
        currentUserId,
        supabaseConfig
      );

      stopAllTracks();
      await onMediaSent({
        mediaUrl: uploadedUrl,
        mediaType: capturedMedia.mediaType,
        caption: trimmedCaption,
        file: finalFileToSend,
      });

      revokePreviewUrl(capturedMedia);
      setCapturedMedia(null);
      setCaption('');
      setIsSending(false);
      onClose();
    } catch (err: any) {
      console.error('[BishoCamera] Send failed:', err);
      setIsSending(false);
      onErrorToast?.('تعذر إرسال الوسائط', err?.message || 'حدث خطأ أثناء الرفع، حاول مجدداً');
    }
  }, [
    capturedMedia,
    isSending,
    caption,
    previewFilterId,
    previewIntensity,
    previewStudioFrame,
    currentUserId,
    supabaseConfig,
    stopAllTracks,
    revokePreviewUrl,
    onMediaBlocked,
    onMediaSent,
    onClose,
    onErrorToast,
  ]);

  if (!isOpen) return null;

  const recordingSeconds = Math.floor(recordingElapsedMs / 1000);
  const recordingProgress = Math.min(1, recordingElapsedMs / (MAX_VIDEO_DURATION_SEC * 1000));
  const formattedTimer = `${String(Math.floor(recordingSeconds / 60)).padStart(2, '0')}:${String(
    recordingSeconds % 60
  ).padStart(2, '0')}`;

  const closestZoomPreset = ZOOM_PRESETS.reduce((best, preset) =>
    Math.abs(preset - zoomLevel) < Math.abs(best - zoomLevel) ? preset : best
  );
  const formattedActiveZoom =
    Math.abs(zoomLevel - Math.round(zoomLevel)) < 0.06
      ? `${Math.round(zoomLevel)}x`
      : `${zoomLevel.toFixed(1)}x`;

  const ringRadius = 37;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - recordingProgress);

  const focusPlaceSliderOnLeft =
    focusOverlay && viewfinderRef.current
      ? focusOverlay.x > viewfinderRef.current.clientWidth - 95
      : false;

  const cleanRecipient = recipientLabel?.trim();
  const hasAnyActiveEffect =
    activeFilterId !== 'natural' || activeEffectId !== 'none' || activeLensId !== 'none';
  const hasPreviewEdits = previewFilterId !== 'natural' || previewStudioFrame;

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 bg-black text-white overflow-hidden select-none"
    >
      {/* Hidden native inputs for zero-crash fallback & instant gallery */}
      <input
        ref={nativeCameraInputRef}
        type="file"
        accept="image/*,video/*"
        capture="environment"
        onChange={handleExternalFilePicked}
        className="hidden"
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*,video/*"
        onChange={handleExternalFilePicked}
        className="hidden"
      />

      {/* ==================== CAPTURED / GALLERY MEDIA PREVIEW & BISHO EDITOR ==================== */}
      {capturedMedia ? (
        <div className="fixed inset-0 bg-black flex flex-col">
          <div className="fixed inset-0 flex items-center justify-center bg-black">
            {capturedMedia.mediaType === 'video' ? (
              <video
                src={capturedMedia.previewUrl}
                autoPlay
                loop
                playsInline
                muted={isPreviewMuted}
                className={`w-full h-full ${capturedMedia.fromCamera ? 'object-cover' : 'object-contain'}`}
              />
            ) : (
              <canvas
                ref={previewCanvasRef}
                className={`w-full h-full ${capturedMedia.fromCamera ? 'object-cover' : 'object-contain'}`}
              />
            )}
          </div>

          <div className="pointer-events-none fixed inset-x-0 top-0 h-28 bg-gradient-to-b from-black/65 via-black/20 to-transparent z-10" />
          <div className="pointer-events-none fixed inset-x-0 bottom-0 h-56 bg-gradient-to-t from-black/85 via-black/40 to-transparent z-10" />

          <div className="relative z-20 flex items-center justify-between px-4 pt-[max(1rem,env(safe-area-inset-top))]">
            <button
              type="button"
              onClick={handleRetake}
              disabled={isSending}
              aria-label="إعادة التصوير"
              className="w-11 h-11 rounded-full bg-black/35 backdrop-blur-md border border-white/15 flex items-center justify-center text-white active:scale-90 transition disabled:opacity-40"
            >
              <RotateCcw className="w-5 h-5" />
            </button>

            {cleanRecipient ? (
              <div className="px-3.5 py-1.5 rounded-full bg-black/35 backdrop-blur-md border border-white/15 text-xs font-medium text-white/95 max-w-[46%] truncate">
                إلى {cleanRecipient}
              </div>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              {capturedMedia.mediaType === 'image' && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(8);
                    setShowPreviewFilterBar((s) => !s);
                  }}
                  disabled={isSending}
                  aria-label="فلاتر بيشو"
                  className={`relative h-11 px-3 rounded-full backdrop-blur-md border flex items-center gap-1.5 text-xs font-bold active:scale-95 transition disabled:opacity-40 ${
                    showPreviewFilterBar || hasPreviewEdits
                      ? 'bg-purple-600/40 border-purple-300/60 text-purple-100 shadow-[0_0_16px_rgba(168,85,247,0.45)]'
                      : 'bg-black/35 border-white/15 text-white'
                  }`}
                >
                  <Sparkles className="w-4 h-4 text-purple-300" />
                  <span>بيشو</span>
                </button>
              )}

              {capturedMedia.mediaType === 'video' && (
                <button
                  type="button"
                  onClick={() => setIsPreviewMuted((m) => !m)}
                  aria-label={isPreviewMuted ? 'تشغيل الصوت' : 'كتم الصوت'}
                  className="w-11 h-11 rounded-full bg-black/35 backdrop-blur-md border border-white/15 flex items-center justify-center text-white active:scale-90 transition"
                >
                  {isPreviewMuted ? (
                    <VolumeX className="w-5 h-5" />
                  ) : (
                    <Volume2 className="w-5 h-5" />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={handleCloseCamera}
                disabled={isSending}
                aria-label="إغلاق"
                className="w-11 h-11 rounded-full bg-black/35 backdrop-blur-md border border-white/15 flex items-center justify-center text-white active:scale-90 transition disabled:opacity-40"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="mt-auto relative z-20 px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 space-y-2.5">
            {capturedMedia.mediaType === 'image' && showPreviewFilterBar && (
              <div className="max-w-lg mx-auto">
                <BishoFilterBar
                  activeFilterId={previewFilterId}
                  intensity={previewIntensity}
                  studioFrame={previewStudioFrame}
                  onChangeFilter={(fid) => {
                    triggerHaptic(8);
                    setPreviewFilterId(fid);
                  }}
                  onChangeIntensity={setPreviewIntensity}
                  onToggleStudioFrame={() => {
                    triggerHaptic(8);
                    setPreviewStudioFrame((f) => !f);
                  }}
                  onReset={() => {
                    triggerHaptic(8);
                    setPreviewFilterId('natural');
                    setPreviewIntensity(100);
                    setPreviewStudioFrame(false);
                  }}
                  compact
                />
              </div>
            )}

            <div className="max-w-lg mx-auto flex items-center gap-2.5">
              <input
                type="text"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !isSending) {
                    e.preventDefault();
                    void handleSendCaptured();
                  }
                }}
                disabled={isSending}
                placeholder="أضف تعليقاً..."
                maxLength={220}
                className="flex-1 h-12 rounded-full bg-black/45 backdrop-blur-xl border border-white/20 px-4 text-sm text-white placeholder:text-white/55 focus:outline-none focus:border-white/50 transition"
              />

              <button
                type="button"
                onClick={() => void handleSendCaptured()}
                disabled={isSending}
                aria-label="إرسال"
                className="h-12 min-w-[48px] px-5 rounded-full bg-white text-black font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-black/30 active:scale-95 transition disabled:opacity-60"
              >
                {isSending ? (
                  <Loader2 className="w-5 h-5 animate-spin text-black" />
                ) : (
                  <>
                    <span>إرسال</span>
                    <Send className="w-4 h-4 -scale-x-100" />
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* ==================== EDGE-TO-EDGE LIVE VIEWFINDER ==================== */
        <div
          ref={viewfinderRef}
          onTouchStart={handleViewfinderTouchStart}
          onTouchMove={handleViewfinderTouchMove}
          onTouchEnd={handleViewfinderTouchEnd}
          onMouseDown={handleViewfinderMouseDown}
          className="fixed inset-0 w-full h-full bg-black touch-none overflow-hidden"
        >
          {/* Hidden live video source driving the unified compositor canvas */}
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="fixed top-0 left-0 w-px h-px opacity-0 pointer-events-none"
          />

          {/* Unified Full-Screen Compositor Canvas (Camera + Color Filter + Exposure + AR Face Lens) */}
          <canvas
            ref={canvasRef}
            className={`fixed inset-0 w-full h-full object-cover transition-opacity duration-300 ${
              cameraState === 'ready' ? 'opacity-100' : 'opacity-0'
            }`}
          />

          {/* Subtle edge contrast gradients so white glass icons stay razor-sharp */}
          <div className="pointer-events-none fixed inset-x-0 top-0 h-28 bg-gradient-to-b from-black/55 via-black/15 to-transparent z-10" />
          <div className="pointer-events-none fixed inset-x-0 bottom-0 h-60 bg-gradient-to-t from-black/80 via-black/30 to-transparent z-10" />

          {/* Minimalist 3x3 Composition Grid */}
          {showGrid && cameraState === 'ready' && (
            <div className="pointer-events-none fixed inset-0 z-10 grid grid-cols-3 grid-rows-3">
              {Array.from({ length: 9 }).map((_, idx) => (
                <div key={idx} className="border-[0.5px] border-white/25" />
              ))}
            </div>
          )}

          {/* Front Camera Soft Screen Flash */}
          {isScreenFlashing && (
            <div className="pointer-events-none fixed inset-0 z-40 bg-white/95 transition-opacity duration-150" />
          )}

          {/* Quick Shutter Capture Blink */}
          {isCaptureBlink && (
            <div className="pointer-events-none fixed inset-0 z-30 bg-white/35 transition-opacity duration-150" />
          )}

          {/* Starting loader */}
          {cameraState === 'starting' && (
            <div className="fixed inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-black/80">
              <Loader2 className="w-8 h-8 text-white/80 animate-spin" />
            </div>
          )}

          {/* Graceful Fallback when camera access is blocked or unavailable */}
          {cameraState === 'fallback' && (
            <div
              onMouseDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              className="fixed inset-0 z-20 flex items-center justify-center p-6 bg-zinc-950"
            >
              <div className="w-full max-w-sm rounded-3xl bg-white/[0.06] backdrop-blur-xl border border-white/10 p-6 text-center flex flex-col items-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-white/10 flex items-center justify-center text-white">
                  <Smartphone className="w-7 h-7" />
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-base font-bold text-white">تشغيل الكاميرا</h3>
                  <p className="text-xs leading-relaxed text-white/65">
                    {fallbackReason ||
                      'يمكنك التصوير عبر كاميرا جهازك أو اختيار وسائط من المعرض.'}
                  </p>
                </div>

                <div className="w-full flex flex-col gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => nativeCameraInputRef.current?.click()}
                    className="w-full h-12 rounded-2xl bg-white text-black font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition"
                  >
                    <Camera className="w-4 h-4" />
                    <span>فتح كاميرا الهاتف</span>
                  </button>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => galleryInputRef.current?.click()}
                      className="h-11 rounded-2xl bg-white/10 border border-white/10 text-white text-xs font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
                    >
                      <ImageIcon className="w-4 h-4" />
                      <span>المعرض</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void startCameraStream(facingMode)}
                      className="h-11 rounded-2xl bg-white/10 border border-white/10 text-white text-xs font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
                    >
                      <RefreshCw className="w-4 h-4" />
                      <span>إعادة المحاولة</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Tap-to-Focus Ring + Vertical Exposure Slider */}
          {focusOverlay && cameraState === 'ready' && (
            <div
              key={focusOverlay.id}
              style={{
                left: `${focusOverlay.x}px`,
                top: `${focusOverlay.y}px`,
              }}
              className="fixed z-20 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
            >
              <div
                className={`w-[68px] h-[68px] rounded-full border-[1.5px] transition-transform duration-200 ease-out ${
                  !focusContracted
                    ? 'border-amber-300/70 scale-125'
                    : isAdjustingExposure
                    ? 'border-amber-300 scale-95 shadow-[0_0_16px_rgba(252,211,77,0.35)]'
                    : 'border-amber-300/95 scale-100 shadow-[0_0_12px_rgba(252,211,77,0.25)]'
                } flex items-center justify-center`}
              >
                <div className="w-1.5 h-1.5 rounded-full bg-amber-300/90" />
              </div>

              <div
                onPointerDown={handleExposurePointerDown}
                onPointerMove={handleExposurePointerMove}
                onPointerUp={handleExposurePointerUp}
                onPointerCancel={handleExposurePointerUp}
                onTouchStart={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                className={`pointer-events-auto absolute top-1/2 -translate-y-1/2 ${
                  focusPlaceSliderOnLeft ? '-left-11' : '-right-11'
                } w-9 h-32 flex items-center justify-center touch-none cursor-ns-resize`}
              >
                <div className="relative w-[2px] h-24 rounded-full bg-amber-300/45">
                  <div
                    style={{
                      top: `${50 - exposure * 45}%`,
                    }}
                    className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-black/50 backdrop-blur-sm border border-amber-300/80 flex items-center justify-center text-amber-300 shadow"
                  >
                    <Sun className="w-3.5 h-3.5" />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Filter / Lens Name 1-Second HUD Overlay */}
          {filterHudLabel && cameraState === 'ready' && (
            <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center">
              <div className="px-5 py-2 rounded-full bg-black/35 backdrop-blur-md border border-white/10 text-base font-bold tracking-wide text-white shadow-lg">
                {filterHudLabel}
              </div>
            </div>
          )}

          {/* Lazy-Loading AR Lenses Indicator (shown briefly only on first AR use) */}
          {isArLoading && cameraState === 'ready' && (
            <div className="pointer-events-none fixed inset-x-0 top-20 z-30 flex justify-center px-4">
              <div className="flex items-center gap-2 px-4 py-2 rounded-full bg-black/55 backdrop-blur-md border border-purple-400/30 text-xs font-medium text-white shadow-lg">
                <Loader2 className="w-3.5 h-3.5 text-purple-300 animate-spin" />
                <span>جاري تجهيز عدسات الوجه...</span>
              </div>
            </div>
          )}

          {/* Interactive Mouth-Open Prompt (auto-fades on mouth open or timeout) */}
          {lensPromptText && !isArLoading && !isRecording && cameraState === 'ready' && (
            <div className="pointer-events-none fixed inset-x-0 top-24 z-20 flex justify-center px-4">
              <div className="px-4 py-1.5 rounded-full bg-black/45 backdrop-blur-md border border-white/15 text-xs font-semibold text-white/95 shadow-lg animate-pulse">
                {lensPromptText}
              </div>
            </div>
          )}

          {/* Countdown Timer Overlay (3s / 10s) */}
          {countdownRemaining !== null && (
            <div
              onClick={clearCountdown}
              onTouchStart={(e) => {
                e.stopPropagation();
                clearCountdown();
              }}
              className="fixed inset-0 z-30 flex flex-col items-center justify-center bg-black/20 backdrop-blur-[1px]"
            >
              <span className="text-8xl font-black text-white tabular-nums drop-shadow-[0_6px_28px_rgba(0,0,0,0.65)]">
                {countdownRemaining}
              </span>
              <span className="mt-3 px-3 py-1 rounded-full bg-black/40 backdrop-blur-md text-xs text-white/80">
                اضغط للإلغاء
              </span>
            </div>
          )}

          {/* ==================== CLEAN FLOATING TOP LAYER ==================== */}
          <div
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            className="fixed inset-x-0 top-0 z-20 flex items-center justify-between px-4 pt-[max(1rem,env(safe-area-inset-top))] pointer-events-none"
          >
            <button
              type="button"
              onClick={handleCloseCamera}
              aria-label="إغلاق الكاميرا"
              className="pointer-events-auto w-11 h-11 rounded-full bg-black/25 backdrop-blur-md border border-white/10 flex items-center justify-center text-white active:scale-90 transition"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="pointer-events-auto flex items-center justify-center">
              {isRecording ? (
                <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-red-600/85 backdrop-blur-md border border-white/20 shadow-lg">
                  <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                  <span className="text-xs font-bold tabular-nums tracking-wider text-white">
                    {formattedTimer}
                  </span>
                </div>
              ) : cleanRecipient ? (
                <div className="px-3.5 py-1.5 rounded-full bg-black/25 backdrop-blur-md border border-white/10 text-xs font-medium text-white/95 max-w-[200px] truncate">
                  إلى {cleanRecipient}
                </div>
              ) : null}
            </div>

            <div className="w-11 h-11" />
          </div>

          {/* ==================== FLOATING SIDE RAIL (4 CONTROLS ONLY) ==================== */}
          {cameraState === 'ready' && !isRecording && (
            <div
              onMouseDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              className="fixed left-3.5 top-24 z-20 flex flex-col items-center gap-1 p-1.5 rounded-full bg-black/25 backdrop-blur-md border border-white/10"
            >
              {/* 1. Flash */}
              <button
                type="button"
                onClick={handleToggleFlash}
                aria-label="الفلاش"
                className={`w-10 h-10 rounded-full flex items-center justify-center transition active:scale-90 ${
                  flashEnabled
                    ? 'bg-amber-300/20 text-amber-300'
                    : 'text-white/90 hover:bg-white/10'
                }`}
              >
                {flashEnabled ? (
                  <Zap className="w-5 h-5 fill-amber-300" />
                ) : (
                  <ZapOff className="w-5 h-5" />
                )}
              </button>

              {/* 2. Grid 3x3 */}
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  setShowGrid((g) => !g);
                }}
                aria-label="الشبكة"
                className={`w-10 h-10 rounded-full flex items-center justify-center transition active:scale-90 ${
                  showGrid ? 'bg-white/20 text-amber-300' : 'text-white/90 hover:bg-white/10'
                }`}
              >
                <Grid3X3 className="w-5 h-5" />
              </button>

              {/* 3. Timer (off / 3s / 10s) */}
              <button
                type="button"
                onClick={handleCycleTimer}
                aria-label="المؤقت"
                className={`relative w-10 h-10 rounded-full flex items-center justify-center transition active:scale-90 ${
                  timerSec > 0
                    ? 'bg-amber-300/20 text-amber-300'
                    : 'text-white/90 hover:bg-white/10'
                }`}
              >
                <Timer className="w-5 h-5" />
                {timerSec > 0 && (
                  <span className="absolute -bottom-0.5 -right-0.5 min-w-[18px] h-[16px] px-1 rounded-full bg-amber-300 text-black text-[9px] font-black leading-none flex items-center justify-center tabular-nums">
                    {timerSec}ث
                  </span>
                )}
              </button>

              {/* 4. Filters & AR Face Lenses Toggle */}
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  setShowFiltersTray((s) => !s);
                }}
                aria-label="الفلاتر وعدسات الوجه"
                className={`relative w-10 h-10 rounded-full flex items-center justify-center transition active:scale-90 ${
                  showFiltersTray || hasAnyActiveEffect
                    ? 'bg-white/20 text-amber-300'
                    : 'text-white/90 hover:bg-white/10'
                }`}
              >
                <Sparkles className="w-5 h-5" />
                {hasAnyActiveEffect && !showFiltersTray && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-purple-400 ring-2 ring-black/40" />
                )}
              </button>
            </div>
          )}

          {/* ==================== PRO BOTTOM CONTROL DECK ==================== */}
          {cameraState !== 'fallback' && (
            <div
              onMouseDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              className="fixed inset-x-0 bottom-0 z-20 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-2 px-5 flex flex-col items-center gap-3"
            >
              {/* Collapsible BISHO Signature Effects Tray: بيشو ✨ | مؤثرات | عدسات 🎭 */}
              {showFiltersTray && !isRecording && cameraState === 'ready' && (
                <div className="w-full max-w-md flex flex-col items-center gap-2">
                  {/* Sleek mini-tabs + quick reset button */}
                  <div className="flex items-center justify-center gap-2">
                    <div className="inline-flex items-center gap-1 p-1 rounded-full bg-black/40 backdrop-blur-md border border-white/12">
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(8);
                          setTrayTab('filters');
                        }}
                        className={`px-3.5 py-1 rounded-full text-[11px] font-bold transition-all ${
                          trayTab === 'filters'
                            ? 'bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white shadow-[0_0_12px_rgba(168,85,247,0.45)]'
                            : 'text-white/80 hover:text-white'
                        }`}
                      >
                        بيشو ✨
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(8);
                          setTrayTab('effects');
                        }}
                        className={`px-3.5 py-1 rounded-full text-[11px] font-bold transition-all ${
                          trayTab === 'effects'
                            ? 'bg-white text-black shadow'
                            : 'text-white/80 hover:text-white'
                        }`}
                      >
                        مؤثرات
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(8);
                          setTrayTab('lenses');
                          void triggerLazyLoadArLenses();
                        }}
                        className={`px-3.5 py-1 rounded-full text-[11px] font-bold transition-all flex items-center gap-1 ${
                          trayTab === 'lenses'
                            ? 'bg-gradient-to-r from-purple-500 to-cyan-500 text-white shadow'
                            : 'text-white/80 hover:text-white'
                        }`}
                      >
                        <span>عدسات</span>
                        <span>🎭</span>
                      </button>
                    </div>

                    {hasAnyActiveEffect && (
                      <button
                        type="button"
                        onClick={handleResetAllCameraEffects}
                        aria-label="إعادة تعيين للوضع الطبيعي"
                        className="h-7 px-2.5 rounded-full bg-black/45 backdrop-blur-md border border-white/15 text-[10px] font-bold text-white/85 hover:bg-white/15 flex items-center gap-1 active:scale-95 transition"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>طبيعي</span>
                      </button>
                    )}
                  </div>

                  {/* Smooth 0%–100% Filter Intensity Slider (visible on بيشو ✨ tab when a color grade is active) */}
                  {trayTab === 'filters' && activeFilterId !== 'natural' && (
                    <div className="w-full max-w-[300px] flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-black/40 backdrop-blur-md border border-purple-400/25">
                      <span className="text-[10px] font-semibold text-purple-200 shrink-0">
                        القوة
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={1}
                        value={filterIntensity}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setFilterIntensity(val);
                          filterIntensityRef.current = val;
                        }}
                        className="flex-1 h-1.5 rounded-full accent-purple-400 cursor-pointer bg-white/20"
                      />
                      <span className="text-[10px] font-bold text-white tabular-nums w-8 text-left">
                        {filterIntensity}%
                      </span>
                    </div>
                  )}

                  {/* Tray Content: BISHO Color Grades | Live Visual Effects | AR Face Lenses */}
                  <div className="w-full overflow-x-auto no-scrollbar py-0.5">
                    {trayTab === 'filters' ? (
                      <div className="flex items-center justify-center gap-3 px-2 min-w-max mx-auto">
                        {ALL_BISHO_CAMERA_FILTERS.map((filter) => {
                          const isActive = filter.id === activeFilterId;
                          return (
                            <button
                              key={filter.id}
                              type="button"
                              onClick={() => {
                                triggerHaptic(8);
                                setActiveFilterId(filter.id);
                                activeFilterIdRef.current = filter.id;
                                showFilterHud(filter.label);
                              }}
                              className="flex flex-col items-center gap-1 group"
                            >
                              <div
                                style={
                                  isActive
                                    ? { boxShadow: `0 0 15px ${filter.ringGlow}` }
                                    : undefined
                                }
                                className={`w-11 h-11 rounded-full p-[2px] transition-all duration-200 ${
                                  isActive
                                    ? 'ring-2 ring-purple-400 scale-110'
                                    : 'ring-1 ring-white/25 opacity-85 group-active:scale-95'
                                }`}
                              >
                                <div
                                  className={`w-full h-full rounded-full bg-gradient-to-br ${filter.swatchGradient} flex items-center justify-center`}
                                >
                                  {filter.isSignature && (
                                    <span className="w-1.5 h-1.5 rounded-full bg-white/90 shadow-sm" />
                                  )}
                                </div>
                              </div>
                              <span
                                className={`text-[10px] font-medium whitespace-nowrap transition-colors ${
                                  isActive ? 'text-purple-200 font-bold' : 'text-white/80'
                                }`}
                              >
                                {filter.shortLabel}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ) : trayTab === 'effects' ? (
                      <div className="flex items-center justify-center gap-3 px-2 min-w-max mx-auto">
                        {BISHO_LIVE_EFFECTS.map((effect) => {
                          const isActive = effect.id === activeEffectId;
                          return (
                            <button
                              key={effect.id}
                              type="button"
                              onClick={() => handleSelectEffect(effect.id, true)}
                              className="flex flex-col items-center gap-1 group"
                            >
                              <div
                                className={`w-12 h-12 rounded-full p-[2px] transition-all duration-200 ${
                                  isActive
                                    ? 'ring-2 ring-purple-400 scale-110 shadow-[0_0_16px_rgba(192,132,252,0.55)]'
                                    : 'ring-1 ring-white/25 opacity-85 group-active:scale-95'
                                }`}
                              >
                                <div
                                  className={`w-full h-full rounded-full bg-gradient-to-br ${effect.swatchGradient} flex items-center justify-center text-base shadow-inner`}
                                >
                                  <span className="leading-none drop-shadow">{effect.emoji}</span>
                                </div>
                              </div>
                              <span
                                className={`text-[10px] font-medium whitespace-nowrap transition-colors ${
                                  isActive ? 'text-purple-200 font-bold' : 'text-white/80'
                                }`}
                              >
                                {effect.shortLabel}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="flex items-center justify-center gap-3 px-2 min-w-max mx-auto">
                        {AR_FACE_LENSES.map((lens) => {
                          const isActive = lens.id === activeLensId;
                          return (
                            <button
                              key={lens.id}
                              type="button"
                              onClick={() => handleSelectLens(lens.id, true)}
                              className="flex flex-col items-center gap-1 group"
                            >
                              <div
                                className={`w-12 h-12 rounded-full p-[2px] transition-all duration-200 ${
                                  isActive
                                    ? 'ring-2 ring-purple-400 scale-110 shadow-[0_0_16px_rgba(192,132,252,0.55)]'
                                    : 'ring-1 ring-white/25 opacity-85 group-active:scale-95'
                                }`}
                              >
                                <div
                                  className={`w-full h-full rounded-full bg-gradient-to-br ${lens.accentGradient} flex items-center justify-center text-lg shadow-inner`}
                                >
                                  <span className="leading-none drop-shadow">{lens.emoji}</span>
                                </div>
                              </div>
                              <span
                                className={`text-[10px] font-medium whitespace-nowrap transition-colors ${
                                  isActive ? 'text-purple-200 font-bold' : 'text-white/80'
                                }`}
                              >
                                {lens.label}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* iPhone-style Zoom Indicators (1x / 2x / 3x) */}
              {cameraState === 'ready' && (
                <div
                  dir="ltr"
                  className="flex items-center gap-1.5 px-1.5 py-1 rounded-full bg-black/30 backdrop-blur-md border border-white/10"
                >
                  {ZOOM_PRESETS.map((preset) => {
                    const isActive = preset === closestZoomPreset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          triggerHaptic(8);
                          applyZoomLevel(preset);
                        }}
                        className={`min-w-[34px] h-[34px] px-1.5 rounded-full text-[11px] font-bold tabular-nums transition-all duration-200 flex items-center justify-center ${
                          isActive
                            ? 'bg-white text-black scale-105 shadow'
                            : 'text-white/80 hover:text-white active:scale-90'
                        }`}
                      >
                        {isActive ? formattedActiveZoom : `${preset}x`}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Unified Shutter Row: Gallery | Pro Shutter | Single Flip Camera */}
              <div className="w-full max-w-sm flex items-center justify-between px-3">
                {/* Gallery Frosted Glass Button */}
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  disabled={isRecording}
                  aria-label="المعرض"
                  className="w-12 h-12 rounded-2xl bg-black/30 backdrop-blur-md border border-white/20 flex items-center justify-center text-white active:scale-90 transition disabled:opacity-35"
                >
                  <ImageIcon className="w-5 h-5" />
                </button>

                {/* Unified Pro Shutter Button with Circular SVG Progress Ring */}
                <div className="relative w-[84px] h-[84px] flex items-center justify-center">
                  <svg
                    viewBox="0 0 84 84"
                    className="pointer-events-none absolute inset-0 w-full h-full -rotate-90"
                  >
                    <circle
                      cx="42"
                      cy="42"
                      r={ringRadius}
                      fill="none"
                      stroke="rgba(255,255,255,0.9)"
                      strokeWidth="3.2"
                      className={isRecording ? 'opacity-30' : 'opacity-95'}
                    />
                    {isRecording && (
                      <circle
                        cx="42"
                        cy="42"
                        r={ringRadius}
                        fill="none"
                        stroke="#EF4444"
                        strokeWidth="4"
                        strokeLinecap="round"
                        strokeDasharray={ringCircumference}
                        strokeDashoffset={ringOffset}
                      />
                    )}
                  </svg>

                  <button
                    type="button"
                    onPointerDown={handleShutterPointerDown}
                    onPointerUp={handleShutterPointerUp}
                    onPointerCancel={handleShutterPointerCancel}
                    onContextMenu={(e) => e.preventDefault()}
                    disabled={cameraState !== 'ready'}
                    aria-label={
                      isRecording
                        ? 'إيقاف التسجيل'
                        : captureMode === 'video'
                        ? 'بدء التسجيل'
                        : 'التقاط صورة أو اضغط مطولاً للفيديو'
                    }
                    className="relative w-[72px] h-[72px] rounded-full flex items-center justify-center focus:outline-none touch-none disabled:opacity-40"
                  >
                    <span
                      className={`block transition-all duration-200 ease-out shadow-inner ${
                        isRecording
                          ? 'w-7 h-7 rounded-[9px] bg-red-500 scale-100'
                          : captureMode === 'video'
                          ? `w-[60px] h-[60px] rounded-full bg-red-500 ${
                              isShutterPressed ? 'scale-[0.86]' : 'scale-100'
                            }`
                          : `w-[60px] h-[60px] rounded-full bg-white ${
                              isShutterPressed ? 'scale-[0.86] bg-white/90' : 'scale-100'
                            }`
                      }`}
                    />
                  </button>
                </div>

                {/* Single Flip Camera Button with smooth 180° spin */}
                <button
                  type="button"
                  onClick={handleFlipCamera}
                  disabled={isRecording}
                  aria-label="تبديل الكاميرا"
                  className="w-12 h-12 rounded-full bg-black/30 backdrop-blur-md border border-white/15 flex items-center justify-center text-white active:scale-90 transition disabled:opacity-35"
                >
                  <RefreshCw
                    style={{ transform: `rotate(${flipSpinDeg}deg)` }}
                    className="w-5 h-5 transition-transform duration-500 ease-out"
                  />
                </button>
              </div>

              {/* Sleek Unboxed Sliding Mode Switcher (Photo • Video) */}
              <div
                onTouchStart={handleModeBarTouchStart}
                onTouchEnd={handleModeBarTouchEnd}
                className={`flex items-center justify-center gap-7 pt-0.5 transition-opacity duration-200 ${
                  isRecording ? 'opacity-0 pointer-events-none' : 'opacity-100'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (captureMode !== 'photo') {
                      triggerHaptic(8);
                      setCaptureMode('photo');
                    }
                  }}
                  className="relative py-1 px-2 flex flex-col items-center gap-1 transition-all duration-200"
                >
                  <span
                    className={`text-xs tracking-wide transition-all duration-200 ${
                      captureMode === 'photo'
                        ? 'text-amber-300 font-bold scale-105'
                        : 'text-white/55 font-medium hover:text-white/80'
                    }`}
                  >
                    صورة
                  </span>
                  <span
                    className={`w-1 h-1 rounded-full bg-amber-300 transition-all duration-200 ${
                      captureMode === 'photo' ? 'opacity-100 scale-100' : 'opacity-0 scale-0'
                    }`}
                  />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (captureMode !== 'video') {
                      triggerHaptic(8);
                      setCaptureMode('video');
                    }
                  }}
                  className="relative py-1 px-2 flex flex-col items-center gap-1 transition-all duration-200"
                >
                  <span
                    className={`text-xs tracking-wide transition-all duration-200 ${
                      captureMode === 'video'
                        ? 'text-amber-300 font-bold scale-105'
                        : 'text-white/55 font-medium hover:text-white/80'
                    }`}
                  >
                    فيديو
                  </span>
                  <span
                    className={`w-1 h-1 rounded-full bg-amber-300 transition-all duration-200 ${
                      captureMode === 'video' ? 'opacity-100 scale-100' : 'opacity-0 scale-0'
                    }`}
                  />
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default BishoCamera;
