import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useEva } from '../context/EvaContext';
import { useUpload } from '../UploadContext';
import { supabase, getSupabaseClient } from '../lib/supabase';
import { compressImage } from '../lib/imageCompression';
import {
  moderateImage,
  notifyImageModerationBlocked,
} from '../lib/imageModeration';
import {
  moderateMediaBeforeUpload,
  MEDIA_MODERATION_CHECKING_LABEL,
  ModerationStatus,
} from '../lib/mediaModeration';
import {
  CLOUD_NAME,
  UPLOAD_PRESET,
  uploadImageToCloudinary,
  uploadVideoToCloudinary,
} from '../services/cloudinaryService';
import { savePermanentReel } from '../services/reelsStorage';
import { getAvatarOrDefault, sanitizeAvatarUrl, DEFAULT_USER_AVATAR_SVG } from '../lib/normalize';
import { persistPostToSupabase } from '../lib/postPersistence';
import { feedVideoCoordinator } from '../lib/feedVideoCoordinator';
import {
  renderComposedStoryFrame,
  DEFAULT_STORY_TRANSFORM,
  StoryImageTransform,
} from './StoryTransformCanvas';
import { StoryEditorOverlay, StoryEditorPublishPayload } from './StoryEditorOverlay';
import {
  moderateSubmission,
  formatModerationProgressLabel,
  MODERATION_FAIL_CLOSED_REASON,
} from '../utils/contentModeration';
import {
  useModerationRejectionToast,
  ModerationRejectionToastPortal,
  RejectedMediaOverlay,
} from './ModerationRejectionToast';
import {
  collectOverlayTextsForModeration,
  toLegacyStoryOverlays,
  cacheStoryEditsLocally,
} from '../utils/storyEdits';
import { MediaStudioModal, MediaStudioMode } from './MediaStudioModal';
import {
  validateMediaFile,
  safeRevokeObjectUrl,
  sanitizeTextInput,
  TEXT_LIMITS,
} from '../lib/security';
import { BishotIcon } from './BishotIcon';
import {
  Home,
  Plus,
  MessageSquare,
  Flame,
  Video as VideoCameraIcon,
  PlusCircle as PlusCircleIcon,
  Image as PhotoIcon,
  X as XMarkIcon,
  Smile as FaceSmileIcon,
  Download as ArrowDownTrayIcon,
  ChevronLeft as ChevronLeftIcon,
  ArrowRight as ArrowRightIcon,
  Sparkles as SparklesIcon,
  AtSign as AtSymbolIcon,
  Music as MusicalNoteIcon,
  Plus as PlusIcon,
  Play as PlayIcon,
  Volume2,
  VolumeX,
  UserPlus,
  MapPin,
} from 'lucide-react';

const BottomNavComponent: React.FC = () => {
  const {
    activeTab,
    setActiveTab,
    activeChatId,
    chatMessages,
    currentUser,
    isAnyCommentsOpen,
    addStory,
    setHasActiveStory,
    addOptimisticStory,
    rollbackOptimisticStory,
    setReels,
    setSelectedReelId,
    setPosts,
    showToast,
    requireAuth,
    registerBackHandler,
  } = useEva();
  const { startUpload, updateProgress, finishUpload, cancelUpload } = useUpload();

  const [isCreateMenuOpen, setIsCreateMenuOpen] = useState(false);
  const [isMediaStudioOpen, setIsMediaStudioOpen] = useState(false);
  const [mediaStudioInitialMode, setMediaStudioInitialMode] = useState<MediaStudioMode>('post');
  const [mediaStudioClearTrigger, setMediaStudioClearTrigger] = useState(0);
  // Strict moderation-rejection states (default false; true ONLY after moderation rejects media)
  const [isPostMediaRejected, setIsPostMediaRejected] = useState(false);
  const [isReelMediaRejected, setIsReelMediaRejected] = useState(false);
  const [isStoryMediaRejected, setIsStoryMediaRejected] = useState(false);

  const replacePostMediaInputRef = useRef<HTMLInputElement | null>(null);
  const replaceReelMediaInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const handleOpenMediaStudio = (e: Event) => {
      if (e instanceof CustomEvent && e.cancelable) {
        e.preventDefault();
      }
      if (!requireAuth('سجّل دخولك لنشر منشور أو Bishot أو قصة جديدة')) return;
      const detail = (e as CustomEvent<{ mode?: MediaStudioMode; clearSelection?: boolean }>)?.detail;
      const nextMode: MediaStudioMode =
        detail?.mode === 'reel' || detail?.mode === 'story' || detail?.mode === 'post'
          ? detail.mode
          : 'post';
      setMediaStudioInitialMode(nextMode);
      if (detail?.clearSelection) {
        setMediaStudioClearTrigger((n) => n + 1);
      }
      setIsMediaStudioOpen(true);
    };
    window.addEventListener('eva_open_media_studio', handleOpenMediaStudio);
    return () => window.removeEventListener('eva_open_media_studio', handleOpenMediaStudio);
  }, [requireAuth]);

  // Story Editor State Management
  const [editorFile, setEditorFile] = useState<File | null>(null);
  const [editorPreviewUrl, setEditorPreviewUrl] = useState<string | null>(null);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [isUploadingStory, setIsUploadingStory] = useState(false);
  const [isCheckingStoryModeration, setIsCheckingStoryModeration] = useState(false);
  const [storyModerationProgress, setStoryModerationProgress] = useState(0);
  const storyPublishInFlightRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const storyFileInputRef = fileInputRef;
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const storyCanvasContainerRef = useRef<HTMLDivElement | null>(null);
  const storyTransformRef = useRef<StoryImageTransform>({ ...DEFAULT_STORY_TRANSFORM });

  // Reels Editor State Management
  const [reelFile, setReelFile] = useState<File | null>(null);
  const [reelPreviewUrl, setReelPreviewUrl] = useState<string | null>(null);
  const [isReelEditorOpen, setIsReelEditorOpen] = useState(false);
  const [reelCaption, setReelCaption] = useState("");
  const [isUploadingReel, setIsUploadingReel] = useState(false);
  const [isCheckingReelModeration, setIsCheckingReelModeration] = useState(false);
  const [reelModerationProgress, setReelModerationProgress] = useState(0);
  const reelPublishInFlightRef = useRef(false);
  const [isPreviewMuted, setIsPreviewMuted] = useState(false);
  const [needsTapToUnmute, setNeedsTapToUnmute] = useState(false);
  const reelFileInputRef = useRef<HTMLInputElement | null>(null);
  const reelVideoPreviewRef = useRef<HTMLVideoElement | null>(null);

  // Post Editor State Management
  const [postFile, setPostFile] = useState<File | null>(null);
  const [postPreviewUrl, setPostPreviewUrl] = useState<string | null>(null);
  const [isPostEditorOpen, setIsPostEditorOpen] = useState(false);
  const [postCaption, setPostCaption] = useState("");
  const [postTagInput, setPostTagInput] = useState("");

  // Pause all Home Feed videos immediately whenever Camera / Media Studio or any upload editor opens
  useEffect(() => {
    const anyCameraOrEditorOpen = Boolean(
      isMediaStudioOpen || isEditorOpen || isReelEditorOpen || isPostEditorOpen || isCreateMenuOpen
    );
    feedVideoCoordinator.setOverlayBlocking('bottom_nav_camera_studio', anyCameraOrEditorOpen);
    return () => {
      feedVideoCoordinator.setOverlayBlocking('bottom_nav_camera_studio', false);
    };
  }, [isMediaStudioOpen, isEditorOpen, isReelEditorOpen, isPostEditorOpen, isCreateMenuOpen]);
  const [postLocationInput, setPostLocationInput] = useState("");
  const [activePostSettingField, setActivePostSettingField] = useState<'tag' | 'location' | null>(null);
  const [isUploadingPost, setIsUploadingPost] = useState(false);
  const [isCheckingPostModeration, setIsCheckingPostModeration] = useState(false);
  const [postModerationProgress, setPostModerationProgress] = useState(0);
  const postPublishInFlightRef = useRef(false);
  const postFileInputRef = useRef<HTMLInputElement | null>(null);

  // New States for Text and Dragging
  const [editorTexts, setEditorTexts] = useState<Array<{ id: number; text: string; x: number; y: number }>>([]);
  const [isTyping, setIsTyping] = useState(false);
  const [currentText, setCurrentText] = useState("");
  const [draggingId, setDraggingId] = useState<number | null>(null);

  // Automatic blob URL cleanup to guarantee zero memory leaks across Story/Reel/Post editors
  useEffect(() => {
    const url = editorPreviewUrl;
    return () => {
      safeRevokeObjectUrl(url);
    };
  }, [editorPreviewUrl]);

  useEffect(() => {
    const url = reelPreviewUrl;
    return () => {
      safeRevokeObjectUrl(url);
    };
  }, [reelPreviewUrl]);

  useEffect(() => {
    const url = postPreviewUrl;
    return () => {
      safeRevokeObjectUrl(url);
    };
  }, [postPreviewUrl]);

  // Enable audio on Create Reel video preview with mobile autoplay fallback
  const tryPlayReelPreviewWithAudio = useCallback(() => {
    const vid = reelVideoPreviewRef.current;
    if (!vid) return;
    vid.muted = false;
    vid.volume = 1;
    setIsPreviewMuted(false);
    const playPromise = vid.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise
        .then(() => {
          setNeedsTapToUnmute(false);
        })
        .catch(() => {
          // Mobile autoplay policy fallback: start muted and unmute on first tap anywhere
          if (!reelVideoPreviewRef.current) return;
          reelVideoPreviewRef.current.muted = true;
          setIsPreviewMuted(true);
          setNeedsTapToUnmute(true);
          reelVideoPreviewRef.current.play().catch(() => {});
        });
    }
  }, []);

  useEffect(() => {
    if (!isReelEditorOpen || !reelPreviewUrl) return;
    const rafId = window.requestAnimationFrame(() => {
      tryPlayReelPreviewWithAudio();
    });
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [isReelEditorOpen, reelPreviewUrl, tryPlayReelPreviewWithAudio]);

  const handleToggleReelPreviewMute = useCallback((e?: React.MouseEvent) => {
    e?.stopPropagation();
    const vid = reelVideoPreviewRef.current;
    setIsPreviewMuted((prev) => {
      const next = !prev;
      if (vid) {
        vid.muted = next;
        if (!next) {
          vid.volume = 1;
          vid.play().catch(() => {});
        }
      }
      if (!next) setNeedsTapToUnmute(false);
      return next;
    });
  }, []);

  const handleReelPreviewSurfaceTap = useCallback(() => {
    if (!needsTapToUnmute) return;
    const vid = reelVideoPreviewRef.current;
    if (!vid) return;
    vid.muted = false;
    vid.volume = 1;
    setIsPreviewMuted(false);
    setNeedsTapToUnmute(false);
    vid.play().catch(() => {});
  }, [needsTapToUnmute]);

  const moderationAbortRef = useRef<AbortController | null>(null);
  const isNavMountedRef = useRef(true);

  const isAnyCreateEditorOpen = isPostEditorOpen || isReelEditorOpen || isEditorOpen;
  const { rejectionToast, triggerRejectionToast, clearRejectionToast } =
    useModerationRejectionToast(isAnyCreateEditorOpen);

  const cancelActiveModeration = useCallback(() => {
    moderationAbortRef.current?.abort();
    moderationAbortRef.current = null;
    storyPublishInFlightRef.current = false;
    reelPublishInFlightRef.current = false;
    postPublishInFlightRef.current = false;
    clearRejectionToast();
    if (isNavMountedRef.current) {
      setIsPostMediaRejected(false);
      setIsReelMediaRejected(false);
      setIsStoryMediaRejected(false);
      setIsCheckingStoryModeration(false);
      setIsCheckingReelModeration(false);
      setIsCheckingPostModeration(false);
      setStoryModerationProgress(0);
      setReelModerationProgress(0);
      setPostModerationProgress(0);
    }
  }, [clearRejectionToast]);

  useEffect(() => {
    isNavMountedRef.current = true;
    return () => {
      isNavMountedRef.current = false;
      moderationAbortRef.current?.abort();
      moderationAbortRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!registerBackHandler) return;
    return registerBackHandler(() => {
      if (isPostEditorOpen) {
        cancelActiveModeration();
        setIsPostEditorOpen(false);
        setPostFile(null);
        setPostCaption("");
        setPostTagInput("");
        setPostLocationInput("");
        setActivePostSettingField(null);
        return true;
      }
      if (isReelEditorOpen) {
        cancelActiveModeration();
        setIsReelEditorOpen(false);
        setReelFile(null);
        setReelCaption("");
        return true;
      }
      if (isEditorOpen) {
        cancelActiveModeration();
        setIsEditorOpen(false);
        setEditorFile(null);
        setEditorPreviewUrl(null);
        return true;
      }
      if (isMediaStudioOpen) {
        setIsMediaStudioOpen(false);
        return true;
      }
      if (isCreateMenuOpen) {
        setIsCreateMenuOpen(false);
        return true;
      }
      return false;
    });
  }, [registerBackHandler, isPostEditorOpen, isReelEditorOpen, isEditorOpen, isMediaStudioOpen, isCreateMenuOpen, cancelActiveModeration]);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingId) return;
    setEditorTexts(prev => prev.map(txt => 
      txt.id === draggingId 
        ? { ...txt, x: txt.x + e.movementX, y: txt.y + e.movementY } 
        : txt
    ));
  };

  const handlePointerUp = () => {
    setDraggingId(null);
  };

  const openStoryWithFile = async (file: File): Promise<boolean> => {
    const validation = validateMediaFile(file, 'any');
    if (!validation.valid) {
      showToast(validation.error || 'ملف غير مدعوم', undefined, 'error');
      return false;
    }

    // Instant 0ms transition to Story Editor; strict moderation runs on final Publish
    storyTransformRef.current = { ...DEFAULT_STORY_TRANSFORM };
    setIsStoryMediaRejected(false);
    clearRejectionToast();
    setEditorFile(file);
    setEditorPreviewUrl(URL.createObjectURL(file));
    setEditorTexts([]);
    setCurrentText("");
    setIsTyping(false);
    setDraggingId(null);
    setIsEditorOpen(true);
    setIsCreateMenuOpen(false);
    setIsMediaStudioOpen(false);
    return true;
  };

  const handleReplaceStoryMedia = (file: File) => {
    const validation = validateMediaFile(file, 'any');
    if (!validation.valid) {
      showToast(validation.error || 'ملف غير مدعوم', undefined, 'error');
      return;
    }
    storyTransformRef.current = { ...DEFAULT_STORY_TRANSFORM };
    setEditorFile(file);
    setEditorPreviewUrl(URL.createObjectURL(file));
    setIsStoryMediaRejected(false);
    clearRejectionToast();
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await openStoryWithFile(file);
  };

  const resolveActiveUserId = (): string => {
    if (currentUser?.id) return String(currentUser.id);
    try {
      const directId =
        localStorage.getItem('eva_current_user_id') ||
        localStorage.getItem('eva_device_user_id');
      if (directId) return String(directId);
      const rawSession =
        localStorage.getItem('eva_user_session') ||
        localStorage.getItem('eva_persistent_user_session') ||
        localStorage.getItem('eva_session_user');
      if (rawSession) {
        const parsed = JSON.parse(rawSession);
        if (parsed?.id) return String(parsed.id);
      }
    } catch {}
    return 'eva_user';
  };

  const ensureUserInSupabase = async (client: any, userId: string) => {
    const activeUsername = currentUser?.username || 'عضو EVA';
    const activeHandle = currentUser?.handle || `@${activeUsername.replace(/\s+/g, '')}`;
    const activeAvatar = (currentUser as any)?.avatar_url || currentUser?.avatar || '';
    const activeEmail = currentUser?.email || `${userId}@eva.social`;
    try {
      await client.from('eva_users').upsert(
        {
          id: userId,
          username: activeUsername,
          handle: activeHandle,
          email: activeEmail,
          avatar: activeAvatar,
          avatar_url: activeAvatar,
          role: currentUser?.role || 'user',
          status: 'active',
        },
        { onConflict: 'id' }
      );
    } catch {}
  };

  const handleFinalStoryUpload = async (payload: StoryEditorPublishPayload) => {
    const userId = resolveActiveUserId();
    const fileToUpload = payload?.file || editorFile;
    if (
      !fileToUpload ||
      !userId ||
      isUploadingStory ||
      isCheckingStoryModeration ||
      storyPublishInFlightRef.current
    ) {
      return;
    }

    storyPublishInFlightRef.current = true;
    const resolvedFilterCss =
      payload?.filterCss && payload.filterCss.trim() ? payload.filterCss.trim() : 'none';
    const storyOverlays = Array.isArray(payload?.overlays) ? payload.overlays : [];
    const legacyOverlays = toLegacyStoryOverlays(storyOverlays);
    const overlayTextForModeration = collectOverlayTextsForModeration(storyOverlays);

    let preCompositedFile: File = fileToUpload;
    let isRenderedWysiwyg = false;
    let storyModStatus: ModerationStatus = 'approved';
    let storyModReason: string | undefined;

    if (fileToUpload.type.startsWith('image/') || fileToUpload.type.startsWith('video/')) {
      moderationAbortRef.current?.abort();
      const controller = new AbortController();
      moderationAbortRef.current = controller;
      setStoryModerationProgress(0);
      setIsCheckingStoryModeration(true);
      try {
        if (fileToUpload.type.startsWith('image/')) {
          try {
            // Render user's pan/zoom/rotation transform only; keep overlays & CSS filter crisp and interactive
            preCompositedFile = await renderComposedStoryFrame({
              imageSource: fileToUpload,
              transform: payload?.transform || { ...DEFAULT_STORY_TRANSFORM },
              viewportWidth: payload?.viewportWidth || window.innerWidth || 390,
              viewportHeight: payload?.viewportHeight || window.innerHeight || 844,
              texts: [],
            });
            isRenderedWysiwyg = true;
          } catch (renderErr) {
            console.warn('WYSIWYG story frame export fallback:', renderErr);
            preCompositedFile = fileToUpload;
          }
        }

        if (controller.signal.aborted || !isNavMountedRef.current) {
          return;
        }

        // Unified pre-upload AI visual moderation for Story media
        const visualMod = await moderateMediaBeforeUpload(preCompositedFile, 'story', {
          signal: controller.signal,
          onProgress: (pct) => {
            if (isNavMountedRef.current && !controller.signal.aborted) {
              setStoryModerationProgress(pct);
            }
          },
        });

        if (controller.signal.aborted || !isNavMountedRef.current || visualMod.aborted) {
          return;
        }

        if (visualMod.decision === 'reject') {
          setIsCheckingStoryModeration(false);
          setStoryModerationProgress(0);
          storyPublishInFlightRef.current = false;
          setIsStoryMediaRejected(true);
          triggerRejectionToast(visualMod.reason_ar || MODERATION_FAIL_CLOSED_REASON);
          return;
        }
        storyModStatus = visualMod.decision === 'review' ? 'pending_review' : 'approved';
        storyModReason = visualMod.decision === 'review' ? visualMod.reason_ar : undefined;
      } catch (modErr) {
        if (controller.signal.aborted || !isNavMountedRef.current) {
          return;
        }
        console.error('Story moderation check error:', modErr);
        setIsCheckingStoryModeration(false);
        setStoryModerationProgress(0);
        storyPublishInFlightRef.current = false;
        setIsStoryMediaRejected(true);
        triggerRejectionToast(MODERATION_FAIL_CLOSED_REASON);
        return;
      } finally {
        if (moderationAbortRef.current === controller) {
          moderationAbortRef.current = null;
        }
      }
      if (!isNavMountedRef.current) return;
      setIsCheckingStoryModeration(false);
      setStoryModerationProgress(0);
    }

    setIsUploadingStory(true);

    const nowIso = new Date().toISOString();
    const tempStoryId = `optimistic_story_${Date.now()}`;
    const isVideoOptimistic = fileToUpload.type.startsWith('video/');
    const createdTempPreviewBlob = Boolean(isRenderedWysiwyg || !editorPreviewUrl);
    const tempPreviewUrl = isRenderedWysiwyg
      ? URL.createObjectURL(preCompositedFile)
      : editorPreviewUrl || URL.createObjectURL(fileToUpload);
    const activeUsername = currentUser?.username || 'قصتك';
    const activeAvatar = sanitizeAvatarUrl((currentUser as any)?.avatar_url || currentUser?.avatar || '');

    cacheStoryEditsLocally([tempStoryId, tempPreviewUrl], resolvedFilterCss, storyOverlays);

    // 1. INSTANT OPTIMISTIC UI: Show colored story ring immediately before upload/DB finishes
    setHasActiveStory(true);
    addOptimisticStory({
      id: tempStoryId,
      user_id: userId,
      authorId: userId,
      user_name: activeUsername,
      user_avatar: activeAvatar,
      author: currentUser,
      mediaUrl: tempPreviewUrl,
      media_url: tempPreviewUrl,
      media_type: isVideoOptimistic ? 'video' : 'image',
      is_video: isVideoOptimistic,
      filter_css: resolvedFilterCss,
      filterCss: resolvedFilterCss,
      overlays: legacyOverlays,
      created_at: nowIso,
      createdAt: nowIso,
    });

    setIsEditorOpen(false);
    setEditorFile(null);
    setEditorPreviewUrl(null);
    setEditorTexts([]);
    setCurrentText('');
    setIsTyping(false);
    setDraggingId(null);
    storyTransformRef.current = { ...DEFAULT_STORY_TRANSFORM };

    (async () => {
      let handedOffToAddStory = false;
      try {
        let finalFile: File = preCompositedFile;

        const isVideo = finalFile.type.startsWith('video/');
        if (!isVideo && !isRenderedWysiwyg && finalFile.type.startsWith('image/')) {
          finalFile = await compressImage(finalFile);
        }

        let uploadedUrl = '';
        const client = getSupabaseClient() || supabase;

        // 1. Primary: Upload directly to Supabase Storage 'stories' bucket
        if (client) {
          try {
            const ext = (finalFile.name?.split('.').pop() || (isVideo ? 'mp4' : 'webp')).toLowerCase();
            const safeExt = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'mp4', 'webm', 'mov'].includes(ext)
              ? ext
              : isVideo
              ? 'mp4'
              : 'webp';
            const filePath = `${userId}/story_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${safeExt}`;
            const { error: storageError } = await client.storage
              .from('stories')
              .upload(filePath, finalFile, {
                cacheControl: '3600',
                upsert: true,
                contentType: finalFile.type || (isVideo ? 'video/mp4' : 'image/jpeg'),
              });

            if (!storageError) {
              const { data: publicUrlData } = client.storage.from('stories').getPublicUrl(filePath);
              if (publicUrlData?.publicUrl) {
                uploadedUrl = publicUrlData.publicUrl;
              }
            }
          } catch {}
        }

        // 2. Fallback: Upload to Cloudinary
        if (!uploadedUrl) {
          uploadedUrl = isVideo
            ? await uploadVideoToCloudinary(finalFile)
            : await uploadImageToCloudinary(finalFile);
        }

        if (!uploadedUrl) {
          throw new Error('لم يتم إرجاع رابط من خدمة الرفع');
        }

        cacheStoryEditsLocally([uploadedUrl], resolvedFilterCss, storyOverlays);

        if (client) {
          await ensureUserInSupabase(client, userId);
        }

        handedOffToAddStory = true;
        await addStory(uploadedUrl, undefined, legacyOverlays, tempStoryId, resolvedFilterCss, {
          status: storyModStatus,
          reason: storyModReason,
        });

        if (showToast) {
          if (storyModStatus === 'pending_review') {
            showToast('تم حفظ القصة قيد المراجعة ولن تظهر للعامة حتى الموافقة', undefined, 'info');
          } else {
            showToast('تم نشر القصة بنجاح', undefined, 'success');
          }
        }
      } catch (err: any) {
        console.error('Background Story Upload Error:', err);
        if (!handedOffToAddStory) {
          rollbackOptimisticStory(tempStoryId, err?.message);
        }
      } finally {
        setIsUploadingStory(false);
        storyPublishInFlightRef.current = false;
        if (fileInputRef.current) fileInputRef.current.value = '';
        if (createdTempPreviewBlob && tempPreviewUrl.startsWith('blob:')) {
          window.setTimeout(() => {
            try {
              URL.revokeObjectURL(tempPreviewUrl);
            } catch {}
          }, 1500);
        }
      }
    })();
  };

  const openReelWithFile = async (file: File): Promise<boolean> => {
    const validation = validateMediaFile(file, 'video');
    if (!validation.valid) {
      showToast(validation.error || 'يرجى اختيار مقطع فيديو لـ Bishot.', undefined, 'warning');
      return false;
    }

    // Instant 0ms transition to Reel Editor; strict moderation runs on final Publish
    setIsReelMediaRejected(false);
    clearRejectionToast();
    setReelFile(file);
    setReelPreviewUrl(URL.createObjectURL(file));
    setIsPreviewMuted(false);
    setNeedsTapToUnmute(false);
    setIsReelEditorOpen(true);
    setIsCreateMenuOpen(false);
    setIsMediaStudioOpen(false);
    return true;
  };

  const handleReelSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await openReelWithFile(file);
  };

  const handleReplaceReelMedia = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const validation = validateMediaFile(file, 'video');
    if (!validation.valid) {
      showToast(validation.error || 'يرجى اختيار مقطع فيديو لـ Bishot.', undefined, 'warning');
      return;
    }
    setReelFile(file);
    setReelPreviewUrl(URL.createObjectURL(file));
    setIsPreviewMuted(false);
    setNeedsTapToUnmute(false);
    setIsReelMediaRejected(false);
    clearRejectionToast();
  };

  const handleFinalReelUpload = async () => {
    const activeId = resolveActiveUserId();
    if (
      !reelFile ||
      !activeId ||
      isUploadingReel ||
      isCheckingReelModeration ||
      reelPublishInFlightRef.current
    ) {
      return;
    }

    reelPublishInFlightRef.current = true;
    const fileToUpload = reelFile;
    const cleanCaption = sanitizeTextInput(reelCaption || '', TEXT_LIMITS.post);

    // UNIFIED PRE-UPLOAD AI VISUAL MODERATION GATE FOR REELS
    moderationAbortRef.current?.abort();
    const controller = new AbortController();
    moderationAbortRef.current = controller;
    setReelModerationProgress(0);
    setIsCheckingReelModeration(true);
    let reelModStatus: ModerationStatus = 'approved';
    let reelModReason: string | undefined;
    try {
      const visualMod = await moderateMediaBeforeUpload(fileToUpload, 'reel', {
        signal: controller.signal,
        onProgress: (pct) => {
          if (isNavMountedRef.current && !controller.signal.aborted) {
            setReelModerationProgress(pct);
          }
        },
      });

      if (controller.signal.aborted || !isNavMountedRef.current || visualMod.aborted) {
        return;
      }

      if (visualMod.decision === 'reject') {
        setIsCheckingReelModeration(false);
        setReelModerationProgress(0);
        reelPublishInFlightRef.current = false;
        setIsReelMediaRejected(true);
        triggerRejectionToast(visualMod.reason_ar || MODERATION_FAIL_CLOSED_REASON);
        return;
      }
      if (visualMod.decision === 'review') {
        reelModStatus = 'pending_review';
        reelModReason = visualMod.reason_ar || 'تم تحويل المقطع للمراجعة الإدارية.';
      }
    } catch (modErr) {
      if (controller.signal.aborted || !isNavMountedRef.current) {
        return;
      }
      console.error('Reel moderation check error:', modErr);
      setIsCheckingReelModeration(false);
      setReelModerationProgress(0);
      reelPublishInFlightRef.current = false;
      setIsReelMediaRejected(true);
      triggerRejectionToast(MODERATION_FAIL_CLOSED_REASON);
      return;
    } finally {
      if (moderationAbortRef.current === controller) {
        moderationAbortRef.current = null;
      }
    }
    if (!isNavMountedRef.current) return;
    setIsCheckingReelModeration(false);
    setReelModerationProgress(0);

    // 1. Trigger global background upload state & navigate to Home IMMEDIATELY
    startUpload('reel');
    setIsReelEditorOpen(false);
    setReelFile(null);
    setReelPreviewUrl(null);
    setReelCaption('');
    setIsPreviewMuted(false);
    setNeedsTapToUnmute(false);
    if (reelFileInputRef.current) reelFileInputRef.current.value = '';
    setActiveTab('feed');

    setIsUploadingReel(true);
    try {
      updateProgress(40);
      const uploadedUrl = await uploadVideoToCloudinary(fileToUpload);
      if (!uploadedUrl) {
        throw new Error('لم يتم إرجاع رابط من كلاوديناري.');
      }

      updateProgress(80);
      const client = getSupabaseClient() || supabase;
      const activeUsername = currentUser?.username || 'مستخدم EVA';
      const activeAvatar = (currentUser as any)?.avatar_url || currentUser?.avatar || '';
      const newReelUuid = crypto.randomUUID();
      const nowIso = new Date().toISOString();

      if (client) {
        const insertPayload: Record<string, any> = {
          id: newReelUuid,
          user_id: activeId,
          user_name: activeUsername,
          user_avatar: activeAvatar,
          video_url: uploadedUrl,
          caption: cleanCaption,
          likes_count: 0,
          comments_count: 0,
          views_count: 1,
          audio_name: `صوت أصلي - ${activeUsername} 🎵`,
          music_title: `صوت أصلي - ${activeUsername} 🎵`,
          created_at: nowIso,
          moderation_status: reelModStatus,
          moderation_reason: reelModReason || null,
        };

        let { error: dbError } = await client.from('eva_reels').insert([insertPayload]);
        if (dbError && (dbError.code === 'PGRST204' || dbError.code === '42703' || dbError.message?.includes('moderation_'))) {
          delete insertPayload.moderation_status;
          delete insertPayload.moderation_reason;
          const retryNoMod = await client.from('eva_reels').insert([insertPayload]);
          dbError = retryNoMod.error;
        }
        if (dbError) {
          const { error: retryErr } = await client.from('eva_reels').insert([
            {
              id: newReelUuid,
              user_id: activeId,
              video_url: uploadedUrl,
              caption: cleanCaption,
            },
          ]);
          if (retryErr) throw retryErr;
        }
      }

      const publishedReel: any = {
        id: newReelUuid,
        authorId: activeId,
        author: currentUser || {
          id: activeId,
          username: activeUsername,
          name: activeUsername,
          avatar: activeAvatar,
          level: 1,
          xp: 0,
        },
        videoUrl: uploadedUrl,
        caption: cleanCaption,
        musicTitle: `صوت أصلي - ${activeUsername} 🎵`,
        likesCount: 0,
        commentsCount: 0,
        sharesCount: 0,
        isLikedByMe: false,
        createdAt: nowIso,
        comments: [],
        moderationStatus: reelModStatus,
        moderation_status: reelModStatus,
        moderationReason: reelModReason,
        moderation_reason: reelModReason,
      };

      const reelItemPayload = {
        id: newReelUuid,
        user_id: activeId,
        author_id: activeId,
        username: activeUsername,
        user_avatar: activeAvatar,
        user: {
          id: activeId,
          username: activeUsername,
          avatar_url: activeAvatar,
          avatar: activeAvatar,
        },
        video_url: uploadedUrl,
        caption: cleanCaption,
        likes_count: 0,
        comments_count: 0,
        views_count: 1,
        created_at: nowIso,
        moderation_status: reelModStatus,
        moderation_reason: reelModReason || null,
      };

      try {
        savePermanentReel(publishedReel);
        setReels((prev) => [publishedReel, ...prev.filter((r) => r.id !== publishedReel.id)]);
        setSelectedReelId(newReelUuid);
        const currentCached = JSON.parse(localStorage.getItem('eva_persisted_reels') || '[]');
        const nextCached = [
          reelItemPayload,
          ...(Array.isArray(currentCached) ? currentCached.filter((r: any) => r.id !== newReelUuid) : []),
        ];
        localStorage.setItem('eva_persisted_reels', JSON.stringify(nextCached));
        localStorage.setItem('eva_cached_reels', JSON.stringify(nextCached));
      } catch {}

      window.dispatchEvent(
        new CustomEvent('eva_reel_created', {
          detail: reelItemPayload,
        })
      );
      finishUpload();
      if (reelModStatus === 'pending_review') {
        showToast('تم حفظ Bishot قيد المراجعة ولن يظهر للعامة حتى الموافقة', undefined, 'info');
      } else {
        showToast('تم نشر Bishot بنجاح', undefined, 'success');
      }
    } catch (err: any) {
      console.error('Reel Upload Error:', err);
      cancelUpload();
      showToast('فشل نشر Bishot: ' + (err?.message || 'حدث خطأ'), undefined, 'error');
    } finally {
      setIsUploadingReel(false);
      reelPublishInFlightRef.current = false;
    }
  };

  const openPostWithFile = async (file: File): Promise<boolean> => {
    const validation = validateMediaFile(file, 'any');
    if (!validation.valid) {
      showToast(validation.error || 'ملف غير مدعوم', undefined, 'error');
      return false;
    }

    // Instant 0ms transition to Post Editor; strict moderation runs on final Publish
    setIsPostMediaRejected(false);
    clearRejectionToast();
    setPostFile(file);
    setPostPreviewUrl(URL.createObjectURL(file));
    setIsPostEditorOpen(true);
    setIsCreateMenuOpen(false);
    setIsMediaStudioOpen(false);
    return true;
  };

  const handlePostSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await openPostWithFile(file);
  };

  const handleReplacePostMedia = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const validation = validateMediaFile(file, 'image');
    if (!validation.valid) {
      showToast(validation.error || 'ملف غير مدعوم', undefined, 'error');
      return;
    }
    setPostFile(file);
    setPostPreviewUrl(URL.createObjectURL(file));
    setIsPostMediaRejected(false);
    clearRejectionToast();
  };

  const handleMediaStudioNext = async (file: File, studioMode: MediaStudioMode) => {
    if (studioMode === 'reel') {
      await openReelWithFile(file);
      return;
    }
    if (studioMode === 'story') {
      await openStoryWithFile(file);
      return;
    }
    await openPostWithFile(file);
  };

  const handleFinalPostUpload = async () => {
    const activeId = resolveActiveUserId();
    if (
      !postFile ||
      !activeId ||
      isUploadingPost ||
      isCheckingPostModeration ||
      postPublishInFlightRef.current
    ) {
      return;
    }

    postPublishInFlightRef.current = true;
    const fileToUpload = postFile;
    const cleanCaption = sanitizeTextInput(postCaption || '', TEXT_LIMITS.post);

    let postModStatus: ModerationStatus = 'approved';
    let postModReason: string | undefined;

    if (fileToUpload.type.startsWith('image/') || fileToUpload.type.startsWith('video/')) {
      moderationAbortRef.current?.abort();
      const controller = new AbortController();
      moderationAbortRef.current = controller;
      setPostModerationProgress(0);
      setIsCheckingPostModeration(true);
      try {
        const visualMod = await moderateMediaBeforeUpload(fileToUpload, 'post', {
          signal: controller.signal,
          onProgress: (pct) => {
            if (isNavMountedRef.current && !controller.signal.aborted) {
              setPostModerationProgress(pct);
            }
          },
        });

        if (controller.signal.aborted || !isNavMountedRef.current || visualMod.aborted) {
          return;
        }

        if (visualMod.decision === 'reject') {
          setIsCheckingPostModeration(false);
          setPostModerationProgress(0);
          postPublishInFlightRef.current = false;
          setIsPostMediaRejected(true);
          triggerRejectionToast(visualMod.reason_ar || MODERATION_FAIL_CLOSED_REASON);
          return;
        }
        if (visualMod.decision === 'review') {
          postModStatus = 'pending_review';
          postModReason = visualMod.reason_ar || 'تم تحويل المنشور للمراجعة الإدارية.';
        }
      } catch (modErr) {
        if (controller.signal.aborted || !isNavMountedRef.current) {
          return;
        }
        console.error('Post moderation check error:', modErr);
        setIsCheckingPostModeration(false);
        setPostModerationProgress(0);
        postPublishInFlightRef.current = false;
        setIsPostMediaRejected(true);
        triggerRejectionToast(MODERATION_FAIL_CLOSED_REASON);
        return;
      } finally {
        if (moderationAbortRef.current === controller) {
          moderationAbortRef.current = null;
        }
      }
      if (!isNavMountedRef.current) return;
      setIsCheckingPostModeration(false);
      setPostModerationProgress(0);
    }

    // 1. Trigger global background upload state & navigate to Home IMMEDIATELY
    startUpload('post');
    setIsPostEditorOpen(false);
    setPostFile(null);
    setPostPreviewUrl(null);
    setPostCaption('');
    setPostTagInput('');
    setPostLocationInput('');
    setActivePostSettingField(null);
    if (postFileInputRef.current) postFileInputRef.current.value = '';
    setActiveTab('feed');

    setIsUploadingPost(true);
    try {
      updateProgress(40);
      const isVideo = fileToUpload.type.startsWith('video/');
      const type: 'image' | 'video' = isVideo ? 'video' : 'image';
      const uploadedUrl = isVideo
        ? await uploadVideoToCloudinary(fileToUpload)
        : await uploadImageToCloudinary(fileToUpload);

      if (!uploadedUrl) {
        throw new Error('لم يتم إرجاع رابط من كلاوديناري.');
      }

      updateProgress(80);
      const nowIso = new Date().toISOString();
      const newPostId = `post_${Date.now()}`;
      const activeUsername = currentUser?.username || 'عضو EVA';
      const activeAvatar = (currentUser as any)?.avatar_url || currentUser?.avatar || '';

      const client = getSupabaseClient() || supabase;
      let persistedRow: Record<string, any> | null = null;
      if (client) {
        await ensureUserInSupabase(client, activeId);

        const persistRes = await persistPostToSupabase(client, {
          id: newPostId,
          authorId: activeId,
          authorName: activeUsername,
          authorHandle: currentUser?.handle || `@${activeUsername.replace(/\s+/g, '_')}`,
          authorAvatar: activeAvatar || null,
          authorLevel: currentUser?.level || 1,
          authorRole: currentUser?.role || 'user',
          content: cleanCaption,
          mediaUrl: uploadedUrl || null,
          mediaType: uploadedUrl ? type : 'none',
          category: 'general',
          tags: ['EVA_Post'],
          createdAt: nowIso,
          moderationStatus: postModStatus,
          moderationReason: postModReason || null,
          isReel: false,
        });

        if (!persistRes.ok || !persistRes.data) {
          throw new Error(persistRes.errorMessage || 'تعذر حفظ المنشور في قاعدة البيانات');
        }
        persistedRow = persistRes.data;
      }

      const confirmedId = String(persistedRow?.id || newPostId);
      const confirmedCreatedAt = String(persistedRow?.created_at || nowIso);
      const confirmedMediaUrl = String(persistedRow?.media_url ?? uploadedUrl ?? '');
      const confirmedModStatus = (persistedRow?.moderation_status || postModStatus) as ModerationStatus;

      const createdPostForFeed: any = {
        id: confirmedId,
        authorId: activeId,
        author_id: activeId,
        user_id: activeId,
        username: activeUsername,
        user_avatar: activeAvatar,
        author: currentUser || {
          id: activeId,
          username: activeUsername,
          handle: `@${activeUsername.replace(/\s+/g, '')}`,
          avatar: activeAvatar,
          avatar_url: activeAvatar,
          level: 1,
          xp: 0,
        },
        user: {
          id: activeId,
          username: activeUsername,
          avatar_url: activeAvatar,
          avatar: activeAvatar,
        },
        content: String(persistedRow?.content ?? cleanCaption),
        mediaUrl: confirmedMediaUrl || undefined,
        media_url: confirmedMediaUrl || null,
        image_url: type === 'image' ? confirmedMediaUrl : null,
        mediaType: confirmedMediaUrl ? type : 'none',
        media_type: confirmedMediaUrl ? type : 'none',
        category: 'general',
        likesCount: Number(persistedRow?.likes_count ?? 0),
        likes_count: Number(persistedRow?.likes_count ?? 0),
        commentsCount: Number(persistedRow?.comments_count ?? 0),
        comments_count: Number(persistedRow?.comments_count ?? 0),
        sharesCount: Number(persistedRow?.shares_count ?? 0),
        viewsCount: Number(persistedRow?.views_count ?? 1),
        status: 'published',
        createdAt: confirmedCreatedAt,
        created_at: confirmedCreatedAt,
        tags: ['EVA_Post'],
        isLikedByMe: false,
        isBookmarked: false,
        moderationStatus: confirmedModStatus,
        moderation_status: confirmedModStatus,
        moderationReason: persistedRow?.moderation_reason ?? postModReason,
        moderation_reason: persistedRow?.moderation_reason ?? postModReason,
        is_reel: Boolean(persistedRow?.is_reel ?? false),
      };

      try {
        setPosts((prev) => [createdPostForFeed, ...prev.filter((p) => String(p.id) !== confirmedId)]);
        const cached = JSON.parse(localStorage.getItem('eva_persisted_posts') || '[]');
        const nextCached = [
          createdPostForFeed,
          ...(Array.isArray(cached) ? cached.filter((p: any) => String(p.id) !== confirmedId) : []),
        ];
        localStorage.setItem('eva_persisted_posts', JSON.stringify(nextCached));
        localStorage.setItem('eva_cached_posts', JSON.stringify(nextCached));
      } catch {}

      window.dispatchEvent(new CustomEvent('eva_post_created', { detail: createdPostForFeed }));
      finishUpload();
      showToast('تم نشر المنشور بنجاح', undefined, 'success');
    } catch (err: any) {
      console.error('Post Upload Error:', err);
      cancelUpload();
      showToast('فشل نشر المنشور: ' + (err?.message || 'حدث خطأ'), undefined, 'error');
    } finally {
      setIsUploadingPost(false);
      postPublishInFlightRef.current = false;
    }
  };

  // Completely hide BottomNav when any comments window is open
  if (isAnyCommentsOpen) {
    return null;
  }

  // Hide BottomNav inside active chat room
  if (Boolean(activeTab === 'chat' && activeChatId)) {
    return null;
  }

  const isReelsMode = activeTab === 'reels';

  // Unread messages count for current user (strictly excluding system notification records)
  const unreadChatCount = currentUser ? chatMessages.filter(
    (m) => {
      if (!m) return false;
      const text = m.text || '';
      const isNotif = text.includes('"isNotification":true') || text.includes('"isNotification": true');
      const myId = String(currentUser.id);
      return (
        !isNotif &&
        !m.isRead &&
        String(m.receiverId || '') === myId &&
        String(m.senderId || '') !== myId
      );
    }
  ).length : 0;

  return (
    <>
      <input
        type="file"
        accept="image/*,video/*"
        className="hidden"
        ref={fileInputRef}
        onChange={handleFileSelect}
      />

      <input
        type="file"
        accept="video/*"
        className="hidden"
        ref={reelFileInputRef}
        onChange={handleReelSelect}
      />

      <input
        type="file"
        accept="image/*,video/*"
        className="hidden"
        ref={postFileInputRef}
        onChange={handlePostSelect}
      />

      {/* Dedicated Replacement File Inputs for Moderation Rejection One-Tap Replace */}
      <input
        type="file"
        accept="image/*"
        className="hidden"
        ref={replacePostMediaInputRef}
        onChange={handleReplacePostMedia}
      />
      <input
        type="file"
        accept="video/*"
        className="hidden"
        ref={replaceReelMediaInputRef}
        onChange={handleReplaceReelMedia}
      />

      <nav
        aria-label="التنقل السفلي"
        className={`fixed bottom-0 inset-x-0 z-[42] pb-[env(safe-area-inset-bottom,0px)] border-t transition-all duration-300 gpu-layer ${
          isReelsMode
            ? 'bg-transparent bg-gradient-to-t from-black/45 to-transparent backdrop-blur-none border-white/[0.06] pointer-events-auto'
            : 'bg-white/92 dark:bg-[#000000]/92 backdrop-blur-xl border-zinc-200/80 dark:border-white/[0.06]'
        }`}
      >
        <div className="max-w-md mx-auto h-[52px] px-3 flex items-center justify-around relative">
          {/* 1. Home (الرئيسية) */}
          <button
            type="button"
            onClick={() => {
              if (activeTab === 'feed') {
                window.dispatchEvent(new CustomEvent('bisho_home_scroll_top'));
                const feedEl = document.getElementById('eva-feed-scroll-container');
                if (feedEl && feedEl.scrollTop > 0) {
                  feedEl.scrollTo({ top: 0, behavior: 'smooth' });
                }
              } else {
                setActiveTab('feed');
              }
            }}
            className="min-w-[44px] min-h-[44px] px-2 rounded-xl relative group active:scale-[0.97] transition-transform duration-150 ease-out flex flex-col items-center justify-center cursor-pointer"
            title="الرئيسية"
            aria-label="الرئيسية"
            aria-current={activeTab === 'feed' ? 'page' : undefined}
          >
            <Home
              strokeWidth={1.9}
              className={`w-[21px] h-[21px] transition-all duration-300 ${
                activeTab === 'feed'
                  ? 'text-[#9333EA] dark:text-[#E879F9] drop-shadow-[0_0_8px_rgba(192,38,211,0.35)] dark:drop-shadow-[0_0_8px_rgba(232,121,249,0.55)]'
                  : isReelsMode
                  ? 'text-white/75 drop-shadow-[0_1px_4px_rgba(0,0,0,0.7)] group-hover:text-white'
                  : 'text-zinc-500 group-hover:text-[#09090B] dark:group-hover:text-zinc-300'
              }`}
            />
            <span
              aria-hidden="true"
              className={`w-1 h-1 rounded-full mt-0.5 transition-all duration-200 ${
                activeTab === 'feed'
                  ? 'bg-gradient-to-r from-[#7C3AED] to-[#F472B6] shadow-[0_0_6px_rgba(232,121,249,0.85)] opacity-100 scale-100'
                  : 'opacity-0 scale-0'
              }`}
            />
          </button>

          {/* 2. Bishot */}
          <button
            type="button"
            onClick={() => setActiveTab('reels')}
            className="min-w-[44px] min-h-[44px] px-2 rounded-xl relative group active:scale-90 transition-transform duration-150 flex flex-col items-center justify-center cursor-pointer"
            title="Bishot"
            aria-label="Bishot"
            aria-current={activeTab === 'reels' ? 'page' : undefined}
          >
            <BishotIcon
              active={activeTab === 'reels'}
              strokeWidth={1.9}
              className={`w-[22px] h-[22px] transition-all duration-300 ${
                activeTab === 'reels'
                  ? 'text-[#F0ABFC]'
                  : isReelsMode
                  ? 'text-white/75 drop-shadow-[0_1px_4px_rgba(0,0,0,0.7)] group-hover:text-white'
                  : 'text-zinc-500 group-hover:text-[#09090B] dark:group-hover:text-zinc-300'
              }`}
            />
            <span
              aria-hidden="true"
              className={`w-1 h-1 rounded-full mt-0.5 transition-all duration-200 ${
                activeTab === 'reels'
                  ? 'bg-gradient-to-r from-[#7C3AED] to-[#F472B6] shadow-[0_0_6px_rgba(232,121,249,0.85)] opacity-100 scale-100'
                  : 'opacity-0 scale-0'
              }`}
            />
          </button>

          {/* 3. Signature вιѕнσ Center Create Button (+) */}
          <div className="shrink-0 px-1 flex items-center justify-center">
            <button
              type="button"
              onClick={() => {
                if (!requireAuth('سجّل دخولك لنشر منشور أو Bishot أو قصة جديدة')) return;
                setMediaStudioInitialMode('post');
                setIsMediaStudioOpen(true);
              }}
              className="w-[38px] h-[34px] rounded-[12px] bg-gradient-to-tr from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white shadow-[0_4px_14px_rgba(192,38,211,0.35)] dark:shadow-[0_0_16px_rgba(192,38,211,0.4)] border border-white/20 dark:border-white/15 flex items-center justify-center active:scale-90 transition-transform duration-150 cursor-pointer"
              title="إنشاء Bishot أو قصة أو منشور"
              aria-label="إنشاء جديد"
            >
              <Plus className="w-5 h-5 text-white stroke-[2.4]" />
            </button>
          </div>

          {/* 4. Chat (الدردشة) */}
          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            className="min-w-[44px] min-h-[44px] px-2 rounded-xl relative group active:scale-90 transition-transform duration-150 flex flex-col items-center justify-center cursor-pointer"
            title="الدردشة والمحادثات"
            aria-label="الدردشة والمحادثات"
            aria-current={activeTab === 'chat' ? 'page' : undefined}
          >
            <MessageSquare
              strokeWidth={1.9}
              className={`w-[21px] h-[21px] transition-all duration-300 ${
                activeTab === 'chat'
                  ? 'text-[#9333EA] dark:text-[#E879F9] drop-shadow-[0_0_8px_rgba(192,38,211,0.35)] dark:drop-shadow-[0_0_8px_rgba(232,121,249,0.55)]'
                  : isReelsMode
                  ? 'text-white/75 drop-shadow-[0_1px_4px_rgba(0,0,0,0.7)] group-hover:text-white'
                  : 'text-zinc-500 group-hover:text-[#09090B] dark:group-hover:text-zinc-300'
              }`}
            />
            <span
              aria-hidden="true"
              className={`w-1 h-1 rounded-full mt-0.5 transition-all duration-200 ${
                activeTab === 'chat'
                  ? 'bg-gradient-to-r from-[#7C3AED] to-[#F472B6] shadow-[0_0_6px_rgba(232,121,249,0.85)] opacity-100 scale-100'
                  : 'opacity-0 scale-0'
              }`}
            />
            {currentUser && unreadChatCount > 0 && (
              <span
                className={`absolute top-1 end-1 min-w-[17px] h-[17px] px-1 rounded-full bg-[#FF3B30] text-white font-bold text-[10px] leading-none tabular-nums flex items-center justify-center ring-2 shadow-[0_0_8px_rgba(255,59,48,0.45)] ${
                  isReelsMode ? 'ring-[#050507]' : 'ring-white dark:ring-[#050507]'
                }`}
              >
                {unreadChatCount > 9 ? '9+' : unreadChatCount}
              </span>
            )}
          </button>

          {/* 5. Explore (الاكسبلور) */}
          <button
            type="button"
            onClick={() => setActiveTab('explore')}
            className="min-w-[44px] min-h-[44px] px-2 rounded-xl relative group active:scale-90 transition-transform duration-150 flex flex-col items-center justify-center cursor-pointer"
            title="الاكسبلور"
            aria-label="الاكسبلور"
            aria-current={activeTab === 'explore' ? 'page' : undefined}
          >
            <Flame
              strokeWidth={1.9}
              className={`w-[21px] h-[21px] transition-all duration-300 ${
                activeTab === 'explore'
                  ? 'text-[#9333EA] dark:text-[#E879F9] drop-shadow-[0_0_8px_rgba(192,38,211,0.35)] dark:drop-shadow-[0_0_8px_rgba(232,121,249,0.55)]'
                  : isReelsMode
                  ? 'text-white/75 drop-shadow-[0_1px_4px_rgba(0,0,0,0.7)] group-hover:text-white'
                  : 'text-zinc-500 group-hover:text-[#09090B] dark:group-hover:text-zinc-300'
              }`}
            />
            <span
              aria-hidden="true"
              className={`w-1 h-1 rounded-full mt-0.5 transition-all duration-200 ${
                activeTab === 'explore'
                  ? 'bg-gradient-to-r from-[#7C3AED] to-[#F472B6] shadow-[0_0_6px_rgba(232,121,249,0.85)] opacity-100 scale-100'
                  : 'opacity-0 scale-0'
              }`}
            />
          </button>
        </div>
      </nav>

      {/* вιѕнσ MEDIA STUDIO GALLERY PICKER */}
      <MediaStudioModal
        isOpen={isMediaStudioOpen}
        initialMode={mediaStudioInitialMode}
        clearSelectionTrigger={mediaStudioClearTrigger}
        onClose={() => setIsMediaStudioOpen(false)}
        onNext={handleMediaStudioNext}
      />

      {/* THE CREATE MENU OVERLAY */}
      {createPortal(
        <div className={`fixed inset-0 z-[90000] transition-opacity duration-[200ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${isCreateMenuOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}`}>
          
          {/* Ultra Light Backdrop */}
          <div 
            className="absolute inset-0 bg-black/35 backdrop-blur-sm transition-opacity duration-[200ms]"
            onClick={() => setIsCreateMenuOpen(false)}
          ></div>

          {/* Floating Container (GPU-only translate3d + opacity) */}
          <div className={`absolute bottom-0 left-0 w-full px-6 pb-8 pt-8 gpu-layer will-change-[transform,opacity] transition-[transform,opacity] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${isCreateMenuOpen ? 'translate-y-0 opacity-100' : 'translate-y-10 opacity-0'}`}>
            
            {/* Title */}
            <h3 className={`text-white text-center font-bold text-[18px] mb-8 drop-shadow-md transition-[transform,opacity] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] delay-[40ms] ${isCreateMenuOpen ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3'}`}>
              إنشاء جديد
            </h3>

            {/* Arc Layout Container — pure GPU transform positioning (zero layout thrashing) */}
            <div className="relative w-full h-44 flex flex-col items-center mt-4">
              
              {/* 3. Post Button (Bottom Left) - Sweeps left & up via transform */}
              <button
                onClick={() => { setIsCreateMenuOpen(false); setTimeout(() => postFileInputRef.current?.click(), 220); }}
                className={`absolute bottom-12 left-[12%] flex flex-col items-center gap-3 group will-change-[transform,opacity] transition-[transform,opacity] duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-105 
                  ${isCreateMenuOpen 
                    ? 'translate-x-0 translate-y-0 opacity-100 scale-100 delay-[70ms]' 
                    : 'translate-x-16 translate-y-8 opacity-0 scale-50'}`}
              >
                <div className="w-14 h-14 rounded-full bg-gray-900/85 backdrop-blur-sm flex items-center justify-center border border-white/20 shadow-xl group-hover:bg-gray-800">
                  <PhotoIcon className="w-6 h-6 text-white"/>
                </div>
                <span className="text-white text-sm font-medium drop-shadow-md">منشور</span>
              </button>

              {/* 2. Story Button (Top Center) - Sweeps straight up via transform */}
              <button
                onClick={() => { setIsCreateMenuOpen(false); setTimeout(() => storyFileInputRef.current?.click(), 220); }}
                className={`absolute -top-2 left-1/2 flex flex-col items-center gap-3 group will-change-[transform,opacity] transition-[transform,opacity] duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-105
                  ${isCreateMenuOpen 
                    ? '-translate-x-1/2 translate-y-0 opacity-100 scale-100 delay-[35ms]' 
                    : '-translate-x-1/2 translate-y-16 opacity-0 scale-50'}`}
              >
                <div className="w-20 h-20 rounded-full bg-gradient-to-tr from-cyan-400 via-blue-600 to-purple-600 p-[2px] shadow-[0_4px_25px_rgba(56,189,248,0.5)]">
                  <div className="w-full h-full bg-[#0B0D13]/92 backdrop-blur-md rounded-full flex items-center justify-center group-hover:bg-[#0B0D13] transition-colors">
                    <PlusIcon className="w-8 h-8 text-white"/>
                  </div>
                </div>
                <span className="text-white text-sm font-bold drop-shadow-md">قصة</span>
              </button>

              {/* 1. Reel Button (Bottom Right) - Sweeps right & up via transform */}
              <button
                onClick={() => { setIsCreateMenuOpen(false); setTimeout(() => reelFileInputRef.current?.click(), 220); }}
                className={`absolute bottom-12 right-[12%] flex flex-col items-center gap-3 group will-change-[transform,opacity] transition-[transform,opacity] duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-105
                  ${isCreateMenuOpen 
                    ? 'translate-x-0 translate-y-0 opacity-100 scale-100 delay-0' 
                    : '-translate-x-16 translate-y-8 opacity-0 scale-50'}`}
              >
                <div className="w-14 h-14 rounded-full bg-purple-600/90 backdrop-blur-sm flex items-center justify-center border border-purple-400/35 shadow-[0_4px_25px_rgba(147,51,234,0.5)] group-hover:bg-purple-500">
                  <BishotIcon active className="w-6 h-6 text-white" />
                </div>
                <span className="text-white text-sm font-medium drop-shadow-md">نشر Bishot</span>
              </button>

              {/* Transparent Close Button (Bottom Center) - Appears Last */}
              <button
                onClick={() => setIsCreateMenuOpen(false)}
                className={`absolute -bottom-2 left-1/2 -translate-x-1/2 flex items-center justify-center w-12 h-12 rounded-full border border-white/30 bg-black/40 backdrop-blur-md will-change-[transform,opacity] transition-[transform,opacity] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-black/55 hover:scale-105
                  ${isCreateMenuOpen ? 'opacity-100 scale-100 delay-[90ms]' : 'opacity-0 scale-50'}`}
              >
                <XMarkIcon className="w-6 h-6 text-white/90"/>
              </button>

            </div>
          </div>
        </div>,
        document.body
      )}

      {/* A. STORY EDITOR UI */}
      <StoryEditorOverlay
        isOpen={isEditorOpen}
        file={editorFile}
        previewUrl={editorPreviewUrl}
        currentUserAvatar={currentUser?.avatar_url || currentUser?.avatar}
        isUploading={isUploadingStory}
        isCheckingModeration={isCheckingStoryModeration}
        moderationProgress={storyModerationProgress}
        isMediaRejected={isStoryMediaRejected}
        onReplaceMedia={handleReplaceStoryMedia}
        onClose={() => {
          cancelActiveModeration();
          setIsEditorOpen(false);
          setEditorFile(null);
          setEditorPreviewUrl(null);
          setEditorTexts([]);
          setIsTyping(false);
          setDraggingId(null);
          storyTransformRef.current = { ...DEFAULT_STORY_TRANSFORM };
          if (fileInputRef.current) fileInputRef.current.value = '';
        }}
        onPublish={handleFinalStoryUpload}
      />

      {/* B. REEL EDITOR UI ("вιѕнσ" Color Harmonized + Enabled Preview Audio) */}
      {isReelEditorOpen &&
        createPortal(
          <div
            dir="rtl"
            onClick={handleReelPreviewSurfaceTap}
            className="fixed inset-0 z-[99999] bg-[#000000] overflow-hidden sm:rounded-[2.5rem]"
          >
            <video
              ref={reelVideoPreviewRef}
              src={reelPreviewUrl || undefined}
              autoPlay
              loop
              playsInline
              muted={isPreviewMuted}
              onLoadedData={tryPlayReelPreviewWithAudio}
              className="absolute inset-0 w-full h-full object-cover"
            />
            <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/65 to-transparent pointer-events-none z-10"></div>
            <div className="absolute inset-x-0 bottom-0 h-80 bg-gradient-to-t from-black/92 via-black/70 to-transparent pointer-events-none z-10"></div>

            {/* Centered "تغيير الفيديو" Overlay — STRICTLY ONLY ON MODERATION REJECTION */}
            {isReelMediaRejected && (
              <RejectedMediaOverlay
                isVideo
                onReplaceClick={() => replaceReelMediaInputRef.current?.click()}
                className="pb-24"
              />
            )}

            {/* Top Header: Right Back, Center Title, Left Sound Toggle */}
            <div className="absolute top-12 left-0 w-full px-5 z-30 flex justify-between items-center">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  cancelActiveModeration();
                  setIsReelEditorOpen(false);
                  setReelFile(null);
                  setReelCaption("");
                  setIsPreviewMuted(false);
                  setNeedsTapToUnmute(false);
                }}
                aria-label="رجوع"
                className="w-9 h-9 bg-black/40 backdrop-blur-md rounded-full flex items-center justify-center text-white border border-white/[0.12] hover:border-fuchsia-400/40 active:scale-90 transition-all shadow-lg cursor-pointer"
              >
                <ArrowRightIcon className="w-5 h-5" />
              </button>

              <h2 className="text-white font-bold text-lg drop-shadow-md">Bishot جديد</h2>

              <button
                type="button"
                onClick={handleToggleReelPreviewMute}
                aria-label={isPreviewMuted ? 'تشغيل صوت المعاينة' : 'كتم صوت المعاينة'}
                title={isPreviewMuted ? 'تشغيل الصوت' : 'كتم الصوت'}
                className="w-9 h-9 rounded-full bg-black/40 backdrop-blur-md border border-white/[0.12] text-white hover:border-fuchsia-400/40 flex items-center justify-center active:scale-90 transition-all shadow-lg cursor-pointer"
              >
                {isPreviewMuted ? (
                  <VolumeX className="w-[18px] h-[18px] text-white/80" />
                ) : (
                  <Volume2 className="w-[18px] h-[18px] text-[#F472B6]" />
                )}
              </button>
            </div>

            {/* Left-Side Floating Tools (Exact Original Position, Frosted вιѕнσ Circles) */}
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute top-40 left-4 z-30 flex flex-col gap-4 items-center"
            >
              <button
                type="button"
                aria-label="موسيقى"
                className="w-10 h-10 rounded-full bg-black/35 backdrop-blur-md border border-white/[0.12] text-white hover:border-fuchsia-400/40 active:scale-90 transition-all flex items-center justify-center cursor-pointer"
              >
                <MusicalNoteIcon className="w-5 h-5" />
              </button>
              <button
                type="button"
                aria-label="نص"
                className="w-10 h-10 rounded-full bg-black/35 backdrop-blur-md border border-white/[0.12] text-white hover:border-fuchsia-400/40 active:scale-90 transition-all flex items-center justify-center font-serif text-[17px] font-bold cursor-pointer"
              >
                Aa
              </button>
              <button
                type="button"
                aria-label="تأثيرات"
                className="w-10 h-10 rounded-full bg-black/35 backdrop-blur-md border border-white/[0.12] text-white hover:border-fuchsia-400/40 active:scale-90 transition-all flex items-center justify-center cursor-pointer"
              >
                <SparklesIcon className="w-5 h-5" />
              </button>
            </div>

            {/* Bottom Caption Card & Luminous вιѕнσ Share Button (Exact Original Position) */}
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute bottom-0 left-0 w-full px-4 pb-8 z-30 flex flex-col gap-4"
            >
              <div className="bg-black/55 backdrop-blur-xl border border-white/[0.1] focus-within:border-fuchsia-500/45 transition-colors rounded-[22px] p-4 flex flex-col shadow-2xl">
                <div className="flex gap-3 items-start">
                  <img
                    src={getAvatarOrDefault(currentUser?.avatar_url || currentUser?.avatar)}
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = DEFAULT_USER_AVATAR_SVG;
                    }}
                    className="w-11 h-11 rounded-full object-cover ring-1 ring-purple-400/35 shrink-0"
                    alt="avatar"
                  />
                  <textarea
                    value={reelCaption}
                    onChange={(e) => setReelCaption(e.target.value)}
                    placeholder="اكتب وصفاً لـ Bishot..."
                    className="flex-1 bg-transparent text-white text-[15px] outline-none resize-none h-20 placeholder-zinc-400 mt-1.5 leading-relaxed"
                  />
                </div>
                <div className="flex gap-4 border-t border-white/[0.08] pt-3 mt-1">
                  <button
                    type="button"
                    className="text-zinc-300 text-sm font-medium flex items-center gap-1.5 hover:text-fuchsia-300 transition-colors cursor-pointer"
                  >
                    <MapPin className="w-4 h-4 text-fuchsia-400" />
                    <span>إضافة موقع</span>
                  </button>
                  <button
                    type="button"
                    className="text-zinc-300 text-sm font-medium flex items-center gap-1.5 hover:text-fuchsia-300 transition-colors cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4 text-fuchsia-400" />
                    <span>الإشارة لأشخاص</span>
                  </button>
                </div>
              </div>

              {/* CONNECTED SHARE BUTTON (вιѕнσ Signature Gradient) */}
              <button
                type="button"
                onClick={handleFinalReelUpload}
                disabled={isUploadingReel || isCheckingReelModeration}
                className={`w-full rounded-full bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white text-[15px] font-bold shadow-[0_0_24px_rgba(192,38,211,0.45)] border border-white/15 active:scale-[0.98] transition-all flex justify-center items-center disabled:opacity-90 cursor-pointer ${
                  isCheckingReelModeration ? 'min-h-[54px] py-2 px-5 flex-col gap-1.5' : 'h-12 gap-2'
                }`}
              >
                {isCheckingReelModeration ? (
                  <>
                    <span className="text-[13.5px] font-bold tabular-nums leading-none">
                      {formatModerationProgressLabel(reelModerationProgress)}
                    </span>
                    <div className="w-full max-w-[230px] h-1.5 rounded-full bg-white/15 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-white via-fuchsia-200 to-purple-200 transition-all duration-200 ease-out"
                        style={{ width: `${reelModerationProgress}%` }}
                      />
                    </div>
                  </>
                ) : isUploadingReel ? (
                  'جاري النشر...'
                ) : (
                  'نشر Bishot'
                )}
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* C. POST EDITOR UI (Dual-Theme "вιѕнσ" Pure Light / OLED Dark) */}
      {isPostEditorOpen &&
        createPortal(
          <div
            dir="rtl"
            className="fixed inset-0 z-[99999] bg-white dark:bg-[#000000] text-[#09090B] dark:text-white flex flex-col sm:rounded-[2.5rem] overflow-hidden transition-colors duration-200"
          >
            {/* 1. Sleek Sticky Glass Header */}
            <header className="sticky top-0 h-14 px-4 bg-white/90 dark:bg-[#000000]/90 backdrop-blur-xl border-b border-zinc-200/80 dark:border-white/[0.06] flex items-center justify-between z-20 shrink-0">
              <button
                type="button"
                onClick={() => {
                  cancelActiveModeration();
                  setIsPostEditorOpen(false);
                  setPostFile(null);
                  setPostCaption("");
                  setPostTagInput("");
                  setPostLocationInput("");
                  setActivePostSettingField(null);
                }}
                aria-label="رجوع"
                className="w-9 h-9 rounded-full bg-[#F4F4F8] dark:bg-white/[0.05] text-[#09090B] dark:text-white flex items-center justify-center active:scale-90 transition-all cursor-pointer"
              >
                <ArrowRightIcon className="w-5 h-5" />
              </button>

              <h2 className="text-[16px] font-bold text-[#09090B] dark:text-white">منشور جديد</h2>

              {/* Glowing вιѕнσ Gradient Share Pill */}
              <button
                type="button"
                onClick={handleFinalPostUpload}
                disabled={isUploadingPost || isCheckingPostModeration}
                className="h-8 px-4 rounded-full bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white text-[13px] font-bold shadow-[0_0_16px_rgba(192,38,211,0.4)] active:scale-95 transition-all disabled:opacity-80 cursor-pointer flex items-center justify-center tabular-nums"
              >
                {isCheckingPostModeration
                  ? formatModerationProgressLabel(postModerationProgress)
                  : isUploadingPost
                  ? 'جاري...'
                  : 'مشاركة'}
              </button>
            </header>

            {isCheckingPostModeration && (
              <div className="px-4 py-2 bg-white/95 dark:bg-[#000000]/95 border-b border-zinc-200/80 dark:border-white/[0.06] shrink-0">
                <div className="h-1.5 w-full rounded-full bg-zinc-200 dark:bg-white/15 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] transition-all duration-200 ease-out"
                    style={{ width: `${postModerationProgress}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto scroll-container bg-white dark:bg-[#000000]">
              {/* 2. Modern Framed Media Preview */}
              <div className="mx-4 mt-4 rounded-[24px] overflow-hidden bg-[#F4F4F8] dark:bg-[#0a0a0e] border border-zinc-200 dark:border-white/[0.08] shadow-sm dark:shadow-[0_12px_36px_rgba(0,0,0,0.6)] relative aspect-square flex items-center justify-center">
                {postFile?.type.startsWith('video/') ? (
                  <video
                    src={postPreviewUrl || undefined}
                    autoPlay
                    loop
                    muted
                    playsInline
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                ) : (
                  <img
                    src={postPreviewUrl || undefined}
                    alt="معاينة المنشور"
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                )}

                {/* Centered "تغيير الصورة" Overlay — STRICTLY ONLY ON MODERATION REJECTION */}
                {isPostMediaRejected && (
                  <RejectedMediaOverlay
                    isVideo={Boolean(postFile?.type.startsWith('video/'))}
                    onReplaceClick={() => replacePostMediaInputRef.current?.click()}
                  />
                )}
              </div>

              {/* 3. Elevated Glass Caption Card */}
              <div className="mx-4 mt-4 p-3.5 rounded-[20px] bg-[#F4F4F8] dark:bg-white/[0.04] border border-zinc-200 dark:border-white/[0.07] focus-within:border-fuchsia-500/45 transition-colors flex items-start gap-3">
                <img
                  src={getAvatarOrDefault(currentUser?.avatar_url || currentUser?.avatar)}
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.src = DEFAULT_USER_AVATAR_SVG;
                  }}
                  className="w-9 h-9 rounded-full object-cover ring-1 ring-purple-400/30 shrink-0"
                  alt="avatar"
                />
                <textarea
                  value={postCaption}
                  onChange={(e) => setPostCaption(e.target.value)}
                  placeholder="اكتب تعليقاً توضيحياً..."
                  className="flex-1 bg-transparent text-[14.5px] text-[#09090B] dark:text-white placeholder-zinc-500 outline-none resize-none min-h-[76px] leading-relaxed"
                />
              </div>

              {/* 4. Grouped Modern Settings Card */}
              <div className="mx-4 mt-3.5 mb-8 rounded-[20px] bg-[#F4F4F8] dark:bg-white/[0.03] border border-zinc-200 dark:border-white/[0.06] divide-y divide-zinc-200/70 dark:divide-white/[0.05] overflow-hidden">
                <div>
                  <button
                    type="button"
                    onClick={() =>
                      setActivePostSettingField((prev) => (prev === 'tag' ? null : 'tag'))
                    }
                    className="w-full px-4 py-3.5 flex items-center justify-between active:bg-zinc-200/60 dark:active:bg-white/[0.05] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-8 h-8 rounded-full bg-purple-100 text-purple-600 dark:bg-fuchsia-500/10 dark:text-fuchsia-400 flex items-center justify-center shrink-0">
                        <UserPlus className="w-4 h-4" />
                      </span>
                      <span className="text-[14.5px] font-medium text-[#09090B] dark:text-zinc-100 truncate">
                        الإشارة إلى أشخاص
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {postTagInput.trim() && (
                        <span className="text-xs text-purple-600 dark:text-fuchsia-300 truncate max-w-[110px]" dir="ltr">
                          @{postTagInput.replace(/^@+/, '')}
                        </span>
                      )}
                      <ChevronLeftIcon className="w-4 h-4 text-zinc-400 dark:text-zinc-500" />
                    </div>
                  </button>
                  {activePostSettingField === 'tag' && (
                    <div className="px-4 pb-3.5 flex items-center gap-2">
                      <input
                        type="text"
                        value={postTagInput}
                        onChange={(e) => setPostTagInput(e.target.value)}
                        placeholder="أدخل اسم المستخدم (مثال: @ahmed)..."
                        className="flex-1 h-9 px-3 rounded-xl bg-white dark:bg-white/[0.05] border border-zinc-200 dark:border-white/[0.08] focus:border-fuchsia-500/45 text-[13px] text-[#09090B] dark:text-white placeholder-zinc-500 outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const cleanTag = postTagInput.trim().replace(/^@+/, '');
                          if (cleanTag && !postCaption.includes(`@${cleanTag}`)) {
                            setPostCaption((prev) =>
                              prev.trim() ? `${prev.trim()} @${cleanTag}` : `@${cleanTag}`
                            );
                          }
                          setActivePostSettingField(null);
                        }}
                        className="h-9 px-3 rounded-xl bg-purple-100 text-purple-700 dark:bg-fuchsia-500/20 dark:text-fuchsia-300 text-xs font-bold active:scale-95 transition-transform cursor-pointer"
                      >
                        إضافة
                      </button>
                    </div>
                  )}
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() =>
                      setActivePostSettingField((prev) => (prev === 'location' ? null : 'location'))
                    }
                    className="w-full px-4 py-3.5 flex items-center justify-between active:bg-zinc-200/60 dark:active:bg-white/[0.05] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-8 h-8 rounded-full bg-purple-100 text-purple-600 dark:bg-fuchsia-500/10 dark:text-fuchsia-400 flex items-center justify-center shrink-0">
                        <MapPin className="w-4 h-4" />
                      </span>
                      <span className="text-[14.5px] font-medium text-[#09090B] dark:text-zinc-100 truncate">
                        إضافة موقع
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {postLocationInput.trim() && (
                        <span className="text-xs text-purple-600 dark:text-fuchsia-300 truncate max-w-[110px]">
                          {postLocationInput.trim()}
                        </span>
                      )}
                      <ChevronLeftIcon className="w-4 h-4 text-zinc-400 dark:text-zinc-500" />
                    </div>
                  </button>
                  {activePostSettingField === 'location' && (
                    <div className="px-4 pb-3.5 flex items-center gap-2">
                      <input
                        type="text"
                        value={postLocationInput}
                        onChange={(e) => setPostLocationInput(e.target.value)}
                        placeholder="أدخل الموقع (مثال: الرياض، القاهرة)..."
                        className="flex-1 h-9 px-3 rounded-xl bg-white dark:bg-white/[0.05] border border-zinc-200 dark:border-white/[0.08] focus:border-fuchsia-500/45 text-[13px] text-[#09090B] dark:text-white placeholder-zinc-500 outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const cleanLoc = postLocationInput.trim();
                          if (cleanLoc && !postCaption.includes(cleanLoc)) {
                            setPostCaption((prev) =>
                              prev.trim() ? `${prev.trim()} 📍 ${cleanLoc}` : `📍 ${cleanLoc}`
                            );
                          }
                          setActivePostSettingField(null);
                        }}
                        className="h-9 px-3 rounded-xl bg-purple-100 text-purple-700 dark:bg-fuchsia-500/20 dark:text-fuchsia-300 text-xs font-bold active:scale-95 transition-transform cursor-pointer"
                      >
                        حفظ
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Bulletproof Portal 7-Second Moderation Rejection Warning Toast */}
      <ModerationRejectionToastPortal
        toast={rejectionToast}
        onDismiss={clearRejectionToast}
      />
    </>
  );
};

export const BottomNav = React.memo(BottomNavComponent);
export default BottomNav;


