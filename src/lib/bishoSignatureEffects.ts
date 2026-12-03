// BISHO Signature Pro Color Grading & Live Visual Effects Engine (60fps GPU-friendly Canvas 2D)

export type BishoFilterId =
  | 'natural'
  | 'bisho_aura'
  | 'bisho_velvet'
  | 'bisho_cyber'
  | 'bisho_prism'
  | 'bisho_noir_plus'
  | 'cinematic'
  | 'warm'
  | 'cool';

export type BishoLiveEffectId =
  | 'none'
  | 'studio_frame'
  | 'pro_mist'
  | 'bokeh_dust'
  | 'crystal_prism'
  | 'bisho_pulse';

export interface BishoFilterDefinition {
  id: BishoFilterId;
  label: string;
  shortLabel: string;
  isSignature: boolean;
  swatchGradient: string;
  ringGlow: string;
  accentDot?: string;
}

export interface BishoLiveEffectDefinition {
  id: BishoLiveEffectId;
  label: string;
  shortLabel: string;
  emoji: string;
  swatchGradient: string;
}

export interface SourceCropRect {
  sx: number;
  sy: number;
  cropW: number;
  cropH: number;
}

export const BISHO_SIGNATURE_FILTERS: BishoFilterDefinition[] = [
  {
    id: 'natural',
    label: 'طبيعي',
    shortLabel: 'طبيعي',
    isSignature: false,
    swatchGradient: 'from-zinc-400 via-zinc-500 to-zinc-700',
    ringGlow: 'rgba(255,255,255,0.45)',
  },
  {
    id: 'bisho_aura',
    label: 'هالة بيشو',
    shortLabel: 'هالة بيشو',
    isSignature: true,
    swatchGradient: 'from-fuchsia-400 via-purple-600 to-indigo-950',
    ringGlow: 'rgba(192,132,252,0.65)',
    accentDot: '#E879F9',
  },
  {
    id: 'bisho_velvet',
    label: 'مخمل بيشو',
    shortLabel: 'مخمل بيشو',
    isSignature: true,
    swatchGradient: 'from-amber-200 via-violet-700 to-slate-950',
    ringGlow: 'rgba(167,139,250,0.65)',
    accentDot: '#C4B5FD',
  },
  {
    id: 'bisho_cyber',
    label: 'سايبر بيشو',
    shortLabel: 'سايبر',
    isSignature: true,
    swatchGradient: 'from-cyan-300 via-violet-500 to-fuchsia-600',
    ringGlow: 'rgba(34,211,238,0.65)',
    accentDot: '#22D3EE',
  },
  {
    id: 'bisho_prism',
    label: 'منشور بيشو',
    shortLabel: 'منشور',
    isSignature: true,
    swatchGradient: 'from-pink-200 via-purple-300 to-indigo-500',
    ringGlow: 'rgba(232,121,249,0.6)',
    accentDot: '#F0ABFC',
  },
  {
    id: 'bisho_noir_plus',
    label: 'نوار بيشو',
    shortLabel: 'نوار+',
    isSignature: true,
    swatchGradient: 'from-zinc-100 via-slate-400 to-zinc-950',
    ringGlow: 'rgba(228,228,231,0.55)',
    accentDot: '#E4E4E7',
  },
];

export const ALL_BISHO_CAMERA_FILTERS: BishoFilterDefinition[] = [
  ...BISHO_SIGNATURE_FILTERS,
  {
    id: 'cinematic',
    label: 'سينمائي',
    shortLabel: 'سينمائي',
    isSignature: false,
    swatchGradient: 'from-amber-600 via-stone-700 to-cyan-900',
    ringGlow: 'rgba(251,191,36,0.5)',
  },
  {
    id: 'warm',
    label: 'دافئ',
    shortLabel: 'دافئ',
    isSignature: false,
    swatchGradient: 'from-amber-300 via-orange-500 to-rose-500',
    ringGlow: 'rgba(251,146,60,0.55)',
  },
  {
    id: 'cool',
    label: 'بارد',
    shortLabel: 'بارد',
    isSignature: false,
    swatchGradient: 'from-sky-300 via-cyan-500 to-indigo-600',
    ringGlow: 'rgba(56,189,248,0.55)',
  },
];

export const BISHO_LIVE_EFFECTS: BishoLiveEffectDefinition[] = [
  {
    id: 'none',
    label: 'بدون',
    shortLabel: 'بدون',
    emoji: '⊘',
    swatchGradient: 'from-zinc-600 to-zinc-800',
  },
  {
    id: 'studio_frame',
    label: 'إطار بيشو',
    shortLabel: 'إطار بيشو',
    emoji: '🖼️',
    swatchGradient: 'from-violet-600 via-purple-700 to-zinc-900',
  },
  {
    id: 'pro_mist',
    label: 'توهّج العدسة',
    shortLabel: 'توهّج',
    emoji: '✨',
    swatchGradient: 'from-amber-100 via-purple-300 to-indigo-700',
  },
  {
    id: 'bokeh_dust',
    label: 'غبار النيون',
    shortLabel: 'غبار نيون',
    emoji: '🌌',
    swatchGradient: 'from-fuchsia-500 via-purple-600 to-slate-900',
  },
  {
    id: 'crystal_prism',
    label: 'انعكاس الكريستال',
    shortLabel: 'كريستال',
    emoji: '💎',
    swatchGradient: 'from-cyan-300 via-fuchsia-400 to-purple-600',
  },
  {
    id: 'bisho_pulse',
    label: 'نبض بيشو',
    shortLabel: 'نبض بيشو',
    emoji: '⚡',
    swatchGradient: 'from-purple-500 via-pink-500 to-cyan-400',
  },
];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/**
 * Builds an intensity-interpolated CSS filter string that preserves natural skin clarity
 * while scaling smoothly from 0% (neutral) to 100% (full BISHO grade).
 */
export function buildBishoBaseCssFilter(
  filterId: BishoFilterId,
  intensity01: number,
  exposure = 0
): string {
  const k = clamp01(intensity01);
  const expBright = Math.abs(exposure) > 0.02 ? 1 + exposure * 0.42 : 1;

  if (filterId === 'natural' || k <= 0.005) {
    return expBright !== 1 ? `brightness(${expBright.toFixed(2)})` : 'none';
  }

  let contrast = 1;
  let saturate = 1;
  let brightness = 1;
  let sepia = 0;
  let grayscale = 0;
  let hueRotate = 0;

  switch (filterId) {
    case 'bisho_aura':
      // Deep nocturnal contrast with gentle face lift, skin-safe saturation
      contrast = lerp(1, 1.14, k);
      saturate = lerp(1, 1.12, k);
      brightness = lerp(1, 1.03, k);
      hueRotate = lerp(0, -4, k);
      break;
    case 'bisho_velvet':
      // Smooth rich contrast + warm natural skin undertones
      contrast = lerp(1, 1.1, k);
      saturate = lerp(1, 1.08, k);
      brightness = lerp(1, 1.02, k);
      sepia = lerp(0, 0.08, k);
      break;
    case 'bisho_cyber':
      // Crisp futuristic contrast & vivid cyan-violet clarity
      contrast = lerp(1, 1.18, k);
      saturate = lerp(1, 1.24, k);
      brightness = lerp(1, 1.02, k);
      hueRotate = lerp(0, 6, k);
      break;
    case 'bisho_prism':
      // Dreamy airy film lift
      contrast = lerp(1, 1.04, k);
      saturate = lerp(1, 1.12, k);
      brightness = lerp(1, 1.06, k);
      hueRotate = lerp(0, -3, k);
      break;
    case 'bisho_noir_plus':
      // Luxury silver-contrast monochrome
      grayscale = lerp(0, 1, k);
      contrast = lerp(1, 1.26, k);
      brightness = lerp(1, 1.04, k);
      break;
    case 'cinematic':
      contrast = lerp(1, 1.2, k);
      saturate = lerp(1, 0.88, k);
      brightness = lerp(1, 0.97, k);
      sepia = lerp(0, 0.14, k);
      break;
    case 'warm':
      sepia = lerp(0, 0.24, k);
      saturate = lerp(1, 1.22, k);
      brightness = lerp(1, 1.04, k);
      contrast = lerp(1, 1.04, k);
      break;
    case 'cool':
      saturate = lerp(1, 1.1, k);
      contrast = lerp(1, 1.08, k);
      hueRotate = lerp(0, 12, k);
      brightness = lerp(1, 1.02, k);
      break;
  }

  brightness *= expBright;

  const parts: string[] = [];
  if (Math.abs(contrast - 1) > 0.005) parts.push(`contrast(${contrast.toFixed(3)})`);
  if (Math.abs(saturate - 1) > 0.005) parts.push(`saturate(${saturate.toFixed(3)})`);
  if (Math.abs(brightness - 1) > 0.005) parts.push(`brightness(${brightness.toFixed(3)})`);
  if (sepia > 0.005) parts.push(`sepia(${sepia.toFixed(3)})`);
  if (grayscale > 0.005) parts.push(`grayscale(${grayscale.toFixed(3)})`);
  if (Math.abs(hueRotate) > 0.2) parts.push(`hue-rotate(${hueRotate.toFixed(1)}deg)`);

  return parts.length > 0 ? parts.join(' ') : 'none';
}

interface BokehOrb {
  nx: number;
  ny: number;
  vx: number;
  vy: number;
  radiusRatio: number;
  depth: number;
  phase: number;
  color: [number, number, number];
}

function createInitialBokehOrbs(): BokehOrb[] {
  const palette: [number, number, number][] = [
    [192, 132, 252], // BISHO violet
    [244, 114, 182], // neon pink
    [255, 255, 255], // crisp white specular
    [168, 85, 247],  // deep purple
    [232, 121, 249], // soft lilac-fuchsia
  ];

  // Deterministic pseudo-random periphery distribution so orbs float around the edges without blocking the face
  const orbs: BokehOrb[] = [];
  const count = 18;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + (i % 3) * 0.22;
    const radialDist = 0.34 + ((i * 37) % 100) / 100 * 0.24; // 0.34..0.58 from center
    const nx = Math.max(0.03, Math.min(0.97, 0.5 + Math.cos(angle) * radialDist));
    const ny = Math.max(0.04, Math.min(0.96, 0.5 + Math.sin(angle) * radialDist * 1.1));
    const depth = 0.35 + ((i * 53) % 100) / 100 * 0.65;
    orbs.push({
      nx,
      ny,
      vx: (((i * 29) % 100) / 100 - 0.5) * 0.018 * depth,
      vy: -(0.01 + ((i * 41) % 100) / 100 * 0.022) * depth,
      radiusRatio: (0.018 + ((i * 19) % 100) / 100 * 0.038) * (0.7 + depth * 0.6),
      depth,
      phase: i * 1.37,
      color: palette[i % palette.length],
    });
  }
  return orbs;
}

function formatStudioTimestamp(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}.${mm}.${dd}  ${hh}:${min}`;
}

/**
 * Reusable 60fps Canvas 2D compositor holding a tiny downscaled offscreen bloom buffer
 * (max 160px wide) so Pro-Mist / Aura halation and edge chromatic effects run smoothly
 * with near-zero CPU/battery overhead.
 */
export class BishoCanvasCompositor {
  private bloomCanvas: HTMLCanvasElement | null = null;
  private bloomCtx: CanvasRenderingContext2D | null = null;
  private bokehOrbs: BokehOrb[] = createInitialBokehOrbs();
  private lastBokehMs = 0;

  private ensureBloomBuffer(targetW: number, targetH: number): {
    canvas: HTMLCanvasElement;
    ctx: CanvasRenderingContext2D;
  } | null {
    if (typeof document === 'undefined') return null;
    const aspect = targetW / Math.max(1, targetH);
    const bw = Math.max(48, Math.min(160, Math.round(targetW * 0.16)));
    const bh = Math.max(48, Math.round(bw / Math.max(0.25, aspect)));

    if (!this.bloomCanvas) {
      this.bloomCanvas = document.createElement('canvas');
      this.bloomCtx = this.bloomCanvas.getContext('2d', { alpha: false });
    }
    if (!this.bloomCtx) return null;
    if (this.bloomCanvas.width !== bw || this.bloomCanvas.height !== bh) {
      this.bloomCanvas.width = bw;
      this.bloomCanvas.height = bh;
    }
    return { canvas: this.bloomCanvas, ctx: this.bloomCtx };
  }

  /**
   * Draws the camera video or photo source onto ctx with the selected BISHO Pro Color Grade
   * scaled smoothly by intensity01 (0..1) and exposure (-1..+1).
   */
  public drawGradedSource(params: {
    ctx: CanvasRenderingContext2D;
    source: CanvasImageSource;
    crop: SourceCropRect;
    targetW: number;
    targetH: number;
    isMirrored: boolean;
    filterId: BishoFilterId;
    intensity01: number;
    exposure?: number;
  }): void {
    const {
      ctx,
      source,
      crop,
      targetW,
      targetH,
      isMirrored,
      filterId,
      intensity01,
      exposure = 0,
    } = params;
    const k = clamp01(intensity01);

    // 1. Base calibrated frame
    ctx.save();
    const baseFilter = buildBishoBaseCssFilter(filterId, k, exposure);
    ctx.filter = baseFilter;
    if (isMirrored) {
      ctx.translate(targetW, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(
      source,
      crop.sx,
      crop.sy,
      crop.cropW,
      crop.cropH,
      0,
      0,
      targetW,
      targetH
    );
    ctx.restore();

    if (filterId === 'natural' || k <= 0.01) return;

    // 2. Signature multi-layer smart color grading (skin-safe, GPU-composited)
    this.applySignatureGradingLayers(ctx, source, crop, targetW, targetH, isMirrored, filterId, k);
  }

  /**
   * Applies BISHO signature color grading layers (halation, velvet shadows, edge chromatic shift,
   * lilac prism sheen, luxury silver Noir+ vignette) directly over an already-drawn canvas.
   */
  public applySignatureGradingLayers(
    ctx: CanvasRenderingContext2D,
    source: CanvasImageSource | null,
    crop: SourceCropRect | null,
    w: number,
    h: number,
    isMirrored: boolean,
    filterId: BishoFilterId,
    intensity01: number
  ): void {
    const k = clamp01(intensity01);
    if (k <= 0.01 || filterId === 'natural') return;

    switch (filterId) {
      case 'bisho_aura': {
        // Soft natural center face illumination
        ctx.save();
        ctx.globalCompositeOperation = 'soft-light';
        const faceLift = ctx.createRadialGradient(
          w * 0.5,
          h * 0.44,
          w * 0.04,
          w * 0.5,
          h * 0.44,
          Math.max(w, h) * 0.46
        );
        faceLift.addColorStop(0, `rgba(255, 245, 250, ${(0.2 * k).toFixed(3)})`);
        faceLift.addColorStop(0.6, `rgba(233, 213, 255, ${(0.08 * k).toFixed(3)})`);
        faceLift.addColorStop(1, 'rgba(15, 8, 32, 0)');
        ctx.fillStyle = faceLift;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();

        // Subtle violet-pink highlight bloom via tiny offscreen buffer
        if (source && crop) {
          this.drawDownscaledHighlightBloom(
            ctx,
            source,
            crop,
            w,
            h,
            isMirrored,
            0.26 * k,
            'rgba(192, 132, 252, 0.34)',
            'rgba(244, 114, 182, 0.22)',
            7
          );
        }

        // Deep nocturnal edge framing without muddying center skin tones
        this.drawSoftVignette(ctx, w, h, 0.36 * k, 'rgba(18, 7, 36, 0.72)');
        break;
      }

      case 'bisho_velvet': {
        // Deep blue-violet shadow lift (screen on darks via subtle low-alpha radial edge + dark-room tone)
        ctx.save();
        ctx.globalCompositeOperation = 'exclusion';
        ctx.fillStyle = `rgba(24, 16, 54, ${(0.24 * k).toFixed(3)})`;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();

        // Warm velvety skin luminosity concentrated gently in the portrait zone
        ctx.save();
        ctx.globalCompositeOperation = 'soft-light';
        const warmCore = ctx.createRadialGradient(
          w * 0.5,
          h * 0.45,
          w * 0.06,
          w * 0.5,
          h * 0.45,
          Math.max(w, h) * 0.56
        );
        warmCore.addColorStop(0, `rgba(255, 224, 198, ${(0.3 * k).toFixed(3)})`);
        warmCore.addColorStop(0.55, `rgba(245, 194, 174, ${(0.14 * k).toFixed(3)})`);
        warmCore.addColorStop(1, `rgba(49, 46, 129, ${(0.26 * k).toFixed(3)})`);
        ctx.fillStyle = warmCore;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();

        this.drawSoftVignette(ctx, w, h, 0.28 * k, 'rgba(16, 12, 38, 0.65)');
        break;
      }

      case 'bisho_cyber': {
        // Balanced cyan + violet futuristic split-tone wash (edges stronger, center skin protected)
        ctx.save();
        ctx.globalCompositeOperation = 'soft-light';
        const cyberGrad = ctx.createLinearGradient(0, 0, w, h);
        cyberGrad.addColorStop(0, `rgba(34, 211, 238, ${(0.26 * k).toFixed(3)})`);
        cyberGrad.addColorStop(0.48, `rgba(168, 85, 247, ${(0.1 * k).toFixed(3)})`);
        cyberGrad.addColorStop(1, `rgba(217, 70, 239, ${(0.28 * k).toFixed(3)})`);
        ctx.fillStyle = cyberGrad;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();

        // Subtle edge-only chromatic aberration (center stays razor sharp!)
        if (source && crop) {
          this.drawEdgeChromaticAberration(ctx, source, crop, w, h, isMirrored, 0.55 * k, Math.max(3, w * 0.008 * k));
        }

        this.drawSoftVignette(ctx, w, h, 0.24 * k, 'rgba(12, 10, 32, 0.65)');
        break;
      }

      case 'bisho_prism': {
        // Dreamy Pro-Mist soft bloom
        if (source && crop) {
          this.drawDownscaledHighlightBloom(
            ctx,
            source,
            crop,
            w,
            h,
            isMirrored,
            0.34 * k,
            'rgba(245, 208, 254, 0.3)',
            'rgba(196, 181, 253, 0.24)',
            9
          );
        }

        // Delicate translucent lilac lens sheen on upper corners
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        const sheen1 = ctx.createRadialGradient(w * 0.14, h * 0.12, 0, w * 0.14, h * 0.12, w * 0.65);
        sheen1.addColorStop(0, `rgba(232, 121, 249, ${(0.2 * k).toFixed(3)})`);
        sheen1.addColorStop(0.5, `rgba(192, 132, 252, ${(0.08 * k).toFixed(3)})`);
        sheen1.addColorStop(1, 'rgba(192, 132, 252, 0)');
        ctx.fillStyle = sheen1;
        ctx.fillRect(0, 0, w, h);

        const sheen2 = ctx.createRadialGradient(w * 0.88, h * 0.84, 0, w * 0.88, h * 0.84, w * 0.58);
        sheen2.addColorStop(0, `rgba(165, 180, 252, ${(0.16 * k).toFixed(3)})`);
        sheen2.addColorStop(1, 'rgba(165, 180, 252, 0)');
        ctx.fillStyle = sheen2;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
        break;
      }

      case 'bisho_noir_plus': {
        // Luxury cool-silver monochrome highlight polish
        ctx.save();
        ctx.globalCompositeOperation = 'soft-light';
        const silverLift = ctx.createRadialGradient(
          w * 0.5,
          h * 0.42,
          w * 0.04,
          w * 0.5,
          h * 0.42,
          Math.max(w, h) * 0.5
        );
        silverLift.addColorStop(0, `rgba(244, 244, 248, ${(0.24 * k).toFixed(3)})`);
        silverLift.addColorStop(0.65, `rgba(161, 161, 170, ${(0.06 * k).toFixed(3)})`);
        silverLift.addColorStop(1, `rgba(9, 9, 11, ${(0.28 * k).toFixed(3)})`);
        ctx.fillStyle = silverLift;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();

        // Signature soft cinema vignette
        this.drawSoftVignette(ctx, w, h, 0.52 * k, 'rgba(0, 0, 0, 0.84)');
        break;
      }

      default:
        break;
    }
  }

  /**
   * Renders one of the 5 BISHO Live Visual Effects directly onto the unified compositor canvas.
   */
  public drawLiveEffect(params: {
    ctx: CanvasRenderingContext2D;
    source: CanvasImageSource | null;
    crop: SourceCropRect | null;
    targetW: number;
    targetH: number;
    isMirrored: boolean;
    effectId: BishoLiveEffectId;
    nowMs: number;
  }): void {
    const { ctx, source, crop, targetW: w, targetH: h, isMirrored, effectId, nowMs } = params;
    if (effectId === 'none') return;

    const tSec = nowMs * 0.001;

    switch (effectId) {
      case 'studio_frame':
        this.drawBishoStudioFrame(ctx, w, h);
        break;

      case 'pro_mist':
        if (source && crop) {
          this.drawDownscaledHighlightBloom(
            ctx,
            source,
            crop,
            w,
            h,
            isMirrored,
            0.44,
            'rgba(255, 244, 232, 0.22)',
            'rgba(216, 180, 254, 0.16)',
            10
          );
        }
        // Subtle cinema lens halation shimmer
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        const mistHalo = ctx.createRadialGradient(
          w * (0.5 + Math.sin(tSec * 0.45) * 0.06),
          h * 0.22,
          0,
          w * 0.5,
          h * 0.22,
          w * 0.72
        );
        mistHalo.addColorStop(0, 'rgba(255, 250, 245, 0.14)');
        mistHalo.addColorStop(0.5, 'rgba(216, 180, 254, 0.06)');
        mistHalo.addColorStop(1, 'rgba(216, 180, 254, 0)');
        ctx.fillStyle = mistHalo;
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
        break;

      case 'bokeh_dust':
        this.drawBokehDust(ctx, w, h, nowMs);
        break;

      case 'crystal_prism':
        this.drawCrystalPrism(ctx, w, h, tSec);
        break;

      case 'bisho_pulse':
        this.drawBishoPulse(ctx, source, crop, w, h, isMirrored, tSec);
        break;
    }
  }

  /**
   * 1. BISHO Studio Frame: sleek thin frosted border, soft neon violet glow,
   * miniature BISHO wordmark with glowing purple O, and crisp date/time stamp.
   */
  public drawBishoStudioFrame(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const minDim = Math.min(w, h);
    const pad = Math.max(14, Math.round(minDim * 0.036));
    const radius = Math.max(16, Math.round(minDim * 0.042));
    const frameW = w - pad * 2;
    const frameH = h - pad * 2;

    ctx.save();

    // Soft outer frosted-dark vignette matte outside the thin frame
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    this.roundedRectPath(ctx, pad, pad, frameW, frameH, radius);
    ctx.fillStyle = 'rgba(8, 6, 16, 0.34)';
    ctx.fill('evenodd');

    // Thin outer neon purple glow border
    ctx.save();
    this.roundedRectPath(ctx, pad, pad, frameW, frameH, radius);
    const borderGrad = ctx.createLinearGradient(pad, pad, w - pad, h - pad);
    borderGrad.addColorStop(0, 'rgba(216, 180, 254, 0.78)');
    borderGrad.addColorStop(0.45, 'rgba(168, 85, 247, 0.55)');
    borderGrad.addColorStop(1, 'rgba(232, 121, 249, 0.72)');
    ctx.strokeStyle = borderGrad;
    ctx.lineWidth = Math.max(1.5, minDim * 0.0026);
    ctx.shadowColor = 'rgba(168, 85, 247, 0.75)';
    ctx.shadowBlur = Math.max(10, minDim * 0.022);
    ctx.stroke();

    // Inner hairline glass rim
    ctx.shadowBlur = 0;
    this.roundedRectPath(ctx, pad + 3, pad + 3, frameW - 6, frameH - 6, Math.max(12, radius - 3));
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    // Minimal studio corner viewfinder ticks
    const tickLen = Math.max(12, minDim * 0.028);
    const inset = pad + Math.max(10, minDim * 0.022);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = Math.max(1.2, minDim * 0.002);
    ctx.lineCap = 'round';
    const corners: Array<[number, number, number, number]> = [
      [inset, inset, 1, 1],
      [w - inset, inset, -1, 1],
      [inset, h - inset, 1, -1],
      [w - inset, h - inset, -1, -1],
    ];
    corners.forEach(([cx, cy, dx, dy]) => {
      ctx.beginPath();
      ctx.moveTo(cx + dx * tickLen, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + dy * tickLen);
      ctx.stroke();
    });

    // Bottom studio footer inside frame: miniature BISHO wordmark (with glowing purple O) + timestamp
    const footerY = h - pad - Math.max(18, minDim * 0.038);
    const sidePad = pad + Math.max(18, minDim * 0.04);
    const brandSize = Math.max(13, Math.round(minDim * 0.028));
    const dateSize = Math.max(10, Math.round(minDim * 0.0185));

    // Left: BISHO wordmark with glowing purple 'O'
    ctx.save();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.font = `800 ${brandSize}px system-ui, -apple-system, sans-serif`;
    const bishText = 'BISH';
    const bishWidth = ctx.measureText(bishText).width;

    // Subtle backing pill behind brand mark for crisp legibility on bright shots
    const oRadius = brandSize * 0.34;
    const pillW = bishWidth + oRadius * 2.7 + 16;
    const pillH = brandSize * 1.48;
    this.roundedRectPath(ctx, sidePad - 8, footerY - pillH * 0.5, pillW, pillH, pillH * 0.5);
    ctx.fillStyle = 'rgba(10, 8, 20, 0.42)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(192, 132, 252, 0.28)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 4;
    ctx.fillText(bishText, sidePad, footerY + 0.5);

    // Glowing purple O emblem
    const oCx = sidePad + bishWidth + oRadius * 1.25;
    const oCy = footerY;
    ctx.shadowColor = '#A855F7';
    ctx.shadowBlur = Math.max(10, brandSize * 0.65);
    ctx.beginPath();
    ctx.arc(oCx, oCy, oRadius, 0, Math.PI * 2);
    ctx.strokeStyle = '#C084FC';
    ctx.lineWidth = Math.max(2.2, brandSize * 0.16);
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.arc(oCx, oCy, oRadius * 0.38, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(245, 208, 254, 0.85)';
    ctx.fill();
    ctx.restore();

    // Right: Crisp studio timestamp
    ctx.save();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    ctx.font = `600 ${dateSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    const stamp = formatStudioTimestamp();
    const stampW = ctx.measureText(stamp).width;
    const stampPillH = dateSize * 1.75;
    this.roundedRectPath(
      ctx,
      w - sidePad - stampW - 14,
      footerY - stampPillH * 0.5,
      stampW + 20,
      stampPillH,
      stampPillH * 0.5
    );
    ctx.fillStyle = 'rgba(10, 8, 20, 0.38)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.fillText(stamp, w - sidePad - 4, footerY + 0.5);
    ctx.restore();

    ctx.restore();
  }

  private drawDownscaledHighlightBloom(
    ctx: CanvasRenderingContext2D,
    source: CanvasImageSource,
    crop: SourceCropRect,
    w: number,
    h: number,
    isMirrored: boolean,
    alpha: number,
    tintA: string,
    tintB: string,
    blurPx: number
  ): void {
    const buf = this.ensureBloomBuffer(w, h);
    if (!buf) return;
    const { canvas: bc, ctx: bctx } = buf;

    bctx.save();
    bctx.filter = `brightness(1.22) contrast(1.65) blur(${blurPx}px)`;
    if (isMirrored) {
      bctx.translate(bc.width, 0);
      bctx.scale(-1, 1);
    }
    bctx.drawImage(source, crop.sx, crop.sy, crop.cropW, crop.cropH, 0, 0, bc.width, bc.height);
    bctx.restore();

    // Soft tint onto tiny bloom buffer
    bctx.save();
    bctx.globalCompositeOperation = 'multiply';
    const grad = bctx.createLinearGradient(0, 0, bc.width, bc.height);
    grad.addColorStop(0, tintA);
    grad.addColorStop(1, tintB);
    bctx.fillStyle = grad;
    bctx.fillRect(0, 0, bc.width, bc.height);
    bctx.restore();

    // Screen-blend bloom smoothly over main frame
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = clamp01(alpha);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(bc, 0, 0, w, h);
    ctx.restore();
  }

  private drawEdgeChromaticAberration(
    ctx: CanvasRenderingContext2D,
    source: CanvasImageSource,
    crop: SourceCropRect,
    w: number,
    h: number,
    isMirrored: boolean,
    alpha: number,
    shiftPx: number
  ): void {
    const edgeBandW = Math.round(w * 0.13);
    if (edgeBandW < 4 || shiftPx < 1) return;

    // Left edge cyan fringe
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, edgeBandW, h);
    ctx.clip();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = clamp01(alpha * 0.24);
    if (isMirrored) {
      ctx.translate(w - shiftPx, 0);
      ctx.scale(-1, 1);
    } else {
      ctx.translate(-shiftPx, 0);
    }
    ctx.drawImage(source, crop.sx, crop.sy, crop.cropW, crop.cropH, 0, 0, w, h);
    ctx.restore();

    // Right edge magenta fringe
    ctx.save();
    ctx.beginPath();
    ctx.rect(w - edgeBandW, 0, edgeBandW, h);
    ctx.clip();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = clamp01(alpha * 0.24);
    if (isMirrored) {
      ctx.translate(w + shiftPx, 0);
      ctx.scale(-1, 1);
    } else {
      ctx.translate(shiftPx, 0);
    }
    ctx.drawImage(source, crop.sx, crop.sy, crop.cropW, crop.cropH, 0, 0, w, h);
    ctx.restore();

    // Subtle glowing edge accent strips
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const leftEdge = ctx.createLinearGradient(0, 0, edgeBandW, 0);
    leftEdge.addColorStop(0, `rgba(34, 211, 238, ${(0.22 * alpha).toFixed(3)})`);
    leftEdge.addColorStop(1, 'rgba(34, 211, 238, 0)');
    ctx.fillStyle = leftEdge;
    ctx.fillRect(0, 0, edgeBandW, h);

    const rightEdge = ctx.createLinearGradient(w, 0, w - edgeBandW, 0);
    rightEdge.addColorStop(0, `rgba(232, 121, 249, ${(0.22 * alpha).toFixed(3)})`);
    rightEdge.addColorStop(1, 'rgba(232, 121, 249, 0)');
    ctx.fillStyle = rightEdge;
    ctx.fillRect(w - edgeBandW, 0, edgeBandW, h);
    ctx.restore();
  }

  private drawSoftVignette(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    alpha: number,
    edgeColor: string
  ): void {
    ctx.save();
    ctx.globalAlpha = clamp01(alpha);
    const maxR = Math.hypot(w, h) * 0.56;
    const vig = ctx.createRadialGradient(w * 0.5, h * 0.48, maxR * 0.42, w * 0.5, h * 0.48, maxR);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(0.72, 'rgba(0,0,0,0.18)');
    vig.addColorStop(1, edgeColor);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  private drawBokehDust(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    nowMs: number
  ): void {
    const dtSec =
      this.lastBokehMs > 0 ? Math.min(0.05, Math.max(0.004, (nowMs - this.lastBokehMs) / 1000)) : 0.016;
    this.lastBokehMs = nowMs;
    const tSec = nowMs * 0.001;
    const minDim = Math.min(w, h);

    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    for (let i = 0; i < this.bokehOrbs.length; i++) {
      const orb = this.bokehOrbs[i];
      orb.nx += (orb.vx + Math.sin(tSec * 0.65 + orb.phase) * 0.006) * dtSec;
      orb.ny += orb.vy * dtSec;

      if (orb.ny < -0.08) {
        orb.ny = 1.08;
        // Keep respawned orb biased away from face center
        orb.nx = i % 2 === 0 ? 0.05 + ((i * 17) % 26) / 100 : 0.69 + ((i * 23) % 26) / 100;
      }
      if (orb.nx < -0.06) orb.nx = 1.06;
      if (orb.nx > 1.06) orb.nx = -0.06;

      // Attenuate smoothly if an orb drifts close to the central portrait zone
      const dxCenter = (orb.nx - 0.5) / 0.28;
      const dyCenter = (orb.ny - 0.46) / 0.28;
      const centerDist = Math.hypot(dxCenter, dyCenter);
      const faceClearMask = clamp01((centerDist - 0.65) / 0.65);

      const pulse = 0.55 + 0.45 * Math.sin(tSec * 1.4 + orb.phase);
      const finalAlpha = (0.18 + orb.depth * 0.26) * pulse * (0.2 + 0.8 * faceClearMask);
      if (finalAlpha < 0.02) continue;

      const cx = orb.nx * w;
      const cy = orb.ny * h;
      const r = orb.radiusRatio * minDim;
      const [cr, cg, cb] = orb.color;

      const grad = ctx.createRadialGradient(cx, cy, r * 0.08, cx, cy, r);
      grad.addColorStop(0, `rgba(255, 255, 255, ${(finalAlpha * 0.85).toFixed(3)})`);
      grad.addColorStop(0.42, `rgba(${cr}, ${cg}, ${cb}, ${(finalAlpha * 0.62).toFixed(3)})`);
      grad.addColorStop(0.82, `rgba(${cr}, ${cg}, ${cb}, ${(finalAlpha * 0.22).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${cr}, ${cg}, ${cb}, 0)`);

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawCrystalPrism(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    tSec: number
  ): void {
    const breathe = 0.78 + 0.22 * Math.sin(tSec * 1.35);
    const drift = Math.sin(tSec * 0.7) * w * 0.04;

    ctx.save();
    ctx.globalCompositeOperation = 'screen';

    // Top-left refractive crystal flare
    const g1 = ctx.createRadialGradient(
      w * 0.08 + drift,
      h * 0.1,
      0,
      w * 0.08 + drift,
      h * 0.1,
      w * 0.56
    );
    g1.addColorStop(0, `rgba(255, 255, 255, ${(0.22 * breathe).toFixed(3)})`);
    g1.addColorStop(0.24, `rgba(103, 232, 249, ${(0.22 * breathe).toFixed(3)})`);
    g1.addColorStop(0.54, `rgba(192, 132, 252, ${(0.18 * breathe).toFixed(3)})`);
    g1.addColorStop(1, 'rgba(192, 132, 252, 0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, w, h);

    // Bottom-right prism spectrum streak
    const g2 = ctx.createRadialGradient(
      w * 0.92 - drift,
      h * 0.86,
      0,
      w * 0.92 - drift,
      h * 0.86,
      w * 0.58
    );
    g2.addColorStop(0, `rgba(244, 114, 182, ${(0.26 * breathe).toFixed(3)})`);
    g2.addColorStop(0.38, `rgba(168, 85, 247, ${(0.2 * breathe).toFixed(3)})`);
    g2.addColorStop(0.68, `rgba(56, 189, 248, ${(0.1 * breathe).toFixed(3)})`);
    g2.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, w, h);

    // Translucent diagonal crystal facet bands along the corners only
    ctx.save();
    ctx.translate(w * 0.12 + drift * 0.5, h * 0.16);
    ctx.rotate(-0.48);
    const facetA = ctx.createLinearGradient(-w * 0.3, 0, w * 0.3, 0);
    facetA.addColorStop(0, 'rgba(255,255,255,0)');
    facetA.addColorStop(0.35, `rgba(165, 243, 252, ${(0.16 * breathe).toFixed(3)})`);
    facetA.addColorStop(0.55, `rgba(240, 171, 252, ${(0.22 * breathe).toFixed(3)})`);
    facetA.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = facetA;
    ctx.fillRect(-w * 0.35, -h * 0.04, w * 0.7, h * 0.08);
    ctx.restore();

    ctx.save();
    ctx.translate(w * 0.86 - drift * 0.5, h * 0.82);
    ctx.rotate(-0.52);
    const facetB = ctx.createLinearGradient(-w * 0.3, 0, w * 0.3, 0);
    facetB.addColorStop(0, 'rgba(255,255,255,0)');
    facetB.addColorStop(0.45, `rgba(232, 121, 249, ${(0.2 * breathe).toFixed(3)})`);
    facetB.addColorStop(0.7, `rgba(125, 211, 252, ${(0.14 * breathe).toFixed(3)})`);
    facetB.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = facetB;
    ctx.fillRect(-w * 0.35, -h * 0.035, w * 0.7, h * 0.07);
    ctx.restore();

    ctx.restore();
  }

  private drawBishoPulse(
    ctx: CanvasRenderingContext2D,
    source: CanvasImageSource | null,
    crop: SourceCropRect | null,
    w: number,
    h: number,
    isMirrored: boolean,
    tSec: number
  ): void {
    // Rhythmic ~112 BPM pulse curve with crisp transient peak
    const beatCycle = (tSec * 1.86) % 1;
    const beatPulse = Math.pow(Math.max(0, 1 - beatCycle * 2.4), 2.2);
    const glowStrength = 0.25 + beatPulse * 0.75;

    // Periodic edge-only chromatic shift on beat peaks
    if (source && crop && beatPulse > 0.12) {
      this.drawEdgeChromaticAberration(
        ctx,
        source,
        crop,
        w,
        h,
        isMirrored,
        beatPulse * 0.9,
        Math.max(3, w * 0.011 * beatPulse)
      );
    }

    // Soft rhythmic neon purple-pink edge glow (never blocks the center)
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const edgeThick = Math.max(18, Math.min(w, h) * 0.085);

    const topGrad = ctx.createLinearGradient(0, 0, 0, edgeThick);
    topGrad.addColorStop(0, `rgba(168, 85, 247, ${(0.34 * glowStrength).toFixed(3)})`);
    topGrad.addColorStop(1, 'rgba(168, 85, 247, 0)');
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, w, edgeThick);

    const botGrad = ctx.createLinearGradient(0, h, 0, h - edgeThick);
    botGrad.addColorStop(0, `rgba(236, 72, 153, ${(0.32 * glowStrength).toFixed(3)})`);
    botGrad.addColorStop(1, 'rgba(236, 72, 153, 0)');
    ctx.fillStyle = botGrad;
    ctx.fillRect(0, h - edgeThick, w, edgeThick);

    // Thin pulsing perimeter neon line
    const inset = 6;
    ctx.strokeStyle = `rgba(216, 180, 254, ${(0.22 + beatPulse * 0.5).toFixed(3)})`;
    ctx.lineWidth = 1.5 + beatPulse * 2;
    ctx.shadowColor = '#C084FC';
    ctx.shadowBlur = 10 + beatPulse * 14;
    this.roundedRectPath(ctx, inset, inset, w - inset * 2, h - inset * 2, 18);
    ctx.stroke();

    ctx.restore();
  }

  private roundedRectPath(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    const rad = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }
}

// ==================== SHARED STATIC IMAGE RENDERING & EXPORT HELPERS ====================

const sharedStaticCompositor = new BishoCanvasCompositor();

export interface BishoPhotoBakeOptions {
  filterId: BishoFilterId;
  intensity: number; // 0..100
  studioFrame?: boolean;
  effectId?: BishoLiveEffectId;
}

export function renderBishoPhotoToCanvas(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement,
  options: BishoPhotoBakeOptions
): void {
  const natW = Math.max(1, img.naturalWidth || img.width);
  const natH = Math.max(1, img.naturalHeight || img.height);
  const maxDim = 1440;
  const scale = Math.min(1, maxDim / Math.max(natW, natH));
  const outW = Math.max(2, Math.round(natW * scale));
  const outH = Math.max(2, Math.round(natH * scale));

  if (canvas.width !== outW || canvas.height !== outH) {
    canvas.width = outW;
    canvas.height = outH;
  }

  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return;

  const crop: SourceCropRect = { sx: 0, sy: 0, cropW: natW, cropH: natH };
  const intensity01 = clamp01((options.intensity ?? 100) / 100);

  sharedStaticCompositor.drawGradedSource({
    ctx,
    source: img,
    crop,
    targetW: outW,
    targetH: outH,
    isMirrored: false,
    filterId: options.filterId,
    intensity01,
    exposure: 0,
  });

  if (options.effectId && options.effectId !== 'none') {
    sharedStaticCompositor.drawLiveEffect({
      ctx,
      source: img,
      crop,
      targetW: outW,
      targetH: outH,
      isMirrored: false,
      effectId: options.effectId,
      nowMs: performance.now(),
    });
  }

  if (options.studioFrame && options.effectId !== 'studio_frame') {
    sharedStaticCompositor.drawBishoStudioFrame(ctx, outW, outH);
  }
}

export async function bakeBishoPhotoToFile(
  imageSource: File | Blob | string,
  options: BishoPhotoBakeOptions,
  fileNamePrefix = 'bisho_graded'
): Promise<File> {
  const loadImage = (): Promise<{ img: HTMLImageElement; cleanup: () => void }> =>
    new Promise((resolve, reject) => {
      const img = new Image();
      let tempUrl: string | null = null;
      if (typeof imageSource === 'string') {
        if (!imageSource.startsWith('data:') && !imageSource.startsWith('blob:')) {
          img.crossOrigin = 'anonymous';
        }
        img.src = imageSource;
      } else {
        tempUrl = URL.createObjectURL(imageSource);
        img.src = tempUrl;
      }
      const cleanup = () => {
        if (tempUrl) URL.revokeObjectURL(tempUrl);
      };
      img.onload = () => resolve({ img, cleanup });
      img.onerror = () => {
        cleanup();
        reject(new Error('تعذر تحميل الصورة لتطبيق فلتر بيشو'));
      };
    });

  const { img, cleanup } = await loadImage();
  try {
    const canvas = document.createElement('canvas');
    renderBishoPhotoToCanvas(canvas, img, options);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('تعذر حفظ الصورة المعدّلة'))),
        'image/jpeg',
        0.92
      );
    });

    return new File([blob], `${fileNamePrefix}_${Date.now()}.jpg`, { type: 'image/jpeg' });
  } finally {
    cleanup();
  }
}

/**
 * Applies BISHO signature grade + optional Studio Frame directly onto an already-composed canvas
 * (used by StoryTransformCanvas.renderComposedStoryFrame for WYSIWYG 1080x1920 stories).
 */
export function applyBishoGradeToComposedCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  options: BishoPhotoBakeOptions
): void {
  const intensity01 = clamp01((options.intensity ?? 100) / 100);
  const snapshot = document.createElement('canvas');
  snapshot.width = w;
  snapshot.height = h;
  const sctx = snapshot.getContext('2d', { alpha: false });

  if (sctx && options.filterId !== 'natural' && intensity01 > 0.01) {
    sctx.drawImage(ctx.canvas, 0, 0);
    const crop: SourceCropRect = { sx: 0, sy: 0, cropW: w, cropH: h };
    sharedStaticCompositor.drawGradedSource({
      ctx,
      source: snapshot,
      crop,
      targetW: w,
      targetH: h,
      isMirrored: false,
      filterId: options.filterId,
      intensity01,
      exposure: 0,
    });
  }

  if (options.studioFrame) {
    sharedStaticCompositor.drawBishoStudioFrame(ctx, w, h);
  }
}
