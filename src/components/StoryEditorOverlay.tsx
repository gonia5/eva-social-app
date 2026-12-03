import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight as ArrowRightIcon,
  ChevronLeft as ChevronLeftIcon,
  Smile as FaceSmileIcon,
  Sparkles as SparklesIcon,
  AtSign as AtSymbolIcon,
  Search as MagnifyingGlassIcon,
  X as XMarkIcon,
  Trash2 as TrashIcon,
  Check as CheckIcon,
  Clock,
  Loader2,
} from 'lucide-react';
import {
  StoryTransformCanvas,
  StoryImageTransform,
  DEFAULT_STORY_TRANSFORM,
} from './StoryTransformCanvas';
import { StoryOverlayContent } from './StoryOverlayRenderer';
import { RejectedMediaOverlay } from './ModerationRejectionToast';
import {
  StoryOverlayItem,
  StoryTextBgStyle,
  StoryTextFontStyle,
  STORY_FILTERS,
  STORY_TEXT_COLORS,
  STORY_TEXT_FONT_STYLES,
  STORY_EMOJI_STICKERS,
  STORY_MOOD_STICKERS,
  formatArabicCurrentTime,
  getStoryFontClass,
} from '../utils/storyEdits';
import { getSupabaseClient } from '../lib/supabase';
import { getAvatarOrDefault, DEFAULT_USER_AVATAR_SVG } from '../lib/normalize';

export interface StoryEditorPublishPayload {
  file: File;
  transform: StoryImageTransform;
  filterCss: string;
  overlays: StoryOverlayItem[];
  viewportWidth: number;
  viewportHeight: number;
}

interface MentionUserCandidate {
  id: string;
  username: string;
  display_name?: string;
  avatar_url?: string;
}

interface StoryEditorOverlayProps {
  isOpen: boolean;
  file: File | null;
  previewUrl: string | null;
  currentUserAvatar?: string | null;
  isUploading: boolean;
  isCheckingModeration: boolean;
  moderationProgress?: number;
  isMediaRejected?: boolean;
  onReplaceMedia?: (file: File) => void;
  onClose: () => void;
  onPublish: (payload: StoryEditorPublishPayload) => void | Promise<void>;
}

type ActiveToolPanel = null | 'text' | 'stickers' | 'filters' | 'mentions';

const MIN_OVERLAY_SCALE = 0.55;
const MAX_OVERLAY_SCALE = 2.4;

const clamp = (val: number, min: number, max: number) => Math.min(max, Math.max(min, val));

export const StoryEditorOverlay: React.FC<StoryEditorOverlayProps> = ({
  isOpen,
  file,
  previewUrl,
  currentUserAvatar,
  isUploading,
  isCheckingModeration,
  moderationProgress = 0,
  isMediaRejected = false,
  onReplaceMedia,
  onClose,
  onPublish,
}) => {
  const isVideo = Boolean(file?.type.startsWith('video/'));

  // Unified Story Edits State
  const [storyOverlays, setStoryOverlays] = useState<StoryOverlayItem[]>([]);
  const [selectedFilterId, setSelectedFilterId] = useState<string>('original');
  const [activeTool, setActiveTool] = useState<ActiveToolPanel>(null);

  // Text Tool State
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [draftText, setDraftText] = useState<string>('');
  const [draftColor, setDraftColor] = useState<string>('#FFFFFF');
  const [draftBgStyle, setDraftBgStyle] = useState<StoryTextBgStyle>('none');
  const [draftFontStyle, setDraftFontStyle] = useState<StoryTextFontStyle>('modern');
  const [draftFontSize, setDraftFontSize] = useState<number>(28);

  // Stickers Tool Live Clock State
  const [liveTimeLabel, setLiveTimeLabel] = useState<string>(() => formatArabicCurrentTime());

  // Mentions Tool State
  const [mentionQuery, setMentionQuery] = useState<string>('');
  const [mentionResults, setMentionResults] = useState<MentionUserCandidate[]>([]);
  const [isSearchingMentions, setIsSearchingMentions] = useState<boolean>(false);

  // Drag & Delete Interaction State
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [isOverTrash, setIsOverTrash] = useState<boolean>(false);

  // Refs for 60fps gestures & canvas dimensions
  const storyTransformRef = useRef<StoryImageTransform>({ ...DEFAULT_STORY_TRANSFORM });
  const storyCanvasContainerRef = useRef<HTMLDivElement | null>(null);
  const overlayStageRef = useRef<HTMLDivElement | null>(null);
  const trashZoneRef = useRef<HTMLDivElement | null>(null);
  const textInputRef = useRef<HTMLTextAreaElement | null>(null);
  const mentionInputRef = useRef<HTMLInputElement | null>(null);
  const replaceMediaInputRef = useRef<HTMLInputElement | null>(null);

  // Per-gesture mutable tracking (zero stale closures during pointermove)
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef<{
    id: string;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    originScale: number;
    pinchStartDist: number;
    movedDist: number;
    startedAt: number;
  } | null>(null);

  const activeFilterObj =
    STORY_FILTERS.find((f) => f.id === selectedFilterId) || STORY_FILTERS[0];
  const activeFilterCss = activeFilterObj.css;

  // Reset all editor edits cleanly whenever a new file is opened or closed
  useEffect(() => {
    if (!isOpen) {
      setStoryOverlays([]);
      setSelectedFilterId('original');
      setActiveTool(null);
      setEditingTextId(null);
      setDraftText('');
      setDraftColor('#FFFFFF');
      setDraftBgStyle('none');
      setDraftFontStyle('modern');
      setDraftFontSize(28);
      setMentionQuery('');
      setMentionResults([]);
      setDraggingId(null);
      setIsOverTrash(false);
      storyTransformRef.current = { ...DEFAULT_STORY_TRANSFORM };
      activePointersRef.current.clear();
      gestureRef.current = null;
    } else {
      setLiveTimeLabel(formatArabicCurrentTime());
    }
  }, [isOpen, previewUrl]);

  // Keep live clock badge fresh while Stickers sheet is open
  useEffect(() => {
    if (activeTool !== 'stickers') return;
    setLiveTimeLabel(formatArabicCurrentTime());
    const id = window.setInterval(() => {
      setLiveTimeLabel(formatArabicCurrentTime());
    }, 15000);
    return () => window.clearInterval(id);
  }, [activeTool]);

  // Auto-focus inputs when tool panels open
  useEffect(() => {
    let focusTimer: number | null = null;
    if (activeTool === 'text') {
      focusTimer = window.setTimeout(() => textInputRef.current?.focus(), 40);
    } else if (activeTool === 'mentions') {
      focusTimer = window.setTimeout(() => mentionInputRef.current?.focus(), 60);
    }
    return () => {
      if (focusTimer !== null) {
        window.clearTimeout(focusTimer);
      }
    };
  }, [activeTool]);

  // Real Supabase profiles search for @ Mentions tool
  useEffect(() => {
    if (activeTool !== 'mentions') return;
    let cancelled = false;

    const runSearch = async () => {
      const client = getSupabaseClient();
      if (!client) {
        setMentionResults([]);
        return;
      }

      setIsSearchingMentions(true);
      const cleanQ = mentionQuery.trim().replace(/^@+/, '');

      try {
        const merged: MentionUserCandidate[] = [];
        const seenIds = new Set<string>();
        const seenUsernames = new Set<string>();

        const pushCandidate = (row: any) => {
          const id = String(row?.id || '').trim();
          const uname = String(row?.username || row?.handle || '')
            .replace(/^@+/, '')
            .trim();
          if (!id || !uname) return;
          const unameKey = uname.toLowerCase();
          if (seenIds.has(id) || seenUsernames.has(unameKey)) return;
          seenIds.add(id);
          seenUsernames.add(unameKey);
          merged.push({
            id,
            username: uname,
            display_name:
              typeof row?.display_name === 'string' && row.display_name.trim()
                ? row.display_name.trim()
                : typeof row?.name === 'string' && row.name.trim()
                  ? row.name.trim()
                  : undefined,
            avatar_url:
              (typeof row?.avatar_url === 'string' && row.avatar_url.trim()) ||
              (typeof row?.avatar === 'string' && row.avatar.trim()) ||
              undefined,
          });
        };

        // 1. Primary query: Supabase `profiles` (id, username, avatar_url)
        let profilesData: any[] | null = null;
        if (cleanQ) {
          const safePattern = `%${cleanQ.replace(/[%_,()]/g, '')}%`;
          const res = await client
            .from('profiles')
            .select('id, username, avatar_url')
            .ilike('username', safePattern)
            .limit(20);
          if (!res.error && Array.isArray(res.data)) {
            profilesData = res.data;
          }
        } else {
          const res = await client
            .from('profiles')
            .select('id, username, avatar_url')
            .limit(18);
          if (!res.error && Array.isArray(res.data)) {
            profilesData = res.data;
          }
        }

        if (Array.isArray(profilesData)) {
          profilesData.forEach(pushCandidate);
        }

        // 2. Secondary fallback merge from `eva_users` if few results came back
        if (merged.length < 8) {
          try {
            const safePattern = `%${cleanQ.replace(/[%_,()]/g, '')}%`;
            const evaQuery = cleanQ
              ? client
                  .from('eva_users')
                  .select('id, username, handle, avatar_url, avatar')
                  .ilike('username', safePattern)
                  .limit(15)
              : client
                  .from('eva_users')
                  .select('id, username, handle, avatar_url, avatar')
                  .limit(15);
            const { data: evaRows } = await evaQuery;
            if (Array.isArray(evaRows)) {
              evaRows.forEach(pushCandidate);
            }
          } catch {}
        }

        if (!cancelled) {
          setMentionResults(merged);
        }
      } catch (err) {
        console.warn('[StoryEditor] Mention search error:', err);
        if (!cancelled) setMentionResults([]);
      } finally {
        if (!cancelled) setIsSearchingMentions(false);
      }
    };

    const timer = window.setTimeout(() => {
      void runSearch();
    }, mentionQuery.trim() ? 250 : 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeTool, mentionQuery]);

  // Helpers to place new overlays with slight stagger so multiple items never overlap invisibly
  const getStaggeredCenter = useCallback((count: number) => {
    const offset = ((count % 5) - 2) * 4;
    return {
      x: clamp(50 + offset * 0.6, 20, 80),
      y: clamp(46 + offset * 1.4, 22, 74),
    };
  }, []);

  // --- Tool 1: Aa Text Actions ---
  const openNewTextTool = () => {
    setEditingTextId(null);
    setDraftText('');
    setDraftColor('#FFFFFF');
    setDraftBgStyle('none');
    setDraftFontStyle('modern');
    setDraftFontSize(28);
    setActiveTool('text');
  };

  const openEditExistingText = (item: StoryOverlayItem) => {
    setEditingTextId(item.id);
    setDraftText(item.text || '');
    setDraftColor(item.color || '#FFFFFF');
    setDraftBgStyle(item.bgStyle || 'none');
    setDraftFontStyle(item.fontStyle || 'modern');
    setDraftFontSize(item.fontSize || 28);
    setActiveTool('text');
  };

  const commitTextOverlay = () => {
    const trimmed = draftText.trim();
    if (editingTextId) {
      if (!trimmed) {
        setStoryOverlays((prev) => prev.filter((o) => o.id !== editingTextId));
      } else {
        setStoryOverlays((prev) =>
          prev.map((o) =>
            o.id === editingTextId
              ? {
                  ...o,
                  text: trimmed,
                  color: draftColor,
                  bgStyle: draftBgStyle,
                  fontStyle: draftFontStyle,
                  fontSize: draftFontSize,
                }
              : o
          )
        );
      }
    } else if (trimmed) {
      const pos = getStaggeredCenter(storyOverlays.length);
      const newItem: StoryOverlayItem = {
        id: `txt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: 'text',
        x: pos.x,
        y: pos.y,
        scale: 1,
        text: trimmed,
        color: draftColor,
        bgStyle: draftBgStyle,
        fontStyle: draftFontStyle,
        fontSize: draftFontSize,
      };
      setStoryOverlays((prev) => [...prev, newItem]);
    }
    setEditingTextId(null);
    setDraftText('');
    setActiveTool(null);
  };

  // --- Tool 2: Stickers Actions ---
  const addStickerOverlay = (sticker: string, kind: 'emoji' | 'time' | 'mood') => {
    const pos = getStaggeredCenter(storyOverlays.length);
    const newItem: StoryOverlayItem = {
      id: `stk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: 'sticker',
      x: pos.x,
      y: pos.y,
      scale: 1,
      sticker,
      stickerKind: kind,
    };
    setStoryOverlays((prev) => [...prev, newItem]);
    setActiveTool(null);
  };

  // --- Tool 4: @ Mention Actions ---
  const addMentionOverlay = (user: MentionUserCandidate) => {
    const pos = getStaggeredCenter(storyOverlays.length);
    const newItem: StoryOverlayItem = {
      id: `mnt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: 'mention',
      x: pos.x,
      y: pos.y,
      scale: 1,
      mentionedUserId: user.id,
      mentionedUsername: user.username,
      mentionedDisplayName: user.display_name,
      mentionedAvatar: user.avatar_url,
    };
    setStoryOverlays((prev) => [...prev, newItem]);
    setMentionQuery('');
    setActiveTool(null);
  };

  // --- Unified 60fps Overlay Drag, Pinch-to-Scale, Tap-to-Edit & Trash Drop-Zone ---
  const checkIfPointerOverTrash = (clientX: number, clientY: number): boolean => {
    const trashEl = trashZoneRef.current;
    if (!trashEl) return false;
    const rect = trashEl.getBoundingClientRect();
    const pad = 26;
    return (
      clientX >= rect.left - pad &&
      clientX <= rect.right + pad &&
      clientY >= rect.top - pad &&
      clientY <= rect.bottom + pad
    );
  };

  const handleOverlayPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    item: StoryOverlayItem
  ) => {
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}

    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 1) {
      setDraggingId(item.id);
      setIsOverTrash(false);
      gestureRef.current = {
        id: item.id,
        startClientX: e.clientX,
        startClientY: e.clientY,
        originX: item.x,
        originY: item.y,
        originScale: item.scale || 1,
        pinchStartDist: 0,
        movedDist: 0,
        startedAt: Date.now(),
      };
    } else if (activePointersRef.current.size >= 2 && gestureRef.current?.id === item.id) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      gestureRef.current.pinchStartDist = dist;
      gestureRef.current.originScale = item.scale || 1;
      gestureRef.current.movedDist = 100; // Pinch is never a tap
      setIsOverTrash(false);
    }
  };

  const handleOverlayPointerMove = (
    e: React.PointerEvent<HTMLDivElement>,
    item: StoryOverlayItem
  ) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.id !== item.id) return;
    if (!activePointersRef.current.has(e.pointerId)) return;

    e.stopPropagation();
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const stageEl = overlayStageRef.current;
    const rect = stageEl?.getBoundingClientRect();
    const stageW = Math.max(1, rect?.width || window.innerWidth || 390);
    const stageH = Math.max(1, rect?.height || window.innerHeight || 844);

    if (activePointersRef.current.size >= 2 && gesture.pinchStartDist > 0) {
      const pts = Array.from(activePointersRef.current.values());
      const currDist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const nextScale = clamp(
        gesture.originScale * (currDist / gesture.pinchStartDist),
        MIN_OVERLAY_SCALE,
        MAX_OVERLAY_SCALE
      );
      setStoryOverlays((prev) =>
        prev.map((o) => (o.id === item.id ? { ...o, scale: Number(nextScale.toFixed(3)) } : o))
      );
      return;
    }

    const dx = e.clientX - gesture.startClientX;
    const dy = e.clientY - gesture.startClientY;
    gesture.movedDist = Math.max(gesture.movedDist, Math.hypot(dx, dy));

    if (gesture.movedDist < 3) return;

    const nextX = clamp(gesture.originX + (dx / stageW) * 100, 6, 94);
    const nextY = clamp(gesture.originY + (dy / stageH) * 100, 8, 94);

    setStoryOverlays((prev) =>
      prev.map((o) =>
        o.id === item.id
          ? { ...o, x: Number(nextX.toFixed(2)), y: Number(nextY.toFixed(2)) }
          : o
      )
    );

    const overTrash = checkIfPointerOverTrash(e.clientX, e.clientY);
    setIsOverTrash((prev) => (prev !== overTrash ? overTrash : prev));
  };

  const handleOverlayPointerUp = (
    e: React.PointerEvent<HTMLDivElement>,
    item: StoryOverlayItem
  ) => {
    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {}

    activePointersRef.current.delete(e.pointerId);

    const gesture = gestureRef.current;
    if (!gesture || gesture.id !== item.id) return;

    if (activePointersRef.current.size > 0) {
      // Transition cleanly back to 1-finger drag after releasing 2nd finger
      const remaining = Array.from(activePointersRef.current.values())[0];
      gesture.startClientX = remaining.x;
      gesture.startClientY = remaining.y;
      gesture.originX = item.x;
      gesture.originY = item.y;
      gesture.pinchStartDist = 0;
      return;
    }

    const wasTap = gesture.movedDist < 6 && Date.now() - gesture.startedAt < 280;
    const droppedInTrash = !wasTap && checkIfPointerOverTrash(e.clientX, e.clientY);

    gestureRef.current = null;
    setDraggingId(null);
    setIsOverTrash(false);

    if (droppedInTrash) {
      setStoryOverlays((prev) => prev.filter((o) => o.id !== item.id));
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        try {
          navigator.vibrate(20);
        } catch {}
      }
      return;
    }

    if (wasTap && item.type === 'text') {
      openEditExistingText(item);
    }
  };

  const handleOverlayWheel = (e: React.WheelEvent<HTMLDivElement>, item: StoryOverlayItem) => {
    e.stopPropagation();
    const factor = e.deltaY < 0 ? 1.07 : 0.93;
    const nextScale = clamp((item.scale || 1) * factor, MIN_OVERLAY_SCALE, MAX_OVERLAY_SCALE);
    setStoryOverlays((prev) =>
      prev.map((o) => (o.id === item.id ? { ...o, scale: Number(nextScale.toFixed(3)) } : o))
    );
  };

  const handleTriggerPublish = () => {
    if (!file || isUploading || isCheckingModeration) return;
    const rect = (
      storyCanvasContainerRef.current || overlayStageRef.current
    )?.getBoundingClientRect();
    void onPublish({
      file,
      transform: { ...storyTransformRef.current },
      filterCss: activeFilterCss,
      overlays: storyOverlays,
      viewportWidth: rect?.width || window.innerWidth || 390,
      viewportHeight: rect?.height || window.innerHeight || 844,
    });
  };

  if (!isOpen || !file || !previewUrl) return null;

  // Live styling preview for the active Aa text input
  const resolvedDraftColor =
    draftBgStyle === 'white' && draftColor.toUpperCase() === '#FFFFFF' ? '#111111' : draftColor;
  const draftBgClass =
    draftBgStyle === 'dark'
      ? 'bg-black/55 backdrop-blur-md border border-white/15 px-4 py-2.5 rounded-2xl'
      : draftBgStyle === 'white'
        ? 'bg-white/95 px-4 py-2.5 rounded-2xl shadow-xl'
        : 'bg-transparent px-2 py-1';

  return createPortal(
    <div
      dir="rtl"
      className="fixed inset-0 z-[99999] bg-[#0a0a0c] overflow-hidden sm:rounded-[2.5rem] select-none font-sans"
    >
      {/* 1. MEDIA LAYER (Video or 120fps Transformable Photo with Live Filter) */}
      {isVideo ? (
        <video
          src={previewUrl}
          autoPlay
          loop
          muted
          playsInline
          style={{
            filter: activeFilterCss !== 'none' ? activeFilterCss : undefined,
          }}
          className="absolute inset-0 w-full h-full object-cover transition-[filter] duration-150"
        />
      ) : (
        <StoryTransformCanvas
          src={previewUrl}
          filterCss={activeFilterCss}
          transformRef={storyTransformRef}
          containerRef={storyCanvasContainerRef}
          disabled={Boolean(draggingId) || activeTool !== null}
        />
      )}

      {/* Measured Contrast Scrims */}
      <div className="absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-black/65 to-transparent pointer-events-none z-[12]" />
      <div className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-black/80 to-transparent pointer-events-none z-[12]" />

      {/* Dedicated Hidden Replacement Input (Triggered strictly from moderation rejection overlay) */}
      <input
        ref={replaceMediaInputRef}
        type="file"
        accept="image/*,video/*"
        className="hidden"
        onChange={(e) => {
          const nextFile = e.target.files?.[0];
          e.target.value = '';
          if (nextFile && onReplaceMedia) {
            onReplaceMedia(nextFile);
          }
        }}
      />

      {/* Centered "تغيير الصورة / تغيير الفيديو" Overlay — STRICTLY ONLY ON MODERATION REJECTION */}
      {isMediaRejected && onReplaceMedia && (
        <RejectedMediaOverlay
          isVideo={isVideo}
          onReplaceClick={() => replaceMediaInputRef.current?.click()}
          className="z-[25]"
        />
      )}

      {/* 2. TOP RIGHT CLOSE BUTTON */}
      {activeTool !== 'text' && (
        <div className="absolute top-12 right-5 z-30">
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق محرر القصة"
            className="w-11 h-11 bg-black/35 backdrop-blur-md rounded-full flex items-center justify-center text-white border border-white/20 shadow-lg hover:bg-black/55 active:scale-95 transition-all cursor-pointer"
          >
            <ArrowRightIcon className="w-6 h-6" />
          </button>
        </div>
      )}

      {/* 3. EXACT 4 LEFT-SIDE TOOLS (Aa, 😊, ✨, @) — ZERO FAKE BUTTONS, NO MUSIC */}
      {activeTool !== 'text' && !draggingId && (
        <div className="absolute top-36 left-3.5 z-30 flex flex-col gap-3.5 items-center">
          {/* Tool 1: Aa Text */}
          <button
            type="button"
            onClick={openNewTextTool}
            title="نص"
            aria-label="إضافة نص"
            className="w-12 h-12 rounded-full flex items-center justify-center text-white backdrop-blur-md border bg-black/30 border-white/15 hover:bg-black/45 transition-all active:scale-90 cursor-pointer"
          >
            <span className="font-serif text-2xl font-bold leading-none drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]">
              Aa
            </span>
          </button>

          {/* Tool 2: 😊 Stickers */}
          <button
            type="button"
            onClick={() => setActiveTool((prev) => (prev === 'stickers' ? null : 'stickers'))}
            title="ملصقات"
            aria-label="إضافة ملصق"
            className={`w-12 h-12 rounded-full flex items-center justify-center text-white backdrop-blur-md border transition-all active:scale-90 cursor-pointer ${
              activeTool === 'stickers'
                ? 'bg-white/25 border-white/60 shadow-[0_0_16px_rgba(255,255,255,0.35)]'
                : 'bg-black/30 border-white/15 hover:bg-black/45'
            }`}
          >
            <FaceSmileIcon className="w-7 h-7 drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]" />
          </button>

          {/* Tool 3: ✨ Filters */}
          <button
            type="button"
            onClick={() => setActiveTool((prev) => (prev === 'filters' ? null : 'filters'))}
            title="فلاتر"
            aria-label="فلاتر الألوان"
            className={`relative w-12 h-12 rounded-full flex items-center justify-center text-white backdrop-blur-md border transition-all active:scale-90 cursor-pointer ${
              activeTool === 'filters' || selectedFilterId !== 'original'
                ? 'bg-white/25 border-white/60 shadow-[0_0_16px_rgba(255,255,255,0.35)]'
                : 'bg-black/30 border-white/15 hover:bg-black/45'
            }`}
          >
            <SparklesIcon className="w-7 h-7 drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]" />
          </button>

          {/* Tool 4: @ Mentions */}
          <button
            type="button"
            onClick={() => setActiveTool((prev) => (prev === 'mentions' ? null : 'mentions'))}
            title="إشارة"
            aria-label="إشارة لمستخدم"
            className={`w-12 h-12 rounded-full flex items-center justify-center text-white backdrop-blur-md border transition-all active:scale-90 cursor-pointer ${
              activeTool === 'mentions'
                ? 'bg-white/25 border-white/60 shadow-[0_0_16px_rgba(255,255,255,0.35)]'
                : 'bg-black/30 border-white/15 hover:bg-black/45'
            }`}
          >
            <AtSymbolIcon className="w-7 h-7 drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]" />
          </button>
        </div>
      )}

      {/* 4. UNIFIED 60FPS DRAGGABLE & PINCH-SCALABLE OVERLAY LAYER */}
      <div
        ref={overlayStageRef}
        className="absolute inset-0 z-20 pointer-events-none overflow-hidden"
      >
        {storyOverlays.map((item) => {
          const isBeingDragged = draggingId === item.id;
          const visualScale = isBeingDragged && isOverTrash ? (item.scale || 1) * 0.72 : item.scale || 1;
          return (
            <div
              key={item.id}
              onPointerDown={(e) => handleOverlayPointerDown(e, item)}
              onPointerMove={(e) => handleOverlayPointerMove(e, item)}
              onPointerUp={(e) => handleOverlayPointerUp(e, item)}
              onPointerCancel={(e) => handleOverlayPointerUp(e, item)}
              onWheel={(e) => handleOverlayWheel(e, item)}
              style={{
                position: 'absolute',
                left: `${item.x}%`,
                top: `${item.y}%`,
                transform: `translate(-50%, -50%) scale(${visualScale})`,
                touchAction: 'none',
                opacity: isBeingDragged && isOverTrash ? 0.55 : 1,
              }}
              className={`pointer-events-auto cursor-grab active:cursor-grabbing select-none touch-none will-change-transform ${
                isBeingDragged ? 'z-50' : 'z-30'
              }`}
            >
              <StoryOverlayContent item={item} />
            </div>
          );
        })}
      </div>

      {/* 5. DRAG-TO-DELETE DROP ZONE (Visible ONLY while dragging an overlay) */}
      {draggingId && (
        <div className="pointer-events-none fixed inset-x-0 bottom-8 z-40 flex justify-center px-4">
          <div
            ref={trashZoneRef}
            className={`flex items-center gap-2 px-5 py-3 rounded-full backdrop-blur-xl border transition-all duration-150 ${
              isOverTrash
                ? 'bg-rose-600/90 border-rose-300 text-white scale-110 shadow-[0_0_28px_rgba(225,29,72,0.75)]'
                : 'bg-black/60 border-white/25 text-white/90 scale-100 shadow-xl'
            }`}
          >
            <TrashIcon className="w-5 h-5" />
            <span className="text-sm font-bold whitespace-nowrap">حذف 🗑️</span>
          </div>
        </div>
      )}

      {/* 6. TOOL 1 PANEL: Aa TEXT EDITOR OVERLAY */}
      {activeTool === 'text' && (
        <div
          className="absolute inset-0 z-[60] bg-black/70 backdrop-blur-md flex flex-col justify-between p-5 pt-12 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Top Bar */}
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={commitTextOverlay}
              className="px-5 py-2 min-h-[44px] rounded-full bg-white text-zinc-950 font-bold text-sm shadow-lg active:scale-95 transition-transform cursor-pointer"
            >
              تم
            </button>

            <span className="text-sm font-bold text-white/85">
              {editingTextId ? 'تعديل النص' : 'إضافة نص'}
            </span>

            <button
              type="button"
              onClick={() => {
                setEditingTextId(null);
                setDraftText('');
                setActiveTool(null);
              }}
              className="px-4 py-2 min-h-[44px] rounded-full bg-white/12 border border-white/15 text-white font-semibold text-sm hover:bg-white/20 active:scale-95 transition-all cursor-pointer"
            >
              إلغاء
            </button>
          </div>

          {/* Center Live Preview Input */}
          <div className="flex-1 flex items-center justify-center px-2">
            <textarea
              ref={textInputRef}
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              rows={2}
              dir="auto"
              placeholder="اكتب نصك هنا..."
              style={{
                color: resolvedDraftColor,
                fontSize: `${draftFontSize}px`,
                lineHeight: 1.25,
                textShadow:
                  draftBgStyle === 'none' ? '0 2px 10px rgba(0,0,0,0.8)' : undefined,
              }}
              className={`w-full max-w-md text-center outline-none resize-none placeholder:text-white/45 transition-all ${getStoryFontClass(
                draftFontStyle
              )} ${draftBgClass}`}
            />
          </div>

          {/* Bottom Controls: Size Slider, Font Weight, Background Style, Color Swatches */}
          <div className="w-full max-w-md mx-auto rounded-3xl bg-white/10 backdrop-blur-xl border border-white/15 p-4 space-y-3.5 shadow-2xl">
            {/* Compact Size Slider */}
            <div className="flex items-center gap-3">
              <span className="text-xs font-semibold text-white/80 shrink-0 w-10">الحجم</span>
              <input
                type="range"
                min={18}
                max={48}
                step={1}
                value={draftFontSize}
                onChange={(e) => setDraftFontSize(Number(e.target.value))}
                className="flex-1 accent-white h-1.5 bg-white/25 rounded-full cursor-pointer"
                aria-label="حجم الخط"
              />
              <span className="text-xs font-mono tabular-nums text-white/80 w-9 text-left shrink-0">
                {draftFontSize}
              </span>
            </div>

            {/* Font Weight/Style + Background Pill Style */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1 p-1 rounded-2xl bg-black/35 border border-white/10">
                {STORY_TEXT_FONT_STYLES.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setDraftFontStyle(f.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs transition-all cursor-pointer whitespace-nowrap ${
                      draftFontStyle === f.id
                        ? 'bg-white text-zinc-950 font-bold shadow-sm'
                        : 'text-white/80 hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 p-1 rounded-2xl bg-black/35 border border-white/10">
                {(
                  [
                    { id: 'none', label: 'بدون' },
                    { id: 'dark', label: 'داكن' },
                    { id: 'white', label: 'أبيض' },
                  ] as const
                ).map((bg) => (
                  <button
                    key={bg.id}
                    type="button"
                    onClick={() => setDraftBgStyle(bg.id)}
                    className={`px-2.5 py-1.5 rounded-xl text-xs transition-all cursor-pointer whitespace-nowrap ${
                      draftBgStyle === bg.id
                        ? 'bg-white text-zinc-950 font-bold shadow-sm'
                        : 'text-white/80 hover:text-white'
                    }`}
                  >
                    {bg.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 7 Color Swatches */}
            <div className="flex items-center justify-between gap-2 pt-1">
              {STORY_TEXT_COLORS.map((swatch) => {
                const isSelected = draftColor.toUpperCase() === swatch.hex.toUpperCase();
                return (
                  <button
                    key={swatch.id}
                    type="button"
                    onClick={() => setDraftColor(swatch.hex)}
                    title={swatch.label}
                    aria-label={swatch.label}
                    style={{ backgroundColor: swatch.hex }}
                    className={`w-9 h-9 rounded-full border-2 transition-transform cursor-pointer flex items-center justify-center ${
                      isSelected
                        ? 'border-white scale-115 shadow-[0_0_14px_rgba(255,255,255,0.65)]'
                        : 'border-white/35 hover:scale-105'
                    }`}
                  >
                    {isSelected && (
                      <CheckIcon
                        className={`w-4 h-4 stroke-[3] ${
                          swatch.hex === '#FFFFFF' || swatch.hex === '#FACC15'
                            ? 'text-zinc-950'
                            : 'text-white'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 7. TOOL 2 PANEL: 😊 STICKERS BOTTOM FROSTED SHEET */}
      {activeTool === 'stickers' && (
        <div
          className="absolute inset-0 z-[55] bg-black/40 backdrop-blur-[2px] flex items-end"
          onClick={() => setActiveTool(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg mx-auto rounded-t-3xl bg-[#121218]/90 backdrop-blur-2xl border-t border-white/15 px-5 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl space-y-5"
          >
            <div className="w-10 h-1.5 rounded-full bg-white/25 mx-auto" />

            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">ملصقات</h3>
              <button
                type="button"
                onClick={() => setActiveTool(null)}
                aria-label="إغلاق الملصقات"
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/15 text-white flex items-center justify-center cursor-pointer"
              >
                <XMarkIcon className="w-5 h-5" />
              </button>
            </div>

            {/* Category 1: Interactive Badges (Live Time + Moods) */}
            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-white/65">شارات تفاعلية</p>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => addStickerOverlay(liveTimeLabel, 'time')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-2xl bg-white/12 hover:bg-white/20 border border-white/20 text-white active:scale-95 transition-all cursor-pointer"
                >
                  <Clock className="w-4 h-4 text-sky-300" />
                  <span className="font-mono tabular-nums font-bold text-sm">{liveTimeLabel}</span>
                </button>

                {STORY_MOOD_STICKERS.map((mood) => (
                  <button
                    key={mood}
                    type="button"
                    onClick={() => addStickerOverlay(mood, 'mood')}
                    className="inline-flex items-center px-4 py-2.5 min-h-[44px] rounded-2xl bg-white/12 hover:bg-white/20 border border-white/20 text-white text-sm font-bold active:scale-95 transition-all cursor-pointer"
                  >
                    {mood}
                  </button>
                ))}
              </div>
            </div>

            {/* Category 2: Curated Expressive Emojis */}
            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-white/65">تعابير أنيقة</p>
              <div className="grid grid-cols-4 gap-2.5">
                {STORY_EMOJI_STICKERS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => addStickerOverlay(emoji, 'emoji')}
                    className="h-14 rounded-2xl bg-white/8 hover:bg-white/16 border border-white/10 flex items-center justify-center text-3xl active:scale-90 transition-all cursor-pointer"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 8. TOOL 3 PANEL: ✨ LIVE FILTERS HORIZONTAL FROSTED STRIP */}
      {activeTool === 'filters' && !draggingId && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-24 inset-x-3 z-40 max-w-xl mx-auto rounded-3xl bg-black/60 backdrop-blur-2xl border border-white/15 p-3 shadow-2xl"
        >
          <div className="flex items-center justify-between px-1.5 pb-2">
            <span className="text-xs font-bold text-white/90">
              فلاتر الألوان · {activeFilterObj.label}
            </span>
            <button
              type="button"
              onClick={() => setActiveTool(null)}
              className="text-xs font-bold text-white/85 hover:text-white px-2.5 py-1 rounded-full bg-white/15 cursor-pointer"
            >
              تم
            </button>
          </div>

          <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-0.5">
            {STORY_FILTERS.map((preset) => {
              const isActive = selectedFilterId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setSelectedFilterId(preset.id)}
                  className="flex flex-col items-center gap-1.5 shrink-0 cursor-pointer group focus:outline-none"
                >
                  <div
                    className={`w-16 h-16 rounded-2xl overflow-hidden border-2 transition-all ${
                      isActive
                        ? 'border-white scale-105 shadow-[0_0_14px_rgba(255,255,255,0.45)]'
                        : 'border-white/20 opacity-85 group-hover:opacity-100'
                    }`}
                  >
                    {isVideo ? (
                      <video
                        src={previewUrl}
                        muted
                        playsInline
                        style={{ filter: preset.css !== 'none' ? preset.css : undefined }}
                        className="w-full h-full object-cover pointer-events-none"
                      />
                    ) : (
                      <img
                        src={previewUrl}
                        alt={preset.label}
                        style={{ filter: preset.css !== 'none' ? preset.css : undefined }}
                        className="w-full h-full object-cover pointer-events-none"
                      />
                    )}
                  </div>
                  <span
                    className={`text-[11px] whitespace-nowrap transition-colors ${
                      isActive ? 'text-white font-bold' : 'text-white/70 font-medium'
                    }`}
                  >
                    {preset.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 9. TOOL 4 PANEL: @ REAL SUPABASE USER MENTION SEARCH SHEET */}
      {activeTool === 'mentions' && (
        <div
          className="absolute inset-0 z-[55] bg-black/45 backdrop-blur-[2px] flex items-end"
          onClick={() => setActiveTool(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg mx-auto rounded-t-3xl bg-[#121218]/92 backdrop-blur-2xl border-t border-white/15 px-5 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl flex flex-col max-h-[68dvh]"
          >
            <div className="w-10 h-1.5 rounded-full bg-white/25 mx-auto mb-3 shrink-0" />

            <div className="flex items-center justify-between mb-3 shrink-0">
              <h3 className="text-base font-bold text-white">إشارة لمستخدم (@)</h3>
              <button
                type="button"
                onClick={() => setActiveTool(null)}
                aria-label="إغلاق الإشارات"
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/15 text-white flex items-center justify-center cursor-pointer"
              >
                <XMarkIcon className="w-5 h-5" />
              </button>
            </div>

            {/* Live Search Input */}
            <div className="relative mb-3 shrink-0">
              <MagnifyingGlassIcon className="w-5 h-5 text-white/55 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={mentionInputRef}
                type="text"
                value={mentionQuery}
                onChange={(e) => setMentionQuery(e.target.value)}
                placeholder="ابحث باسم المستخدم..."
                dir="auto"
                className="w-full h-11 rounded-2xl bg-white/10 border border-white/15 pr-11 pl-4 text-sm text-white placeholder:text-white/45 focus:outline-none focus:border-white/40"
              />
            </div>

            {/* Results List */}
            <div className="flex-1 overflow-y-auto space-y-1.5 min-h-[180px] pr-0.5">
              {isSearchingMentions ? (
                <div className="flex items-center justify-center gap-2 py-10 text-white/70 text-sm">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري البحث في الحسابات...</span>
                </div>
              ) : mentionResults.length === 0 ? (
                <div className="text-center py-10 text-white/55 text-sm">
                  لم يتم العثور على مستخدمين مطابقين
                </div>
              ) : (
                mentionResults.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => addMentionOverlay(u)}
                    className="w-full flex items-center gap-3 px-3 py-2.5 min-h-[56px] rounded-2xl hover:bg-white/10 active:bg-white/15 transition-colors text-right cursor-pointer"
                  >
                    <img
                      src={getAvatarOrDefault(u.avatar_url)}
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        e.currentTarget.src = DEFAULT_USER_AVATAR_SVG;
                      }}
                      alt={u.username}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-full object-cover border border-white/20 shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-bold text-white truncate">
                        {u.display_name || u.username}
                      </div>
                      <div dir="ltr" className="text-xs text-white/60 truncate text-right">
                        @{u.username}
                      </div>
                    </div>
                    <span className="text-xs font-bold text-white/85 px-3 py-1.5 rounded-full bg-white/12 border border-white/15 shrink-0">
                      إشارة
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 10. CONNECTED BOTTOM PUBLISH BAR */}
      {activeTool !== 'text' && !draggingId && (
        <div className="absolute bottom-6 left-0 w-full px-4 z-30 flex justify-between items-center">
          <button
            type="button"
            onClick={handleTriggerPublish}
            disabled={isUploading || isCheckingModeration}
            aria-label="نشر القصة"
            className="w-12 h-12 bg-blue-600 hover:bg-blue-500 rounded-full flex items-center justify-center text-white shadow-lg transition-transform hover:scale-105 active:scale-95 disabled:opacity-50 cursor-pointer"
          >
            <ChevronLeftIcon className="w-6 h-6" />
          </button>

          <button
            type="button"
            onClick={handleTriggerPublish}
            disabled={isUploading || isCheckingModeration}
            className="bg-gray-900/80 backdrop-blur-md hover:bg-gray-900 text-white rounded-full px-5 py-2.5 text-[15px] font-semibold flex flex-col items-stretch gap-1.5 transition-colors border border-white/10 shadow-xl disabled:opacity-75 cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <span className="tabular-nums">
                {isCheckingModeration
                  ? `جاري الفحص الأمني ${Math.min(100, Math.max(0, Math.round(moderationProgress)))}%`
                  : isUploading
                    ? 'جاري الرفع...'
                    : 'قصتك'}
              </span>
              <img
                src={getAvatarOrDefault(currentUserAvatar)}
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = DEFAULT_USER_AVATAR_SVG;
                }}
                className="w-7 h-7 rounded-full object-cover"
                alt="avatar"
              />
            </div>
            {isCheckingModeration && (
              <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] transition-all duration-200 ease-out"
                  style={{ width: `${Math.min(100, Math.max(0, Math.round(moderationProgress)))}%` }}
                />
              </div>
            )}
          </button>
        </div>
      )}
    </div>,
    document.body
  );
};

export default StoryEditorOverlay;
