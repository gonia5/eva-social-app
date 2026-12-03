import React, { useState, useRef, useEffect } from 'react';
import { 
  X, 
  Send, 
  Image as ImageIcon, 
  Video as VideoIcon, 
  Palette, 
  Volume2, 
  VolumeX, 
  Trash2, 
  Check,
  Loader2
} from 'lucide-react';
import { useEva } from '../context/EvaContext';
import { startBackgroundUpload } from '../services/uploadManager';
import { getSupabaseClient } from '../supabaseClient';
import {
  moderateImage,
  formatModerationProgressLabel,
} from '../lib/imageModeration';
import {
  moderateMediaBeforeUpload,
  ModerationStatus,
} from '../lib/mediaModeration';
import {
  useModerationRejectionToast,
  ModerationRejectionToastPortal,
  RejectedMediaOverlay,
} from './ModerationRejectionToast';
import {
  validateMediaFile,
  safeRevokeObjectUrl,
  sanitizeTextInput,
  TEXT_LIMITS,
} from '../lib/security';

// Hardcoded Cloudinary Configuration
const cloudName = 'vpnyjb3i';
const uploadPreset = 'eva.storb';

export { cloudName, uploadPreset };

// Upload helpers moved to uploadManager.ts

interface CreateHubModalProps {
  isOpen?: boolean;
  onClose?: () => void;
  currentUser?: any;
  setActiveTab?: (tab: any) => void;
  onPostCreated?: (newPost: any) => void;
  onReelCreated?: (newReel: any) => void;
  onStoryCreated?: (newStory: any) => void;
}

const STORY_PRESET_GRADIENTS = [
  'from-[#120324] via-[#3b0764] to-[#09090b]',
  'from-[#051923] via-[#003554] to-[#09090b]',
  'from-[#240046] via-[#5a189a] to-[#10002b]',
  'from-[#1f001b] via-[#4a0033] to-[#09090b]'
];

export const CreateHubModal: React.FC<CreateHubModalProps> = ({
  isOpen,
  onClose,
  currentUser: propCurrentUser,
  setActiveTab: propSetActiveTab,
  onPostCreated,
  onReelCreated,
  onStoryCreated
}) => {
  let contextUser: any = null;
  let isCreateHubOpen = false;
  let setIsCreateHubOpen: ((open: boolean) => void) | null = null;
  let evaContext: any = null;

  try {
    evaContext = useEva();
    contextUser = evaContext?.currentUser;
    isCreateHubOpen = Boolean(evaContext?.isCreateHubOpen);
    setIsCreateHubOpen = evaContext?.setIsCreateHubOpen;
  } catch {
    // context fallback
  }

  const showModal = isOpen !== undefined ? isOpen : isCreateHubOpen;
  const rawClose = onClose || (() => setIsCreateHubOpen?.(false));
  const activeUser = propCurrentUser || contextUser;
  const switchGlobalTab = propSetActiveTab || evaContext?.setActiveTab;

  const [activeTab, setActiveTab] = useState<'reels' | 'story' | 'post'>('post');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCheckingModeration, setIsCheckingModeration] = useState(false);
  const [moderationProgress, setModerationProgress] = useState(0);
  const [isMediaRejected, setIsMediaRejected] = useState(false);
  const publishInFlightRef = useRef(false);
  const moderationAbortRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef(true);
  const replaceMediaInputRef = useRef<HTMLInputElement | null>(null);

  const { rejectionToast, triggerRejectionToast, clearRejectionToast } =
    useModerationRejectionToast(showModal);

  const cancelActiveModeration = () => {
    moderationAbortRef.current?.abort();
    moderationAbortRef.current = null;
    publishInFlightRef.current = false;
    clearRejectionToast();
    if (isMountedRef.current) {
      setIsMediaRejected(false);
      setIsCheckingModeration(false);
      setModerationProgress(0);
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    cancelActiveModeration();
    rawClose();
  };

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      moderationAbortRef.current?.abort();
      moderationAbortRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!showModal) {
      moderationAbortRef.current?.abort();
      moderationAbortRef.current = null;
      publishInFlightRef.current = false;
      setIsMediaRejected(false);
      setIsCheckingModeration(false);
      setModerationProgress(0);
      setIsSubmitting(false);
    }
  }, [showModal]);

  // Story State
  const [storyText, setStoryText] = useState('');
  const [isTypingStory, setIsTypingStory] = useState(false);
  const [storyBgIndex, setStoryBgIndex] = useState(0);
  const [storyMediaUrl, setStoryMediaUrl] = useState<string | null>(null);
  const [storyImageFile, setStoryImageFile] = useState<File | null>(null);
  const [storyTextPos, setStoryTextPos] = useState({ x: 50, y: 45 });
  const storyCanvasRef = useRef<HTMLDivElement>(null);
  const storyInputRef = useRef<HTMLInputElement>(null);
  const storyFileRef = useRef<HTMLInputElement>(null);

  // Reels State
  const [reelFile, setReelFile] = useState<File | null>(null);
  const [reelPreviewUrl, setReelPreviewUrl] = useState<string | null>(null);
  const [reelCaption, setReelCaption] = useState('');
  const [isMuted, setIsMuted] = useState(false);
  const reelFileRef = useRef<HTMLInputElement>(null);

  // Post State
  const [postCaption, setPostCaption] = useState('');
  const [postImageFile, setPostImageFile] = useState<File | null>(null);
  const [postImagePreview, setPostImagePreview] = useState<string | null>(null);
  const postFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isTypingStory && storyInputRef.current) {
      storyInputRef.current.focus();
    }
  }, [isTypingStory]);

  useEffect(() => {
    const url = postImagePreview;
    return () => safeRevokeObjectUrl(url);
  }, [postImagePreview]);

  useEffect(() => {
    const url = reelPreviewUrl;
    return () => safeRevokeObjectUrl(url);
  }, [reelPreviewUrl]);

  useEffect(() => {
    const url = storyMediaUrl;
    return () => safeRevokeObjectUrl(url);
  }, [storyMediaUrl]);

  if (!showModal) return null;

  const handleCanvasClick = (e: React.MouseEvent<HTMLDivElement> | React.TouchEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('.story-no-click')) return;
    if (storyCanvasRef.current) {
      const rect = storyCanvasRef.current.getBoundingClientRect();
      const clientX = 'touches' in e ? e.touches[0].clientX : (e as React.MouseEvent).clientX;
      const clientY = 'touches' in e ? e.touches[0].clientY : (e as React.MouseEvent).clientY;
      const x = Math.min(Math.max(15, ((clientX - rect.left) / rect.width) * 100), 85);
      const y = Math.min(Math.max(15, ((clientY - rect.top) / rect.height) * 100), 85);
      setStoryTextPos({ x, y });
      setIsTypingStory(true);
    }
  };

  const showNotification = (msg: string) => {
    evaContext?.showToast?.(msg, undefined, 'info');
  };

  const handlePublish = async () => {
    if (isSubmitting || isCheckingModeration || publishInFlightRef.current) return;
    publishInFlightRef.current = true;

    try {
      // Strict pre-upload AI moderation check for Post, Story & Reel media (abortable on modal exit)
      moderationAbortRef.current?.abort();
      const controller = new AbortController();
      moderationAbortRef.current = controller;

      const handleModProgress = (pct: number) => {
        if (isMountedRef.current && !controller.signal.aborted) {
          setModerationProgress(pct);
        }
      };

      let resolvedModStatus: ModerationStatus = 'approved';
      let resolvedModReason: string | undefined;

      if (activeTab === 'post') {
        const textToMod = postCaption.trim() || undefined;
        if (postImageFile) {
          setModerationProgress(0);
          setIsCheckingModeration(true);
          const visualMod = await moderateMediaBeforeUpload(postImageFile, 'post', {
            signal: controller.signal,
            onProgress: handleModProgress,
          });
          if (moderationAbortRef.current === controller) moderationAbortRef.current = null;
          if (controller.signal.aborted || visualMod.aborted || !isMountedRef.current) return;
          setIsCheckingModeration(false);
          setModerationProgress(0);
          if (visualMod.decision === 'reject') {
            setIsMediaRejected(true);
            triggerRejectionToast(visualMod.reason_ar);
            return;
          }
          if (visualMod.decision === 'review') {
            resolvedModStatus = 'pending_review';
            resolvedModReason = visualMod.reason_ar;
          }
        } else if (textToMod) {
          setModerationProgress(0);
          setIsCheckingModeration(true);
          const modResult = await moderateImage('', textToMod, controller.signal, handleModProgress);
          if (moderationAbortRef.current === controller) moderationAbortRef.current = null;
          if (controller.signal.aborted || modResult.aborted || !isMountedRef.current) return;
          setIsCheckingModeration(false);
          setModerationProgress(0);
          if (!modResult.safe) {
            triggerRejectionToast(modResult.reason_ar);
            return;
          }
        }
      } else if (activeTab === 'story') {
        const textToMod = storyText.trim() || undefined;
        if (storyImageFile) {
          setModerationProgress(0);
          setIsCheckingModeration(true);
          const visualMod = await moderateMediaBeforeUpload(storyImageFile, 'story', {
            signal: controller.signal,
            onProgress: handleModProgress,
          });
          if (moderationAbortRef.current === controller) moderationAbortRef.current = null;
          if (controller.signal.aborted || visualMod.aborted || !isMountedRef.current) return;
          setIsCheckingModeration(false);
          setModerationProgress(0);
          if (visualMod.decision === 'reject') {
            setIsMediaRejected(true);
            triggerRejectionToast(visualMod.reason_ar);
            return;
          }
          if (visualMod.decision === 'review') {
            resolvedModStatus = 'pending_review';
            resolvedModReason = visualMod.reason_ar;
          }
        } else if (textToMod) {
          setModerationProgress(0);
          setIsCheckingModeration(true);
          const modResult = await moderateImage('', textToMod, controller.signal, handleModProgress);
          if (moderationAbortRef.current === controller) moderationAbortRef.current = null;
          if (controller.signal.aborted || modResult.aborted || !isMountedRef.current) return;
          setIsCheckingModeration(false);
          setModerationProgress(0);
          if (!modResult.safe) {
            triggerRejectionToast(modResult.reason_ar);
            return;
          }
        }
      } else if (activeTab === 'reels') {
        if (reelFile) {
          setModerationProgress(0);
          setIsCheckingModeration(true);
          const visualMod = await moderateMediaBeforeUpload(reelFile, 'reel', {
            signal: controller.signal,
            onProgress: handleModProgress,
          });
          if (moderationAbortRef.current === controller) moderationAbortRef.current = null;
          if (controller.signal.aborted || visualMod.aborted || !isMountedRef.current) return;
          setIsCheckingModeration(false);
          setModerationProgress(0);
          if (visualMod.decision === 'reject') {
            setIsMediaRejected(true);
            triggerRejectionToast(visualMod.reason_ar);
            return;
          }
          if (visualMod.decision === 'review') {
            resolvedModStatus = 'pending_review';
            resolvedModReason = visualMod.reason_ar;
          }
        }
      }

      const options = {
        user: {
          id: String(activeUser?.id || activeUser?.username || 'eva_user'),
          username: activeUser?.username || 'عضو EVA',
          avatar: activeUser?.avatarUrl || activeUser?.avatar || activeUser?.avatar_url || '',
        },
        moderationStatus: resolvedModStatus,
        moderationReason: resolvedModReason,
        updateUserXp: resolvedModStatus === 'pending_review' ? undefined : evaContext?.updateUserXp,
        onSuccess: (item: any) => {
          if (resolvedModStatus === 'pending_review') {
            showNotification('تم حفظ المحتوى قيد المراجعة ولن يظهر للعامة حتى الموافقة.');
          }
          if (activeTab === 'post') onPostCreated?.(item);
          else if (activeTab === 'reels') onReelCreated?.(item);
          else if (activeTab === 'story') onStoryCreated?.(item);
        }
      };

      if (activeTab === 'post') {
        startBackgroundUpload({
          ...options,
          type: 'post',
          file: postImageFile,
          alreadyModerated: true,
          previewUrl: postImagePreview || undefined,
          caption: sanitizeTextInput(postCaption, TEXT_LIMITS.post),
        });
        setPostCaption('');
        setPostImageFile(null);
        setPostImagePreview(null);
        handleClose();
        switchGlobalTab?.('feed');
      } else if (activeTab === 'reels' && reelFile) {
        startBackgroundUpload({
          ...options,
          type: 'reels',
          file: reelFile,
          alreadyModerated: true,
          previewUrl: reelPreviewUrl || undefined,
          caption: sanitizeTextInput(reelCaption, TEXT_LIMITS.post),
        });
        setReelFile(null);
        setReelPreviewUrl(null);
        setReelCaption('');
        handleClose();
        switchGlobalTab?.('reels');
      } else if (activeTab === 'story') {
        startBackgroundUpload({
          ...options,
          type: 'story',
          file: storyImageFile,
          alreadyModerated: true,
          previewUrl: storyMediaUrl || undefined,
          storyText: sanitizeTextInput(storyText, TEXT_LIMITS.storyCaption),
          storyBgIndex: storyBgIndex,
        });
        setStoryText('');
        setStoryMediaUrl(null);
        setStoryImageFile(null);
        handleClose();
      }
    } catch (err: any) {
      setIsCheckingModeration(false);
      setModerationProgress(0);
      console.error('CreateHub handlePublish error:', err);
      const detail = err?.message || (typeof err === 'object' ? JSON.stringify(err) : String(err)) || 'خطأ غير معروف';
      evaContext?.showToast?.(`فشل النشر: ${detail}`, undefined, 'error');
    } finally {
      publishInFlightRef.current = false;
    }
  };

  const isPublishReady = 
    (activeTab === 'post' && (postCaption.trim().length > 0 || !!postImagePreview)) ||
    (activeTab === 'reels' && !!reelFile) ||
    (activeTab === 'story' && (storyText.trim().length > 0 || !!storyMediaUrl || !!storyImageFile));

  return (
    <div
      className="fixed inset-0 z-50 h-[100dvh] w-full bg-white dark:bg-black flex flex-col justify-between overflow-hidden select-none font-sans transition-colors sheet-transition"
      style={{ transform: 'translateZ(0)', willChange: 'transform' }}
    >
      {/* Top Header */}
      <div className="relative z-40 w-full px-4 pt-10 pb-3 flex items-center justify-between bg-gradient-to-b from-white/90 via-white/50 to-transparent dark:from-black/80 dark:via-black/40 dark:to-transparent">
        <button
          type="button"
          onClick={handleClose}
          className="story-no-click p-2.5 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-900 border border-gray-200 dark:bg-black/40 dark:hover:bg-black/60 dark:text-white dark:border-white/10 backdrop-blur-md active:scale-90 transition-all cursor-pointer"
        >
          <X className="w-5 h-5"/>
        </button>

        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-purple-500 shadow-[0_0_8px_#a855f7]" />
          <span className="text-sm font-bold text-gray-900 dark:text-white drop-shadow">
            {activeTab === 'post' && 'منشور جديد'}
            {activeTab === 'reels' && 'Bishot جديد'}
            {activeTab === 'story' && 'قصة جديدة'}
          </span>
        </div>

        <button
          type="button"
          onClick={handlePublish}
          disabled={!isPublishReady || isSubmitting || isCheckingModeration}
          className={`story-no-click py-2 px-5 rounded-full font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer tabular-nums ${
            isPublishReady && !isSubmitting && !isCheckingModeration
              ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white shadow-[0_0_15px_rgba(168,85,247,0.6)] active:scale-95'
              : isCheckingModeration
                ? 'bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white opacity-95 cursor-not-allowed'
                : 'bg-gray-200 dark:bg-white/10 text-gray-400 dark:text-zinc-400 cursor-not-allowed border border-gray-300 dark:border-white/5'
          }`}
        >
          {isSubmitting || isCheckingModeration ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin"/>
          ) : (
            <Send className="w-3.5 h-3.5 rotate-180"/>
          )}
          <span>
            {isCheckingModeration
              ? formatModerationProgressLabel(moderationProgress)
              : isSubmitting
              ? 'جارٍ النشر...'
              : 'مشاركة 🚀'}
          </span>
        </button>
      </div>

      {isCheckingModeration && (
        <div className="relative z-40 w-full px-4 pb-2 shrink-0">
          <div className="h-1.5 w-full rounded-full bg-black/10 dark:bg-white/15 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] transition-all duration-200 ease-out"
              style={{ width: `${moderationProgress}%` }}
            />
          </div>
        </div>
      )}

      {/* Main Viewport */}
      <div className="flex-1 relative w-full h-full overflow-hidden flex items-center justify-center">
        {/* POST MODE */}
        {activeTab === 'post' && (
          <div className="w-full h-full flex flex-col justify-center px-4">
            <div className="w-full max-w-sm mx-auto bg-white/95 dark:bg-zinc-900/88 backdrop-blur-md gpu-layer border border-gray-200 dark:border-zinc-800/80 rounded-3xl p-5 flex flex-col gap-4 shadow-2xl transition-colors">
              <textarea
                value={postCaption}
                onChange={(e) => setPostCaption(e.target.value)}
                placeholder="ما الذي يدور في ذهنك اليوم؟..."
                rows={4}
                className="w-full bg-transparent text-sm text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-zinc-500 focus:outline-none resize-none leading-relaxed text-right"
                dir="rtl"
              />

              {postImagePreview && (
                <div className="relative w-full h-44 rounded-2xl overflow-hidden border border-gray-200 dark:border-zinc-800">
                  <img src={postImagePreview} alt="Preview" className="w-full h-full object-cover" />
                  {isMediaRejected && (
                    <RejectedMediaOverlay
                      isVideo={false}
                      onReplaceClick={() => replaceMediaInputRef.current?.click()}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setPostImageFile(null);
                      setPostImagePreview(null);
                      setIsMediaRejected(false);
                      clearRejectionToast();
                    }}
                    className="absolute top-2 right-2 z-30 p-1.5 rounded-full bg-black/70 hover:bg-red-600 text-white cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4"/>
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => postFileRef.current?.click()}
                className="py-2.5 px-4 rounded-xl bg-gray-100 hover:bg-gray-200 dark:bg-zinc-800 dark:hover:bg-zinc-700/80 border border-gray-200 dark:border-zinc-700/80 text-xs font-semibold text-gray-700 dark:text-zinc-300 flex items-center justify-center gap-2 active:scale-95 transition-all cursor-pointer"
              >
                <ImageIcon className="w-4 h-4 text-purple-500"/>
                <span>{postImagePreview ? 'تغيير الصورة' : 'إرفاق صورة للمنشور'}</span>
              </button>
              <input type="file" ref={postFileRef} accept="image/*" className="hidden" onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                const validation = validateMediaFile(file, 'image');
                if (!validation.valid) {
                  showNotification(validation.error || 'ملف صورة غير صالح');
                  return;
                }
                setPostImageFile(file);
                setPostImagePreview(URL.createObjectURL(file));
                setIsMediaRejected(false);
                clearRejectionToast();
              }} />
            </div>
          </div>
        )}

        {/* REELS MODE */}
        {activeTab === 'reels' && (
          <div className="w-full h-full bg-black relative flex items-center justify-center">
            {reelPreviewUrl ? (
              <>
                <video 
                  src={reelPreviewUrl} 
                  autoPlay 
                  loop 
                  playsInline 
                  muted={isMuted}
                  className="w-full h-full object-cover" 
                />
                {isMediaRejected && (
                  <RejectedMediaOverlay
                    isVideo
                    onReplaceClick={() => replaceMediaInputRef.current?.click()}
                    className="pb-16"
                  />
                )}
                
                <div className="absolute top-4 left-4 z-30 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsMuted(!isMuted)}
                    className="p-2.5 rounded-full bg-black/50 backdrop-blur-md border border-white/10 text-white cursor-pointer"
                  >
                    {isMuted ? <VolumeX className="w-5 h-5 text-red-400"/> : <Volume2 className="w-5 h-5 text-green-400"/>}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReelFile(null);
                      setReelPreviewUrl(null);
                      setIsMediaRejected(false);
                      clearRejectionToast();
                    }}
                    className="p-2.5 rounded-full bg-black/50 backdrop-blur-md border border-white/10 text-red-400 cursor-pointer"
                  >
                    <Trash2 className="w-5 h-5"/>
                  </button>
                </div>

                <div className="absolute bottom-20 inset-x-6 z-30">
                  <input
                    type="text"
                    value={reelCaption}
                    onChange={(e) => setReelCaption(e.target.value)}
                    placeholder="اكتب وصفاً لـ Bishot..."
                    className="w-full bg-black/60 backdrop-blur-md border border-white/15 rounded-2xl px-4 py-3 text-sm text-white placeholder-zinc-400 focus:outline-none focus:border-purple-500 text-right"
                    dir="rtl"
                  />
                </div>
              </>
            ) : (
              <div
                onClick={() => reelFileRef.current?.click()}
                className="w-full h-full flex flex-col items-center justify-center gap-3 cursor-pointer p-6"
              >
                <div className="w-16 h-16 rounded-full bg-white/5 border border-purple-500/40 flex items-center justify-center text-purple-400 shadow-[0_0_25px_rgba(168,85,247,0.2)]">
                  <VideoIcon className="w-8 h-8"/>
                </div>
                <h3 className="text-base font-bold text-white">اختر مقطع فيديو لـ Bishot</h3>
                <span className="text-xs text-zinc-500">انقر لفتح المعرض</span>
              </div>
            )}
            <input type="file" ref={reelFileRef} accept="video/*" className="hidden" onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) {
                const validation = validateMediaFile(file, 'video');
                if (!validation.valid) {
                  showNotification(validation.error || 'ملف فيديو غير صالح');
                  return;
                }
                setReelFile(file);
                setReelPreviewUrl(URL.createObjectURL(file));
                setIsMediaRejected(false);
                clearRejectionToast();
              }
            }} />
          </div>
        )}

        {/* STORY MODE */}
        {activeTab === 'story' && (
          <div
            ref={storyCanvasRef}
            onClick={handleCanvasClick}
            className={`w-full h-full bg-gradient-to-b ${STORY_PRESET_GRADIENTS[storyBgIndex]} relative flex items-center justify-center cursor-text`}
          >
            {storyMediaUrl && (
              <img src={storyMediaUrl} alt="Story Background" className="absolute inset-0 w-full h-full object-cover" />
            )}
            {storyMediaUrl && isMediaRejected && (
              <RejectedMediaOverlay
                isVideo={false}
                onReplaceClick={() => replaceMediaInputRef.current?.click()}
                className="z-[25] story-no-click"
              />
            )}

            <div className="absolute top-4 left-4 z-30 flex flex-col gap-3 story-no-click">
              <button
                type="button"
                onClick={() => setStoryBgIndex((prev) => (prev + 1) % STORY_PRESET_GRADIENTS.length)}
                className="p-2.5 rounded-full bg-black/40 backdrop-blur-md border border-white/10 text-purple-400 cursor-pointer"
              >
                <Palette className="w-5 h-5"/>
              </button>
              <button
                type="button"
                onClick={() => storyFileRef.current?.click()}
                className="p-2.5 rounded-full bg-black/40 backdrop-blur-md border border-white/10 text-cyan-400 cursor-pointer"
              >
                <ImageIcon className="w-5 h-5"/>
              </button>
              <input type="file" ref={storyFileRef} accept="image/*" className="hidden" onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                const validation = validateMediaFile(file, 'image');
                if (!validation.valid) {
                  showNotification(validation.error || 'ملف صورة غير صالح');
                  return;
                }
                setStoryImageFile(file);
                setStoryMediaUrl(URL.createObjectURL(file));
                setIsMediaRejected(false);
                clearRejectionToast();
              }} />
            </div>

            {isTypingStory ? (
              <div
                style={{ top: `${storyTextPos.y}%`, left: `${storyTextPos.x}%`, transform: 'translate(-50%, -50%)' }}
                className="absolute z-30 max-w-[85%] story-no-click"
              >
                <div className="flex items-center gap-2 bg-black/60 backdrop-blur-md px-4 py-2 rounded-2xl border border-white/20 shadow-2xl">
                  <input
                    ref={storyInputRef}
                    type="text"
                    value={storyText}
                    onChange={(e) => setStoryText(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') setIsTypingStory(false); }}
                    placeholder="اكتب هنا..."
                    className="bg-transparent text-white font-bold text-lg text-center focus:outline-none min-w-[120px] placeholder-white/40"
                    dir="auto"
                  />
                  <button
                    type="button"
                    onClick={() => setIsTypingStory(false)}
                    className="p-1 rounded-full bg-purple-600 text-white cursor-pointer"
                  >
                    <Check className="w-4 h-4"/>
                  </button>
                </div>
              </div>
            ) : storyText.trim() !== '' ? (
              <div
                style={{ top: `${storyTextPos.y}%`, left: `${storyTextPos.x}%`, transform: 'translate(-50%, -50%)' }}
                onClick={(e) => { e.stopPropagation(); setIsTypingStory(true); }}
                className="absolute z-20 max-w-[85%] px-5 py-3 rounded-2xl bg-black/40 backdrop-blur-md border border-white/15 text-white font-extrabold text-lg text-center drop-shadow-xl"
              >
                <p dir="auto">{storyText}</p>
              </div>
            ) : null}
          </div>
        )}
      </div>

      {/* Bottom Mode Switcher */}
      <div className="relative z-40 w-full pb-[max(1.75rem,env(safe-area-inset-bottom))] pt-3 px-6 flex items-center justify-center gap-10 bg-gradient-to-t from-white via-white/80 to-transparent dark:from-black dark:via-black/80 dark:to-transparent transition-colors">
        <button
          type="button"
          onClick={() => { setActiveTab('reels'); setIsMediaRejected(false); clearRejectionToast(); }}
          className={`text-sm transition-all relative py-1.5 cursor-pointer ${
            activeTab === 'reels' ? 'text-gray-900 dark:text-white font-extrabold scale-110 drop-shadow' : 'text-gray-500 hover:text-gray-900 dark:text-zinc-500 dark:hover:text-zinc-300'
          }`}
        >
          Bishot
          {activeTab === 'reels' && (
            <span className="absolute bottom-0 inset-x-0 h-0.5 bg-gradient-to-r from-purple-500 to-indigo-500 rounded-full shadow-[0_0_8px_#a855f7]" />
          )}
        </button>

        <button
          type="button"
          onClick={() => { setActiveTab('story'); setIsMediaRejected(false); clearRejectionToast(); }}
          className={`text-sm transition-all relative py-1.5 cursor-pointer ${
            activeTab === 'story' ? 'text-gray-900 dark:text-white font-extrabold scale-110 drop-shadow' : 'text-gray-500 hover:text-gray-900 dark:text-zinc-500 dark:hover:text-zinc-300'
          }`}
        >
          قصة
          {activeTab === 'story' && (
            <span className="absolute bottom-0 inset-x-0 h-0.5 bg-gradient-to-r from-purple-500 to-indigo-500 rounded-full shadow-[0_0_8px_#a855f7]" />
          )}
        </button>

        <button
          type="button"
          onClick={() => { setActiveTab('post'); setIsMediaRejected(false); clearRejectionToast(); }}
          className={`text-sm transition-all relative py-1.5 cursor-pointer ${
            activeTab === 'post' ? 'text-gray-900 dark:text-white font-extrabold scale-110 drop-shadow' : 'text-gray-500 hover:text-gray-900 dark:text-zinc-500 dark:hover:text-zinc-300'
          }`}
        >
          نشر
          {activeTab === 'post' && (
            <span className="absolute bottom-0 inset-x-0 h-0.5 bg-gradient-to-r from-purple-500 to-indigo-500 rounded-full shadow-[0_0_8px_#a855f7]" />
          )}
        </button>
      </div>

      {/* Dedicated Hidden Replacement Input for Moderation Rejection Overlay */}
      <input
        ref={replaceMediaInputRef}
        type="file"
        accept={activeTab === 'reels' ? 'video/*' : 'image/*'}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          if (activeTab === 'reels') {
            const validation = validateMediaFile(file, 'video');
            if (!validation.valid) {
              showNotification(validation.error || 'ملف فيديو غير صالح');
              return;
            }
            setReelFile(file);
            setReelPreviewUrl(URL.createObjectURL(file));
          } else if (activeTab === 'story') {
            const validation = validateMediaFile(file, 'image');
            if (!validation.valid) {
              showNotification(validation.error || 'ملف صورة غير صالح');
              return;
            }
            setStoryImageFile(file);
            setStoryMediaUrl(URL.createObjectURL(file));
          } else {
            const validation = validateMediaFile(file, 'image');
            if (!validation.valid) {
              showNotification(validation.error || 'ملف صورة غير صالح');
              return;
            }
            setPostImageFile(file);
            setPostImagePreview(URL.createObjectURL(file));
          }
          setIsMediaRejected(false);
          clearRejectionToast();
        }}
      />

      <ModerationRejectionToastPortal
        toast={rejectionToast}
        onDismiss={clearRejectionToast}
      />
    </div>
  );
};

export default CreateHubModal;
