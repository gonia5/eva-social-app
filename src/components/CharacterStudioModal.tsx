import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Box,
  Check,
  ChevronDown,
  ChevronUp,
  Crown,
  Eye,
  EyeOff,
  Loader2,
  Music,
  Palette,
  Plus,
  RotateCcw,
  Search,
  Shirt,
  Shuffle,
  Smile,
  Sparkles,
  Sun,
  Upload,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEva } from '../context/EvaContext';
import { getSupabaseClient, supabase as defaultSupabase } from '../lib/supabase';
import { isFounderAccount } from './FounderBadge';
import { BishoAnime3D } from './BishoAnime3D';
import {
  Accessory2DPreviewSvg,
  BishoAnime2D,
  EyelashStylePreviewSvg,
  EyeShapePreviewSvg,
  GlassesStylePreviewSvg,
  HairStylePreviewSvg,
  HeadShapePreviewSvg,
  LowerOutfitPreviewSvg,
  OutfitStylePreviewSvg,
  ShoesPreviewSvg,
} from './BishoAnime2D';
import {
  ACCESSORY_2D_OPTIONS,
  Accessory2DId,
  CameraFocusMode,
  CharacterConfig,
  DEFAULT_CHARACTER_CONFIG,
  ENABLE_3D_STUDIO,
  EXPRESSION_2D_OPTIONS,
  EXPRESSION_OPTIONS,
  EYEBROW_STYLE_2D_OPTIONS,
  EYELASH_STYLE_2D_OPTIONS,
  EYE_COLOR_SWATCHES,
  EYE_SHAPE_2D_OPTIONS,
  FULL_3D_OUTFIT_SHAPES,
  Full3DOutfitShape,
  GLASSES_STYLE_2D_OPTIONS,
  HAIR_COLOR_SWATCHES,
  HAIR_SHADE_SWATCHES,
  HAIR_STYLE_2D_OPTIONS,
  HEAD_SHAPE_2D_OPTIONS,
  LOWER_OUTFIT_2D_OPTIONS,
  NOSE_STYLE_2D_OPTIONS,
  OUTFIT_2D_ACCENT_SWATCHES,
  OUTFIT_2D_PRIMARY_SWATCHES,
  OUTFIT_COLOR_SWATCHES,
  OUTFIT_FINISH_OPTIONS,
  OUTFIT_PIECE_3D_OPTIONS,
  OUTFIT_PIECE_COLOR_SWATCHES,
  OUTFIT_PRESET_CARDS,
  OUTFIT_STYLE_2D_OPTIONS,
  OutfitPiece3DId,
  OutfitVariantRecord,
  SHOES_2D_OPTIONS,
  SKIN_TONE_2D_SWATCHES,
  SKIN_TONE_PRESETS,
  STUDIO_BACKDROPS,
  VrmModelPreset,
  createRandom2DCharacterConfig,
  fetchCharacterOutfitVariants,
  fetchVrmModelLibrary,
  getFallbackUrlsForModel,
  normalizeCharacterConfig,
  resolve2DSkinToneHex,
  saveCharacterOutfitVariant,
} from '../lib/characterStudio';
import {
  extractEmbeddedVrmThumbnailWebp,
  fetchVrmBuffer,
  hydrateVrmCachedSet,
  isVrmCached,
  prefetchVrmToCache,
  subscribeVrmCache,
} from '../utils/vrmCache';
import {
  buildInitialPureAnimeCatalog,
  fetchPureVroidAnimeCatalog,
} from '../utils/vroidPureCatalog';

export interface CharacterStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialCharacterUrl?: string | null;
  initialConfig?: Record<string, any> | null;
  onSaved: (characterUrl: string | null, config: CharacterConfig) => void;
}

type StudioTabId = 'model' | 'outfit' | 'hair' | 'eyes' | 'face' | 'lighting';
type OutfitSubTabId = 'styles' | 'pieces' | 'colors';
type OutfitPieceSelection = 'top' | 'bottom' | 'footwear_accessory';

const STUDIO_TABS_3D: { id: StudioTabId; label: string; icon: React.ReactNode }[] = [
  { id: 'model', label: 'المجسم', icon: <Box className="w-3.5 h-3.5" /> },
  { id: 'outfit', label: 'الأزياء', icon: <Shirt className="w-3.5 h-3.5" /> },
  { id: 'hair', label: 'الشعر', icon: <Sparkles className="w-3.5 h-3.5" /> },
  { id: 'eyes', label: 'العيون', icon: <Eye className="w-3.5 h-3.5" /> },
  { id: 'face', label: 'الملامح', icon: <Smile className="w-3.5 h-3.5" /> },
  { id: 'lighting', label: 'الإضاءة', icon: <Sun className="w-3.5 h-3.5" /> },
];

const STUDIO_TABS_2D: { id: StudioTabId; label: string; icon: React.ReactNode }[] = [
  { id: 'face', label: 'الوجه', icon: <Smile className="w-3.5 h-3.5" /> },
  { id: 'hair', label: 'الشعر', icon: <Sparkles className="w-3.5 h-3.5" /> },
  { id: 'eyes', label: 'العيون', icon: <Eye className="w-3.5 h-3.5" /> },
  { id: 'outfit', label: 'الأزياء', icon: <Shirt className="w-3.5 h-3.5" /> },
  { id: 'lighting', label: 'الإضاءة', icon: <Sun className="w-3.5 h-3.5" /> },
];

const STUDIO_TABS = ENABLE_3D_STUDIO ? STUDIO_TABS_3D : STUDIO_TABS_2D;

function getSilkyHairTileStyle(hex: string): React.CSSProperties {
  const isOriginal = hex === 'original';
  const baseGradient = isOriginal
    ? 'linear-gradient(135deg, #ECEEF5 0%, #C8CEDD 48%, #9AA3B5 100%)'
    : undefined;
  const strandOverlay =
    'repeating-linear-gradient(90deg, rgba(255,255,255,0.09) 0px, rgba(0,0,0,0.12) 2px, transparent 4px)';
  const specularSheen =
    'linear-gradient(180deg, rgba(0,0,0,0.22) 0%, rgba(255,255,255,0.26) 36%, rgba(255,255,255,0.06) 54%, rgba(0,0,0,0.30) 100%)';

  return {
    backgroundColor: isOriginal ? '#D6DBE8' : hex,
    backgroundImage: baseGradient
      ? `${specularSheen}, ${strandOverlay}, ${baseGradient}`
      : `${specularSheen}, ${strandOverlay}`,
  };
}

const AvatarThumbnailCard: React.FC<{
  model: VrmModelPreset;
  savedSnapshot?: string;
  isSelected: boolean;
  isCached: boolean;
  onSelect: () => void;
}> = ({ model, savedSnapshot, isSelected, isCached, onSelect }) => {
  const activeSrc = savedSnapshot || model.thumbnailUrl || '';
  const [imgLoaded, setImgLoaded] = useState(false);

  useEffect(() => {
    setImgLoaded(false);
  }, [model.id, activeSrc]);

  const theme = model.silhouetteTheme || {
    hairHex: '#9E8AC9',
    outfitHex: '#2B3147',
    glowCss:
      'radial-gradient(circle at 50% 30%, rgba(236,72,153,0.34), rgba(99,102,241,0.22) 70%, rgba(18,22,36,0.45))',
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect();
        }
      }}
      title={model.name}
      className={`group relative aspect-[3/4] w-full rounded-[3px] overflow-hidden text-right transition-all cursor-pointer backdrop-blur-md ${
        isSelected
          ? 'bg-white/28 border-[1.5px] border-[#D47A6A] shadow-[0_0_12px_rgba(212,122,106,0.45)]'
          : 'bg-white/18 hover:bg-white/25 border border-white/45 border-b-2 border-b-white/85 shadow-sm'
      }`}
    >
      {/* Refined Color-Matched Pearl-Glass Anime Silhouette (before portrait capture/extraction) */}
      <div
        className="absolute inset-0 transition-opacity duration-300"
        style={{ backgroundImage: theme.glowCss }}
      >
        <svg
          viewBox="0 0 120 160"
          className="w-full h-full block opacity-90"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`silHair_${model.id}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={theme.hairHex} stopOpacity="0.96" />
              <stop offset="100%" stopColor={theme.hairHex} stopOpacity="0.65" />
            </linearGradient>
            <linearGradient id={`silOutfit_${model.id}`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={theme.outfitHex} stopOpacity="0.95" />
              <stop offset="100%" stopColor={theme.outfitHex} stopOpacity="0.82" />
            </linearGradient>
          </defs>
          {/* Soft Pearl Halo Behind Head */}
          <circle cx="60" cy="54" r="34" fill="#FFFFFF" fillOpacity="0.14" />
          {/* Back Anime Hair Silhouette */}
          <path
            d="M 29 60 C 27 32, 42 18, 60 18 C 78 18, 93 32, 91 60 C 93 84, 88 106, 82 116 L 38 116 C 32 106, 27 84, 29 60 Z"
            fill={`url(#silHair_${model.id})`}
          />
          {/* Graceful Shoulders & Outfit Collar */}
          <path
            d="M 16 160 C 18 124, 34 112, 49 109 L 52 96 L 68 96 L 71 109 C 86 112, 102 124, 104 160 Z"
            fill={`url(#silOutfit_${model.id})`}
          />
          {/* Neck & Soft Anime Face Oval */}
          <path
            d="M 54 88 L 54 106 C 57 110, 63 110, 66 106 L 66 88 Z"
            fill="#F3D8CC"
            fillOpacity="0.9"
          />
          <path
            d="M 42 54 C 42 39, 78 39, 78 54 C 78 72, 71 89, 60 91 C 49 89, 42 72, 42 54 Z"
            fill="#F9E4DA"
            fillOpacity="0.92"
          />
          {/* Front Swept Anime Bangs & Side Locks */}
          <path
            d="M 36 52 C 37 28, 49 21, 60 21 C 71 21, 83 28, 84 52 C 80 42, 74 37, 67 45 C 63 39, 57 39, 53 46 C 46 37, 40 42, 36 52 Z"
            fill={theme.hairHex}
            fillOpacity="0.96"
          />
          <path
            d="M 36 48 C 33 66, 35 88, 42 104 C 44 88, 43 68, 44 52 Z"
            fill={theme.hairHex}
            fillOpacity="0.9"
          />
          <path
            d="M 84 48 C 87 66, 85 88, 78 104 C 76 88, 77 68, 76 52 Z"
            fill={theme.hairHex}
            fillOpacity="0.9"
          />
          {/* Subtle Pearl Glass Rim Highlight */}
          <path
            d="M 41 31 Q 60 22 79 31"
            fill="none"
            stroke="#FFFFFF"
            strokeOpacity="0.45"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      </div>

      {/* Real Portrait Snapshot (Extracted from VRM or Live 3D WebP Capture) */}
      {activeSrc && (
        <img
          src={activeSrc}
          alt={model.name}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => setImgLoaded(true)}
          onError={() => setImgLoaded(false)}
          className={`relative z-[1] w-full h-full object-cover object-top transition-opacity duration-300 ${
            imgLoaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}

      {/* Subtle Cached Bolt Badge (⚡) */}
      {isCached && (
        <span
          title="جاهز للتبديل الفوري"
          className="pointer-events-none absolute top-1 left-1 z-[2] px-1 py-0.5 rounded-[2px] bg-black/45 backdrop-blur-sm text-[9px] leading-none text-amber-200 border border-white/20"
        >
          ⚡
        </span>
      )}

      {/* Subtle Bottom Name Overlay */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[2] px-1.5 pt-4 pb-1 bg-gradient-to-t from-black/80 via-black/40 to-transparent">
        <div className="text-[9.5px] font-extrabold text-white truncate leading-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
          {model.name}
        </div>
        <div className="text-[8px] text-white/80 truncate leading-tight">
          {model.tag}
        </div>
      </div>
    </div>
  );
};

const OutfitShapeSilhouetteSvg: React.FC<{
  kind: Full3DOutfitShape['styleKind'];
  accentHex: string;
  secondaryHex: string;
  uid: string;
}> = ({ kind, accentHex, secondaryHex, uid }) => (
  <svg
    viewBox="0 0 120 150"
    className="w-full h-full block opacity-95"
    preserveAspectRatio="xMidYMid slice"
    aria-hidden="true"
  >
    <defs>
      <radialGradient id={`oshBg_${uid}`} cx="50%" cy="32%" r="72%">
        <stop offset="0%" stopColor={accentHex} stopOpacity="0.48" />
        <stop offset="100%" stopColor={secondaryHex} stopOpacity="0.72" />
      </radialGradient>
    </defs>
    <rect width="120" height="150" fill={`url(#oshBg_${uid})`} />
    {/* Minimal Pearl-Glass Garment Silhouette by Outfit Type */}
    {kind === 'royal' ? (
      <path
        d="M 42 30 L 49 26 L 60 32 L 71 26 L 78 30 L 75 58 L 96 132 L 24 132 L 45 58 Z"
        fill={accentHex}
        fillOpacity="0.88"
        stroke="#FFFFFF"
        strokeOpacity="0.55"
        strokeWidth="1.4"
      />
    ) : kind === 'formal' ? (
      <g>
        <path
          d="M 35 34 L 48 26 L 60 38 L 72 26 L 85 34 L 88 86 L 76 86 L 75 130 L 63 130 L 60 88 L 57 130 L 45 130 L 44 86 L 32 86 Z"
          fill={secondaryHex}
          fillOpacity="0.9"
          stroke="#FFFFFF"
          strokeOpacity="0.55"
          strokeWidth="1.3"
        />
        <path d="M 56 32 L 64 32 L 62 56 L 60 60 L 58 56 Z" fill={accentHex} />
      </g>
    ) : kind === 'japanese' ? (
      <g>
        <path
          d="M 30 34 L 48 27 L 60 40 L 72 27 L 90 34 L 86 68 L 74 68 L 84 128 L 36 128 L 46 68 L 34 68 Z"
          fill={accentHex}
          fillOpacity="0.86"
          stroke="#FFFFFF"
          strokeOpacity="0.55"
          strokeWidth="1.3"
        />
        <rect x="44" y="62" width="32" height="10" rx="2" fill={secondaryHex} stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="1" />
      </g>
    ) : kind === 'school' ? (
      <g>
        <path
          d="M 36 32 L 49 27 L 60 39 L 71 27 L 84 32 L 80 68 L 40 68 Z"
          fill="#F4F5F9"
          fillOpacity="0.92"
          stroke="#FFFFFF"
          strokeOpacity="0.65"
          strokeWidth="1.2"
        />
        <path d="M 41 68 L 79 68 L 88 112 L 32 112 Z" fill={secondaryHex} fillOpacity="0.92" stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="1.2" />
        <path d="M 52 40 L 68 40 L 60 51 Z" fill={accentHex} />
      </g>
    ) : (
      <g>
        <path
          d="M 34 32 L 48 26 L 60 36 L 72 26 L 86 32 L 84 72 L 36 72 Z"
          fill={accentHex}
          fillOpacity="0.88"
          stroke="#FFFFFF"
          strokeOpacity="0.55"
          strokeWidth="1.3"
        />
        <path
          d="M 40 72 L 80 72 L 86 116 L 34 116 Z"
          fill={secondaryHex}
          fillOpacity="0.9"
          stroke="#FFFFFF"
          strokeOpacity="0.45"
          strokeWidth="1.2"
        />
      </g>
    )}
  </svg>
);

const OutfitShapeThumbnailCard: React.FC<{
  label: string;
  tag: string;
  thumbSrc?: string;
  styleKind: Full3DOutfitShape['styleKind'];
  accentHex: string;
  secondaryHex: string;
  uid: string;
  isSelected: boolean;
  isCached: boolean;
  onSelect: () => void;
}> = ({
  label,
  tag,
  thumbSrc,
  styleKind,
  accentHex,
  secondaryHex,
  uid,
  isSelected,
  isCached,
  onSelect,
}) => {
  const [imgLoaded, setImgLoaded] = useState(false);

  useEffect(() => {
    setImgLoaded(false);
  }, [uid, thumbSrc]);

  return (
    <button
      type="button"
      onClick={onSelect}
      title={label}
      className={`group relative aspect-[3/4] w-full rounded-[3px] overflow-hidden text-right transition-all cursor-pointer backdrop-blur-md ${
        isSelected
          ? 'bg-white/28 border-[1.5px] border-[#D47A6A] shadow-[0_0_12px_rgba(212,122,106,0.45)]'
          : 'bg-white/18 hover:bg-white/25 border border-white/45 border-b-2 border-b-white/85 shadow-sm'
      }`}
    >
      <div className="absolute inset-0">
        <OutfitShapeSilhouetteSvg
          kind={styleKind}
          accentHex={accentHex}
          secondaryHex={secondaryHex}
          uid={uid}
        />
      </div>

      {thumbSrc && (
        <img
          src={thumbSrc}
          alt={label}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => setImgLoaded(true)}
          onError={() => setImgLoaded(false)}
          className={`relative z-[1] w-full h-full object-cover object-top transition-opacity duration-300 ${
            imgLoaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}

      {isCached && (
        <span
          title="جاهز للتبديل الفوري"
          className="pointer-events-none absolute top-1 left-1 z-[2] px-1 py-0.5 rounded-[2px] bg-black/45 backdrop-blur-sm text-[9px] leading-none text-amber-200 border border-white/20"
        >
          ⚡
        </span>
      )}

      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[2] px-1.5 pt-4 pb-1 bg-gradient-to-t from-black/85 via-black/45 to-transparent">
        <div className="text-[9px] font-extrabold text-white leading-tight line-clamp-2 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
          {label}
        </div>
        <div className="text-[7.5px] text-white/80 truncate leading-tight mt-0.5">
          {tag}
        </div>
      </div>
    </button>
  );
};

const OutfitPieceSvgIcon: React.FC<{ id: OutfitPiece3DId; colorHex: string }> = ({
  id,
  colorHex,
}) => (
  <svg
    viewBox="0 0 36 36"
    className="w-6 h-6 shrink-0"
    aria-hidden="true"
  >
    {id === 'cape' && (
      <path
        d="M 11 7 Q 18 10 25 7 L 30 29 Q 18 32 6 29 Z"
        fill={colorHex}
        stroke="#FFFFFF"
        strokeOpacity="0.85"
        strokeWidth="1.4"
      />
    )}
    {id === 'overskirt' && (
      <g>
        <rect x="12" y="7" width="12" height="3.5" rx="1" fill={colorHex} stroke="#FFFFFF" strokeOpacity="0.85" strokeWidth="1.1" />
        <path
          d="M 12 10.5 L 24 10.5 L 30 29 Q 18 31 6 29 Z"
          fill={colorHex}
          stroke="#FFFFFF"
          strokeOpacity="0.85"
          strokeWidth="1.3"
        />
      </g>
    )}
    {id === 'scarf' && (
      <g>
        <ellipse cx="18" cy="11" rx="8.5" ry="4" fill={colorHex} stroke="#FFFFFF" strokeOpacity="0.85" strokeWidth="1.3" />
        <path d="M 13 13 L 18 13 L 17 29 L 12 29 Z" fill={colorHex} stroke="#FFFFFF" strokeOpacity="0.85" strokeWidth="1.2" />
        <path d="M 19 13 L 24 13 L 23 25 L 18 25 Z" fill={colorHex} stroke="#FFFFFF" strokeOpacity="0.85" strokeWidth="1.2" />
      </g>
    )}
    {id === 'waistRibbon' && (
      <g>
        <rect x="6" y="13" width="24" height="4" rx="1.5" fill={colorHex} stroke="#FFFFFF" strokeOpacity="0.85" strokeWidth="1.1" />
        <path d="M 18 15 L 11 10 L 11 20 Z M 18 15 L 25 10 L 25 20 Z" fill={colorHex} stroke="#FFFFFF" strokeOpacity="0.9" strokeWidth="1.2" />
        <path d="M 17 16 L 13 28 L 16 26 M 19 16 L 23 28 L 20 26" stroke="#FFFFFF" strokeWidth="1.4" fill="none" />
      </g>
    )}
    {id === 'beret' && (
      <g>
        <path d="M 17 9 L 19 11" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
        <path
          d="M 7 21 Q 6 12 18 11 Q 30 12 29 21 Q 18 25 7 21 Z"
          fill={colorHex}
          stroke="#FFFFFF"
          strokeOpacity="0.85"
          strokeWidth="1.4"
        />
      </g>
    )}
    {id === 'glasses' && (
      <g fill="none" stroke="#FFFFFF" strokeWidth="1.6">
        <circle cx="12" cy="18" r="5" fill={colorHex} fillOpacity="0.28" />
        <circle cx="24" cy="18" r="5" fill={colorHex} fillOpacity="0.28" />
        <path d="M 17 18 Q 18 16.5 19 18" />
      </g>
    )}
  </svg>
);

const RealisticEyeStripSvg: React.FC<{ hex: string; uid: string }> = ({ hex, uid }) => {
  const isOriginal = hex === 'original';
  const irisOuter = isOriginal ? '#3F4B6E' : hex;
  const irisMid = isOriginal ? '#7C8BAE' : hex;
  const irisInner = isOriginal ? '#DCE3F5' : '#FFFFFF';
  const skinGradId = `eyeSkin_${uid}`;
  const scleraGradId = `eyeSclera_${uid}`;
  const irisGradId = `eyeIris_${uid}`;
  const clipId = `eyeOpen_${uid}`;

  return (
    <svg
      viewBox="0 0 230 100"
      className="w-full h-full block"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={skinGradId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#D6A993" />
          <stop offset="45%" stopColor="#EAC6B4" />
          <stop offset="100%" stopColor="#CF9F89" />
        </linearGradient>
        <radialGradient id={scleraGradId} cx="50%" cy="46%" r="58%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="68%" stopColor="#F1F2F7" />
          <stop offset="100%" stopColor="#C9CEDB" />
        </radialGradient>
        <radialGradient id={irisGradId} cx="50%" cy="48%" r="50%">
          <stop offset="0%" stopColor="#0E1017" />
          <stop offset="28%" stopColor={irisInner} stopOpacity="0.9" />
          <stop offset="56%" stopColor={irisMid} />
          <stop offset="86%" stopColor={irisOuter} />
          <stop offset="100%" stopColor="#12141E" />
        </radialGradient>
        <clipPath id={clipId}>
          <path d="M 24 54 Q 115 18 206 54 Q 115 86 24 54 Z" />
        </clipPath>
      </defs>

      {/* Warm Soft Skin Backdrop */}
      <rect width="230" height="100" fill={`url(#${skinGradId})`} />

      {/* Subtle Upper Eyelid Crease */}
      <path
        d="M 28 32 Q 115 11 200 35"
        fill="none"
        stroke="#8C5947"
        strokeOpacity="0.45"
        strokeWidth="1.6"
        strokeLinecap="round"
      />

      {/* Sclera & Iris Clipped Inside Eye Opening */}
      <g clipPath={`url(#${clipId})`}>
        <rect x="20" y="18" width="190" height="72" fill={`url(#${scleraGradId})`} />

        {/* Soft Upper Eyelid Shadow Over Sclera */}
        <path
          d="M 22 46 Q 115 18 208 46 L 208 18 L 22 18 Z"
          fill="#2D222B"
          fillOpacity="0.16"
        />

        {/* Detailed Iris */}
        <circle cx="115" cy="52" r="24.5" fill={`url(#${irisGradId})`} />

        {/* Subtle Radial Iris Fibers */}
        <circle
          cx="115"
          cy="52"
          r="19.5"
          fill="none"
          stroke="#FFFFFF"
          strokeOpacity="0.22"
          strokeWidth="2.5"
          strokeDasharray="1.5 3.5"
        />

        {/* Dark Limbal Ring */}
        <circle
          cx="115"
          cy="52"
          r="24"
          fill="none"
          stroke="#10131C"
          strokeOpacity="0.72"
          strokeWidth="2"
        />

        {/* Deep Pupil */}
        <circle cx="115" cy="52" r="9.5" fill="#090B10" />

        {/* Crisp Dual White Catchlights */}
        <ellipse
          cx="106"
          cy="43"
          rx="4.4"
          ry="3.2"
          transform="rotate(-18 106 43)"
          fill="#FFFFFF"
          fillOpacity="0.95"
        />
        <circle cx="123" cy="58" r="2" fill="#FFFFFF" fillOpacity="0.82" />
      </g>

      {/* Curved Upper Lash Line */}
      <path
        d="M 22 54 Q 115 17 208 54"
        fill="none"
        stroke="#1C1519"
        strokeWidth="3.4"
        strokeLinecap="round"
      />
      {/* Delicate Lower Lash Rim */}
      <path
        d="M 27 55 Q 115 85 203 55"
        fill="none"
        stroke="#6B4439"
        strokeOpacity="0.45"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  );
};

export const CharacterStudioModal: React.FC<CharacterStudioModalProps> = ({
  isOpen,
  onClose,
  initialCharacterUrl,
  initialConfig,
  onSaved,
}) => {
  const { currentUser, supabaseConfig, showToast } = useEva();
  const isFounder = useMemo(() => isFounderAccount(currentUser), [currentUser]);

  const [draft, setDraft] = useState<CharacterConfig>(() => {
    const normalized = normalizeCharacterConfig(initialConfig, initialCharacterUrl);
    return normalized || { ...DEFAULT_CHARACTER_CONFIG };
  });
  const [activeTab, setActiveTab] = useState<StudioTabId>(
    ENABLE_3D_STUDIO ? 'model' : 'face'
  );
  const [hairSubTab, setHairSubTab] = useState<'styles' | 'colors'>('styles');
  const [outfit2DSubTab, setOutfit2DSubTab] = useState<'clothes' | 'accessories'>(
    'clothes'
  );
  const [isZoomed2D, setIsZoomed2D] = useState(false);
  const [isHudHidden, setIsHudHidden] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // 30-Character Pure Japanese VRoid Anime Catalog + Founder Custom VRM Models
  const ANIME_THUMBS_STORAGE_KEY = 'bisho_anime30_thumbs_v1';
  const [pureAnimeCatalog, setPureAnimeCatalog] = useState<VrmModelPreset[]>(() =>
    buildInitialPureAnimeCatalog()
  );
  const [customModels, setCustomModels] = useState<VrmModelPreset[]>([]);
  const [animeThumbs, setAnimeThumbs] = useState<Record<string, string>>(() => {
    try {
      localStorage.removeItem('bisho_builtin_thumbs_v1');
      const raw = localStorage.getItem(ANIME_THUMBS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  });
  const animeThumbsRef = useRef(animeThumbs);
  animeThumbsRef.current = animeThumbs;

  const savePortraitSnapshot = (modelId: string, dataUrl: string) => {
    if (!modelId || !dataUrl || !dataUrl.startsWith('data:image/')) return;
    setAnimeThumbs((prev) => {
      if (prev[modelId] === dataUrl) {
        return prev;
      }
      const next = { ...prev, [modelId]: dataUrl };
      try {
        localStorage.setItem(ANIME_THUMBS_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const [modelSearchQuery, setModelSearchQuery] = useState('');
  const [isLoadingLibrary, setIsLoadingLibrary] = useState(false);
  const [loadedModelUrl, setLoadedModelUrl] = useState<string | null>(null);
  const [, setCacheVersion] = useState(0);

  const models = useMemo(() => {
    const seenIds = new Set<string>();
    const merged: VrmModelPreset[] = [];
    for (const item of [...pureAnimeCatalog, ...customModels]) {
      if (seenIds.has(item.id)) continue;
      seenIds.add(item.id);
      merged.push(item);
    }
    return merged;
  }, [pureAnimeCatalog, customModels]);

  const filteredModels = useMemo(() => {
    const q = modelSearchQuery.trim().toLowerCase();
    if (!q) return models;
    return models.filter(
      (m) =>
        m.name.toLowerCase().includes(q) || m.tag.toLowerCase().includes(q)
    );
  }, [models, modelSearchQuery]);

  // Wardrobe state: 3 sub-tabs (أزياء 3D, قطع 3D, الألوان) + per-character VRM outfit variants
  const [outfitSubTab, setOutfitSubTab] = useState<OutfitSubTabId>('styles');
  const [outfitVariants, setOutfitVariants] = useState<OutfitVariantRecord[]>([]);
  const [selectedOutfitPiece, setSelectedOutfitPiece] =
    useState<OutfitPieceSelection>('top');
  const [isPieceCustomizerOpen, setIsPieceCustomizerOpen] = useState(true);

  // Founder-only VRM upload sheet (new character)
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [uploadName, setUploadName] = useState('');
  const [uploadTag, setUploadTag] = useState('حصري');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [isUploadingVrm, setIsUploadingVrm] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Founder-only VRM Outfit Variant upload sheet (per active character)
  const [isOutfitUploadOpen, setIsOutfitUploadOpen] = useState(false);
  const [outfitUploadName, setOutfitUploadName] = useState('');
  const [outfitUploadTag, setOutfitUploadTag] = useState('زي 3D');
  const [outfitUploadFile, setOutfitUploadFile] = useState<File | null>(null);
  const [isUploadingOutfitVrm, setIsUploadingOutfitVrm] = useState(false);
  const outfitFileInputRef = useRef<HTMLInputElement | null>(null);

  // Ambient Studio BGM (MP3/MP4 via hidden <video playsInline>)
  const STUDIO_BGM_STORAGE_KEY = 'bisho_studio_bgm_url';
  const STUDIO_BGM_MUTED_KEY = 'bisho_studio_bgm_muted';
  const BGM_TARGET_VOLUME = 0.38;
  const BGM_FADE_MS = 900;

  const [bgmUrl, setBgmUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(STUDIO_BGM_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [isBgmMuted, setIsBgmMuted] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STUDIO_BGM_MUTED_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [isUploadingBgm, setIsUploadingBgm] = useState(false);

  const modalContainerRef = useRef<HTMLDivElement | null>(null);
  const bgmRef = useRef<HTMLVideoElement | null>(null);
  const bgmFileInputRef = useRef<HTMLInputElement | null>(null);
  const bgmFadeRafRef = useRef<number | null>(null);
  const isBgmMutedRef = useRef(isBgmMuted);
  isBgmMutedRef.current = isBgmMuted;

  const cancelBgmFade = () => {
    if (bgmFadeRafRef.current !== null) {
      window.cancelAnimationFrame(bgmFadeRafRef.current);
      bgmFadeRafRef.current = null;
    }
  };

  const stopAndResetBgm = () => {
    cancelBgmFade();
    const el = bgmRef.current;
    if (!el) return;
    try {
      el.pause();
      el.currentTime = 0;
      el.volume = 0;
    } catch {}
  };

  const startFadeInBgm = (el: HTMLVideoElement) => {
    cancelBgmFade();
    try {
      el.muted = false;
      el.volume = 0;
    } catch {}
    const startedAt = performance.now();
    const step = (now: number) => {
      if (!bgmRef.current || isBgmMutedRef.current) {
        bgmFadeRafRef.current = null;
        return;
      }
      const progress = Math.min(1, (now - startedAt) / BGM_FADE_MS);
      try {
        el.volume = Math.min(BGM_TARGET_VOLUME, progress * BGM_TARGET_VOLUME);
      } catch {}
      if (progress < 1) {
        bgmFadeRafRef.current = window.requestAnimationFrame(step);
      } else {
        bgmFadeRafRef.current = null;
      }
    };
    bgmFadeRafRef.current = window.requestAnimationFrame(step);
  };

  // Sync draft & refresh BGM URL silently from Supabase `app_settings`
  useEffect(() => {
    if (!isOpen) return;
    const normalized = normalizeCharacterConfig(initialConfig, initialCharacterUrl);
    setDraft(normalized || { ...DEFAULT_CHARACTER_CONFIG });
    setActiveTab(ENABLE_3D_STUDIO ? 'model' : 'face');
    setHairSubTab('styles');
    setOutfit2DSubTab('clothes');
    setIsZoomed2D(false);
    setOutfitSubTab('styles');
    setModelSearchQuery('');
    setIsHudHidden(false);
    setIsSaving(false);
    setIsUploadOpen(false);
    setIsOutfitUploadOpen(false);
    setLoadedModelUrl(null);

    // Seed immediately from localStorage cache for zero-delay playback
    try {
      const cachedUrl = localStorage.getItem(STUDIO_BGM_STORAGE_KEY) || '';
      if (cachedUrl) setBgmUrl(cachedUrl);
    } catch {}

    let cancelled = false;
    const client = getSupabaseClient(supabaseConfig) || defaultSupabase;
    if (client) {
      void (async () => {
        try {
          const { data, error } = await client
            .from('app_settings')
            .select('value')
            .eq('key', 'studio_bgm_url')
            .maybeSingle();

          if (cancelled || error) return;
          const remoteUrl =
            typeof data?.value === 'string' ? data.value.trim() : '';
          if (remoteUrl) {
            try {
              localStorage.setItem(STUDIO_BGM_STORAGE_KEY, remoteUrl);
            } catch {}
            setBgmUrl(remoteUrl);
          } else {
            try {
              localStorage.removeItem(STUDIO_BGM_STORAGE_KEY);
            } catch {}
            setBgmUrl('');
          }
        } catch {}
      })();
    }

    return () => {
      cancelled = true;
    };
  }, [isOpen, initialConfig, initialCharacterUrl, supabaseConfig]);

  // Universal Mobile Autoplay + Smooth Fade-In + Clean Stop on Close
  useEffect(() => {
    if (!isOpen || !bgmUrl) {
      stopAndResetBgm();
      return;
    }

    const el = bgmRef.current;
    if (!el) return;

    let tapCleanup: (() => void) | null = null;
    let cancelled = false;

    const attachFirstTapResume = () => {
      const target = modalContainerRef.current || document;
      const onFirstTap = () => {
        tapCleanup = null;
        if (cancelled || isBgmMutedRef.current || !bgmRef.current) return;
        const vid = bgmRef.current;
        try {
          vid.muted = false;
          vid.volume = 0;
          const p = vid.play();
          if (p && typeof p.then === 'function') {
            p.then(() => {
              if (!cancelled && !isBgmMutedRef.current) {
                startFadeInBgm(vid);
              }
            }).catch(() => {});
          } else {
            startFadeInBgm(vid);
          }
        } catch {}
      };
      target.addEventListener('pointerdown', onFirstTap, { once: true });
      tapCleanup = () => target.removeEventListener('pointerdown', onFirstTap);
    };

    if (isBgmMuted) {
      cancelBgmFade();
      try {
        el.muted = true;
        el.volume = 0;
        el.pause();
      } catch {}
    } else {
      try {
        el.muted = false;
        el.volume = 0;
        const playPromise = el.play();
        if (playPromise && typeof playPromise.then === 'function') {
          playPromise
            .then(() => {
              if (!cancelled && !isBgmMutedRef.current) {
                startFadeInBgm(el);
              }
            })
            .catch(() => {
              if (!cancelled && !isBgmMutedRef.current) {
                attachFirstTapResume();
              }
            });
        } else {
          startFadeInBgm(el);
        }
      } catch {
        attachFirstTapResume();
      }
    }

    return () => {
      cancelled = true;
      if (tapCleanup) {
        tapCleanup();
        tapCleanup = null;
      }
      stopAndResetBgm();
    };
  }, [isOpen, bgmUrl, isBgmMuted]);

  const handleToggleBgmMute = () => {
    const nextMuted = !isBgmMuted;
    setIsBgmMuted(nextMuted);
    isBgmMutedRef.current = nextMuted;
    try {
      localStorage.setItem(STUDIO_BGM_MUTED_KEY, String(nextMuted));
    } catch {}

    const el = bgmRef.current;
    if (!el) return;
    if (nextMuted) {
      cancelBgmFade();
      try {
        el.muted = true;
        el.volume = 0;
        el.pause();
      } catch {}
    } else if (bgmUrl) {
      try {
        el.muted = false;
        el.volume = 0;
        const p = el.play();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            if (!isBgmMutedRef.current) startFadeInBgm(el);
          }).catch(() => {});
        } else {
          startFadeInBgm(el);
        }
      } catch {}
    }
  };

  // Subscribe to VRM cache updates & hydrate persisted cache flags for ⚡ badge (3D Studio only)
  useEffect(() => {
    if (!ENABLE_3D_STUDIO) return;
    const unsubscribe = subscribeVrmCache(() => {
      setCacheVersion((v) => v + 1);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!ENABLE_3D_STUDIO || !isOpen) return;
    void hydrateVrmCachedSet([
      ...models.map((m) => m.modelUrl),
      ...FULL_3D_OUTFIT_SHAPES.map((s) => s.modelUrl),
      ...outfitVariants.map((v) => v.modelUrl),
    ]);
  }, [isOpen, models, outfitVariants]);

  const activeOutfitVariants = useMemo(() => {
    const forModel = outfitVariants.filter(
      (v) => v.parentCharacterId === draft.modelId
    );
    const others = outfitVariants.filter(
      (v) => v.parentCharacterId !== draft.modelId
    );
    return [...forModel, ...others];
  }, [outfitVariants, draft.modelId]);

  const effectiveDraftModelUrl =
    (draft.outfitVariantUrl || '').trim() || draft.modelUrl;

  const isActiveModelRendered =
    isOpen && loadedModelUrl === effectiveDraftModelUrl;
  const activeModelRef = useRef({
    modelId: draft.modelId,
    modelUrl: draft.modelUrl,
    outfitVariantUrl: draft.outfitVariantUrl,
    effectiveUrl: effectiveDraftModelUrl,
  });
  activeModelRef.current = {
    modelId: draft.modelId,
    modelUrl: draft.modelUrl,
    outfitVariantUrl: draft.outfitVariantUrl,
    effectiveUrl: effectiveDraftModelUrl,
  };
  const lastWorkingModelRef = useRef<{
    modelId: string;
    modelUrl: string;
    outfitVariantUrl: string;
  }>({
    modelId: draft.modelId,
    modelUrl: draft.modelUrl,
    outfitVariantUrl: draft.outfitVariantUrl,
  });

  // Sequential background prefetch of all official base VRoid models + embedded portrait extraction
  useEffect(() => {
    if (!ENABLE_3D_STUDIO || !isOpen || !isActiveModelRendered) return;

    const controller = new AbortController();
    let cancelled = false;

    const timer = window.setTimeout(() => {
      void (async () => {
        const baseCandidates: { id: string; modelUrl: string }[] = [];
        const seenUrls = new Set<string>();
        for (const item of pureAnimeCatalog) {
          if (item.source !== 'builtin') continue;
          if (seenUrls.has(item.modelUrl)) continue;
          seenUrls.add(item.modelUrl);
          baseCandidates.push({ id: item.id, modelUrl: item.modelUrl });
        }
        for (const shape of FULL_3D_OUTFIT_SHAPES) {
          if (seenUrls.has(shape.modelUrl)) continue;
          seenUrls.add(shape.modelUrl);
          baseCandidates.push({ id: shape.thumbModelId, modelUrl: shape.modelUrl });
        }

        const remaining = baseCandidates.filter(
          (m) =>
            m.modelUrl !== draft.modelUrl &&
            (!isVrmCached(m.modelUrl) || !animeThumbsRef.current[m.id])
        );

        for (const preset of remaining) {
          if (cancelled || controller.signal.aborted) break;
          const fallbackUrls = getFallbackUrlsForModel(preset.id, preset.modelUrl);
          let buffer = await prefetchVrmToCache(
            preset.modelUrl,
            fallbackUrls,
            controller.signal
          );
          if (
            !buffer &&
            !cancelled &&
            !controller.signal.aborted &&
            !animeThumbsRef.current[preset.id] &&
            isVrmCached(preset.modelUrl)
          ) {
            try {
              buffer = await fetchVrmBuffer(
                preset.modelUrl,
                fallbackUrls,
                undefined,
                controller.signal
              );
            } catch {}
          }
          if (
            buffer &&
            !cancelled &&
            !controller.signal.aborted &&
            !animeThumbsRef.current[preset.id]
          ) {
            const thumbDataUrl = await extractEmbeddedVrmThumbnailWebp(buffer);
            if (thumbDataUrl && !cancelled) {
              savePortraitSnapshot(preset.id, thumbDataUrl);
            }
          }
        }
      })();
    }, 1500);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [isOpen, isActiveModelRendered, draft.modelUrl, pureAnimeCatalog]);

  // Auto-discover female VRoid anime models + load Founder-uploaded custom models & outfit variants (3D Studio only)
  useEffect(() => {
    if (!ENABLE_3D_STUDIO || !isOpen) return;
    let cancelled = false;
    const client = getSupabaseClient(supabaseConfig) || defaultSupabase;
    setIsLoadingLibrary(true);

    void Promise.all([
      fetchPureVroidAnimeCatalog(),
      fetchVrmModelLibrary(client),
      fetchCharacterOutfitVariants(client),
    ]).then(([pure30List, libList, variantsList]) => {
      if (cancelled) return;
      if (pure30List.length > 0) {
        setPureAnimeCatalog(pure30List);
      }
      const extras = libList.filter((m) => m.source === 'custom' || m.isCustom);
      setCustomModels(extras);
      setOutfitVariants(variantsList);
      setIsLoadingLibrary(false);
    });

    return () => {
      cancelled = true;
    };
  }, [isOpen, supabaseConfig]);

  // Lock body scroll while full-screen portal is open
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  const cameraFocus: CameraFocusMode = useMemo(() => {
    if (!ENABLE_3D_STUDIO) {
      if (isZoomed2D) return 'face';
      if (activeTab === 'hair') return 'hair';
      if (activeTab === 'eyes' || activeTab === 'face') return 'face';
      return 'full';
    }
    if (activeTab === 'hair') return 'hair';
    if (activeTab === 'eyes' || activeTab === 'face') return 'face';
    return 'full';
  }, [activeTab, isZoomed2D]);

  const handleSaveToProfile = async () => {
    if (isSaving) return;
    setIsSaving(true);

    const finalConfig: CharacterConfig = {
      ...draft,
      engine: ENABLE_3D_STUDIO ? 'vrm' : '2d',
      title: draft.title.trim().slice(0, 32),
      updatedAt: new Date().toISOString(),
    };
    const effectiveSaveUrl = ENABLE_3D_STUDIO
      ? (finalConfig.outfitVariantUrl || '').trim() || finalConfig.modelUrl
      : 'bisho://2d-anime';

    try {
      const client = getSupabaseClient(supabaseConfig) || defaultSupabase;
      const uid = String(currentUser?.id || '').trim();

      if (client && uid) {
        const { error } = await client
          .from('profiles')
          .update({
            character_url: effectiveSaveUrl,
            character_config: finalConfig,
          })
          .eq('id', uid);

        if (error) {
          console.error('[CharacterStudioModal] Supabase save error:', error);
          showToast('تعذر حفظ الشخصية في قاعدة البيانات حالياً', undefined, 'error');
          setIsSaving(false);
          return;
        }
      }

      onSaved(effectiveSaveUrl, finalConfig);
      showToast(
        ENABLE_3D_STUDIO
          ? 'تم حفظ شخصيتك 3D في البروفايل بنجاح ✨'
          : 'تم حفظ شخصيتك في البروفايل بنجاح ✨',
        undefined,
        'success'
      );
      onClose();
    } catch (err) {
      console.error('[CharacterStudioModal] Unexpected save error:', err);
      showToast('حدث خطأ أثناء حفظ الشخصية', undefined, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleFounderUploadVrm = async () => {
    if (!isFounder || isUploadingVrm) return;
    const cleanName = uploadName.trim();
    if (!uploadFile) {
      showToast('يرجى اختيار ملف مجسم بصيغة .vrm أولاً', undefined, 'error');
      return;
    }
    if (!cleanName) {
      showToast('يرجى إدخال اسم المجسم', undefined, 'error');
      return;
    }

    const client = getSupabaseClient(supabaseConfig) || defaultSupabase;
    if (!client) {
      showToast('اتصال قاعدة البيانات غير متوفر حالياً', undefined, 'error');
      return;
    }

    setIsUploadingVrm(true);
    try {
      const safeFileBase = uploadFile.name
        .replace(/\.vrm$/i, '')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 36);
      const storagePath = `characters-3d/${Date.now()}_${safeFileBase || 'model'}.vrm`;
      const bucketsToTry = ['characters-3d', 'avatars', 'stories', 'stickers'];

      let uploadedPublicUrl: string | null = null;
      let lastUploadErr: any = null;

      for (const bucket of bucketsToTry) {
        const { error: upErr } = await client.storage
          .from(bucket)
          .upload(storagePath, uploadFile, {
            contentType: 'application/octet-stream',
            upsert: true,
          });

        if (!upErr) {
          const { data: pub } = client.storage
            .from(bucket)
            .getPublicUrl(storagePath);
          if (pub?.publicUrl) {
            uploadedPublicUrl = pub.publicUrl;
            break;
          }
        } else {
          lastUploadErr = upErr;
        }
      }

      if (!uploadedPublicUrl) {
        console.error('[CharacterStudioModal] VRM storage upload failed:', lastUploadErr);
        showToast('تعذر رفع ملف الـ VRM إلى التخزين السحابي', undefined, 'error');
        setIsUploadingVrm(false);
        return;
      }

      const tagValue = uploadTag.trim() || 'حصري';
      const { data: inserted, error: insertErr } = await client
        .from('character_models')
        .insert({
          name: cleanName,
          tag: tagValue,
          model_url: uploadedPublicUrl,
        })
        .select('id, name, tag, model_url')
        .single();

      if (insertErr) {
        console.warn('[CharacterStudioModal] character_models insert failed:', insertErr);
      }

      const newPreset: VrmModelPreset = {
        id: String(inserted?.id || `custom_${Date.now()}`),
        name: cleanName,
        tag: tagValue,
        modelUrl: uploadedPublicUrl,
        isCustom: true,
        source: 'custom',
        accentCss: 'linear-gradient(135deg, #EC4899 0%, #8B5CF6 100%)',
      };

      setCustomModels((prev) => [
        newPreset,
        ...prev.filter((m) => m.modelUrl !== newPreset.modelUrl),
      ]);
      setDraft((prev) => ({
        ...prev,
        modelId: newPreset.id,
        modelUrl: newPreset.modelUrl,
      }));

      setUploadName('');
      setUploadTag('حصري');
      setUploadFile(null);
      setIsUploadOpen(false);
      showToast('تمت إضافة المجسم 3D للمكتبة بنجاح ✨', undefined, 'success');
    } catch (err) {
      console.error('[CharacterStudioModal] Founder VRM upload error:', err);
      showToast('حدث خطأ أثناء رفع المجسم', undefined, 'error');
    } finally {
      setIsUploadingVrm(false);
    }
  };

  const handleFounderUploadOutfitVrm = async () => {
    if (!isFounder || isUploadingOutfitVrm) return;
    const cleanName = outfitUploadName.trim();
    if (!outfitUploadFile) {
      showToast('يرجى اختيار ملف الزي بصيغة .vrm أولاً', undefined, 'error');
      return;
    }
    if (!cleanName) {
      showToast('يرجى إدخال اسم الزي', undefined, 'error');
      return;
    }

    const client = getSupabaseClient(supabaseConfig) || defaultSupabase;
    if (!client) {
      showToast('اتصال قاعدة البيانات غير متوفر حالياً', undefined, 'error');
      return;
    }

    setIsUploadingOutfitVrm(true);
    try {
      const safeFileBase = outfitUploadFile.name
        .replace(/\.vrm$/i, '')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 36);
      const storagePath = `characters-3d/outfits/${Date.now()}_${safeFileBase || 'outfit'}.vrm`;
      const bucketsToTry = ['characters-3d', 'avatars', 'stories', 'stickers'];

      let uploadedPublicUrl: string | null = null;
      let lastUploadErr: any = null;

      for (const bucket of bucketsToTry) {
        const { error: upErr } = await client.storage
          .from(bucket)
          .upload(storagePath, outfitUploadFile, {
            contentType: 'application/octet-stream',
            upsert: true,
          });

        if (!upErr) {
          const { data: pub } = client.storage
            .from(bucket)
            .getPublicUrl(storagePath);
          if (pub?.publicUrl) {
            uploadedPublicUrl = pub.publicUrl;
            break;
          }
        } else {
          lastUploadErr = upErr;
        }
      }

      if (!uploadedPublicUrl) {
        console.error(
          '[CharacterStudioModal] Outfit VRM storage upload failed:',
          lastUploadErr
        );
        showToast('تعذر رفع ملف الزي إلى التخزين السحابي', undefined, 'error');
        setIsUploadingOutfitVrm(false);
        return;
      }

      const tagValue = outfitUploadTag.trim() || 'زي 3D';
      const newVariant: OutfitVariantRecord = {
        id: `outfit_${Date.now()}`,
        parentCharacterId: draft.modelId,
        name: cleanName,
        tag: tagValue,
        modelUrl: uploadedPublicUrl,
        createdAt: new Date().toISOString(),
      };

      // Best-effort insert if `parent_character_id` column exists in `character_models`
      try {
        await client.from('character_models').insert({
          name: cleanName,
          tag: tagValue,
          model_url: uploadedPublicUrl,
          parent_character_id: draft.modelId,
        });
      } catch {}

      const updatedList = await saveCharacterOutfitVariant(
        client,
        newVariant,
        outfitVariants
      );
      setOutfitVariants(updatedList);
      setDraft((prev) => ({
        ...prev,
        outfitVariantUrl: uploadedPublicUrl!,
      }));

      setOutfitUploadName('');
      setOutfitUploadTag('زي 3D');
      setOutfitUploadFile(null);
      setIsOutfitUploadOpen(false);
      showToast('تم ربط الزي 3D بالشخصية بنجاح ✨', undefined, 'success');
    } catch (err) {
      console.error('[CharacterStudioModal] Founder outfit VRM upload error:', err);
      showToast('حدث خطأ أثناء رفع الزي', undefined, 'error');
    } finally {
      setIsUploadingOutfitVrm(false);
    }
  };

  const handleFounderUploadBgm = async (file: File | null) => {
    if (!file || !isFounder || isUploadingBgm) return;

    const client = getSupabaseClient(supabaseConfig) || defaultSupabase;
    if (!client) {
      showToast('اتصال قاعدة البيانات غير متوفر حالياً', undefined, 'error');
      return;
    }

    setIsUploadingBgm(true);
    try {
      const extMatch = file.name.match(/\.([a-zA-Z0-9]+)$/);
      const ext = (extMatch?.[1] || 'mp4').toLowerCase();
      const storagePath = `studio/bgm_${Date.now()}.${ext}`;
      const isAudio =
        file.type.startsWith('audio/') ||
        /^(mp3|m4a|aac|wav|ogg|flac)$/i.test(ext);
      const bucketsToTry = isAudio
        ? ['voices', 'stories', 'eva_videos', 'characters-3d', 'avatars']
        : ['eva_videos', 'stories', 'voices', 'characters-3d', 'avatars'];

      let uploadedPublicUrl: string | null = null;
      let lastUploadErr: any = null;

      for (const bucket of bucketsToTry) {
        const { error: upErr } = await client.storage
          .from(bucket)
          .upload(storagePath, file, {
            contentType: file.type || (isAudio ? 'audio/mpeg' : 'video/mp4'),
            upsert: true,
          });

        if (!upErr) {
          const { data: pub } = client.storage
            .from(bucket)
            .getPublicUrl(storagePath);
          if (pub?.publicUrl) {
            uploadedPublicUrl = pub.publicUrl;
            break;
          }
        } else {
          lastUploadErr = upErr;
        }
      }

      if (!uploadedPublicUrl) {
        console.error('[CharacterStudioModal] BGM storage upload failed:', lastUploadErr);
        showToast('تعذر رفع ملف الموسيقى إلى التخزين السحابي', undefined, 'error');
        return;
      }

      const { error: settingsErr } = await client
        .from('app_settings')
        .upsert(
          { key: 'studio_bgm_url', value: uploadedPublicUrl },
          { onConflict: 'key' }
        );

      if (settingsErr) {
        console.error('[CharacterStudioModal] app_settings upsert failed:', settingsErr);
        showToast('تم رفع الملف لكن تعذر حفظ الإعداد العام', undefined, 'error');
        return;
      }

      try {
        localStorage.setItem(STUDIO_BGM_STORAGE_KEY, uploadedPublicUrl);
        localStorage.setItem(STUDIO_BGM_MUTED_KEY, 'false');
      } catch {}

      isBgmMutedRef.current = false;
      setIsBgmMuted(false);
      setBgmUrl(uploadedPublicUrl);
      showToast('تم تحديث موسيقى الاستوديو لجميع المستخدمين 🎵', undefined, 'success');
    } catch (err) {
      console.error('[CharacterStudioModal] Founder BGM upload error:', err);
      showToast('حدث خطأ أثناء رفع موسيقى الاستوديو', undefined, 'error');
    } finally {
      setIsUploadingBgm(false);
      if (bgmFileInputRef.current) {
        bgmFileInputRef.current.value = '';
      }
    }
  };

  if (!isOpen) return null;

  const isLightBackdrop = draft.backdrop === 'pearl';
  const activeTabMeta = STUDIO_TABS.find((t) => t.id === activeTab) || STUDIO_TABS[0];

  const topGlassButtonClass = isLightBackdrop
    ? 'bg-white/30 hover:bg-white/45 backdrop-blur-md border border-white/70 text-white shadow-sm drop-shadow-[0_1px_2px_rgba(15,18,32,0.32)]'
    : 'bg-white/16 hover:bg-white/26 backdrop-blur-md border border-white/35 text-white shadow-sm';

  const frostedPanelTileClass = isLightBackdrop
    ? 'bg-white/22 hover:bg-white/30 backdrop-blur-md border border-white/50 text-white shadow-sm'
    : 'bg-white/12 hover:bg-white/18 backdrop-blur-md border border-white/25 text-white shadow-sm';

  const activeCoralFrameClass =
    'border-[1.5px] border-[#D47A6A] shadow-[0_0_12px_rgba(212,122,106,0.45)]';

  return createPortal(
    <div
      ref={modalContainerRef}
      dir="rtl"
      className="fixed inset-0 z-[250] overflow-hidden bg-[#06060A] select-none"
    >
      {/* Hidden Universal Autoplay Ambient Soundtrack Player (MP4/MP3/M4A) */}
      {bgmUrl && (
        <video
          key={bgmUrl}
          ref={bgmRef}
          src={bgmUrl}
          loop
          playsInline
          preload="auto"
          className="hidden"
        />
      )}

      {/* 100% Full-Bleed Live Interactive Character Stage */}
      <div className="absolute inset-0 w-full h-full">
        {ENABLE_3D_STUDIO ? (
          <BishoAnime3D
            config={draft}
            cameraFocus={cameraFocus}
            studioSideOffset={!isHudHidden}
            interactive={true}
            onModelLoaded={() => {
              lastWorkingModelRef.current = {
                modelId: activeModelRef.current.modelId,
                modelUrl: activeModelRef.current.modelUrl,
                outfitVariantUrl: activeModelRef.current.outfitVariantUrl,
              };
              setLoadedModelUrl(activeModelRef.current.effectiveUrl);
            }}
            onModelError={() => {
              const lastEffective =
                (lastWorkingModelRef.current.outfitVariantUrl || '').trim() ||
                lastWorkingModelRef.current.modelUrl;
              if (loadedModelUrl && lastEffective !== activeModelRef.current.effectiveUrl) {
                showToast('تعذر تحميل هذا المجسم، جرب اختياراً آخر', undefined, 'error');
                setDraft((prev) => ({
                  ...prev,
                  modelId: lastWorkingModelRef.current.modelId,
                  modelUrl: lastWorkingModelRef.current.modelUrl,
                  outfitVariantUrl: lastWorkingModelRef.current.outfitVariantUrl,
                }));
              }
            }}
            onFirstFrameSnapshot={(modelId, modelUrl, dataUrl) => {
              const matchedVariant = outfitVariants.find(
                (v) => v.modelUrl === modelUrl
              );
              if (matchedVariant) {
                savePortraitSnapshot(matchedVariant.id, dataUrl);
              }
              const matchedShape = FULL_3D_OUTFIT_SHAPES.find(
                (s) => s.modelUrl === modelUrl
              );
              if (matchedShape) {
                savePortraitSnapshot(matchedShape.thumbModelId, dataUrl);
              }
              const matched =
                models.find((m) => m.id === modelId) ||
                models.find((m) => m.modelUrl === modelUrl && m.source !== 'signature');
              const targetId = matched?.id || modelId;
              if (targetId && (!matched || matched.modelUrl === modelUrl)) {
                savePortraitSnapshot(targetId, dataUrl);
              }
            }}
            className="w-full h-full"
          />
        ) : (
          <BishoAnime2D
            config={draft}
            cameraFocus={cameraFocus}
            isZoomed={isZoomed2D}
            studioSideOffset={!isHudHidden}
            interactive={true}
            className="w-full h-full"
          />
        )}
      </div>

      {/* Top Floating Pearl-Glass Bar */}
      <div className="pointer-events-none fixed top-0 inset-x-0 z-30 flex items-center justify-between px-4 pt-[max(14px,env(safe-area-inset-top))] pb-2">
        {/* Right side (RTL start): Close + Hide/Show HUD + Sound Toggle */}
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق الاستوديو"
            className={`w-10 h-10 rounded-full flex items-center justify-center active:scale-95 transition-all cursor-pointer ${topGlassButtonClass}`}
          >
            <X className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => setIsHudHidden((v) => !v)}
            aria-label={isHudHidden ? 'إظهار الأدوات' : 'إخفاء الأدوات'}
            title={isHudHidden ? 'إظهار الأدوات' : 'إخفاء الأدوات'}
            className={`w-10 h-10 rounded-full flex items-center justify-center active:scale-95 transition-all cursor-pointer ${topGlassButtonClass}`}
          >
            {isHudHidden ? (
              <Eye className="w-4 h-4 text-[#F3B1A4]" />
            ) : (
              <EyeOff className="w-4 h-4 text-white" />
            )}
          </button>

          <button
            type="button"
            onClick={handleToggleBgmMute}
            aria-label={isBgmMuted ? 'تشغيل موسيقى الاستوديو' : 'كتم موسيقى الاستوديو'}
            title={isBgmMuted ? 'تشغيل موسيقى الاستوديو' : 'كتم موسيقى الاستوديو'}
            className={`w-10 h-10 rounded-full flex items-center justify-center active:scale-95 transition-all cursor-pointer ${topGlassButtonClass}`}
          >
            {isBgmMuted ? (
              <VolumeX className="w-4 h-4 text-white/80" />
            ) : (
              <Volume2 className={`w-4 h-4 ${bgmUrl ? 'text-[#F5B0A3]' : 'text-white'}`} />
            )}
          </button>
        </div>

        {/* Left side (RTL end): Pearl-Glass Randomize + Save Pills */}
        {!isHudHidden && (
          <div className="pointer-events-auto flex items-center gap-2">
            {!ENABLE_3D_STUDIO && (
              <button
                type="button"
                onClick={() =>
                  setDraft((prev) => ({
                    ...createRandom2DCharacterConfig(prev.backdrop),
                    title: prev.title,
                  }))
                }
                title="تخصيص عشوائي"
                className={`h-10 px-3.5 rounded-full text-[12px] font-extrabold flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer ${topGlassButtonClass}`}
              >
                <Shuffle className="w-3.5 h-3.5" />
                <span>عشوائي</span>
              </button>
            )}

            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSaveToProfile()}
              className="h-10 px-5 rounded-full bg-white/25 hover:bg-white/35 backdrop-blur-md border border-white/60 text-white text-[13px] font-extrabold shadow-sm drop-shadow-[0_1px_2px_rgba(15,18,32,0.28)] flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer disabled:opacity-60"
            >
              {isSaving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Check className="w-4 h-4" />
              )}
              <span>حفظ</span>
            </button>
          </div>
        )}
      </div>

      {/* Live Zoom Toggle Pill (Bottom-Right above category bar for effortless thumb access) */}
      {!ENABLE_3D_STUDIO && !isHudHidden && (
        <button
          type="button"
          onClick={() => setIsZoomed2D((z) => !z)}
          aria-label={isZoomed2D ? 'كامل الجسم' : 'تقريب الوجه'}
          className={`fixed right-3 bottom-[calc(68px+env(safe-area-inset-bottom,0px))] z-30 h-9 px-3.5 rounded-full text-[11px] font-extrabold flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer whitespace-nowrap ${topGlassButtonClass}`}
        >
          {isZoomed2D ? (
            <>
              <ZoomOut className="w-3.5 h-3.5 text-[#F5B0A3]" />
              <span>كامل الجسم</span>
            </>
          ) : (
            <>
              <ZoomIn className="w-3.5 h-3.5" />
              <span>تقريب الوجه</span>
            </>
          )}
        </button>
      )}

      {/* Frameless Floating Left Side Dock (bg-transparent w-[132px] sm:w-[152px]) */}
      {!isHudHidden && (
        <aside className="fixed left-3 top-1/2 -translate-y-1/2 z-30 w-[132px] sm:w-[152px] max-h-[64dvh] flex flex-col bg-transparent">
          {/* Luxury Translucent Header Bar */}
          <div className="rounded-[3px] px-3 py-1.5 bg-gradient-to-l from-white/30 via-white/20 to-white/10 backdrop-blur-md border border-white/65 shadow-sm flex items-center justify-center gap-1.5 text-white text-xs font-semibold tracking-wide shrink-0 drop-shadow-[0_1px_2px_rgba(15,18,32,0.35)]">
            <Crown className="w-3.5 h-3.5 text-white/95 shrink-0" />
            <span className="truncate">{activeTabMeta.label}</span>
          </div>

          {/* Vertically Scrollable Floating Tile List with Soft Top/Bottom Fade Mask */}
          <div
            className="mt-2 flex-1 overflow-y-auto overscroll-contain scroll-smooth flex flex-col gap-2.5 py-2 px-0.5"
            style={{
              scrollbarWidth: 'none',
              WebkitOverflowScrolling: 'touch',
              maskImage:
                'linear-gradient(to bottom, transparent 0%, black 6%, black 94%, transparent 100%)',
              WebkitMaskImage:
                'linear-gradient(to bottom, transparent 0%, black 6%, black 94%, transparent 100%)',
            }}
          >
            {/* TAB 1: المجسم (Search + 2-Column Portrait Gallery + Founder VRM Upload) */}
            {activeTab === 'model' && (
              <>
                {/* Compact Search / Filter Input */}
                <div className="relative shrink-0">
                  <Search className="pointer-events-none w-3 h-3 text-white/75 absolute right-2 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={modelSearchQuery}
                    onChange={(e) => setModelSearchQuery(e.target.value)}
                    placeholder="بحث بالاسم..."
                    className="w-full h-7 pr-6 pl-5 rounded-[3px] bg-white/18 backdrop-blur-md border border-white/45 text-[10px] font-bold text-white placeholder:text-white/65 focus:outline-none focus:border-[#D47A6A]"
                  />
                  {modelSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setModelSearchQuery('')}
                      aria-label="مسح البحث"
                      className="absolute left-1.5 top-1/2 -translate-y-1/2 text-white/75 hover:text-white cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {/* 2-Column Portrait Gallery of 30 Pure VRoid Anime Characters */}
                <div className="grid grid-cols-2 gap-2">
                  {filteredModels.map((m) => {
                    const hasExactIdMatch = models.some((x) => x.id === draft.modelId);
                    const isSelected = hasExactIdMatch
                      ? draft.modelId === m.id
                      : draft.modelUrl === m.modelUrl && m.source !== 'signature';
                    return (
                      <AvatarThumbnailCard
                        key={m.id}
                        model={m}
                        savedSnapshot={animeThumbs[m.id]}
                        isSelected={isSelected}
                        isCached={isVrmCached(m.modelUrl)}
                        onSelect={() => {
                          if (m.presetConfig) {
                            const outfitColor = m.presetConfig.outfitTint;
                            setDraft((prev) => ({
                              ...prev,
                              modelId: m.id,
                              modelUrl: m.modelUrl,
                              hairTint: m.presetConfig!.hairTint,
                              hairBlend: m.presetConfig!.hairBlend,
                              eyeTint: m.presetConfig!.eyeTint,
                              outfitTint: outfitColor,
                              outfitPresetId: 'original',
                              topColor: outfitColor,
                              bottomColor: outfitColor,
                              footwearColor: outfitColor,
                              accessoryColor: outfitColor,
                              outfitFinish: 'original',
                              showOutfitAccessories: true,
                              outfitVariantUrl: '',
                              expression: m.presetConfig!.expression,
                              showHairRibbon: m.presetConfig!.showHairRibbon,
                            }));
                          } else if (m.source === 'builtin') {
                            setDraft((prev) => ({
                              ...prev,
                              modelId: m.id,
                              modelUrl: m.modelUrl,
                              hairTint: 'original',
                              hairBlend: DEFAULT_CHARACTER_CONFIG.hairBlend,
                              eyeTint: 'original',
                              outfitTint: 'original',
                              outfitPresetId: 'original',
                              topColor: 'original',
                              bottomColor: 'original',
                              footwearColor: 'original',
                              accessoryColor: 'original',
                              outfitFinish: 'original',
                              showOutfitAccessories: true,
                              outfitVariantUrl: '',
                              expression: 'calm',
                              showHairRibbon: true,
                            }));
                          } else {
                            setDraft((prev) => ({
                              ...prev,
                              modelId: m.id,
                              modelUrl: m.modelUrl,
                              outfitVariantUrl: '',
                            }));
                          }
                        }}
                      />
                    );
                  })}
                </div>

                {filteredModels.length === 0 && !isLoadingLibrary && (
                  <div className="text-center py-3 text-[10px] font-bold text-white/80 bg-white/10 rounded-[3px] border border-white/25">
                    لا توجد نتائج مطابقة
                  </div>
                )}

                {isLoadingLibrary && (
                  <div className="flex items-center justify-center py-1 gap-1.5 text-[9.5px] font-bold text-white/85">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>جاري تحميل الشخصيات...</span>
                  </div>
                )}

                {/* Discreet Founder-Only VRM Uploader Button */}
                {isFounder && (
                  <button
                    type="button"
                    onClick={() => setIsUploadOpen(true)}
                    className={`w-full py-2 px-2 rounded-[3px] text-[10px] font-extrabold flex items-center justify-center gap-1 active:scale-95 transition-all cursor-pointer ${frostedPanelTileClass}`}
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0 text-white" />
                    <span className="truncate">إضافة شخصية 3D (.vrm)</span>
                  </button>
                )}
              </>
            )}

            {/* TAB 2: الأزياء (2D Clothes & Accessories when !ENABLE_3D_STUDIO, 3D Outfit System preserved when ENABLE_3D_STUDIO) */}
            {activeTab === 'outfit' && !ENABLE_3D_STUDIO && (
              <>
                <div
                  role="tablist"
                  aria-label="أقسام الأزياء"
                  className="grid grid-cols-2 gap-0.5 p-0.5 rounded-[3px] bg-white/15 backdrop-blur-md border border-white/40 shrink-0"
                >
                  {(
                    [
                      { id: 'clothes', label: 'الملابس' },
                      { id: 'accessories', label: 'الإكسسوارات' },
                    ] as const
                  ).map((sub) => {
                    const isSubActive = outfit2DSubTab === sub.id;
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        role="tab"
                        aria-selected={isSubActive}
                        onClick={() => setOutfit2DSubTab(sub.id)}
                        className={`py-1 px-1 rounded-[2px] text-[9.5px] font-extrabold whitespace-nowrap truncate transition-all cursor-pointer ${
                          isSubActive
                            ? 'bg-white/30 border border-[#D47A6A] text-white shadow-xs'
                            : 'border border-transparent text-white/80 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        {sub.label}
                      </button>
                    );
                  })}
                </div>

                {outfit2DSubTab === 'clothes' && (
                  <>
                    {/* 2D Upper Outfits (including Official BISHσ Signature Collection) */}
                    <div className="grid grid-cols-2 gap-1.5">
                      {OUTFIT_STYLE_2D_OPTIONS.map((item) => {
                        const active = draft.outfitStyle2D === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                outfitStyle2D: item.id,
                                lowerOutfit2D:
                                  item.id === 'evening_dress'
                                    ? 'long_dress'
                                    : prev.lowerOutfit2D,
                                ...(item.isBishoBrand
                                  ? {
                                      outfitColor: '#141221',
                                      outfitAccentColor: '#A855F7',
                                    }
                                  : {}),
                              }))
                            }
                            className={`relative rounded-[3px] p-1 flex flex-col gap-1 text-right transition-all cursor-pointer backdrop-blur-md ${
                              active
                                ? `bg-white/28 ${activeCoralFrameClass}`
                                : item.isBishoBrand
                                  ? 'bg-[#141221]/55 hover:bg-[#1F1C30]/75 border border-[#A855F7]/65 border-b-2 border-b-[#D946EF]/80'
                                  : 'bg-white/16 hover:bg-white/24 border border-white/40 border-b-2 border-b-white/80'
                            }`}
                          >
                            {item.isBishoBrand && (
                              <span
                                dir="ltr"
                                className="absolute top-1 left-1 z-10 px-1 py-[1px] rounded-[2px] bg-[#0B0A12]/90 border border-[#A855F7]/75 text-[7px] font-black tracking-wide leading-none text-white shadow-[0_0_8px_rgba(168,85,247,0.45)]"
                              >
                                BISH<span className="text-[#D946EF]">σ</span>
                              </span>
                            )}
                            <div className="w-full aspect-square rounded-[2px] overflow-hidden bg-white/10">
                              <OutfitStylePreviewSvg
                                styleId={item.id}
                                outfitColor={draft.outfitColor}
                                accentColor={draft.outfitAccentColor}
                              />
                            </div>
                            <span className="text-[8.5px] font-extrabold text-white leading-tight line-clamp-2 drop-shadow-[0_1px_2px_rgba(15,18,32,0.55)]">
                              {item.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Lower Garment & Footwear (السفلي والأحذية) */}
                    <div className="bg-white/15 backdrop-blur-md border border-white/30 rounded-[3px] p-2 space-y-2 drop-shadow-[0_1px_2px_rgba(15,18,32,0.3)]">
                      <span className="text-[9.5px] font-bold text-white block">
                        الزي السفلي
                      </span>
                      <div className="grid grid-cols-2 gap-1">
                        {LOWER_OUTFIT_2D_OPTIONS.map((item) => {
                          const active = draft.lowerOutfit2D === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() =>
                                setDraft((prev) => ({
                                  ...prev,
                                  lowerOutfit2D: item.id,
                                }))
                              }
                              className={`rounded-[2px] px-1 py-1.5 flex flex-col items-center gap-0.5 text-center transition-all cursor-pointer ${
                                active
                                  ? `bg-white/28 ${activeCoralFrameClass}`
                                  : 'bg-white/12 hover:bg-white/22 border border-white/35'
                              }`}
                            >
                              <LowerOutfitPreviewSvg
                                styleId={item.id}
                                outfitColor={draft.outfitColor}
                                accentColor={draft.outfitAccentColor}
                              />
                              <span className="text-[8px] font-bold text-white leading-tight line-clamp-2">
                                {item.label}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      <span className="text-[9.5px] font-bold text-white block pt-0.5">
                        الأحذية
                      </span>
                      <div className="grid grid-cols-2 gap-1">
                        {SHOES_2D_OPTIONS.map((item) => {
                          const active = draft.shoes2D === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() =>
                                setDraft((prev) => ({
                                  ...prev,
                                  shoes2D: item.id,
                                }))
                              }
                              className={`rounded-[2px] px-1 py-1.5 flex flex-col items-center gap-0.5 text-center transition-all cursor-pointer ${
                                active
                                  ? `bg-white/28 ${activeCoralFrameClass}`
                                  : 'bg-white/12 hover:bg-white/22 border border-white/35'
                              }`}
                            >
                              <ShoesPreviewSvg
                                styleId={item.id}
                                accentColor={draft.outfitAccentColor}
                              />
                              <span className="text-[8px] font-bold text-white leading-tight line-clamp-2">
                                {item.label}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Primary Outfit Color Swatches */}
                    <div className="bg-white/15 backdrop-blur-md border border-white/30 rounded-[3px] p-2 space-y-1.5 drop-shadow-[0_1px_2px_rgba(15,18,32,0.3)]">
                      <span className="text-[9.5px] font-bold text-white block">
                        لون الزي الأساسي
                      </span>
                      <div className="grid grid-cols-4 gap-1">
                        {OUTFIT_2D_PRIMARY_SWATCHES.map((sw) => {
                          const active = draft.outfitColor === sw.hex;
                          return (
                            <button
                              key={sw.id}
                              type="button"
                              title={sw.label}
                              aria-label={sw.label}
                              onClick={() =>
                                setDraft((prev) => ({
                                  ...prev,
                                  outfitColor: sw.hex,
                                }))
                              }
                              className={`h-6 rounded-[2px] transition-all cursor-pointer flex items-center justify-center ${
                                active
                                  ? activeCoralFrameClass
                                  : 'border border-white/45 hover:border-white/85'
                              }`}
                              style={{ backgroundColor: sw.hex }}
                            >
                              {active && (
                                <Check className="w-3 h-3 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]" />
                              )}
                            </button>
                          );
                        })}
                        <label
                          title="لون مخصص للزي"
                          className={`col-span-4 h-6 rounded-[2px] flex items-center justify-center gap-1 cursor-pointer transition-all ${
                            !OUTFIT_2D_PRIMARY_SWATCHES.some(
                              (s) => s.hex === draft.outfitColor
                            )
                              ? activeCoralFrameClass
                              : 'border border-white/45 hover:border-white/85'
                          }`}
                          style={{ backgroundColor: draft.outfitColor }}
                        >
                          <Palette className="w-3 h-3 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]" />
                          <span className="text-[8.5px] font-extrabold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]">
                            لون مخصص
                          </span>
                          <input
                            type="color"
                            value={draft.outfitColor}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                outfitColor: e.target.value,
                              }))
                            }
                            className="sr-only"
                          />
                        </label>
                      </div>
                    </div>

                    {/* Secondary / Accent Outfit Color Swatches */}
                    <div className="bg-white/15 backdrop-blur-md border border-white/30 rounded-[3px] p-2 space-y-1.5 drop-shadow-[0_1px_2px_rgba(15,18,32,0.3)]">
                      <span className="text-[9.5px] font-bold text-white block">
                        لون التفاصيل والإكسسوار
                      </span>
                      <div className="grid grid-cols-4 gap-1">
                        {OUTFIT_2D_ACCENT_SWATCHES.map((sw) => {
                          const active = draft.outfitAccentColor === sw.hex;
                          return (
                            <button
                              key={sw.id}
                              type="button"
                              title={sw.label}
                              aria-label={sw.label}
                              onClick={() =>
                                setDraft((prev) => ({
                                  ...prev,
                                  outfitAccentColor: sw.hex,
                                }))
                              }
                              className={`h-6 rounded-[2px] transition-all cursor-pointer flex items-center justify-center ${
                                active
                                  ? activeCoralFrameClass
                                  : 'border border-white/45 hover:border-white/85'
                              }`}
                              style={{ backgroundColor: sw.hex }}
                            >
                              {active && (
                                <Check className="w-3 h-3 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]" />
                              )}
                            </button>
                          );
                        })}
                        <label
                          title="لون تفاصيل مخصص"
                          className={`col-span-2 h-6 rounded-[2px] flex items-center justify-center gap-1 cursor-pointer transition-all ${
                            !OUTFIT_2D_ACCENT_SWATCHES.some(
                              (s) => s.hex === draft.outfitAccentColor
                            )
                              ? activeCoralFrameClass
                              : 'border border-white/45 hover:border-white/85'
                          }`}
                          style={{ backgroundColor: draft.outfitAccentColor }}
                        >
                          <Palette className="w-3 h-3 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]" />
                          <input
                            type="color"
                            value={draft.outfitAccentColor}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                outfitAccentColor: e.target.value,
                              }))
                            }
                            className="sr-only"
                          />
                        </label>
                      </div>
                    </div>
                  </>
                )}

                {outfit2DSubTab === 'accessories' && (
                  <>
                    {/* Dedicated Glasses Selector (including BISHσ Prism Glasses) */}
                    <div className="bg-white/15 backdrop-blur-md border border-white/30 rounded-[3px] p-1.5 space-y-1.5 drop-shadow-[0_1px_2px_rgba(15,18,32,0.3)]">
                      <span className="text-[9.5px] font-extrabold text-white block">
                        النظارات
                      </span>
                      <div className="grid grid-cols-2 gap-1">
                        {GLASSES_STYLE_2D_OPTIONS.map((g) => {
                          const isActive = draft.glassesStyle === g.id;
                          return (
                            <button
                              key={g.id}
                              type="button"
                              onClick={() =>
                                setDraft((prev) => ({
                                  ...prev,
                                  glassesStyle: g.id,
                                }))
                              }
                              className={`relative rounded-[3px] p-1 flex flex-col items-center justify-center gap-0.5 text-center active:scale-95 transition-all duration-200 cursor-pointer ${
                                isActive
                                  ? `bg-white/28 ${activeCoralFrameClass} text-white`
                                  : g.isBishoBrand
                                    ? 'bg-[#141221]/60 hover:bg-[#1F1C30]/80 border border-[#A855F7]/65 text-white'
                                    : 'bg-white/12 hover:bg-white/22 border border-white/35 text-white/90'
                              }`}
                            >
                              {g.isBishoBrand && (
                                <span
                                  dir="ltr"
                                  className="absolute top-0.5 left-0.5 z-10 px-1 py-[0.5px] rounded-[2px] bg-[#0B0A12]/90 border border-[#A855F7]/75 text-[6.5px] font-black tracking-wide leading-none text-white"
                                >
                                  BISH<span className="text-[#D946EF]">σ</span>
                                </span>
                              )}
                              <GlassesStylePreviewSvg styleId={g.id} />
                              <span className="text-[8px] font-extrabold leading-tight line-clamp-1">
                                {g.label}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Multi-Toggle Accessories (including Official BISHσ Collection) */}
                    <div className="flex items-center justify-between px-0.5 drop-shadow-[0_1px_2px_rgba(15,18,32,0.4)]">
                      <span className="text-[9.5px] font-extrabold text-white">
                        إكسسوارات متعددة
                      </span>
                      {(draft.accessories2D || []).length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              accessories2D: [],
                              showHairRibbon: false,
                            }))
                          }
                          className="text-[9px] font-extrabold text-[#F5B0A3] hover:text-white flex items-center gap-0.5 active:scale-95 transition-all duration-200 cursor-pointer"
                        >
                          <RotateCcw className="w-2.5 h-2.5" />
                          <span>إزالة الكل</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      {ACCESSORY_2D_OPTIONS.map((acc) => {
                        const list = draft.accessories2D || [];
                        const isActive = list.includes(acc.id);
                        return (
                          <button
                            key={acc.id}
                            type="button"
                            onClick={() =>
                              setDraft((prev) => {
                                const current = prev.accessories2D || [];
                                let next: typeof current;
                                if (current.includes(acc.id)) {
                                  next = current.filter((x) => x !== acc.id);
                                } else {
                                  // Prevent conflicting headgear overlap
                                  const filtered = current.filter((x) => {
                                    if (acc.id === 'bisho_geo_cap' && x === 'beret') return false;
                                    if (acc.id === 'beret' && x === 'bisho_geo_cap') return false;
                                    if (acc.id === 'bisho_orbital_headphones' && x === 'headphones') return false;
                                    if (acc.id === 'headphones' && x === 'bisho_orbital_headphones') return false;
                                    return true;
                                  });
                                  next = [...filtered, acc.id];
                                }
                                return {
                                  ...prev,
                                  accessories2D: next,
                                  showHairRibbon: next.includes('side_ribbon'),
                                };
                              })
                            }
                            className={`relative rounded-[3px] p-1.5 flex flex-col items-center justify-center gap-1 text-center active:scale-95 transition-all duration-200 cursor-pointer backdrop-blur-md ${
                              isActive
                                ? `bg-white/28 ${activeCoralFrameClass} text-white`
                                : acc.isBishoBrand
                                  ? 'bg-[#141221]/55 hover:bg-[#1F1C30]/75 border border-[#A855F7]/65 border-b-2 border-b-[#D946EF]/80 text-white'
                                  : 'bg-white/15 hover:bg-white/24 border border-white/40 border-b-2 border-b-white/80 text-white'
                            }`}
                          >
                            {isActive && (
                              <span className="absolute top-1 left-1 w-2 h-2 rounded-full bg-[#D47A6A] border border-white" />
                            )}
                            {acc.isBishoBrand && (
                              <span
                                dir="ltr"
                                className="absolute top-1 right-1 z-10 px-1 py-[0.5px] rounded-[2px] bg-[#0B0A12]/90 border border-[#A855F7]/75 text-[6.5px] font-black tracking-wide leading-none text-white"
                              >
                                BISH<span className="text-[#D946EF]">σ</span>
                              </span>
                            )}
                            <Accessory2DPreviewSvg
                              id={acc.id}
                              colorHex={draft.outfitAccentColor || '#D47A6A'}
                            />
                            <span className="text-[8.5px] font-extrabold leading-tight line-clamp-2 drop-shadow-[0_1px_2px_rgba(15,18,32,0.55)]">
                              {acc.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </>
            )}

            {activeTab === 'outfit' && ENABLE_3D_STUDIO && (
              <>
                {/* Sleek 3-Pill Sub-Switcher */}
                <div
                  role="tablist"
                  aria-label="أقسام الأزياء"
                  className="grid grid-cols-3 gap-0.5 p-0.5 rounded-[3px] bg-white/15 backdrop-blur-md border border-white/40 shrink-0"
                >
                  {(
                    [
                      { id: 'styles', label: 'أزياء 3D' },
                      { id: 'pieces', label: 'قطع 3D' },
                      { id: 'colors', label: 'الألوان' },
                    ] as { id: OutfitSubTabId; label: string }[]
                  ).map((sub) => {
                    const isSubActive = outfitSubTab === sub.id;
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        role="tab"
                        aria-selected={isSubActive}
                        onClick={() => setOutfitSubTab(sub.id)}
                        className={`py-1 px-0.5 rounded-[2px] text-[8.5px] sm:text-[9px] font-extrabold whitespace-nowrap truncate transition-all cursor-pointer ${
                          isSubActive
                            ? 'bg-white/30 border border-[#D47A6A] text-white shadow-xs'
                            : 'border border-transparent text-white/80 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        {sub.label}
                      </button>
                    );
                  })}
                </div>

                {/* SUB-TAB 1: أزياء 3D (Real Full 3D Sculpted Outfits + Founder Uploads) */}
                {outfitSubTab === 'styles' && (
                  <>
                    <div className="grid grid-cols-2 gap-1.5">
                      {FULL_3D_OUTFIT_SHAPES.map((shape) => {
                        const activeUrl =
                          (draft.outfitVariantUrl || '').trim() || draft.modelUrl;
                        const isShapeActive = activeUrl === shape.modelUrl;
                        return (
                          <OutfitShapeThumbnailCard
                            key={shape.id}
                            uid={shape.id}
                            label={shape.label}
                            tag={shape.tag}
                            thumbSrc={animeThumbs[shape.thumbModelId]}
                            styleKind={shape.styleKind}
                            accentHex={shape.accentHex}
                            secondaryHex={shape.secondaryHex}
                            isSelected={isShapeActive}
                            isCached={isVrmCached(shape.modelUrl)}
                            onSelect={() =>
                              setDraft((prev) => ({
                                ...prev,
                                outfitVariantUrl:
                                  shape.modelUrl === prev.modelUrl
                                    ? ''
                                    : shape.modelUrl,
                              }))
                            }
                          />
                        );
                      })}

                      {/* Extra .vrm Outfits Uploaded by Founder */}
                      {activeOutfitVariants.map((variant) => {
                        const activeUrl =
                          (draft.outfitVariantUrl || '').trim() || draft.modelUrl;
                        const isVarActive = activeUrl === variant.modelUrl;
                        return (
                          <OutfitShapeThumbnailCard
                            key={variant.id}
                            uid={variant.id}
                            label={variant.name}
                            tag={variant.tag || 'زي 3D حصري'}
                            thumbSrc={animeThumbs[variant.id]}
                            styleKind="royal"
                            accentHex="#D47A6A"
                            secondaryHex="#232638"
                            isSelected={isVarActive}
                            isCached={isVrmCached(variant.modelUrl)}
                            onSelect={() =>
                              setDraft((prev) => ({
                                ...prev,
                                outfitVariantUrl:
                                  variant.modelUrl === prev.modelUrl
                                    ? ''
                                    : variant.modelUrl,
                              }))
                            }
                          />
                        );
                      })}
                    </div>

                    {/* Founder-Only + إضافة زي 3D (.vrm) */}
                    {isFounder && (
                      <button
                        type="button"
                        onClick={() => setIsOutfitUploadOpen(true)}
                        className={`w-full py-2 px-2 rounded-[3px] text-[9.5px] font-extrabold flex items-center justify-center gap-1 active:scale-95 transition-all cursor-pointer ${frostedPanelTileClass}`}
                      >
                        <Plus className="w-3.5 h-3.5 shrink-0 text-white" />
                        <span className="truncate">إضافة زي 3D (.vrm)</span>
                      </button>
                    )}
                  </>
                )}

                {/* SUB-TAB 2: قطع 3D (Swappable 3D Clothing Layers & Accessories + Piece Color + إزالة الكل) */}
                {outfitSubTab === 'pieces' && (
                  <>
                    <div className="flex items-center justify-between px-0.5 drop-shadow-[0_1px_2px_rgba(15,18,32,0.4)]">
                      <span className="text-[9.5px] font-extrabold text-white">
                        طبقات وقطع 3D
                      </span>
                      {(draft.equippedOutfitPieces || []).length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              equippedOutfitPieces: [],
                            }))
                          }
                          className="text-[9px] font-extrabold text-[#F5B0A3] hover:text-white flex items-center gap-0.5 cursor-pointer"
                        >
                          <RotateCcw className="w-2.5 h-2.5" />
                          <span>إزالة الكل</span>
                        </button>
                      )}
                    </div>

                    {/* 6 Toggleable Real 3D Fashion Pieces */}
                    <div className="grid grid-cols-2 gap-1.5">
                      {OUTFIT_PIECE_3D_OPTIONS.map((piece) => {
                        const activeList = draft.equippedOutfitPieces || [];
                        const isEquipped = activeList.includes(piece.id);
                        return (
                          <button
                            key={piece.id}
                            type="button"
                            onClick={() =>
                              setDraft((prev) => {
                                const current = prev.equippedOutfitPieces || [];
                                const next = current.includes(piece.id)
                                  ? current.filter((x) => x !== piece.id)
                                  : [...current, piece.id];
                                return {
                                  ...prev,
                                  equippedOutfitPieces: next,
                                };
                              })
                            }
                            className={`relative rounded-[3px] p-1.5 flex flex-col items-center justify-center gap-1 text-center transition-all cursor-pointer backdrop-blur-md ${
                              isEquipped
                                ? `bg-white/28 ${activeCoralFrameClass} text-white`
                                : 'bg-white/15 hover:bg-white/24 border border-white/40 border-b-2 border-b-white/80 text-white'
                            }`}
                          >
                            {isEquipped && (
                              <span className="absolute top-1 left-1 w-2 h-2 rounded-full bg-[#D47A6A] border border-white" />
                            )}
                            <OutfitPieceSvgIcon
                              id={piece.id}
                              colorHex={draft.outfitPieceColor || '#1A1B22'}
                            />
                            <span className="text-[8.5px] font-extrabold leading-tight line-clamp-2 drop-shadow-[0_1px_2px_rgba(15,18,32,0.55)]">
                              {piece.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Piece Color Swatch Row */}
                    <div className="bg-white/15 backdrop-blur-md border border-white/30 rounded-[3px] p-2 space-y-1.5 drop-shadow-[0_1px_2px_rgba(15,18,32,0.3)]">
                      <div className="flex items-center justify-between text-[9.5px] font-bold text-white">
                        <span>لون القطع</span>
                        <span className="text-[8.5px] text-white/80 truncate max-w-[66px]">
                          {OUTFIT_PIECE_COLOR_SWATCHES.find(
                            (s) => s.hex === draft.outfitPieceColor
                          )?.label || 'مخصص'}
                        </span>
                      </div>

                      <div className="grid grid-cols-4 gap-1">
                        {OUTFIT_PIECE_COLOR_SWATCHES.map((sw) => {
                          const active = draft.outfitPieceColor === sw.hex;
                          return (
                            <button
                              key={sw.id}
                              type="button"
                              title={sw.label}
                              aria-label={sw.label}
                              onClick={() =>
                                setDraft((prev) => ({
                                  ...prev,
                                  outfitPieceColor: sw.hex,
                                }))
                              }
                              className={`h-6 rounded-[2px] transition-all cursor-pointer ${
                                active
                                  ? activeCoralFrameClass
                                  : 'border border-white/45 hover:border-white/85'
                              }`}
                              style={{ backgroundColor: sw.hex }}
                            />
                          );
                        })}

                        <label
                          title="لون مخصص للقطع"
                          className={`h-6 rounded-[2px] flex items-center justify-center cursor-pointer transition-all ${
                            !OUTFIT_PIECE_COLOR_SWATCHES.some(
                              (s) => s.hex === draft.outfitPieceColor
                            )
                              ? activeCoralFrameClass
                              : 'border border-white/45 hover:border-white/85'
                          }`}
                          style={{
                            backgroundColor: draft.outfitPieceColor || '#1A1B22',
                          }}
                        >
                          <Palette className="w-3 h-3 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]" />
                          <input
                            type="color"
                            value={draft.outfitPieceColor || '#1A1B22'}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                outfitPieceColor: e.target.value,
                              }))
                            }
                            className="sr-only"
                          />
                        </label>
                      </div>
                    </div>
                  </>
                )}

                {/* SUB-TAB 3: الألوان (8 Color Presets + Per-Piece Color Customizer + Fabric Finish + Accessories) */}
                {outfitSubTab === 'colors' && (
                  <>
                    {/* 8 Curated Designer Outfit Preset Cards */}
                    <div className="grid grid-cols-2 gap-1.5">
                      {OUTFIT_PRESET_CARDS.map((card) => {
                        const isOriginalCard = card.id === 'original';
                        const active = draft.outfitPresetId === card.id;
                        const topHex =
                          card.topColor === 'original' ? '#DCE0EB' : card.topColor;
                        const bottomHex =
                          card.bottomColor === 'original' ? '#9DA6BA' : card.bottomColor;
                        const accHex =
                          card.accessoryColor === 'original'
                            ? '#F3F4F8'
                            : card.accessoryColor;

                        return (
                          <button
                            key={card.id}
                            type="button"
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                outfitPresetId: card.id,
                                outfitTint: card.topColor,
                                topColor: card.topColor,
                                bottomColor: card.bottomColor,
                                footwearColor: card.footwearColor,
                                accessoryColor: card.accessoryColor,
                                outfitFinish: card.outfitFinish,
                                showOutfitAccessories: card.showOutfitAccessories,
                              }))
                            }
                            className={`rounded-[3px] p-1.5 flex flex-col gap-1 text-right transition-all cursor-pointer backdrop-blur-md ${
                              active
                                ? `bg-white/28 ${activeCoralFrameClass}`
                                : 'bg-white/16 hover:bg-white/24 border border-white/40 border-b-2 border-b-white/80'
                            }`}
                          >
                            {/* Multi-Tone Garment Swatch Preview */}
                            <div className="w-full h-7 rounded-[2px] overflow-hidden flex border border-white/40 relative">
                              <span
                                className="flex-1 h-full"
                                style={{
                                  backgroundColor: topHex,
                                  backgroundImage: isOriginalCard
                                    ? 'linear-gradient(135deg, #F1F3F9 0%, #C5CCDB 100%)'
                                    : card.outfitFinish === 'silk'
                                      ? 'linear-gradient(135deg, rgba(255,255,255,0.28) 0%, transparent 55%, rgba(0,0,0,0.12) 100%)'
                                      : undefined,
                                }}
                              />
                              <span
                                className="w-[38%] h-full border-r border-white/25"
                                style={{ backgroundColor: bottomHex }}
                              />
                              <span
                                className="w-[18%] h-full border-r border-white/25"
                                style={{ backgroundColor: accHex }}
                              />
                            </div>
                            <span className="text-[9.5px] font-extrabold text-white truncate leading-tight drop-shadow-[0_1px_2px_rgba(15,18,32,0.55)]">
                              {card.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Collapsible Per-Piece Customizer */}
                    <div className="bg-white/15 backdrop-blur-md border border-white/30 rounded-[3px] p-2 space-y-2 drop-shadow-[0_1px_2px_rgba(15,18,32,0.3)]">
                      <button
                        type="button"
                        onClick={() => setIsPieceCustomizerOpen((v) => !v)}
                        className="w-full flex items-center justify-between text-[10px] font-extrabold text-white cursor-pointer"
                      >
                        <span>تخصيص القطع</span>
                        {isPieceCustomizerOpen ? (
                          <ChevronUp className="w-3.5 h-3.5 text-white/85" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5 text-white/85" />
                        )}
                      </button>

                      {isPieceCustomizerOpen && (
                        <div className="space-y-2 pt-0.5">
                          {/* 3-Piece Selector */}
                          <div className="grid grid-cols-2 gap-1">
                            {(
                              [
                                { id: 'top', label: 'العلوي' },
                                { id: 'bottom', label: 'السفلي' },
                                {
                                  id: 'footwear_accessory',
                                  label: 'الجوارب والإكسسوار',
                                  span2: true,
                                },
                              ] as {
                                id: OutfitPieceSelection;
                                label: string;
                                span2?: boolean;
                              }[]
                            ).map((piece) => {
                              const isPieceActive = selectedOutfitPiece === piece.id;
                              return (
                                <button
                                  key={piece.id}
                                  type="button"
                                  onClick={() => setSelectedOutfitPiece(piece.id)}
                                  className={`py-1 px-1.5 rounded-[2px] text-[9px] font-extrabold text-center transition-all cursor-pointer ${
                                    piece.span2 ? 'col-span-2' : ''
                                  } ${
                                    isPieceActive
                                      ? `bg-white/28 ${activeCoralFrameClass} text-white`
                                      : 'bg-white/10 hover:bg-white/20 border border-white/30 text-white/85'
                                  }`}
                                >
                                  {piece.label}
                                </button>
                              );
                            })}
                          </div>

                          {/* Curated Color Swatches + Custom Color Picker for Selected Piece */}
                          {(() => {
                            const activePieceHex =
                              selectedOutfitPiece === 'top'
                                ? draft.topColor
                                : selectedOutfitPiece === 'bottom'
                                  ? draft.bottomColor
                                  : draft.footwearColor;

                            const applyPieceColor = (hex: string) => {
                              setDraft((prev) => {
                                if (selectedOutfitPiece === 'top') {
                                  return {
                                    ...prev,
                                    outfitPresetId: 'custom',
                                    outfitTint: hex,
                                    topColor: hex,
                                  };
                                }
                                if (selectedOutfitPiece === 'bottom') {
                                  return {
                                    ...prev,
                                    outfitPresetId: 'custom',
                                    bottomColor: hex,
                                  };
                                }
                                return {
                                  ...prev,
                                  outfitPresetId: 'custom',
                                  footwearColor: hex,
                                  accessoryColor: hex,
                                };
                              });
                            };

                            return (
                              <div className="grid grid-cols-3 gap-1">
                                {OUTFIT_COLOR_SWATCHES.map((sw) => {
                                  const active = activePieceHex === sw.hex;
                                  return (
                                    <button
                                      key={sw.id}
                                      type="button"
                                      title={sw.label}
                                      onClick={() => applyPieceColor(sw.hex)}
                                      className={`h-7 rounded-[2px] flex items-center justify-center transition-all cursor-pointer ${
                                        active
                                          ? activeCoralFrameClass
                                          : 'border border-white/45 hover:border-white/85'
                                      }`}
                                      style={
                                        sw.hex === 'original'
                                          ? {
                                              background:
                                                'linear-gradient(135deg, #ECEEF5 0%, #B8C0D0 100%)',
                                            }
                                          : { backgroundColor: sw.hex }
                                      }
                                    >
                                      {sw.hex === 'original' && (
                                        <span className="text-[8.5px] font-extrabold text-zinc-800">
                                          أصلي
                                        </span>
                                      )}
                                    </button>
                                  );
                                })}

                                {/* Custom Color Tile */}
                                <label
                                  title="لون مخصص"
                                  className={`h-7 rounded-[2px] flex items-center justify-center cursor-pointer transition-all ${
                                    !OUTFIT_COLOR_SWATCHES.some(
                                      (s) => s.hex === activePieceHex
                                    )
                                      ? activeCoralFrameClass
                                      : 'border border-white/45 hover:border-white/85'
                                  }`}
                                  style={{
                                    backgroundColor:
                                      activePieceHex === 'original'
                                        ? '#6E2238'
                                        : activePieceHex,
                                  }}
                                >
                                  <Palette className="w-3.5 h-3.5 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]" />
                                  <input
                                    type="color"
                                    value={
                                      activePieceHex === 'original'
                                        ? '#6E2238'
                                        : activePieceHex
                                    }
                                    onChange={(e) => applyPieceColor(e.target.value)}
                                    className="sr-only"
                                  />
                                </label>
                              </div>
                            );
                          })()}

                          {/* Fabric Finish Pills */}
                          <div className="space-y-1 pt-0.5">
                            <span className="text-[9.5px] font-bold text-white block">
                              خامة القماش
                            </span>
                            <div className="grid grid-cols-2 gap-1">
                              {OUTFIT_FINISH_OPTIONS.map((fin) => {
                                const active = draft.outfitFinish === fin.id;
                                return (
                                  <button
                                    key={fin.id}
                                    type="button"
                                    onClick={() =>
                                      setDraft((prev) => ({
                                        ...prev,
                                        outfitFinish: fin.id,
                                      }))
                                    }
                                    className={`py-1 px-1.5 rounded-[2px] text-[9.5px] font-extrabold transition-all cursor-pointer ${
                                      active
                                        ? `bg-white/28 ${activeCoralFrameClass} text-white`
                                        : 'bg-white/10 hover:bg-white/20 border border-white/30 text-white/85'
                                    }`}
                                  >
                                    {fin.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Detachable Outfit Accessories Toggle */}
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          showOutfitAccessories: !prev.showOutfitAccessories,
                        }))
                      }
                      className={`w-full py-2 px-2 rounded-[3px] text-[9.5px] font-extrabold flex items-center justify-between gap-1 transition-all cursor-pointer backdrop-blur-md drop-shadow-[0_1px_2px_rgba(15,18,32,0.3)] ${
                        draft.showOutfitAccessories
                          ? `bg-white/25 ${activeCoralFrameClass} text-white`
                          : 'bg-white/15 border border-white/35 text-white/85'
                      }`}
                    >
                      <span className="truncate">إكسسوارات الزي</span>
                      <span
                        className={`w-3.5 h-3.5 rounded-full shrink-0 border ${
                          draft.showOutfitAccessories
                            ? 'bg-[#D47A6A] border-white'
                            : 'bg-transparent border-white/60'
                        }`}
                      />
                    </button>
                  </>
                )}
              </>
            )}

            {/* TAB 2 (2D): الشعر (2-Pill Sub-Tab: القصّات | الألوان) */}
            {activeTab === 'hair' && !ENABLE_3D_STUDIO && (
              <>
                <div
                  role="tablist"
                  aria-label="أقسام الشعر"
                  className="grid grid-cols-2 gap-0.5 p-0.5 rounded-[3px] bg-white/15 backdrop-blur-md border border-white/40 shrink-0"
                >
                  {(
                    [
                      { id: 'styles', label: 'القصّات' },
                      { id: 'colors', label: 'الألوان' },
                    ] as const
                  ).map((sub) => {
                    const active = hairSubTab === sub.id;
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setHairSubTab(sub.id)}
                        className={`py-1 px-1 rounded-[2px] text-[9.5px] font-extrabold whitespace-nowrap truncate transition-all cursor-pointer ${
                          active
                            ? 'bg-white/30 border border-[#D47A6A] text-white shadow-xs'
                            : 'border border-transparent text-white/80 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        {sub.label}
                      </button>
                    );
                  })}
                </div>

                {hairSubTab === 'styles' && (
                  <div className="grid grid-cols-2 gap-1.5">
                    {HAIR_STYLE_2D_OPTIONS.map((style) => {
                      const active = draft.hairStyle2D === style.id;
                      return (
                        <button
                          key={style.id}
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              hairStyle2D: style.id,
                            }))
                          }
                          className={`rounded-[3px] p-1 flex flex-col gap-1 text-right transition-all cursor-pointer backdrop-blur-md ${
                            active
                              ? `bg-white/28 ${activeCoralFrameClass}`
                              : 'bg-white/16 hover:bg-white/24 border border-white/40 border-b-2 border-b-white/80'
                          }`}
                        >
                          <div className="w-full aspect-square rounded-[2px] overflow-hidden bg-white/10">
                            <HairStylePreviewSvg
                              styleId={style.id}
                              hairColor={draft.hairColor}
                            />
                          </div>
                          <span className="text-[8.5px] font-extrabold text-white leading-tight line-clamp-2 drop-shadow-[0_1px_2px_rgba(15,18,32,0.55)]">
                            {style.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {hairSubTab === 'colors' && (
                  <div className="grid grid-cols-2 gap-2">
                    {HAIR_COLOR_SWATCHES.filter((sw) => sw.hex !== 'original').map(
                      (sw) => {
                        const active = draft.hairColor === sw.hex;
                        return (
                          <button
                            key={sw.id}
                            type="button"
                            title={sw.label}
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                hairColor: sw.hex,
                                hairTint: sw.hex,
                              }))
                            }
                            className={`aspect-square rounded-[2px] relative overflow-hidden flex items-center justify-center transition-all cursor-pointer ${
                              active
                                ? activeCoralFrameClass
                                : 'border border-white/40 hover:border-white/80'
                            }`}
                            style={getSilkyHairTileStyle(sw.hex)}
                          >
                            {active && (
                              <Check className="w-4 h-4 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]" />
                            )}
                          </button>
                        );
                      }
                    )}

                    {/* Custom Hair Color Square Tile */}
                    <label
                      title="لون مخصص"
                      className={`aspect-square rounded-[2px] relative overflow-hidden flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-all ${
                        !HAIR_COLOR_SWATCHES.some((s) => s.hex === draft.hairColor)
                          ? activeCoralFrameClass
                          : 'border border-white/40 hover:border-white/80'
                      }`}
                      style={getSilkyHairTileStyle(draft.hairColor || '#3A324C')}
                    >
                      <Palette className="w-3.5 h-3.5 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]" />
                      <span className="text-[9px] font-extrabold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]">
                        مخصص
                      </span>
                      <input
                        type="color"
                        value={
                          /^#[0-9a-fA-F]{6}$/.test(draft.hairColor)
                            ? draft.hairColor
                            : '#3A324C'
                        }
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            hairColor: e.target.value,
                            hairTint: e.target.value,
                          }))
                        }
                        className="sr-only"
                      />
                    </label>
                  </div>
                )}
              </>
            )}

            {/* TAB 2 (3D preserved): الشعر */}
            {activeTab === 'hair' && ENABLE_3D_STUDIO && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  {HAIR_COLOR_SWATCHES.map((sw) => {
                    const active = draft.hairTint === sw.hex;
                    return (
                      <button
                        key={sw.id}
                        type="button"
                        title={sw.label}
                        onClick={() =>
                          setDraft((prev) => ({ ...prev, hairTint: sw.hex }))
                        }
                        className={`aspect-square rounded-[2px] relative overflow-hidden flex items-center justify-center transition-all cursor-pointer ${
                          active
                            ? activeCoralFrameClass
                            : 'border border-white/40 hover:border-white/80'
                        }`}
                        style={getSilkyHairTileStyle(sw.hex)}
                      >
                        {sw.hex === 'original' && (
                          <span className="text-[10px] font-extrabold text-white drop-shadow-[0_1px_2px_rgba(15,18,32,0.55)]">
                            الأصلي
                          </span>
                        )}
                      </button>
                    );
                  })}

                  {/* Custom Hair Color Square Tile */}
                  <label
                    title="لون مخصص"
                    className={`aspect-square rounded-[2px] relative overflow-hidden flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-all ${
                      !HAIR_COLOR_SWATCHES.some((s) => s.hex === draft.hairTint)
                        ? activeCoralFrameClass
                        : 'border border-white/40 hover:border-white/80'
                    }`}
                    style={getSilkyHairTileStyle(
                      draft.hairTint === 'original' ? '#8E799B' : draft.hairTint
                    )}
                  >
                    <Palette className="w-3.5 h-3.5 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]" />
                    <span className="text-[9px] font-extrabold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]">
                      مخصص
                    </span>
                    <input
                      type="color"
                      value={
                        draft.hairTint === 'original' ? '#8E799B' : draft.hairTint
                      }
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          hairTint: e.target.value,
                        }))
                      }
                      className="sr-only"
                    />
                  </label>
                </div>

                {/* Blend Strength Frosted Glass Pill */}
                <div className="bg-white/15 backdrop-blur-md border border-white/30 rounded-[3px] px-2.5 py-2 space-y-1.5 drop-shadow-[0_1px_2px_rgba(15,18,32,0.3)]">
                  <div className="flex items-center justify-between text-[10px] font-bold text-white">
                    <span>قوة الدمج</span>
                    <span className="tabular-nums">
                      {Math.round(draft.hairBlend * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.15}
                    max={1}
                    step={0.05}
                    value={draft.hairBlend}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        hairBlend: parseFloat(e.target.value),
                      }))
                    }
                    className="w-full accent-[#D47A6A] h-1.5 cursor-pointer"
                  />
                </div>

                {/* Hair Shade / Highlight Tint Swatches */}
                <div className="bg-white/15 backdrop-blur-md border border-white/30 rounded-[3px] px-2 py-2 space-y-1.5 drop-shadow-[0_1px_2px_rgba(15,18,32,0.3)]">
                  <div className="flex items-center justify-between text-[9.5px] font-bold text-white">
                    <span>لون تظليل الخصلات</span>
                    <span className="text-white/80">
                      {HAIR_SHADE_SWATCHES.find((s) => s.id === draft.hairShadeTint)
                        ?.label || 'تلقائي'}
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {HAIR_SHADE_SWATCHES.map((shade) => {
                      const active = draft.hairShadeTint === shade.id;
                      return (
                        <button
                          key={shade.id}
                          type="button"
                          title={shade.label}
                          aria-label={shade.label}
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              hairShadeTint: shade.id,
                            }))
                          }
                          className={`aspect-square rounded-[2px] transition-all cursor-pointer ${
                            active
                              ? activeCoralFrameClass
                              : 'border border-white/45 hover:border-white/80'
                          }`}
                          style={{ background: shade.previewCss }}
                        />
                      );
                    })}
                  </div>
                </div>

                {/* Real 3D Hair Length Slider */}
                <div className="bg-white/15 backdrop-blur-md border border-white/30 rounded-[3px] px-2.5 py-2 space-y-1.5 drop-shadow-[0_1px_2px_rgba(15,18,32,0.3)]">
                  <div className="flex items-center justify-between text-[10px] font-bold text-white">
                    <span>طول الشعر</span>
                    <span className="tabular-nums">
                      {Math.round(draft.hairLength * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.82}
                    max={1.22}
                    step={0.02}
                    value={draft.hairLength}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        hairLength: parseFloat(e.target.value),
                      }))
                    }
                    className="w-full accent-[#D47A6A] h-1.5 cursor-pointer"
                  />
                </div>

                {/* Real 3D Hair Volume Slider */}
                <div className="bg-white/15 backdrop-blur-md border border-white/30 rounded-[3px] px-2.5 py-2 space-y-1.5 drop-shadow-[0_1px_2px_rgba(15,18,32,0.3)]">
                  <div className="flex items-center justify-between text-[10px] font-bold text-white">
                    <span>كثافة الشعر</span>
                    <span className="tabular-nums">
                      {Math.round(draft.hairVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.88}
                    max={1.18}
                    step={0.02}
                    value={draft.hairVolume}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        hairVolume: parseFloat(e.target.value),
                      }))
                    }
                    className="w-full accent-[#D47A6A] h-1.5 cursor-pointer"
                  />
                </div>

                {/* Hair Ribbon / Accessory Visibility Toggle */}
                <button
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      showHairRibbon: !prev.showHairRibbon,
                    }))
                  }
                  className={`w-full py-2 px-2 rounded-[3px] text-[9.5px] font-extrabold flex items-center justify-between gap-1 transition-all cursor-pointer backdrop-blur-md drop-shadow-[0_1px_2px_rgba(15,18,32,0.3)] ${
                    draft.showHairRibbon
                      ? `bg-white/25 ${activeCoralFrameClass} text-white`
                      : 'bg-white/15 border border-white/35 text-white/85'
                  }`}
                >
                  <span className="truncate">إخفاء/إظهار إكسسوار الشعر</span>
                  <span
                    className={`w-3.5 h-3.5 rounded-full shrink-0 border ${
                      draft.showHairRibbon
                        ? 'bg-[#D47A6A] border-white'
                        : 'bg-transparent border-white/60'
                    }`}
                  />
                </button>
              </>
            )}

            {/* TAB 3: العيون (Eye Shapes + Brows in 2D + Wide Horizontal Realistic Eye-Strip Previews + Custom Picker) */}
            {activeTab === 'eyes' && (
              <>
                {!ENABLE_3D_STUDIO && (
                  <>
                    {/* Eye Shape Cards */}
                    <div className="grid grid-cols-2 gap-1.5">
                      {EYE_SHAPE_2D_OPTIONS.map((shape) => {
                        const active = draft.eyeShape === shape.id;
                        return (
                          <button
                            key={shape.id}
                            type="button"
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                eyeShape: shape.id,
                              }))
                            }
                            className={`rounded-[3px] p-1 flex flex-col items-center gap-0.5 text-center transition-all cursor-pointer backdrop-blur-md ${
                              active
                                ? `bg-white/28 ${activeCoralFrameClass}`
                                : 'bg-white/16 hover:bg-white/24 border border-white/40 border-b-2 border-b-white/80'
                            }`}
                          >
                            <EyeShapePreviewSvg
                              shape={shape.id}
                              eyeColor={draft.eyeColor}
                            />
                            <span className="text-[8.5px] font-extrabold text-white leading-tight drop-shadow-[0_1px_2px_rgba(15,18,32,0.55)]">
                              {shape.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Eyebrow Style Selector */}
                    <div className="bg-white/15 backdrop-blur-md border border-white/30 rounded-[3px] p-1.5 space-y-1 drop-shadow-[0_1px_2px_rgba(15,18,32,0.3)]">
                      <span className="text-[9.5px] font-bold text-white block">
                        شكل الحواجب
                      </span>
                      <div className="grid grid-cols-3 gap-1">
                        {EYEBROW_STYLE_2D_OPTIONS.map((brow) => {
                          const active = draft.eyebrowStyle === brow.id;
                          return (
                            <button
                              key={brow.id}
                              type="button"
                              onClick={() =>
                                setDraft((prev) => ({
                                  ...prev,
                                  eyebrowStyle: brow.id,
                                }))
                              }
                              className={`py-1 px-1 rounded-[2px] text-[9px] font-extrabold text-center active:scale-95 transition-all duration-200 cursor-pointer ${
                                active
                                  ? `bg-white/28 ${activeCoralFrameClass} text-white`
                                  : 'bg-white/10 hover:bg-white/20 border border-white/30 text-white/85'
                              }`}
                            >
                              {brow.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Eyelash Style Selector (6 Styles) */}
                    <div className="bg-white/15 backdrop-blur-md border border-white/30 rounded-[3px] p-1.5 space-y-1.5 drop-shadow-[0_1px_2px_rgba(15,18,32,0.3)]">
                      <span className="text-[9.5px] font-bold text-white block">
                        شكل الرموش
                      </span>
                      <div className="grid grid-cols-2 gap-1">
                        {EYELASH_STYLE_2D_OPTIONS.map((lash) => {
                          const active = draft.eyelashStyle === lash.id;
                          return (
                            <button
                              key={lash.id}
                              type="button"
                              onClick={() =>
                                setDraft((prev) => ({
                                  ...prev,
                                  eyelashStyle: lash.id,
                                }))
                              }
                              className={`rounded-[3px] p-1 flex flex-col items-center gap-0.5 text-center active:scale-95 transition-all duration-200 cursor-pointer ${
                                active
                                  ? `bg-white/28 ${activeCoralFrameClass} text-white`
                                  : 'bg-white/12 hover:bg-white/22 border border-white/35 text-white/90'
                              }`}
                            >
                              <EyelashStylePreviewSvg styleId={lash.id} />
                              <span className="text-[8px] font-extrabold leading-tight line-clamp-1">
                                {lash.label}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </>
                )}

                <div className="flex flex-col gap-2">
                  {(ENABLE_3D_STUDIO
                    ? EYE_COLOR_SWATCHES
                    : EYE_COLOR_SWATCHES.filter((sw) => sw.hex !== 'original')
                  ).map((sw) => {
                    const active = ENABLE_3D_STUDIO
                      ? draft.eyeTint === sw.hex
                      : draft.eyeColor === sw.hex;
                    return (
                      <button
                        key={sw.id}
                        type="button"
                        title={sw.label}
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            eyeColor: sw.hex,
                            eyeTint: sw.hex,
                          }))
                        }
                        className={`w-full aspect-[2.3/1] rounded-[2px] overflow-hidden relative transition-all cursor-pointer ${
                          active
                            ? activeCoralFrameClass
                            : 'border border-white/25 border-b-[1.5px] border-b-white/80 hover:border-white/65'
                        }`}
                      >
                        <RealisticEyeStripSvg hex={sw.hex} uid={sw.id} />
                        <span className="pointer-events-none absolute bottom-1 right-1.5 text-[9.5px] font-bold text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]">
                          {sw.label}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Custom Eye Color Picker */}
                <label
                  className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-[3px] cursor-pointer drop-shadow-[0_1px_2px_rgba(15,18,32,0.3)] ${frostedPanelTileClass}`}
                >
                  <span className="text-[10px] font-bold text-white flex items-center gap-1">
                    <Palette className="w-3 h-3 text-white" />
                    <span>مخصص</span>
                  </span>
                  <input
                    type="color"
                    value={
                      draft.eyeColor && draft.eyeColor !== 'original'
                        ? draft.eyeColor
                        : '#3B6EC9'
                    }
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        eyeColor: e.target.value,
                        eyeTint: e.target.value,
                      }))
                    }
                    className="w-5 h-5 rounded-[2px] border-0 bg-transparent cursor-pointer p-0"
                  />
                </label>

                {/* LookAt Toggle */}
                <button
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({ ...prev, lookAt: !prev.lookAt }))
                  }
                  className={`w-full py-2 px-2.5 rounded-[3px] text-[10px] font-extrabold flex items-center justify-between gap-1 transition-all cursor-pointer backdrop-blur-md drop-shadow-[0_1px_2px_rgba(15,18,32,0.3)] ${
                    draft.lookAt
                      ? `bg-white/25 ${activeCoralFrameClass} text-white`
                      : 'bg-white/15 border border-white/35 text-white/85'
                  }`}
                >
                  <span className="truncate">تتبّع النظر</span>
                  <span
                    className={`w-3.5 h-3.5 rounded-full shrink-0 border ${
                      draft.lookAt
                        ? 'bg-[#D47A6A] border-white'
                        : 'bg-transparent border-white/60'
                    }`}
                  />
                </button>
              </>
            )}

            {/* TAB 4 (2D): الوجه (Skin Swatches + Live Proportion Sliders + Expressions & Details) */}
            {activeTab === 'face' && !ENABLE_3D_STUDIO && (
              <>
                {/* 6 Curated Natural Skin Swatches */}
                <div className="bg-white/15 backdrop-blur-md border border-white/30 rounded-[3px] p-2 space-y-1.5 drop-shadow-[0_1px_2px_rgba(15,18,32,0.3)]">
                  <span className="text-[10px] font-bold text-white block">
                    لون البشرة
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {SKIN_TONE_2D_SWATCHES.map((tone) => {
                      const active =
                        resolve2DSkinToneHex(draft.skinTone) === tone.hex;
                      return (
                        <button
                          key={tone.id}
                          type="button"
                          title={tone.label}
                          aria-label={tone.label}
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              skinTone: tone.hex,
                            }))
                          }
                          className={`h-7 rounded-[2px] flex items-center justify-center active:scale-95 transition-all duration-200 cursor-pointer ${
                            active
                              ? activeCoralFrameClass
                              : 'border border-white/50 hover:border-white'
                          }`}
                          style={{ backgroundColor: tone.hex }}
                        >
                          {active && (
                            <Check className="w-3.5 h-3.5 text-[#3B2622] drop-shadow-[0_1px_1px_rgba(255,255,255,0.85)]" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Head & Jawline Shape Selector (5 Sculpted Silhouettes) */}
                <div className="bg-white/15 backdrop-blur-md border border-white/30 rounded-[3px] p-1.5 space-y-1.5 drop-shadow-[0_1px_2px_rgba(15,18,32,0.3)]">
                  <span className="text-[10px] font-bold text-white block">
                    شكل الوجه والفك
                  </span>
                  <div className="grid grid-cols-2 gap-1">
                    {HEAD_SHAPE_2D_OPTIONS.map((hs, idx) => {
                      const active = draft.headShape === hs.id;
                      return (
                        <button
                          key={hs.id}
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              headShape: hs.id,
                            }))
                          }
                          className={`rounded-[3px] p-1 flex flex-col items-center gap-0.5 text-center active:scale-95 transition-all duration-200 cursor-pointer ${
                            idx === 4 ? 'col-span-2' : ''
                          } ${
                            active
                              ? `bg-white/28 ${activeCoralFrameClass} text-white`
                              : 'bg-white/12 hover:bg-white/22 border border-white/35 text-white/90'
                          }`}
                        >
                          <HeadShapePreviewSvg
                            shape={hs.id}
                            skinHex={draft.skinTone}
                          />
                          <span className="text-[8px] font-extrabold leading-tight line-clamp-1">
                            {hs.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Real-Time Proportion Sliders */}
                <div className="bg-white/15 backdrop-blur-md border border-white/30 rounded-[3px] px-2.5 py-2 space-y-1.5 drop-shadow-[0_1px_2px_rgba(15,18,32,0.3)]">
                  <div className="flex items-center justify-between text-[10px] font-bold text-white">
                    <span>عرض الوجه</span>
                    <span className="tabular-nums">
                      {Math.round(draft.faceWidth * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.85}
                    max={1.15}
                    step={0.01}
                    value={draft.faceWidth}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        faceWidth: parseFloat(e.target.value),
                      }))
                    }
                    className="w-full accent-[#D47A6A] h-1.5 cursor-pointer"
                  />
                </div>

                <div className="bg-white/15 backdrop-blur-md border border-white/30 rounded-[3px] px-2.5 py-2 space-y-1.5 drop-shadow-[0_1px_2px_rgba(15,18,32,0.3)]">
                  <div className="flex items-center justify-between text-[10px] font-bold text-white">
                    <span>حجم العيون</span>
                    <span className="tabular-nums">
                      {Math.round(draft.eyeSize * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.8}
                    max={1.2}
                    step={0.01}
                    value={draft.eyeSize}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        eyeSize: parseFloat(e.target.value),
                      }))
                    }
                    className="w-full accent-[#D47A6A] h-1.5 cursor-pointer"
                  />
                </div>

                <div className="bg-white/15 backdrop-blur-md border border-white/30 rounded-[3px] px-2.5 py-2 space-y-1.5 drop-shadow-[0_1px_2px_rgba(15,18,32,0.3)]">
                  <div className="flex items-center justify-between text-[9.5px] font-bold text-white">
                    <span>المسافة بين العيون</span>
                    <span className="tabular-nums">
                      {Math.round(draft.eyeSpacing * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.85}
                    max={1.15}
                    step={0.01}
                    value={draft.eyeSpacing}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        eyeSpacing: parseFloat(e.target.value),
                      }))
                    }
                    className="w-full accent-[#D47A6A] h-1.5 cursor-pointer"
                  />
                </div>

                {/* 6 Anime Expressions */}
                <div className="grid grid-cols-2 gap-1.5">
                  {EXPRESSION_2D_OPTIONS.map((ex) => {
                    const active = draft.expression === ex.id;
                    return (
                      <button
                        key={ex.id}
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({ ...prev, expression: ex.id }))
                        }
                        className={`py-1.5 px-1.5 rounded-[3px] text-[10px] font-extrabold text-center transition-all cursor-pointer backdrop-blur-md drop-shadow-[0_1px_2px_rgba(15,18,32,0.3)] ${
                          active
                            ? `bg-white/28 ${activeCoralFrameClass} text-white`
                            : 'bg-white/18 hover:bg-white/25 border border-white/40 border-b-2 border-b-white/85 text-white'
                        }`}
                      >
                        {ex.label}
                      </button>
                    );
                  })}
                </div>

                {/* Nose Style Selector */}
                <div className="bg-white/15 backdrop-blur-md border border-white/30 rounded-[3px] p-1.5 space-y-1 drop-shadow-[0_1px_2px_rgba(15,18,32,0.3)]">
                  <span className="text-[9.5px] font-bold text-white block">
                    شكل الأنف
                  </span>
                  <div className="grid grid-cols-3 gap-1">
                    {NOSE_STYLE_2D_OPTIONS.map((n) => {
                      const active = draft.noseStyle === n.id;
                      return (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({ ...prev, noseStyle: n.id }))
                          }
                          className={`py-1 px-1 rounded-[2px] text-[9px] font-extrabold text-center transition-all cursor-pointer ${
                            active
                              ? `bg-white/28 ${activeCoralFrameClass} text-white`
                              : 'bg-white/10 hover:bg-white/20 border border-white/30 text-white/85'
                          }`}
                        >
                          {n.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Cheek Blush Toggle */}
                <button
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      blushEnabled: !prev.blushEnabled,
                    }))
                  }
                  className={`w-full py-2 px-2.5 rounded-[3px] text-[10px] font-extrabold flex items-center justify-between gap-1 transition-all cursor-pointer backdrop-blur-md drop-shadow-[0_1px_2px_rgba(15,18,32,0.3)] ${
                    draft.blushEnabled
                      ? `bg-white/25 ${activeCoralFrameClass} text-white`
                      : 'bg-white/15 border border-white/35 text-white/85'
                  }`}
                >
                  <span className="truncate">احمرار الخدود</span>
                  <span
                    className={`w-3.5 h-3.5 rounded-full shrink-0 border ${
                      draft.blushEnabled
                        ? 'bg-[#D47A6A] border-white'
                        : 'bg-transparent border-white/60'
                    }`}
                  />
                </button>
              </>
            )}

            {/* TAB 4 (3D preserved): الملامح */}
            {activeTab === 'face' && ENABLE_3D_STUDIO && (
              <>
                <div className="grid grid-cols-2 gap-1.5">
                  {EXPRESSION_OPTIONS.map((ex, idx) => {
                    const active = draft.expression === ex.id;
                    return (
                      <button
                        key={ex.id}
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({ ...prev, expression: ex.id }))
                        }
                        className={`py-2 px-1.5 rounded-[3px] text-[10.5px] font-extrabold text-center transition-all cursor-pointer backdrop-blur-md drop-shadow-[0_1px_2px_rgba(15,18,32,0.3)] ${
                          idx === 0 ? 'col-span-2' : ''
                        } ${
                          active
                            ? `bg-white/28 ${activeCoralFrameClass} text-white`
                            : 'bg-white/18 hover:bg-white/25 border border-white/40 border-b-2 border-b-white/85 text-white'
                        }`}
                      >
                        {ex.label}
                      </button>
                    );
                  })}
                </div>

                {/* Smile Intensity Slider */}
                <div className="bg-white/15 backdrop-blur-md border border-white/30 rounded-[3px] px-2.5 py-2 space-y-1.5 drop-shadow-[0_1px_2px_rgba(15,18,32,0.3)]">
                  <div className="flex items-center justify-between text-[10px] font-bold text-white">
                    <span>درجة الابتسامة</span>
                    <span className="tabular-nums">
                      {Math.round(draft.smile * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={draft.smile}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        smile: parseFloat(e.target.value),
                      }))
                    }
                    className="w-full accent-[#D47A6A] h-1.5 cursor-pointer"
                  />
                </div>

                {/* Mouth Open (aa/a) Slider */}
                <div className="bg-white/15 backdrop-blur-md border border-white/30 rounded-[3px] px-2.5 py-2 space-y-1.5 drop-shadow-[0_1px_2px_rgba(15,18,32,0.3)]">
                  <div className="flex items-center justify-between text-[10px] font-bold text-white">
                    <span>فتح الفم</span>
                    <span className="tabular-nums">
                      {Math.round(draft.mouthOpen * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={draft.mouthOpen}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        mouthOpen: parseFloat(e.target.value),
                      }))
                    }
                    className="w-full accent-[#D47A6A] h-1.5 cursor-pointer"
                  />
                </div>

                {/* Right Wink Slider */}
                <div className="bg-white/15 backdrop-blur-md border border-white/30 rounded-[3px] px-2.5 py-2 space-y-1.5 drop-shadow-[0_1px_2px_rgba(15,18,32,0.3)]">
                  <div className="flex items-center justify-between text-[10px] font-bold text-white">
                    <span>غمزة يمنى</span>
                    <span className="tabular-nums">
                      {Math.round(draft.winkRight * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={draft.winkRight}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        winkRight: parseFloat(e.target.value),
                      }))
                    }
                    className="w-full accent-[#D47A6A] h-1.5 cursor-pointer"
                  />
                </div>

                {/* Left Wink Slider */}
                <div className="bg-white/15 backdrop-blur-md border border-white/30 rounded-[3px] px-2.5 py-2 space-y-1.5 drop-shadow-[0_1px_2px_rgba(15,18,32,0.3)]">
                  <div className="flex items-center justify-between text-[10px] font-bold text-white">
                    <span>غمزة يسرى</span>
                    <span className="tabular-nums">
                      {Math.round(draft.winkLeft * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={draft.winkLeft}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        winkLeft: parseFloat(e.target.value),
                      }))
                    }
                    className="w-full accent-[#D47A6A] h-1.5 cursor-pointer"
                  />
                </div>

                {/* Subtle Skin Warmth Presets */}
                <div className="bg-white/15 backdrop-blur-md border border-white/30 rounded-[3px] px-2 py-2 space-y-1.5 drop-shadow-[0_1px_2px_rgba(15,18,32,0.3)]">
                  <span className="text-[10px] font-bold text-white block">
                    دفء لون البشرة
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {SKIN_TONE_PRESETS.map((tone) => {
                      const active = draft.skinTone === tone.id;
                      return (
                        <button
                          key={tone.id}
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({ ...prev, skinTone: tone.id }))
                          }
                          className={`py-1.5 px-1.5 rounded-[2px] flex items-center justify-center gap-1 text-[9.5px] font-extrabold transition-all cursor-pointer ${
                            active
                              ? `bg-white/28 ${activeCoralFrameClass} text-white`
                              : 'bg-white/12 hover:bg-white/20 border border-white/35 text-white'
                          }`}
                        >
                          <span
                            className="w-3 h-3 rounded-full shrink-0 border border-white/70"
                            style={{ backgroundColor: tone.previewHex }}
                          />
                          <span>{tone.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {/* TAB 5: الإضاءة (Backdrops + Light Intensity + Title + Founder Studio BGM) */}
            {activeTab === 'lighting' && (
              <>
                <div className="flex flex-col gap-1.5">
                  {STUDIO_BACKDROPS.map((bg) => {
                    const active = draft.backdrop === bg.id;
                    return (
                      <button
                        key={bg.id}
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({ ...prev, backdrop: bg.id }))
                        }
                        className={`w-full p-2 rounded-[3px] flex items-center gap-2 transition-all cursor-pointer backdrop-blur-md drop-shadow-[0_1px_2px_rgba(15,18,32,0.3)] ${
                          active
                            ? `bg-white/28 ${activeCoralFrameClass} text-white`
                            : 'bg-white/18 hover:bg-white/25 border border-white/40 border-b-2 border-b-white/85 text-white'
                        }`}
                      >
                        <span
                          className="w-5 h-5 rounded-full shrink-0 border border-white/50 shadow-xs"
                          style={{ background: bg.swatchCss }}
                        />
                        <span className="text-[10.5px] font-extrabold truncate">
                          {bg.shortLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="bg-white/15 backdrop-blur-md border border-white/30 rounded-[3px] px-2.5 py-2 space-y-1.5 drop-shadow-[0_1px_2px_rgba(15,18,32,0.3)]">
                  <div className="flex items-center justify-between text-[10px] font-bold text-white">
                    <span>شدة الإضاءة</span>
                    <span className="tabular-nums">
                      {Math.round(draft.lightIntensity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.65}
                    max={1.45}
                    step={0.05}
                    value={draft.lightIntensity}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        lightIntensity: parseFloat(e.target.value),
                      }))
                    }
                    className="w-full accent-[#D47A6A] h-1.5 cursor-pointer"
                  />
                </div>

                <div className="bg-white/15 backdrop-blur-md border border-white/30 rounded-[3px] px-2.5 py-2 space-y-1 drop-shadow-[0_1px_2px_rgba(15,18,32,0.3)]">
                  <label className="text-[10px] font-bold text-white block">
                    لقب الشخصية
                  </label>
                  <input
                    type="text"
                    maxLength={28}
                    placeholder="اختياري..."
                    value={draft.title}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, title: e.target.value }))
                    }
                    className="w-full h-8 px-2 rounded-[2px] bg-black/25 border border-white/25 text-[10.5px] font-bold text-white placeholder:text-white/60 focus:outline-none focus:border-[#D47A6A]"
                  />
                </div>

                {/* Founder-Only Studio BGM Upload */}
                {isFounder && (
                  <div className="pt-1.5 border-t border-white/25 space-y-1.5 drop-shadow-[0_1px_2px_rgba(15,18,32,0.35)]">
                    <span className="text-[10px] font-extrabold text-white block leading-snug">
                      موسيقى الاستوديو التلقائية
                    </span>
                    <input
                      ref={bgmFileInputRef}
                      type="file"
                      accept="audio/*,video/mp4,video/quicktime"
                      className="hidden"
                      onChange={(e) => {
                        const picked = e.target.files?.[0] || null;
                        void handleFounderUploadBgm(picked);
                      }}
                    />
                    <button
                      type="button"
                      disabled={isUploadingBgm}
                      onClick={() => bgmFileInputRef.current?.click()}
                      className={`w-full py-2 px-2 rounded-[3px] text-[9.5px] font-extrabold flex flex-col items-center justify-center gap-1 text-center leading-tight active:scale-95 transition-all cursor-pointer disabled:opacity-60 ${frostedPanelTileClass}`}
                    >
                      {isUploadingBgm ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                          <span>جاري الرفع...</span>
                        </>
                      ) : (
                        <>
                          <Music className="w-3.5 h-3.5 text-white" />
                          <span>🎵 رفع موسيقى / فيديو (MP3/MP4)</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </aside>
      )}

      {/* Slim Translucent Pearl-Glass Bottom Tab Strip */}
      {!isHudHidden && (
        <nav
          aria-label="أقسام استوديو الشخصيات"
          className="fixed bottom-[max(14px,env(safe-area-inset-bottom))] inset-x-0 z-30 flex justify-center px-3 pointer-events-none"
        >
          <div
            className="pointer-events-auto flex items-center gap-1 p-1.5 rounded-full max-w-full overflow-x-auto scroll-smooth bg-black/25 backdrop-blur-xl border border-white/30 shadow-sm"
            style={{ scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch' }}
          >
            {STUDIO_TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`h-9 px-3 rounded-full text-[11.5px] font-extrabold flex items-center gap-1.5 shrink-0 active:scale-95 transition-all duration-200 cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-white/25 border border-white/60 text-white shadow-sm'
                      : 'border border-transparent text-white/80 hover:bg-white/12 hover:text-white'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Founder-Only VRM Upload Dialog */}
      {isFounder && isUploadOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-[340px] rounded-[26px] bg-[#131520] border border-white/15 p-5 text-white shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#7C3AED] to-[#EC4899] flex items-center justify-center">
                  <Upload className="w-4 h-4 text-white" />
                </span>
                <div>
                  <h3 className="text-[14px] font-extrabold">
                    إضافة مجسم VRM جديد
                  </h3>
                  <p className="text-[10.5px] text-zinc-400">
                    متاح لجميع مستخدمي التطبيق فور الرفع
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isUploadingVrm}
                onClick={() => setIsUploadOpen(false)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                  اسم المجسم
                </label>
                <input
                  type="text"
                  value={uploadName}
                  onChange={(e) => setUploadName(e.target.value)}
                  placeholder="مثال: ساكورا 3D"
                  maxLength={28}
                  className="w-full h-10 px-3 rounded-xl bg-white/[0.07] border border-white/15 text-[13px] font-bold text-white placeholder:text-zinc-500 focus:outline-none focus:border-fuchsia-400"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                  التصنيف
                </label>
                <input
                  type="text"
                  value={uploadTag}
                  onChange={(e) => setUploadTag(e.target.value)}
                  placeholder="مثال: حصري / كلاسيكي"
                  maxLength={18}
                  className="w-full h-10 px-3 rounded-xl bg-white/[0.07] border border-white/15 text-[13px] font-bold text-white placeholder:text-zinc-500 focus:outline-none focus:border-fuchsia-400"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                  ملف المجسم (.vrm)
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".vrm,application/octet-stream"
                  onChange={(e) => {
                    const picked = e.target.files?.[0] || null;
                    setUploadFile(picked);
                    if (picked && !uploadName.trim()) {
                      setUploadName(picked.name.replace(/\.vrm$/i, '').slice(0, 24));
                    }
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full h-11 px-3 rounded-xl border border-dashed border-fuchsia-400/50 bg-fuchsia-500/10 hover:bg-fuchsia-500/18 text-[12px] font-bold text-fuchsia-200 flex items-center justify-center gap-2 cursor-pointer truncate"
                >
                  <Upload className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    {uploadFile ? uploadFile.name : 'اختر ملف .vrm من جهازك'}
                  </span>
                </button>
              </div>
            </div>

            <button
              type="button"
              disabled={isUploadingVrm || !uploadFile || !uploadName.trim()}
              onClick={() => void handleFounderUploadVrm()}
              className="w-full h-11 rounded-2xl bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#EC4899] text-white text-[13px] font-extrabold flex items-center justify-center gap-2 active:scale-[0.98] transition-transform cursor-pointer disabled:opacity-50"
            >
              {isUploadingVrm ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري رفع المجسم...</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  <span>رفع وإضافة للمكتبة</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Founder-Only Per-Character Outfit VRM Upload Dialog */}
      {isFounder && isOutfitUploadOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-[340px] rounded-[26px] bg-[#131520] border border-white/15 p-5 text-white shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#D47A6A] to-[#EC4899] flex items-center justify-center">
                  <Shirt className="w-4 h-4 text-white" />
                </span>
                <div>
                  <h3 className="text-[14px] font-extrabold">
                    إضافة زي 3D للشخصية
                  </h3>
                  <p className="text-[10.5px] text-zinc-400">
                    مرتبط بـ{' '}
                    {models.find((m) => m.id === draft.modelId)?.name ||
                      draft.modelId}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isUploadingOutfitVrm}
                onClick={() => setIsOutfitUploadOpen(false)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                  اسم الزي
                </label>
                <input
                  type="text"
                  value={outfitUploadName}
                  onChange={(e) => setOutfitUploadName(e.target.value)}
                  placeholder="مثال: فستان سهرة لؤلؤي"
                  maxLength={28}
                  className="w-full h-10 px-3 rounded-xl bg-white/[0.07] border border-white/15 text-[13px] font-bold text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#D47A6A]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                  التصنيف
                </label>
                <input
                  type="text"
                  value={outfitUploadTag}
                  onChange={(e) => setOutfitUploadTag(e.target.value)}
                  placeholder="مثال: سهرة / رسمي"
                  maxLength={18}
                  className="w-full h-10 px-3 rounded-xl bg-white/[0.07] border border-white/15 text-[13px] font-bold text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#D47A6A]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                  ملف الزي (.vrm)
                </label>
                <input
                  ref={outfitFileInputRef}
                  type="file"
                  accept=".vrm,application/octet-stream"
                  onChange={(e) => {
                    const picked = e.target.files?.[0] || null;
                    setOutfitUploadFile(picked);
                    if (picked && !outfitUploadName.trim()) {
                      setOutfitUploadName(
                        picked.name.replace(/\.vrm$/i, '').slice(0, 24)
                      );
                    }
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => outfitFileInputRef.current?.click()}
                  className="w-full h-11 px-3 rounded-xl border border-dashed border-[#D47A6A]/55 bg-[#D47A6A]/10 hover:bg-[#D47A6A]/18 text-[12px] font-bold text-[#F3B1A4] flex items-center justify-center gap-2 cursor-pointer truncate"
                >
                  <Upload className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    {outfitUploadFile
                      ? outfitUploadFile.name
                      : 'اختر ملف .vrm من جهازك'}
                  </span>
                </button>
              </div>
            </div>

            <button
              type="button"
              disabled={
                isUploadingOutfitVrm ||
                !outfitUploadFile ||
                !outfitUploadName.trim()
              }
              onClick={() => void handleFounderUploadOutfitVrm()}
              className="w-full h-11 rounded-2xl bg-gradient-to-r from-[#D47A6A] via-[#C026D3] to-[#7C3AED] text-white text-[13px] font-extrabold flex items-center justify-center gap-2 active:scale-[0.98] transition-transform cursor-pointer disabled:opacity-50"
            >
              {isUploadingOutfitVrm ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري رفع الزي...</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  <span>رفع وربط الزي بالشخصية</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>,
    document.body
  );
};

export default CharacterStudioModal;
