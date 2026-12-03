import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { AnimatedModal } from './MotionPrimitives';
import {
  X,
  Camera,
  Plus,
  Check,
  Play,
  Maximize2,
  Volume2,
  VolumeX,
  Upload,
  Loader2,
  Image as ImageIcon,
} from 'lucide-react';
import { BishotIcon } from './BishotIcon';
import { useEva } from '../context/EvaContext';
import { getSupabaseClient, supabase, isValidUuid } from '../lib/supabase';
import {
  loadRecentMedia,
  saveRecentMediaFiles,
  RecentMediaRecord,
} from '../lib/mediaStudioDb';

export type MediaStudioMode = 'post' | 'reel' | 'story';
type GalleryTab = 'recent' | 'my_media';
type AspectMode = '1:1' | '4:5' | 'full';

interface StudioMediaItem {
  id: string;
  source: 'recent' | 'my_media';
  kind: 'image' | 'video';
  previewUrl: string;
  thumbUrl?: string;
  name: string;
  mimeType: string;
  durationSeconds?: number;
  createdAt: number;
  file?: File;
  blob?: Blob;
  remoteUrl?: string;
}

interface MediaStudioModalProps {
  isOpen: boolean;
  initialMode?: MediaStudioMode;
  clearSelectionTrigger?: number;
  onClose: () => void;
  onNext: (file: File, mode: MediaStudioMode) => void | Promise<void>;
}

const MODE_TITLES: Record<MediaStudioMode, string> = {
  post: 'منشور جديد',
  reel: 'Bishot جديد',
  story: 'قصة جديدة',
};

const MODE_PILLS: Array<{ id: MediaStudioMode; label: string }> = [
  { id: 'post', label: 'منشور' },
  { id: 'reel', label: 'Bishot' },
  { id: 'story', label: 'قصة' },
];

const ASPECT_LABELS: Record<AspectMode, string> = {
  '1:1': '1:1',
  '4:5': '4:5',
  full: 'ملء الشاشة',
};

function formatDuration(seconds?: number): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return 'فيديو';
  const total = Math.round(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function readVideoDuration(file: File): Promise<number | undefined> {
  if (!file.type.startsWith('video/')) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    const tempUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;

    const cleanup = (val?: number) => {
      window.clearTimeout(timer);
      video.onloadedmetadata = null;
      video.onerror = null;
      URL.revokeObjectURL(tempUrl);
      resolve(val);
    };

    const timer = window.setTimeout(() => cleanup(undefined), 2500);
    video.onloadedmetadata = () => {
      const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : undefined;
      cleanup(dur);
    };
    video.onerror = () => cleanup(undefined);
    video.src = tempUrl;
  });
}

function deriveCloudinaryThumb(url: string): string | undefined {
  if (!url || !url.includes('cloudinary.com')) return undefined;
  return url.replace(/\.(mp4|mov|webm|mkv)(\?.*)?$/i, '.jpg');
}

function isVideoUrl(url: string): boolean {
  return /\.(mp4|mov|webm|mkv|m4v)(\?.*)?$/i.test(url);
}

export const MediaStudioModal: React.FC<MediaStudioModalProps> = ({
  isOpen,
  initialMode = 'post',
  clearSelectionTrigger = 0,
  onClose,
  onNext,
}) => {
  const { currentUser, posts, reels, supabaseConfig, showToast } = useEva();

  const [mode, setMode] = useState<MediaStudioMode>(initialMode);
  const [activeTab, setActiveTab] = useState<GalleryTab>('recent');
  const [aspectMode, setAspectMode] = useState<AspectMode>('4:5');
  const [isPreviewMuted, setIsPreviewMuted] = useState<boolean>(false);
  const [isPreparingNext, setIsPreparingNext] = useState<boolean>(false);

  const [recentItems, setRecentItems] = useState<StudioMediaItem[]>([]);
  const [myMediaItems, setMyMediaItems] = useState<StudioMediaItem[]>([]);
  const [isLoadingMyMedia, setIsLoadingMyMedia] = useState<boolean>(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const createdObjectUrlsRef = useRef<Set<string>>(new Set());
  const lastProceededItemIdRef = useRef<string | null>(null);
  const rejectedIdsRef = useRef<Set<string>>(new Set());
  const suppressAutoSelectRef = useRef<boolean>(false);
  const prevClearTriggerRef = useRef<number>(clearSelectionTrigger);

  const trackObjectUrl = useCallback((blobOrFile: Blob): string => {
    const url = URL.createObjectURL(blobOrFile);
    createdObjectUrlsRef.current.add(url);
    return url;
  }, []);

  // Revoke all locally created object URLs on unmount
  useEffect(() => {
    const urls = createdObjectUrlsRef.current;
    return () => {
      urls.forEach((u) => {
        try {
          URL.revokeObjectURL(u);
        } catch {}
      });
      urls.clear();
    };
  }, []);

  // Reset mode when opened with a specific initialMode
  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setIsPreviewMuted(false);
    }
  }, [isOpen, initialMode]);

  // Escape key closes modal
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isPreparingNext) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isPreparingNext, onClose]);

  // Clear rejected selection & reset file inputs when returning from moderation rejection
  useEffect(() => {
    if (clearSelectionTrigger === prevClearTriggerRef.current) return;
    prevClearTriggerRef.current = clearSelectionTrigger;

    const rejectedId = lastProceededItemIdRef.current || selectedId;
    lastProceededItemIdRef.current = null;
    suppressAutoSelectRef.current = true;
    setSelectedId(null);

    if (rejectedId) {
      rejectedIdsRef.current.add(rejectedId);
      setRecentItems((prev) => {
        const removed = prev.find((item) => item.id === rejectedId);
        if (removed?.previewUrl && createdObjectUrlsRef.current.has(removed.previewUrl)) {
          try {
            URL.revokeObjectURL(removed.previewUrl);
          } catch {}
          createdObjectUrlsRef.current.delete(removed.previewUrl);
        }
        return prev.filter((item) => item.id !== rejectedId);
      });
    }

    if (galleryInputRef.current) galleryInputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
  }, [clearSelectionTrigger, selectedId]);

  // Load persisted recent files from IndexedDB when opened
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    const hydrateRecent = async () => {
      const records: RecentMediaRecord[] = await loadRecentMedia();
      if (cancelled || records.length === 0) return;

      setRecentItems((prev) => {
        const existingIds = new Set(prev.map((item) => item.id));
        const mapped: StudioMediaItem[] = [];
        for (const rec of records) {
          if (existingIds.has(rec.id) || rejectedIdsRef.current.has(rec.id)) continue;
          const isVid = rec.type.startsWith('video/');
          const url = trackObjectUrl(rec.blob);
          mapped.push({
            id: rec.id,
            source: 'recent',
            kind: isVid ? 'video' : 'image',
            previewUrl: url,
            name: rec.name,
            mimeType: rec.type || (isVid ? 'video/mp4' : 'image/jpeg'),
            durationSeconds: rec.durationSeconds,
            createdAt: rec.createdAt,
            blob: rec.blob,
          });
        }
        if (mapped.length === 0) return prev;
        return [...prev, ...mapped].sort((a, b) => b.createdAt - a.createdAt);
      });
    };

    void hydrateRecent();
    return () => {
      cancelled = true;
    };
  }, [isOpen, trackObjectUrl]);

  // Load user's previously uploaded media ("وسائطي") from context + Supabase
  useEffect(() => {
    if (!isOpen || !currentUser?.id) return;
    let cancelled = false;
    const userId = String(currentUser.id);

    const buildContextItems = (): StudioMediaItem[] => {
      const seen = new Set<string>();
      const collected: StudioMediaItem[] = [];

      if (Array.isArray(reels)) {
        for (const r of reels as any[]) {
          const ownerId = String(r?.authorId || r?.user_id || r?.author?.id || '');
          const url = String(r?.videoUrl || r?.video_url || '').trim();
          if (ownerId !== userId || !url || url.startsWith('blob:') || seen.has(url)) continue;
          seen.add(url);
          collected.push({
            id: `my_reel_${r.id || url}`,
            source: 'my_media',
            kind: 'video',
            previewUrl: url,
            thumbUrl: r?.thumbnailUrl || r?.thumbnail_url || deriveCloudinaryThumb(url),
            name: `reel_${r.id || Date.now()}.mp4`,
            mimeType: 'video/mp4',
            createdAt: new Date(r?.createdAt || r?.created_at || Date.now()).getTime() || Date.now(),
            remoteUrl: url,
          });
        }
      }

      if (Array.isArray(posts)) {
        for (const p of posts as any[]) {
          const ownerId = String(p?.authorId || p?.author_id || p?.user_id || p?.author?.id || '');
          const url = String(p?.mediaUrl || p?.media_url || p?.image_url || '').trim();
          if (ownerId !== userId || !url || url.startsWith('blob:') || seen.has(url)) continue;
          seen.add(url);
          const isVid = p?.mediaType === 'video' || p?.media_type === 'video' || isVideoUrl(url);
          collected.push({
            id: `my_post_${p.id || url}`,
            source: 'my_media',
            kind: isVid ? 'video' : 'image',
            previewUrl: url,
            thumbUrl: isVid ? deriveCloudinaryThumb(url) : url,
            name: `post_${p.id || Date.now()}.${isVid ? 'mp4' : 'jpg'}`,
            mimeType: isVid ? 'video/mp4' : 'image/jpeg',
            createdAt: new Date(p?.createdAt || p?.created_at || Date.now()).getTime() || Date.now(),
            remoteUrl: url,
          });
        }
      }

      collected.sort((a, b) => b.createdAt - a.createdAt);
      return collected;
    };

    // Seed immediately from memory
    const initialFromCtx = buildContextItems();
    setMyMediaItems(initialFromCtx);

    const fetchSupabaseMyMedia = async () => {
      const client = getSupabaseClient(supabaseConfig) || supabase;
      if (!client || !isValidUuid(userId)) return;

      setIsLoadingMyMedia(true);
      try {
        const [postsRes, reelsRes] = await Promise.allSettled([
          client
            .from('eva_posts')
            .select('id, media_url, image_url, media_type, created_at')
            .eq('author_id', userId)
            .order('created_at', { ascending: false })
            .limit(30),
          client
            .from('eva_reels')
            .select('id, video_url, created_at')
            .eq('user_id', userId)
            .order('created_at', { ascending: false })
            .limit(24),
        ]);

        if (cancelled) return;

        const seen = new Set<string>();
        const merged: StudioMediaItem[] = [];

        const pushUnique = (item: StudioMediaItem) => {
          if (!item.remoteUrl || seen.has(item.remoteUrl)) return;
          seen.add(item.remoteUrl);
          merged.push(item);
        };

        if (reelsRes.status === 'fulfilled' && Array.isArray(reelsRes.value?.data)) {
          for (const r of reelsRes.value.data as any[]) {
            const url = String(r?.video_url || '').trim();
            if (!url || url.startsWith('blob:')) continue;
            pushUnique({
              id: `my_reel_${r.id}`,
              source: 'my_media',
              kind: 'video',
              previewUrl: url,
              thumbUrl: deriveCloudinaryThumb(url),
              name: `reel_${r.id}.mp4`,
              mimeType: 'video/mp4',
              createdAt: new Date(r?.created_at || Date.now()).getTime() || Date.now(),
              remoteUrl: url,
            });
          }
        }

        if (postsRes.status === 'fulfilled' && Array.isArray(postsRes.value?.data)) {
          for (const p of postsRes.value.data as any[]) {
            const url = String(p?.media_url || p?.image_url || '').trim();
            if (!url || url.startsWith('blob:')) continue;
            const isVid = p?.media_type === 'video' || isVideoUrl(url);
            pushUnique({
              id: `my_post_${p.id}`,
              source: 'my_media',
              kind: isVid ? 'video' : 'image',
              previewUrl: url,
              thumbUrl: isVid ? deriveCloudinaryThumb(url) : url,
              name: `post_${p.id}.${isVid ? 'mp4' : 'jpg'}`,
              mimeType: isVid ? 'video/mp4' : 'image/jpeg',
              createdAt: new Date(p?.created_at || Date.now()).getTime() || Date.now(),
              remoteUrl: url,
            });
          }
        }

        for (const ctxItem of initialFromCtx) {
          pushUnique(ctxItem);
        }

        merged.sort((a, b) => b.createdAt - a.createdAt);
        setMyMediaItems(merged);
      } catch {
        // Keep context-seeded items
      } finally {
        if (!cancelled) setIsLoadingMyMedia(false);
      }
    };

    void fetchSupabaseMyMedia();
    return () => {
      cancelled = true;
    };
  }, [isOpen, currentUser?.id, posts, reels, supabaseConfig]);

  // Filtered media items respecting active tab & Reel video-only mode
  const visibleItems = useMemo(() => {
    const base = activeTab === 'recent' ? recentItems : myMediaItems;
    if (mode === 'reel') {
      return base.filter((item) => item.kind === 'video');
    }
    return base;
  }, [activeTab, recentItems, myMediaItems, mode]);

  const allCompatibleItems = useMemo(() => {
    const all = [...recentItems, ...myMediaItems];
    return mode === 'reel' ? all.filter((i) => i.kind === 'video') : all;
  }, [recentItems, myMediaItems, mode]);

  const selectedItem = useMemo(() => {
    if (!selectedId) return null;
    const found = allCompatibleItems.find((i) => i.id === selectedId);
    return found || null;
  }, [selectedId, allCompatibleItems]);

  // Auto-select first compatible item if current selection becomes invalid (unless cleared after moderation rejection)
  useEffect(() => {
    if (!isOpen) return;
    if (suppressAutoSelectRef.current) return;
    if (selectedItem) return;
    if (visibleItems.length > 0) {
      setSelectedId(visibleItems[0].id);
    } else {
      setSelectedId(null);
    }
  }, [isOpen, selectedItem, visibleItems]);

  // Play preview video smoothly when selection changes
  useEffect(() => {
    if (!isOpen || selectedItem?.kind !== 'video') return;
    const vid = previewVideoRef.current;
    if (!vid) return;
    vid.muted = isPreviewMuted;
    const playPromise = vid.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        if (previewVideoRef.current) {
          previewVideoRef.current.muted = true;
          setIsPreviewMuted(true);
          previewVideoRef.current.play().catch(() => {});
        }
      });
    }
  }, [isOpen, selectedItem?.id, selectedItem?.kind, isPreviewMuted]);

  const handleFilesImported = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;

    const rawFiles = Array.from(fileList).filter(
      (f) => f.type.startsWith('image/') || f.type.startsWith('video/')
    );
    if (rawFiles.length === 0) {
      showToast('يرجى اختيار صورة أو مقطع فيديو صالح.', undefined, 'warning');
      return;
    }

    const filteredFiles =
      mode === 'reel' ? rawFiles.filter((f) => f.type.startsWith('video/')) : rawFiles;

    if (filteredFiles.length === 0) {
      showToast('وضع Bishot يقبل مقاطع الفيديو فقط.', undefined, 'warning');
      return;
    }

    const entries = await Promise.all(
      filteredFiles.map(async (file) => ({
        file,
        durationSeconds: await readVideoDuration(file),
      }))
    );

    const savedRecords = await saveRecentMediaFiles(entries);

    const newStudioItems: StudioMediaItem[] = savedRecords.map((rec, idx) => {
      const origFile = entries[idx].file;
      const isVid = origFile.type.startsWith('video/');
      return {
        id: rec.id,
        source: 'recent',
        kind: isVid ? 'video' : 'image',
        previewUrl: trackObjectUrl(origFile),
        name: origFile.name || rec.name,
        mimeType: origFile.type || (isVid ? 'video/mp4' : 'image/jpeg'),
        durationSeconds: rec.durationSeconds,
        createdAt: rec.createdAt,
        file: origFile,
        blob: origFile,
      };
    });

    setRecentItems((prev) => [...newStudioItems, ...prev].slice(0, 36));
    setActiveTab('recent');
    if (newStudioItems[0]) {
      suppressAutoSelectRef.current = false;
      setSelectedId(newStudioItems[0].id);
    }
  };

  const handleGalleryInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    void handleFilesImported(files);
    e.target.value = '';
  };

  const handleCameraInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    void handleFilesImported(files);
    e.target.value = '';
  };

  const cycleAspectMode = () => {
    setAspectMode((prev) => (prev === '4:5' ? '1:1' : prev === '1:1' ? 'full' : '4:5'));
  };

  const handleTogglePreviewMute = () => {
    setIsPreviewMuted((prev) => {
      const next = !prev;
      if (previewVideoRef.current) {
        previewVideoRef.current.muted = next;
        if (!next) {
          previewVideoRef.current.volume = 1;
          previewVideoRef.current.play().catch(() => {});
        }
      }
      return next;
    });
  };

  const proceedAbortRef = useRef<AbortController | null>(null);
  const isStudioMountedRef = useRef(true);

  useEffect(() => {
    isStudioMountedRef.current = true;
    return () => {
      isStudioMountedRef.current = false;
      proceedAbortRef.current?.abort();
      proceedAbortRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!isOpen) {
      proceedAbortRef.current?.abort();
      proceedAbortRef.current = null;
      setIsPreparingNext(false);
    }
  }, [isOpen]);

  const handleCloseStudio = () => {
    proceedAbortRef.current?.abort();
    proceedAbortRef.current = null;
    setIsPreparingNext(false);
    onClose();
  };

  const handleProceedNext = async () => {
    if (!selectedItem || isPreparingNext) return;

    if (mode === 'reel' && selectedItem.kind !== 'video') {
      showToast('يرجى اختيار مقطع فيديو لـ Bishot.', undefined, 'warning');
      return;
    }

    suppressAutoSelectRef.current = false;
    lastProceededItemIdRef.current = selectedItem.id;

    proceedAbortRef.current?.abort();
    const controller = new AbortController();
    proceedAbortRef.current = controller;

    let resolvedFile: File | null = selectedItem.file || null;

    if (!resolvedFile && selectedItem.blob) {
      resolvedFile = new File([selectedItem.blob], selectedItem.name, {
        type: selectedItem.mimeType || selectedItem.blob.type || 'application/octet-stream',
      });
    }

    // Fast 0ms synchronous path for local/gallery files (never blocks on moderation here)
    if (resolvedFile) {
      try {
        await onNext(resolvedFile, mode);
      } catch (err: any) {
        if (!controller.signal.aborted && isStudioMountedRef.current) {
          showToast(err?.message || 'تعذر تجهيز الوسائط، جرب استيراد ملف من جهازك.', undefined, 'error');
        }
      }
      return;
    }

    setIsPreparingNext(true);
    try {
      if (selectedItem.remoteUrl) {
        const res = await fetch(selectedItem.remoteUrl, { signal: controller.signal });
        if (!res.ok) throw new Error('تعذر تحميل الوسائط المحددة');
        const blob = await res.blob();
        if (controller.signal.aborted || !isStudioMountedRef.current) return;
        const type = blob.type || selectedItem.mimeType || (selectedItem.kind === 'video' ? 'video/mp4' : 'image/jpeg');
        resolvedFile = new File([blob], selectedItem.name, { type });
      }

      if (!resolvedFile) {
        throw new Error('لم يتم العثور على الملف المحدد');
      }

      if (controller.signal.aborted || !isStudioMountedRef.current) return;
      await onNext(resolvedFile, mode);
    } catch (err: any) {
      if (controller.signal.aborted || !isStudioMountedRef.current) return;
      showToast(err?.message || 'تعذر تجهيز الوسائط، جرب استيراد ملف من جهازك.', undefined, 'error');
    } finally {
      if (isStudioMountedRef.current) {
        setIsPreparingNext(false);
      }
    }
  };

  const acceptFilter = mode === 'reel' ? 'video/*' : 'image/*,video/*';

  const previewFrameClass =
    aspectMode === '1:1'
      ? 'aspect-square h-full max-w-full'
      : aspectMode === '4:5'
      ? 'aspect-[4/5] h-full max-w-full'
      : 'w-full h-full';

  return (
    <AnimatedModal
      isOpen={isOpen}
      onClose={handleCloseStudio}
      variant="fullscreen"
      zIndexClass="z-[95000]"
      closeOnEscape
      ariaLabel="استوديو الوسائط"
      panelClassName="flex flex-col bg-white dark:bg-[#000000] text-[#09090B] dark:text-white select-none overflow-hidden"
    >
      {/* Hidden File Inputs */}
      <input
        ref={galleryInputRef}
        type="file"
        multiple
        accept={acceptFilter}
        onChange={handleGalleryInputChange}
        className="hidden"
      />
      <input
        ref={cameraInputRef}
        type="file"
        capture="environment"
        accept={acceptFilter}
        onChange={handleCameraInputChange}
        className="hidden"
      />

      {/* 1. Sleek Top Header */}
      <header className="h-14 px-4 shrink-0 flex items-center justify-between border-b border-zinc-200/80 dark:border-white/[0.06] bg-white/92 dark:bg-[#000000]/90 backdrop-blur-xl z-20">
        {/* Right (RTL Start): Circular Close Button */}
        <button
          type="button"
          onClick={handleCloseStudio}
          aria-label="إغلاق الاستوديو"
          className="w-9 h-9 rounded-full bg-[#F4F4F8] dark:bg-white/[0.06] hover:bg-zinc-200/80 dark:hover:bg-white/[0.12] text-[#09090B] dark:text-white flex items-center justify-center active:scale-90 transition-all cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Center: Dynamic Mode Title */}
        <h2 className="text-[16px] font-bold tracking-tight text-[#09090B] dark:text-white">
          {MODE_TITLES[mode]}
        </h2>

        {/* Left (RTL End): Glowing вιѕнσ "التالي" Pill */}
        <button
          type="button"
          onClick={handleProceedNext}
          disabled={!selectedItem || isPreparingNext}
          className="h-8 px-4 rounded-full bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white text-[13px] font-bold shadow-[0_0_16px_rgba(192,38,211,0.4)] active:scale-95 transition-all disabled:opacity-35 disabled:shadow-none flex items-center gap-1.5 cursor-pointer"
        >
          {isPreparingNext ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>جاري...</span>
            </>
          ) : (
            <span>التالي</span>
          )}
        </button>
      </header>

      {/* 2. Interactive Preview Stage (Top ~44% of screen) */}
      <section className="relative h-[44vh] min-h-[235px] max-h-[420px] shrink-0 bg-[#F4F4F8] dark:bg-[#050508] border-b border-zinc-200/80 dark:border-white/[0.06] flex items-center justify-center overflow-hidden">
        {selectedItem ? (
          <>
            <div className={`relative flex items-center justify-center overflow-hidden transition-all duration-200 ${previewFrameClass}`}>
              {selectedItem.kind === 'video' ? (
                <video
                  key={selectedItem.id}
                  ref={previewVideoRef}
                  src={selectedItem.previewUrl}
                  playsInline
                  loop
                  autoPlay
                  muted={isPreviewMuted}
                  className="w-full h-full object-cover"
                />
              ) : (
                <img
                  key={selectedItem.id}
                  src={selectedItem.previewUrl}
                  alt={selectedItem.name}
                  className="w-full h-full object-cover"
                />
              )}
            </div>

            {/* Bottom-Right Floating Aspect Ratio Toggle */}
            <div className="absolute bottom-3 right-3 z-10 flex items-center gap-1.5">
              <button
                type="button"
                onClick={cycleAspectMode}
                title="تبديل أبعاد المعاينة"
                className="h-8 px-2.5 rounded-full bg-black/55 hover:bg-black/70 backdrop-blur-md text-white border border-white/15 flex items-center gap-1.5 text-[11px] font-semibold active:scale-95 transition-all cursor-pointer shadow-lg"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>{ASPECT_LABELS[aspectMode]}</span>
              </button>
            </div>

            {/* Bottom-Left Floating Audio Toggle (for videos) */}
            {selectedItem.kind === 'video' && (
              <button
                type="button"
                onClick={handleTogglePreviewMute}
                aria-label={isPreviewMuted ? 'تشغيل الصوت' : 'كتم الصوت'}
                className="absolute bottom-3 left-3 z-10 w-8 h-8 rounded-full bg-black/55 hover:bg-black/70 backdrop-blur-md text-white border border-white/15 flex items-center justify-center active:scale-90 transition-all cursor-pointer shadow-lg"
              >
                {isPreviewMuted ? (
                  <VolumeX className="w-4 h-4" />
                ) : (
                  <Volume2 className="w-4 h-4 text-[#F0ABFC]" />
                )}
              </button>
            )}
          </>
        ) : (
          /* Minimal Luxury Empty Stage */
          <div className="flex flex-col items-center justify-center text-center px-6 max-w-xs">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-[#7C3AED]/15 via-[#C026D3]/15 to-[#F472B6]/15 dark:from-[#7C3AED]/20 dark:via-[#C026D3]/20 dark:to-[#F472B6]/20 border border-fuchsia-500/25 flex items-center justify-center mb-3.5 shadow-[0_0_28px_rgba(192,38,211,0.2)]">
              {mode === 'reel' ? (
                <BishotIcon active className="w-7 h-7 text-fuchsia-600 dark:text-[#E879F9]" />
              ) : (
                <Upload className="w-7 h-7 text-fuchsia-600 dark:text-[#E879F9]" />
              )}
            </div>
            <p className="text-[14px] font-semibold text-[#09090B] dark:text-white mb-1">
              {mode === 'reel'
                ? 'اختر مقطع فيديو من جهازك للبدء'
                : 'اختر صورة أو فيديو من جهازك للبدء'}
            </p>
            <p className="text-[12px] text-zinc-500 dark:text-zinc-400 mb-4">
              {mode === 'reel'
                ? 'يدعم استوديو вιѕнσ مقاطع الفيديو عالية الجودة مع الصوت'
                : 'استورد عدة ملفات معاً وتنقل بينها بسهولة'}
            </p>
            <button
              type="button"
              onClick={() => galleryInputRef.current?.click()}
              className="h-10 px-5 rounded-full bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white text-[13px] font-bold shadow-[0_6px_22px_rgba(192,38,211,0.4)] active:scale-95 transition-all flex items-center gap-2 cursor-pointer"
            >
              <ImageIcon className="w-4 h-4" />
              <span>فتح معرض الهاتف</span>
            </button>
          </div>
        )}
      </section>

      {/* 3. Gallery Toolbar & Tabs */}
      <div className="px-4 py-2.5 shrink-0 flex items-center justify-between border-b border-zinc-200/70 dark:border-white/[0.06] bg-white dark:bg-[#000000]">
        {/* Right: Segmented Tabs (الأخيرة | وسائطي) */}
        <div className="flex items-center gap-1 p-0.5 rounded-full bg-[#F4F4F8] dark:bg-white/[0.06] border border-zinc-200/80 dark:border-white/[0.06]">
          <button
            type="button"
            onClick={() => setActiveTab('recent')}
            className={`px-3.5 py-1 rounded-full text-[12px] font-semibold transition-all cursor-pointer ${
              activeTab === 'recent'
                ? 'bg-white dark:bg-white/[0.14] text-[#09090B] dark:text-white shadow-sm'
                : 'text-zinc-500 dark:text-zinc-400 hover:text-[#09090B] dark:hover:text-white'
            }`}
          >
            الأخيرة
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('my_media')}
            className={`px-3.5 py-1 rounded-full text-[12px] font-semibold transition-all cursor-pointer ${
              activeTab === 'my_media'
                ? 'bg-white dark:bg-white/[0.14] text-[#09090B] dark:text-white shadow-sm'
                : 'text-zinc-500 dark:text-zinc-400 hover:text-[#09090B] dark:hover:text-white'
            }`}
          >
            وسائطي
          </button>
        </div>

        {/* Left: Compact "+ استيراد" Pill */}
        <button
          type="button"
          onClick={() => galleryInputRef.current?.click()}
          className="h-8 px-3 rounded-full bg-fuchsia-500/12 dark:bg-fuchsia-500/15 text-fuchsia-600 dark:text-fuchsia-400 border border-fuchsia-500/25 text-[12px] font-semibold flex items-center gap-1 active:scale-95 transition-all cursor-pointer hover:bg-fuchsia-500/20"
        >
          <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
          <span>استيراد</span>
        </button>
      </div>

      {/* 4. 3-Column Instagram-Style Media Grid */}
      <div className="flex-1 overflow-y-auto bg-white dark:bg-[#000000] pb-24">
        <div className="grid grid-cols-3 gap-[2px] content-start">
          {/* Tile 1 (Always First): Live Camera Tile */}
          <button
            type="button"
            onClick={() => cameraInputRef.current?.click()}
            className="aspect-square relative flex flex-col items-center justify-center gap-2 bg-[#F4F4F8] dark:bg-[#0D0D12] hover:bg-zinc-200/70 dark:hover:bg-[#14141D] active:opacity-80 transition-all cursor-pointer group"
          >
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-[#7C3AED]/15 via-[#C026D3]/15 to-[#F472B6]/15 dark:from-[#7C3AED]/25 dark:via-[#C026D3]/25 dark:to-[#F472B6]/25 border border-fuchsia-500/25 flex items-center justify-center shadow-[0_0_16px_rgba(192,38,211,0.18)] group-hover:scale-105 transition-transform">
              <Camera className="w-5 h-5 text-fuchsia-600 dark:text-[#E879F9]" />
            </div>
            <span className="text-[11px] font-semibold text-[#09090B] dark:text-zinc-200">
              الكاميرا
            </span>
          </button>

          {/* Tile 2: Import From Phone Tile */}
          <button
            type="button"
            onClick={() => galleryInputRef.current?.click()}
            className="aspect-square relative flex flex-col items-center justify-center gap-2 bg-fuchsia-500/[0.05] dark:bg-fuchsia-500/[0.06] hover:bg-fuchsia-500/[0.10] border border-dashed border-fuchsia-400/50 dark:border-fuchsia-500/35 active:opacity-80 transition-all cursor-pointer group"
          >
            <div className="w-10 h-10 rounded-full bg-fuchsia-500/15 dark:bg-fuchsia-500/20 flex items-center justify-center group-hover:scale-105 transition-transform">
              <Plus className="w-5 h-5 text-fuchsia-600 dark:text-[#F0ABFC] stroke-[2.4]" />
            </div>
            <span className="text-[11px] font-semibold text-fuchsia-700 dark:text-fuchsia-300">
              معرض الهاتف
            </span>
          </button>

          {/* Media Tiles */}
          {visibleItems.map((item) => {
            const isSelected = selectedItem?.id === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedId(item.id)}
                className={`aspect-square relative overflow-hidden cursor-pointer active:opacity-80 transition-all bg-zinc-200 dark:bg-zinc-900 ${
                  isSelected ? 'ring-2 ring-inset ring-[#E879F9]' : ''
                }`}
              >
                {item.kind === 'video' ? (
                  item.thumbUrl ? (
                    <img
                      src={item.thumbUrl}
                      alt={item.name}
                      loading="lazy"
                      className={`w-full h-full object-cover transition-opacity duration-150 ${
                        isSelected ? 'opacity-85' : 'opacity-100'
                      }`}
                    />
                  ) : (
                    <video
                      src={item.previewUrl}
                      muted
                      playsInline
                      preload="metadata"
                      className={`w-full h-full object-cover pointer-events-none transition-opacity duration-150 ${
                        isSelected ? 'opacity-85' : 'opacity-100'
                      }`}
                    />
                  )
                ) : (
                  <img
                    src={item.previewUrl}
                    alt={item.name}
                    loading="lazy"
                    className={`w-full h-full object-cover transition-opacity duration-150 ${
                      isSelected ? 'opacity-85' : 'opacity-100'
                    }`}
                  />
                )}

                {/* Subtle Selected Tint */}
                {isSelected && (
                  <div className="absolute inset-0 bg-fuchsia-500/12 pointer-events-none" />
                )}

                {/* Top-Left Selected Checkmark Badge */}
                {isSelected && (
                  <span className="absolute top-1.5 left-1.5 w-6 h-6 rounded-full bg-gradient-to-tr from-[#7C3AED] to-[#F472B6] text-white text-[11px] font-bold flex items-center justify-center shadow-md border border-white/40">
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  </span>
                )}

                {/* Bottom-Left Video Duration Badge */}
                {item.kind === 'video' && (
                  <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-black/65 backdrop-blur-sm text-white text-[10px] font-semibold tabular-nums flex items-center gap-1">
                    <Play className="w-2.5 h-2.5 fill-white" />
                    <span>{formatDuration(item.durationSeconds)}</span>
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Helpful Inline Note when Tab is Empty */}
        {visibleItems.length === 0 && (
          <div className="px-6 py-8 text-center">
            {activeTab === 'my_media' && isLoadingMyMedia ? (
              <div className="inline-flex items-center gap-2 text-xs text-zinc-500">
                <Loader2 className="w-4 h-4 animate-spin text-fuchsia-500" />
                <span>جاري تحميل وسائطك...</span>
              </div>
            ) : (
              <p className="text-[12px] text-zinc-500 dark:text-zinc-400">
                {activeTab === 'my_media'
                  ? mode === 'reel'
                    ? 'لا توجد مقاطع فيديو منشورة بعد في وسائطك — يمكنك الاستيراد من جهازك.'
                    : 'لا توجد وسائط منشورة بعد — اضغط على "معرض الهاتف" أو "الكاميرا" للبدء.'
                  : mode === 'reel'
                  ? 'اضغط على "معرض الهاتف" أو "+ استيراد" لاختيار مقطع فيديو لـ Bishot.'
                  : 'ستظهر صورك ومقاطعك المستوردة هنا للوصول السريع لاحقاً.'}
              </p>
            )}
          </div>
        )}
      </div>

      {/* 5. Floating Glass Mode Switcher (Bottom Center) */}
      <div
        role="tablist"
        aria-label="نوع المحتوى"
        className="fixed bottom-5 left-1/2 -translate-x-1/2 z-30 p-1 rounded-full bg-black/78 dark:bg-black/82 backdrop-blur-xl border border-white/[0.12] shadow-[0_8px_32px_rgba(0,0,0,0.5)] flex items-center gap-1"
      >
        {MODE_PILLS.map((pill) => {
          const isActive = mode === pill.id;
          return (
            <button
              key={pill.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setMode(pill.id)}
              className={`px-4 py-1.5 rounded-full text-[13px] font-bold transition-all duration-200 cursor-pointer active:scale-95 ${
                isActive
                  ? 'bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white shadow-[0_0_16px_rgba(192,38,211,0.55)]'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {pill.label}
            </button>
          );
        })}
      </div>
    </AnimatedModal>
  );
};

export default MediaStudioModal;
