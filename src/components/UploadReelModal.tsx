import React, { useState, useRef, useEffect } from 'react';
import { useEva } from '../context/EvaContext';
import { useUpload } from '../UploadContext';
import { PostCategory, EvaReel } from '../types';
import { getSupabaseClient } from '../supabaseClient';
import { compressImage } from '../lib/imageCompression';
import {
  moderateImage,
} from '../lib/imageModeration';
import {
  moderateMediaBeforeUpload,
  MEDIA_MODERATION_CHECKING_LABEL,
  ModerationStatus,
} from '../lib/mediaModeration';
import { InlineModerationAlert } from './InlineModerationAlert';
import {
  useModerationRejectionToast,
  RejectedMediaOverlay,
} from './ModerationRejectionToast';
import { savePermanentReel, DEFAULT_SAFE_REEL_VIDEO } from '../services/reelsStorage';
import {
  isSchemaMissingError,
  recordSupabaseSchemaError,
  stripKnownUnsupportedColumns,
} from '../lib/supabaseResilience';
import confetti from 'canvas-confetti';
import {
  X,
  UploadCloud,
  Sparkles,
  Check,
  AlertCircle,
  ArrowRight,
  Play,
  ChevronLeft,
  Image as ImageIcon,
  PenLine,
  Hash
} from 'lucide-react';
import { BishotIcon } from './BishotIcon';

import {
  uploadVideoToCloudinary,
  uploadImageToCloudinary,
  isSafeExternalUrl,
  optimizeCloudinaryVideoUrl,
  generateCloudinaryVideoPoster,
} from '../services/cloudinaryService';
import {
  validateMediaFile,
  safeRevokeObjectUrl,
  sanitizeTextInput,
  TEXT_LIMITS,
} from '../lib/security';

export const UploadReelModal: React.FC = () => {
  const {
    isUploadReelOpen,
    setIsUploadReelOpen,
    createReel,
    publishReel,
    createPost,
    currentUser,
    supabaseConfig,
    setActiveTab,
    setReels,
    setSelectedReelId,
    updateUserXp,
    showToast,
  } = useEva();
  const { startUpload, updateProgress, finishUpload, cancelUpload } = useUpload();

  const [publishMode, setPublishMode] = useState<'reels' | 'post'>('reels');
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [filePreviewUrl, setFilePreviewUrl] = useState<string>('');
  const [caption, setCaption] = useState<string>('');
  
  // Post-specific fields
  const [selectedCategory, setSelectedCategory] = useState<PostCategory>('general');
  const [tagInput, setTagInput] = useState('');
  const [tags, setTags] = useState<string[]>([]);

  // Publishing & Uploading state
  const [debugMessage, setDebugMessage] = useState<string | null>(null);
  const [isPublishing, setIsPublishing] = useState<boolean>(false);
  const [isCheckingModeration, setIsCheckingModeration] = useState<boolean>(false);
  const [moderationProgress, setModerationProgress] = useState<number>(0);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [uploadStatusText, setUploadStatusText] = useState<string>('جاري رفع الملف إلى السحابة...');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [isMediaRejected, setIsMediaRejected] = useState<boolean>(false);
  const publishInFlightRef = useRef(false);
  const moderationAbortRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef(true);

  const videoInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const replaceMediaInputRef = useRef<HTMLInputElement>(null);

  const { rejectionToast, triggerRejectionToast, clearRejectionToast } =
    useModerationRejectionToast(isUploadReelOpen);

  const cancelActiveModeration = () => {
    moderationAbortRef.current?.abort();
    moderationAbortRef.current = null;
    publishInFlightRef.current = false;
    clearRejectionToast();
    if (isMountedRef.current) {
      setIsMediaRejected(false);
      setIsCheckingModeration(false);
      setModerationProgress(0);
      setIsPublishing(false);
    }
  };

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      moderationAbortRef.current?.abort();
      moderationAbortRef.current = null;
    };
  }, []);

  // Auto-reset when the modal is opened, closed, or when publish mode changes
  useEffect(() => {
    if (!isUploadReelOpen) {
      moderationAbortRef.current?.abort();
      moderationAbortRef.current = null;
      publishInFlightRef.current = false;
      setIsMediaRejected(false);
      setIsCheckingModeration(false);
      setModerationProgress(0);
      setIsPublishing(false);
      return;
    }
    moderationAbortRef.current?.abort();
    moderationAbortRef.current = null;
    publishInFlightRef.current = false;
    setIsMediaRejected(false);
    clearRejectionToast();
    setStep(1);
    setSelectedFile(null);
    setFilePreviewUrl('');
    setCaption('');
    setErrorMsg('');
    setDebugMessage(null);
    setIsPublishing(false);
    setIsCheckingModeration(false);
    setModerationProgress(0);
    setIsUploading(false);
    setUploadProgress(0);
    setSelectedCategory('general');
    setTags([]);
    setTagInput('');
  }, [isUploadReelOpen, publishMode, clearRejectionToast]);

  // Revoke preview blob URL on replace or unmount to prevent memory leaks
  useEffect(() => {
    const url = filePreviewUrl;
    return () => {
      safeRevokeObjectUrl(url);
    };
  }, [filePreviewUrl]);

  if (!isUploadReelOpen) return null;

  const handleVideoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validation = validateMediaFile(file, 'video');
    if (!validation.valid) {
      setErrorMsg(validation.error || 'يرجى اختيار ملف فيديو صالح لنشر Bishot (MP4, WebM)');
      e.target.value = '';
      return;
    }

    // Instant 0ms transition to preview; strict moderation runs only on final Publish
    setErrorMsg('');
    setSelectedFile(file);
    const previewUrl = URL.createObjectURL(file);
    setFilePreviewUrl(previewUrl);
    setIsMediaRejected(false);
    clearRejectionToast();
    setStep(2); // Go to Step 2 Preview
  };

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validation = validateMediaFile(file, 'any');
    if (!validation.valid) {
      setErrorMsg(validation.error || 'ملف غير مدعوم');
      e.target.value = '';
      return;
    }

    // Instant 0ms transition to preview; strict moderation runs only on final Publish
    setErrorMsg('');
    setSelectedFile(file);
    const previewUrl = URL.createObjectURL(file);
    setFilePreviewUrl(previewUrl);
    setIsMediaRejected(false);
    clearRejectionToast();
    setStep(2); // Go to Step 2 Preview
  };

  const handleReplaceRejectedMedia = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const isReelMode = publishMode === 'reels';
    const validation = validateMediaFile(file, isReelMode ? 'video' : 'image');
    if (!validation.valid) {
      setErrorMsg(
        validation.error ||
          (isReelMode ? 'يرجى اختيار ملف فيديو صالح' : 'يرجى اختيار ملف صورة صالح')
      );
      return;
    }
    setErrorMsg('');
    setSelectedFile(file);
    setFilePreviewUrl(URL.createObjectURL(file));
    setIsMediaRejected(false);
    clearRejectionToast();
  };

  const handleTextOnlySelect = () => {
    setErrorMsg('');
    setSelectedFile(null);
    setFilePreviewUrl('');
    setStep(3); // Go straight to Write Post Details (Step 3)
  };

  const handleClose = () => {
    cancelActiveModeration();
    if (isUploading) return;
    setIsUploadReelOpen(false);
    setSelectedFile(null);
    setFilePreviewUrl('');
    setCaption('');
    setIsUploading(false);
    setUploadProgress(0);
    setUploadStatusText('جاري رفع الملف إلى السحابة...');
    setErrorMsg('');
    setStep(1);
  };

  const handleAddTag = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const clean = tagInput.trim().replace(/^#/, '');
      if (clean && !tags.includes(clean)) {
        setTags([...tags, clean]);
        setTagInput('');
      }
    }
  };

  const handleRemoveTag = (t: string) => {
    setTags(tags.filter((item) => item !== t));
  };

  // Upload file helper for post images/videos (never persists temporary blob: URLs)
  const uploadFileToSupabase = async (file: File, alreadyModerated = false): Promise<string> => {
    const isVideo = file.type.startsWith('video/');
    if (!alreadyModerated && (file.type.startsWith('image/') || isVideo)) {
      const modCheck = await moderateImage(file);
      if (!modCheck.safe) {
        throw new Error('IMAGE_MODERATION_BLOCKED');
      }
    }
    const uploadTarget = file.type.startsWith('image/') ? await compressImage(file) : file;
    const client = getSupabaseClient(supabaseConfig);

    if (client && supabaseConfig.mode === 'live') {
      try {
        const fileExt =
          uploadTarget.name?.split('.').pop() || (isVideo ? 'mp4' : 'webp');
        const filePath = `${currentUser?.id || 'anonymous'}/${Date.now()}.${fileExt}`;

        const uploadPromise = client.storage
          .from('eva_videos')
          .upload(filePath, uploadTarget, {
            cacheControl: '3600',
            contentType: uploadTarget.type,
            upsert: true,
          });

        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Upload timeout')), 8000)
        );

        const { data, error }: any = await Promise.race([uploadPromise, timeoutPromise]);
        if (!error && data) {
          const { data: urlData } = client.storage
            .from('eva_videos')
            .getPublicUrl(filePath);
          if (urlData?.publicUrl && !urlData.publicUrl.startsWith('blob:')) {
            return urlData.publicUrl;
          }
        }
      } catch (err) {
        console.warn('Supabase storage upload fallback to Cloudinary:', err);
      }
    }

    const cloudinaryUrl = isVideo
      ? await uploadVideoToCloudinary(uploadTarget)
      : await uploadImageToCloudinary(uploadTarget);

    if (!cloudinaryUrl || cloudinaryUrl.startsWith('blob:')) {
      throw new Error('تعذر رفع الملف إلى السحابة. يرجى المحاولة مرة أخرى.');
    }
    return cloudinaryUrl;
  };

  const handlePublishDebug = async () => {
    if (publishInFlightRef.current) return;
    // 1. Check File
    if (!selectedFile) {
      setDebugMessage('خطأ: لم يتم اختيار أي فيديو.');
      return;
    }

    publishInFlightRef.current = true;
    const fileToUpload = selectedFile;
    const captionText = sanitizeTextInput(caption || '', TEXT_LIMITS.post);

    // UNIFIED PRE-UPLOAD AI VISUAL MODERATION GATE FOR REELS (ABORTABLE ON MODAL CLOSE)
    moderationAbortRef.current?.abort();
    const controller = new AbortController();
    moderationAbortRef.current = controller;
    setErrorMsg('');
    setModerationProgress(0);
    setIsCheckingModeration(true);

    const visualMod = await moderateMediaBeforeUpload(fileToUpload, 'reel', {
      signal: controller.signal,
      onProgress: (pct) => {
        if (isMountedRef.current && !controller.signal.aborted) {
          setModerationProgress(pct);
        }
      },
    });

    if (moderationAbortRef.current === controller) {
      moderationAbortRef.current = null;
    }

    if (controller.signal.aborted || visualMod.aborted || !isMountedRef.current) {
      publishInFlightRef.current = false;
      return;
    }

    setIsCheckingModeration(false);
    setModerationProgress(0);
    if (visualMod.decision === 'reject') {
      publishInFlightRef.current = false;
      setIsMediaRejected(true);
      setErrorMsg(visualMod.reason_ar || 'المحتوى مخالف لسياسة التطبيق ولا يمكن نشره.');
      return;
    }

    const resolvedModStatus: ModerationStatus =
      visualMod.decision === 'review' ? 'pending_review' : 'approved';
    const resolvedModReason =
      visualMod.decision === 'review'
        ? visualMod.reason_ar || 'تم تحويل المقطع للمراجعة الإدارية.'
        : undefined;

    // Start global background upload & navigate to Home IMMEDIATELY
    startUpload('reel');
    setIsUploadReelOpen(false);
    setActiveTab('feed');

    try {
      updateProgress(40);
      const uploadedUrl = await uploadVideoToCloudinary(fileToUpload);

      if (!uploadedUrl) {
        throw new Error('لم يتم إرجاع رابط من كلاوديناري. تأكد من الإعدادات.');
      }

      updateProgress(80);
      const supabase = getSupabaseClient();

      if (!supabase) {
        throw new Error('لم يتم العثور على عميل سوبابيز.');
      }

      const activeId = (typeof currentUser !== 'undefined' && currentUser?.id) || 'test_user_123';
      const activeUsername = (typeof currentUser !== 'undefined' && currentUser?.username) || 'مستخدم EVA';
      const newReelUuid = crypto.randomUUID();
      const insertPayload: Record<string, any> = stripKnownUnsupportedColumns('eva_reels', {
        id: newReelUuid,
        user_id: activeId,
        user_name: activeUsername,
        user_avatar: '',
        video_url: uploadedUrl,
        caption: captionText || '',
        likes_count: 0,
        comments_count: 0,
        moderation_status: resolvedModStatus,
        moderation_reason: resolvedModReason || null,
      });

      let { error: dbError } = await supabase.from('eva_reels').insert([insertPayload]);

      for (let retry = 0; dbError && retry < 5 && isSchemaMissingError(dbError); retry++) {
        const missingCol = recordSupabaseSchemaError('eva_reels', dbError);
        if (missingCol && missingCol in insertPayload) {
          delete insertPayload[missingCol];
          const retryResult = await supabase.from('eva_reels').insert([insertPayload]);
          dbError = retryResult.error;
        } else {
          break;
        }
      }

      if (dbError) throw dbError;

      try {
        const publishedReel: EvaReel = {
          id: newReelUuid,
          authorId: activeId,
          author:
            currentUser ||
            ({
              id: activeId,
              username: activeUsername,
              name: activeUsername,
              avatar: '',
              level: 1,
              xp: 0,
            } as any),
          videoUrl: uploadedUrl,
          caption: captionText || '',
          musicTitle: `صوت أصلي - ${activeUsername} 🎵`,
          likesCount: 0,
          commentsCount: 0,
          sharesCount: 0,
          isLikedByMe: false,
          createdAt: new Date().toISOString(),
          comments: [],
          moderationStatus: resolvedModStatus,
          moderation_status: resolvedModStatus,
          moderationReason: resolvedModReason,
          moderation_reason: resolvedModReason,
        };
        savePermanentReel(publishedReel);
        setReels((prev) => [publishedReel, ...prev.filter((r) => r.id !== publishedReel.id)]);
        setSelectedReelId(publishedReel.id);

        const reelItemPayload = {
          id: newReelUuid,
          user_id: activeId,
          author_id: activeId,
          username: activeUsername,
          user_avatar: '',
          video_url: uploadedUrl,
          caption: captionText || '',
          likes_count: 0,
          comments_count: 0,
          created_at: new Date().toISOString(),
          moderation_status: resolvedModStatus,
          moderation_reason: resolvedModReason || null,
        };
        const currentCached = JSON.parse(localStorage.getItem('eva_persisted_reels') || '[]');
        localStorage.setItem(
          'eva_persisted_reels',
          JSON.stringify([reelItemPayload, ...currentCached.filter((r: any) => r.id !== newReelUuid)])
        );
        window.dispatchEvent(
          new CustomEvent('eva_reel_created', {
            detail: reelItemPayload,
          })
        );
      } catch {}

      if (resolvedModStatus === 'pending_review') {
        finishUpload();
        showToast(
          'تم حفظ Bishot قيد المراجعة',
          'لن يظهر للعامة حتى تتم الموافقة عليه من الإدارة.',
          'info'
        );
      } else {
        try {
          confetti({ particleCount: 70, spread: 80, origin: { y: 0.6 } });
        } catch {}
        finishUpload();
        showToast('تم نشر Bishot بنجاح! ✨', undefined, 'success');
      }
    } catch (error: any) {
      console.error('UPLOAD DEBUG:', error);
      cancelUpload();
      const detail =
        error?.message || (typeof error === 'object' ? JSON.stringify(error) : String(error)) || 'Unknown error';
      const techError = 'فشل النشر: ' + detail;
      showToast(techError, undefined, 'error');
    } finally {
      publishInFlightRef.current = false;
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (publishInFlightRef.current) return;

    if (publishMode === 'reels') {
      await handlePublishDebug();
      return;
    }

    const activeUser = currentUser || JSON.parse(localStorage.getItem('eva_session_user') || 'null');
    if (!activeUser || !activeUser.id) {
      setErrorMsg('يرجى تسجيل الدخول أولاً');
      return;
    }

    publishInFlightRef.current = true;
    const fileToUpload = selectedFile;
    const captionToPublish = caption;
    const categoryToPublish = selectedCategory;
    const tagsToPublish = [...tags];

    const hasMediaToCheck = Boolean(
      fileToUpload && (fileToUpload.type.startsWith('image/') || fileToUpload.type.startsWith('video/'))
    );
    const trimmedCaption = captionToPublish.trim();

    let resolvedPostModStatus: ModerationStatus = 'approved';
    let resolvedPostModReason: string | undefined;

    if (hasMediaToCheck && fileToUpload) {
      moderationAbortRef.current?.abort();
      const controller = new AbortController();
      moderationAbortRef.current = controller;
      setErrorMsg('');
      setModerationProgress(0);
      setIsCheckingModeration(true);

      const visualMod = await moderateMediaBeforeUpload(fileToUpload, 'post', {
        signal: controller.signal,
        onProgress: (pct) => {
          if (isMountedRef.current && !controller.signal.aborted) {
            setModerationProgress(pct);
          }
        },
      });

      if (moderationAbortRef.current === controller) {
        moderationAbortRef.current = null;
      }

      if (controller.signal.aborted || visualMod.aborted || !isMountedRef.current) {
        publishInFlightRef.current = false;
        return;
      }

      setIsCheckingModeration(false);
      setModerationProgress(0);
      if (visualMod.decision === 'reject') {
        publishInFlightRef.current = false;
        setIsMediaRejected(true);
        setErrorMsg(visualMod.reason_ar || 'المحتوى مخالف لسياسة التطبيق ولا يمكن نشره.');
        return;
      }
      if (visualMod.decision === 'review') {
        resolvedPostModStatus = 'pending_review';
        resolvedPostModReason = visualMod.reason_ar || 'تم تحويل المنشور للمراجعة الإدارية.';
      }
    } else if (trimmedCaption) {
      moderationAbortRef.current?.abort();
      const controller = new AbortController();
      moderationAbortRef.current = controller;
      setErrorMsg('');
      setModerationProgress(0);
      setIsCheckingModeration(true);

      const modCheck = await moderateImage(
        '',
        trimmedCaption,
        controller.signal,
        (pct) => {
          if (isMountedRef.current && !controller.signal.aborted) {
            setModerationProgress(pct);
          }
        }
      );

      if (moderationAbortRef.current === controller) {
        moderationAbortRef.current = null;
      }

      if (controller.signal.aborted || modCheck.aborted || !isMountedRef.current) {
        publishInFlightRef.current = false;
        return;
      }

      setIsCheckingModeration(false);
      setModerationProgress(0);
      if (!modCheck.safe) {
        publishInFlightRef.current = false;
        setErrorMsg(modCheck.reason_ar || 'المحتوى مخالف لسياسة التطبيق.');
        return;
      }
    }

    // Start global background upload & navigate to Home IMMEDIATELY
    startUpload('post');
    setIsUploadReelOpen(false);
    setActiveTab('feed');

    try {
      updateProgress(40);
      let fileUrl = '';
      if (fileToUpload) {
        fileUrl = await uploadFileToSupabase(fileToUpload, true);
      }

      updateProgress(80);
      const isVideo = fileToUpload?.type.startsWith('video/') || false;
      const created = await createPost(
        captionToPublish,
        fileUrl || undefined,
        fileUrl ? (isVideo ? 'video' : 'image') : 'none',
        categoryToPublish,
        tagsToPublish,
        { status: resolvedPostModStatus, reason: resolvedPostModReason }
      );

      if (created) {
        window.dispatchEvent(new CustomEvent('eva_post_created', { detail: created }));
      }

      finishUpload();
    } catch (error: any) {
      console.error('UPLOAD DEBUG:', error);
      cancelUpload();
      const errorDetail =
        error?.message || (typeof error === 'object' ? JSON.stringify(error) : String(error)) || 'Unknown Error';
      const techError = 'فشل النشر: ' + errorDetail;
      showToast(techError, undefined, 'error');
    } finally {
      publishInFlightRef.current = false;
    }
  };

  const categories: { id: PostCategory; label: string }[] = [
    { id: 'general', label: 'نقاش مفتوح 💬' },
    { id: 'contests', label: 'مسابقات وتحديات 🏆' },
    { id: 'gaming', label: 'ألعاب وجيمينج 🎮' },
    { id: 'tech', label: 'تقنية وبرمجة 💻' },
    { id: 'design', label: 'تصميم وفنون 🎨' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#000000]/96 backdrop-blur-md gpu-layer animate-in fade-in duration-200">
      <div className="w-full max-w-md h-full sm:h-[90vh] sm:max-h-[760px] bg-black border-0 sm:border sm:border-violet-500/20 sm:rounded-3xl p-5 shadow-[0_0_50px_rgba(168,85,247,0.25)] relative overflow-y-auto no-scrollbar flex flex-col justify-between">
        
        {/* ========================================================= */}
        {/* STEP 1: UPLOAD SELECTION (شاشة اختيار المحتوى المباشر) */}
        {/* ========================================================= */}
        {step === 1 && (
          <div className="flex flex-col h-full justify-between gap-4">
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-violet-500/20">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-2xl bg-gradient-to-tr from-purple-600 to-pink-600 text-white shadow-md shadow-pink-500/10">
                  <BishotIcon active className="w-4 h-4" />
                </div>
                <span className="text-sm font-extrabold text-white">نشر Bishot أو منشور جديد</span>
              </div>
              <button
                type="button"
                onClick={handleClose}
                className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-violet-500/20 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Error Message */}
            {errorMsg && (
              <div className="p-3 rounded-2xl bg-rose-950/60 border border-rose-500/40 text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Center Choices Block */}
            <div className="flex-1 flex flex-col justify-center py-4">
              {publishMode === 'reels' ? (
                /* REELS MODE: One clean, prominent Upload Card */
                <div
                  onClick={() => videoInputRef.current?.click()}
                  className="border-2 border-dashed border-violet-500/25 hover:border-pink-500/60 rounded-3xl p-10 cursor-pointer bg-[#0D0B1F] hover:bg-[#13102C] transition-all flex flex-col items-center justify-center gap-4 text-center group shadow-xl"
                >
                  <div className="w-16 h-16 rounded-2xl bg-violet-500/10 border border-violet-500/20 flex items-center justify-center text-pink-400 group-hover:scale-105 group-hover:text-pink-300 transition-all shadow-md shadow-purple-900/10">
                    <UploadCloud className="w-8 h-8" />
                  </div>
                  <div className="space-y-1.5">
                    <h4 className="text-sm font-extrabold text-white group-hover:text-pink-400 transition-colors">
                      تحميل Bishot من المعرض
                    </h4>
                    <p className="text-xs text-slate-400">
                      اختر فيديو من جهازك بصيغة MP4
                    </p>
                  </div>
                </div>
              ) : (
                /* POST MODE: Two Distinct Choice Cards (Image vs Text Only) */
                <div className="space-y-4 w-full">
                  {/* Card 1: Publish with Image */}
                  <div
                    onClick={() => imageInputRef.current?.click()}
                    className="flex items-center gap-4 border border-violet-500/20 hover:border-pink-500/50 rounded-2xl p-5 bg-[#0D0B1F] hover:bg-[#13102C] cursor-pointer transition-all active:scale-[0.98] group shadow-md"
                  >
                    <div className="w-12 h-12 rounded-xl bg-violet-500/10 border border-violet-500/20 flex items-center justify-center text-violet-400 group-hover:text-pink-400 group-hover:bg-violet-500/20 transition-all shrink-0">
                      <ImageIcon className="w-6 h-6" />
                    </div>
                    <div className="space-y-1 text-right">
                      <h4 className="text-xs font-extrabold text-white group-hover:text-pink-400 transition-colors">
                        نشر مع صورة
                      </h4>
                      <p className="text-[10px] text-slate-400">
                        اختر صورة جذابة من جهازك وشاركها في الساحة
                      </p>
                    </div>
                  </div>

                  {/* Card 2: Publish Text Only */}
                  <div
                    onClick={handleTextOnlySelect}
                    className="flex items-center gap-4 border border-violet-500/20 hover:border-pink-500/50 rounded-2xl p-5 bg-[#0D0B1F] hover:bg-[#13102C] cursor-pointer transition-all active:scale-[0.98] group shadow-md"
                  >
                    <div className="w-12 h-12 rounded-xl bg-violet-500/10 border border-violet-500/20 flex items-center justify-center text-violet-400 group-hover:text-pink-400 group-hover:bg-violet-500/20 transition-all shrink-0">
                      <PenLine className="w-6 h-6" />
                    </div>
                    <div className="space-y-1 text-right">
                      <h4 className="text-xs font-extrabold text-white group-hover:text-pink-400 transition-colors">
                        نشر مع نص
                      </h4>
                      <p className="text-[10px] text-slate-400">
                        اكتب فكرة، نقاش أو سؤال سريع بدون صورة
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Hidden Input Files */}
            <input
              ref={videoInputRef}
              type="file"
              accept="video/mp4,video/webm,video/quicktime"
              onChange={handleVideoSelect}
              className="hidden"
            />
            <input
              ref={imageInputRef}
              type="file"
              accept="image/*"
              onChange={handleImageSelect}
              className="hidden"
            />

            {/* Bottom Navigation Tabs: Switch Mode (ONLY Reels & Post tabs) */}
            <div className="flex justify-center items-center gap-4 pt-3 border-t border-violet-500/10">
              <button
                type="button"
                onClick={() => setPublishMode('reels')}
                className={`px-6 py-2 rounded-full text-xs font-extrabold transition-all ${
                  publishMode === 'reels'
                    ? 'text-white bg-violet-600/30 border border-violet-500/40 shadow-inner scale-105'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Bishot
              </button>
              <button
                type="button"
                onClick={() => setPublishMode('post')}
                className={`px-6 py-2 rounded-full text-xs font-extrabold transition-all ${
                  publishMode === 'post'
                    ? 'text-white bg-violet-600/30 border border-violet-500/40 shadow-inner scale-105'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                نشر
              </button>
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* STEP 2: MEDIA PREVIEW (المعاينة بملء الشاشة للفيديو أو الصورة) */}
        {/* ========================================================= */}
        {step === 2 && filePreviewUrl && (
          <div className="flex flex-col h-full justify-between gap-4">
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-violet-500/20">
              <button
                type="button"
                onClick={() => {
                  setStep(1);
                  setSelectedFile(null);
                  setFilePreviewUrl('');
                }}
                className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-violet-500/20 transition-colors flex items-center gap-1 text-xs font-bold"
              >
                <ArrowRight className="w-4 h-4" />
                <span>رجوع</span>
              </button>
              <span className="text-sm font-extrabold text-white">معاينة المحتوى المختار</span>
              <button
                type="button"
                onClick={handleClose}
                className="p-1.5 rounded-xl text-slate-400 hover:text-rose-400 hover:bg-violet-500/20 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Preview Frame */}
            <div className="relative rounded-3xl overflow-hidden border border-violet-500/30 bg-[#080712] aspect-[9/16] max-h-[420px] mx-auto flex items-center justify-center shadow-2xl shadow-purple-950/20 w-full max-w-[280px]">
              {selectedFile?.type.startsWith('video/') ? (
                <video
                  src={filePreviewUrl}
                  autoPlay
                  loop
                  muted
                  playsInline
                  className="w-full h-full object-cover"
                />
              ) : (
                <img
                  src={filePreviewUrl}
                  alt="Preview"
                  className="w-full h-full object-contain"
                />
              )}
              {isMediaRejected && (
                <RejectedMediaOverlay
                  isVideo={publishMode === 'reels' || Boolean(selectedFile?.type.startsWith('video/'))}
                  onReplaceClick={() => replaceMediaInputRef.current?.click()}
                />
              )}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between pt-2 border-t border-violet-500/10">
              <span className="text-[10px] text-slate-400">تحقق من الصورة/الفيديو قبل الاستمرار</span>
              <button
                type="button"
                onClick={() => setStep(3)}
                className="px-6 py-2.5 rounded-full text-xs font-extrabold bg-gradient-to-r from-violet-600 to-pink-600 hover:from-violet-500 hover:to-pink-500 text-white shadow-lg shadow-pink-500/20 hover:opacity-95 active:scale-95 transition-all flex items-center gap-1"
              >
                <span>التالي</span>
                <ChevronLeft className="w-4 h-4 transform rotate-180 shrink-0" />
              </button>
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* STEP 3: PUBLISH DETAILS (كتابة الشرح ونشر المحتوى) */}
        {/* ========================================================= */}
        {step === 3 && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (publishMode === 'reels') {
                handlePublishDebug();
              } else {
                handleSubmit(e);
              }
            }}
            className="flex flex-col h-full justify-between gap-4"
          >
            <div className="space-y-4">
              {/* Header */}
              <div className="flex items-center justify-between pb-3 border-b border-violet-500/20">
                <button
                  type="button"
                  onClick={() => {
                    cancelActiveModeration();
                    if (selectedFile) {
                      setStep(2);
                    } else {
                      setStep(1);
                    }
                  }}
                  disabled={isUploading}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-violet-500/20 transition-colors flex items-center gap-1 text-xs font-bold disabled:opacity-40"
                >
                  <ArrowRight className="w-4 h-4" />
                  <span>{selectedFile ? 'المعاينة' : 'الاختيار'}</span>
                </button>
                <span className="text-sm font-extrabold text-white">
                  {publishMode === 'reels' ? 'Bishot جديد' : 'منشور جديد'}
                </span>
                <button
                  type="button"
                  onClick={handleClose}
                  disabled={isUploading}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-rose-400 hover:bg-violet-500/20 transition-colors disabled:opacity-40"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {errorMsg && (
                <div className="p-3 rounded-2xl bg-rose-950/60 border border-rose-500/40 text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Details and Inputs Layout */}
              <div className="flex gap-4 items-start py-1">
                {/* File Thumbnail (Only visible if file selected) */}
                {filePreviewUrl && (
                  <div className="w-24 h-36 bg-[#080712] rounded-2xl overflow-hidden relative border border-violet-500/25 shrink-0 shadow-lg">
                    {selectedFile?.type.startsWith('video/') ? (
                      <video
                        src={filePreviewUrl}
                        className="w-full h-full object-cover pointer-events-none"
                        muted
                        playsInline
                      />
                    ) : (
                      <img
                        src={filePreviewUrl}
                        alt="Thumbnail"
                        className="w-full h-full object-cover"
                      />
                    )}
                    <div className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/80 to-transparent pointer-events-none" />
                    {isMediaRejected && (
                      <RejectedMediaOverlay
                        isVideo={publishMode === 'reels' || Boolean(selectedFile?.type.startsWith('video/'))}
                        onReplaceClick={() => replaceMediaInputRef.current?.click()}
                        compact
                      />
                    )}
                  </div>
                )}

                {/* Caption Description Input */}
                <div className="flex-1">
                  <textarea
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    placeholder="اكتب شرحًا توضيحيًا وأضف علامات هاشتاج..."
                    rows={5}
                    disabled={isUploading}
                    className="w-full bg-[#121026] border border-violet-500/20 focus:border-violet-500/50 rounded-2xl p-3 text-xs text-white placeholder:text-slate-500 focus:outline-none transition-all shadow-inner resize-none h-36"
                  />
                </div>
              </div>

              {/* Regular Post Settings */}
              {publishMode === 'post' && (
                <div className="space-y-3.5 pt-1">
                  {/* Category Selection */}
                  <div>
                    <label className="block text-[11px] font-extrabold text-slate-300 mb-1.5">اختر القسم للمنشور:</label>
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
                      {categories.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setSelectedCategory(c.id)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                            selectedCategory === c.id
                              ? 'bg-gradient-to-r from-violet-600 to-pink-600 text-white shadow-md shadow-purple-900/40'
                              : 'bg-[#121024] text-slate-400 border border-violet-500/20 hover:text-slate-200'
                          }`}
                        >
                          {c.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Hashtags Input */}
                  <div>
                    <label className="block text-[11px] font-extrabold text-slate-300 mb-1.5 flex items-center gap-1">
                      <Hash className="w-3.5 h-3.5 text-pink-400" />
                      <span>الوسوم والهاشتاغات (اضغط مسافة أو Enter للإضافة):</span>
                    </label>
                    <div className="flex flex-wrap items-center gap-1.5 bg-[#121026] border border-violet-500/20 rounded-2xl p-2 min-h-[38px] shadow-inner">
                      {tags.map((t, idx) => (
                        <span
                          key={idx}
                          className="px-2.5 py-0.5 rounded-lg bg-violet-950 text-violet-300 text-[11px] font-bold border border-violet-500/30 flex items-center gap-1"
                        >
                          <span>#{t}</span>
                          <button type="button" onClick={() => handleRemoveTag(t)} className="text-slate-400 hover:text-rose-400 transition-colors">
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                      <input
                        type="text"
                        value={tagInput}
                        onChange={(e) => setTagInput(e.target.value)}
                        onKeyDown={handleAddTag}
                        placeholder={tags.length === 0 ? "مثال: تصميم_نيون، ألعاب..." : "أضف وسم..."}
                        className="bg-transparent text-xs text-white placeholder:text-slate-600 focus:outline-none flex-1 min-w-[80px]"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Explanation Note for EVA - Gray #9ca3af, text-xs */}
              <div className="p-3.5 rounded-2xl bg-[#14122C]/60 border border-violet-500/15 text-center shadow-inner">
                <p className="text-xs text-[#9ca3af] leading-relaxed font-semibold">
                  سيتمكن جميع أعضاء مجتمع BISHO من استكشاف مقطعك والتفاعل معه فور نشره في ساحة Bishot ✨
                </p>
              </div>

              {/* Progress Bar */}
              {isUploading && (
                <div className="space-y-2 p-3.5 rounded-2xl bg-violet-950/40 border border-violet-500/30 shadow-lg">
                  <div className="flex items-center justify-between text-xs font-bold text-violet-300">
                    <div className="flex items-center gap-2">
                      <div className="w-3.5 h-3.5 rounded-full border-2 border-pink-400 border-t-transparent animate-spin" />
                      <span>{uploadStatusText}</span>
                    </div>
                    <span className="font-mono text-pink-400">{uploadProgress}%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-violet-950/80 overflow-hidden border border-violet-500/30">
                    <div
                      className="h-full bg-gradient-to-r from-violet-500 via-pink-500 to-amber-400 transition-all duration-300 rounded-full"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                  <p className="text-[10px] text-violet-300/80 text-center font-medium">
                    يتم رفع وحفظ المقطع بشكل دائم في السحابة لضمان تشغيله بسلاسة لكافة المستخدمين ✦
                  </p>
                </div>
              )}
            </div>

            {/* Bottom Publish Actions Button - Full Width */}
            <div className="pt-2 space-y-2.5">
              <InlineModerationAlert
                reason={errorMsg}
                onDismiss={() => setErrorMsg('')}
              />
              {debugMessage && (
                <div className="w-full p-4 bg-red-600 text-white font-bold rounded-lg mb-4 text-sm text-right whitespace-pre-wrap z-50">
                  {debugMessage}
                </div>
              )}
              <button
                type={publishMode === 'reels' ? 'button' : 'submit'}
                onClick={publishMode === 'reels' ? handlePublishDebug : undefined}
                disabled={isCheckingModeration || isPublishing || isUploading}
                className="w-full py-3.5 px-4 rounded-2xl text-xs font-extrabold bg-gradient-to-r from-violet-600 via-purple-600 to-pink-600 hover:from-violet-500 hover:to-pink-500 text-white shadow-lg shadow-purple-600/40 active:scale-95 transition-all disabled:opacity-90 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {isCheckingModeration ? (
                  <div className="w-full flex flex-col items-center gap-2">
                    <div className="flex items-center justify-center gap-2">
                      <div className="w-3.5 h-3.5 rounded-full border-2 border-white border-t-transparent animate-spin" />
                      <span className="tabular-nums">
                        {MEDIA_MODERATION_CHECKING_LABEL}
                      </span>
                    </div>
                    <div className="w-full max-w-[220px] h-1.5 rounded-full bg-white/15 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-white via-fuchsia-200 to-violet-200 transition-all duration-200 ease-out"
                        style={{ width: `${moderationProgress}%` }}
                      />
                    </div>
                  </div>
                ) : isPublishing || isUploading ? (
                  <>
                    <div className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                    <span>جاري رفع ومعالجة الفيديو...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    <span>{publishMode === 'reels' ? 'نشر في ساحة Bishot' : 'مشاركة المنشور الآن'}</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}

      </div>

      <input
        ref={replaceMediaInputRef}
        type="file"
        accept={publishMode === 'reels' ? 'video/*' : 'image/*'}
        onChange={handleReplaceRejectedMedia}
        className="hidden"
      />
    </div>
  );
};
