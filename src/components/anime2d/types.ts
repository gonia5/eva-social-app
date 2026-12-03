import {
  Accessory2DId,
  CharacterConfig,
  EyebrowStyle2DId,
  EyelashStyle2DId,
  EyeShape2DId,
  GlassesStyle2DId,
  HairStyle2DId,
  HeadShape2DId,
  LowerOutfit2DId,
  NoseStyle2DId,
  OutfitStyle2DId,
  Shoes2DId,
} from '../../lib/characterStudio';

export type TurnaroundSectorId =
  | 'front'
  | 'front_3q_right'
  | 'side_right'
  | 'back_3q_right'
  | 'back'
  | 'back_3q_left'
  | 'side_left'
  | 'front_3q_left';

export type MasterFrameId = 'front' | 'front_3q' | 'side' | 'back_3q' | 'back';

export interface TurnaroundSectorInfo {
  sector: TurnaroundSectorId;
  master: MasterFrameId;
  mirrored: boolean;
  centerDeg: number;
  /** Signed normalized progress within the 45° sector (-1..+1), already adjusted for mirror symmetry */
  microProgress: number;
  /** Shadow width radius for floor ellipse */
  shadowRx: number;
}

/**
 * Maps any rotation angle into STRICTLY ONE of 8 discrete 45° sectors (zero overlap, 100% opaque).
 * Uses 5 master hand-crafted frames + horizontal SVG mirroring around X=180 for exact symmetry.
 */
export function resolveTurnaroundSector(rotationDeg: number): TurnaroundSectorInfo {
  const norm = ((rotationDeg % 360) + 360) % 360;
  const a = ((Math.round(rotationDeg) % 360) + 360) % 360;

  let sector: TurnaroundSectorId;
  let master: MasterFrameId;
  let mirrored = false;
  let centerDeg = 0;
  let shadowRx = 64;

  if (a >= 337.5 || a < 22.5) {
    sector = 'front';
    master = 'front';
    mirrored = false;
    centerDeg = 0;
    shadowRx = 64;
  } else if (a < 67.5) {
    sector = 'front_3q_right';
    master = 'front_3q';
    mirrored = false;
    centerDeg = 45;
    shadowRx = 60;
  } else if (a < 112.5) {
    sector = 'side_right';
    master = 'side';
    mirrored = false;
    centerDeg = 90;
    shadowRx = 54;
  } else if (a < 157.5) {
    sector = 'back_3q_right';
    master = 'back_3q';
    mirrored = false;
    centerDeg = 135;
    shadowRx = 60;
  } else if (a < 202.5) {
    sector = 'back';
    master = 'back';
    mirrored = false;
    centerDeg = 180;
    shadowRx = 64;
  } else if (a < 247.5) {
    sector = 'back_3q_left';
    master = 'back_3q';
    mirrored = true;
    centerDeg = 225;
    shadowRx = 60;
  } else if (a < 292.5) {
    sector = 'side_left';
    master = 'side';
    mirrored = true;
    centerDeg = 270;
    shadowRx = 54;
  } else {
    sector = 'front_3q_left';
    master = 'front_3q';
    mirrored = true;
    centerDeg = 315;
    shadowRx = 60;
  }

  let diff = norm - centerDeg;
  if (diff > 180) diff -= 360;
  if (diff < -180) diff += 360;
  const clamped = Math.max(-1, Math.min(1, diff / 22.5));
  const microProgress = mirrored ? -clamped : clamped;

  return {
    sector,
    master,
    mirrored,
    centerDeg,
    microProgress,
    shadowRx,
  };
}

export interface HairPalette {
  base: string;
  shadow: string;
  deep: string;
  line: string;
  highlight: string;
  rim: string;
}

export interface ClothPalette {
  base: string;
  shadow: string;
  deep: string;
  line: string;
  highlight: string;
}

export interface Anime2DViewProps {
  uid: string;
  config: CharacterConfig;
  microProgress: number;
  mirrored: boolean;
  isBlinking: boolean;
  gazeOffset: { x: number; y: number };
  skinBase: string;
  skinShadow: string;
  skinDeepShadow: string;
  skinLine: string;
  hairPal: HairPalette;
  clothPal: ClothPalette;
  accentPal: ClothPalette;
  rawIris: string;
  irisDark: string;
  irisMidDeep: string;
  irisBright: string;
  featureInk: string;
  lashInk: string;
  sockFill: string;
  sockLine: string;
  headShape: HeadShape2DId;
  faceWidth: number;
  eyeSize: number;
  eyeSpacing: number;
  accessories: Set<Accessory2DId>;
  expr: string;
  hairStyle: HairStyle2DId;
  eyeShape: EyeShape2DId;
  eyebrowStyle: EyebrowStyle2DId;
  eyelashStyle: EyelashStyle2DId;
  noseStyle: NoseStyle2DId;
  outfitStyle: OutfitStyle2DId;
  lowerOutfit: LowerOutfit2DId;
  shoesStyle: Shoes2DId;
  glassesStyle: GlassesStyle2DId;
  isOpenShoulderOutfit: boolean;
}
