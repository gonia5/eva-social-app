import React, { useState, useEffect, useRef } from 'react';
import { useEva } from '../context/EvaContext';
import { UserAvatar } from './UserAvatar';
import { getSupabaseClient, convertImageFileToBase64 } from '../lib/supabase';
import { compressImage } from '../lib/imageCompression';
import { uploadImageToCloudinary, uploadVideoToCloudinary } from '../services/cloudinaryService';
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
import { StoryOverlay } from '../types';
import {
  StoryTransformCanvas,
  renderComposedStoryFrame,
  DEFAULT_STORY_TRANSFORM,
  StoryImageTransform,
} from './StoryTransformCanvas';
import {
  BishoFilterId,
  buildBishoBaseCssFilter,
} from '../lib/bishoSignatureEffects';
import { BishoFilterBar, BishoStudioFrameOverlay } from './BishoFilterBar';
import {
  X,
  Type,
  Smile,
  Send,
  Upload,
  Image as ImageIcon,
  RotateCcw,
  Clock,
  Sparkles,
} from 'lucide-react';

interface TextOverlay {
  id: string;
  text: string;
  style: 'modern' | 'classic' | 'neon' | 'elegant';
  color: string;
  fontSize: number;
  x: number; // percentage 0-100
  y: number; // percentage 0-100
}

interface StickerOverlay {
  id: string;
  type: 'clock' | 'emoji' | 'eva_badge';
  content: string;
  styleClass?: string;
  x: number;
  y: number;
}

export const StoryCreatorModal: React.FC = () => {
  const {
    isStoryCreatorOpen,
    setIsStoryCreatorOpen,
    currentUser,
    addStory,
    showToast,
  } = useEva();

  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [selectedRawFile, setSelectedRawFile] = useState<File | null>(null);
  const [isCheckingModeration, setIsCheckingModeration] = useState<boolean>(false);
  const [moderationProgress, setModerationProgress] = useState<number>(0);
  const [inlineRejectionReason, setInlineRejectionReason] = useState<string | null>(null);
  const [isPublishing, setIsPublishing] = useState<boolean>(false);
  const [isMediaRejected, setIsMediaRejected] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const replaceMediaInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const storyCanvasContainerRef = useRef<HTMLDivElement | null>(null);
  const storyTransformRef = useRef<StoryImageTransform>({ ...DEFAULT_STORY_TRANSFORM });
  const moderationAbortRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef(true);

  const { rejectionToast, triggerRejectionToast, clearRejectionToast } =
    useModerationRejectionToast(isStoryCreatorOpen);

  const cancelActiveModeration = () => {
    moderationAbortRef.current?.abort();
    moderationAbortRef.current = null;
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

  useEffect(() => {
    if (!isStoryCreatorOpen) {
      moderationAbortRef.current?.abort();
      moderationAbortRef.current = null;
      setIsMediaRejected(false);
      setIsCheckingModeration(false);
      setModerationProgress(0);
      setIsPublishing(false);
    }
  }, [isStoryCreatorOpen]);

  // Dragging State
  const [activeDragId, setActiveDragId] = useState<string | null>(null);

  // Text Tool State
  const [isTextInputMode, setIsTextInputMode] = useState<boolean>(false);
  const [inputText, setInputText] = useState<string>('');
  const [fontStyle, setFontStyle] = useState<'modern' | 'classic' | 'neon' | 'elegant'>('modern');
  const [textColor, setTextColor] = useState<string>('#ffffff');
  const [fontSize, setFontSize] = useState<number>(24);
  const [textOverlays, setTextOverlays] = useState<TextOverlay[]>([]);

  // Stickers Bottom Sheet State
  const [isStickersOpen, setIsStickersOpen] = useState<boolean>(false);
  const [stickerOverlays, setStickerOverlays] = useState<StickerOverlay[]>([]);

  // BISHO Signature Color Grading & Studio Frame State (for photo stories)
  const [bishoFilterId, setBishoFilterId] = useState<BishoFilterId>('natural');
  const [bishoIntensity, setBishoIntensity] = useState<number>(100);
  const [bishoStudioFrame, setBishoStudioFrame] = useState<boolean>(false);
  const [isFilterTrayOpen, setIsFilterTrayOpen] = useState<boolean>(false);

  // Real-time Clock string
  const [currentTime, setCurrentTime] = useState<string>('');

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      setCurrentTime(
        now.toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        })
      );
    };
    updateClock();
    const interval = setInterval(updateClock, 1000);
    return () => clearInterval(interval);
  }, []);

  // Revoke selectedImage blob URL automatically on replacement or unmount
  useEffect(() => {
    return () => {
      if (selectedImage && selectedImage.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(selectedImage);
        } catch {}
      }
    };
  }, [selectedImage]);

  if (!isStoryCreatorOpen || !currentUser) return null;

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    // Instant 0ms local preview for images and videos; strict moderation & cloud upload run on Publish
    if (selectedImage && selectedImage.startsWith('blob:')) {
      URL.revokeObjectURL(selectedImage);
    }
    storyTransformRef.current = { ...DEFAULT_STORY_TRANSFORM };
    setSelectedRawFile(file);
    setSelectedImage(URL.createObjectURL(file));
    setBishoFilterId('natural');
    setBishoIntensity(100);
    setBishoStudioFrame(false);
    setIsFilterTrayOpen(false);
    setIsMediaRejected(false);
    setInlineRejectionReason(null);
    clearRejectionToast();
  };

  const handleAddTextDone = () => {
    if (inputText.trim()) {
      const newOverlay: TextOverlay = {
        id: `txt_${Date.now()}`,
        text: inputText.trim(),
        style: fontStyle,
        color: textColor,
        fontSize,
        x: 50,
        y: 45 + (textOverlays.length % 5) * 8,
      };
      setTextOverlays((prev) => [...prev, newOverlay]);
    }
    setInputText('');
    setIsTextInputMode(false);
  };

  const handleAddSticker = (sticker: Omit<StickerOverlay, 'id' | 'x' | 'y'>) => {
    const newSticker: StickerOverlay = {
      ...sticker,
      id: `stk_${Date.now()}`,
      x: 50,
      y: 50 + (stickerOverlays.length % 4) * 10,
    };
    setStickerOverlays((prev) => [...prev, newSticker]);
    setIsStickersOpen(false);
  };

  // Dragging Handlers
  const handleDragStart = (e: React.TouchEvent | React.MouseEvent, id: string) => {
    e.stopPropagation();
    setActiveDragId(id);
  };

  const handleDragMove = (e: React.TouchEvent | React.MouseEvent) => {
    if (!activeDragId || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const clientX =
      'touches' in e && e.touches.length > 0
        ? e.touches[0].clientX
        : (e as React.MouseEvent).clientX;
    const clientY =
      'touches' in e && e.touches.length > 0
        ? e.touches[0].clientY
        : (e as React.MouseEvent).clientY;

    if (clientX === undefined || clientY === undefined) return;

    const newX = Math.min(92, Math.max(8, ((clientX - rect.left) / rect.width) * 100));
    const newY = Math.min(92, Math.max(8, ((clientY - rect.top) / rect.height) * 100));

    setTextOverlays((prev) =>
      prev.map((item) => (item.id === activeDragId ? { ...item, x: newX, y: newY } : item))
    );

    setStickerOverlays((prev) =>
      prev.map((stk) => (stk.id === activeDragId ? { ...stk, x: newX, y: newY } : stk))
    );
  };

  const handleDragEnd = () => {
    setActiveDragId(null);
  };

  const handlePublishStory = async () => {
    if (!selectedImage || isPublishing || isCheckingModeration) return;

    const isVideoStory = Boolean(selectedRawFile?.type.startsWith('video/'));
    const overlays: StoryOverlay[] = [
      ...textOverlays.map((t) => ({
        id: t.id,
        type: 'text' as const,
        content: t.text,
        x: t.x,
        y: t.y,
        style: {
          color: t.color,
          fontSize: t.fontSize,
          fontStyle: t.style,
        },
      })),
      ...stickerOverlays.map((s) => ({
        id: s.id,
        type: 'sticker' as const,
        content: s.content,
        x: s.x,
        y: s.y,
        style: {
          styleClass: s.styleClass,
          stickerType: s.type,
        },
      })),
    ];

    let imageToPublish = selectedImage;
    const overlayTexts = textOverlays
      .map((t) => t.text.trim())
      .filter(Boolean)
      .join(' ')
      .trim();

    moderationAbortRef.current?.abort();
    const controller = new AbortController();
    moderationAbortRef.current = controller;

    let resolvedStoryModStatus: ModerationStatus = 'approved';
    let resolvedStoryModReason: string | undefined;

    if (isVideoStory && selectedRawFile) {
      setIsPublishing(true);
      setInlineRejectionReason(null);
      setModerationProgress(0);
      setIsCheckingModeration(true);
      const visualMod = await moderateMediaBeforeUpload(selectedRawFile, 'story', {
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

      setIsCheckingModeration(false);
      setModerationProgress(0);
      if (visualMod.decision === 'reject') {
        setIsPublishing(false);
        setIsMediaRejected(true);
        setInlineRejectionReason(visualMod.reason_ar || 'المحتوى مخالف لسياسة التطبيق ولا يمكن نشره.');
        return;
      }
      if (visualMod.decision === 'review') {
        resolvedStoryModStatus = 'pending_review';
        resolvedStoryModReason = visualMod.reason_ar || 'تم تحويل القصة للمراجعة الإدارية.';
      }

      // Upload video ONLY AFTER strict fail-closed moderation passes
      let uploadedVideoUrl = '';
      try {
        const client = getSupabaseClient();
        if (client) {
          const ext = selectedRawFile.name?.split('.').pop() || 'mp4';
          const fileName = `${currentUser.id}/${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${ext}`;
          const { data, error } = await client.storage
            .from('stories')
            .upload(fileName, selectedRawFile, {
              cacheControl: '3600',
              contentType: selectedRawFile.type || 'video/mp4',
              upsert: true,
            });
          if (!error && data) {
            const { data: { publicUrl } } = client.storage.from('stories').getPublicUrl(fileName);
            if (publicUrl && !publicUrl.startsWith('blob:')) {
              uploadedVideoUrl = publicUrl;
            }
          }
        }
      } catch (err) {
        console.warn('Supabase storage stories video upload fallback:', err);
      }

      if (!uploadedVideoUrl) {
        try {
          const cdnUrl = await uploadVideoToCloudinary(selectedRawFile);
          if (cdnUrl && !cdnUrl.startsWith('blob:')) {
            uploadedVideoUrl = cdnUrl;
          }
        } catch (err) {
          console.warn('Cloudinary story video upload error:', err);
        }
      }

      if (!isMountedRef.current || controller.signal.aborted) {
        return;
      }

      if (!uploadedVideoUrl) {
        setIsPublishing(false);
        showToast('تعذر رفع القصة، يرجى المحاولة مرة أخرى', 'error');
        return;
      }

      imageToPublish = uploadedVideoUrl;
      setIsPublishing(false);
    }

    if (!isVideoStory) {
      setIsPublishing(true);
      setModerationProgress(0);
      setIsCheckingModeration(true);
      try {
        const viewportRect = (
          storyCanvasContainerRef.current || canvasRef.current
        )?.getBoundingClientRect();

        const composedFile = await renderComposedStoryFrame({
          imageSource: selectedRawFile || selectedImage,
          transform: { ...storyTransformRef.current },
          viewportWidth: viewportRect?.width || window.innerWidth || 390,
          viewportHeight: viewportRect?.height || window.innerHeight || 844,
          bishoGrade: {
            filterId: bishoFilterId,
            intensity: bishoIntensity,
            studioFrame: bishoStudioFrame,
          },
        });

        if (controller.signal.aborted || !isMountedRef.current) {
          return;
        }

        const visualMod = await moderateMediaBeforeUpload(composedFile, 'story', {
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

        setIsCheckingModeration(false);
        setModerationProgress(0);
        if (visualMod.decision === 'reject') {
          setIsPublishing(false);
          setIsMediaRejected(true);
          setInlineRejectionReason(visualMod.reason_ar || 'المحتوى مخالف لسياسة التطبيق ولا يمكن نشره.');
          return;
        }
        if (visualMod.decision === 'review') {
          resolvedStoryModStatus = 'pending_review';
          resolvedStoryModReason = visualMod.reason_ar || 'تم تحويل القصة للمراجعة الإدارية.';
        }

        let uploadedUrl = '';
        const client = getSupabaseClient();
        if (client) {
          try {
            const fileName = `${currentUser.id}/story_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.jpg`;
            const { data, error } = await client.storage
              .from('stories')
              .upload(fileName, composedFile, {
                cacheControl: '3600',
                contentType: 'image/jpeg',
                upsert: true,
              });
            if (!error && data) {
              const { data: { publicUrl } } = client.storage.from('stories').getPublicUrl(fileName);
              if (publicUrl && !publicUrl.startsWith('blob:')) {
                uploadedUrl = publicUrl;
              }
            }
          } catch (err) {
            console.warn('Supabase composed story upload fallback:', err);
          }
        }

        if (!uploadedUrl) {
          try {
            const cdnUrl = await uploadImageToCloudinary(composedFile);
            if (cdnUrl && !cdnUrl.startsWith('blob:')) {
              uploadedUrl = cdnUrl;
            }
          } catch (err) {
            console.warn('Cloudinary composed story upload fallback:', err);
          }
        }

        if (!uploadedUrl) {
          try {
            const compressed = await compressImage(composedFile);
            const base64DataUrl = await convertImageFileToBase64(compressed, 0.85);
            if (base64DataUrl && !base64DataUrl.startsWith('blob:')) {
              uploadedUrl = base64DataUrl;
            }
          } catch (err) {
            console.warn('Base64 composed story upload fallback failed:', err);
          }
        }

        if (!isMountedRef.current || controller.signal.aborted) {
          return;
        }

        if (!uploadedUrl) {
          setIsPublishing(false);
          showToast('تعذر رفع القصة، يرجى المحاولة مرة أخرى', 'error');
          return;
        }

        imageToPublish = uploadedUrl;
      } catch (err) {
        if (controller.signal.aborted || !isMountedRef.current) return;
        console.error('StoryCreatorModal WYSIWYG export failed:', err);
        setIsCheckingModeration(false);
        setModerationProgress(0);
        setIsPublishing(false);
        showToast('تعذر معالجة القصة، يرجى المحاولة مرة أخرى', 'error');
        return;
      }
      setIsPublishing(false);
    } else if (imageToPublish.startsWith('blob:')) {
      console.error("[STORY DIAGNOSTIC - FATAL ERROR] Attempting to save a local blob: URL.");
      return;
    }

    const oldPreviewUrl = selectedImage;
    setSelectedImage(null);
    setSelectedRawFile(null);
    setTextOverlays([]);
    setStickerOverlays([]);
    setBishoFilterId('natural');
    setBishoIntensity(100);
    setBishoStudioFrame(false);
    setIsFilterTrayOpen(false);
    storyTransformRef.current = { ...DEFAULT_STORY_TRANSFORM };
    setIsStoryCreatorOpen(false);
    if (oldPreviewUrl && oldPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(oldPreviewUrl);
    }

    try {
      await addStory(imageToPublish, undefined, overlays, undefined, undefined, {
        status: resolvedStoryModStatus,
        reason: resolvedStoryModReason,
      });
      if (resolvedStoryModStatus === 'pending_review') {
        showToast('تم حفظ القصة قيد المراجعة ولن تظهر للعامة حتى الموافقة', undefined, 'info');
      }
    } catch (err) {
      console.error('StoryCreatorModal publish failed:', err);
    }
  };

  const fontClasses = {
    modern: 'font-sans font-bold tracking-wide drop-shadow-md',
    classic: 'font-serif font-semibold drop-shadow-md',
    neon: 'font-mono font-extrabold text-purple-300 drop-shadow-[0_0_12px_rgba(168,85,247,0.9)]',
    elegant: 'font-serif italic font-medium tracking-tight drop-shadow-lg text-amber-200',
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#000000] text-white flex flex-col justify-between overflow-hidden select-none animate-in fade-in duration-150">
      
      {/* 1. Header Toolbar (Top Bar) */}
      <div className="absolute top-0 inset-x-0 z-30 p-4 flex items-center justify-between bg-gradient-to-b from-black/80 via-black/40 to-transparent pt-[env(safe-area-inset-top,16px)]">
        {/* Close Button */}
        <button
          type="button"
          onClick={() => {
            cancelActiveModeration();
            if (selectedImage && selectedImage.startsWith('blob:')) {
              URL.revokeObjectURL(selectedImage);
            }
            setSelectedImage(null);
            setSelectedRawFile(null);
            setBishoFilterId('natural');
            setBishoIntensity(100);
            setBishoStudioFrame(false);
            setIsFilterTrayOpen(false);
            storyTransformRef.current = { ...DEFAULT_STORY_TRANSFORM };
            setIsStoryCreatorOpen(false);
          }}
          className="p-2.5 rounded-full bg-black/50 backdrop-blur-md text-white hover:bg-black/80 transition-colors shadow-lg cursor-pointer"
          title="إغلاق المحرر"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Floating Toolbar Options (Clean Icons: BISHO Filters, Aa, Stickers, Reset/Image) */}
        {selectedImage && !isTextInputMode && (
          <div className="flex items-center gap-2">
            {/* Tool 0: BISHO Signature Filters & Studio Frame (Photo Stories) */}
            {!selectedRawFile?.type.startsWith('video/') && (
              <button
                type="button"
                onClick={() => setIsFilterTrayOpen((prev) => !prev)}
                className={`relative p-2.5 rounded-full backdrop-blur-md transition-all shadow-lg cursor-pointer active:scale-95 border ${
                  isFilterTrayOpen || bishoFilterId !== 'natural' || bishoStudioFrame
                    ? 'bg-purple-600/45 border-purple-300/65 text-purple-100 shadow-[0_0_16px_rgba(168,85,247,0.45)]'
                    : 'bg-black/50 border-transparent text-white hover:bg-white/20'
                }`}
                title="فلاتر بيشو الحصرية"
              >
                <Sparkles className="w-5 h-5" />
              </button>
            )}

            {/* Tool 1: Text Tool (Aa) */}
            <button
              type="button"
              onClick={() => {
                setIsFilterTrayOpen(false);
                setIsTextInputMode(true);
              }}
              className="p-2.5 rounded-full bg-black/50 backdrop-blur-md text-white hover:bg-white/20 transition-all shadow-lg cursor-pointer active:scale-95"
              title="إضافة نص"
            >
              <Type className="w-5 h-5" />
            </button>

            {/* Tool 2: Stickers Tool */}
            <button
              type="button"
              onClick={() => {
                setIsFilterTrayOpen(false);
                setIsStickersOpen(true);
              }}
              className="p-2.5 rounded-full bg-black/50 backdrop-blur-md text-white hover:bg-white/20 transition-all shadow-lg cursor-pointer active:scale-95"
              title="إضافة ملصق"
            >
              <Smile className="w-5 h-5" />
            </button>

            {/* Change Image */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="p-2.5 rounded-full bg-black/50 backdrop-blur-md text-white hover:bg-white/20 transition-all shadow-lg cursor-pointer active:scale-95"
              title="تغيير الصورة"
            >
              <RotateCcw className="w-5 h-5" />
            </button>
          </div>
        )}
      </div>

      {/* Main Canvas View */}
      <div
        ref={canvasRef}
        onTouchMove={handleDragMove}
        onMouseMove={handleDragMove}
        onTouchEnd={handleDragEnd}
        onMouseUp={handleDragEnd}
        onMouseLeave={handleDragEnd}
        className="relative flex-1 w-full h-full flex items-center justify-center bg-black overflow-hidden select-none"
      >
        {selectedImage ? (
          <>
            {/* Story Media (120fps Pan / Pinch-to-Zoom / Rotate for Images, Fullscreen Video for Videos) */}
            {selectedRawFile?.type.startsWith('video/') ? (
              <video
                src={selectedImage}
                autoPlay
                loop
                muted
                playsInline
                className="w-full h-full object-cover pointer-events-none"
              />
            ) : (
              <>
                <StoryTransformCanvas
                  src={selectedImage}
                  alt="معاينة القصة"
                  filterCss={buildBishoBaseCssFilter(bishoFilterId, bishoIntensity / 100)}
                  transformRef={storyTransformRef}
                  containerRef={storyCanvasContainerRef}
                  disabled={Boolean(activeDragId) || isTextInputMode || isStickersOpen}
                />
                {bishoStudioFrame && <BishoStudioFrameOverlay />}
              </>
            )}

            {/* Rendered Interactive Draggable Text Overlays */}
            {textOverlays.map((item) => (
              <div
                key={item.id}
                onMouseDown={(e) => handleDragStart(e, item.id)}
                onTouchStart={(e) => handleDragStart(e, item.id)}
                style={{
                  position: 'absolute',
                  top: `${item.y}%`,
                  left: `${item.x}%`,
                  transform: 'translate(-50%, -50%)',
                  color: item.color,
                  fontSize: `${item.fontSize}px`,
                  touchAction: 'none',
                }}
                className={`z-20 px-3 py-1.5 rounded-xl bg-black/30 backdrop-blur-xs text-center break-words max-w-[85%] cursor-grab active:cursor-grabbing select-none ${fontClasses[item.style]}`}
              >
                {item.text}
              </div>
            ))}

            {/* Rendered Interactive Draggable Sticker Overlays */}
            {stickerOverlays.map((stk) => (
              <div
                key={stk.id}
                onMouseDown={(e) => handleDragStart(e, stk.id)}
                onTouchStart={(e) => handleDragStart(e, stk.id)}
                style={{
                  position: 'absolute',
                  top: `${stk.y}%`,
                  left: `${stk.x}%`,
                  transform: 'translate(-50%, -50%)',
                  touchAction: 'none',
                }}
                className="z-20 cursor-grab active:cursor-grabbing select-none"
              >
                {stk.type === 'clock' && (
                  <div className="bg-white/10 backdrop-blur-md px-3.5 py-1.5 rounded-xl border border-white/20 text-white font-mono font-bold text-sm shadow-2xl flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-purple-400" />
                    <span>{stk.content}</span>
                  </div>
                )}
                {stk.type === 'emoji' && (
                  <div className="text-4xl drop-shadow-xl">{stk.content}</div>
                )}
                {stk.type === 'eva_badge' && (
                  <div className={stk.styleClass || 'px-3 py-1 rounded-full bg-purple-600 text-white font-bold text-xs'}>
                    {stk.content}
                  </div>
                )}
              </div>
            ))}
          </>
        ) : (
          /* Initial Image Selection Screen - Strictly No Presets */
          <div className="flex flex-col items-center justify-center p-6 text-center max-w-sm gap-4 z-20 animate-in zoom-in-95 duration-200">
            <div className="w-16 h-16 rounded-full bg-zinc-800 flex items-center justify-center text-purple-400 border border-zinc-700 shadow-2xl">
              <ImageIcon className="w-8 h-8" />
            </div>

            <div>
              <h3 className="text-base font-bold text-white mb-1">إضافة قصة جديدة لـ EVA</h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                اختر صورة أو فيديو من معرض الصور الخاص بك لبدء تصميم القصة
              </p>
            </div>

            {/* Gallery Picker Button */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full py-3.5 px-5 rounded-2xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold text-xs shadow-xl transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>اختيار صورة أو فيديو من الهاتف</span>
            </button>
          </div>
        )}

        {/* Centered "تغيير الصورة / تغيير الفيديو" Overlay — STRICTLY ONLY ON MODERATION REJECTION */}
        {selectedImage && isMediaRejected && (
          <RejectedMediaOverlay
            isVideo={Boolean(selectedRawFile?.type.startsWith('video/'))}
            onReplaceClick={() => replaceMediaInputRef.current?.click()}
            className="z-[25]"
          />
        )}

        {/* Hidden File Input */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,video/*"
          className="hidden"
          onChange={handleImageUpload}
        />
        <input
          ref={replaceMediaInputRef}
          type="file"
          accept="image/*,video/*"
          className="hidden"
          onChange={handleImageUpload}
        />
      </div>

      {/* 2. Full-Screen Text Editor Mode Overlay */}
      {isTextInputMode && (
        <div className="fixed inset-0 z-50 backdrop-blur-md bg-black/60 flex flex-col justify-between p-4 pt-[env(safe-area-inset-top,16px)] pb-[env(safe-area-inset-bottom,16px)] animate-in fade-in duration-150">
          {/* Top Bar with "تم" Button */}
          <div className="flex items-center justify-between w-full">
            <button
              type="button"
              onClick={() => setIsTextInputMode(false)}
              className="p-2 text-zinc-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={handleAddTextDone}
              className="px-5 py-1.5 rounded-full bg-white text-black font-bold text-xs hover:bg-zinc-200 transition-colors shadow-lg cursor-pointer"
            >
              تم
            </button>
          </div>

          {/* Middle Text Input & Side Vertical Size Slider */}
          <div className="relative flex-1 flex items-center justify-center px-8 my-4">
            {/* Side Vertical Font Size Slider */}
            <div className="absolute start-2 top-1/2 -translate-y-1/2 flex flex-col items-center gap-2 bg-black/40 backdrop-blur-md p-2 rounded-full border border-white/10">
              <span className="text-[10px] text-zinc-400 font-bold">الحجم</span>
              <input
                type="range"
                min="14"
                max="48"
                value={fontSize}
                onChange={(e) => setFontSize(Number(e.target.value))}
                className="w-24 h-1.5 accent-purple-500 cursor-pointer -rotate-90 my-8"
              />
            </div>

            {/* Main Text Input */}
            <textarea
              autoFocus
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="اكتب شيئاً..."
              style={{ color: textColor, fontSize: `${fontSize}px` }}
              className={`w-full max-w-md bg-transparent text-center focus:outline-none resize-none placeholder-white/40 leading-relaxed ${fontClasses[fontStyle]}`}
              rows={3}
            />
          </div>

          {/* Bottom Font Style Selector Bar & Color Swatches */}
          <div className="w-full max-w-sm mx-auto space-y-3">
            {/* Font Style Options: Modern, Classic, Neon, Elegant */}
            <div className="flex items-center justify-center gap-1.5 bg-black/50 backdrop-blur-md p-1.5 rounded-2xl border border-white/10">
              {[
                { id: 'modern', label: 'Modern' },
                { id: 'classic', label: 'Classic' },
                { id: 'neon', label: 'Neon' },
                { id: 'elegant', label: 'Elegant' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFontStyle(item.id as any)}
                  className={`flex-1 py-1.5 text-xs font-bold rounded-xl transition-all ${
                    fontStyle === item.id
                      ? 'bg-purple-600 text-white shadow-md'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {/* Text Color Picker Swatches */}
            <div className="flex items-center justify-center gap-2 overflow-x-auto no-scrollbar py-1">
              {['#ffffff', '#a855f7', '#ec4899', '#06b6d4', '#eab308', '#ef4444', '#000000'].map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setTextColor(color)}
                  style={{ backgroundColor: color }}
                  className={`w-7 h-7 rounded-full border-2 transition-transform ${
                    textColor === color ? 'border-white scale-110 shadow-lg' : 'border-white/20'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 3. Stickers Bottom Sheet Drawer */}
      {isStickersOpen && (
        <div
          onClick={() => setIsStickersOpen(false)}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end justify-center animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#121214]/96 backdrop-blur-md gpu-layer border-t border-white/10 rounded-t-3xl p-4 shadow-2xl space-y-4 max-h-[60vh] overflow-y-auto overscroll-y-contain no-scrollbar native-sheet-enter"
          >
            {/* Sheet Handle & Header */}
            <div className="flex items-center justify-between pb-2 border-b border-white/10">
              <div className="w-10 h-1 bg-white/20 rounded-full mx-auto absolute inset-x-0 top-2" />
              <h4 className="text-xs font-bold text-white flex items-center gap-1.5 pt-1">
                <Smile className="w-4 h-4 text-purple-400" />
                <span>الملصقات والتفاعلات</span>
              </h4>
              <button
                type="button"
                onClick={() => setIsStickersOpen(false)}
                className="p-1 rounded-full text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Section 1: Real-time Digital Clock Badge */}
            <div>
              <span className="text-[11px] text-zinc-400 font-bold block mb-2">الوقت الحالي:</span>
              <button
                type="button"
                onClick={() =>
                  handleAddSticker({
                    type: 'clock',
                    content: currentTime || '11:18 AM',
                  })
                }
                className="bg-white/10 backdrop-blur-md px-4 py-2 rounded-xl border border-white/20 text-white font-mono font-bold text-sm shadow-md hover:bg-white/20 transition-all active:scale-95 flex items-center gap-2"
              >
                <Clock className="w-4 h-4 text-purple-400" />
                <span>{currentTime || '11:18 AM'}</span>
              </button>
            </div>

            {/* Section 2: Reaction Stickers */}
            <div>
              <span className="text-[11px] text-zinc-400 font-bold block mb-2">ملصقات التفاعل:</span>
              <div className="flex items-center gap-3">
                {[
                  { emoji: '🔥', label: 'نار' },
                  { emoji: '💜', label: 'قلب نيون' },
                  { emoji: '💯', label: '100' },
                  { emoji: '✨', label: 'نجمة' },
                ].map((item) => (
                  <button
                    key={item.emoji}
                    type="button"
                    onClick={() =>
                      handleAddSticker({
                        type: 'emoji',
                        content: item.emoji,
                      })
                    }
                    className="p-3 rounded-2xl bg-[#18181b] border border-zinc-800 hover:border-purple-500/50 text-2xl transition-all active:scale-90 shadow-md"
                  >
                    {item.emoji}
                  </button>
                ))}
              </div>
            </div>

            {/* Section 3: EVA Exclusive Neon Badges */}
            <div>
              <span className="text-[11px] text-zinc-400 font-bold block mb-2">ملصقات EVA الحصرية:</span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    handleAddSticker({
                      type: 'eva_badge',
                      content: 'EVA VIBES ✨',
                      styleClass:
                        'bg-gradient-to-r from-purple-600 to-indigo-600 text-white font-black px-3.5 py-1.5 rounded-full shadow-[0_0_12px_rgba(168,85,247,0.6)] text-xs border border-white/20',
                    })
                  }
                  className="p-2.5 rounded-2xl bg-gradient-to-r from-purple-600 to-indigo-600 text-white font-black text-xs shadow-md hover:scale-105 active:scale-95 transition-all"
                >
                  EVA VIBES ✨
                </button>

                <button
                  type="button"
                  onClick={() =>
                    handleAddSticker({
                      type: 'eva_badge',
                      content: 'MOOD 🔥',
                      styleClass:
                        'bg-gradient-to-r from-pink-500 to-purple-600 text-white font-extrabold px-3.5 py-1.5 rounded-full shadow-[0_0_12px_rgba(236,72,153,0.6)] text-xs border border-white/20',
                    })
                  }
                  className="p-2.5 rounded-2xl bg-gradient-to-r from-pink-500 to-purple-600 text-white font-extrabold text-xs shadow-md hover:scale-105 active:scale-95 transition-all"
                >
                  MOOD 🔥
                </button>

                <button
                  type="button"
                  onClick={() =>
                    handleAddSticker({
                      type: 'eva_badge',
                      content: 'SOUND ON 🎵',
                      styleClass:
                        'bg-black/90 border border-purple-500/50 text-purple-300 font-bold px-3.5 py-1.5 rounded-full text-xs shadow-md',
                    })
                  }
                  className="p-2.5 rounded-2xl bg-[#18181b] border border-purple-500/40 text-purple-300 font-bold text-xs shadow-md hover:scale-105 active:scale-95 transition-all"
                >
                  SOUND ON 🎵
                </button>

                <button
                  type="button"
                  onClick={() =>
                    handleAddSticker({
                      type: 'eva_badge',
                      content: 'LOCATION 📍',
                      styleClass:
                        'bg-violet-950/90 border border-violet-400/40 text-violet-200 font-bold px-3.5 py-1.5 rounded-full text-xs shadow-md',
                    })
                  }
                  className="p-2.5 rounded-2xl bg-[#18181b] border border-violet-500/40 text-violet-200 font-bold text-xs shadow-md hover:scale-105 active:scale-95 transition-all"
                >
                  LOCATION 📍
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. Bottom Publishing Bar + Collapsible BISHO Signature Filter Bar */}
      {selectedImage && !isTextInputMode && (
        <div className="absolute bottom-0 inset-x-0 z-30 p-4 pb-[env(safe-area-inset-bottom,16px)] bg-gradient-to-t from-black/90 via-black/55 to-transparent flex flex-col gap-2.5">
          {!selectedRawFile?.type.startsWith('video/') && isFilterTrayOpen && (
            <div className="w-full max-w-md mx-auto">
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
            </div>
          )}

          <InlineModerationAlert
            reason={inlineRejectionReason}
            onDismiss={() => setInlineRejectionReason(null)}
          />
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={handlePublishStory}
              disabled={isPublishing || isCheckingModeration}
              className="flex items-center gap-3 px-4 py-2.5 rounded-full bg-[#18181b] border border-zinc-800 hover:bg-zinc-800 transition-colors shadow-2xl active:scale-95 cursor-pointer disabled:opacity-90"
            >
              {/* Clean direct Avatar */}
              <UserAvatar name={currentUser.username} avatarUrl={currentUser.avatar} size="xs" />

              {isCheckingModeration ? (
                <div className="flex flex-col gap-1 min-w-[140px]">
                  <span className="text-white text-xs font-semibold tabular-nums leading-none">
                    {MEDIA_MODERATION_CHECKING_LABEL}
                  </span>
                  <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] transition-all duration-200 ease-out"
                      style={{ width: `${moderationProgress}%` }}
                    />
                  </div>
                </div>
              ) : (
                <span className="text-white text-xs font-semibold">
                  {isPublishing ? 'جاري الرفع...' : 'قصتك'}
                </span>
              )}

              <div className="w-8 h-8 rounded-full bg-purple-600 flex items-center justify-center text-white shadow-md shrink-0">
                <Send className="w-4 h-4 rtl:rotate-180" />
              </div>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
