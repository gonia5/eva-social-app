export const ENABLE_3D_STUDIO = false;

export type BackdropId = 'pearl' | 'cinematic' | 'oled' | 'sunset';

export type ExpressionPresetId =
  | 'calm'
  | 'smile'
  | 'happy'
  | 'shy'
  | 'surprised'
  | 'angry'
  | 'sad'
  | 'mysterious';

export type HairStyle2DId =
  | 'side_ponytail'
  | 'long_silky'
  | 'sleek_bob'
  | 'twin_tails'
  | 'royal_bun'
  | 'short_layered'
  | 'wavy_classic'
  | 'wolf_cut';

export type EyeShape2DId =
  | 'round_anime'
  | 'sharp_classic'
  | 'soft_calm'
  | 'cat_eyes';

export type EyebrowStyle2DId = 'soft' | 'confident' | 'cute';

export type NoseStyle2DId = 'dot' | 'line' | 'anime';

export type OutfitStyle2DId =
  | 'bisho_tech_hoodie'
  | 'bisho_orbital_jacket'
  | 'bisho_royal_blazer'
  | 'bisho_core_tee'
  | 'hoodie'
  | 'school_blazer'
  | 'evening_dress'
  | 'street_jacket'
  | 'knit_sweater'
  | 'classic_coat';

export type LowerOutfit2DId =
  | 'pleated_skirt'
  | 'classic_pants'
  | 'long_dress'
  | 'chic_shorts';

export type Shoes2DId =
  | 'sneakers'
  | 'boots'
  | 'loafers'
  | 'heels';

export type HeadShape2DId =
  | 'classic_oval'
  | 'anime_vline'
  | 'soft_cute'
  | 'round_sweet'
  | 'heart_chic';

export type EyelashStyle2DId =
  | 'natural'
  | 'long_lush'
  | 'cat_winged'
  | 'anime_dramatic'
  | 'lower_doll'
  | 'minimal';

export type GlassesStyle2DId =
  | 'none'
  | 'bisho_prism_glasses'
  | 'round_gold'
  | 'classic_black'
  | 'cat_eye'
  | 'half_rim'
  | 'sunglasses';

export type Accessory2DId =
  | 'bisho_geo_cap'
  | 'bisho_orbital_headphones'
  | 'bisho_planet_pendant'
  | 'bisho_crossbody_sling'
  | 'pearl_earrings'
  | 'gold_hoops'
  | 'choker'
  | 'silver_necklace'
  | 'side_ribbon'
  | 'hair_clips'
  | 'headphones'
  | 'beret'
  | 'scarf';

export type HairShadeTintId = 'auto' | 'warm' | 'cool' | 'violet' | 'gold';

export type SkinTonePresetId = 'original' | 'warm' | 'wheat' | 'fair';

export type CameraFocusMode = 'full' | 'hair' | 'face';

export type OutfitFinishId = 'original' | 'silk' | 'velvet' | 'pearl';

export type OutfitPieceSlot = 'top' | 'bottom' | 'footwear' | 'accessory';

export type OutfitPiece3DId =
  | 'cape'
  | 'overskirt'
  | 'scarf'
  | 'waistRibbon'
  | 'beret'
  | 'glasses';

export interface Full3DOutfitShape {
  id: string;
  label: string;
  tag: string;
  modelUrl: string;
  fallbackUrl?: string;
  thumbModelId: string;
  styleKind: 'street' | 'school' | 'royal' | 'japanese' | 'modern' | 'formal';
  accentHex: string;
  secondaryHex: string;
}

export interface OutfitPiece3DOption {
  id: OutfitPiece3DId;
  label: string;
  hint: string;
}

export interface OutfitPresetCard {
  id: string;
  label: string;
  topColor: string;
  bottomColor: string;
  footwearColor: string;
  accessoryColor: string;
  outfitFinish: OutfitFinishId;
  showOutfitAccessories: boolean;
}

export interface OutfitVariantRecord {
  id: string;
  parentCharacterId: string;
  name: string;
  modelUrl: string;
  tag?: string;
  createdAt?: string;
}

export interface SilhouetteTheme {
  hairHex: string;
  outfitHex: string;
  glowCss: string;
}

export interface CharacterPresetStyle {
  hairTint: string;
  hairBlend: number;
  eyeTint: string;
  outfitTint: string;
  expression: ExpressionPresetId;
  showHairRibbon: boolean;
}

export interface VrmModelPreset {
  id: string;
  name: string;
  tag: string;
  modelUrl: string;
  fallbackUrl?: string;
  modelGateways?: string[];
  thumbnailUrl?: string;
  fallbackThumbnailUrl?: string;
  thumbnailGateways?: string[];
  presetConfig?: CharacterPresetStyle;
  silhouetteTheme?: SilhouetteTheme;
  isCustom?: boolean;
  source?: 'builtin' | 'signature' | 'custom';
  accentCss: string;
}

export interface StudioBackdropOption {
  id: BackdropId;
  label: string;
  shortLabel: string;
  isLight: boolean;
  backdropCss: string;
  swatchCss: string;
  shadowOpacity: number;
  ambientIntensity: number;
  keyIntensity: number;
  fillIntensity: number;
  rimIntensity: number;
  rimColor: number;
}

export interface ColorSwatchOption {
  id: string;
  label: string;
  hex: string; // 'original' or #RRGGBB
}

export interface HairShadeOption {
  id: HairShadeTintId;
  label: string;
  hex: string; // 'auto' or #RRGGBB
  previewCss: string;
}

export interface SkinToneOption {
  id: SkinTonePresetId;
  label: string;
  hex: string; // 'original' or #RRGGBB
  blend: number;
  previewHex: string;
}

export interface ExpressionOption {
  id: ExpressionPresetId;
  label: string;
}

export interface CharacterConfig {
  engine: '2d' | 'vrm';
  modelId: string;
  modelUrl: string;
  backdrop: BackdropId;
  // 2D Anime Engine Customization Fields
  headShape: HeadShape2DId;
  faceWidth: number; // 0.85 .. 1.15
  eyeSize: number; // 0.80 .. 1.20
  eyeSpacing: number; // 0.85 .. 1.15
  noseStyle: NoseStyle2DId;
  blushEnabled: boolean;
  hairStyle2D: HairStyle2DId;
  hairColor: string; // #RRGGBB or 'original'
  eyeShape: EyeShape2DId;
  eyeColor: string; // #RRGGBB or 'original'
  eyebrowStyle: EyebrowStyle2DId;
  eyelashStyle: EyelashStyle2DId;
  outfitStyle2D: OutfitStyle2DId;
  lowerOutfit2D: LowerOutfit2DId;
  shoes2D: Shoes2DId;
  outfitColor: string; // #RRGGBB
  outfitAccentColor: string; // #RRGGBB
  glassesStyle: GlassesStyle2DId;
  accessories2D: Accessory2DId[];
  // Preserved 3D VRM fields (kept intact for future 3D Studio relaunch)
  hairTint: string; // 'original' or #RRGGBB
  hairBlend: number; // 0.15 .. 1.0
  hairLength: number; // 0.82 .. 1.22
  hairVolume: number; // 0.88 .. 1.18
  hairShadeTint: HairShadeTintId;
  showHairRibbon: boolean;
  eyeTint: string; // 'original' or #RRGGBB
  outfitTint: string; // 'original' or #RRGGBB
  outfitPresetId: string;
  topColor: string; // 'original' or #RRGGBB
  bottomColor: string; // 'original' or #RRGGBB
  footwearColor: string; // 'original' or #RRGGBB
  accessoryColor: string; // 'original' or #RRGGBB
  outfitFinish: OutfitFinishId;
  showOutfitAccessories: boolean;
  outfitVariantUrl: string;
  equippedOutfitPieces: OutfitPiece3DId[];
  outfitPieceColor: string;
  expression: ExpressionPresetId;
  smile: number; // 0 .. 1
  mouthOpen: number; // 0 .. 1
  winkLeft: number; // 0 .. 1
  winkRight: number; // 0 .. 1
  skinTone: SkinTonePresetId | string;
  lookAt: boolean;
  lightIntensity: number; // 0.65 .. 1.45
  title: string;
  updatedAt?: string;
}

/**
 * 11 Official Female 3D Anime VRoid/VRM Models with Automatic CDN Fallback.
 */
export const BUILTIN_VRM_MODELS: VrmModelPreset[] = [
  {
    id: 'sakura',
    name: 'ساكورا 3D',
    tag: 'فتاة أنمي • VRoid',
    modelUrl:
      'https://raw.githubusercontent.com/madjin/vrm-samples/master/vroid/stable/AvatarSample_A.vrm',
    fallbackUrl:
      'https://raw.githubusercontent.com/hirokazuniimoto/virtual-avatar-sdk/main/assets/avatars/AvatarSample_A.vrm',
    source: 'builtin',
    accentCss: 'linear-gradient(135deg, #EC4899 0%, #A855F7 100%)',
    silhouetteTheme: {
      hairHex: '#D87A9E',
      outfitHex: '#2B3147',
      glowCss: 'radial-gradient(circle at 50% 30%, rgba(236,72,153,0.42), rgba(168,85,247,0.22) 70%, rgba(18,22,36,0.45))',
    },
  },
  {
    id: 'luna',
    name: 'لونا 3D',
    tag: 'فتاة أنمي • VRoid',
    modelUrl:
      'https://raw.githubusercontent.com/madjin/vrm-samples/master/vroid/stable/AvatarSample_B.vrm',
    fallbackUrl:
      'https://raw.githubusercontent.com/hirokazuniimoto/virtual-avatar-sdk/main/assets/avatars/AvatarSample_B.vrm',
    source: 'builtin',
    accentCss: 'linear-gradient(135deg, #6366F1 0%, #8B5CF6 100%)',
    silhouetteTheme: {
      hairHex: '#6E79B8',
      outfitHex: '#242942',
      glowCss: 'radial-gradient(circle at 50% 30%, rgba(99,102,241,0.42), rgba(139,92,246,0.24) 70%, rgba(18,22,36,0.45))',
    },
  },
  {
    id: 'alicia',
    name: 'أليشيا 3D',
    tag: 'أنمي ياباني فاخر',
    modelUrl:
      'https://cdn.jsdelivr.net/gh/nagatsuki/VirtualMotionPuppet@master/AliciaSolid.vrm',
    fallbackUrl:
      'https://raw.githubusercontent.com/nagatsuki/VirtualMotionPuppet/master/AliciaSolid.vrm',
    source: 'builtin',
    accentCss: 'linear-gradient(135deg, #F59E0B 0%, #EC4899 100%)',
    silhouetteTheme: {
      hairHex: '#C89B62',
      outfitHex: '#332C3D',
      glowCss: 'radial-gradient(circle at 50% 30%, rgba(245,158,11,0.38), rgba(236,72,153,0.22) 70%, rgba(18,22,36,0.45))',
    },
  },
  {
    id: 'shino',
    name: 'شينو 3D',
    tag: 'أنمي ياباني • VRoid',
    modelUrl:
      'https://raw.githubusercontent.com/madjin/vrm-samples/master/vroid/beta/Sendagaya_Shino.vrm',
    fallbackUrl:
      'https://cdn.jsdelivr.net/gh/madjin/vrm-samples@master/vroid/beta/Sendagaya_Shino.vrm',
    source: 'builtin',
    accentCss: 'linear-gradient(135deg, #8B5CF6 0%, #EC4899 100%)',
    silhouetteTheme: {
      hairHex: '#8E6EB8',
      outfitHex: '#2C2640',
      glowCss: 'radial-gradient(circle at 50% 30%, rgba(139,92,246,0.4), rgba(236,72,153,0.2) 70%, rgba(18,22,36,0.45))',
    },
  },
  {
    id: 'vita',
    name: 'فيتا 3D',
    tag: 'فتاة أنمي • VRoid',
    modelUrl:
      'https://raw.githubusercontent.com/madjin/vrm-samples/master/vroid/beta/Vita.vrm',
    fallbackUrl:
      'https://cdn.jsdelivr.net/gh/madjin/vrm-samples@master/vroid/beta/Vita.vrm',
    source: 'builtin',
    accentCss: 'linear-gradient(135deg, #06B6D4 0%, #6366F1 100%)',
    silhouetteTheme: {
      hairHex: '#6CA2C9',
      outfitHex: '#223045',
      glowCss: 'radial-gradient(circle at 50% 30%, rgba(6,182,212,0.38), rgba(99,102,241,0.24) 70%, rgba(18,22,36,0.45))',
    },
  },
  {
    id: 'fumiriya',
    name: 'فوميريا 3D',
    tag: 'أنمي كلاسيكي • VRoid',
    modelUrl:
      'https://raw.githubusercontent.com/madjin/vrm-samples/master/vroid/beta/Sakurada_Fumiriya.vrm',
    fallbackUrl:
      'https://cdn.jsdelivr.net/gh/madjin/vrm-samples@master/vroid/beta/Sakurada_Fumiriya.vrm',
    source: 'builtin',
    accentCss: 'linear-gradient(135deg, #F43F5E 0%, #FB7185 100%)',
    silhouetteTheme: {
      hairHex: '#C96880',
      outfitHex: '#3B2532',
      glowCss: 'radial-gradient(circle at 50% 30%, rgba(244,63,94,0.4), rgba(251,113,133,0.2) 70%, rgba(18,22,36,0.45))',
    },
  },
  {
    id: 'victoria',
    name: 'فيكتوريا 3D',
    tag: 'إطلالة أنمي • VRoid',
    modelUrl:
      'https://raw.githubusercontent.com/madjin/vrm-samples/master/vroid/beta/Victoria_Rubin.vrm',
    fallbackUrl:
      'https://cdn.jsdelivr.net/gh/madjin/vrm-samples@master/vroid/beta/Victoria_Rubin.vrm',
    source: 'builtin',
    accentCss: 'linear-gradient(135deg, #BE123C 0%, #9333EA 100%)',
    silhouetteTheme: {
      hairHex: '#A63A5B',
      outfitHex: '#2A1D2B',
      glowCss: 'radial-gradient(circle at 50% 30%, rgba(190,18,60,0.4), rgba(147,51,234,0.22) 70%, rgba(18,22,36,0.45))',
    },
  },
  {
    id: 'vivi',
    name: 'فيفي 3D',
    tag: 'أسلوب عصري • VRoid',
    modelUrl:
      'https://raw.githubusercontent.com/madjin/vrm-samples/master/vroid/beta/Vivi.vrm',
    fallbackUrl:
      'https://cdn.jsdelivr.net/gh/madjin/vrm-samples@master/vroid/beta/Vivi.vrm',
    source: 'builtin',
    accentCss: 'linear-gradient(135deg, #10B981 0%, #0EA5E9 100%)',
    silhouetteTheme: {
      hairHex: '#57A691',
      outfitHex: '#1F3336',
      glowCss: 'radial-gradient(circle at 50% 30%, rgba(16,185,129,0.38), rgba(14,165,233,0.22) 70%, rgba(18,22,36,0.45))',
    },
  },
  {
    id: 'darkness_shibu',
    name: 'شيبو الليلية 3D',
    tag: 'طابع غامض • VRoid',
    modelUrl:
      'https://raw.githubusercontent.com/madjin/vrm-samples/master/vroid/beta/Darkness_Shibu.vrm',
    fallbackUrl:
      'https://cdn.jsdelivr.net/gh/madjin/vrm-samples@master/vroid/beta/Darkness_Shibu.vrm',
    source: 'builtin',
    accentCss: 'linear-gradient(135deg, #4338CA 0%, #1E1B4B 100%)',
    silhouetteTheme: {
      hairHex: '#3C3F5E',
      outfitHex: '#181A28',
      glowCss: 'radial-gradient(circle at 50% 30%, rgba(67,56,202,0.42), rgba(30,27,75,0.3) 70%, rgba(12,14,24,0.5))',
    },
  },
  {
    id: 'sendagaya_shibu',
    name: 'شيبو النقية 3D',
    tag: 'أنمي كلاسيكي • VRoid',
    modelUrl:
      'https://raw.githubusercontent.com/madjin/vrm-samples/master/vroid/beta/Sendagaya_Shibu.vrm',
    fallbackUrl:
      'https://cdn.jsdelivr.net/gh/madjin/vrm-samples@master/vroid/beta/Sendagaya_Shibu.vrm',
    source: 'builtin',
    accentCss: 'linear-gradient(135deg, #94A3B8 0%, #6366F1 100%)',
    silhouetteTheme: {
      hairHex: '#9AA8C4',
      outfitHex: '#2E344A',
      glowCss: 'radial-gradient(circle at 50% 30%, rgba(148,163,184,0.42), rgba(99,102,241,0.22) 70%, rgba(18,22,36,0.45))',
    },
  },
  {
    id: 'orion_hair',
    name: 'أوريون 3D',
    tag: 'تصميم خاص • VRoid',
    modelUrl:
      'https://raw.githubusercontent.com/madjin/vrm-samples/master/vroid/beta/HairSample_Female.vrm',
    fallbackUrl:
      'https://cdn.jsdelivr.net/gh/madjin/vrm-samples@master/vroid/beta/HairSample_Female.vrm',
    source: 'builtin',
    accentCss: 'linear-gradient(135deg, #A855F7 0%, #3B82F6 100%)',
    silhouetteTheme: {
      hairHex: '#9378C9',
      outfitHex: '#282E47',
      glowCss: 'radial-gradient(circle at 50% 30%, rgba(168,85,247,0.4), rgba(59,130,246,0.22) 70%, rgba(18,22,36,0.45))',
    },
  },
];

export const STUDIO_BACKDROPS: StudioBackdropOption[] = [
  {
    id: 'pearl',
    label: 'لؤلؤي ناعم',
    shortLabel: 'لؤلؤي ناعم',
    isLight: true,
    backdropCss:
      'radial-gradient(circle at 45% 38%, #E6E8F2 0%, #BCC1D2 55%, #848AA0 100%)',
    swatchCss:
      'radial-gradient(circle at 35% 35%, #F2F4F8 0%, #BCC1D2 60%, #848AA0 100%)',
    shadowOpacity: 0.42,
    ambientIntensity: 0.16,
    keyIntensity: 0.82,
    fillIntensity: 0.32,
    rimIntensity: 0.45,
    rimColor: 0xdce6ff,
  },
  {
    id: 'cinematic',
    label: 'إستوديو ناعم',
    shortLabel: 'إستوديو ناعم',
    isLight: false,
    backdropCss:
      'radial-gradient(circle at 46% 36%, #343A4F 0%, #1C202E 58%, #0E1018 100%)',
    swatchCss:
      'radial-gradient(circle at 35% 35%, #4A526E 0%, #202536 60%, #0E1018 100%)',
    shadowOpacity: 0.52,
    ambientIntensity: 0.14,
    keyIntensity: 0.78,
    fillIntensity: 0.28,
    rimIntensity: 0.55,
    rimColor: 0xc7d2fe,
  },
  {
    id: 'oled',
    label: 'ليلي OLED',
    shortLabel: 'ليلي داكن',
    isLight: false,
    backdropCss:
      'radial-gradient(circle at 48% 24%, #171925 0%, #06060A 62%, #06060A 100%)',
    swatchCss:
      'radial-gradient(circle at 35% 30%, #242636 0%, #09090F 65%, #06060A 100%)',
    shadowOpacity: 0.48,
    ambientIntensity: 0.12,
    keyIntensity: 0.75,
    fillIntensity: 0.24,
    rimIntensity: 0.62,
    rimColor: 0xd8b4fe,
  },
  {
    id: 'sunset',
    label: 'غروب دافئ',
    shortLabel: 'غروب دافئ',
    isLight: false,
    backdropCss:
      'radial-gradient(circle at 48% 34%, #E79C88 0%, #8C4E67 52%, #2B213A 100%)',
    swatchCss:
      'radial-gradient(circle at 35% 35%, #F2B299 0%, #9E5970 58%, #342542 100%)',
    shadowOpacity: 0.46,
    ambientIntensity: 0.16,
    keyIntensity: 0.85,
    fillIntensity: 0.34,
    rimIntensity: 0.52,
    rimColor: 0xffd1ba,
  },
];


export const HAIR_COLOR_SWATCHES: ColorSwatchOption[] = [
  { id: 'original', label: 'الأصلي', hex: 'original' },
  { id: 'honey_blonde', label: 'أشقر عسلي', hex: '#B88B58' },
  { id: 'pearl_grey', label: 'رمادي لؤلؤي', hex: '#A7A49E' },
  { id: 'ice_silver', label: 'فضي جليدي', hex: '#A8B6C0' },
  { id: 'mist_blue', label: 'أزرق ضبابي', hex: '#6B8C9E' },
  { id: 'deep_plum', label: 'بنفسجي داكن', hex: '#55425E' },
  { id: 'soft_lavender', label: 'لافندر ناعم', hex: '#907F9C' },
  { id: 'deep_emerald', label: 'أخضر زمردي داكن', hex: '#133D36' },
  { id: 'olive_green', label: 'أخضر زيتوني', hex: '#7B9C52' },
  { id: 'chestnut', label: 'بني كستنائي', hex: '#5B3427' },
  { id: 'jet_black', label: 'أسود فاحم', hex: '#1D1E24' },
];

export const HAIR_SHADE_SWATCHES: HairShadeOption[] = [
  {
    id: 'auto',
    label: 'تلقائي',
    hex: 'auto',
    previewCss: 'linear-gradient(135deg, #E5E7EB 0%, #9CA3AF 100%)',
  },
  {
    id: 'warm',
    label: 'دافئ',
    hex: '#B86E58',
    previewCss: 'linear-gradient(135deg, #D98A70 0%, #8C4A38 100%)',
  },
  {
    id: 'cool',
    label: 'بارد',
    hex: '#58749C',
    previewCss: 'linear-gradient(135deg, #7A98C4 0%, #3E5475 100%)',
  },
  {
    id: 'violet',
    label: 'بنفسجي',
    hex: '#7A5499',
    previewCss: 'linear-gradient(135deg, #9C72BD 0%, #52366B 100%)',
  },
  {
    id: 'gold',
    label: 'ذهبي',
    hex: '#C49A4A',
    previewCss: 'linear-gradient(135deg, #E5BE6C 0%, #99722C 100%)',
  },
];

export const SKIN_TONE_PRESETS: SkinToneOption[] = [
  {
    id: 'original',
    label: 'أصلي',
    hex: 'original',
    blend: 0,
    previewHex: '#F3DDD0',
  },
  {
    id: 'warm',
    label: 'دافئ',
    hex: '#F6CFB4',
    blend: 0.22,
    previewHex: '#F2C6A6',
  },
  {
    id: 'wheat',
    label: 'قمحي',
    hex: '#DFB18D',
    blend: 0.28,
    previewHex: '#D8A680',
  },
  {
    id: 'fair',
    label: 'فاتح',
    hex: '#FFF3EE',
    blend: 0.2,
    previewHex: '#FDEBE4',
  },
];

export const EYE_COLOR_SWATCHES: ColorSwatchOption[] = [
  { id: 'original', label: 'الأصلي', hex: 'original' },
  { id: 'sapphire', label: 'أزرق ياقوتي', hex: '#3B6EC9' },
  { id: 'royal_violet', label: 'بنفسجي ملكي', hex: '#7B52D1' },
  { id: 'warm_hazel', label: 'عسلي دافئ', hex: '#B87A32' },
  { id: 'silver_grey', label: 'رمادي فضي', hex: '#8E9BAE' },
  { id: 'emerald', label: 'أخضر زمردي', hex: '#268A66' },
  { id: 'crimson', label: 'عنابي قرمزي', hex: '#A63455' },
];

export const OUTFIT_COLOR_SWATCHES: ColorSwatchOption[] = [
  { id: 'original', label: 'الأصلي', hex: 'original' },
  { id: 'noir', label: 'أسود ملكي', hex: '#1C1E26' },
  { id: 'ivory', label: 'عاجي', hex: '#ECEAF0' },
  { id: 'navy', label: 'كحلي', hex: '#233559' },
  { id: 'burgundy', label: 'خمري', hex: '#6E2238' },
  { id: 'sage', label: 'أخضر هادئ', hex: '#466B5E' },
  { id: 'plum', label: 'بنفسجي داكن', hex: '#543A78' },
  { id: 'sand', label: 'رملي', hex: '#C5B097' },
];

export const OUTFIT_FINISH_OPTIONS: { id: OutfitFinishId; label: string }[] = [
  { id: 'original', label: 'أصلي' },
  { id: 'silk', label: 'حريري' },
  { id: 'velvet', label: 'مخملي' },
  { id: 'pearl', label: 'لؤلؤي' },
];

export const OUTFIT_PRESET_CARDS: OutfitPresetCard[] = [
  {
    id: 'original',
    label: 'الزي الأصلي',
    topColor: 'original',
    bottomColor: 'original',
    footwearColor: 'original',
    accessoryColor: 'original',
    outfitFinish: 'original',
    showOutfitAccessories: true,
  },
  {
    id: 'royal_black',
    label: 'أسود ملكي',
    topColor: '#2B2D38',
    bottomColor: '#12131A',
    footwearColor: '#181A24',
    accessoryColor: '#CBD5E1',
    outfitFinish: 'velvet',
    showOutfitAccessories: true,
  },
  {
    id: 'soft_pearl',
    label: 'لؤلؤي ناعم',
    topColor: '#F3F1EC',
    bottomColor: '#B8C0CC',
    footwearColor: '#D6DBE4',
    accessoryColor: '#E2D4C0',
    outfitFinish: 'silk',
    showOutfitAccessories: true,
  },
  {
    id: 'burgundy_evening',
    label: 'سهرة عنابي',
    topColor: '#6E1D33',
    bottomColor: '#16171E',
    footwearColor: '#1D1E26',
    accessoryColor: '#D4A874',
    outfitFinish: 'silk',
    showOutfitAccessories: true,
  },
  {
    id: 'classic_navy',
    label: 'كلاسيك كحلي',
    topColor: '#223457',
    bottomColor: '#EDE6D8',
    footwearColor: '#2D2522',
    accessoryColor: '#9C7A4C',
    outfitFinish: 'original',
    showOutfitAccessories: true,
  },
  {
    id: 'pastel_pink',
    label: 'باستيل وردي',
    topColor: '#E5A3B3',
    bottomColor: '#F6F7FA',
    footwearColor: '#EDE4E8',
    accessoryColor: '#D47A6A',
    outfitFinish: 'pearl',
    showOutfitAccessories: true,
  },
  {
    id: 'luxury_emerald',
    label: 'زمردي فاخر',
    topColor: '#164A3E',
    bottomColor: '#262934',
    footwearColor: '#1B1E26',
    accessoryColor: '#D4AF6A',
    outfitFinish: 'velvet',
    showOutfitAccessories: true,
  },
  {
    id: 'warm_winter',
    label: 'شتوي دافئ',
    topColor: '#C5A47E',
    bottomColor: '#3D271E',
    footwearColor: '#36221A',
    accessoryColor: '#D9C6B0',
    outfitFinish: 'velvet',
    showOutfitAccessories: true,
  },
];

export const FULL_3D_OUTFIT_SHAPES: Full3DOutfitShape[] = [
  {
    id: 'street_jacket',
    label: 'جاكيت ستريت وتنورة',
    tag: 'مجسم كامل 3D',
    modelUrl:
      'https://raw.githubusercontent.com/madjin/vrm-samples/master/vroid/stable/AvatarSample_B.vrm',
    fallbackUrl:
      'https://raw.githubusercontent.com/hirokazuniimoto/virtual-avatar-sdk/main/assets/avatars/AvatarSample_B.vrm',
    thumbModelId: 'luna',
    styleKind: 'street',
    accentHex: '#4B5E94',
    secondaryHex: '#1F2438',
  },
  {
    id: 'classic_school',
    label: 'زي مدرسي كلاسيكي',
    tag: 'مجسم كامل 3D',
    modelUrl:
      'https://raw.githubusercontent.com/madjin/vrm-samples/master/vroid/stable/AvatarSample_A.vrm',
    fallbackUrl:
      'https://raw.githubusercontent.com/hirokazuniimoto/virtual-avatar-sdk/main/assets/avatars/AvatarSample_A.vrm',
    thumbModelId: 'sakura',
    styleKind: 'school',
    accentHex: '#D87A9E',
    secondaryHex: '#2B3147',
  },
  {
    id: 'alicia_royal',
    label: 'فستان أليشيا الملكي',
    tag: 'مجسم كامل 3D',
    modelUrl:
      'https://cdn.jsdelivr.net/gh/nagatsuki/VirtualMotionPuppet@master/AliciaSolid.vrm',
    fallbackUrl:
      'https://raw.githubusercontent.com/nagatsuki/VirtualMotionPuppet/master/AliciaSolid.vrm',
    thumbModelId: 'alicia',
    styleKind: 'royal',
    accentHex: '#C89B62',
    secondaryHex: '#3B2E48',
  },
  {
    id: 'shino_japanese',
    label: 'إطلالة شينو اليابانية',
    tag: 'مجسم كامل 3D',
    modelUrl:
      'https://raw.githubusercontent.com/madjin/vrm-samples/master/vroid/beta/Sendagaya_Shino.vrm',
    fallbackUrl:
      'https://cdn.jsdelivr.net/gh/madjin/vrm-samples@master/vroid/beta/Sendagaya_Shino.vrm',
    thumbModelId: 'shino',
    styleKind: 'japanese',
    accentHex: '#8E6EB8',
    secondaryHex: '#2C2640',
  },
  {
    id: 'vita_modern',
    label: 'زي فيتا العصري',
    tag: 'مجسم كامل 3D',
    modelUrl:
      'https://raw.githubusercontent.com/madjin/vrm-samples/master/vroid/beta/Vita.vrm',
    fallbackUrl:
      'https://cdn.jsdelivr.net/gh/madjin/vrm-samples@master/vroid/beta/Vita.vrm',
    thumbModelId: 'vita',
    styleKind: 'modern',
    accentHex: '#5A92BD',
    secondaryHex: '#223045',
  },
  {
    id: 'kai_formal',
    label: 'سترة كاي الرسمية',
    tag: 'مجسم كامل 3D',
    modelUrl:
      'https://raw.githubusercontent.com/madjin/vrm-samples/master/vroid/stable/AvatarSample_C.vrm',
    fallbackUrl:
      'https://raw.githubusercontent.com/hirokazuniimoto/virtual-avatar-sdk/main/assets/avatars/AvatarSample_C.vrm',
    thumbModelId: 'kai_formal',
    styleKind: 'formal',
    accentHex: '#64748B',
    secondaryHex: '#1E2430',
  },
];

export const OUTFIT_PIECE_3D_OPTIONS: OutfitPiece3DOption[] = [
  { id: 'cape', label: 'كاب ملكي خلفي', hint: 'وشاح كتف منسدل' },
  { id: 'overskirt', label: 'تنورة سهرة طويلة', hint: 'قصة واسعة أنيقة' },
  { id: 'scarf', label: 'وشاح شتوي أنيق', hint: 'حول الرقبة والصدر' },
  { id: 'waistRibbon', label: 'حزام وفيونكة سهرة', hint: 'تحديد الخصر' },
  { id: 'beret', label: 'قبعة بيريه فرنسية', hint: 'إطلالة باريسية' },
  { id: 'glasses', label: 'نظارات كلاسيكية', hint: 'إطار معدني رفيع' },
];

export const OUTFIT_PIECE_COLOR_SWATCHES: ColorSwatchOption[] = [
  { id: 'jet_black', label: 'أسود فاحم', hex: '#1A1B22' },
  { id: 'pearl_white', label: 'أبيض لؤلؤي', hex: '#F3F2EE' },
  { id: 'royal_burgundy', label: 'عنابي ملكي', hex: '#6E1D33' },
  { id: 'navy', label: 'كحلي', hex: '#223457' },
  { id: 'soft_rose', label: 'وردي ناعم', hex: '#E4A2B2' },
  { id: 'warm_gold', label: 'ذهبي دافئ', hex: '#C8A25A' },
  { id: 'winter_beige', label: 'بيج شتوي', hex: '#D2BFA8' },
];

export const EXPRESSION_OPTIONS: ExpressionOption[] = [
  { id: 'calm', label: 'هادئ' },
  { id: 'smile', label: 'مبتسم' },
  { id: 'happy', label: 'سعيد' },
  { id: 'surprised', label: 'متفاجئ' },
  { id: 'angry', label: 'غاضب' },
  { id: 'sad', label: 'حزين' },
  { id: 'mysterious', label: 'غامض' },
];

export const EXPRESSION_2D_OPTIONS: { id: ExpressionPresetId; label: string }[] = [
  { id: 'calm', label: 'هادئ' },
  { id: 'smile', label: 'مبتسم' },
  { id: 'happy', label: 'سعيد' },
  { id: 'shy', label: 'خجول' },
  { id: 'surprised', label: 'متفاجئ' },
  { id: 'mysterious', label: 'غامض' },
];

export const SKIN_TONE_2D_SWATCHES: { id: string; label: string; hex: string }[] = [
  { id: 'porcelain', label: 'عاجي فاتح', hex: '#FFE7DC' },
  { id: 'peach', label: 'خوخي ناعم', hex: '#FAD3BF' },
  { id: 'natural', label: 'طبيعي دافئ', hex: '#F0BEA0' },
  { id: 'wheat', label: 'قمحي ذهبي', hex: '#DFA47E' },
  { id: 'caramel', label: 'كراميل', hex: '#C2825B' },
  { id: 'bronze', label: 'برونزي دافئ', hex: '#9D6244' },
];

export const NOSE_STYLE_2D_OPTIONS: { id: NoseStyle2DId; label: string }[] = [
  { id: 'anime', label: 'أنمي' },
  { id: 'line', label: 'رقيق' },
  { id: 'dot', label: 'ناعم' },
];

export const HAIR_STYLE_2D_OPTIONS: {
  id: HairStyle2DId;
  label: string;
  hint: string;
}[] = [
  { id: 'side_ponytail', label: 'ذيل حصان جانبي', hint: 'غرة ناعمة' },
  { id: 'long_silky', label: 'طويل حريري منسدل', hint: 'مفرود لامع' },
  { id: 'sleek_bob', label: 'بوب قصير أنيق', hint: 'طول الذقن' },
  { id: 'twin_tails', label: 'ضفيرتان / توين تيل', hint: 'أسلوب أنمي' },
  { id: 'royal_bun', label: 'كعكة ملكية مرفوعة', hint: 'خصلات جانبية' },
  { id: 'short_layered', label: 'قصّة قصيرة عصرية', hint: 'مدرج خفيف' },
  { id: 'wavy_classic', label: 'مموّج كلاسيكي', hint: 'تموجات ناعمة' },
  { id: 'wolf_cut', label: 'وولف كات أنمي', hint: 'طبقات عصرية' },
];

export const EYE_SHAPE_2D_OPTIONS: { id: EyeShape2DId; label: string }[] = [
  { id: 'round_anime', label: 'دائري أنمي' },
  { id: 'sharp_classic', label: 'حاد كلاسيكي' },
  { id: 'soft_calm', label: 'ناعم هادئ' },
  { id: 'cat_eyes', label: 'عيون القطة' },
];

export const EYEBROW_STYLE_2D_OPTIONS: { id: EyebrowStyle2DId; label: string }[] = [
  { id: 'soft', label: 'ناعم' },
  { id: 'confident', label: 'واثق' },
  { id: 'cute', label: 'لطيف' },
];

export const OUTFIT_STYLE_2D_OPTIONS: {
  id: OutfitStyle2DId;
  label: string;
  hint: string;
  isBishoBrand?: boolean;
}[] = [
  { id: 'bisho_tech_hoodie', label: 'هودي بيشو الرسمي', hint: 'شعار BISHσ الهندسي', isBishoBrand: true },
  { id: 'bisho_orbital_jacket', label: 'جاكيت بيشو الفضائي', hint: 'قصّة مدارية بخط بنفسجي', isBishoBrand: true },
  { id: 'bisho_royal_blazer', label: 'بليزر بيشو الملكي', hint: 'ياقة بنفسجية ودبوس كوكب', isBishoBrand: true },
  { id: 'bisho_core_tee', label: 'تيشيرت بيشو الأساسي', hint: 'تصميم هندسي رسمي', isBishoBrand: true },
  { id: 'hoodie', label: 'هودي كاجوال', hint: 'أربطة وياقة' },
  { id: 'school_blazer', label: 'بليزر مدرسي كلاسيكي', hint: 'قميص وشريطة' },
  { id: 'evening_dress', label: 'فستان سهرة ناعم', hint: 'كتف مكشوف' },
  { id: 'street_jacket', label: 'جاكيت ستريت عصري', hint: 'طبقات عصرية' },
  { id: 'knit_sweater', label: 'كنزة شتوية راقية', hint: 'ياقة عالية' },
  { id: 'classic_coat', label: 'معطف كلاسيكي', hint: 'أزرار وياقة' },
];

export const OUTFIT_2D_PRIMARY_SWATCHES: ColorSwatchOption[] = [
  { id: 'noir', label: 'أسود ملكي', hex: '#1E202B' },
  { id: 'navy', label: 'كحلي ليلي', hex: '#233559' },
  { id: 'pearl', label: 'لؤلؤي عاجي', hex: '#EDEAE6' },
  { id: 'burgundy', label: 'عنابي عميق', hex: '#6E2238' },
  { id: 'plum', label: 'بنفسجي مخملي', hex: '#523B72' },
  { id: 'rose', label: 'وردي باستيل', hex: '#DC97A8' },
  { id: 'sage', label: 'أخضر هادئ', hex: '#3D6357' },
  { id: 'camel', label: 'بيج شتوي', hex: '#BA9D80' },
];

export const OUTFIT_2D_ACCENT_SWATCHES: ColorSwatchOption[] = [
  { id: 'coral', label: 'مرجاني دافئ', hex: '#D47A6A' },
  { id: 'ivory', label: 'أبيض لؤلؤي', hex: '#F5F3EF' },
  { id: 'gold', label: 'ذهبي ناعم', hex: '#D0A960' },
  { id: 'blush', label: 'وردي ناعم', hex: '#E9A7B8' },
  { id: 'sky', label: 'أزرق سماوي', hex: '#6E95C9' },
  { id: 'noir', label: 'داكن كلاسيكي', hex: '#1E202B' },
];

export const HEAD_SHAPE_2D_OPTIONS: { id: HeadShape2DId; label: string }[] = [
  { id: 'classic_oval', label: 'بيضاوي كلاسيكي' },
  { id: 'anime_vline', label: 'انسيابي حاد (V-Line)' },
  { id: 'soft_cute', label: 'ناعم لطيف' },
  { id: 'round_sweet', label: 'مستدير' },
  { id: 'heart_chic', label: 'قلب أنيق' },
];

export const EYELASH_STYLE_2D_OPTIONS: { id: EyelashStyle2DId; label: string }[] = [
  { id: 'natural', label: 'ناعم طبيعي' },
  { id: 'long_lush', label: 'طويل كثيف' },
  { id: 'cat_winged', label: 'رموش القطة المسحوبة' },
  { id: 'anime_dramatic', label: 'أنمي درامي' },
  { id: 'lower_doll', label: 'رموش سفلية ناعمة' },
  { id: 'minimal', label: 'خفيف كلاسيكي' },
];

export const GLASSES_STYLE_2D_OPTIONS: {
  id: GlassesStyle2DId;
  label: string;
  isBishoBrand?: boolean;
}[] = [
  { id: 'none', label: 'بدون نظارة' },
  { id: 'bisho_prism_glasses', label: 'نظارة بيشو المنشورية', isBishoBrand: true },
  { id: 'round_gold', label: 'دائرية ذهبية' },
  { id: 'classic_black', label: 'إطار أسود كلاسيكي' },
  { id: 'cat_eye', label: 'عين القطة الأنيقة' },
  { id: 'half_rim', label: 'نصف إطار عصري' },
  { id: 'sunglasses', label: 'نظارة شمسية فخمة' },
];

export const LOWER_OUTFIT_2D_OPTIONS: {
  id: LowerOutfit2DId;
  label: string;
}[] = [
  { id: 'pleated_skirt', label: 'تنورة بطيّات' },
  { id: 'classic_pants', label: 'بنطال كلاسيكي' },
  { id: 'long_dress', label: 'فستان طويل منسدل' },
  { id: 'chic_shorts', label: 'شورت عصري' },
];

export const SHOES_2D_OPTIONS: {
  id: Shoes2DId;
  label: string;
}[] = [
  { id: 'sneakers', label: 'سنيكرز عصري' },
  { id: 'boots', label: 'بوت أنيق' },
  { id: 'loafers', label: 'حذاء كلاسيكي' },
  { id: 'heels', label: 'كعب ناعم' },
];

export const ACCESSORY_2D_OPTIONS: {
  id: Accessory2DId;
  label: string;
  hint: string;
  isBishoBrand?: boolean;
}[] = [
  { id: 'bisho_geo_cap', label: 'كاب بيشو الهندسي', hint: 'شعار كوكب BISHσ', isBishoBrand: true },
  { id: 'bisho_orbital_headphones', label: 'سماعة بيشو المدارية', hint: 'إضاءة LED بنفسجية', isBishoBrand: true },
  { id: 'bisho_planet_pendant', label: 'قلادة كوكب بيشو', hint: 'سلسلة فضية بكوكب', isBishoBrand: true },
  { id: 'bisho_crossbody_sling', label: 'حقيبة بيشو الهندسية', hint: 'حزام قطري رسمي', isBishoBrand: true },
  { id: 'pearl_earrings', label: 'أقراط لؤلؤ', hint: 'لمعة لؤلؤية' },
  { id: 'gold_hoops', label: 'أقراط ذهبية', hint: 'حلقات فاخرة' },
  { id: 'choker', label: 'طوق عنق', hint: 'مخملي أنيق' },
  { id: 'silver_necklace', label: 'عقد فضي رقيق', hint: 'سلسلة ناعمة' },
  { id: 'side_ribbon', label: 'شريطة شعر جانبية', hint: 'فيونكة ناعمة' },
  { id: 'hair_clips', label: 'دبابيس شعر أنمي', hint: 'لمسة عصرية' },
  { id: 'headphones', label: 'سماعة رأس أنيقة', hint: 'إطلالة موسيقية' },
  { id: 'beret', label: 'قبعة بيريه', hint: 'إطلالة باريسية' },
  { id: 'scarf', label: 'وشاح شتوي', hint: 'دافئ وناعم' },
];

export const DEFAULT_CHARACTER_CONFIG: CharacterConfig = {
  engine: ENABLE_3D_STUDIO ? 'vrm' : '2d',
  modelId: BUILTIN_VRM_MODELS[0].id, // 'sakura' default
  modelUrl: BUILTIN_VRM_MODELS[0].modelUrl,
  backdrop: 'pearl',
  headShape: 'classic_oval',
  faceWidth: 1.0,
  eyeSize: 1.0,
  eyeSpacing: 1.0,
  noseStyle: 'anime',
  blushEnabled: true,
  hairStyle2D: 'long_silky',
  hairColor: '#3A324C',
  eyeShape: 'round_anime',
  eyeColor: '#3B6EC9',
  eyebrowStyle: 'soft',
  eyelashStyle: 'natural',
  outfitStyle2D: 'school_blazer',
  lowerOutfit2D: 'pleated_skirt',
  shoes2D: 'loafers',
  outfitColor: '#23293F',
  outfitAccentColor: '#D47A6A',
  glassesStyle: 'none',
  accessories2D: ['side_ribbon'],
  hairTint: '#3A324C',
  hairBlend: 0.72,
  hairLength: 1.0,
  hairVolume: 1.0,
  hairShadeTint: 'auto',
  showHairRibbon: true,
  eyeTint: '#3B6EC9',
  outfitTint: 'original',
  outfitPresetId: 'original',
  topColor: 'original',
  bottomColor: 'original',
  footwearColor: 'original',
  accessoryColor: 'original',
  outfitFinish: 'original',
  showOutfitAccessories: true,
  outfitVariantUrl: '',
  equippedOutfitPieces: [],
  outfitPieceColor: '#1A1B22',
  expression: 'smile',
  smile: 0.25,
  mouthOpen: 0,
  winkLeft: 0,
  winkRight: 0,
  skinTone: '#FAD3BF',
  lookAt: true,
  lightIntensity: 1.0,
  title: '',
};

export function createRandom2DCharacterConfig(
  currentBackdrop: BackdropId = 'pearl'
): CharacterConfig {
  const pick = <T,>(arr: T[]): T =>
    arr[Math.floor(Math.random() * arr.length)];
  const hairChoices = HAIR_COLOR_SWATCHES.filter((s) => s.hex !== 'original');
  const eyeChoices = EYE_COLOR_SWATCHES.filter((s) => s.hex !== 'original');
  const pickedHair = pick(hairChoices).hex;
  const pickedEye = pick(eyeChoices).hex;
  const pickedOutfit = pick(OUTFIT_2D_PRIMARY_SWATCHES).hex;
  const pickedAccent = pick(OUTFIT_2D_ACCENT_SWATCHES).hex;
  const pickedSkin = pick(SKIN_TONE_2D_SWATCHES).hex;
  const accPool: Accessory2DId[] = ACCESSORY_2D_OPTIONS.map((a) => a.id);
  const shuffledAcc = [...accPool].sort(() => Math.random() - 0.5);
  const accCount = Math.floor(Math.random() * 3); // 0..2 accessories
  const randomAcc = shuffledAcc.slice(0, accCount);
  const glassesChoices: GlassesStyle2DId[] = [
    'none',
    'none',
    'none',
    'round_gold',
    'classic_black',
    'cat_eye',
    'half_rim',
  ];

  return {
    ...DEFAULT_CHARACTER_CONFIG,
    engine: '2d',
    backdrop: currentBackdrop,
    skinTone: pickedSkin,
    headShape: pick(HEAD_SHAPE_2D_OPTIONS).id,
    faceWidth: Number((0.92 + Math.random() * 0.16).toFixed(2)),
    eyeSize: Number((0.92 + Math.random() * 0.18).toFixed(2)),
    eyeSpacing: Number((0.93 + Math.random() * 0.14).toFixed(2)),
    expression: pick(EXPRESSION_2D_OPTIONS).id,
    noseStyle: pick(NOSE_STYLE_2D_OPTIONS).id,
    blushEnabled: Math.random() > 0.2,
    hairStyle2D: pick(HAIR_STYLE_2D_OPTIONS).id,
    hairColor: pickedHair,
    hairTint: pickedHair,
    eyeShape: pick(EYE_SHAPE_2D_OPTIONS).id,
    eyeColor: pickedEye,
    eyeTint: pickedEye,
    eyebrowStyle: pick(EYEBROW_STYLE_2D_OPTIONS).id,
    eyelashStyle: pick(EYELASH_STYLE_2D_OPTIONS).id,
    outfitStyle2D: pick(OUTFIT_STYLE_2D_OPTIONS).id,
    lowerOutfit2D: pick(LOWER_OUTFIT_2D_OPTIONS).id,
    shoes2D: pick(SHOES_2D_OPTIONS).id,
    outfitColor: pickedOutfit,
    outfitAccentColor: pickedAccent,
    glassesStyle: pick(glassesChoices),
    accessories2D: randomAcc,
    showHairRibbon: randomAcc.includes('side_ribbon'),
    title: '',
  };
}

export function getStudioBackdrop(id?: string | null): StudioBackdropOption {
  if (!id) return STUDIO_BACKDROPS[0];
  return STUDIO_BACKDROPS.find((b) => b.id === id) || STUDIO_BACKDROPS[0];
}

/**
 * Universal URL normalizer & multi-gateway resolver for Arweave and IPFS paths.
 */
export function getGatewayUrls(rawUrl?: string | null): string[] {
  if (!rawUrl || typeof rawUrl !== 'string') return [];
  const trimmed = rawUrl.trim();
  if (!trimmed) return [];

  if (/^(data:|blob:)/i.test(trimmed)) {
    return [trimmed];
  }

  if (!/^(https?:\/\/|ar:\/\/|ipfs:\/\/)/i.test(trimmed)) {
    return [trimmed];
  }

  // Arweave protocol or known Arweave gateway
  const arMatch = trimmed.match(
    /^(?:ar:\/\/|https?:\/\/(?:arweave\.net|ar-io\.dev|g8way\.io|permagate\.io)\/)(.+)$/i
  );
  if (arMatch && arMatch[1]) {
    const arPath = arMatch[1].replace(/^\/+/, '');
    return [
      `https://arweave.net/${arPath}`,
      `https://ar-io.dev/${arPath}`,
      `https://g8way.io/${arPath}`,
      `https://permagate.io/${arPath}`,
    ];
  }

  // IPFS protocol or /ipfs/ gateway path
  let cidPath: string | null = null;
  if (/^ipfs:\/\//i.test(trimmed)) {
    cidPath = trimmed
      .replace(/^ipfs:\/\//i, '')
      .replace(/^ipfs\//i, '')
      .replace(/^\/+/, '');
  } else {
    const ipfsIdx = trimmed.indexOf('/ipfs/');
    if (ipfsIdx !== -1) {
      cidPath = trimmed.slice(ipfsIdx + 6).replace(/^\/+/, '');
    }
  }

  if (cidPath) {
    return [
      `https://dweb.link/ipfs/${cidPath}`,
      `https://gateway.pinata.cloud/ipfs/${cidPath}`,
      `https://w3s.link/ipfs/${cidPath}`,
      `https://cloudflare-ipfs.com/ipfs/${cidPath}`,
      `https://ipfs.io/ipfs/${cidPath}`,
    ];
  }

  return [trimmed];
}

export const resolveAssetGateways = getGatewayUrls;

export function getFallbackUrlsForModel(
  modelId?: string | null,
  modelUrl?: string | null
): string[] {
  const candidates: string[] = [];
  const pushAll = (urls: string[]) => {
    for (const u of urls) {
      if (u && !candidates.includes(u)) candidates.push(u);
    }
  };

  if (modelUrl) {
    pushAll(getGatewayUrls(modelUrl));
  }

  const byId = modelId
    ? BUILTIN_VRM_MODELS.find((m) => m.id === modelId)
    : undefined;
  if (byId) {
    pushAll(getGatewayUrls(byId.modelUrl));
    if (byId.fallbackUrl) pushAll(getGatewayUrls(byId.fallbackUrl));
  }

  const byUrl = modelUrl
    ? BUILTIN_VRM_MODELS.find(
        (m) => m.modelUrl === modelUrl || m.fallbackUrl === modelUrl
      )
    : undefined;
  if (byUrl) {
    pushAll(getGatewayUrls(byUrl.modelUrl));
    if (byUrl.fallbackUrl) pushAll(getGatewayUrls(byUrl.fallbackUrl));
  }

  const shapeMatch = FULL_3D_OUTFIT_SHAPES.find(
    (s) => s.id === modelId || s.modelUrl === modelUrl || s.fallbackUrl === modelUrl
  );
  if (shapeMatch) {
    pushAll(getGatewayUrls(shapeMatch.modelUrl));
    if (shapeMatch.fallbackUrl) pushAll(getGatewayUrls(shapeMatch.fallbackUrl));
  }

  if (modelUrl && /AvatarSample_C\.vrm/i.test(modelUrl)) {
    pushAll([
      'https://raw.githubusercontent.com/madjin/vrm-samples/master/vroid/stable/AvatarSample_C.vrm',
      'https://raw.githubusercontent.com/hirokazuniimoto/virtual-avatar-sdk/main/assets/avatars/AvatarSample_C.vrm',
      'https://cdn.jsdelivr.net/gh/madjin/vrm-samples@master/vroid/stable/AvatarSample_C.vrm',
    ]);
  }

  return candidates;
}

export function getFallbackUrlForModel(
  modelId?: string | null,
  modelUrl?: string | null
): string | null {
  const list = getFallbackUrlsForModel(modelId, modelUrl);
  const alt = list.find((u) => u !== modelUrl);
  return alt || null;
}

export function normalizeBackdropId(raw?: unknown): BackdropId {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'pearl' || val === 'pearl_mist') return 'pearl';
  if (val === 'cinematic' || val === 'cinematic_slate' || val === 'soft_studio') {
    return 'cinematic';
  }
  if (val === 'oled' || val === 'oled_black' || val === 'night') return 'oled';
  if (val === 'sunset') return 'sunset';
  return 'pearl';
}

export function normalizeExpressionId(raw?: unknown): ExpressionPresetId {
  const val = String(raw || '').trim().toLowerCase();
  if (
    val === 'calm' ||
    val === 'smile' ||
    val === 'happy' ||
    val === 'shy' ||
    val === 'surprised' ||
    val === 'angry' ||
    val === 'sad' ||
    val === 'mysterious'
  ) {
    return val;
  }
  if (val === 'confident') return 'mysterious';
  return 'calm';
}


export function normalizeHairShadeTint(raw?: unknown): HairShadeTintId {
  const val = String(raw || '').trim().toLowerCase();
  if (
    val === 'auto' ||
    val === 'warm' ||
    val === 'cool' ||
    val === 'violet' ||
    val === 'gold'
  ) {
    return val;
  }
  return 'auto';
}

export function normalizeSkinTone(raw?: unknown): SkinTonePresetId {
  const val = String(raw || '').trim().toLowerCase();
  if (
    val === 'original' ||
    val === 'warm' ||
    val === 'wheat' ||
    val === 'fair'
  ) {
    return val;
  }
  return 'original';
}

export function normalizeOutfitFinish(raw?: unknown): OutfitFinishId {
  const val = String(raw || '').trim().toLowerCase();
  if (
    val === 'original' ||
    val === 'silk' ||
    val === 'velvet' ||
    val === 'pearl'
  ) {
    return val;
  }
  return 'original';
}

export function isValidVrmUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();

  // Reject old orange twist sample, avaturn glb, or 2D static images
  if (
    lower.includes('vrm1_constraint_twist_sample') ||
    lower.includes('avaturn') ||
    lower.startsWith('data:image/') ||
    /\.(jpe?g|png|webp|gif|svg|glb)(\?|#|$)/i.test(lower)
  ) {
    return false;
  }

  return (
    /\.vrm(\?|#|$)/i.test(lower) ||
    lower.includes('characters-3d') ||
    lower.includes('arweave.net/') ||
    lower.includes('ar-io.dev/') ||
    lower.includes('g8way.io/') ||
    lower.includes('permagate.io/') ||
    lower.includes('/ipfs/') ||
    lower.startsWith('ar://') ||
    lower.startsWith('ipfs://') ||
    lower.startsWith('blob:')
  );
}

function upgradeLegacyVrmUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.includes('cdn.jsdelivr.net') && trimmed.includes('AvatarSample_A.vrm')) {
    return BUILTIN_VRM_MODELS[0].modelUrl;
  }
  if (trimmed.includes('cdn.jsdelivr.net') && trimmed.includes('AvatarSample_B.vrm')) {
    return BUILTIN_VRM_MODELS[1].modelUrl;
  }
  if (trimmed.includes('cdn.jsdelivr.net') && trimmed.includes('AvatarSample_C.vrm')) {
    return 'https://raw.githubusercontent.com/madjin/vrm-samples/master/vroid/stable/AvatarSample_C.vrm';
  }
  return trimmed;
}

export function resolve2DSkinToneHex(raw?: unknown): string {
  const s = String(raw || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s;
  if (s === 'fair') return SKIN_TONE_2D_SWATCHES[0].hex;
  if (s === 'warm') return SKIN_TONE_2D_SWATCHES[2].hex;
  if (s === 'wheat') return SKIN_TONE_2D_SWATCHES[3].hex;
  return SKIN_TONE_2D_SWATCHES[1].hex;
}

/**
 * Normalizes a saved profile character config/url into a valid CharacterConfig
 * (supporting both active 2D Anime Engine and preserved 3D VRM configs),
 * or returns null if the user has not saved a character yet.
 */
export function normalizeCharacterConfig(
  raw: any,
  fallbackUrl?: string | null
): CharacterConfig | null {
  const obj = raw && typeof raw === 'object' ? raw : null;

  const isExplicit2D =
    obj?.engine === '2d' ||
    typeof obj?.hairStyle2D === 'string' ||
    typeof obj?.outfitStyle2D === 'string' ||
    String(fallbackUrl || '').trim() === 'bisho://2d-anime';

  const rawUrl = upgradeLegacyVrmUrl(
    (typeof obj?.modelUrl === 'string' && obj.modelUrl.trim()) ||
      (typeof fallbackUrl === 'string' && fallbackUrl.trim()) ||
      ''
  );

  let resolvedModelUrl = isValidVrmUrl(rawUrl) ? rawUrl : '';
  let resolvedModelId =
    typeof obj?.modelId === 'string' && obj.modelId.trim()
      ? obj.modelId.trim()
      : '';

  if (!resolvedModelUrl && resolvedModelId) {
    const matched = BUILTIN_VRM_MODELS.find((m) => m.id === resolvedModelId);
    if (matched) {
      resolvedModelUrl = matched.modelUrl;
    }
  }

  if (!isExplicit2D && !resolvedModelUrl) {
    return null;
  }

  if (!resolvedModelUrl) {
    resolvedModelUrl = BUILTIN_VRM_MODELS[0].modelUrl;
  }

  if (!resolvedModelId) {
    const matched = BUILTIN_VRM_MODELS.find(
      (m) => m.modelUrl === resolvedModelUrl || m.fallbackUrl === resolvedModelUrl
    );
    resolvedModelId = matched ? matched.id : 'sakura';
  }

  const clamp = (val: unknown, min: number, max: number, fallback: number) => {
    const n = typeof val === 'number' ? val : Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  };

  const normalizeColor = (val: unknown) => {
    const s = String(val || '').trim();
    if (!s || s === 'original') return 'original';
    if (/^#[0-9a-fA-F]{6}$/.test(s)) return s;
    return 'original';
  };

  const normalizeHexOrFallback = (val: unknown, fallback: string) => {
    const s = String(val || '').trim();
    if (/^#[0-9a-fA-F]{6}$/.test(s)) return s;
    return fallback;
  };

  const lookAtRaw =
    typeof obj?.lookAt === 'boolean'
      ? obj.lookAt
      : typeof obj?.eyeLookAt === 'boolean'
        ? obj.eyeLookAt
        : true;

  const showHairRibbonRaw =
    typeof obj?.showHairRibbon === 'boolean' ? obj.showHairRibbon : true;
  const showOutfitAccessoriesRaw =
    typeof obj?.showOutfitAccessories === 'boolean'
      ? obj.showOutfitAccessories
      : true;

  const legacyOutfitTint = normalizeColor(obj?.outfitTint ?? obj?.outfitColor);
  const hasExplicitPieceColor =
    obj?.topColor !== undefined ||
    obj?.bottomColor !== undefined ||
    obj?.footwearColor !== undefined ||
    obj?.accessoryColor !== undefined;

  const topColor = hasExplicitPieceColor
    ? normalizeColor(obj?.topColor)
    : legacyOutfitTint;
  const bottomColor = hasExplicitPieceColor
    ? normalizeColor(obj?.bottomColor)
    : legacyOutfitTint;
  const footwearColor = hasExplicitPieceColor
    ? normalizeColor(obj?.footwearColor)
    : legacyOutfitTint;
  const accessoryColor = hasExplicitPieceColor
    ? normalizeColor(obj?.accessoryColor)
    : legacyOutfitTint;

  const rawVariantUrl = upgradeLegacyVrmUrl(
    typeof obj?.outfitVariantUrl === 'string' ? obj.outfitVariantUrl.trim() : ''
  );
  const outfitVariantUrl = isValidVrmUrl(rawVariantUrl) ? rawVariantUrl : '';

  const validPieceIds = new Set<OutfitPiece3DId>([
    'cape',
    'overskirt',
    'scarf',
    'waistRibbon',
    'beret',
    'glasses',
  ]);
  const equippedOutfitPieces: OutfitPiece3DId[] = Array.isArray(
    obj?.equippedOutfitPieces
  )
    ? Array.from(
        new Set(
          obj.equippedOutfitPieces.filter((id: unknown): id is OutfitPiece3DId =>
            validPieceIds.has(id as OutfitPiece3DId)
          )
        )
      )
    : [];
  const rawPieceColor = String(obj?.outfitPieceColor || '').trim();
  const outfitPieceColor = /^#[0-9a-fA-F]{6}$/.test(rawPieceColor)
    ? rawPieceColor
    : DEFAULT_CHARACTER_CONFIG.outfitPieceColor;

  // 2D Engine Normalization
  const validHeadShapes = new Set<HeadShape2DId>(
    HEAD_SHAPE_2D_OPTIONS.map((h) => h.id)
  );
  const headShape: HeadShape2DId = validHeadShapes.has(obj?.headShape)
    ? obj.headShape
    : DEFAULT_CHARACTER_CONFIG.headShape;

  const validHairStyles = new Set<HairStyle2DId>(
    HAIR_STYLE_2D_OPTIONS.map((h) => h.id)
  );
  const hairStyle2D: HairStyle2DId = validHairStyles.has(obj?.hairStyle2D)
    ? obj.hairStyle2D
    : DEFAULT_CHARACTER_CONFIG.hairStyle2D;

  const validEyeShapes = new Set<EyeShape2DId>(
    EYE_SHAPE_2D_OPTIONS.map((e) => e.id)
  );
  const eyeShape: EyeShape2DId = validEyeShapes.has(obj?.eyeShape)
    ? obj.eyeShape
    : DEFAULT_CHARACTER_CONFIG.eyeShape;

  const validEyebrows = new Set<EyebrowStyle2DId>(
    EYEBROW_STYLE_2D_OPTIONS.map((b) => b.id)
  );
  const eyebrowStyle: EyebrowStyle2DId = validEyebrows.has(obj?.eyebrowStyle)
    ? obj.eyebrowStyle
    : DEFAULT_CHARACTER_CONFIG.eyebrowStyle;

  const validEyelashes = new Set<EyelashStyle2DId>(
    EYELASH_STYLE_2D_OPTIONS.map((l) => l.id)
  );
  const eyelashStyle: EyelashStyle2DId = validEyelashes.has(obj?.eyelashStyle)
    ? obj.eyelashStyle
    : DEFAULT_CHARACTER_CONFIG.eyelashStyle;

  const validNoseStyles = new Set<NoseStyle2DId>(['dot', 'line', 'anime']);
  const noseStyle: NoseStyle2DId = validNoseStyles.has(obj?.noseStyle)
    ? obj.noseStyle
    : DEFAULT_CHARACTER_CONFIG.noseStyle;

  const validOutfits2D = new Set<OutfitStyle2DId>(
    OUTFIT_STYLE_2D_OPTIONS.map((o) => o.id)
  );
  const outfitStyle2D: OutfitStyle2DId = validOutfits2D.has(obj?.outfitStyle2D)
    ? obj.outfitStyle2D
    : DEFAULT_CHARACTER_CONFIG.outfitStyle2D;

  const validLowerOutfits2D = new Set<LowerOutfit2DId>(
    LOWER_OUTFIT_2D_OPTIONS.map((l) => l.id)
  );
  const lowerOutfit2D: LowerOutfit2DId = validLowerOutfits2D.has(
    obj?.lowerOutfit2D
  )
    ? obj.lowerOutfit2D
    : outfitStyle2D === 'evening_dress'
      ? 'long_dress'
      : DEFAULT_CHARACTER_CONFIG.lowerOutfit2D;

  const validShoes2D = new Set<Shoes2DId>(SHOES_2D_OPTIONS.map((s) => s.id));
  const shoes2D: Shoes2DId = validShoes2D.has(obj?.shoes2D)
    ? obj.shoes2D
    : DEFAULT_CHARACTER_CONFIG.shoes2D;

  const validGlasses = new Set<GlassesStyle2DId>(
    GLASSES_STYLE_2D_OPTIONS.map((g) => g.id)
  );
  const rawAccArr = Array.isArray(obj?.accessories2D) ? obj.accessories2D : null;
  const legacyHadGlasses = Boolean(rawAccArr && rawAccArr.includes('glasses'));
  const hasBishoPrismInAcc = Boolean(rawAccArr && rawAccArr.includes('bisho_prism_glasses'));
  const glassesStyle: GlassesStyle2DId = validGlasses.has(obj?.glassesStyle)
    ? obj.glassesStyle
    : hasBishoPrismInAcc
      ? 'bisho_prism_glasses'
      : legacyHadGlasses
        ? 'round_gold'
        : DEFAULT_CHARACTER_CONFIG.glassesStyle;

  const validAcc2D = new Set<Accessory2DId>(
    ACCESSORY_2D_OPTIONS.map((a) => a.id)
  );
  const accessories2D: Accessory2DId[] = rawAccArr
    ? Array.from(
        new Set(
          rawAccArr
            .map((id: unknown) => (id === 'hair_ribbon' ? 'side_ribbon' : id))
            .filter((id: unknown): id is Accessory2DId =>
              validAcc2D.has(id as Accessory2DId)
            )
        )
      )
    : DEFAULT_CHARACTER_CONFIG.accessories2D;

  const hairColorRaw = normalizeColor(obj?.hairColor ?? obj?.hairTint);
  const hairColor =
    hairColorRaw === 'original'
      ? DEFAULT_CHARACTER_CONFIG.hairColor
      : hairColorRaw;

  const eyeColorRaw = normalizeColor(obj?.eyeColor ?? obj?.eyeTint);
  const eyeColor =
    eyeColorRaw === 'original' ? DEFAULT_CHARACTER_CONFIG.eyeColor : eyeColorRaw;

  const outfitColor = normalizeHexOrFallback(
    obj?.outfitColor ?? (legacyOutfitTint !== 'original' ? legacyOutfitTint : ''),
    DEFAULT_CHARACTER_CONFIG.outfitColor
  );
  const outfitAccentColor = normalizeHexOrFallback(
    obj?.outfitAccentColor,
    DEFAULT_CHARACTER_CONFIG.outfitAccentColor
  );

  const skinTone = !ENABLE_3D_STUDIO
    ? resolve2DSkinToneHex(obj?.skinTone)
    : isExplicit2D
      ? resolve2DSkinToneHex(obj?.skinTone)
      : normalizeSkinTone(obj?.skinTone);

  return {
    engine: !ENABLE_3D_STUDIO ? '2d' : isExplicit2D ? '2d' : 'vrm',
    modelId: resolvedModelId,
    modelUrl: resolvedModelUrl,
    backdrop: normalizeBackdropId(obj?.backdrop || obj?.sceneTheme),
    headShape,
    faceWidth: clamp(
      obj?.faceWidth,
      0.85,
      1.15,
      DEFAULT_CHARACTER_CONFIG.faceWidth
    ),
    eyeSize: clamp(obj?.eyeSize, 0.8, 1.2, DEFAULT_CHARACTER_CONFIG.eyeSize),
    eyeSpacing: clamp(
      obj?.eyeSpacing,
      0.85,
      1.15,
      DEFAULT_CHARACTER_CONFIG.eyeSpacing
    ),
    noseStyle,
    blushEnabled:
      typeof obj?.blushEnabled === 'boolean'
        ? obj.blushEnabled
        : DEFAULT_CHARACTER_CONFIG.blushEnabled,
    hairStyle2D,
    hairColor,
    eyeShape,
    eyeColor,
    eyebrowStyle,
    eyelashStyle,
    outfitStyle2D,
    lowerOutfit2D,
    shoes2D,
    outfitColor,
    outfitAccentColor,
    glassesStyle,
    accessories2D,
    hairTint: normalizeColor(obj?.hairTint ?? obj?.hairColor),
    hairBlend: clamp(
      obj?.hairBlend,
      0.15,
      1,
      DEFAULT_CHARACTER_CONFIG.hairBlend
    ),
    hairLength: clamp(
      obj?.hairLength,
      0.82,
      1.22,
      DEFAULT_CHARACTER_CONFIG.hairLength
    ),
    hairVolume: clamp(
      obj?.hairVolume,
      0.88,
      1.18,
      DEFAULT_CHARACTER_CONFIG.hairVolume
    ),
    hairShadeTint: normalizeHairShadeTint(obj?.hairShadeTint),
    showHairRibbon: showHairRibbonRaw,
    eyeTint: normalizeColor(obj?.eyeTint ?? obj?.eyeColor),
    outfitTint: legacyOutfitTint,
    outfitPresetId:
      typeof obj?.outfitPresetId === 'string' && obj.outfitPresetId.trim()
        ? obj.outfitPresetId.trim()
        : 'original',
    topColor,
    bottomColor,
    footwearColor,
    accessoryColor,
    outfitFinish: normalizeOutfitFinish(obj?.outfitFinish),
    showOutfitAccessories: showOutfitAccessoriesRaw,
    outfitVariantUrl,
    equippedOutfitPieces,
    outfitPieceColor,
    expression: normalizeExpressionId(obj?.expression),
    smile: clamp(
      obj?.smile ?? obj?.smileIntensity,
      0,
      1,
      DEFAULT_CHARACTER_CONFIG.smile
    ),
    mouthOpen: clamp(obj?.mouthOpen, 0, 1, DEFAULT_CHARACTER_CONFIG.mouthOpen),
    winkLeft: clamp(obj?.winkLeft, 0, 1, DEFAULT_CHARACTER_CONFIG.winkLeft),
    winkRight: clamp(obj?.winkRight, 0, 1, DEFAULT_CHARACTER_CONFIG.winkRight),
    skinTone,
    lookAt: lookAtRaw,
    lightIntensity: clamp(obj?.lightIntensity, 0.65, 1.45, 1.0),
    title: typeof obj?.title === 'string' ? obj.title.slice(0, 32) : '',
    updatedAt: typeof obj?.updatedAt === 'string' ? obj.updatedAt : undefined,
  };
}

/**
 * Fetches optional custom VRM models from Supabase `character_models` table
 * and merges them cleanly with the built-in official VRoid/VRM models.
 */
export async function fetchVrmModelLibrary(
  supabaseClient: any
): Promise<VrmModelPreset[]> {
  if (!supabaseClient) return [...BUILTIN_VRM_MODELS];

  try {
    const { data, error } = await supabaseClient
      .from('character_models')
      .select('id, name, tag, model_url')
      .order('created_at', { ascending: false });

    if (error || !Array.isArray(data)) {
      return [...BUILTIN_VRM_MODELS];
    }

    const customModels: VrmModelPreset[] = data
      .filter(
        (row: any) =>
          row && typeof row.model_url === 'string' && isValidVrmUrl(row.model_url)
      )
      .map((row: any, idx: number) => ({
        id: String(row.id || `custom_${idx}`),
        name: String(row.name || 'مجسم خاص').trim() || 'مجسم خاص',
        tag: String(row.tag || 'حصري').trim() || 'حصري',
        modelUrl: String(row.model_url).trim(),
        isCustom: true,
        source: 'custom',
        accentCss:
          idx % 2 === 0
            ? 'linear-gradient(135deg, #EC4899 0%, #8B5CF6 100%)'
            : 'linear-gradient(135deg, #14B8A6 0%, #6366F1 100%)',
      }));

    const seen = new Set<string>();
    const merged: VrmModelPreset[] = [];
    for (const item of [...BUILTIN_VRM_MODELS, ...customModels]) {
      if (seen.has(item.modelUrl)) continue;
      seen.add(item.modelUrl);
      merged.push(item);
    }
    return merged;
  } catch {
    return [...BUILTIN_VRM_MODELS];
  }
}

const OUTFIT_VARIANTS_STORAGE_KEY = 'bisho_character_outfit_variants_v1';

function readLocalOutfitVariants(): OutfitVariantRecord[] {
  try {
    const raw = localStorage.getItem(OUTFIT_VARIANTS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (v): v is OutfitVariantRecord =>
        Boolean(
          v &&
            typeof v.parentCharacterId === 'string' &&
            typeof v.modelUrl === 'string' &&
            isValidVrmUrl(v.modelUrl)
        )
    );
  } catch {
    return [];
  }
}

function writeLocalOutfitVariants(list: OutfitVariantRecord[]): void {
  try {
    localStorage.setItem(OUTFIT_VARIANTS_STORAGE_KEY, JSON.stringify(list));
  } catch {}
}

/**
 * Fetches Founder-linked 3D VRM outfit variants per character from Supabase `app_settings`
 * (`character_outfit_variants`) and optional `character_models` rows with `parent_character_id`.
 */
export async function fetchCharacterOutfitVariants(
  supabaseClient: any
): Promise<OutfitVariantRecord[]> {
  const localSeed = readLocalOutfitVariants();
  if (!supabaseClient) return localSeed;

  const collected: OutfitVariantRecord[] = [];
  const seenUrls = new Set<string>();
  const pushItem = (v: OutfitVariantRecord) => {
    const key = `${v.parentCharacterId}::${v.modelUrl}`;
    if (seenUrls.has(key)) return;
    seenUrls.add(key);
    collected.push(v);
  };

  try {
    const { data, error } = await supabaseClient
      .from('app_settings')
      .select('value')
      .eq('key', 'character_outfit_variants')
      .maybeSingle();

    if (!error && typeof data?.value === 'string' && data.value.trim()) {
      const parsed = JSON.parse(data.value);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (
            item &&
            typeof item.parentCharacterId === 'string' &&
            typeof item.modelUrl === 'string' &&
            isValidVrmUrl(item.modelUrl)
          ) {
            pushItem({
              id: String(item.id || `outfit_${Date.now()}`),
              parentCharacterId: item.parentCharacterId.trim(),
              name: String(item.name || 'زي مخصص').trim() || 'زي مخصص',
              modelUrl: item.modelUrl.trim(),
              tag: typeof item.tag === 'string' ? item.tag : 'زي 3D',
              createdAt: typeof item.createdAt === 'string' ? item.createdAt : undefined,
            });
          }
        }
      }
    }
  } catch {}

  // Also check optional `parent_character_id` column in `character_models` if present
  try {
    const { data: rows, error: rowsErr } = await supabaseClient
      .from('character_models')
      .select('id, name, tag, model_url, parent_character_id')
      .not('parent_character_id', 'is', null);

    if (!rowsErr && Array.isArray(rows)) {
      for (const row of rows) {
        if (
          row &&
          typeof row.parent_character_id === 'string' &&
          row.parent_character_id.trim() &&
          typeof row.model_url === 'string' &&
          isValidVrmUrl(row.model_url)
        ) {
          pushItem({
            id: String(row.id || `outfit_cm_${Date.now()}`),
            parentCharacterId: row.parent_character_id.trim(),
            name: String(row.name || 'زي مخصص').trim() || 'زي مخصص',
            modelUrl: row.model_url.trim(),
            tag: String(row.tag || 'زي 3D').trim() || 'زي 3D',
          });
        }
      }
    }
  } catch {}

  for (const loc of localSeed) {
    pushItem(loc);
  }

  writeLocalOutfitVariants(collected);
  return collected;
}

export async function saveCharacterOutfitVariant(
  supabaseClient: any,
  variant: OutfitVariantRecord,
  existingList: OutfitVariantRecord[]
): Promise<OutfitVariantRecord[]> {
  const nextList = [
    variant,
    ...existingList.filter(
      (v) =>
        !(
          v.parentCharacterId === variant.parentCharacterId &&
          v.modelUrl === variant.modelUrl
        )
    ),
  ];
  writeLocalOutfitVariants(nextList);

  if (supabaseClient) {
    try {
      await supabaseClient
        .from('app_settings')
        .upsert(
          {
            key: 'character_outfit_variants',
            value: JSON.stringify(nextList),
          },
          { onConflict: 'key' }
        );
    } catch {}
  }

  return nextList;
}
