// Interactive AR Face Lenses engine powered by MediaPipe FaceLandmarker (Lazy-loaded)

export type ArLensId =
  | 'none'
  | 'bisho_cyber_visor'
  | 'bisho_neon_halo'
  | 'bisho_aura_eyes'
  | 'cyber_glasses'
  | 'royal_crown'
  | 'cute_kitty'
  | 'react_eyes'
  | 'butterfly_halo'
  | 'rainbow_mouth';

export interface ArLensDefinition {
  id: ArLensId;
  label: string;
  emoji: string;
  accentGradient: string;
  hintAr?: string;
  isSignature?: boolean;
}

export const AR_FACE_LENSES: ArLensDefinition[] = [
  {
    id: 'none',
    label: 'بدون',
    emoji: '⊘',
    accentGradient: 'from-zinc-600 to-zinc-800',
  },
  {
    id: 'bisho_cyber_visor',
    label: 'نظارة بيشو',
    emoji: '🥽',
    accentGradient: 'from-cyan-400 via-violet-500 to-fuchsia-600',
    isSignature: true,
  },
  {
    id: 'bisho_neon_halo',
    label: 'هالة بيشو',
    emoji: '🟣',
    accentGradient: 'from-fuchsia-400 via-purple-600 to-indigo-600',
    hintAr: 'ابتسم لتتناثر الشرارات ✨',
    isSignature: true,
  },
  {
    id: 'bisho_aura_eyes',
    label: 'توهّج النجوم',
    emoji: '🌟',
    accentGradient: 'from-violet-400 via-pink-400 to-amber-200',
    hintAr: 'ارفع حاجبيك أو ابتسم لهالة بيشو ✨',
    isSignature: true,
  },
  {
    id: 'cyber_glasses',
    label: 'نيون BISHO',
    emoji: '🕶️',
    accentGradient: 'from-violet-500 via-purple-500 to-cyan-400',
  },
  {
    id: 'royal_crown',
    label: 'تاج ملكي',
    emoji: '👑',
    accentGradient: 'from-amber-300 via-yellow-500 to-amber-700',
  },
  {
    id: 'cute_kitty',
    label: 'لطيف',
    emoji: '🐱',
    accentGradient: 'from-pink-300 via-rose-400 to-fuchsia-500',
  },
  {
    id: 'react_eyes',
    label: 'عيون القلوب',
    emoji: '😍',
    accentGradient: 'from-rose-500 via-pink-500 to-orange-400',
  },
  {
    id: 'butterfly_halo',
    label: 'هالة الفراشات',
    emoji: '🦋',
    accentGradient: 'from-purple-400 via-fuchsia-500 to-amber-300',
  },
  {
    id: 'rainbow_mouth',
    label: 'قوس قزح',
    emoji: '🌈',
    accentGradient: 'from-red-500 via-amber-400 to-sky-500',
    hintAr: 'افتح فمك للتجربة ✨',
  },
];

const MEDIAPIPE_WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const MEDIAPIPE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const MEDIAPIPE_CDN_ESM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs';

interface NormalizedPoint {
  x: number;
  y: number;
  z?: number;
}

interface BlendshapeCategory {
  categoryName: string;
  score: number;
}

interface FaceLandmarkerDetectionResult {
  faceLandmarks?: NormalizedPoint[][];
  faceBlendshapes?: Array<{ categories: BlendshapeCategory[] }>;
}

export interface FaceLandmarkerLike {
  detectForVideo(video: HTMLVideoElement, timestampMs: number): FaceLandmarkerDetectionResult;
  close?: () => void;
}

let cachedFaceLandmarker: FaceLandmarkerLike | null = null;
let loadingLandmarkerPromise: Promise<FaceLandmarkerLike> | null = null;

export function isFaceLandmarkerReady(): boolean {
  return cachedFaceLandmarker !== null;
}

export async function ensureFaceLandmarkerLoaded(): Promise<FaceLandmarkerLike> {
  if (cachedFaceLandmarker) return cachedFaceLandmarker;
  if (loadingLandmarkerPromise) return loadingLandmarkerPromise;

  loadingLandmarkerPromise = (async () => {
    let visionMod: any = null;
    try {
      visionMod = await import('@mediapipe/tasks-vision');
    } catch {
      visionMod = await import(/* @vite-ignore */ MEDIAPIPE_CDN_ESM_URL);
    }

    const FilesetResolver = visionMod?.FilesetResolver;
    const FaceLandmarker = visionMod?.FaceLandmarker;
    if (!FilesetResolver || !FaceLandmarker) {
      throw new Error('MediaPipe FaceLandmarker module unavailable');
    }

    const filesetResolver = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);

    const createWithDelegate = async (delegate: 'GPU' | 'CPU'): Promise<FaceLandmarkerLike> =>
      FaceLandmarker.createFromOptions(filesetResolver, {
        baseOptions: {
          modelAssetPath: MEDIAPIPE_MODEL_URL,
          delegate,
        },
        runningMode: 'VIDEO',
        numFaces: 2,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: false,
      });

    let landmarker: FaceLandmarkerLike;
    try {
      landmarker = await createWithDelegate('GPU');
    } catch (gpuErr) {
      console.warn('[ArFaceLenses] GPU delegate failed, falling back to CPU:', gpuErr);
      landmarker = await createWithDelegate('CPU');
    }

    cachedFaceLandmarker = landmarker;
    return landmarker;
  })().catch((err) => {
    loadingLandmarkerPromise = null;
    throw err;
  });

  return loadingLandmarkerPromise;
}

// ==================== TRACKING, SMOOTHING & PROJECTION ====================

interface Point2D {
  x: number;
  y: number;
}

interface RawFaceRig {
  leftVisEyeOuter: Point2D;
  rightVisEyeOuter: Point2D;
  leftVisEyeCenter: Point2D;
  rightVisEyeCenter: Point2D;
  noseBridge: Point2D;
  noseTip: Point2D;
  forehead: Point2D;
  chin: Point2D;
  leftCheek: Point2D;
  rightCheek: Point2D;
  mouthCenter: Point2D;
  mouthWidth: number;
  eyeDist: number;
  faceHeight: number;
  angle: number;
  jawOpen: number;
  smileScore: number;
  browRaise: number;
}

interface SmoothedFaceTrack extends RawFaceRig {
  lastSeenMs: number;
  rainbowIntensity: number;
  auraIntensity: number;
}

interface FloatingParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  life: number;
  maxLife: number;
  rotation: number;
  vRot: number;
  kind: 'heart' | 'star' | 'spark' | 'rainbow_star';
  color: string;
}

export interface VideoCropRect {
  sx: number;
  sy: number;
  cropW: number;
  cropH: number;
}

const SMOOTH_ALPHA = 0.4;
const MAX_PARTICLES = 90;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpPoint(a: Point2D, b: Point2D, t: number): Point2D {
  return {
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
  };
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function dist2D(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function midPoint(a: Point2D, b: Point2D): Point2D {
  return { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 };
}

function getBlendshapeScore(
  categories: BlendshapeCategory[] | undefined,
  name: string
): number {
  if (!categories || categories.length === 0) return 0;
  for (let i = 0; i < categories.length; i++) {
    if (categories[i].categoryName === name) {
      return categories[i].score;
    }
  }
  return 0;
}

export class ArFaceLensRenderer {
  private tracks: SmoothedFaceTrack[] = [];
  private particles: FloatingParticle[] = [];
  private lastParticleSpawnMs = 0;
  private lastFrameMs = 0;

  public reset(): void {
    this.tracks = [];
    this.particles = [];
    this.lastParticleSpawnMs = 0;
    this.lastFrameMs = 0;
  }

  public updateAndRender(params: {
    ctx: CanvasRenderingContext2D;
    canvasW: number;
    canvasH: number;
    videoW: number;
    videoH: number;
    crop: VideoCropRect;
    isMirrored: boolean;
    lensId: ArLensId;
    detection: FaceLandmarkerDetectionResult | null;
    nowMs: number;
    onMouthOpened?: () => void;
  }): void {
    const {
      ctx,
      canvasW,
      canvasH,
      videoW,
      videoH,
      crop,
      isMirrored,
      lensId,
      detection,
      nowMs,
      onMouthOpened,
    } = params;

    if (lensId === 'none') return;

    const dtSec =
      this.lastFrameMs > 0 ? Math.min(0.05, Math.max(0.004, (nowMs - this.lastFrameMs) / 1000)) : 0.016;
    this.lastFrameMs = nowMs;

    // 1. Project raw MediaPipe landmarks into exact canvas coordinates (matching crop + zoom + front mirror)
    const mapPt = (pt?: NormalizedPoint): Point2D => {
      const nx = pt?.x ?? 0.5;
      const ny = pt?.y ?? 0.5;
      const vx = nx * videoW;
      const vy = ny * videoH;
      const uRaw = (vx - crop.sx) / Math.max(1, crop.cropW);
      const vRaw = (vy - crop.sy) / Math.max(1, crop.cropH);
      const u = isMirrored ? 1 - uRaw : uRaw;
      return {
        x: u * canvasW,
        y: vRaw * canvasH,
      };
    };

    const rawFaces: RawFaceRig[] = [];
    const facesLandmarks = detection?.faceLandmarks || [];
    const facesBlendshapes = detection?.faceBlendshapes || [];

    for (let i = 0; i < facesLandmarks.length; i++) {
      const lm = facesLandmarks[i];
      if (!lm || lm.length < 400) continue;

      const pRightEyeOuter = mapPt(lm[33]);
      const pRightEyeInner = mapPt(lm[133]);
      const pRightEyeTop = mapPt(lm[159]);
      const pRightEyeBot = mapPt(lm[145]);

      const pLeftEyeOuter = mapPt(lm[263]);
      const pLeftEyeInner = mapPt(lm[362]);
      const pLeftEyeTop = mapPt(lm[386]);
      const pLeftEyeBot = mapPt(lm[374]);

      const rightAnatEyeCenter = midPoint(midPoint(pRightEyeOuter, pRightEyeInner), midPoint(pRightEyeTop, pRightEyeBot));
      const leftAnatEyeCenter = midPoint(midPoint(pLeftEyeOuter, pLeftEyeInner), midPoint(pLeftEyeTop, pLeftEyeBot));

      // Keep viewer-left & viewer-right consistent regardless of front-camera horizontal mirroring
      const leftVisEyeOuter = isMirrored ? pLeftEyeOuter : pRightEyeOuter;
      const rightVisEyeOuter = isMirrored ? pRightEyeOuter : pLeftEyeOuter;
      const leftVisEyeCenter = isMirrored ? leftAnatEyeCenter : rightAnatEyeCenter;
      const rightVisEyeCenter = isMirrored ? rightAnatEyeCenter : leftAnatEyeCenter;

      const noseBridge = mapPt(lm[168]);
      const noseTip = mapPt(lm[1]);
      const forehead = mapPt(lm[10]);
      const chin = mapPt(lm[152]);

      const cheekA = midPoint(mapPt(lm[50]), mapPt(lm[205]));
      const cheekB = midPoint(mapPt(lm[280]), mapPt(lm[425]));
      const leftCheek = isMirrored ? cheekB : cheekA;
      const rightCheek = isMirrored ? cheekA : cheekB;

      const upperLip = mapPt(lm[13]);
      const lowerLip = mapPt(lm[14]);
      const mouthCornerA = mapPt(lm[61]);
      const mouthCornerB = mapPt(lm[291]);
      const mouthCenter = midPoint(upperLip, lowerLip);
      const mouthWidth = dist2D(mouthCornerA, mouthCornerB);

      const eyeDist = Math.max(24, dist2D(leftVisEyeOuter, rightVisEyeOuter));
      const faceHeight = Math.max(40, dist2D(forehead, chin));
      const angle = Math.atan2(
        rightVisEyeOuter.y - leftVisEyeOuter.y,
        rightVisEyeOuter.x - leftVisEyeOuter.x
      );

      // Blendshapes with geometric fallback for jawOpen
      const bsCats = facesBlendshapes[i]?.categories;
      const bsJawOpen = getBlendshapeScore(bsCats, 'jawOpen');
      const mouthGapRatio = dist2D(upperLip, lowerLip) / Math.max(1, eyeDist * 0.45);
      const jawOpen = Math.max(bsJawOpen, Math.min(1, mouthGapRatio * 0.85));

      const smileL = getBlendshapeScore(bsCats, 'mouthSmileLeft');
      const smileR = getBlendshapeScore(bsCats, 'mouthSmileRight');
      const smileScore = (smileL + smileR) * 0.5;

      const browInner = getBlendshapeScore(bsCats, 'browInnerUp');
      const browOuterL = getBlendshapeScore(bsCats, 'browOuterUpLeft');
      const browOuterR = getBlendshapeScore(bsCats, 'browOuterUpRight');
      const browRaise = Math.max(browInner, (browOuterL + browOuterR) * 0.5);

      rawFaces.push({
        leftVisEyeOuter,
        rightVisEyeOuter,
        leftVisEyeCenter,
        rightVisEyeCenter,
        noseBridge,
        noseTip,
        forehead,
        chin,
        leftCheek,
        rightCheek,
        mouthCenter,
        mouthWidth,
        eyeDist,
        faceHeight,
        angle,
        jawOpen,
        smileScore,
        browRaise,
      });
    }

    // 2. Match detected faces to existing smoothed tracks (supports up to 2 simultaneous faces without jitter/swapping)
    const usedTrackIndices = new Set<number>();
    const nextTracks: SmoothedFaceTrack[] = [];

    for (const raw of rawFaces) {
      let bestIdx = -1;
      let bestDist = Infinity;

      for (let t = 0; t < this.tracks.length; t++) {
        if (usedTrackIndices.has(t)) continue;
        const d = dist2D(this.tracks[t].noseBridge, raw.noseBridge);
        if (d < bestDist && d < raw.eyeDist * 2.2) {
          bestDist = d;
          bestIdx = t;
        }
      }

      if (bestIdx >= 0) {
        usedTrackIndices.add(bestIdx);
        const prev = this.tracks[bestIdx];
        const targetRainbow = raw.jawOpen > 0.35 ? Math.min(1, (raw.jawOpen - 0.25) / 0.4) : 0;
        const expressScore = Math.max(raw.smileScore, raw.browRaise);
        const targetAura = expressScore > 0.28 ? Math.min(1, (expressScore - 0.22) / 0.38) : 0;
        nextTracks.push({
          leftVisEyeOuter: lerpPoint(prev.leftVisEyeOuter, raw.leftVisEyeOuter, SMOOTH_ALPHA),
          rightVisEyeOuter: lerpPoint(prev.rightVisEyeOuter, raw.rightVisEyeOuter, SMOOTH_ALPHA),
          leftVisEyeCenter: lerpPoint(prev.leftVisEyeCenter, raw.leftVisEyeCenter, SMOOTH_ALPHA),
          rightVisEyeCenter: lerpPoint(prev.rightVisEyeCenter, raw.rightVisEyeCenter, SMOOTH_ALPHA),
          noseBridge: lerpPoint(prev.noseBridge, raw.noseBridge, SMOOTH_ALPHA),
          noseTip: lerpPoint(prev.noseTip, raw.noseTip, SMOOTH_ALPHA),
          forehead: lerpPoint(prev.forehead, raw.forehead, SMOOTH_ALPHA),
          chin: lerpPoint(prev.chin, raw.chin, SMOOTH_ALPHA),
          leftCheek: lerpPoint(prev.leftCheek, raw.leftCheek, SMOOTH_ALPHA),
          rightCheek: lerpPoint(prev.rightCheek, raw.rightCheek, SMOOTH_ALPHA),
          mouthCenter: lerpPoint(prev.mouthCenter, raw.mouthCenter, SMOOTH_ALPHA),
          mouthWidth: lerp(prev.mouthWidth, raw.mouthWidth, SMOOTH_ALPHA),
          eyeDist: lerp(prev.eyeDist, raw.eyeDist, SMOOTH_ALPHA),
          faceHeight: lerp(prev.faceHeight, raw.faceHeight, SMOOTH_ALPHA),
          angle: lerpAngle(prev.angle, raw.angle, SMOOTH_ALPHA),
          jawOpen: lerp(prev.jawOpen, raw.jawOpen, 0.45),
          smileScore: lerp(prev.smileScore, raw.smileScore, 0.45),
          browRaise: lerp(prev.browRaise, raw.browRaise, 0.45),
          lastSeenMs: nowMs,
          rainbowIntensity: lerp(prev.rainbowIntensity, targetRainbow, 0.28),
          auraIntensity: lerp(prev.auraIntensity, targetAura, 0.22),
        });
      } else {
        nextTracks.push({
          ...raw,
          lastSeenMs: nowMs,
          rainbowIntensity: raw.jawOpen > 0.35 ? 0.4 : 0,
          auraIntensity: Math.max(raw.smileScore, raw.browRaise) > 0.3 ? 0.4 : 0,
        });
      }
    }

    // Keep briefly lost faces for 140ms to avoid 1-frame flicker
    for (let t = 0; t < this.tracks.length; t++) {
      if (!usedTrackIndices.has(t) && nowMs - this.tracks[t].lastSeenMs < 140) {
        nextTracks.push(this.tracks[t]);
      }
    }

    this.tracks = nextTracks.slice(0, 2);

    // 3. Draw active lens for every tracked face
    const timeSec = nowMs * 0.001;
    for (const face of this.tracks) {
      if (face.jawOpen > 0.35 && onMouthOpened) {
        onMouthOpened();
      }

      switch (lensId) {
        case 'bisho_cyber_visor':
          this.drawBishoCyberVisor(ctx, face, timeSec);
          break;
        case 'bisho_neon_halo':
          this.drawBishoNeonHalo(ctx, face, timeSec, nowMs);
          break;
        case 'bisho_aura_eyes':
          this.drawBishoAuraEyes(ctx, face, timeSec, nowMs);
          break;
        case 'cyber_glasses':
          this.drawCyberGlasses(ctx, face, timeSec);
          break;
        case 'royal_crown':
          this.drawRoyalCrown(ctx, face, timeSec);
          break;
        case 'cute_kitty':
          this.drawCuteKitty(ctx, face, timeSec);
          break;
        case 'react_eyes':
          this.drawReactEyes(ctx, face, timeSec, nowMs);
          break;
        case 'butterfly_halo':
          this.drawButterflyHalo(ctx, face, timeSec);
          break;
        case 'rainbow_mouth':
          this.drawRainbowMouth(ctx, face, timeSec, nowMs, canvasH);
          break;
        default:
          break;
      }
    }

    // 4. Update & render active particles (hearts, stars, rainbow sparkles)
    this.updateAndDrawParticles(ctx, dtSec);
  }

  // ==================== BISHO SIGNATURE LENS A: FUTURISTIC CYBER VISOR ====================
  private drawBishoCyberVisor(
    ctx: CanvasRenderingContext2D,
    face: SmoothedFaceTrack,
    t: number
  ): void {
    const center = midPoint(face.leftVisEyeCenter, face.rightVisEyeCenter);
    const scale = face.eyeDist;
    const visorW = scale * 1.62;
    const halfW = visorW * 0.5;
    const visorH = scale * 0.46;
    const halfH = visorH * 0.5;

    ctx.save();
    ctx.translate(center.x, center.y - scale * 0.02);
    ctx.rotate(face.angle);

    // Sleek single-piece curved futuristic shield path
    const traceVisorPath = () => {
      ctx.beginPath();
      ctx.moveTo(-halfW * 0.94, -halfH * 0.62);
      ctx.quadraticCurveTo(0, -halfH * 0.98, halfW * 0.94, -halfH * 0.62);
      ctx.quadraticCurveTo(halfW * 1.05, -halfH * 0.12, halfW * 0.88, halfH * 0.64);
      ctx.quadraticCurveTo(halfW * 0.42, halfH * 0.95, scale * 0.14, halfH * 0.46);
      ctx.quadraticCurveTo(0, halfH * 0.18, -scale * 0.14, halfH * 0.46);
      ctx.quadraticCurveTo(-halfW * 0.42, halfH * 0.95, -halfW * 0.88, halfH * 0.64);
      ctx.quadraticCurveTo(-halfW * 1.05, -halfH * 0.12, -halfW * 0.94, -halfH * 0.62);
      ctx.closePath();
    };

    // 1. Translucent purple-blue holographic visor glass
    ctx.save();
    traceVisorPath();
    const shieldGrad = ctx.createLinearGradient(-halfW, -halfH, halfW, halfH);
    shieldGrad.addColorStop(0, 'rgba(56, 189, 248, 0.56)');
    shieldGrad.addColorStop(0.32, 'rgba(99, 102, 241, 0.52)');
    shieldGrad.addColorStop(0.68, 'rgba(168, 85, 247, 0.58)');
    shieldGrad.addColorStop(1, 'rgba(232, 121, 249, 0.54)');
    ctx.fillStyle = shieldGrad;
    ctx.fill();

    // Clipped gliding specular highlight beam + subtle horizontal HUD scanlines
    ctx.clip();
    const glide = ((t * 0.68) % 2.4) - 1.2;
    const beamX = glide * visorW * 0.9;
    const beamGrad = ctx.createLinearGradient(
      beamX - scale * 0.34,
      -halfH * 1.4,
      beamX + scale * 0.34,
      halfH * 1.4
    );
    beamGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    beamGrad.addColorStop(0.42, 'rgba(255, 255, 255, 0.56)');
    beamGrad.addColorStop(0.55, 'rgba(165, 243, 252, 0.34)');
    beamGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = beamGrad;
    ctx.fillRect(-halfW * 1.2, -halfH * 1.4, visorW * 1.4, visorH * 1.8);

    // Subtle upper rim specular line
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.52)';
    ctx.lineWidth = Math.max(1.2, scale * 0.018);
    ctx.beginPath();
    ctx.moveTo(-halfW * 0.82, -halfH * 0.44);
    ctx.quadraticCurveTo(0, -halfH * 0.78, halfW * 0.82, -halfH * 0.44);
    ctx.stroke();

    // Micro glowing HUD corner ticks inside the visor
    ctx.strokeStyle = 'rgba(165, 243, 252, 0.6)';
    ctx.lineWidth = Math.max(1, scale * 0.014);
    ([-1, 1] as const).forEach((side) => {
      ctx.beginPath();
      ctx.moveTo(side * halfW * 0.72, -halfH * 0.14);
      ctx.lineTo(side * halfW * 0.82, -halfH * 0.14);
      ctx.lineTo(side * halfW * 0.79, halfH * 0.12);
      ctx.stroke();
    });
    ctx.restore();

    // 2. Crisp glowing neon gradient rim
    ctx.save();
    traceVisorPath();
    const rimGrad = ctx.createLinearGradient(-halfW, 0, halfW, 0);
    rimGrad.addColorStop(0, '#38BDF8');
    rimGrad.addColorStop(0.5, '#C084FC');
    rimGrad.addColorStop(1, '#F0ABFC');
    ctx.strokeStyle = rimGrad;
    ctx.lineWidth = Math.max(2.4, scale * 0.038);
    ctx.shadowColor = '#A855F7';
    ctx.shadowBlur = Math.max(12, scale * 0.18);
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = Math.max(1, scale * 0.012);
    ctx.stroke();
    ctx.restore();

    // 3. Sleek metallic side temple anchors
    ctx.save();
    ctx.strokeStyle = '#38BDF8';
    ctx.shadowColor = '#22D3EE';
    ctx.shadowBlur = 8;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(2.2, scale * 0.032);
    ([-1, 1] as const).forEach((side) => {
      ctx.beginPath();
      ctx.moveTo(side * halfW * 0.94, -halfH * 0.42);
      ctx.lineTo(side * halfW * 1.08, -halfH * 0.5);
      ctx.stroke();
    });
    ctx.restore();

    ctx.restore();
  }

  // ==================== BISHO SIGNATURE LENS B: GLOWING NEON HALO ====================
  private drawBishoNeonHalo(
    ctx: CanvasRenderingContext2D,
    face: SmoothedFaceTrack,
    t: number,
    nowMs: number
  ): void {
    const scale = face.eyeDist;
    const upX = Math.sin(face.angle);
    const upY = -Math.cos(face.angle);
    const hoverFloat = Math.sin(t * 2.4) * scale * 0.035;
    const haloDist = face.faceHeight * 0.34 + hoverFloat;
    const cx = face.forehead.x + upX * haloDist;
    const cy = face.forehead.y + upY * haloDist;

    const rx = scale * 0.84;
    const ry = scale * 0.21;
    const isSmiling = face.smileScore > 0.36;
    const glowBoost = isSmiling ? 1.35 : 1;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(face.angle);

    // Ethereal purple aura cloud surrounding the floating ring
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const auraGrad = ctx.createRadialGradient(0, 0, ry * 0.3, 0, 0, rx * 1.35);
    auraGrad.addColorStop(0, `rgba(192, 132, 252, ${(0.28 * glowBoost).toFixed(3)})`);
    auraGrad.addColorStop(0.55, `rgba(168, 85, 247, ${(0.12 * glowBoost).toFixed(3)})`);
    auraGrad.addColorStop(1, 'rgba(168, 85, 247, 0)');
    ctx.fillStyle = auraGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx * 1.35, ry * 2.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Outer neon violet tube
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    const ringGrad = ctx.createLinearGradient(-rx, 0, rx, 0);
    ringGrad.addColorStop(0, '#A855F7');
    ringGrad.addColorStop(0.35, '#E879F9');
    ringGrad.addColorStop(0.65, '#C084FC');
    ringGrad.addColorStop(1, '#818CF8');
    ctx.strokeStyle = ringGrad;
    ctx.lineWidth = Math.max(3.2, scale * 0.048);
    ctx.shadowColor = '#C084FC';
    ctx.shadowBlur = Math.max(16, scale * 0.28 * glowBoost);
    ctx.stroke();

    // Crisp incandescent white-lilac inner filament
    ctx.shadowBlur = 4;
    ctx.strokeStyle = 'rgba(255, 250, 255, 0.92)';
    ctx.lineWidth = Math.max(1.2, scale * 0.017);
    ctx.stroke();
    ctx.restore();

    // Orbiting tiny bright light motes along the halo ring
    for (let i = 0; i < 4; i++) {
      const a = t * 1.55 + (i * Math.PI) / 2;
      const mx = Math.cos(a) * rx;
      const my = Math.sin(a) * ry;
      const twinkle = 0.55 + 0.45 * Math.sin(t * 5.2 + i * 1.9);
      this.drawFourPointStar(
        ctx,
        mx,
        my,
        scale * 0.085 * twinkle * glowBoost,
        `rgba(250, 232, 255, ${(0.85 * twinkle).toFixed(3)})`
      );
    }

    ctx.restore();

    // Disperse small sparkling light particles from the halo whenever the user smiles!
    if (isSmiling && nowMs - this.lastParticleSpawnMs > 60) {
      this.lastParticleSpawnMs = nowMs;
      const sparkColors = ['#FFFFFF', '#F5D0FE', '#C084FC', '#E879F9', '#A5F3FC'];
      for (let i = 0; i < 3; i++) {
        if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
        const theta = Math.random() * Math.PI * 2;
        const localX = Math.cos(theta) * rx;
        const localY = Math.sin(theta) * ry;
        const cosA = Math.cos(face.angle);
        const sinA = Math.sin(face.angle);
        const worldX = cx + localX * cosA - localY * sinA;
        const worldY = cy + localX * sinA + localY * cosA;
        const burstAngle = theta + (Math.random() - 0.5) * 0.6;
        const speed = scale * (0.45 + Math.random() * 0.85);
        this.particles.push({
          x: worldX,
          y: worldY,
          vx: Math.cos(burstAngle) * speed,
          vy: Math.sin(burstAngle) * speed - scale * 0.35,
          size: scale * (0.075 + Math.random() * 0.075),
          alpha: 1,
          life: 0,
          maxLife: 0.75 + Math.random() * 0.5,
          rotation: Math.random() * Math.PI,
          vRot: (Math.random() - 0.5) * 4.5,
          kind: 'spark',
          color: sparkColors[Math.floor(Math.random() * sparkColors.length)],
        });
      }
    }
  }

  // ==================== BISHO SIGNATURE LENS C: INTERACTIVE AURA EYES & CHEEKS ====================
  private drawBishoAuraEyes(
    ctx: CanvasRenderingContext2D,
    face: SmoothedFaceTrack,
    t: number,
    nowMs: number
  ): void {
    const scale = face.eyeDist;
    const auraPower = face.auraIntensity; // rises smoothly on eyebrow raise OR smile!

    // 1. Soft purple cinematic aura glow surrounding the face on eyebrow raise or smile
    if (auraPower > 0.03) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const faceCenter = midPoint(face.noseBridge, face.noseTip);
      const auraR = Math.max(face.faceHeight, scale * 1.95) * (0.95 + auraPower * 0.16);
      const faceAura = ctx.createRadialGradient(
        faceCenter.x,
        faceCenter.y,
        scale * 0.45,
        faceCenter.x,
        faceCenter.y,
        auraR
      );
      faceAura.addColorStop(0, 'rgba(192, 132, 252, 0)');
      faceAura.addColorStop(0.55, `rgba(192, 132, 252, ${(0.24 * auraPower).toFixed(3)})`);
      faceAura.addColorStop(0.8, `rgba(232, 121, 249, ${(0.3 * auraPower).toFixed(3)})`);
      faceAura.addColorStop(1, 'rgba(168, 85, 247, 0)');
      ctx.fillStyle = faceAura;
      ctx.beginPath();
      ctx.arc(faceCenter.x, faceCenter.y, auraR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 2. Soft luminous peach-lilac cheek radiance
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const cheekR = scale * 0.34;
    [face.leftCheek, face.rightCheek].forEach((cheek) => {
      const cheekGrad = ctx.createRadialGradient(cheek.x, cheek.y, cheekR * 0.08, cheek.x, cheek.y, cheekR);
      cheekGrad.addColorStop(0, `rgba(255, 226, 244, ${(0.28 + auraPower * 0.14).toFixed(3)})`);
      cheekGrad.addColorStop(0.5, `rgba(244, 152, 210, ${(0.14 + auraPower * 0.1).toFixed(3)})`);
      cheekGrad.addColorStop(1, 'rgba(244, 152, 210, 0)');
      ctx.fillStyle = cheekGrad;
      ctx.beginPath();
      ctx.arc(cheek.x, cheek.y, cheekR, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();

    // 3. Delicate crystalline starlight sparkles around outer eye corners & under-eyes
    const eyeSpecs = [
      { eye: face.leftVisEyeOuter, side: -1 },
      { eye: face.rightVisEyeOuter, side: 1 },
    ];
    eyeSpecs.forEach(({ eye, side }, idx) => {
      ctx.save();
      ctx.translate(eye.x, eye.y);
      ctx.rotate(face.angle);

      // Soft starlit eye-corner shimmer
      const shimmerR = scale * 0.24;
      const shimmerGrad = ctx.createRadialGradient(side * scale * 0.05, 0, 0, side * scale * 0.05, 0, shimmerR);
      shimmerGrad.addColorStop(0, `rgba(255, 255, 255, ${(0.3 + auraPower * 0.22).toFixed(3)})`);
      shimmerGrad.addColorStop(0.5, `rgba(216, 180, 254, ${(0.18 + auraPower * 0.18).toFixed(3)})`);
      shimmerGrad.addColorStop(1, 'rgba(216, 180, 254, 0)');
      ctx.fillStyle = shimmerGrad;
      ctx.beginPath();
      ctx.arc(side * scale * 0.05, 0, shimmerR, 0, Math.PI * 2);
      ctx.fill();

      // Primary 4-point star near outer eye corner
      const p1 = 0.65 + 0.35 * Math.sin(t * 4.4 + idx * 1.6);
      ctx.shadowColor = '#E879F9';
      ctx.shadowBlur = 8;
      this.drawFourPointStar(
        ctx,
        side * scale * 0.14,
        -scale * 0.06,
        scale * (0.1 + auraPower * 0.045) * p1,
        `rgba(255, 255, 255, ${(0.88 * p1).toFixed(3)})`
      );

      // Secondary tiny under-eye starlet
      const p2 = 0.55 + 0.45 * Math.sin(t * 5.6 + idx * 2.4 + 1.1);
      this.drawFourPointStar(
        ctx,
        side * scale * 0.02,
        scale * 0.14,
        scale * (0.065 + auraPower * 0.03) * p2,
        `rgba(245, 208, 254, ${(0.85 * p2).toFixed(3)})`
      );

      // Tiny highlight dot
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.arc(side * scale * 0.2, scale * 0.07, Math.max(1.2, scale * 0.018), 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.fill();
      ctx.restore();
    });

    // Spawn delicate floating purple-white stars around the face when brow raised or smiling
    if (auraPower > 0.32 && nowMs - this.lastParticleSpawnMs > 75) {
      this.lastParticleSpawnMs = nowMs;
      const palette = ['#FFFFFF', '#E9D5FF', '#F0ABFC', '#C084FC'];
      for (let i = 0; i < 2; i++) {
        if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
        const origin = i === 0 ? face.leftVisEyeOuter : face.rightVisEyeOuter;
        const side = i === 0 ? -1 : 1;
        this.particles.push({
          x: origin.x + side * scale * (0.1 + Math.random() * 0.2),
          y: origin.y + (Math.random() - 0.5) * scale * 0.25,
          vx: side * scale * (0.25 + Math.random() * 0.45),
          vy: -scale * (0.35 + Math.random() * 0.55),
          size: scale * (0.07 + Math.random() * 0.065),
          alpha: 1,
          life: 0,
          maxLife: 0.8 + Math.random() * 0.45,
          rotation: Math.random() * Math.PI,
          vRot: (Math.random() - 0.5) * 3.5,
          kind: 'star',
          color: palette[Math.floor(Math.random() * palette.length)],
        });
      }
    }
  }

  // ==================== LENS 1: NEON BISHO CYBER GLASSES ====================
  private drawCyberGlasses(
    ctx: CanvasRenderingContext2D,
    face: SmoothedFaceTrack,
    t: number
  ): void {
    const center = midPoint(face.leftVisEyeCenter, face.rightVisEyeCenter);
    const scale = face.eyeDist;
    const frameW = scale * 1.48;
    const lensW = scale * 0.56;
    const lensH = scale * 0.34;
    const bridgeGap = scale * 0.12;

    ctx.save();
    ctx.translate(center.x, center.y);
    ctx.rotate(face.angle);

    // Soft neon aura behind frames
    const drawLensPath = (side: -1 | 1) => {
      const xStart = side * bridgeGap;
      const xOuter = side * (bridgeGap + lensW);
      const topY = -lensH * 0.54;
      const botY = lensH * 0.52;
      const cornerTilt = lensH * 0.14;

      ctx.beginPath();
      ctx.moveTo(xStart, topY + cornerTilt * 0.3);
      ctx.lineTo(xOuter, topY - cornerTilt * 0.3);
      ctx.quadraticCurveTo(
        xOuter + side * lensW * 0.08,
        0,
        xOuter - side * lensW * 0.12,
        botY
      );
      ctx.quadraticCurveTo(
        side * (bridgeGap + lensW * 0.42),
        botY + lensH * 0.16,
        xStart + side * lensW * 0.05,
        botY * 0.65
      );
      ctx.closePath();
    };

    // Animated diagonal shine offset
    const sweep = ((t * 0.75) % 2.4) - 0.7; // sweeps across lenses smoothly

    ([-1, 1] as const).forEach((side) => {
      ctx.save();
      drawLensPath(side);

      // Dark cyber tinted glass gradient
      const lensGrad = ctx.createLinearGradient(0, -lensH, 0, lensH);
      lensGrad.addColorStop(0, 'rgba(24, 10, 48, 0.88)');
      lensGrad.addColorStop(0.5, 'rgba(67, 20, 128, 0.74)');
      lensGrad.addColorStop(1, 'rgba(8, 145, 178, 0.78)');
      ctx.fillStyle = lensGrad;
      ctx.fill();

      // Clipped moving diagonal glass reflection
      ctx.clip();
      const glossX = side * (bridgeGap + lensW * 0.5) + sweep * lensW * 1.4;
      const glossGrad = ctx.createLinearGradient(glossX - lensW * 0.3, -lensH, glossX + lensW * 0.3, lensH);
      glossGrad.addColorStop(0, 'rgba(255,255,255,0)');
      glossGrad.addColorStop(0.45, 'rgba(255,255,255,0.42)');
      glossGrad.addColorStop(0.55, 'rgba(34,211,238,0.28)');
      glossGrad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = glossGrad;
      ctx.fillRect(-frameW, -lensH * 1.2, frameW * 2, lensH * 2.4);

      // Subtle top rim highlight
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = Math.max(1, scale * 0.015);
      ctx.beginPath();
      ctx.moveTo(side * (bridgeGap + lensW * 0.1), -lensH * 0.38);
      ctx.lineTo(side * (bridgeGap + lensW * 0.85), -lensH * 0.44);
      ctx.stroke();
      ctx.restore();

      // Glowing Neon Frame Outline
      ctx.save();
      drawLensPath(side);
      const neonGrad = ctx.createLinearGradient(-frameW * 0.5, -lensH, frameW * 0.5, lensH);
      neonGrad.addColorStop(0, '#22D3EE');
      neonGrad.addColorStop(0.5, '#C084FC');
      neonGrad.addColorStop(1, '#E879F9');
      ctx.strokeStyle = neonGrad;
      ctx.lineWidth = Math.max(2.6, scale * 0.044);
      ctx.shadowColor = '#A855F7';
      ctx.shadowBlur = Math.max(10, scale * 0.16);
      ctx.lineJoin = 'round';
      ctx.stroke();

      // Crisp inner white-neon core stroke
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.lineWidth = Math.max(1, scale * 0.014);
      ctx.shadowBlur = 0;
      ctx.stroke();
      ctx.restore();
    });

    // Double cyber nose bridge bar
    ctx.save();
    ctx.strokeStyle = '#38BDF8';
    ctx.shadowColor = '#22D3EE';
    ctx.shadowBlur = Math.max(8, scale * 0.12);
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(2.4, scale * 0.036);
    ctx.beginPath();
    ctx.moveTo(-bridgeGap * 1.05, -lensH * 0.44);
    ctx.quadraticCurveTo(0, -lensH * 0.56, bridgeGap * 1.05, -lensH * 0.44);
    ctx.stroke();

    ctx.strokeStyle = '#E879F9';
    ctx.lineWidth = Math.max(1.8, scale * 0.024);
    ctx.beginPath();
    ctx.moveTo(-bridgeGap * 0.95, -lensH * 0.12);
    ctx.quadraticCurveTo(0, -lensH * 0.22, bridgeGap * 0.95, -lensH * 0.12);
    ctx.stroke();

    // Glowing temple wing accents on outer edges
    ([-1, 1] as const).forEach((side) => {
      ctx.beginPath();
      ctx.moveTo(side * (bridgeGap + lensW), -lensH * 0.48);
      ctx.lineTo(side * (bridgeGap + lensW + scale * 0.12), -lensH * 0.54);
      ctx.strokeStyle = '#22D3EE';
      ctx.lineWidth = Math.max(2.5, scale * 0.038);
      ctx.stroke();
    });
    ctx.restore();

    ctx.restore();
  }

  // ==================== LENS 2: ROYAL 3D GOLDEN CROWN ====================
  private drawRoyalCrown(
    ctx: CanvasRenderingContext2D,
    face: SmoothedFaceTrack,
    t: number
  ): void {
    const scale = face.eyeDist;
    const upX = Math.sin(face.angle);
    const upY = -Math.cos(face.angle);
    const crownDist = face.faceHeight * 0.18;
    const cx = face.forehead.x + upX * crownDist;
    const cy = face.forehead.y + upY * crownDist;

    const w = scale * 1.24;
    const h = scale * 0.72;
    const hoverBob = Math.sin(t * 2.6) * scale * 0.025;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(face.angle);
    ctx.translate(0, hoverBob);

    // Subtle golden glow halo behind crown
    const aura = ctx.createRadialGradient(0, -h * 0.35, h * 0.1, 0, -h * 0.35, w * 0.8);
    aura.addColorStop(0, 'rgba(253, 224, 71, 0.32)');
    aura.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, -h * 0.35, w * 0.8, 0, Math.PI * 2);
    ctx.fill();

    // Inner crimson royal velvet cushion
    ctx.beginPath();
    ctx.ellipse(0, -h * 0.24, w * 0.42, h * 0.3, 0, Math.PI, 0);
    const velvetGrad = ctx.createLinearGradient(0, -h * 0.58, 0, 0);
    velvetGrad.addColorStop(0, '#DC2626');
    velvetGrad.addColorStop(1, '#7F1D1D');
    ctx.fillStyle = velvetGrad;
    ctx.fill();

    // Back crown peaks (for 3D depth)
    ctx.beginPath();
    ctx.moveTo(-w * 0.44, -h * 0.12);
    ctx.lineTo(-w * 0.32, -h * 0.72);
    ctx.lineTo(-w * 0.12, -h * 0.32);
    ctx.lineTo(w * 0.12, -h * 0.32);
    ctx.lineTo(w * 0.32, -h * 0.72);
    ctx.lineTo(w * 0.44, -h * 0.12);
    ctx.closePath();
    ctx.fillStyle = '#92400E';
    ctx.fill();

    // Front 5-peak golden metallic crown silhouette
    const goldGrad = ctx.createLinearGradient(-w * 0.5, -h, w * 0.5, h * 0.15);
    goldGrad.addColorStop(0, '#B45309');
    goldGrad.addColorStop(0.24, '#FCD34D');
    goldGrad.addColorStop(0.5, '#FEF08A');
    goldGrad.addColorStop(0.76, '#F59E0B');
    goldGrad.addColorStop(1, '#92400E');

    ctx.save();
    ctx.shadowColor = 'rgba(245, 158, 11, 0.55)';
    ctx.shadowBlur = Math.max(8, scale * 0.12);
    ctx.beginPath();
    ctx.moveTo(-w * 0.46, 0);
    ctx.lineTo(-w * 0.54, -h * 0.62);
    ctx.lineTo(-w * 0.26, -h * 0.34);
    ctx.lineTo(0, -h * 0.94);
    ctx.lineTo(w * 0.26, -h * 0.34);
    ctx.lineTo(w * 0.54, -h * 0.62);
    ctx.lineTo(w * 0.46, 0);
    ctx.quadraticCurveTo(0, h * 0.16, -w * 0.46, 0);
    ctx.closePath();
    ctx.fillStyle = goldGrad;
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, scale * 0.02);
    ctx.strokeStyle = '#FEF9C3';
    ctx.stroke();
    ctx.restore();

    // Lower ornate golden rim band
    ctx.beginPath();
    ctx.moveTo(-w * 0.46, -h * 0.03);
    ctx.quadraticCurveTo(0, h * 0.12, w * 0.46, -h * 0.03);
    ctx.lineTo(w * 0.45, -h * 0.18);
    ctx.quadraticCurveTo(0, -h * 0.03, -w * 0.45, -h * 0.18);
    ctx.closePath();
    const bandGrad = ctx.createLinearGradient(-w * 0.45, 0, w * 0.45, 0);
    bandGrad.addColorStop(0, '#B45309');
    bandGrad.addColorStop(0.5, '#FDE047');
    bandGrad.addColorStop(1, '#B45309');
    ctx.fillStyle = bandGrad;
    ctx.fill();

    // Crown peak pearls
    const peakPoints: Point2D[] = [
      { x: -w * 0.54, y: -h * 0.64 },
      { x: 0, y: -h * 0.97 },
      { x: w * 0.54, y: -h * 0.64 },
    ];
    peakPoints.forEach((pt, idx) => {
      const r = idx === 1 ? scale * 0.068 : scale * 0.048;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
      ctx.fillStyle = '#FEF08A';
      ctx.fill();
      ctx.strokeStyle = '#D97706';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    });

    // Faceted royal gemstones on the band
    const gems = [
      { x: 0, y: -h * 0.12, r: scale * 0.072, color: '#EF4444', glow: '#FCA5A5' },
      { x: -w * 0.24, y: -h * 0.1, r: scale * 0.052, color: '#3B82F6', glow: '#93C5FD' },
      { x: w * 0.24, y: -h * 0.1, r: scale * 0.052, color: '#10B981', glow: '#6EE7B7' },
    ];
    gems.forEach((gem) => {
      ctx.beginPath();
      ctx.moveTo(gem.x, gem.y - gem.r);
      ctx.lineTo(gem.x + gem.r * 0.8, gem.y);
      ctx.lineTo(gem.x, gem.y + gem.r);
      ctx.lineTo(gem.x - gem.r * 0.8, gem.y);
      ctx.closePath();
      ctx.fillStyle = gem.color;
      ctx.fill();
      ctx.strokeStyle = '#FEF9C3';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Specular glint
      ctx.beginPath();
      ctx.arc(gem.x - gem.r * 0.2, gem.y - gem.r * 0.25, gem.r * 0.24, 0, Math.PI * 2);
      ctx.fillStyle = gem.glow;
      ctx.fill();
    });

    // Animated sparkling 4-point glints around crown
    const sparkleAnchors = [
      { x: -w * 0.62, y: -h * 0.85, phase: 0 },
      { x: w * 0.6, y: -h * 0.8, phase: 2.1 },
      { x: 0, y: -h * 1.18, phase: 4.2 },
    ];
    sparkleAnchors.forEach((sp) => {
      const pulse = 0.45 + 0.55 * Math.sin(t * 4.5 + sp.phase);
      this.drawFourPointStar(ctx, sp.x, sp.y, scale * 0.11 * pulse, `rgba(255, 251, 214, ${pulse})`);
    });

    ctx.restore();
  }

  // ==================== LENS 3: CUTE KITTY + ROSY BLUSH ====================
  private drawCuteKitty(
    ctx: CanvasRenderingContext2D,
    face: SmoothedFaceTrack,
    t: number
  ): void {
    const scale = face.eyeDist;

    // 1. Soft subtle skin luminosity over face center
    ctx.save();
    const glowGrad = ctx.createRadialGradient(
      face.noseTip.x,
      face.noseTip.y,
      scale * 0.1,
      face.noseTip.x,
      face.noseTip.y,
      scale * 1.35
    );
    glowGrad.addColorStop(0, 'rgba(255, 236, 240, 0.14)');
    glowGrad.addColorStop(1, 'rgba(255, 236, 240, 0)');
    ctx.fillStyle = glowGrad;
    ctx.beginPath();
    ctx.arc(face.noseTip.x, face.noseTip.y, scale * 1.35, 0, Math.PI * 2);
    ctx.fill();

    // 2. Soft Rosy Pink Cheek Blush (radialGradient)
    const blushRadius = scale * 0.34;
    [face.leftCheek, face.rightCheek].forEach((cheek) => {
      const blushGrad = ctx.createRadialGradient(
        cheek.x,
        cheek.y,
        blushRadius * 0.08,
        cheek.x,
        cheek.y,
        blushRadius
      );
      blushGrad.addColorStop(0, 'rgba(255, 105, 165, 0.46)');
      blushGrad.addColorStop(0.55, 'rgba(255, 130, 180, 0.22)');
      blushGrad.addColorStop(1, 'rgba(255, 130, 180, 0)');
      ctx.fillStyle = blushGrad;
      ctx.beginPath();
      ctx.arc(cheek.x, cheek.y, blushRadius, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();

    // 3. Cute animated kitty ears above forehead
    const upX = Math.sin(face.angle);
    const upY = -Math.cos(face.angle);
    const earAnchorX = face.forehead.x + upX * (face.faceHeight * 0.08);
    const earAnchorY = face.forehead.y + upY * (face.faceHeight * 0.08);

    ctx.save();
    ctx.translate(earAnchorX, earAnchorY);
    ctx.rotate(face.angle);

    ([-1, 1] as const).forEach((side) => {
      const wiggle = Math.sin(t * 3.8 + side * 1.2) * 0.06;
      ctx.save();
      ctx.translate(side * scale * 0.56, 0);
      ctx.rotate(side * 0.24 + wiggle);

      const earW = scale * 0.48;
      const earH = scale * 0.62;

      // Outer plush white-cream ear
      ctx.beginPath();
      ctx.moveTo(-earW * 0.5, earH * 0.1);
      ctx.quadraticCurveTo(-earW * 0.38, -earH * 0.72, 0, -earH);
      ctx.quadraticCurveTo(earW * 0.38, -earH * 0.72, earW * 0.5, earH * 0.1);
      ctx.quadraticCurveTo(0, earH * 0.22, -earW * 0.5, earH * 0.1);
      ctx.closePath();

      const outerGrad = ctx.createLinearGradient(0, -earH, 0, earH * 0.2);
      outerGrad.addColorStop(0, '#FFFFFF');
      outerGrad.addColorStop(1, '#FCE7F3');
      ctx.fillStyle = outerGrad;
      ctx.shadowColor = 'rgba(244, 114, 182, 0.35)';
      ctx.shadowBlur = 10;
      ctx.fill();
      ctx.lineWidth = Math.max(2, scale * 0.025);
      ctx.strokeStyle = 'rgba(251, 207, 232, 0.9)';
      ctx.stroke();

      // Inner warm pink ear
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.moveTo(-earW * 0.28, earH * 0.02);
      ctx.quadraticCurveTo(-earW * 0.2, -earH * 0.52, 0, -earH * 0.72);
      ctx.quadraticCurveTo(earW * 0.2, -earH * 0.52, earW * 0.28, earH * 0.02);
      ctx.closePath();
      const innerGrad = ctx.createLinearGradient(0, -earH * 0.72, 0, 0);
      innerGrad.addColorStop(0, '#F472B6');
      innerGrad.addColorStop(1, '#FBCFE8');
      ctx.fillStyle = innerGrad;
      ctx.fill();

      ctx.restore();
    });
    ctx.restore();

    // 4. Glossy cute pink nose + delicate whiskers
    ctx.save();
    ctx.translate(face.noseTip.x, face.noseTip.y);
    ctx.rotate(face.angle);

    // Delicate whiskers on both sides
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.82)';
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1.6, scale * 0.02);
    ([-1, 1] as const).forEach((side) => {
      const startX = side * scale * 0.2;
      const lengths = [0.62, 0.7, 0.58];
      const yOffsets = [-0.07, 0.03, 0.13];
      const tilts = [-0.14, 0.02, 0.17];
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(startX, scale * yOffsets[i]);
        ctx.quadraticCurveTo(
          side * scale * (0.2 + lengths[i] * 0.5),
          scale * (yOffsets[i] + tilts[i] * 0.35),
          side * scale * (0.2 + lengths[i]),
          scale * (yOffsets[i] + tilts[i])
        );
        ctx.stroke();
      }
    });

    // Cute rounded pink nose
    const nw = scale * 0.17;
    const nh = scale * 0.12;
    ctx.beginPath();
    ctx.moveTo(-nw, -nh * 0.35);
    ctx.quadraticCurveTo(0, -nh * 0.72, nw, -nh * 0.35);
    ctx.quadraticCurveTo(nw * 0.65, nh * 0.7, 0, nh * 0.85);
    ctx.quadraticCurveTo(-nw * 0.65, nh * 0.7, -nw, -nh * 0.35);
    ctx.closePath();

    const noseGrad = ctx.createLinearGradient(0, -nh, 0, nh);
    noseGrad.addColorStop(0, '#FF85B3');
    noseGrad.addColorStop(1, '#EC4899');
    ctx.fillStyle = noseGrad;
    ctx.shadowColor = 'rgba(236, 72, 153, 0.45)';
    ctx.shadowBlur = 8;
    ctx.fill();

    // Nose specular highlight
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.ellipse(-nw * 0.28, -nh * 0.2, nw * 0.24, nh * 0.16, -0.3, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fill();

    ctx.restore();
  }

  // ==================== LENS 4: INTERACTIVE HEART / SPARK EYES ====================
  private drawReactEyes(
    ctx: CanvasRenderingContext2D,
    face: SmoothedFaceTrack,
    t: number,
    nowMs: number
  ): void {
    const scale = face.eyeDist;
    const excited = face.smileScore > 0.4 || face.jawOpen > 0.35;
    const pulse = 1 + Math.sin(t * (excited ? 12 : 5.2)) * (excited ? 0.16 : 0.08);
    const heartSize = scale * 0.28 * pulse;

    [face.leftVisEyeCenter, face.rightVisEyeCenter].forEach((eye) => {
      ctx.save();
      ctx.translate(eye.x, eye.y);
      ctx.rotate(face.angle);

      // Radiant pink-gold glow around heart eye
      ctx.shadowColor = excited ? '#FF9500' : '#FF2E93';
      ctx.shadowBlur = Math.max(12, scale * 0.2);

      const heartGrad = ctx.createLinearGradient(0, -heartSize, 0, heartSize);
      if (excited) {
        heartGrad.addColorStop(0, '#FDE047');
        heartGrad.addColorStop(0.45, '#FF3B7F');
        heartGrad.addColorStop(1, '#DB2777');
      } else {
        heartGrad.addColorStop(0, '#FF7EB3');
        heartGrad.addColorStop(0.5, '#FF2E93');
        heartGrad.addColorStop(1, '#BE185D');
      }

      this.drawHeartShape(ctx, 0, 0, heartSize, heartGrad);

      // Inner glossy shine
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.ellipse(-heartSize * 0.34, -heartSize * 0.28, heartSize * 0.18, heartSize * 0.1, -0.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.fill();
      ctx.restore();
    });

    // Spawn flying hearts & golden stars when smiling or opening mouth!
    if (excited && nowMs - this.lastParticleSpawnMs > 65) {
      this.lastParticleSpawnMs = nowMs;
      const palette = ['#FF2E93', '#F472B6', '#FDE047', '#FB7185', '#C084FC'];
      for (let i = 0; i < 3; i++) {
        if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
        const origin = i === 0 ? face.leftVisEyeCenter : i === 1 ? face.rightVisEyeCenter : face.mouthCenter;
        const spreadAngle = -Math.PI / 2 + (Math.random() - 0.5) * 1.9;
        const speed = scale * (0.9 + Math.random() * 1.2);
        this.particles.push({
          x: origin.x + (Math.random() - 0.5) * scale * 0.35,
          y: origin.y + (Math.random() - 0.5) * scale * 0.2,
          vx: Math.cos(spreadAngle) * speed,
          vy: Math.sin(spreadAngle) * speed - scale * 0.35,
          size: scale * (0.12 + Math.random() * 0.11),
          alpha: 1,
          life: 0,
          maxLife: 1.0 + Math.random() * 0.6,
          rotation: (Math.random() - 0.5) * 0.6,
          vRot: (Math.random() - 0.5) * 3.5,
          kind: Math.random() > 0.35 ? 'heart' : 'star',
          color: palette[Math.floor(Math.random() * palette.length)],
        });
      }
    }
  }

  // ==================== LENS 5: GLITTERING BUTTERFLY HALO ====================
  private drawButterflyHalo(
    ctx: CanvasRenderingContext2D,
    face: SmoothedFaceTrack,
    t: number
  ): void {
    const scale = face.eyeDist;
    const upX = Math.sin(face.angle);
    const upY = -Math.cos(face.angle);
    const haloCx = face.forehead.x + upX * (face.faceHeight * 0.3);
    const haloCy = face.forehead.y + upY * (face.faceHeight * 0.3);

    const rx = scale * 0.86;
    const ry = scale * 0.22;

    ctx.save();
    ctx.translate(haloCx, haloCy);
    ctx.rotate(face.angle);

    // Ethereal glowing halo ring
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    const ringGrad = ctx.createLinearGradient(-rx, 0, rx, 0);
    ringGrad.addColorStop(0, 'rgba(192, 132, 252, 0.25)');
    ringGrad.addColorStop(0.5, 'rgba(253, 224, 71, 0.72)');
    ringGrad.addColorStop(1, 'rgba(232, 121, 249, 0.25)');
    ctx.strokeStyle = ringGrad;
    ctx.lineWidth = Math.max(2, scale * 0.025);
    ctx.shadowColor = '#E879F9';
    ctx.shadowBlur = 14;
    ctx.stroke();
    ctx.restore();

    // Orbiting shimmering purple & gold butterflies (sorted by depth z)
    const count = 6;
    const butterflies = Array.from({ length: count }).map((_, idx) => {
      const orbitAngle = t * 1.15 + (idx * Math.PI * 2) / count;
      const bx = Math.cos(orbitAngle) * rx;
      const by = Math.sin(orbitAngle) * ry + Math.sin(t * 3.2 + idx * 1.4) * scale * 0.06;
      const depth = (Math.sin(orbitAngle) + 1) * 0.5; // 0 back -> 1 front
      const bScale = scale * (0.14 + depth * 0.1);
      const wingFlap = 0.35 + Math.abs(Math.sin(t * 9.5 + idx * 1.7)) * 0.65;
      const tilt = Math.cos(orbitAngle) * 0.35;
      const isGold = idx % 2 === 1;
      return { bx, by, depth, bScale, wingFlap, tilt, isGold, idx };
    });

    butterflies.sort((a, b) => a.depth - b.depth);

    butterflies.forEach((b) => {
      ctx.save();
      ctx.translate(b.bx, b.by);
      ctx.rotate(b.tilt);

      const primary = b.isGold ? '#FDE047' : '#C084FC';
      const secondary = b.isGold ? '#F59E0B' : '#E879F9';
      ctx.shadowColor = primary;
      ctx.shadowBlur = 10;

      // Left & right animated wings
      ([-1, 1] as const).forEach((side) => {
        ctx.save();
        ctx.scale(side * b.wingFlap, 1);

        // Upper wing
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(b.bScale * 0.4, -b.bScale * 0.95, b.bScale * 1.25, -b.bScale * 0.55, b.bScale * 0.88, 0.08 * b.bScale);
        ctx.quadraticCurveTo(b.bScale * 0.4, b.bScale * 0.2, 0, 0);
        const wingGrad = ctx.createRadialGradient(b.bScale * 0.45, -b.bScale * 0.3, 1, b.bScale * 0.45, -b.bScale * 0.3, b.bScale);
        wingGrad.addColorStop(0, '#FFFFFF');
        wingGrad.addColorStop(0.38, primary);
        wingGrad.addColorStop(1, secondary);
        ctx.fillStyle = wingGrad;
        ctx.fill();

        // Lower wing
        ctx.beginPath();
        ctx.moveTo(0, b.bScale * 0.05);
        ctx.bezierCurveTo(b.bScale * 0.72, b.bScale * 0.1, b.bScale * 0.68, b.bScale * 0.75, b.bScale * 0.16, b.bScale * 0.55);
        ctx.closePath();
        ctx.fillStyle = secondary;
        ctx.fill();

        ctx.restore();
      });

      // Tiny glowing butterfly body
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.ellipse(0, 0, Math.max(1.2, b.bScale * 0.08), b.bScale * 0.32, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();

      // Trailing sparkle near front butterflies
      if (b.depth > 0.45) {
        const twinkle = 0.4 + 0.6 * Math.sin(t * 6 + b.idx * 2);
        this.drawFourPointStar(
          ctx,
          -b.bScale * 0.95,
          b.bScale * 0.4,
          b.bScale * 0.38 * twinkle,
          `rgba(255, 250, 220, ${twinkle})`
        );
      }

      ctx.restore();
    });

    ctx.restore();
  }

  // ==================== LENS 6: SNAPCHAT MOUTH RAINBOW ====================
  private drawRainbowMouth(
    ctx: CanvasRenderingContext2D,
    face: SmoothedFaceTrack,
    t: number,
    nowMs: number,
    canvasH: number
  ): void {
    const intensity = face.rainbowIntensity;
    if (intensity < 0.04) return;

    const scale = face.eyeDist;
    const topW = Math.max(face.mouthWidth * 0.92, scale * 0.46) * (0.75 + 0.35 * intensity);
    const streamLen = Math.max(canvasH - face.mouthCenter.y + 80, scale * 3.8) * Math.min(1, intensity * 1.35);
    const botW = topW * 2.15;

    const bands = ['#FF3B30', '#FF9500', '#FFCC00', '#34C759', '#00B4D8', '#A855F7'];
    const segments = 18;

    ctx.save();
    ctx.translate(face.mouthCenter.x, face.mouthCenter.y);
    ctx.rotate(face.angle * 0.35);
    ctx.globalAlpha = Math.min(0.94, intensity * 1.15);

    // Draw flowing 6-color wavy rainbow ribbons
    for (let b = 0; b < bands.length; b++) {
      const f0 = b / bands.length - 0.5;
      const f1 = (b + 1) / bands.length - 0.5;

      ctx.beginPath();
      for (let s = 0; s <= segments; s++) {
        const p = s / segments;
        const y = p * streamLen;
        const widthAtP = lerp(topW, botW, Math.pow(p, 0.85));
        const wave = Math.sin(p * 8 - t * 11) * scale * 0.055 * p;
        const x = f0 * widthAtP + wave;
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      for (let s = segments; s >= 0; s--) {
        const p = s / segments;
        const y = p * streamLen;
        const widthAtP = lerp(topW, botW, Math.pow(p, 0.85));
        const wave = Math.sin(p * 8 - t * 11) * scale * 0.055 * p;
        const x = f1 * widthAtP + wave;
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = bands[b];
      ctx.fill();
    }

    // Translucent glossy vertical sheen down the rainbow waterfall
    const sheenGrad = ctx.createLinearGradient(-topW * 0.5, 0, topW * 0.5, 0);
    sheenGrad.addColorStop(0, 'rgba(255,255,255,0.22)');
    sheenGrad.addColorStop(0.3, 'rgba(255,255,255,0.04)');
    sheenGrad.addColorStop(0.55, 'rgba(255,255,255,0.28)');
    sheenGrad.addColorStop(1, 'rgba(255,255,255,0.08)');
    ctx.fillStyle = sheenGrad;
    ctx.beginPath();
    ctx.moveTo(-topW * 0.45, 0);
    ctx.lineTo(topW * 0.45, 0);
    ctx.lineTo(botW * 0.45, streamLen);
    ctx.lineTo(-botW * 0.45, streamLen);
    ctx.closePath();
    ctx.fill();

    // Cute puffy white cloud foam right at the mouth opening
    const cloudPuffs = [-0.36, -0.14, 0.1, 0.34];
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    cloudPuffs.forEach((ratio, idx) => {
      const puffR = topW * (idx === 1 || idx === 2 ? 0.2 : 0.15);
      const bob = Math.sin(t * 9 + idx * 1.5) * 2.5;
      ctx.beginPath();
      ctx.arc(ratio * topW, bob, puffR, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.restore();

    // Spawn sparkling stars cascading along the rainbow
    if (intensity > 0.35 && nowMs - this.lastParticleSpawnMs > 55) {
      this.lastParticleSpawnMs = nowMs;
      const starColors = ['#FFFFFF', '#FEF08A', '#F9A8D4', '#7DD3FC'];
      for (let i = 0; i < 2; i++) {
        if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
        this.particles.push({
          x: face.mouthCenter.x + (Math.random() - 0.5) * topW * 1.1,
          y: face.mouthCenter.y + Math.random() * scale * 0.6,
          vx: (Math.random() - 0.5) * scale * 0.9,
          vy: scale * (1.2 + Math.random() * 1.5),
          size: scale * (0.1 + Math.random() * 0.1),
          alpha: 1,
          life: 0,
          maxLife: 0.75 + Math.random() * 0.45,
          rotation: Math.random() * Math.PI,
          vRot: (Math.random() - 0.5) * 6,
          kind: 'rainbow_star',
          color: starColors[Math.floor(Math.random() * starColors.length)],
        });
      }
    }
  }

  // ==================== SHARED VECTOR HELPERS & PARTICLES ====================
  private drawHeartShape(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    fill: string | CanvasGradient
  ): void {
    ctx.beginPath();
    ctx.moveTo(x, y + size * 0.78);
    ctx.bezierCurveTo(
      x - size * 1.25,
      y + size * 0.05,
      x - size * 0.92,
      y - size * 0.92,
      x,
      y - size * 0.32
    );
    ctx.bezierCurveTo(
      x + size * 0.92,
      y - size * 0.92,
      x + size * 1.25,
      y + size * 0.05,
      x,
      y + size * 0.78
    );
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }

  private drawFourPointStar(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    color: string
  ): void {
    const inner = size * 0.26;
    ctx.beginPath();
    ctx.moveTo(x, y - size);
    ctx.quadraticCurveTo(x + inner * 0.4, y - inner * 0.4, x + size, y);
    ctx.quadraticCurveTo(x + inner * 0.4, y + inner * 0.4, x, y + size);
    ctx.quadraticCurveTo(x - inner * 0.4, y + inner * 0.4, x - size, y);
    ctx.quadraticCurveTo(x - inner * 0.4, y - inner * 0.4, x, y - size);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  private updateAndDrawParticles(ctx: CanvasRenderingContext2D, dtSec: number): void {
    if (this.particles.length === 0) return;

    const alive: FloatingParticle[] = [];
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      p.life += dtSec;
      if (p.life >= p.maxLife) continue;

      const progress = p.life / p.maxLife;
      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;
      p.rotation += p.vRot * dtSec;

      if (p.kind === 'rainbow_star') {
        p.vy += 120 * dtSec;
      } else {
        p.vy -= 40 * dtSec; // gentle upward buoyancy for hearts/stars
      }

      const alpha = progress < 0.15 ? progress / 0.15 : 1 - (progress - 0.15) / 0.85;
      const scalePop = progress < 0.2 ? 0.5 + (progress / 0.2) * 0.6 : 1 - progress * 0.25;

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);

      if (p.kind === 'heart') {
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 8;
        this.drawHeartShape(ctx, 0, 0, p.size * scalePop, p.color);
      } else {
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 8;
        this.drawFourPointStar(ctx, 0, 0, p.size * scalePop, p.color);
      }
      ctx.restore();

      alive.push(p);
    }

    this.particles = alive;
  }
}
