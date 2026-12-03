import React, { useState, useRef, useEffect } from 'react';
import { useEva } from '../context/EvaContext';
import { useUpload } from '../UploadContext';
import { UserAvatar } from './UserAvatar';
import { PostCategory } from '../types';
import { uploadImageToCloudinary } from '../services/cloudinaryService';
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
  RejectedMediaOverlay,
} from './ModerationRejectionToast';
import { safeRevokeObjectUrl, validateMediaFile } from '../lib/security';
import {
  BishoFilterId,
  bakeBishoPhotoToFile,
  renderBishoPhotoToCanvas,
} from '../lib/bishoSignatureEffects';
import { BishoFilterBar } from './BishoFilterBar';
import {
  X,
  Image as ImageIcon,
  Hash,
  Send,
  Zap,
} from 'lucide-react';

export const CreatePostModal: React.FC = () => {
  const { isCreatePostOpen, setIsCreatePostOpen, currentUser, createPost, showToast, setActiveTab } = useEva();
  const { startUpload, updateProgress, finishUpload, cancelUpload } = useUpload();

  const [content, setContent] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [selectedImageFile, setSelectedImageFile] = useState<File | null>(null);
  const [localImagePreview, setLocalImagePreview] = useState('');
  const [category, setCategory] = useState<PostCategory>('general');
  const [tagInput, setTagInput] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCheckingModeration, setIsCheckingModeration] = useState(false);
  const [moderationProgress, setModerationProgress] = useState(0);
  const [isMediaRejected, setIsMediaRejected] = useState(false);
  const [inlineRejectionReason, setInlineRejectionReason] = useState<string | null>(null);
  const [bishoFilterId, setBishoFilterId] = useState<BishoFilterId>('natural');
  const [bishoIntensity, setBishoIntensity] = useState<number>(100);
  const [bishoStudioFrame, setBishoStudioFrame] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const replaceMediaInputRef = useRef<HTMLInputElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewLoadedImgRef = useRef<HTMLImageElement | null>(null);
  const moderationAbortRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef(true);

  const cancelActiveModeration = () => {
    moderationAbortRef.current?.abort();
    moderationAbortRef.current = null;
    if (isMountedRef.current) {
      setIsMediaRejected(false);
      setInlineRejectionReason(null);
      setIsCheckingModeration(false);
      setModerationProgress(0);
      setIsSubmitting(false);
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

  useEffect(() => {
    if (!isCreatePostOpen) {
      moderationAbortRef.current?.abort();
      moderationAbortRef.current = null;
      setIsMediaRejected(false);
      setIsCheckingModeration(false);
      setModerationProgress(0);
      setIsSubmitting(false);
    }
  }, [isCreatePostOpen]);

  useEffect(() => {
    const url = localImagePreview;
    return () => {
      safeRevokeObjectUrl(url);
    };
  }, [localImagePreview]);

  useEffect(() => {
    previewLoadedImgRef.current = null;
    if (!localImagePreview) return;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      previewLoadedImgRef.current = img;
      if (previewCanvasRef.current) {
        renderBishoPhotoToCanvas(previewCanvasRef.current, img, {
          filterId: bishoFilterId,
          intensity: bishoIntensity,
          studioFrame: bishoStudioFrame,
        });
      }
    };
    img.src = localImagePreview;
    return () => {
      cancelled = true;
    };
  }, [localImagePreview]);

  useEffect(() => {
    const img = previewLoadedImgRef.current;
    const canvas = previewCanvasRef.current;
    if (!img || !canvas || !localImagePreview) return;
    renderBishoPhotoToCanvas(canvas, img, {
      filterId: bishoFilterId,
      intensity: bishoIntensity,
      studioFrame: bishoStudioFrame,
    });
  }, [localImagePreview, bishoFilterId, bishoIntensity, bishoStudioFrame]);

  const handleCloseModal = () => {
    cancelActiveModeration();
    setIsCreatePostOpen(false);
  };

  const handleImageFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const validation = validateMediaFile(file, 'image');
    if (!validation.valid) {
      showToast(validation.error || 'ملف صورة غير صالح', undefined, 'error');
      return;
    }
    // Instant 0ms local preview; strict fail-closed moderation & upload run on Publish
    setSelectedImageFile(file);
    setLocalImagePreview(URL.createObjectURL(file));
    setBishoFilterId('natural');
    setBishoIntensity(100);
    setBishoStudioFrame(false);
    setMediaUrl('');
    setIsMediaRejected(false);
    setInlineRejectionReason(null);
  };

  if (!isCreatePostOpen) return null;

  const categories: { id: PostCategory; label: string }[] = [
    { id: 'general', label: 'نقاش مفتوح' },
    { id: 'contests', label: 'مسابقات وتحديات' },
    { id: 'gaming', label: 'ألعاب وجيمينج' },
    { id: 'tech', label: 'تقنية وبرمجة' },
    { id: 'design', label: 'تصميم وفنون' },
  ];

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || isCheckingModeration) return;
    if (!content.trim() && !mediaUrl.trim() && !selectedImageFile) {
      showToast('يرجى كتابة نص المنشور أو إرفاق صورة', undefined, 'warning');
      return;
    }

    const contentToPublish = content.trim();
    let fileToPublish = selectedImageFile;
    const externalUrlToPublish = mediaUrl.trim();
    const categoryToPublish = category;
    const tagsToPublish = [...tags];

    // Unified pre-upload AI visual moderation gate (abortable immediately on modal close)
    moderationAbortRef.current?.abort();
    const controller = new AbortController();
    moderationAbortRef.current = controller;
    setIsSubmitting(true);
    setInlineRejectionReason(null);
    setModerationProgress(0);
    setIsCheckingModeration(true);

    // Bake active BISHO Pro Color Grade + BISHO Studio Frame onto canvas before moderation & upload
    if (fileToPublish && (bishoFilterId !== 'natural' || bishoStudioFrame)) {
      try {
        fileToPublish = await bakeBishoPhotoToFile(
          fileToPublish,
          {
            filterId: bishoFilterId,
            intensity: bishoIntensity,
            studioFrame: bishoStudioFrame,
          },
          'bisho_post'
        );
      } catch (bakeErr) {
        console.warn('[CreatePostModal] BISHO filter bake fallback:', bakeErr);
      }
      if (controller.signal.aborted || !isMountedRef.current) {
        return;
      }
    }

    let resolvedModStatus: ModerationStatus = 'approved';
    let resolvedModReason: string | undefined;

    if (fileToPublish) {
      const visualMod = await moderateMediaBeforeUpload(fileToPublish, 'post', {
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
        return;
      }

      if (visualMod.decision === 'reject') {
        setIsCheckingModeration(false);
        setModerationProgress(0);
        setIsSubmitting(false);
        setIsMediaRejected(true);
        setInlineRejectionReason(visualMod.reason_ar || 'المحتوى مخالف لسياسة التطبيق ولا يمكن نشره.');
        return;
      }
      if (visualMod.decision === 'review') {
        resolvedModStatus = 'pending_review';
        resolvedModReason = visualMod.reason_ar || 'تم تحويل المحتوى للمراجعة الإدارية.';
      }
    } else if (externalUrlToPublish || contentToPublish) {
      const modResult = await moderateImage(
        externalUrlToPublish || '',
        contentToPublish || undefined,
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
      if (controller.signal.aborted || modResult.aborted || !isMountedRef.current) {
        return;
      }
      if (!modResult.safe) {
        setIsCheckingModeration(false);
        setModerationProgress(0);
        setIsSubmitting(false);
        if (externalUrlToPublish) setIsMediaRejected(true);
        setInlineRejectionReason(modResult.reason_ar || 'المحتوى مخالف لسياسة التطبيق.');
        return;
      }
    }

    setIsCheckingModeration(false);
    setModerationProgress(0);

    startUpload('post');

    try {
      updateProgress(25);
      let finalMediaUrl = externalUrlToPublish;
      if (fileToPublish) {
        const compressedFile = await compressImage(fileToPublish);
        finalMediaUrl = await uploadImageToCloudinary(compressedFile);
      }

      updateProgress(55);
      const created = await createPost(
        contentToPublish,
        finalMediaUrl || undefined,
        finalMediaUrl ? 'image' : 'none',
        categoryToPublish,
        tagsToPublish,
        { status: resolvedModStatus, reason: resolvedModReason }
      );
      if (!created) {
        cancelUpload();
        return;
      }

      updateProgress(95);
      setContent('');
      setMediaUrl('');
      setSelectedImageFile(null);
      setLocalImagePreview('');
      setBishoFilterId('natural');
      setBishoIntensity(100);
      setBishoStudioFrame(false);
      setTags([]);
      setIsCreatePostOpen(false);
      setActiveTab('feed');
      finishUpload();
    } catch (err: any) {
      console.error('[CreatePostModal] Publish failed:', err);
      cancelUpload();
      showToast(
        'فشل نشر المنشور: ' + String(err?.message || 'حدث خطأ أثناء الحفظ في قاعدة البيانات'),
        undefined,
        'error'
      );
    } finally {
      if (isMountedRef.current) {
        setIsSubmitting(false);
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-150">
      <div className="relative w-full max-w-lg glass-card rounded-3xl p-5 sm:p-6 border border-violet-500/30 shadow-2xl bg-[#0D0B1C] animate-in zoom-in-95 duration-150 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-violet-500/20 mb-4">
          <div className="flex items-center gap-2">
            <UserAvatar
              name={currentUser?.username || 'زائر'}
              avatarUrl={currentUser?.avatar}
              size="sm"
              level={currentUser?.level}
            />
            <div>
              <div className="text-[15px] font-semibold text-white flex items-center gap-1.5 leading-snug tracking-normal">
                <span>إنشاء منشور جديد</span>
                <span className="text-[11px] font-semibold text-pink-400 bg-pink-950/60 px-1.5 py-0.2 rounded border border-pink-500/30 tracking-normal">
                  +15 XP
                </span>
              </div>
              <div className="text-[12px] text-slate-400 font-mono tracking-normal">{currentUser?.handle || ''}</div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCloseModal}
            className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-violet-500/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Category Selector */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-400 mb-1.5">اختر القسم:</label>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
              {categories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategory(c.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
                    category === c.id
                      ? 'gradient-neon text-white shadow-md shadow-purple-900/40'
                      : 'bg-[#121024] text-slate-400 border border-violet-500/20 hover:text-slate-200'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          {/* Content Textarea */}
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="اكتب أفكارك، أسئلتك، أو شارك تحدياً جديداً مع مجتمع EVA..."
            rows={4}
            className="w-full bg-[#080712] border border-violet-500/20 focus:border-violet-500/60 rounded-2xl p-3.5 text-[14px] text-white placeholder:text-slate-500 focus:outline-none leading-relaxed tracking-normal resize-none shadow-inner break-words"
          />

          {/* Media Presets or URL */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-400 mb-1.5 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-violet-400" />
                <span>إرفاق صورة (اختياري):</span>
              </span>
              {(mediaUrl || localImagePreview) && (
                <button
                  type="button"
                  onClick={() => {
                    setMediaUrl('');
                    setSelectedImageFile(null);
                    setLocalImagePreview('');
                    setBishoFilterId('natural');
                    setBishoIntensity(100);
                    setBishoStudioFrame(false);
                    setIsMediaRejected(false);
                    setInlineRejectionReason(null);
                  }}
                  className="text-[10px] text-rose-400 hover:underline"
                >
                  إزالة الصورة
                </button>
              )}
            </label>

            {localImagePreview && (
              <div className="mb-2.5 space-y-2">
                <div className="relative w-full h-48 rounded-2xl overflow-hidden border border-violet-500/30 bg-black flex items-center justify-center">
                  <canvas
                    ref={previewCanvasRef}
                    className="w-full h-full object-contain"
                  />
                  {isMediaRejected && (
                    <RejectedMediaOverlay
                      isVideo={false}
                      onReplaceClick={() => replaceMediaInputRef.current?.click()}
                    />
                  )}
                </div>

                {!isMediaRejected && (
                  <BishoFilterBar
                    activeFilterId={bishoFilterId}
                    intensity={bishoIntensity}
                    studioFrame={bishoStudioFrame}
                    onChangeFilter={setBishoFilterId}
                    onChangeIntensity={setBishoIntensity}
                    onToggleStudioFrame={() => setBishoStudioFrame((prev) => !prev)}
                    onReset={() => {
                      setBishoFilterId('natural');
                      setBishoIntensity(100);
                      setBishoStudioFrame(false);
                    }}
                    compact
                  />
                )}
              </div>
            )}
            <input
              ref={replaceMediaInputRef}
              type="file"
              accept="image/*"
              onChange={handleImageFileSelect}
              className="hidden"
            />

            {/* Upload from device button */}
            <div className="mb-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isSubmitting || isCheckingModeration}
                className="w-full py-2 px-3 rounded-xl bg-violet-950/40 hover:bg-violet-900/50 border border-violet-500/30 text-xs font-semibold text-violet-300 flex items-center justify-center gap-2 transition-all active:scale-98 disabled:opacity-50"
              >
                <ImageIcon className="w-4 h-4 text-pink-400" />
                <span>
                  {localImagePreview
                    ? 'تغيير الصورة المختارة'
                    : 'اختر صورة من جهازك'}
                </span>
              </button>
              <input
                type="file"
                ref={fileInputRef}
                accept="image/*"
                onChange={handleImageFileSelect}
                className="hidden"
              />
            </div>

            <input
              type="text"
              value={mediaUrl}
              onChange={(e) => {
                setMediaUrl(e.target.value);
                if (e.target.value.trim()) {
                  setSelectedImageFile(null);
                  setLocalImagePreview('');
                }
              }}
              placeholder="أو الصق رابط صورة خارجي مباشر (https://...)..."
              className="w-full bg-[#080712] border border-violet-500/15 focus:border-violet-500/40 rounded-xl p-2.5 text-xs text-white placeholder:text-slate-600 focus:outline-none font-mono"
            />
          </div>

          {/* Hashtags Input */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-400 mb-1.5 flex items-center gap-1">
              <Hash className="w-3 h-3 text-pink-400" />
              <span>الوسوم والهاشتاغات (اضغط مسافة أو Enter للإضافة):</span>
            </label>
            <div className="flex flex-wrap items-center gap-1.5 bg-[#080712] border border-violet-500/20 rounded-xl p-2 min-h-[38px]">
              {tags.map((t, idx) => (
                <span
                  key={idx}
                  className="px-2 py-0.5 rounded-lg bg-violet-950 text-violet-300 text-[11px] font-medium border border-violet-500/30 flex items-center gap-1"
                >
                  <span>#{t}</span>
                  <button type="button" onClick={() => handleRemoveTag(t)} className="text-slate-400 hover:text-rose-400">
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={handleAddTag}
                placeholder={tags.length === 0 ? "مثال: تصميم_نيون، برمجة..." : "أضف وسم..."}
                className="bg-transparent text-xs text-white placeholder:text-slate-600 focus:outline-none flex-1 min-w-[80px]"
              />
            </div>
          </div>

          {/* Inline Muted Crimson Rejection Notice */}
          <InlineModerationAlert
            reason={inlineRejectionReason}
            onDismiss={() => setInlineRejectionReason(null)}
          />

          {/* Soft Inline Checking Progress */}
          {isCheckingModeration && (
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-[11px] font-bold text-violet-200 tabular-nums">
                <span>{MEDIA_MODERATION_CHECKING_LABEL}</span>
                <span className="text-fuchsia-300">{moderationProgress}%</span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] transition-all duration-200 ease-out"
                  style={{ width: `${moderationProgress}%` }}
                />
              </div>
            </div>
          )}

          {/* Footer Submit */}
          <div className="flex items-center justify-between pt-3 border-t border-violet-500/20">
            <div className="flex items-center gap-1.5 text-amber-400 text-xs font-semibold">
              <Zap className="w-4 h-4 fill-amber-400" />
              <span>+15 XP فوري لمستواك</span>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || isCheckingModeration || (!content.trim() && !mediaUrl.trim() && !selectedImageFile)}
              className="px-5 py-2.5 rounded-xl gradient-neon text-white font-bold text-xs flex items-center gap-2 shadow-lg shadow-purple-600/40 hover:opacity-95 disabled:opacity-80 transition-all cursor-pointer tabular-nums"
            >
              <Send className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>
                {isCheckingModeration
                  ? MEDIA_MODERATION_CHECKING_LABEL
                  : isSubmitting
                    ? 'جاري النشر...'
                    : 'نشر الآن'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
