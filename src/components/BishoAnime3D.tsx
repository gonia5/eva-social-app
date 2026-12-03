import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { VRM, VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import {
  CameraFocusMode,
  CharacterConfig,
  HAIR_SHADE_SWATCHES,
  SKIN_TONE_PRESETS,
  getFallbackUrlsForModel,
  getStudioBackdrop,
} from '../lib/characterStudio';
import { fetchVrmBuffer, isAbortError } from '../utils/vrmCache';
import {
  AnimatedOutfitPieceHandle,
  VrmBodyMetrics,
  buildAndAttachOutfitPieces3D,
  measureVrmBodyMetrics,
  removeAndDisposeOutfitPieces3D,
  updateOutfitPiecesSway,
} from '../utils/outfitPieces3D';

export interface BishoAnime3DProps {
  config: CharacterConfig;
  cameraFocus?: CameraFocusMode;
  /** Offset framing horizontally when the floating left HUD panel is open */
  studioSideOffset?: boolean;
  /** Add extra top headroom when displayed in the edge-to-edge Profile stage */
  profileHeadroomOffset?: boolean;
  interactive?: boolean;
  className?: string;
  onModelLoaded?: () => void;
  onModelError?: (message: string) => void;
  onFirstFrameSnapshot?: (modelId: string, modelUrl: string, dataUrl: string) => void;
}

type MaterialSlot =
  | 'hair'
  | 'eye'
  | 'outfit_top'
  | 'outfit_bottom'
  | 'outfit_footwear'
  | 'outfit_accessory'
  | 'skin'
  | 'other';

interface CachedMaterialEntry {
  material: THREE.Material;
  slot: MaterialSlot;
  baseColor: THREE.Color | null;
  baseShadeColor: THREE.Color | null;
  baseRoughness: number | null;
  baseMetalness: number | null;
  baseRimColor: THREE.Color | null;
  baseRimLift: number | null;
  baseRimFresnel: number | null;
}

interface HairMeshEntry {
  mesh: THREE.Mesh;
  baseVisible: boolean;
  origPos: THREE.Vector3;
  origScale: THREE.Vector3;
  anchorLocal: THREE.Vector3;
}

interface RibbonNodeEntry {
  node: THREE.Object3D;
  baseVisible: boolean;
}

interface HairMaterialVisEntry {
  material: THREE.Material;
  baseVisible: boolean;
  isRibbon: boolean;
}

interface OutfitAccessoryMaterialEntry {
  material: THREE.Material;
  baseVisible: boolean;
}


type LogicalExprChannel =
  | 'happy'
  | 'relaxed'
  | 'angry'
  | 'sad'
  | 'surprised'
  | 'aa'
  | 'ih'
  | 'ou'
  | 'ee'
  | 'oh'
  | 'blink'
  | 'blinkLeft'
  | 'blinkRight'
  | 'neutral';

interface MorphTargetRef {
  mesh: THREE.Mesh;
  index: number;
}

interface UniversalExpressionResolver {
  exprKeys: Partial<Record<LogicalExprChannel, string>>;
  morphFallbacks: Partial<Record<LogicalExprChannel, MorphTargetRef[]>>;
}

// Reusable scratch vectors (zero per-frame GC allocations)
const _v3A = new THREE.Vector3();
const _v3B = new THREE.Vector3();
const _tintColor = new THREE.Color();
const _blendedColor = new THREE.Color();
const _blendedShade = new THREE.Color();

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const rendererStr = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
  } catch {
    return false;
  }
}

function captureCanvasPortraitDataUrl(glCanvas: HTMLCanvasElement): string | null {
  try {
    const srcW = glCanvas.width;
    const srcH = glCanvas.height;
    if (srcW < 16 || srcH < 16) return null;

    // Fast 64x64 alpha-bounds probe to center cleanly on the character's upper body
    const probeSize = 64;
    const probeCanvas = document.createElement('canvas');
    probeCanvas.width = probeSize;
    probeCanvas.height = probeSize;
    const probeCtx = probeCanvas.getContext('2d', { willReadFrequently: true });
    if (!probeCtx) return null;
    probeCtx.drawImage(glCanvas, 0, 0, probeSize, probeSize);
    const pixels = probeCtx.getImageData(0, 0, probeSize, probeSize).data;

    let minX = probeSize;
    let maxX = -1;
    let minY = probeSize;
    let maxY = -1;

    for (let y = 0; y < probeSize; y++) {
      for (let x = 0; x < probeSize; x++) {
        const alpha = pixels[(y * probeSize + x) * 4 + 3];
        if (alpha > 24) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    const outW = 192;
    const outH = 256;
    const outCanvas = document.createElement('canvas');
    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx = outCanvas.getContext('2d');
    if (!ctx) return null;

    // Pearl-Mist backdrop gradient behind transparent WebGL silhouette
    const grad = ctx.createRadialGradient(
      outW * 0.45,
      outH * 0.38,
      12,
      outW * 0.5,
      outH * 0.5,
      outH * 0.72
    );
    grad.addColorStop(0, '#E6E8F2');
    grad.addColorStop(0.55, '#BCC1D2');
    grad.addColorStop(1, '#848AA0');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, outW, outH);

    if (maxX > minX && maxY > minY) {
      const normCenterX = (minX + maxX + 1) / (2 * probeSize);
      const normTop = Math.max(0, minY / probeSize - 0.025);
      const normBodySpan = Math.max(0.22, ((maxY - minY + 1) / probeSize) * 0.52);
      const cropH = Math.min(srcH, Math.max(srcH * 0.24, normBodySpan * srcH));
      const cropW = cropH * (outW / outH);
      const cropX = Math.max(
        0,
        Math.min(srcW - cropW, normCenterX * srcW - cropW * 0.5)
      );
      const cropY = Math.max(0, Math.min(srcH - cropH, normTop * srcH));
      ctx.drawImage(glCanvas, cropX, cropY, cropW, cropH, 0, 0, outW, outH);
    } else {
      const scale = Math.max(outW / srcW, outH / srcH);
      const drawW = srcW * scale;
      const drawH = srcH * scale;
      ctx.drawImage(
        glCanvas,
        (outW - drawW) * 0.5,
        (outH - drawH) * 0.18,
        drawW,
        drawH
      );
    }

    const webp = outCanvas.toDataURL('image/webp', 0.85);
    return webp.startsWith('data:image/') ? webp : null;
  } catch {
    return null;
  }
}

function createSoftFloorShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      6,
      size / 2,
      size / 2,
      size / 2
    );
    grad.addColorStop(0, 'rgba(14, 17, 28, 0.42)');
    grad.addColorStop(0.45, 'rgba(14, 17, 28, 0.18)');
    grad.addColorStop(0.78, 'rgba(14, 17, 28, 0.04)');
    grad.addColorStop(1, 'rgba(14, 17, 28, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const _whiteColor = new THREE.Color('#FFFFFF');
const _pearlRimColor = new THREE.Color('#F3F6FF');
const _silkRimColor = new THREE.Color('#FFFFFF');

const OUTFIT_TOP_REGEX =
  /(top|shirt|blouse|jacket|coat|hoodie|vest|sweater|dress|onepiece|cloth|body_cloth|upper|sleeve|collar|blazer|uniform|outfit|wear|suit|fuku|costume|sailor|button)/i;
const OUTFIT_BOTTOM_REGEX =
  /(bottom|skirt|pants|shorts|jeans|trouser|lower|frill)/i;
const OUTFIT_FOOTWEAR_REGEX =
  /(shoe|boot|sock|stocking|tights|leg|heel|foot|pump|sneaker|loafer)/i;
const OUTFIT_ACCESSORY_REGEX =
  /(ribbon|bow|tie|choker|neck|glove|belt|pin|acce|bag|hat|earring|scarf)/i;

function classifyMaterial(meshName: string, matName: string): MaterialSlot {
  const combined = `${meshName} ${matName}`.toLowerCase();

  // Strictly protect non-skin facial details, teeth, brows, sclera, tears, and outlines
  if (
    /(eyelash|eyebrow|brow|lash|mouth|teeth|tongue|lip|cheek|blush|highlight|sclera|eye_white|eyewhite|white_eye|outline|tear)/i.test(
      combined
    )
  ) {
    return 'other';
  }

  if (/(hair|bang|ponytail|ahoge|kami|strand|twintail|braid)/i.test(combined)) {
    return 'hair';
  }

  if (/(iris|eye|pupil|hitomi|cornea)/i.test(combined)) {
    return 'eye';
  }

  // Strictly exclude skin / face / body skin (while allowing body_cloth as outfit_top)
  if (
    /(skin|face|body_skin|hada|karada)/i.test(combined) ||
    (/\bbody\b/i.test(combined) &&
      !/(cloth|suit|wear|top|bottom|dress|uniform|shirt)/i.test(combined))
  ) {
    return 'skin';
  }

  if (OUTFIT_FOOTWEAR_REGEX.test(combined)) {
    return 'outfit_footwear';
  }

  if (OUTFIT_BOTTOM_REGEX.test(combined)) {
    return 'outfit_bottom';
  }

  if (OUTFIT_ACCESSORY_REGEX.test(combined)) {
    return 'outfit_accessory';
  }

  if (OUTFIT_TOP_REGEX.test(combined)) {
    return 'outfit_top';
  }

  // Fallback for uncategorized main outfit materials (strictly after face/skin/body/hair/eye guards)
  if (!/(head|ear|nose|jaw|body)/i.test(combined)) {
    return 'outfit_top';
  }

  return 'other';
}

function collectMaterialEntries(root: THREE.Object3D): CachedMaterialEntry[] {
  const seen = new Set<THREE.Material>();
  const entries: CachedMaterialEntry[] = [];

  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];

    for (const mat of mats) {
      if (!mat || seen.has(mat)) continue;
      seen.add(mat);

      const slot = classifyMaterial(mesh.name || '', mat.name || '');
      const anyMat = mat as any;
      const baseColor =
        anyMat.color && anyMat.color.isColor ? anyMat.color.clone() : null;
      const baseShadeColor =
        anyMat.shadeColorFactor && anyMat.shadeColorFactor.isColor
          ? anyMat.shadeColorFactor.clone()
          : null;
      const baseRoughness =
        typeof anyMat.roughness === 'number' ? anyMat.roughness : null;
      const baseMetalness =
        typeof anyMat.metalness === 'number' ? anyMat.metalness : null;
      const baseRimColor =
        anyMat.parametricRimColorFactor && anyMat.parametricRimColorFactor.isColor
          ? anyMat.parametricRimColorFactor.clone()
          : null;
      const baseRimLift =
        typeof anyMat.parametricRimLiftFactor === 'number'
          ? anyMat.parametricRimLiftFactor
          : null;
      const baseRimFresnel =
        typeof anyMat.parametricRimFresnelPowerFactor === 'number'
          ? anyMat.parametricRimFresnelPowerFactor
          : null;

      entries.push({
        material: mat,
        slot,
        baseColor,
        baseShadeColor,
        baseRoughness,
        baseMetalness,
        baseRimColor,
        baseRimLift,
        baseRimFresnel,
      });
    }
  });

  return entries;
}

function applyFabricFinishToOutfitEntry(
  entry: CachedMaterialEntry,
  cfg: CharacterConfig
): void {
  const anyMat = entry.material as any;
  const finish = cfg.outfitFinish || 'original';

  // Restore base roughness / metalness / rim before applying finish
  if (entry.baseRoughness !== null && typeof anyMat.roughness === 'number') {
    anyMat.roughness = entry.baseRoughness;
  }
  if (entry.baseMetalness !== null && typeof anyMat.metalness === 'number') {
    anyMat.metalness = entry.baseMetalness;
  }
  if (entry.baseRimColor && anyMat.parametricRimColorFactor?.isColor) {
    anyMat.parametricRimColorFactor.copy(entry.baseRimColor);
  }
  if (
    entry.baseRimLift !== null &&
    typeof anyMat.parametricRimLiftFactor === 'number'
  ) {
    anyMat.parametricRimLiftFactor = entry.baseRimLift;
  }
  if (
    entry.baseRimFresnel !== null &&
    typeof anyMat.parametricRimFresnelPowerFactor === 'number'
  ) {
    anyMat.parametricRimFresnelPowerFactor = entry.baseRimFresnel;
  }

  if (finish === 'original') return;

  if (finish === 'silk') {
    if (typeof anyMat.roughness === 'number') {
      anyMat.roughness = 0.22;
    }
    if (typeof anyMat.metalness === 'number') {
      anyMat.metalness = 0.08;
    }
    if (anyMat.parametricRimColorFactor?.isColor) {
      anyMat.parametricRimColorFactor
        .copy(entry.baseRimColor || _silkRimColor)
        .lerp(_silkRimColor, 0.45);
    }
    if (typeof anyMat.parametricRimLiftFactor === 'number') {
      anyMat.parametricRimLiftFactor = Math.max(entry.baseRimLift ?? 0, 0.24);
    }
    if (typeof anyMat.parametricRimFresnelPowerFactor === 'number') {
      anyMat.parametricRimFresnelPowerFactor = 3.2;
    }
    if (anyMat.shadeColorFactor?.isColor) {
      anyMat.shadeColorFactor.lerp(_whiteColor, 0.08);
    }
  } else if (finish === 'velvet') {
    if (typeof anyMat.roughness === 'number') {
      anyMat.roughness = 0.92;
    }
    if (typeof anyMat.metalness === 'number') {
      anyMat.metalness = 0.0;
    }
    if (anyMat.shadeColorFactor?.isColor) {
      anyMat.shadeColorFactor.multiplyScalar(0.84);
    }
    if (typeof anyMat.parametricRimLiftFactor === 'number') {
      anyMat.parametricRimLiftFactor = Math.max(entry.baseRimLift ?? 0, 0.14);
    }
    if (typeof anyMat.parametricRimFresnelPowerFactor === 'number') {
      anyMat.parametricRimFresnelPowerFactor = 1.55;
    }
  } else if (finish === 'pearl') {
    if (typeof anyMat.roughness === 'number') {
      anyMat.roughness = 0.3;
    }
    if (typeof anyMat.metalness === 'number') {
      anyMat.metalness = 0.12;
    }
    if (anyMat.color?.isColor) {
      anyMat.color.lerp(_whiteColor, 0.1);
    }
    if (anyMat.parametricRimColorFactor?.isColor) {
      anyMat.parametricRimColorFactor.copy(_pearlRimColor);
    }
    if (typeof anyMat.parametricRimLiftFactor === 'number') {
      anyMat.parametricRimLiftFactor = Math.max(entry.baseRimLift ?? 0, 0.34);
    }
    if (typeof anyMat.parametricRimFresnelPowerFactor === 'number') {
      anyMat.parametricRimFresnelPowerFactor = 2.35;
    }
  }
}

function applyMaterialTinting(
  entries: CachedMaterialEntry[],
  cfg: CharacterConfig
): void {
  const hairShadeOption = HAIR_SHADE_SWATCHES.find(
    (s) => s.id === cfg.hairShadeTint
  );
  const skinOption = SKIN_TONE_PRESETS.find((s) => s.id === cfg.skinTone);

  for (const entry of entries) {
    if (entry.slot === 'other') continue;
    const anyMat = entry.material as any;

    if (entry.slot === 'skin') {
      if (!skinOption || skinOption.hex === 'original') {
        if (entry.baseColor && anyMat.color?.isColor) {
          anyMat.color.copy(entry.baseColor);
        }
        if (entry.baseShadeColor && anyMat.shadeColorFactor?.isColor) {
          anyMat.shadeColorFactor.copy(entry.baseShadeColor);
        }
        continue;
      }

      _tintColor.set(skinOption.hex);
      if (entry.baseColor && anyMat.color?.isColor) {
        _blendedColor.copy(entry.baseColor).lerp(_tintColor, skinOption.blend);
        anyMat.color.copy(_blendedColor);
      }
      if (entry.baseShadeColor && anyMat.shadeColorFactor?.isColor) {
        _blendedShade.copy(_tintColor).multiplyScalar(0.84);
        anyMat.shadeColorFactor
          .copy(entry.baseShadeColor)
          .lerp(_blendedShade, skinOption.blend * 0.9);
      }
      continue;
    }

    if (entry.slot === 'hair') {
      if (cfg.hairTint === 'original') {
        if (entry.baseColor && anyMat.color?.isColor) {
          anyMat.color.copy(entry.baseColor);
        }
      } else {
        _tintColor.set(cfg.hairTint);
        if (entry.baseColor && anyMat.color?.isColor) {
          _blendedColor.copy(entry.baseColor).lerp(_tintColor, cfg.hairBlend);
          anyMat.color.copy(_blendedColor);
        }
      }

      if (entry.baseShadeColor && anyMat.shadeColorFactor?.isColor) {
        if (hairShadeOption && hairShadeOption.hex !== 'auto') {
          _blendedShade.set(hairShadeOption.hex);
          anyMat.shadeColorFactor
            .copy(entry.baseShadeColor)
            .lerp(_blendedShade, Math.max(0.75, cfg.hairBlend));
        } else if (cfg.hairTint === 'original') {
          anyMat.shadeColorFactor.copy(entry.baseShadeColor);
        } else {
          _tintColor.set(cfg.hairTint);
          _blendedShade.copy(_tintColor).multiplyScalar(0.68);
          anyMat.shadeColorFactor
            .copy(entry.baseShadeColor)
            .lerp(_blendedShade, cfg.hairBlend);
        }
      }
      continue;
    }

    let targetHex = 'original';
    let blend = 0.72;
    const isOutfitSlot =
      entry.slot === 'outfit_top' ||
      entry.slot === 'outfit_bottom' ||
      entry.slot === 'outfit_footwear' ||
      entry.slot === 'outfit_accessory';

    if (entry.slot === 'eye') {
      targetHex = cfg.eyeTint;
      blend = 0.78;
    } else if (entry.slot === 'outfit_top') {
      targetHex = cfg.topColor;
      blend = 0.72;
    } else if (entry.slot === 'outfit_bottom') {
      targetHex = cfg.bottomColor;
      blend = 0.72;
    } else if (entry.slot === 'outfit_footwear') {
      targetHex = cfg.footwearColor;
      blend = 0.72;
    } else if (entry.slot === 'outfit_accessory') {
      targetHex = cfg.accessoryColor;
      blend = 0.74;
    }

    if (targetHex === 'original') {
      if (entry.baseColor && anyMat.color?.isColor) {
        anyMat.color.copy(entry.baseColor);
      }
      if (entry.baseShadeColor && anyMat.shadeColorFactor?.isColor) {
        anyMat.shadeColorFactor.copy(entry.baseShadeColor);
      }
    } else {
      _tintColor.set(targetHex);

      if (entry.baseColor && anyMat.color?.isColor) {
        _blendedColor.copy(entry.baseColor).lerp(_tintColor, blend);
        anyMat.color.copy(_blendedColor);
      }

      if (entry.baseShadeColor && anyMat.shadeColorFactor?.isColor) {
        _blendedShade.copy(_tintColor).multiplyScalar(0.68);
        anyMat.shadeColorFactor
          .copy(entry.baseShadeColor)
          .lerp(_blendedShade, blend);
      }
    }

    if (isOutfitSlot) {
      applyFabricFinishToOutfitEntry(entry, cfg);
    }
  }
}

const HAIR_NODE_REGEX = /(hair|bang|ponytail|braid|twintail|ahoge|kami)/i;
const RIBBON_NODE_REGEX =
  /(ribbon|bow|acce|pin|band|flower|katusya|katyusha|headband)/i;
const PROTECTED_FACE_BODY_REGEX =
  /(face|skin|sclera|iris|pupil|eyelash|eyebrow|brow|lash|mouth|teeth|tongue|lip|cheek|blush|body)/i;
const OUTFIT_EXCLUDE_REGEX =
  /(cloth|shirt|skirt|dress|shoe|boot|sock|uniform|blazer|coat|tie|scarf)/i;

function collectHairAndRibbonControls(
  root: THREE.Object3D,
  fallbackHeadY: number
): {
  hairMeshes: HairMeshEntry[];
  ribbonNodes: RibbonNodeEntry[];
  hairMaterials: HairMaterialVisEntry[];
} {
  const hairMeshes: HairMeshEntry[] = [];
  const ribbonNodes: RibbonNodeEntry[] = [];
  const hairMaterials: HairMaterialVisEntry[] = [];
  const seenRibbons = new Set<THREE.Object3D>();
  const seenHair = new Set<THREE.Mesh>();
  const seenMats = new Set<THREE.Material>();

  const hasHairAncestor = (obj: THREE.Object3D): boolean => {
    let p = obj.parent;
    while (p && p !== root) {
      if (HAIR_NODE_REGEX.test(p.name || '') && !/head|neck/i.test(p.name || '')) {
        return true;
      }
      p = p.parent;
    }
    return false;
  };

  root.traverse((obj) => {
    const objName = obj.name || '';
    const isMesh = (obj as THREE.Mesh).isMesh;

    if (isMesh) {
      const mesh = obj as THREE.Mesh;
      const mats = (
        Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      ).filter((m): m is THREE.Material => Boolean(m));

      const isProtectedMeshName =
        PROTECTED_FACE_BODY_REGEX.test(objName) ||
        OUTFIT_EXCLUDE_REGEX.test(objName) ||
        (/\bhead\b/i.test(objName) &&
          !HAIR_NODE_REGEX.test(objName) &&
          !RIBBON_NODE_REGEX.test(objName));

      const matFlags = mats.map((m) => {
        const mName = m.name || '';
        const isProtected =
          PROTECTED_FACE_BODY_REGEX.test(mName) ||
          OUTFIT_EXCLUDE_REGEX.test(mName) ||
          (/\bhead\b/i.test(mName) &&
            !HAIR_NODE_REGEX.test(mName) &&
            !RIBBON_NODE_REGEX.test(mName));
        const isRibbon = RIBBON_NODE_REGEX.test(mName) && !isProtected;
        const isHair = HAIR_NODE_REGEX.test(mName) && !isProtected;
        return { m, isProtected, isRibbon, isHair };
      });

      const hasProtectedMat = matFlags.some((f) => f.isProtected);
      const hasHairOrRibbonMat = matFlags.some((f) => f.isHair || f.isRibbon);

      // Multi-material mesh containing BOTH protected face/body materials and hair/ribbon materials:
      // never hide the mesh itself; toggle only the hair/ribbon sub-materials.
      if ((isProtectedMeshName || hasProtectedMat) && hasHairOrRibbonMat) {
        for (const f of matFlags) {
          if ((f.isHair || f.isRibbon) && !seenMats.has(f.m)) {
            seenMats.add(f.m);
            hairMaterials.push({
              material: f.m,
              baseVisible: f.m.visible,
              isRibbon: f.isRibbon,
            });
          }
        }
        return;
      }

      if (isProtectedMeshName || hasProtectedMat) {
        return;
      }

      const isRibbonByMeshOrMat =
        RIBBON_NODE_REGEX.test(objName) ||
        (matFlags.length > 0 && matFlags.every((f) => f.isRibbon));

      if (isRibbonByMeshOrMat) {
        if (!seenRibbons.has(mesh)) {
          seenRibbons.add(mesh);
          ribbonNodes.push({ node: mesh, baseVisible: mesh.visible });
        }
        return;
      }

      const isHairByName =
        HAIR_NODE_REGEX.test(objName) || hasHairAncestor(mesh);
      const isHairByMat = matFlags.some((f) => f.isHair || f.isRibbon);

      if (isHairByName || isHairByMat) {
        if (!seenHair.has(mesh)) {
          seenHair.add(mesh);
          mesh.geometry?.computeBoundingBox();
          const bb = mesh.geometry?.boundingBox;
          const anchorLocal = bb
            ? new THREE.Vector3(
                (bb.min.x + bb.max.x) * 0.5,
                bb.max.y - (bb.max.y - bb.min.y) * 0.12,
                (bb.min.z + bb.max.z) * 0.5
              )
            : new THREE.Vector3(0, fallbackHeadY, 0);

          hairMeshes.push({
            mesh,
            baseVisible: mesh.visible,
            origPos: mesh.position.clone(),
            origScale: mesh.scale.clone(),
            anchorLocal,
          });
        }
      }
    } else if (
      RIBBON_NODE_REGEX.test(objName) &&
      !PROTECTED_FACE_BODY_REGEX.test(objName)
    ) {
      if (!seenRibbons.has(obj)) {
        seenRibbons.add(obj);
        ribbonNodes.push({ node: obj, baseVisible: obj.visible });
      }
    }
  });

  return { hairMeshes, ribbonNodes, hairMaterials };
}

const DETACHABLE_OUTFIT_ACCE_REGEX =
  /(ribbon|bow|tie|choker|glove|belt|pin|acce|bag|hat|earring|scarf)/i;
const HEAD_HAIR_ONLY_REGEX =
  /(hair|bang|ponytail|braid|twintail|ahoge|kami|headband|katusya|katyusha)/i;

function collectOutfitAccessoryControls(root: THREE.Object3D): {
  outfitAccessoryNodes: RibbonNodeEntry[];
  outfitAccessoryMaterials: OutfitAccessoryMaterialEntry[];
} {
  const outfitAccessoryNodes: RibbonNodeEntry[] = [];
  const outfitAccessoryMaterials: OutfitAccessoryMaterialEntry[] = [];
  const seenNodes = new Set<THREE.Object3D>();
  const seenMats = new Set<THREE.Material>();

  const hasHairAncestor = (obj: THREE.Object3D): boolean => {
    let p = obj.parent;
    while (p && p !== root) {
      if (HEAD_HAIR_ONLY_REGEX.test(p.name || '')) return true;
      p = p.parent;
    }
    return false;
  };

  root.traverse((obj) => {
    const objName = obj.name || '';
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      const mats = (
        Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      ).filter((m): m is THREE.Material => Boolean(m));

      const isProtected =
        PROTECTED_FACE_BODY_REGEX.test(objName) ||
        HEAD_HAIR_ONLY_REGEX.test(objName) ||
        hasHairAncestor(mesh);

      const matFlags = mats.map((m) => {
        const mName = m.name || '';
        const prot =
          PROTECTED_FACE_BODY_REGEX.test(mName) ||
          HEAD_HAIR_ONLY_REGEX.test(mName);
        const isAcce = DETACHABLE_OUTFIT_ACCE_REGEX.test(mName) && !prot;
        return { m, prot, isAcce };
      });

      const hasProtMat = matFlags.some((f) => f.prot);
      const hasAcceMat = matFlags.some((f) => f.isAcce);

      if ((isProtected || hasProtMat || mats.length > 1) && hasAcceMat) {
        for (const f of matFlags) {
          if (f.isAcce && !seenMats.has(f.m)) {
            seenMats.add(f.m);
            outfitAccessoryMaterials.push({
              material: f.m,
              baseVisible: f.m.visible,
            });
          }
        }
        return;
      }

      if (isProtected || hasProtMat) return;

      const isWholeAcceNode =
        DETACHABLE_OUTFIT_ACCE_REGEX.test(objName) ||
        (matFlags.length > 0 && matFlags.every((f) => f.isAcce));
      if (isWholeAcceNode && !seenNodes.has(mesh)) {
        seenNodes.add(mesh);
        outfitAccessoryNodes.push({ node: mesh, baseVisible: mesh.visible });
      }
    } else if (
      DETACHABLE_OUTFIT_ACCE_REGEX.test(objName) &&
      !PROTECTED_FACE_BODY_REGEX.test(objName) &&
      !HEAD_HAIR_ONLY_REGEX.test(objName)
    ) {
      if (!seenNodes.has(obj)) {
        seenNodes.add(obj);
        outfitAccessoryNodes.push({ node: obj, baseVisible: obj.visible });
      }
    }
  });

  return { outfitAccessoryNodes, outfitAccessoryMaterials };
}

function applyHairMeshesTransform(
  hairMeshes: HairMeshEntry[],
  hairLength: number,
  hairVolume: number
): void {
  for (const entry of hairMeshes) {
    _v3A
      .copy(entry.anchorLocal)
      .multiply(entry.origScale)
      .applyQuaternion(entry.mesh.quaternion)
      .add(entry.origPos);

    entry.mesh.scale.set(
      entry.origScale.x * hairVolume,
      entry.origScale.y * hairLength,
      entry.origScale.z * hairVolume
    );

    _v3B
      .copy(entry.anchorLocal)
      .multiply(entry.mesh.scale)
      .applyQuaternion(entry.mesh.quaternion);

    entry.mesh.position.copy(_v3A).sub(_v3B);
  }
}

const EXPR_CANDIDATES: Record<LogicalExprChannel, string[]> = {
  happy: ['happy', 'joy', 'smile', 'fcl_all_joy', 'fcl_mth_joy', 'mouth_smile', 'eye_happy'],
  relaxed: ['relaxed', 'fun', 'fcl_all_fun', 'fcl_mth_fun'],
  angry: ['angry', 'anger', 'fcl_all_angry', 'eyebrow_angry', 'fcl_brw_angry'],
  sad: ['sad', 'sorrow', 'fcl_all_sorrow', 'eyebrow_sad', 'fcl_brw_sorrow'],
  surprised: ['surprised', 'surprise', 'shock', 'fcl_all_surprised', 'fcl_eye_surprised'],
  aa: ['aa', 'a', 'fcl_mth_a', 'mouth_a'],
  ih: ['ih', 'i', 'fcl_mth_i', 'mouth_i'],
  ou: ['ou', 'u', 'fcl_mth_u', 'mouth_u'],
  ee: ['ee', 'e', 'fcl_mth_e', 'mouth_e'],
  oh: ['oh', 'o', 'fcl_mth_o', 'mouth_o'],
  blink: ['blink', 'fcl_eye_close', 'eye_close'],
  blinkLeft: ['blinkleft', 'blink_l', 'fcl_eye_close_l', 'eye_winkl', 'wink_l', 'winkl'],
  blinkRight: ['blinkright', 'blink_r', 'fcl_eye_close_r', 'eye_winkr', 'wink_r', 'winkr'],
  neutral: ['neutral', 'fcl_all_neutral'],
};

function buildUniversalExpressionResolver(vrm: VRM): UniversalExpressionResolver {
  const exprKeys: Partial<Record<LogicalExprChannel, string>> = {};
  const morphFallbacks: Partial<Record<LogicalExprChannel, MorphTargetRef[]>> = {};

  const exprManager = vrm.expressionManager;
  const exprLookup = new Map<string, string>();
  if (exprManager?.expressionMap) {
    for (const key of Object.keys(exprManager.expressionMap)) {
      exprLookup.set(key.toLowerCase(), key);
      const exprObj = exprManager.expressionMap[key];
      // Ensure emotional presets blend cleanly alongside live mouthOpen and wink sliders
      if (
        exprObj &&
        /^(happy|joy|relaxed|fun|angry|sad|sorrow|surprised)$/i.test(key)
      ) {
        exprObj.overrideBlink = 'none';
        exprObj.overrideMouth = 'none';
      }
    }
  }

  const morphMeshes: { mesh: THREE.Mesh; entries: [string, number][] }[] = [];
  vrm.scene.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    if (mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
      const entries: [string, number][] = Object.entries(
        mesh.morphTargetDictionary
      ).map(([k, idx]) => [k.toLowerCase(), idx]);
      if (entries.length > 0) {
        morphMeshes.push({ mesh, entries });
      }
    }
  });

  (Object.keys(EXPR_CANDIDATES) as LogicalExprChannel[]).forEach((channel) => {
    const candidates = EXPR_CANDIDATES[channel];
    for (const cand of candidates) {
      const found = exprLookup.get(cand);
      if (found) {
        exprKeys[channel] = found;
        return;
      }
    }

    // Fallback to raw mesh.morphTargetDictionary when expressionManager lacks this channel
    const matches: MorphTargetRef[] = [];
    for (const { mesh, entries } of morphMeshes) {
      let bestIdx: number | null = null;
      for (const cand of candidates) {
        const exact = entries.find(([k]) => k === cand);
        if (exact) {
          bestIdx = exact[1];
          break;
        }
      }
      if (bestIdx === null && candSubstringFallback(channel)) {
        const subRegex = candSubstringFallback(channel)!;
        const partial = entries.find(([k]) => subRegex.test(k));
        if (partial) {
          bestIdx = partial[1];
        }
      }
      if (bestIdx !== null) {
        matches.push({ mesh, index: bestIdx });
      }
    }
    if (matches.length > 0) {
      morphFallbacks[channel] = matches;
    }
  });

  return { exprKeys, morphFallbacks };
}

function candSubstringFallback(channel: LogicalExprChannel): RegExp | null {
  switch (channel) {
    case 'surprised':
      return /surpris|shock|bikkuri/i;
    case 'happy':
      return /joy|happy|smile/i;
    case 'relaxed':
      return /fun|relax/i;
    case 'angry':
      return /angry|anger/i;
    case 'sad':
      return /sorrow|sad/i;
    case 'blinkLeft':
      return /(close_l|blink_l|wink_?l|eyewink_?l)/i;
    case 'blinkRight':
      return /(close_r|blink_r|wink_?r|eyewink_?r)/i;
    default:
      return null;
  }
}

function disposeVrm(vrm: VRM | null): void {
  if (!vrm) return;
  removeAndDisposeOutfitPieces3D(vrm);
  try {
    VRMUtils.deepDispose(vrm.scene);
  } catch {
    vrm.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material)
          ? mesh.material
          : [mesh.material];
        for (const m of mats) {
          m?.dispose();
        }
      }
    });
  }
}

/**
 * Self-Healing Calm Standing Pose:
 * Starts with leftUpperArm.rotation.z = -1.24, rightUpperArm.rotation.z = +1.24,
 * immediately inspects world Y of leftHand vs leftShoulder, and automatically
 * inverts the sign if arms ever point upward on any VRM 0.x / 1.0 skeleton.
 */
function applySelfHealingCalmArmPose(vrm: VRM): 1 | -1 {
  const humanoid = vrm.humanoid;
  if (!humanoid) return 1;

  const setPoseWithSign = (sign: 1 | -1) => {
    const leftUpperArm = humanoid.getNormalizedBoneNode('leftUpperArm');
    const rightUpperArm = humanoid.getNormalizedBoneNode('rightUpperArm');
    const leftLowerArm = humanoid.getNormalizedBoneNode('leftLowerArm');
    const rightLowerArm = humanoid.getNormalizedBoneNode('rightLowerArm');
    const leftShoulder = humanoid.getNormalizedBoneNode('leftShoulder');
    const rightShoulder = humanoid.getNormalizedBoneNode('rightShoulder');

    if (leftShoulder) leftShoulder.rotation.set(0, 0, -0.04 * sign);
    if (rightShoulder) rightShoulder.rotation.set(0, 0, 0.04 * sign);

    if (leftUpperArm) {
      leftUpperArm.rotation.set(0.05, 0, -1.24 * sign);
    }
    if (rightUpperArm) {
      rightUpperArm.rotation.set(0.05, 0, 1.24 * sign);
    }
    if (leftLowerArm) {
      leftLowerArm.rotation.set(0.04, 0, -0.08 * sign);
    }
    if (rightLowerArm) {
      rightLowerArm.rotation.set(0.04, 0, 0.08 * sign);
    }
  };

  let armSign: 1 | -1 = 1;
  setPoseWithSign(armSign);
  humanoid.update();
  vrm.scene.updateMatrixWorld(true);

  const leftHandNode =
    humanoid.getRawBoneNode('leftHand') ||
    humanoid.getNormalizedBoneNode('leftHand') ||
    humanoid.getRawBoneNode('leftLowerArm') ||
    humanoid.getNormalizedBoneNode('leftLowerArm');
  const leftShoulderNode =
    humanoid.getRawBoneNode('leftShoulder') ||
    humanoid.getNormalizedBoneNode('leftShoulder') ||
    humanoid.getRawBoneNode('leftUpperArm') ||
    humanoid.getNormalizedBoneNode('leftUpperArm');

  if (leftHandNode && leftShoulderNode) {
    leftHandNode.getWorldPosition(_v3A);
    leftShoulderNode.getWorldPosition(_v3B);
    if (_v3A.y > _v3B.y - 0.05) {
      armSign = -1;
      setPoseWithSign(armSign);
      humanoid.update();
      vrm.scene.updateMatrixWorld(true);
    }
  }

  return armSign;
}

export const BishoAnime3D: React.FC<BishoAnime3DProps> = ({
  config,
  cameraFocus = 'full',
  studioSideOffset = false,
  profileHeadroomOffset = false,
  interactive = true,
  className = '',
  onModelLoaded,
  onModelError,
  onFirstFrameSnapshot,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const configRef = useRef<CharacterConfig>(config);
  const cameraFocusRef = useRef<CameraFocusMode>(cameraFocus);
  const studioSideOffsetRef = useRef<boolean>(studioSideOffset);
  const profileHeadroomOffsetRef = useRef<boolean>(profileHeadroomOffset);
  const interactiveRef = useRef<boolean>(interactive);
  const onModelLoadedRef = useRef(onModelLoaded);
  const onModelErrorRef = useRef(onModelError);
  const onFirstFrameSnapshotRef = useRef(onFirstFrameSnapshot);

  configRef.current = config;
  cameraFocusRef.current = cameraFocus;
  studioSideOffsetRef.current = studioSideOffset;
  profileHeadroomOffsetRef.current = profileHeadroomOffset;
  interactiveRef.current = interactive;
  onModelLoadedRef.current = onModelLoaded;
  onModelErrorRef.current = onModelError;
  onFirstFrameSnapshotRef.current = onFirstFrameSnapshot;

  const [loadProgress, setLoadProgress] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [hasVisibleModel, setHasVisibleModel] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retrySeed, setRetrySeed] = useState<number>(0);

  const engineApiRef = useRef<{
    loadVrm: (url: string, modelId?: string, signal?: AbortSignal) => void;
    updateMaterials: (cfg: CharacterConfig) => void;
    updateHairStyling: (cfg: CharacterConfig) => void;
    updateOutfitAccessories: (cfg: CharacterConfig) => void;
    updateOutfitPieces: (cfg: CharacterConfig) => void;
    updateLighting: (cfg: CharacterConfig) => void;
    updateCameraGoal: (
      focus: CameraFocusMode,
      sideOffset: boolean,
      headroomOffset?: boolean
    ) => void;
  } | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let isDisposed = false;
    let frameId = 0;
    let loadSeq = 0;

    // Scene & Camera
    const scene = new THREE.Scene();
    const initW = Math.max(container.clientWidth, 1);
    const initH = Math.max(container.clientHeight, 1);
    const camera = new THREE.PerspectiveCamera(28, initW / initH, 0.1, 40);
    camera.position.set(0, 1.24, 2.85);

    // Ultra-HD Crisp Renderer (NoToneMapping for vivid anime MToon colors + preserveDrawingBuffer for snapshots)
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 2, 2.5)
    );
    renderer.setSize(initW, initH, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setClearColor(0x000000, 0);

    const canvas = renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.touchAction = 'none';
    container.innerHTML = '';
    container.appendChild(canvas);

    // OrbitControls (smooth 360° touch/mouse drag)
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.065;
    controls.enablePan = false;
    controls.minDistance = 0.72;
    controls.maxDistance = 4.4;
    controls.minPolarAngle = Math.PI * 0.24;
    controls.maxPolarAngle = Math.PI * 0.58;
    controls.rotateSpeed = 0.75;
    controls.zoomSpeed = 0.75;
    controls.target.set(0, 1.04, 0);
    controls.enabled = interactiveRef.current;
    controls.update();

    // Rebalanced 3/4 Beauty Studio Lighting (crisp anime facial shading, zero washed-out white face)
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.16);
    scene.add(ambientLight);

    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x8b90a8, 0.32);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffaf5, 0.82);
    keyLight.position.set(2.0, 2.2, 1.8);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xdce6ff, 0.45);
    rimLight.position.set(-1.6, 2.0, -2.0);
    scene.add(rimLight);

    // Subtle Floor Contact Shadow Disc (NO flashy neon rings)
    const shadowTex = createSoftFloorShadowTexture();
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const shadowGeo = new THREE.CircleGeometry(0.68, 48);
    const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.y = 0.002;
    scene.add(shadowMesh);

    // LookAt target for gentle eye/head tracking
    const lookAtTarget = new THREE.Object3D();
    lookAtTarget.position.set(0, 1.45, 2.4);
    scene.add(lookAtTarget);

    let pointerNormX = 0;
    let pointerNormY = 0;
    const handlePointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointerNormX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNormY = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    };
    canvas.addEventListener('pointermove', handlePointerMove, { passive: true });

    // Current VRM & animation state
    let currentVrm: VRM | null = null;
    let currentLoadedUrl: string | null = null;
    let pendingSnapshot: { modelId: string; modelUrl: string; readyAt: number } | null = null;
    let materialEntries: CachedMaterialEntry[] = [];
    let hairMeshes: HairMeshEntry[] = [];
    let ribbonNodes: RibbonNodeEntry[] = [];
    let hairMaterials: HairMaterialVisEntry[] = [];
    let outfitAccessoryNodes: RibbonNodeEntry[] = [];
    let outfitAccessoryMaterials: OutfitAccessoryMaterialEntry[] = [];
    let bodyMetrics: VrmBodyMetrics | null = null;
    let animatedOutfitPieces: AnimatedOutfitPieceHandle[] = [];
    let exprResolver: UniversalExpressionResolver | null = null;
    let curHairLength = 1.0;
    let curHairVolume = 1.0;
    let armSign: 1 | -1 = 1;
    let modelHeight = 1.62;
    let headY = 1.42;

    const syncNativeHairStyling = (cfg: CharacterConfig) => {
      for (const h of hairMeshes) {
        h.mesh.visible = h.baseVisible;
      }
      for (const rb of ribbonNodes) {
        rb.node.visible = cfg.showHairRibbon ? rb.baseVisible : false;
      }
      for (const hm of hairMaterials) {
        hm.material.visible = hm.isRibbon
          ? cfg.showHairRibbon
            ? hm.baseVisible
            : false
          : hm.baseVisible;
      }
      if (hairMeshes.length > 0) {
        applyHairMeshesTransform(hairMeshes, curHairLength, curHairVolume);
      }
    };

    const syncOutfitAccessories = (cfg: CharacterConfig) => {
      const show = cfg.showOutfitAccessories !== false;
      for (const nodeEntry of outfitAccessoryNodes) {
        nodeEntry.node.visible = show ? nodeEntry.baseVisible : false;
      }
      for (const matEntry of outfitAccessoryMaterials) {
        matEntry.material.visible = show ? matEntry.baseVisible : false;
      }
    };

    // Camera lerp goal state (cancels cleanly when user manually drags)
    const desiredCamPos = new THREE.Vector3(0, 1.24, 2.85);
    const desiredTarget = new THREE.Vector3(0, 1.04, 0);
    let isCameraTransitioning = false;

    const handleControlStart = () => {
      isCameraTransitioning = false;
    };
    controls.addEventListener('start', handleControlStart);

    const computeAndSetCameraGoal = (
      focus: CameraFocusMode,
      sideOffset: boolean,
      snapImmediately = false,
      headroomOffset = profileHeadroomOffsetRef.current
    ) => {
      const aspect = Math.max(
        container.clientWidth / Math.max(container.clientHeight, 1),
        0.45
      );
      // Shift target slightly left in world X so character renders cleanly right-of-center away from left floating panel
      const xShift = sideOffset ? (aspect < 0.72 ? -0.14 : -0.11) : 0;

      if (focus === 'face') {
        desiredTarget.set(
          xShift * 0.65,
          headY + (headroomOffset ? 0.02 : -0.03),
          0
        );
        desiredCamPos.set(
          xShift * 0.45,
          headY + (headroomOffset ? 0.05 : 0.01),
          headroomOffset ? 1.04 : 0.96
        );
      } else if (focus === 'hair') {
        desiredTarget.set(xShift * 0.85, headY - 0.08, 0);
        desiredCamPos.set(xShift * 0.65, headY + 0.04, 1.38);
      } else {
        // Graceful full / three-quarter framing with generous top headroom
        const dist = headroomOffset
          ? aspect < 0.65
            ? 2.98
            : 2.72
          : aspect < 0.65
            ? 2.88
            : 2.55;
        desiredTarget.set(
          xShift,
          modelHeight * (headroomOffset ? 0.61 : 0.56),
          0
        );
        desiredCamPos.set(
          xShift * 0.85,
          modelHeight * (headroomOffset ? 0.67 : 0.63),
          dist
        );
      }

      if (snapImmediately) {
        camera.position.copy(desiredCamPos);
        controls.target.copy(desiredTarget);
        controls.update();
        isCameraTransitioning = false;
      } else {
        isCameraTransitioning = true;
      }
    };

    const applyLightingFromConfig = (cfg: CharacterConfig) => {
      const bg = getStudioBackdrop(cfg.backdrop);
      const scale = cfg.lightIntensity || 1.0;
      ambientLight.intensity = bg.ambientIntensity * scale;
      keyLight.intensity = bg.keyIntensity * scale;
      hemiLight.intensity = bg.fillIntensity * scale;
      rimLight.intensity = bg.rimIntensity * scale;
      rimLight.color.setHex(bg.rimColor);
      shadowMat.opacity = bg.shadowOpacity;
    };

    applyLightingFromConfig(configRef.current);

    // GLTFLoader with VRMLoaderPlugin
    const loader = new GLTFLoader();
    loader.crossOrigin = 'anonymous';
    loader.register((parser) => new VRMLoaderPlugin(parser));

    const maxAnisotropy = Math.min(
      renderer.capabilities.getMaxAnisotropy() || 8,
      8
    );

    const loadVrm = (url: string, modelId?: string, signal?: AbortSignal) => {
      if (currentVrm && currentLoadedUrl === url) {
        setIsLoading(false);
        setLoadError(null);
        setLoadProgress(100);
        if (onFirstFrameSnapshotRef.current) {
          pendingSnapshot = {
            modelId: modelId || '',
            modelUrl: url,
            readyAt: performance.now() + 240,
          };
        }
        onModelLoadedRef.current?.();
        return;
      }

      const seq = ++loadSeq;
      const fallbackUrls = getFallbackUrlsForModel(modelId, url);
      setIsLoading(true);
      setLoadError(null);
      setLoadProgress(6);

      void (async () => {
        try {
          const buffer = await fetchVrmBuffer(
            url,
            fallbackUrls,
            (pct) => {
              if (isDisposed || seq !== loadSeq || signal?.aborted) return;
              setLoadProgress(pct);
            },
            signal
          );

          if (isDisposed || seq !== loadSeq || signal?.aborted) return;

          loader.parse(
            buffer,
            '',
            (gltf) => {
              if (isDisposed || seq !== loadSeq || signal?.aborted) {
                const loadedVrm = gltf.userData.vrm as VRM | undefined;
                if (loadedVrm) disposeVrm(loadedVrm);
                return;
              }

              const vrm = gltf.userData.vrm as VRM | undefined;
              if (!vrm) {
                setIsLoading(false);
                setLoadError('ملف المجسم غير صالح.');
                onModelErrorRef.current?.('Invalid VRM file');
                return;
              }

              // Clean previous VRM
              if (currentVrm) {
                bodyMetrics = null;
                animatedOutfitPieces = [];
                scene.remove(currentVrm.scene);
                disposeVrm(currentVrm);
                currentVrm = null;
              }

              // Optimize & orient VRM 0.x cleanly facing +Z
              VRMUtils.removeUnnecessaryVertices(gltf.scene);
              VRMUtils.combineSkeletons(gltf.scene);
              VRMUtils.rotateVRM0(vrm);

              // Upgrade texture sharpness (anisotropy = 8) & prevent frustum culling glitches
              vrm.scene.traverse((obj) => {
                obj.frustumCulled = false;
                if ((obj as THREE.Mesh).isMesh) {
                  const mesh = obj as THREE.Mesh;
                  const mats = Array.isArray(mesh.material)
                    ? mesh.material
                    : [mesh.material];
                  for (const m of mats) {
                    if (!m) continue;
                    const rec = m as unknown as Record<string, unknown>;
                    for (const key of Object.keys(rec)) {
                      const val = rec[key];
                      if (val && typeof val === 'object' && 'isTexture' in val) {
                        const tex = val as THREE.Texture;
                        tex.anisotropy = maxAnisotropy;
                        tex.needsUpdate = true;
                      }
                    }
                  }
                }
              });

              // Normalize height to uniform ~1.62m and ground feet cleanly at y = 0
              vrm.scene.updateMatrixWorld(true);
              const rawBox = new THREE.Box3().setFromObject(vrm.scene);
              const rawSize = rawBox.getSize(new THREE.Vector3());
              if (rawSize.y > 0.1) {
                const scaleFactor = 1.62 / rawSize.y;
                vrm.scene.scale.setScalar(scaleFactor);
              }
              vrm.scene.updateMatrixWorld(true);
              const normBox = new THREE.Box3().setFromObject(vrm.scene);
              const normCenter = normBox.getCenter(new THREE.Vector3());
              vrm.scene.position.set(-normCenter.x, -normBox.min.y, -normCenter.z);
              vrm.scene.updateMatrixWorld(true);

              const finalBox = new THREE.Box3().setFromObject(vrm.scene);
              modelHeight = Math.max(finalBox.max.y - finalBox.min.y, 1.4);

              // Apply self-healing calm standing arm pose & record armSign
              armSign = applySelfHealingCalmArmPose(vrm);

              // Track head world Y for LookAt & Camera framing
              vrm.humanoid?.update();
              vrm.scene.updateMatrixWorld(true);
              const headNode =
                vrm.humanoid?.getNormalizedBoneNode('head') ||
                vrm.humanoid?.getRawBoneNode('head') ||
                vrm.scene;
              if (headNode !== vrm.scene) {
                headNode.getWorldPosition(_v3A);
                headY = _v3A.y;
              } else {
                headY = modelHeight * 0.86;
              }

              // Bind LookAt target
              if (vrm.lookAt) {
                vrm.lookAt.target = lookAtTarget;
              }

              // Cache base materials, native hair styling nodes, and expression resolver
              materialEntries = collectMaterialEntries(vrm.scene);
              applyMaterialTinting(materialEntries, configRef.current);

              const hairControls = collectHairAndRibbonControls(vrm.scene, headY);
              hairMeshes = hairControls.hairMeshes;
              ribbonNodes = hairControls.ribbonNodes;
              hairMaterials = hairControls.hairMaterials;
              curHairLength = configRef.current.hairLength;
              curHairVolume = configRef.current.hairVolume;
              applyHairMeshesTransform(hairMeshes, curHairLength, curHairVolume);
              syncNativeHairStyling(configRef.current);

              const outfitAcce = collectOutfitAccessoryControls(vrm.scene);
              outfitAccessoryNodes = outfitAcce.outfitAccessoryNodes;
              outfitAccessoryMaterials = outfitAcce.outfitAccessoryMaterials;
              syncOutfitAccessories(configRef.current);

              bodyMetrics = measureVrmBodyMetrics(vrm);
              animatedOutfitPieces = buildAndAttachOutfitPieces3D(
                vrm,
                bodyMetrics,
                configRef.current.equippedOutfitPieces || [],
                configRef.current.outfitPieceColor || '#1A1B22',
                configRef.current.outfitFinish || 'original'
              );

              exprResolver = buildUniversalExpressionResolver(vrm);

              scene.add(vrm.scene);
              currentVrm = vrm;
              currentLoadedUrl = url;
              pendingSnapshot = onFirstFrameSnapshotRef.current
                ? {
                    modelId: modelId || '',
                    modelUrl: url,
                    readyAt: performance.now() + 180,
                  }
                : null;

              computeAndSetCameraGoal(
                cameraFocusRef.current,
                studioSideOffsetRef.current,
                true
              );

              setLoadProgress(100);
              setIsLoading(false);
              setHasVisibleModel(true);
              onModelLoadedRef.current?.();
            },
            (err) => {
              if (isDisposed || seq !== loadSeq || signal?.aborted) return;
              console.error('[BishoAnime3D] VRM parse error:', err);
              setIsLoading(false);
              if (currentVrm) {
                onModelErrorRef.current?.('تعذر تحميل هذا المجسم، جرب شخصية أخرى');
              } else {
                setLoadError('تعذر تحليل المجسم ثلاثي الأبعاد حالياً.');
                onModelErrorRef.current?.('Failed to parse VRM model');
              }
            }
          );
        } catch (err) {
          if (isDisposed || seq !== loadSeq || signal?.aborted || isAbortError(err)) {
            return;
          }
          console.error('[BishoAnime3D] VRM load error:', err);
          setIsLoading(false);
          if (currentVrm) {
            onModelErrorRef.current?.('تعذر تحميل هذا المجسم، جرب شخصية أخرى');
          } else {
            setLoadError('تعذر تحميل المجسم ثلاثي الأبعاد حالياً.');
            onModelErrorRef.current?.('Failed to load VRM model');
          }
        }
      })();
    };

    engineApiRef.current = {
      loadVrm,
      updateMaterials: (cfg: CharacterConfig) => {
        if (materialEntries.length > 0) {
          applyMaterialTinting(materialEntries, cfg);
        }
      },
      updateHairStyling: (cfg: CharacterConfig) => {
        syncNativeHairStyling(cfg);
      },
      updateOutfitAccessories: (cfg: CharacterConfig) => {
        syncOutfitAccessories(cfg);
      },
      updateOutfitPieces: (cfg: CharacterConfig) => {
        if (!currentVrm || !bodyMetrics) return;
        animatedOutfitPieces = buildAndAttachOutfitPieces3D(
          currentVrm,
          bodyMetrics,
          cfg.equippedOutfitPieces || [],
          cfg.outfitPieceColor || '#1A1B22',
          cfg.outfitFinish || 'original'
        );
      },
      updateLighting: applyLightingFromConfig,
      updateCameraGoal: (
        focus: CameraFocusMode,
        sideOffset: boolean,
        headroomOffset = false
      ) => {
        computeAndSetCameraGoal(focus, sideOffset, false, headroomOffset);
      },
    };

    // ResizeObserver for crisp layout transitions
    const resizeObserver = new ResizeObserver(() => {
      if (isDisposed || !container) return;
      const w = Math.max(container.clientWidth, 1);
      const h = Math.max(container.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    });
    resizeObserver.observe(container);

    // Expression & natural periodic blink state (eyes strictly OPEN at rest)
    let elapsed = 0;
    let nextBlinkTime = 3.2;
    let blinkTimer = -1;
    let curHappy = 0;
    let curRelaxed = 0;
    let curAngry = 0;
    let curSad = 0;
    let curSurprised = 0;
    let curAa = 0;
    let curOh = 0;
    let curBlinkLeft = 0;
    let curBlinkRight = 0;

    let lastTimestamp = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (isDisposed) return;
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 6);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 6);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    }

    const tick = () => {
      if (isDisposed) return;

      const now = performance.now();
      const delta = Math.min(Math.max((now - lastTimestamp) / 1000, 0.001), 0.05);
      lastTimestamp = now;
      elapsed += delta;

      controls.enabled = interactiveRef.current;

      // Smooth Lerp Camera Auto-Zoom Transitions
      if (isCameraTransitioning) {
        camera.position.x = THREE.MathUtils.damp(
          camera.position.x,
          desiredCamPos.x,
          6.5,
          delta
        );
        camera.position.y = THREE.MathUtils.damp(
          camera.position.y,
          desiredCamPos.y,
          6.5,
          delta
        );
        camera.position.z = THREE.MathUtils.damp(
          camera.position.z,
          desiredCamPos.z,
          6.5,
          delta
        );
        controls.target.x = THREE.MathUtils.damp(
          controls.target.x,
          desiredTarget.x,
          6.5,
          delta
        );
        controls.target.y = THREE.MathUtils.damp(
          controls.target.y,
          desiredTarget.y,
          6.5,
          delta
        );
        controls.target.z = THREE.MathUtils.damp(
          controls.target.z,
          desiredTarget.z,
          6.5,
          delta
        );

        if (
          camera.position.distanceToSquared(desiredCamPos) < 0.0001 &&
          controls.target.distanceToSquared(desiredTarget) < 0.0001
        ) {
          isCameraTransitioning = false;
        }
      }

      controls.update();

      if (currentVrm) {
        const cfg = configRef.current;
        const humanoid = currentVrm.humanoid;

        // 1. Subtle, graceful chest breathing & poised stance (strictly preserving armSign!)
        if (humanoid) {
          const breathe = Math.sin(elapsed * 1.45);
          const microSway = Math.sin(elapsed * 0.65);

          const spine = humanoid.getNormalizedBoneNode('spine');
          const chest = humanoid.getNormalizedBoneNode('chest');
          const neck = humanoid.getNormalizedBoneNode('neck');
          const leftUpperArm = humanoid.getNormalizedBoneNode('leftUpperArm');
          const rightUpperArm = humanoid.getNormalizedBoneNode('rightUpperArm');
          const leftLowerArm = humanoid.getNormalizedBoneNode('leftLowerArm');
          const rightLowerArm = humanoid.getNormalizedBoneNode('rightLowerArm');

          if (spine) {
            spine.rotation.x = breathe * 0.012;
            spine.rotation.z = microSway * 0.008;
          }
          if (chest) {
            chest.rotation.x = breathe * 0.015;
          }
          if (neck) {
            const lookYaw = cfg.lookAt ? pointerNormX * 0.14 : 0;
            const lookPitch = cfg.lookAt ? -pointerNormY * 0.08 : 0;
            neck.rotation.y = THREE.MathUtils.damp(
              neck.rotation.y,
              lookYaw + microSway * 0.025,
              4.2,
              delta
            );
            neck.rotation.x = THREE.MathUtils.damp(
              neck.rotation.x,
              lookPitch + breathe * 0.01,
              4.2,
              delta
            );
          }

          // Keep arms gracefully lowered at sides with tiny breathing relaxation
          const armBreath = breathe * 0.018;
          if (leftUpperArm) {
            leftUpperArm.rotation.x = 0.05;
            leftUpperArm.rotation.z = (-1.24 - armBreath) * armSign;
          }
          if (rightUpperArm) {
            rightUpperArm.rotation.x = 0.05;
            rightUpperArm.rotation.z = (1.24 + armBreath) * armSign;
          }
          if (leftLowerArm) {
            leftLowerArm.rotation.x = 0.04;
            leftLowerArm.rotation.z = -0.08 * armSign;
          }
          if (rightLowerArm) {
            rightLowerArm.rotation.x = 0.04;
            rightLowerArm.rotation.z = 0.08 * armSign;
          }
        }

        // 2. Gentle LookAt Target
        const targetLookX = cfg.lookAt ? pointerNormX * 0.85 : 0;
        const targetLookY = cfg.lookAt ? headY + pointerNormY * 0.45 : headY;
        lookAtTarget.position.x = THREE.MathUtils.damp(
          lookAtTarget.position.x,
          targetLookX,
          6,
          delta
        );
        lookAtTarget.position.y = THREE.MathUtils.damp(
          lookAtTarget.position.y,
          targetLookY,
          6,
          delta
        );
        lookAtTarget.position.z = 2.4;

        // 3. Universal VRM 0.x/1.0 + Raw Morph Facial Expressions Engine
        const expr = currentVrm.expressionManager;
        let blinkWeight = 0;
        if (blinkTimer >= 0) {
          blinkTimer += delta;
          const duration = 0.16;
          if (blinkTimer >= duration) {
            blinkTimer = -1;
            nextBlinkTime = elapsed + 3.2 + Math.random() * 2.6;
            blinkWeight = 0;
          } else {
            blinkWeight = Math.sin((blinkTimer / duration) * Math.PI);
          }
        } else if (elapsed >= nextBlinkTime) {
          blinkTimer = 0;
        }

        let targetHappy = 0;
        let targetRelaxed = 0;
        let targetAngry = 0;
        let targetSad = 0;
        let targetSurprised = 0;
        let targetOh = 0;
        let baseEyeLid = 0;
        const s = cfg.smile;

        if (cfg.expression === 'calm') {
          targetHappy = s * 0.28;
          targetRelaxed = 0.06;
        } else if (cfg.expression === 'smile') {
          targetRelaxed = Math.min(0.65, 0.34 + s * 0.25);
          targetHappy = Math.min(0.62, 0.28 + s * 0.32);
        } else if (cfg.expression === 'happy') {
          targetHappy = Math.min(0.86, 0.56 + s * 0.3);
          targetRelaxed = 0.12;
        } else if (cfg.expression === 'surprised') {
          targetSurprised = 0.88;
          targetOh = cfg.mouthOpen > 0.05 ? 0 : 0.28;
          targetHappy = s * 0.1;
        } else if (cfg.expression === 'angry') {
          targetAngry = 0.9;
        } else if (cfg.expression === 'sad') {
          targetSad = 0.88;
        } else if (cfg.expression === 'mysterious') {
          targetRelaxed = 0.44;
          targetHappy = Math.min(0.45, 0.18 + s * 0.24);
          baseEyeLid = 0.26;
        }

        const targetAa = cfg.mouthOpen;
        const targetBlinkLeft = Math.min(
          1,
          Math.max(blinkWeight, cfg.winkLeft, baseEyeLid)
        );
        const targetBlinkRight = Math.min(
          1,
          Math.max(blinkWeight, cfg.winkRight, baseEyeLid)
        );

        curHappy = THREE.MathUtils.damp(curHappy, targetHappy, 9, delta);
        curRelaxed = THREE.MathUtils.damp(curRelaxed, targetRelaxed, 9, delta);
        curAngry = THREE.MathUtils.damp(curAngry, targetAngry, 9, delta);
        curSad = THREE.MathUtils.damp(curSad, targetSad, 9, delta);
        curSurprised = THREE.MathUtils.damp(curSurprised, targetSurprised, 9, delta);
        curAa = THREE.MathUtils.damp(curAa, targetAa, 12, delta);
        curOh = THREE.MathUtils.damp(curOh, targetOh, 10, delta);
        curBlinkLeft = THREE.MathUtils.damp(curBlinkLeft, targetBlinkLeft, 14, delta);
        curBlinkRight = THREE.MathUtils.damp(curBlinkRight, targetBlinkRight, 14, delta);

        const resolver = exprResolver;
        const channelWeights: Partial<Record<LogicalExprChannel, number>> = {
          happy: curHappy,
          relaxed: curRelaxed,
          angry: curAngry,
          sad: curSad,
          surprised: curSurprised,
          aa: curAa,
          oh: curOh,
        };

        if (resolver) {
          const hasLeftRightBlink =
            Boolean(resolver.exprKeys.blinkLeft || resolver.morphFallbacks.blinkLeft) &&
            Boolean(resolver.exprKeys.blinkRight || resolver.morphFallbacks.blinkRight);

          if (hasLeftRightBlink) {
            channelWeights.blink = 0;
            channelWeights.blinkLeft = curBlinkLeft;
            channelWeights.blinkRight = curBlinkRight;
          } else {
            channelWeights.blink = Math.max(curBlinkLeft, curBlinkRight);
          }

          if (expr) {
            (Object.keys(channelWeights) as LogicalExprChannel[]).forEach((ch) => {
              const key = resolver.exprKeys[ch];
              const w = channelWeights[ch] ?? 0;
              if (key) {
                expr.setValue(key, w);
              }
            });
            // Must update expressionManager BEFORE vrm.update(delta) on every frame
            expr.update();
          }

          // Apply raw mesh morph target fallbacks ONLY for channels missing in expressionManager
          (Object.keys(channelWeights) as LogicalExprChannel[]).forEach((ch) => {
            if (resolver.exprKeys[ch]) return;
            const refs = resolver.morphFallbacks[ch];
            if (!refs) return;
            const w = channelWeights[ch] ?? 0;
            for (const ref of refs) {
              if (ref.mesh.morphTargetInfluences) {
                ref.mesh.morphTargetInfluences[ref.index] = w;
              }
            }
          });
        } else if (expr) {
          expr.setValue('blinkLeft', curBlinkLeft);
          expr.setValue('blinkRight', curBlinkRight);
          expr.setValue('happy', curHappy);
          expr.setValue('relaxed', curRelaxed);
          expr.setValue('angry', curAngry);
          expr.setValue('sad', curSad);
          expr.setValue('surprised', curSurprised);
          expr.setValue('aa', curAa);
          expr.setValue('oh', curOh);
          expr.update();
        }

        // 4. Smoothly interpolate native 3D hair length & volume
        const needsHairTransform =
          Math.abs(curHairLength - cfg.hairLength) > 0.0005 ||
          Math.abs(curHairVolume - cfg.hairVolume) > 0.0005;

        if (needsHairTransform) {
          curHairLength = THREE.MathUtils.damp(
            curHairLength,
            cfg.hairLength,
            10,
            delta
          );
          curHairVolume = THREE.MathUtils.damp(
            curHairVolume,
            cfg.hairVolume,
            10,
            delta
          );
          if (hairMeshes.length > 0) {
            applyHairMeshesTransform(hairMeshes, curHairLength, curHairVolume);
          }
        }

        // 5. Real hair & springBone physics + 3D outfit piece idle sway
        currentVrm.update(delta);
        if (animatedOutfitPieces.length > 0) {
          updateOutfitPiecesSway(animatedOutfitPieces, elapsed);
        }
      }

      renderer.render(scene, camera);

      if (pendingSnapshot && performance.now() >= pendingSnapshot.readyAt) {
        const snap = pendingSnapshot;
        pendingSnapshot = null;
        const dataUrl = captureCanvasPortraitDataUrl(canvas);
        if (dataUrl) {
          onFirstFrameSnapshotRef.current?.(snap.modelId, snap.modelUrl, dataUrl);
        }
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      frameId = window.setTimeout(tick, 16);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      isDisposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      canvas.removeEventListener('pointermove', handlePointerMove);
      controls.removeEventListener('start', handleControlStart);
      controls.dispose();
      engineApiRef.current = null;
      if (currentVrm) {
        scene.remove(currentVrm.scene);
        disposeVrm(currentVrm);
        currentVrm = null;
      }
      shadowGeo.dispose();
      shadowMat.dispose();
      shadowTex.dispose();
      renderer.dispose();
    };
  }, [retrySeed]);

  const effectiveModelUrl = (config.outfitVariantUrl || '').trim() || config.modelUrl;

  // Load VRM on mount, modelUrl / outfitVariantUrl change, or retry — abort immediately on fast switching or unmount
  useEffect(() => {
    const controller = new AbortController();
    engineApiRef.current?.loadVrm(
      effectiveModelUrl,
      config.modelId,
      controller.signal
    );
    return () => {
      controller.abort();
    };
  }, [effectiveModelUrl, config.modelId, retrySeed]);

  // Live material tinting & fabric finish updates (zero scene reload)
  useEffect(() => {
    engineApiRef.current?.updateMaterials(config);
  }, [
    config.hairTint,
    config.hairBlend,
    config.hairShadeTint,
    config.skinTone,
    config.eyeTint,
    config.outfitTint,
    config.topColor,
    config.bottomColor,
    config.footwearColor,
    config.accessoryColor,
    config.outfitFinish,
  ]);

  // Live native hair ribbon toggle
  useEffect(() => {
    engineApiRef.current?.updateHairStyling(config);
  }, [config.showHairRibbon]);

  // Live outfit accessories visibility toggle
  useEffect(() => {
    engineApiRef.current?.updateOutfitAccessories(config);
  }, [config.showOutfitAccessories]);

  // Live 3D swappable clothing pieces & piece color updates (zero reload)
  const equippedPiecesKey = (config.equippedOutfitPieces || []).join(',');
  useEffect(() => {
    engineApiRef.current?.updateOutfitPieces(config);
  }, [equippedPiecesKey, config.outfitPieceColor, config.outfitFinish]);

  // Live lighting & backdrop updates
  useEffect(() => {
    engineApiRef.current?.updateLighting(config);
  }, [config.backdrop, config.lightIntensity]);

  // Smart auto-zoom camera lerp updates
  useEffect(() => {
    engineApiRef.current?.updateCameraGoal(
      cameraFocus,
      studioSideOffset,
      profileHeadroomOffset
    );
  }, [cameraFocus, studioSideOffset, profileHeadroomOffset]);

  const backdropStyle = getStudioBackdrop(config.backdrop);

  return (
    <div
      className={`relative w-full h-full overflow-hidden select-none ${className}`}
      style={{ background: backdropStyle.backdropCss }}
    >
      {/* Dedicated WebGL Mount Container */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Initial Center Frosted Progress Ring ONLY when no 3D model is visible yet */}
      {isLoading && !hasVisibleModel && !loadError && (
        <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-3">
          <div
            className={`w-14 h-14 rounded-full flex items-center justify-center border backdrop-blur-md ${
              backdropStyle.isLight
                ? 'bg-white/45 border-white/75 text-zinc-900'
                : 'bg-white/18 border-white/35 text-white'
            } shadow-lg`}
          >
            <span className="text-[12px] font-extrabold tabular-nums">
              {loadProgress}%
            </span>
          </div>
          <span
            className={`text-[12px] font-bold ${
              backdropStyle.isLight ? 'text-zinc-700' : 'text-zinc-200'
            }`}
          >
            جاري تجهيز المجسم 3D...
          </span>
        </div>
      )}

      {/* Discreet Bottom-Center Switching Pill when an earlier 3D character is already visible */}
      {isLoading && hasVisibleModel && !loadError && (
        <div
          className={`pointer-events-none absolute inset-x-0 z-10 flex justify-center ${
            studioSideOffset ? 'bottom-20' : 'bottom-4'
          }`}
        >
          <div className="px-3.5 py-1.5 rounded-full bg-black/35 backdrop-blur-md border border-white/35 text-[11px] font-bold text-white tabular-nums shadow-sm">
            جاري تبديل المجسم {loadProgress}%...
          </div>
        </div>
      )}

      {/* Clean Error Fallback with Retry */}
      {loadError && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 px-6 text-center bg-[#0B0C12]/80">
          <AlertTriangle className="w-8 h-8 text-amber-400" />
          <p className="text-[13px] font-bold text-white">{loadError}</p>
          <button
            type="button"
            onClick={() => {
              setHasVisibleModel(false);
              setRetrySeed((s) => s + 1);
            }}
            className="h-9 px-4 rounded-full bg-white/15 hover:bg-white/25 text-white text-[12px] font-bold flex items-center gap-1.5 cursor-pointer active:scale-95 transition-transform"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>إعادة المحاولة</span>
          </button>
        </div>
      )}
    </div>
  );
};

export default BishoAnime3D;
