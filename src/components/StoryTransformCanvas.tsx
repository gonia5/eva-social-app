import React, { useEffect, useRef } from 'react';
import {
  BishoPhotoBakeOptions,
  applyBishoGradeToComposedCanvas,
} from '../lib/bishoSignatureEffects';

export interface StoryImageTransform {
  x: number;
  y: number;
  scale: number;
  rotate: number;
}

export const DEFAULT_STORY_TRANSFORM: StoryImageTransform = {
  x: 0,
  y: 0,
  scale: 1,
  rotate: 0,
};

export interface StoryTextOverlayItem {
  id: number | string;
  text: string;
  x: number;
  y: number;
  color?: string;
  fontSize?: number;
}

const MIN_SCALE = 0.35;
const MAX_SCALE = 4.5;
const CENTER_SNAP_THRESHOLD_PX = 8;
const ROTATION_SNAP_THRESHOLD_DEG = 3.5;

const clampScale = (s: number): number => Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));

const normalizeAngleDeg = (deg: number): number => {
  let a = deg % 360;
  if (a > 180) a -= 360;
  if (a < -180) a += 360;
  return a;
};

const snapRotationIfClose = (deg: number): number => {
  const normalized = normalizeAngleDeg(deg);
  const cardinalAngles = [0, 90, -90, 180, -180];
  for (const target of cardinalAngles) {
    if (Math.abs(normalized - target) <= ROTATION_SNAP_THRESHOLD_DEG) {
      return target === -180 ? 180 : target;
    }
  }
  return normalized;
};

/**
 * Exact WYSIWYG 9:16 (1080x1920) Story Frame Renderer.
 * Draws the aesthetic blurred ambient background first, then applies the exact
 * translate, scale, and rotate values of the user's photo, plus any text overlays,
 * and exports a crisp JPEG File (quality 0.9).
 */
export async function renderComposedStoryFrame({
  imageSource,
  transform,
  viewportWidth,
  viewportHeight,
  texts = [],
  bishoGrade,
}: {
  imageSource: File | Blob | string;
  transform: StoryImageTransform;
  viewportWidth: number;
  viewportHeight: number;
  texts?: StoryTextOverlayItem[];
  bishoGrade?: BishoPhotoBakeOptions;
}): Promise<File> {
  const OUT_W = 1080;
  const OUT_H = 1920;
  const vw = Math.max(1, viewportWidth || window.innerWidth || 390);
  const vh = Math.max(1, viewportHeight || window.innerHeight || 844);

  const loadImage = (): Promise<{ img: HTMLImageElement; cleanup: () => void }> =>
    new Promise((resolve, reject) => {
      const img = new Image();
      let objectUrl: string | null = null;
      if (typeof imageSource === 'string') {
        if (!imageSource.startsWith('data:') && !imageSource.startsWith('blob:')) {
          img.crossOrigin = 'anonymous';
        }
        img.src = imageSource;
      } else {
        objectUrl = URL.createObjectURL(imageSource);
        img.src = objectUrl;
      }

      const cleanup = () => {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
      };

      img.onload = () => resolve({ img, cleanup });
      img.onerror = () => {
        cleanup();
        reject(new Error('Failed to load story image for WYSIWYG export'));
      };
    });

  const { img, cleanup } = await loadImage();

  try {
    const natW = Math.max(1, img.naturalWidth);
    const natH = Math.max(1, img.naturalHeight);

    const canvas = document.createElement('canvas');
    canvas.width = OUT_W;
    canvas.height = OUT_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable');
    }

    // 1. Dark radial fallback gradient (#0a0a0c)
    const radialGrad = ctx.createRadialGradient(
      OUT_W / 2,
      OUT_H / 2,
      OUT_W * 0.08,
      OUT_W / 2,
      OUT_H / 2,
      OUT_H * 0.72
    );
    radialGrad.addColorStop(0, '#181424');
    radialGrad.addColorStop(1, '#0a0a0c');
    ctx.fillStyle = radialGrad;
    ctx.fillRect(0, 0, OUT_W, OUT_H);

    // 2. Soft-blurred ambient background image (cover-fit + oversized to avoid edge bleed)
    ctx.save();
    const coverScale = Math.max(OUT_W / natW, OUT_H / natH) * 1.18;
    const bgW = natW * coverScale;
    const bgH = natH * coverScale;
    ctx.filter = 'blur(44px) brightness(0.58) saturate(1.2)';
    ctx.drawImage(img, (OUT_W - bgW) / 2, (OUT_H - bgH) / 2, bgW, bgH);
    ctx.restore();

    // Subtle dark vignette over ambient layer for readability
    ctx.fillStyle = 'rgba(10, 10, 12, 0.22)';
    ctx.fillRect(0, 0, OUT_W, OUT_H);

    // 3. Exact WYSIWYG foreground image placement (matching object-contain + transform)
    const fitScaleView = Math.min(vw / natW, vh / natH);
    const fitScaleOut = Math.min(OUT_W / natW, OUT_H / natH);
    const drawW = natW * fitScaleOut;
    const drawH = natH * fitScaleOut;

    // Map viewport pixel offsets into 1080x1920 coordinates proportionally
    const posRatio = fitScaleView > 0 ? fitScaleOut / fitScaleView : OUT_W / vw;
    const tx = (transform.x || 0) * posRatio;
    const ty = (transform.y || 0) * posRatio;
    const scale = clampScale(transform.scale || 1);
    const rotateRad = ((transform.rotate || 0) * Math.PI) / 180;

    ctx.save();
    ctx.translate(OUT_W / 2 + tx, OUT_H / 2 + ty);
    ctx.rotate(rotateRad);
    ctx.scale(scale, scale);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();

    // 3.5. Bake BISHO Signature Pro Color Grading + optional BISHO Studio Frame into the 1080x1920 frame
    if (bishoGrade && (bishoGrade.filterId !== 'natural' || bishoGrade.studioFrame)) {
      applyBishoGradeToComposedCanvas(ctx, OUT_W, OUT_H, bishoGrade);
    }

    // 4. Optional text overlays (exact center-relative placement)
    if (texts.length > 0) {
      const scaleX = OUT_W / vw;
      const scaleY = OUT_H / vh;
      for (const item of texts) {
        const fontSize = Math.round((item.fontSize || 30) * Math.max(scaleX, scaleY));
        ctx.save();
        ctx.font = `bold ${fontSize}px sans-serif`;
        ctx.fillStyle = item.color || '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
        ctx.shadowBlur = Math.round(fontSize * 0.25);
        ctx.shadowOffsetY = Math.round(fontSize * 0.08);
        ctx.fillText(item.text, OUT_W / 2 + item.x * scaleX, OUT_H / 2 + item.y * scaleY);
        ctx.restore();
      }
    }

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Failed to export story JPEG blob'))),
        'image/jpeg',
        0.9
      );
    });

    return new File([blob], `story_${Date.now()}.jpg`, { type: 'image/jpeg' });
  } finally {
    cleanup();
  }
}

interface StoryTransformCanvasProps {
  src: string;
  alt?: string;
  /** Live CSS visual filter applied to the story photo */
  filterCss?: string;
  /** Mutable ref synced synchronously on every frame so publish always reads exact latest values */
  transformRef: React.MutableRefObject<StoryImageTransform>;
  /** Container ref exposed so parent can measure viewport rect for WYSIWYG export */
  containerRef?: React.RefObject<HTMLDivElement | null>;
  /** Optional callback synced on gesture end (never fires during active 120fps move frames) */
  onTransformEnd?: (transform: StoryImageTransform) => void;
  /** Disable gestures temporarily (e.g. while dragging a text overlay or typing) */
  disabled?: boolean;
}

export const StoryTransformCanvas: React.FC<StoryTransformCanvasProps> = ({
  src,
  alt = 'Story Preview',
  filterCss,
  transformRef,
  containerRef: externalContainerRef,
  onTransformEnd,
  disabled = false,
}) => {
  const internalContainerRef = useRef<HTMLDivElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const vGuideRef = useRef<HTMLDivElement | null>(null);
  const hGuideRef = useRef<HTMLDivElement | null>(null);
  const onTransformEndRef = useRef(onTransformEnd);
  onTransformEndRef.current = onTransformEnd;
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;

  const setCombinedContainerRef = (el: HTMLDivElement | null) => {
    internalContainerRef.current = el;
    if (externalContainerRef) {
      (externalContainerRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
    }
  };

  // Apply GPU transform directly to DOM node (zero React re-renders during 120fps gestures)
  const applyTransformToDom = (t: StoryImageTransform, animate = false) => {
    const imgEl = imageRef.current;
    if (!imgEl) return;
    if (animate) {
      imgEl.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
      window.setTimeout(() => {
        if (imageRef.current) {
          imageRef.current.style.transition = '';
        }
      }, 235);
    } else if (imgEl.style.transition) {
      imgEl.style.transition = '';
    }
    imgEl.style.transform = `translate3d(${t.x}px, ${t.y}px, 0) scale(${t.scale}) rotate(${t.rotate}deg)`;
  };

  const setGuidesVisibility = (showVertical: boolean, showHorizontal: boolean) => {
    if (vGuideRef.current) {
      vGuideRef.current.style.opacity = showVertical ? '1' : '0';
    }
    if (hGuideRef.current) {
      hGuideRef.current.style.opacity = showHorizontal ? '1' : '0';
    }
  };

  // Reset transform smoothly when source image changes
  useEffect(() => {
    transformRef.current = { ...DEFAULT_STORY_TRANSFORM };
    applyTransformToDom(transformRef.current, false);
    setGuidesVisibility(false, false);
  }, [src, transformRef]);

  useEffect(() => {
    const el = internalContainerRef.current;
    if (!el) return;

    let isPanningTouch = false;
    let isPinching = false;
    let isMouseDragging = false;

    let panStartX = 0;
    let panStartY = 0;
    let originX = 0;
    let originY = 0;

    let pinchStartDist = 1;
    let pinchStartAngle = 0;
    let pinchStartMidX = 0;
    let pinchStartMidY = 0;
    let pinchOriginScale = 1;
    let pinchOriginRotate = 0;
    let pinchOriginX = 0;
    let pinchOriginY = 0;

    let lastTapTime = 0;
    let lastTapX = 0;
    let lastTapY = 0;
    let wheelTimer: number | null = null;

    const resetWithAnimation = () => {
      transformRef.current = { ...DEFAULT_STORY_TRANSFORM };
      applyTransformToDom(transformRef.current, true);
      setGuidesVisibility(false, false);
      onTransformEndRef.current?.({ ...transformRef.current });
    };

    const getTouchMetrics = (t1: Touch, t2: Touch) => {
      const dx = t2.clientX - t1.clientX;
      const dy = t2.clientY - t1.clientY;
      return {
        dist: Math.max(1, Math.hypot(dx, dy)),
        angle: (Math.atan2(dy, dx) * 180) / Math.PI,
        midX: (t1.clientX + t2.clientX) / 2,
        midY: (t1.clientY + t2.clientY) / 2,
      };
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (disabledRef.current) return;
      if (e.touches.length === 1) {
        const touch = e.touches[0];
        const now = Date.now();
        const dt = now - lastTapTime;
        const distFromLast = Math.hypot(touch.clientX - lastTapX, touch.clientY - lastTapY);

        if (dt > 0 && dt < 280 && distFromLast < 28) {
          e.preventDefault();
          lastTapTime = 0;
          isPanningTouch = false;
          isPinching = false;
          resetWithAnimation();
          return;
        }

        lastTapTime = now;
        lastTapX = touch.clientX;
        lastTapY = touch.clientY;

        isPanningTouch = true;
        isPinching = false;
        panStartX = touch.clientX;
        panStartY = touch.clientY;
        originX = transformRef.current.x;
        originY = transformRef.current.y;
      } else if (e.touches.length >= 2) {
        e.preventDefault();
        lastTapTime = 0;
        isPanningTouch = false;
        isPinching = true;
        const m = getTouchMetrics(e.touches[0], e.touches[1]);
        pinchStartDist = m.dist;
        pinchStartAngle = m.angle;
        pinchStartMidX = m.midX;
        pinchStartMidY = m.midY;
        pinchOriginScale = transformRef.current.scale;
        pinchOriginRotate = transformRef.current.rotate;
        pinchOriginX = transformRef.current.x;
        pinchOriginY = transformRef.current.y;
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (disabledRef.current) return;
      if (isPinching && e.touches.length >= 2) {
        e.preventDefault();
        const m = getTouchMetrics(e.touches[0], e.touches[1]);
        const nextScale = clampScale(pinchOriginScale * (m.dist / pinchStartDist));
        const angleDelta = m.angle - pinchStartAngle;
        const nextRotate = snapRotationIfClose(pinchOriginRotate + angleDelta);
        let nextX = pinchOriginX + (m.midX - pinchStartMidX);
        let nextY = pinchOriginY + (m.midY - pinchStartMidY);

        const snapX = Math.abs(nextX) <= CENTER_SNAP_THRESHOLD_PX;
        const snapY = Math.abs(nextY) <= CENTER_SNAP_THRESHOLD_PX;
        if (snapX) nextX = 0;
        if (snapY) nextY = 0;

        transformRef.current = { x: nextX, y: nextY, scale: nextScale, rotate: nextRotate };
        applyTransformToDom(transformRef.current, false);
        setGuidesVisibility(snapX, snapY);
      } else if (isPanningTouch && e.touches.length === 1) {
        e.preventDefault();
        const touch = e.touches[0];
        let nextX = originX + (touch.clientX - panStartX);
        let nextY = originY + (touch.clientY - panStartY);

        const snapX = Math.abs(nextX) <= CENTER_SNAP_THRESHOLD_PX;
        const snapY = Math.abs(nextY) <= CENTER_SNAP_THRESHOLD_PX;
        if (snapX) nextX = 0;
        if (snapY) nextY = 0;

        transformRef.current = {
          ...transformRef.current,
          x: nextX,
          y: nextY,
        };
        applyTransformToDom(transformRef.current, false);
        setGuidesVisibility(snapX, snapY);
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (e.touches.length === 1 && isPinching) {
        // Transition seamlessly from 2-finger pinch to 1-finger pan
        isPinching = false;
        isPanningTouch = true;
        panStartX = e.touches[0].clientX;
        panStartY = e.touches[0].clientY;
        originX = transformRef.current.x;
        originY = transformRef.current.y;
        return;
      }

      if (e.touches.length === 0) {
        const hadGesture = isPanningTouch || isPinching;
        isPanningTouch = false;
        isPinching = false;
        setGuidesVisibility(false, false);
        if (hadGesture) {
          onTransformEndRef.current?.({ ...transformRef.current });
        }
      }
    };

    // Desktop Mouse Drag + Double-Click Reset + Scroll-Wheel Zoom
    const handleMouseDown = (e: MouseEvent) => {
      if (disabledRef.current || e.button !== 0) return;
      e.preventDefault();
      isMouseDragging = true;
      panStartX = e.clientX;
      panStartY = e.clientY;
      originX = transformRef.current.x;
      originY = transformRef.current.y;
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (!isMouseDragging || disabledRef.current) return;
      let nextX = originX + (e.clientX - panStartX);
      let nextY = originY + (e.clientY - panStartY);

      const snapX = Math.abs(nextX) <= CENTER_SNAP_THRESHOLD_PX;
      const snapY = Math.abs(nextY) <= CENTER_SNAP_THRESHOLD_PX;
      if (snapX) nextX = 0;
      if (snapY) nextY = 0;

      transformRef.current = {
        ...transformRef.current,
        x: nextX,
        y: nextY,
      };
      applyTransformToDom(transformRef.current, false);
      setGuidesVisibility(snapX, snapY);
    };

    const handleMouseUp = () => {
      if (!isMouseDragging) return;
      isMouseDragging = false;
      setGuidesVisibility(false, false);
      onTransformEndRef.current?.({ ...transformRef.current });
    };

    const handleDoubleClick = (e: MouseEvent) => {
      if (disabledRef.current) return;
      e.preventDefault();
      resetWithAnimation();
    };

    const handleWheel = (e: WheelEvent) => {
      if (disabledRef.current) return;
      e.preventDefault();
      const zoomFactor = e.deltaY < 0 ? 1.08 : 0.925;
      const nextScale = clampScale(transformRef.current.scale * zoomFactor);
      transformRef.current = {
        ...transformRef.current,
        scale: nextScale,
      };
      applyTransformToDom(transformRef.current, false);
      if (wheelTimer !== null) window.clearTimeout(wheelTimer);
      wheelTimer = window.setTimeout(() => {
        wheelTimer = null;
        onTransformEndRef.current?.({ ...transformRef.current });
      }, 120);
    };

    el.addEventListener('touchstart', handleTouchStart, { passive: false });
    el.addEventListener('touchmove', handleTouchMove, { passive: false });
    el.addEventListener('touchend', handleTouchEnd, { passive: true });
    el.addEventListener('touchcancel', handleTouchEnd, { passive: true });
    el.addEventListener('mousedown', handleMouseDown);
    el.addEventListener('dblclick', handleDoubleClick);
    el.addEventListener('wheel', handleWheel, { passive: false });
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      el.removeEventListener('touchstart', handleTouchStart);
      el.removeEventListener('touchmove', handleTouchMove);
      el.removeEventListener('touchend', handleTouchEnd);
      el.removeEventListener('touchcancel', handleTouchEnd);
      el.removeEventListener('mousedown', handleMouseDown);
      el.removeEventListener('dblclick', handleDoubleClick);
      el.removeEventListener('wheel', handleWheel);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      if (wheelTimer !== null) window.clearTimeout(wheelTimer);
    };
  }, [transformRef]);

  return (
    <div
      ref={setCombinedContainerRef}
      style={{ touchAction: 'none', userSelect: 'none' }}
      className="absolute inset-0 z-0 overflow-hidden bg-[radial-gradient(circle_at_center,#181424_0%,#0a0a0c_100%)] flex items-center justify-center cursor-grab active:cursor-grabbing touch-none select-none"
    >
      {/* Dynamic Aesthetic Blurred Ambient Background Layer */}
      <img
        src={src}
        alt=""
        aria-hidden="true"
        draggable={false}
        style={
          filterCss && filterCss !== 'none'
            ? { filter: `${filterCss} blur(36px) brightness(0.65) saturate(1.2)` }
            : undefined
        }
        className={`pointer-events-none select-none absolute inset-0 w-full h-full object-cover scale-110 opacity-55 ${
          filterCss && filterCss !== 'none' ? '' : 'blur-2xl brightness-75 saturate-125'
        }`}
      />
      <div
        className="pointer-events-none absolute inset-0 bg-[#0a0a0c]/20"
        aria-hidden="true"
      />

      {/* GPU-Accelerated Movable / Scalable / Rotatable Foreground Photo */}
      <img
        ref={imageRef}
        src={src}
        alt={alt}
        draggable={false}
        className="relative z-10 w-full h-full object-contain pointer-events-none select-none will-change-transform origin-center transition-[filter] duration-150"
        style={{
          transform: 'translate3d(0px, 0px, 0) scale(1) rotate(0deg)',
          filter: filterCss && filterCss !== 'none' ? filterCss : undefined,
        }}
      />

      {/* Subtle Instagram-Style Center Snap Guidelines (DOM opacity toggled directly — zero re-renders) */}
      <div
        ref={vGuideRef}
        aria-hidden="true"
        className="pointer-events-none absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-[1.5px] bg-violet-400/60 shadow-[0_0_8px_rgba(167,139,250,0.65)] z-[15] transition-opacity duration-100"
        style={{ opacity: 0 }}
      />
      <div
        ref={hGuideRef}
        aria-hidden="true"
        className="pointer-events-none absolute left-0 right-0 top-1/2 -translate-y-1/2 h-[1.5px] bg-violet-400/60 shadow-[0_0_8px_rgba(167,139,250,0.65)] z-[15] transition-opacity duration-100"
        style={{ opacity: 0 }}
      />
    </div>
  );
};

export default StoryTransformCanvas;
