import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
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
  getStudioBackdrop,
  resolve2DSkinToneHex,
} from '../lib/characterStudio';
import { Anime2DViewProps } from './anime2d/types';
import {
  BISHO_PALETTE,
  BishoBrandDefs,
  BishoMiniEmblem,
  BishoWordmark,
} from './anime2d/BishoBrandParts';
import { FrontThreeQuarterView } from './anime2d/FrontThreeQuarterView';
import { SideProfileView } from './anime2d/SideProfileView';
import { BackThreeQuarterView } from './anime2d/BackThreeQuarterView';
import { BackView } from './anime2d/BackView';

export { BishoMiniEmblem, BishoWordmark };

export type CameraFocus2D = 'full' | 'hair' | 'face';

export interface BishoAnime2DProps {
  config: CharacterConfig;
  cameraFocus?: CameraFocus2D;
  isZoomed?: boolean;
  studioSideOffset?: boolean;
  profileHeadroomOffset?: boolean;
  interactive?: boolean;
  className?: string;
}

// ============================================================================
// Color Math & Colored Fine Lineart Palette Helpers
// ============================================================================

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function parseHex(hex: string, fallback = '#3A324C'): [number, number, number] {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : fallback;
  return [
    parseInt(clean.slice(1, 3), 16),
    parseInt(clean.slice(3, 5), 16),
    parseInt(clean.slice(5, 7), 16),
  ];
}

function toHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [clampByte(r), clampByte(g), clampByte(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

function mixHex(hexA: string, hexB: string, t: number): string {
  const [r1, g1, b1] = parseHex(hexA);
  const [r2, g2, b2] = parseHex(hexB);
  const k = Math.max(0, Math.min(1, t));
  return toHex(r1 + (r2 - r1) * k, g1 + (g2 - g1) * k, b1 + (b2 - b1) * k);
}

function darkenHex(hex: string, amount: number): string {
  return mixHex(hex, '#181022', amount);
}

function lightenHex(hex: string, amount: number): string {
  return mixHex(hex, '#FFF9FB', amount);
}

function buildHairPalette(rawHex: string) {
  const base =
    rawHex && rawHex !== 'original' && /^#[0-9a-fA-F]{6}$/.test(rawHex)
      ? rawHex
      : '#3A324C';
  return {
    base,
    shadow: darkenHex(mixHex(base, '#241B38', 0.24), 0.2),
    deep: darkenHex(base, 0.38),
    line: darkenHex(base, 0.35),
    highlight: lightenHex(mixHex(base, '#FFF5F8', 0.35), 0.42),
    rim: lightenHex(base, 0.26),
  };
}

function buildClothPalette(rawHex: string, fallback = '#23293F') {
  const base = /^#[0-9a-fA-F]{6}$/.test(rawHex) ? rawHex : fallback;
  return {
    base,
    shadow: darkenHex(mixHex(base, '#171528', 0.18), 0.22),
    deep: darkenHex(base, 0.42),
    line: darkenHex(base, 0.35),
    highlight: lightenHex(base, 0.25),
  };
}

// Front Head Contour scaled cleanly to full-body 360x720 coordinates (center X=180)
function getHeadContourPathFull(shape: HeadShape2DId): string {
  switch (shape) {
    case 'anime_vline':
      return 'M 134 114 C 134 76, 156 68, 180 68 C 204 68, 226 76, 226 114 C 226 144, 216 164, 200 180 C 190 190, 184 195, 180 195 C 176 195, 170 190, 160 180 C 144 164, 134 144, 134 114 Z';
    case 'soft_cute':
      return 'M 132 116 C 132 76, 156 68, 180 68 C 204 68, 228 76, 228 116 C 228 148, 219 172, 204 184 C 194 192, 186 193, 180 193 C 174 193, 166 192, 156 184 C 141 172, 132 148, 132 116 Z';
    case 'round_sweet':
      return 'M 130 118 C 130 76, 156 68, 180 68 C 204 68, 230 76, 230 118 C 231 152, 220 174, 205 185 C 195 192, 186 192, 180 192 C 174 192, 165 192, 155 185 C 140 174, 129 152, 130 118 Z';
    case 'heart_chic':
      return 'M 130 112 C 130 76, 156 68, 180 68 C 204 68, 230 76, 230 112 C 230 144, 216 167, 200 181 C 190 190, 184 194, 180 194 C 176 194, 170 190, 160 181 C 144 167, 130 144, 130 112 Z';
    case 'classic_oval':
    default:
      return 'M 133 115 C 133 76, 156 68, 180 68 C 204 68, 227 76, 227 115 C 227 146, 217 169, 202 182 C 192 191, 185 194, 180 194 C 175 194, 168 191, 158 182 C 143 169, 133 146, 133 115 Z';
  }
}

function getHeadContourPathPreview(shape: HeadShape2DId): string {
  switch (shape) {
    case 'anime_vline':
      return 'M 137 144 C 137 95, 168 88, 200 88 C 232 88, 263 95, 263 144 C 263 185, 250 214, 229 238 C 215 253, 206 261, 200 261 C 194 261, 185 253, 171 238 C 150 214, 137 185, 137 144 Z';
    case 'soft_cute':
      return 'M 135 147 C 135 96, 168 88, 200 88 C 232 88, 265 96, 265 147 C 266 192, 254 226, 234 244 C 221 255, 209 257, 200 257 C 191 257, 179 255, 166 244 C 146 226, 134 192, 135 147 Z';
    case 'round_sweet':
      return 'M 133 149 C 133 96, 167 88, 200 88 C 233 88, 267 96, 267 149 C 268 197, 255 229, 234 245 C 222 254, 209 255, 200 255 C 191 255, 178 254, 166 245 C 145 229, 132 197, 133 149 Z';
    case 'heart_chic':
      return 'M 133 143 C 133 95, 167 88, 200 88 C 233 88, 267 95, 267 143 C 267 186, 250 218, 228 240 C 214 254, 206 260, 200 260 C 194 260, 186 254, 172 240 C 150 218, 133 186, 133 143 Z';
    case 'classic_oval':
    default:
      return 'M 136 146 C 136 96, 168 88, 200 88 C 232 88, 264 96, 264 146 C 264 190, 251 222, 231 242 C 218 255, 208 259, 200 259 C 192 259, 182 255, 169 242 C 149 222, 136 190, 136 146 Z';
  }
}

// ============================================================================
// Reusable Mini SVG Previews for Studio Cards
// ============================================================================

export const HeadShapePreviewSvg: React.FC<{
  shape: HeadShape2DId;
  skinHex: string;
}> = ({ shape, skinHex }) => {
  const skin = resolve2DSkinToneHex(skinHex);
  const line = mixHex(darkenHex(skin, 0.52), '#5A3A34', 0.68);
  const path = getHeadContourPathPreview(shape);

  return (
    <svg viewBox="120 80 160 190" className="w-full h-11 block" aria-hidden="true">
      <path d={path} fill={skin} stroke={line} strokeWidth="3.2" strokeLinejoin="round" />
      <path
        d="M 164 180 Q 178 186 186 182 M 236 180 Q 222 186 214 182"
        fill="none"
        stroke={line}
        strokeWidth="2.2"
        strokeLinecap="round"
        opacity="0.4"
      />
      <path
        d="M 190 226 Q 200 232 210 226"
        fill="none"
        stroke={line}
        strokeWidth="2.4"
        strokeLinecap="round"
        opacity="0.55"
      />
    </svg>
  );
};

export const HairStylePreviewSvg: React.FC<{
  styleId: HairStyle2DId;
  hairColor: string;
}> = ({ styleId, hairColor }) => {
  const pal = buildHairPalette(hairColor);
  const skinLine = '#5A3A34';

  return (
    <svg viewBox="0 0 100 110" className="w-full h-full block" aria-hidden="true">
      <path
        d="M 24 110 C 26 88, 37 81, 44 79 L 44 70 L 56 70 L 56 79 C 63 81, 74 88, 76 110 Z"
        fill="#FFFFFF"
        fillOpacity="0.22"
      />
      {styleId === 'side_ponytail' && (
        <path
          d="M 64 42 C 79 44, 86 64, 80 94 C 76 88, 72 86, 68 96 C 65 82, 66 64, 60 52 Z"
          fill={pal.deep}
          stroke={pal.line}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      )}
      {styleId === 'long_silky' && (
        <path
          d="M 27 42 C 21 62, 21 88, 25 104 L 75 104 C 79 88, 79 62, 73 42 C 70 20, 30 20, 27 42 Z"
          fill={pal.deep}
          stroke={pal.line}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      )}
      {styleId === 'sleek_bob' && (
        <path
          d="M 26 42 C 22 60, 25 75, 34 80 L 66 80 C 75 75, 78 60, 74 42 C 71 20, 29 20, 26 42 Z"
          fill={pal.deep}
          stroke={pal.line}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      )}
      {styleId === 'twin_tails' && (
        <g fill={pal.deep} stroke={pal.line} strokeWidth="1.5" strokeLinejoin="round">
          <path d="M 28 38 C 12 42, 8 68, 15 98 C 21 90, 24 82, 26 62 Z" />
          <path d="M 72 38 C 88 42, 92 68, 85 98 C 79 90, 76 82, 74 62 Z" />
        </g>
      )}
      {styleId === 'royal_bun' && (
        <g>
          <ellipse cx="50" cy="21" rx="14" ry="11" fill={pal.base} stroke={pal.line} strokeWidth="1.5" />
          <path d="M 38 22 Q 50 16 62 22" fill="none" stroke={pal.highlight} strokeWidth="2" strokeLinecap="round" />
        </g>
      )}
      {styleId === 'wavy_classic' && (
        <path
          d="M 27 40 C 17 54, 24 68, 19 82 C 16 92, 22 100, 28 103 L 72 103 C 78 100, 84 92, 81 82 C 76 68, 83 54, 73 40 C 69 20, 31 20, 27 40 Z"
          fill={pal.deep}
          stroke={pal.line}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      )}
      {styleId === 'wolf_cut' && (
        <path
          d="M 26 38 C 20 55, 22 68, 16 80 L 29 77 L 26 92 L 74 92 L 71 77 L 84 80 C 78 68, 80 55, 74 38 C 70 19, 30 19, 26 38 Z"
          fill={pal.deep}
          stroke={pal.line}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      )}
      <path
        d="M 33 48 C 33 30, 67 30, 67 48 C 67 64, 59 75, 50 76 C 41 75, 33 64, 33 48 Z"
        fill="#FCE3D7"
        stroke={skinLine}
        strokeWidth="1.4"
      />
      <path
        d={
          styleId === 'short_layered'
            ? 'M 27 50 C 26 26, 40 20, 50 20 C 60 20, 74 26, 73 50 C 68 42, 62 40, 57 49 C 54 41, 48 41, 44 50 C 39 40, 33 42, 27 50 Z'
            : styleId === 'wolf_cut'
              ? 'M 26 54 C 24 26, 39 19, 50 19 C 61 19, 76 26, 74 54 C 71 66, 68 72, 65 77 C 66 64, 67 50, 65 44 C 59 40, 54 44, 51 51 C 47 41, 41 40, 35 45 C 33 52, 34 65, 35 77 C 31 70, 28 63, 26 54 Z'
              : 'M 28 52 C 26 26, 40 20, 50 20 C 60 20, 74 26, 72 52 C 70 64, 68 70, 65 73 C 66 60, 66 49, 64 43 C 58 39, 53 45, 50 51 C 47 45, 42 39, 36 43 C 34 49, 34 60, 35 73 C 32 70, 30 64, 28 52 Z'
        }
        fill={pal.base}
        stroke={pal.line}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M 35 32 Q 50 26 65 32"
        fill="none"
        stroke={pal.highlight}
        strokeWidth="2.4"
        strokeLinecap="round"
        opacity="0.82"
      />
    </svg>
  );
};

export const EyeShapePreviewSvg: React.FC<{
  shape: EyeShape2DId;
  eyeColor: string;
}> = ({ shape, eyeColor }) => {
  const iris = /^#[0-9a-fA-F]{6}$/.test(eyeColor) ? eyeColor : '#3B6EC9';
  const irisDark = darkenHex(iris, 0.42);
  const irisBright = lightenHex(iris, 0.35);

  const lashPath =
    shape === 'round_anime'
      ? 'M 14 25 Q 32 10 50 24'
      : shape === 'sharp_classic'
        ? 'M 12 24 Q 32 15 53 20'
        : shape === 'soft_calm'
          ? 'M 14 22 Q 33 13 51 27'
          : 'M 13 26 Q 31 16 53 16';

  const lowerPath =
    shape === 'round_anime'
      ? 'M 18 35 Q 32 39 46 35'
      : shape === 'sharp_classic'
        ? 'M 17 34 Q 33 36 48 31'
        : shape === 'soft_calm'
          ? 'M 18 35 Q 32 38 47 35'
          : 'M 18 34 Q 34 36 48 29';

  return (
    <svg viewBox="0 0 64 46" className="w-full h-10 block" aria-hidden="true">
      <path d={`${lashPath} L 48 34 Q 32 38 17 34 Z`} fill="#FFFFFF" />
      <ellipse cx="32" cy="27" rx="10" ry="9.5" fill={iris} />
      <ellipse cx="32" cy="23.5" rx="9" ry="5" fill={irisDark} opacity="0.65" />
      <ellipse cx="32" cy="31.5" rx="6.8" ry="3.2" fill={irisBright} opacity="0.85" />
      <circle cx="32" cy="26.5" r="4" fill="#1A1224" />
      <circle cx="27.5" cy="22.5" r="2.6" fill="#FFFFFF" />
      <circle cx="36" cy="30" r="1.3" fill="#FFFFFF" />
      <path d={lashPath} fill="none" stroke="#2C1E28" strokeWidth="3.0" strokeLinecap="round" />
      <path d={lowerPath} fill="none" stroke="#6B4440" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
};

export const EyelashStylePreviewSvg: React.FC<{ styleId: EyelashStyle2DId }> = ({
  styleId,
}) => {
  const lashStroke = '#2B1B26';
  return (
    <svg viewBox="0 0 64 32" className="w-full h-7 block" aria-hidden="true">
      <path
        d="M 10 19 Q 32 7 54 18"
        fill="none"
        stroke={lashStroke}
        strokeWidth={styleId === 'minimal' ? 2.1 : styleId === 'anime_dramatic' ? 3.8 : 2.9}
        strokeLinecap="round"
      />
      {styleId === 'natural' && (
        <path d="M 52 17 Q 56 14 58 11" fill="none" stroke={lashStroke} strokeWidth="1.8" strokeLinecap="round" />
      )}
      {styleId === 'long_lush' && (
        <g fill="none" stroke={lashStroke} strokeLinecap="round">
          <path d="M 38 11 Q 41 6 44 4" strokeWidth="1.5" />
          <path d="M 46 13 Q 51 8 55 6" strokeWidth="1.7" />
          <path d="M 52 16 Q 57 12 60 10" strokeWidth="1.8" />
        </g>
      )}
      {styleId === 'cat_winged' && <path d="M 46 14 Q 54 13 61 7 Q 55 16 51 17 Z" fill={lashStroke} />}
      {styleId === 'anime_dramatic' && (
        <g fill="none" stroke={lashStroke} strokeLinecap="round">
          <path d="M 24 12 Q 25 6 27 4" strokeWidth="1.6" />
          <path d="M 36 10 Q 40 5 43 3" strokeWidth="1.8" />
          <path d="M 48 13 Q 54 8 59 5" strokeWidth="2.1" />
          <path d="M 53 17 Q 58 15 61 13" strokeWidth="1.7" />
          <path d="M 44 24 Q 51 24 55 21" strokeWidth="1.4" opacity="0.7" />
        </g>
      )}
      {styleId === 'lower_doll' && (
        <g fill="none" stroke={lashStroke} strokeLinecap="round">
          <path d="M 52 17 Q 56 14 58 12" strokeWidth="1.7" />
          <path d="M 18 24 Q 32 28 46 24" strokeWidth="1.2" opacity="0.55" />
          <path d="M 22 25 L 20 29 M 29 27 L 28 31 M 37 27 L 38 31 M 44 25 L 47 29" strokeWidth="1.35" />
        </g>
      )}
    </svg>
  );
};

export const GlassesStylePreviewSvg: React.FC<{ styleId: GlassesStyle2DId }> = ({
  styleId,
}) => {
  const previewUid = useId().replace(/:/g, '');
  if (styleId === 'none') {
    return (
      <svg viewBox="0 0 64 28" className="w-full h-7 block" aria-hidden="true">
        <circle cx="32" cy="14" r="9" fill="none" stroke="#FFFFFF" strokeOpacity="0.65" strokeWidth="1.8" />
        <line x1="25" y1="21" x2="39" y2="7" stroke="#FFFFFF" strokeOpacity="0.85" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  const stroke =
    styleId === 'round_gold' ? '#DFB56C' : styleId === 'half_rim' ? '#CBD5E1' : '#1E1B26';
  const lensFill = styleId === 'sunglasses' ? 'rgba(20,18,32,0.78)' : 'rgba(220,238,255,0.22)';

  return (
    <svg viewBox="0 0 64 28" className="w-full h-7 block" aria-hidden="true">
      {styleId === 'bisho_prism_glasses' && (
        <defs>
          <BishoBrandDefs uid={previewUid} />
        </defs>
      )}
      {styleId === 'round_gold' && (
        <g fill="none" stroke={stroke} strokeWidth="1.9">
          <circle cx="19" cy="14" r="9.5" fill={lensFill} />
          <circle cx="45" cy="14" r="9.5" fill={lensFill} />
          <path d="M 28.5 13 Q 32 10 35.5 13" />
        </g>
      )}
      {styleId === 'classic_black' && (
        <g fill="none" stroke={stroke} strokeWidth="2.3" strokeLinejoin="round">
          <rect x="8" y="6" width="20" height="15" rx="4" fill={lensFill} />
          <rect x="36" y="6" width="20" height="15" rx="4" fill={lensFill} />
          <path d="M 28 12 Q 32 10 36 12" />
        </g>
      )}
      {styleId === 'cat_eye' && (
        <g fill="none" stroke={stroke} strokeWidth="2.1" strokeLinejoin="round">
          <path d="M 6 8 L 27 10 C 28 19, 22 22, 16 21 C 10 20, 7 15, 6 8 Z" fill={lensFill} />
          <path d="M 58 8 L 37 10 C 36 19, 42 22, 48 21 C 54 20, 57 15, 58 8 Z" fill={lensFill} />
          <path d="M 27 11 Q 32 9 37 11" />
        </g>
      )}
      {styleId === 'half_rim' && (
        <g fill="none" stroke={stroke} strokeWidth="2.1" strokeLinecap="round">
          <rect x="8" y="7" width="20" height="13" rx="3" fill={lensFill} stroke="none" />
          <rect x="36" y="7" width="20" height="13" rx="3" fill={lensFill} stroke="none" />
          <path d="M 8 11 C 8 7, 28 7, 28 11" />
          <path d="M 36 11 C 36 7, 56 7, 56 11" />
          <path d="M 28 11 Q 32 9 36 11" />
        </g>
      )}
      {styleId === 'sunglasses' && (
        <g fill="none" stroke={stroke} strokeWidth="2.2" strokeLinejoin="round">
          <path d="M 7 7 L 28 8 C 28 18, 23 22, 16 21 C 10 20, 7 15, 7 7 Z" fill={lensFill} />
          <path d="M 57 7 L 36 8 C 36 18, 41 22, 48 21 C 54 20, 57 15, 57 7 Z" fill={lensFill} />
          <path d="M 28 10 Q 32 8 36 10" />
          <line x1="12" y1="16" x2="18" y2="10" stroke="#FFFFFF" strokeWidth="1.4" strokeOpacity="0.6" />
          <line x1="41" y1="16" x2="47" y2="10" stroke="#FFFFFF" strokeWidth="1.4" strokeOpacity="0.6" />
        </g>
      )}
      {styleId === 'bisho_prism_glasses' && (
        <g strokeLinejoin="round">
          {/* Sharp dark-tinted angular polygon frames */}
          <polygon
            points="5,9 26,7 29,14 23,21 9,20 5,14"
            fill={`url(#${previewUid}_bishoLensGrad)`}
            stroke={BISHO_PALETTE.obsidian}
            strokeWidth="1.9"
          />
          <polygon
            points="59,9 38,7 35,14 41,21 55,20 59,14"
            fill={`url(#${previewUid}_bishoLensGrad)`}
            stroke={BISHO_PALETTE.obsidian}
            strokeWidth="1.9"
          />
          {/* Glowing violet-magenta outer rim trim */}
          <path
            d="M 6 9 L 26 7 M 58 9 L 38 7"
            fill="none"
            stroke={`url(#${previewUid}_bishoPipingGrad)`}
            strokeWidth="1.35"
            strokeLinecap="round"
          />
          {/* Angular bridge */}
          <path d="M 27 11 L 32 9.5 L 37 11" fill="none" stroke={BISHO_PALETTE.silverTrim} strokeWidth="1.5" />
          {/* Diagonal violet-magenta glass specular highlight */}
          <line x1="10" y1="18" x2="18" y2="9.5" stroke="#D946EF" strokeWidth="1.5" strokeLinecap="round" opacity="0.85" />
          <line x1="14.5" y1="18.5" x2="21.5" y2="10.5" stroke="#FFFFFF" strokeWidth="0.9" strokeLinecap="round" opacity="0.7" />
          <line x1="40" y1="18" x2="48" y2="9.5" stroke="#D946EF" strokeWidth="1.5" strokeLinecap="round" opacity="0.85" />
          <line x1="44.5" y1="18.5" x2="51.5" y2="10.5" stroke="#FFFFFF" strokeWidth="0.9" strokeLinecap="round" opacity="0.7" />
          {/* Silver-purple hinge accent */}
          <circle cx="6.5" cy="11.5" r="1.4" fill="#C084FC" stroke="#FFFFFF" strokeWidth="0.5" />
          <circle cx="57.5" cy="11.5" r="1.4" fill="#C084FC" stroke="#FFFFFF" strokeWidth="0.5" />
        </g>
      )}
    </svg>
  );
};

export const Accessory2DPreviewSvg: React.FC<{
  id: Accessory2DId;
  colorHex: string;
}> = ({ id, colorHex }) => {
  const previewUid = useId().replace(/:/g, '');
  const isBrand =
    id === 'bisho_geo_cap' ||
    id === 'bisho_orbital_headphones' ||
    id === 'bisho_planet_pendant' ||
    id === 'bisho_crossbody_sling';

  return (
    <svg viewBox="0 0 36 36" className="w-6 h-6 shrink-0" aria-hidden="true">
      {isBrand && (
        <defs>
          <BishoBrandDefs uid={previewUid} />
        </defs>
      )}
      {id === 'pearl_earrings' && (
        <g>
          {[12, 24].map((x) => (
            <g key={x}>
              <line x1={x} y1="10" x2={x} y2="17" stroke="#E4BD78" strokeWidth="1.6" strokeLinecap="round" />
              <circle cx={x} cy="22" r="4" fill="#FAF8F5" stroke="#FFFFFF" strokeWidth="1.1" />
            </g>
          ))}
        </g>
      )}
      {id === 'gold_hoops' && (
        <g fill="none" stroke="#E8C272" strokeWidth="2.1">
          <circle cx="12" cy="19" r="5.5" />
          <circle cx="24" cy="19" r="5.5" />
        </g>
      )}
      {id === 'choker' && (
        <g>
          <path d="M 8 15 Q 18 20 28 15 L 28 19 Q 18 24 8 19 Z" fill="#1B1A24" stroke="#FFFFFF" strokeOpacity="0.85" strokeWidth="1.2" />
          <circle cx="18" cy="24" r="3.4" fill={colorHex} stroke="#FFFFFF" strokeWidth="1.2" />
        </g>
      )}
      {id === 'silver_necklace' && (
        <g fill="none">
          <path d="M 8 11 Q 18 24 28 11" stroke="#E2E8F0" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M 18 19 L 21 23 L 18 27 L 15 23 Z" fill="#E0F2FE" stroke="#FFFFFF" strokeWidth="1.1" />
        </g>
      )}
      {id === 'side_ribbon' && (
        <g>
          <path d="M 18 17 L 10 11 L 10 23 Z M 18 17 L 26 11 L 26 23 Z" fill={colorHex} stroke="#FFFFFF" strokeOpacity="0.9" strokeWidth="1.2" />
          <path d="M 17 18 L 13 28 M 19 18 L 23 28" stroke="#FFFFFF" strokeWidth="1.4" strokeLinecap="round" />
          <circle cx="18" cy="17" r="2.5" fill="#FFFFFF" />
        </g>
      )}
      {id === 'hair_clips' && (
        <g strokeLinecap="round">
          <rect x="8" y="13" width="20" height="4" rx="2" transform="rotate(-12 18 15)" fill={colorHex} stroke="#FFFFFF" strokeWidth="1.1" />
          <rect x="8" y="20" width="20" height="4" rx="2" transform="rotate(8 18 22)" fill="#FDE68A" stroke="#FFFFFF" strokeWidth="1.1" />
        </g>
      )}
      {id === 'headphones' && (
        <g fill="none">
          <path d="M 9 20 C 9 9, 27 9, 27 20" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" />
          <rect x="6" y="17" width="5.5" height="10" rx="2.5" fill={colorHex} stroke="#FFFFFF" strokeWidth="1.2" />
          <rect x="24.5" y="17" width="5.5" height="10" rx="2.5" fill={colorHex} stroke="#FFFFFF" strokeWidth="1.2" />
        </g>
      )}
      {id === 'beret' && (
        <g>
          <path d="M 17 9 L 19 11" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M 7 21 Q 6 12 18 11 Q 30 12 29 21 Q 18 25 7 21 Z" fill={colorHex} stroke="#FFFFFF" strokeOpacity="0.85" strokeWidth="1.3" />
        </g>
      )}
      {id === 'scarf' && (
        <g>
          <ellipse cx="18" cy="12" rx="9" ry="4.5" fill={colorHex} stroke="#FFFFFF" strokeOpacity="0.9" strokeWidth="1.2" />
          <path d="M 13 15 L 18 15 L 17 29 L 12 29 Z" fill={colorHex} stroke="#FFFFFF" strokeOpacity="0.9" strokeWidth="1.2" />
          <path d="M 19 15 L 24 15 L 23 26 L 18 26 Z" fill={colorHex} stroke="#FFFFFF" strokeOpacity="0.9" strokeWidth="1.2" />
        </g>
      )}
      {id === 'bisho_geo_cap' && (
        <g strokeLinejoin="round">
          {/* Structured obsidian crown + angular slate panel */}
          <path d="M 8 22 L 10 12 L 18 9 L 26 12 L 28 22 Z" fill={BISHO_PALETTE.obsidian} stroke="#E2E8F0" strokeOpacity="0.55" strokeWidth="1" />
          <path d="M 12 21 L 14 12 L 18 10 L 22 12 L 24 21 Z" fill={BISHO_PALETTE.slatePanel} />
          {/* Curved visor with glowing purple-magenta brim */}
          <path d="M 5 23 Q 18 19 31 23 Q 18 27.5 5 23 Z" fill={BISHO_PALETTE.obsidianAlt} stroke={`url(#${previewUid}_bishoPipingGrad)`} strokeWidth="1.5" />
          <BishoMiniEmblem uid={previewUid} x={18} y={16} scale={0.34} />
        </g>
      )}
      {id === 'bisho_orbital_headphones' && (
        <g strokeLinejoin="round">
          <path d="M 8 19 C 8 7, 28 7, 28 19" fill="none" stroke={BISHO_PALETTE.obsidian} strokeWidth="3.2" strokeLinecap="round" />
          <path d="M 9 18 C 9 8.5, 27 8.5, 27 18" fill="none" stroke={`url(#${previewUid}_bishoPipingGrad)`} strokeWidth="1.2" strokeLinecap="round" />
          {/* Hexagonal LED earcups */}
          <polygon points="5,18 8,15 11,18 11,25 8,28 5,25" fill={BISHO_PALETTE.obsidian} stroke={`url(#${previewUid}_bishoPipingGrad)`} strokeWidth="1.4" />
          <polygon points="25,18 28,15 31,18 31,25 28,28 25,25" fill={BISHO_PALETTE.obsidian} stroke={`url(#${previewUid}_bishoPipingGrad)`} strokeWidth="1.4" />
          <circle cx="8" cy="21.5" r="1.4" fill="#C084FC" />
          <circle cx="28" cy="21.5" r="1.4" fill="#C084FC" />
        </g>
      )}
      {id === 'bisho_planet_pendant' && (
        <g>
          <path d="M 7 8 Q 18 21 29 8" fill="none" stroke="#E2E8F0" strokeWidth="1.4" strokeLinecap="round" />
          <BishoMiniEmblem uid={previewUid} x={18} y={22} scale={0.56} />
        </g>
      )}
      {id === 'bisho_crossbody_sling' && (
        <g strokeLinejoin="round">
          {/* Diagonal tech-sling strap */}
          <path d="M 9 6 L 27 26" stroke={BISHO_PALETTE.obsidian} strokeWidth="4.5" strokeLinecap="round" />
          <path d="M 9 6 L 27 26" stroke={`url(#${previewUid}_bishoPipingGrad)`} strokeWidth="1.2" strokeLinecap="round" />
          {/* Metallic buckle */}
          <rect x="13.5" y="11" width="5" height="4" rx="0.8" transform="rotate(48 16 13)" fill="#E2E8F0" stroke={BISHO_PALETTE.obsidian} strokeWidth="0.7" />
          {/* Geometric tech pouch */}
          <polygon points="18,19 29,21 28,31 16,29" fill={BISHO_PALETTE.slatePanel} stroke={`url(#${previewUid}_bishoPipingGrad)`} strokeWidth="1.3" />
          <line x1="18.5" y1="23" x2="27.5" y2="24.5" stroke="#E2E8F0" strokeOpacity="0.6" strokeWidth="1" />
        </g>
      )}
    </svg>
  );
};

export const OutfitStylePreviewSvg: React.FC<{
  styleId: OutfitStyle2DId;
  outfitColor: string;
  accentColor: string;
}> = ({ styleId, outfitColor, accentColor }) => {
  const previewUid = useId().replace(/:/g, '');
  const c = buildClothPalette(outfitColor);
  const a = buildClothPalette(accentColor, '#D47A6A');
  const skinLine = '#5A3A34';
  const isBrand =
    styleId === 'bisho_tech_hoodie' ||
    styleId === 'bisho_orbital_jacket' ||
    styleId === 'bisho_royal_blazer' ||
    styleId === 'bisho_core_tee';

  return (
    <svg viewBox="0 0 100 100" className="w-full h-full block" aria-hidden="true">
      {isBrand && (
        <defs>
          <BishoBrandDefs uid={previewUid} />
        </defs>
      )}
      <path d="M 42 12 L 42 28 L 58 28 L 58 12 Z" fill="#FAD3BF" stroke={skinLine} strokeWidth="1.25" />

      {styleId === 'hoodie' && (
        <g stroke={c.line} strokeWidth="1.5" strokeLinejoin="round">
          <path d="M 16 96 L 20 42 C 25 30, 38 25, 50 25 C 62 25, 75 30, 80 42 L 84 96 Z" fill={c.base} />
          <path d="M 33 26 C 36 38, 64 38, 67 26 C 63 18, 37 18, 33 26 Z" fill={c.shadow} />
          <path d="M 43 36 L 42 58 M 57 36 L 58 58" stroke={a.base} strokeWidth="2.4" strokeLinecap="round" />
        </g>
      )}
      {styleId === 'school_blazer' && (
        <g stroke={c.line} strokeWidth="1.5" strokeLinejoin="round">
          <path d="M 17 96 L 22 40 L 38 26 L 62 26 L 78 40 L 83 96 Z" fill={c.base} />
          <path d="M 39 26 L 50 56 L 61 26 Z" fill="#F8F7FA" />
          <path d="M 44 36 L 38 32 L 38 42 Z M 56 36 L 62 32 L 62 42 Z" fill={a.base} stroke={a.line} />
          <circle cx="50" cy="37" r="3" fill={a.base} stroke={a.line} />
          <path d="M 47 40 L 44 52 L 50 50 M 53 40 L 56 52 L 50 50" fill={a.base} stroke={a.line} />
        </g>
      )}
      {styleId === 'evening_dress' && (
        <g stroke={c.line} strokeWidth="1.5" strokeLinejoin="round">
          <path d="M 28 38 L 32 24 L 36 24 L 34 38 M 72 38 L 68 24 L 64 24 L 66 38" fill={a.base} stroke={a.line} />
          <path d="M 22 96 L 26 44 C 34 36, 44 42, 50 45 C 56 42, 66 36, 74 44 L 78 96 Z" fill={c.base} />
          <path d="M 26 47 Q 50 56 74 47" fill="none" stroke={a.base} strokeWidth="2.2" />
        </g>
      )}
      {styleId === 'street_jacket' && (
        <g stroke={c.line} strokeWidth="1.5" strokeLinejoin="round">
          <path d="M 17 96 L 21 38 L 38 26 L 62 26 L 79 38 L 83 96 Z" fill={c.base} />
          <path d="M 41 26 L 41 96 L 59 96 L 59 26 Z" fill={a.base} stroke={a.line} />
          <path d="M 35 28 L 41 42 M 65 28 L 59 42" stroke={c.highlight} strokeWidth="1.8" />
        </g>
      )}
      {styleId === 'knit_sweater' && (
        <g stroke={c.line} strokeWidth="1.5" strokeLinejoin="round">
          <path d="M 16 96 L 22 40 C 30 31, 40 28, 50 28 C 60 28, 70 31, 80 40 L 84 96 Z" fill={c.base} />
          <rect x="38" y="18" width="24" height="16" rx="4" fill={c.shadow} />
          <path d="M 34 45 L 34 92 M 50 42 L 50 92 M 66 45 L 66 92" stroke={c.shadow} strokeWidth="1.4" opacity="0.55" />
          <circle cx="62" cy="46" r="3" fill={a.base} stroke={a.line} />
        </g>
      )}
      {styleId === 'classic_coat' && (
        <g stroke={c.line} strokeWidth="1.5" strokeLinejoin="round">
          <path d="M 15 96 L 21 38 L 38 25 L 62 25 L 79 38 L 85 96 Z" fill={c.base} />
          <path d="M 38 25 L 48 56 L 34 52 Z M 62 25 L 52 56 L 66 52 Z" fill={c.shadow} />
          <circle cx="43" cy="66" r="2.3" fill={a.base} stroke={a.line} />
          <circle cx="57" cy="66" r="2.3" fill={a.base} stroke={a.line} />
          <circle cx="43" cy="80" r="2.3" fill={a.base} stroke={a.line} />
          <circle cx="57" cy="80" r="2.3" fill={a.base} stroke={a.line} />
        </g>
      )}

      {/* OFFICIAL BISHσ SIGNATURE COLLECTION PREVIEWS */}
      {styleId === 'bisho_tech_hoodie' && (
        <g strokeLinejoin="round">
          <path
            d="M 15 96 L 19 41 L 34 26 L 66 26 L 81 41 L 85 96 Z"
            fill={BISHO_PALETTE.obsidianDeep}
            stroke="#050408"
            strokeWidth="1.5"
          />
          {/* Angular geometric slate shoulder panels */}
          <path d="M 19 41 L 34 26 L 40 36 L 23 50 Z" fill={BISHO_PALETTE.slateShoulder} />
          <path d="M 81 41 L 66 26 L 60 36 L 77 50 Z" fill={BISHO_PALETTE.slateShoulder} />
          {/* Violet-magenta architectural piping */}
          <path d="M 23 50 L 40 36 M 77 50 L 60 36" stroke={`url(#${previewUid}_bishoPipingGrad)`} strokeWidth="1.7" strokeLinecap="round" />
          {/* Structured hood collar */}
          <path d="M 33 26 C 36 39, 64 39, 67 26 C 63 18, 37 18, 33 26 Z" fill={BISHO_PALETTE.slatePanel} stroke={`url(#${previewUid}_bishoPipingGrad)`} strokeWidth="1.3" />
          {/* Drawstrings with silver tips */}
          <path d="M 43 37 L 42 52 M 57 37 L 58 52" stroke="#E2E8F0" strokeWidth="1.6" strokeLinecap="round" />
          <rect x="41" y="51" width="2.4" height="4" rx="0.8" fill="#FFFFFF" />
          <rect x="56.6" y="51" width="2.4" height="4" rx="0.8" fill="#FFFFFF" />
          {/* Crisp BISHσ chest wordmark */}
          <BishoWordmark x={50} y={64} scale={0.78} />
          {/* Geometric kangaroo pocket trim */}
          <path d="M 31 96 L 35 79 L 65 79 L 69 96" fill="none" stroke={BISHO_PALETTE.hairlineTrim} strokeWidth="1.2" />
        </g>
      )}
      {styleId === 'bisho_orbital_jacket' && (
        <g strokeLinejoin="round">
          <path
            d="M 15 96 L 20 39 L 36 25 L 64 25 L 80 39 L 85 96 Z"
            fill={BISHO_PALETTE.obsidian}
            stroke="#050408"
            strokeWidth="1.5"
          />
          {/* Angular V-chevron chest panels */}
          <path d="M 21 44 L 36 31 L 50 47 L 64 31 L 79 44 L 76 58 L 50 67 L 24 58 Z" fill={BISHO_PALETTE.slatePanel} />
          <path d="M 24 58 L 50 67 L 76 58" fill="none" stroke={`url(#${previewUid}_bishoPipingGrad)`} strokeWidth="1.8" strokeLinecap="round" />
          {/* Stand collar + piping */}
          <path d="M 36 25 L 40 19 L 60 19 L 64 25 L 50 32 Z" fill={BISHO_PALETTE.obsidianAlt} stroke={`url(#${previewUid}_bishoPipingGrad)`} strokeWidth="1.3" />
          {/* Metallic silver center zipper */}
          <line x1="50" y1="31" x2="50" y2="95" stroke="#E2E8F0" strokeWidth="2.0" />
          <rect x="48.2" y="34" width="3.6" height="5" rx="0.8" fill="#FFFFFF" />
          {/* Mini left-chest emblem + outer sleeve violet stripes */}
          <BishoMiniEmblem uid={previewUid} x={64} y={47} scale={0.44} />
          <path d="M 20 46 L 17 92 M 80 46 L 83 92" stroke={`url(#${previewUid}_bishoPipingGrad)`} strokeWidth="2.2" strokeLinecap="round" />
          {/* Hem piping */}
          <line x1="25" y1="92" x2="75" y2="92" stroke={`url(#${previewUid}_bishoPipingGrad)`} strokeWidth="1.8" />
        </g>
      )}
      {styleId === 'bisho_royal_blazer' && (
        <g strokeLinejoin="round">
          <path d="M 16 96 L 21 39 L 37 25 L 63 25 L 79 39 L 84 96 Z" fill={BISHO_PALETTE.obsidian} stroke="#050408" strokeWidth="1.5" />
          {/* Crisp white mock-neck inner shirt */}
          <path d="M 41 21 L 59 21 L 60 32 L 50 61 L 40 32 Z" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.0" />
          {/* Satin purple-magenta notched lapels */}
          <path d="M 37 25 L 50 61 L 34 52 L 38 44 L 31 40 Z" fill={BISHO_PALETTE.slatePanel} stroke={`url(#${previewUid}_bishoPipingGrad)`} strokeWidth="1.4" />
          <path d="M 63 25 L 50 61 L 66 52 L 62 44 L 69 40 Z" fill={BISHO_PALETTE.slatePanel} stroke={`url(#${previewUid}_bishoPipingGrad)`} strokeWidth="1.4" />
          {/* Metallic silver double buttons */}
          <circle cx="43" cy="70" r="2.2" fill="#E2E8F0" />
          <circle cx="57" cy="70" r="2.2" fill="#E2E8F0" />
          <circle cx="43" cy="83" r="2.2" fill="#E2E8F0" />
          <circle cx="57" cy="83" r="2.2" fill="#E2E8F0" />
          {/* Miniature glowing planet lapel pin */}
          <BishoMiniEmblem uid={previewUid} x={61} y={42} scale={0.34} />
        </g>
      )}
      {styleId === 'bisho_core_tee' && (
        <g strokeLinejoin="round">
          {/* Bare forearms under boxy short sleeves */}
          <path d="M 14 68 L 24 68 L 22 96 L 13 96 Z M 76 68 L 86 68 L 87 96 L 78 96 Z" fill="#FAD3BF" stroke={skinLine} strokeWidth="1.1" />
          {/* Boxy obsidian streetwear tee */}
          <path
            d="M 10 66 L 19 37 L 37 26 C 43 32, 57 32, 63 26 L 81 37 L 90 66 L 75 68 L 74 96 L 26 96 L 25 68 Z"
            fill={BISHO_PALETTE.teeBase}
            stroke="#050408"
            strokeWidth="1.5"
          />
          {/* Angular shoulder panel + collar rib */}
          <path d="M 37 26 C 43 33, 57 33, 63 26" fill="none" stroke={BISHO_PALETTE.silverTrim} strokeOpacity="0.6" strokeWidth="2.0" />
          {/* Sleeve & hem geometric violet-magenta trim */}
          <path d="M 11 63 L 25 65 M 89 63 L 75 65 M 27 91 L 73 91" stroke={`url(#${previewUid}_bishoPipingGrad)`} strokeWidth="2.0" strokeLinecap="round" />
          {/* Centered BISHσ chest wordmark */}
          <BishoWordmark x={50} y={56} scale={0.86} />
        </g>
      )}
    </svg>
  );
};

export const LowerOutfitPreviewSvg: React.FC<{
  styleId: LowerOutfit2DId;
  outfitColor: string;
  accentColor: string;
}> = ({ styleId, outfitColor, accentColor }) => {
  const c = buildClothPalette(outfitColor);
  const a = buildClothPalette(accentColor, '#D47A6A');
  return (
    <svg viewBox="0 0 48 48" className="w-7 h-7 shrink-0" aria-hidden="true">
      {styleId === 'pleated_skirt' && (
        <g stroke={c.line} strokeWidth="1.4" strokeLinejoin="round">
          <path d="M 14 10 L 34 10 L 40 36 Q 24 40 8 36 Z" fill={c.base} />
          <path d="M 19 10 L 16 37 M 24 10 L 24 38 M 29 10 L 32 37" stroke={c.shadow} strokeWidth="1.2" />
          <path d="M 10 32 Q 24 35 38 32" fill="none" stroke={a.base} strokeWidth="1.8" />
        </g>
      )}
      {styleId === 'classic_pants' && (
        <g stroke={c.line} strokeWidth="1.4" strokeLinejoin="round">
          <path d="M 14 7 L 34 7 L 37 42 L 26 42 L 24 21 L 22 42 L 11 42 Z" fill={c.base} />
          <rect x="14" y="7" width="20" height="4" rx="1" fill={a.base} stroke={a.line} strokeWidth="1.1" />
        </g>
      )}
      {styleId === 'long_dress' && (
        <g stroke={c.line} strokeWidth="1.4" strokeLinejoin="round">
          <path d="M 15 7 L 33 7 L 41 42 Q 24 45 7 42 Z" fill={c.base} />
          <path d="M 19 15 L 15 41 M 24 15 L 24 43 M 29 15 L 33 41" stroke={c.shadow} strokeWidth="1.2" opacity="0.7" />
          <path d="M 9 38 Q 24 41 39 38" fill="none" stroke={a.base} strokeWidth="1.8" />
        </g>
      )}
      {styleId === 'chic_shorts' && (
        <g stroke={c.line} strokeWidth="1.4" strokeLinejoin="round">
          <path d="M 14 12 L 34 12 L 37 32 L 26 32 L 24 23 L 22 32 L 11 32 Z" fill={c.base} />
          <rect x="14" y="12" width="20" height="3.5" rx="1" fill={a.base} stroke={a.line} strokeWidth="1.1" />
        </g>
      )}
    </svg>
  );
};

export const ShoesPreviewSvg: React.FC<{
  styleId: Shoes2DId;
  accentColor: string;
}> = ({ styleId, accentColor }) => {
  const a = buildClothPalette(accentColor, '#D47A6A');
  return (
    <svg viewBox="0 0 48 36" className="w-7 h-6 shrink-0" aria-hidden="true">
      {styleId === 'sneakers' && (
        <g stroke="#24202D" strokeWidth="1.3" strokeLinejoin="round">
          <path d="M 10 14 L 18 14 L 24 20 L 38 22 C 41 23, 41 28, 38 28 L 9 28 Z" fill="#F4F4F6" />
          <path d="M 9 25 L 40 25 L 40 28 L 9 28 Z" fill="#FFFFFF" />
          <path d="M 14 21 L 26 24" stroke={a.base} strokeWidth="2.4" strokeLinecap="round" />
        </g>
      )}
      {styleId === 'boots' && (
        <g stroke="#1C1924" strokeWidth="1.3" strokeLinejoin="round">
          <path d="M 13 6 L 23 6 L 24 20 L 37 22 C 39 23, 39 29, 36 29 L 12 29 Z" fill="#2A2635" />
          <path d="M 12 29 L 19 29 L 19 32 L 12 32 Z" fill="#181520" />
          <line x1="14" y1="18" x2="23" y2="18" stroke={a.base} strokeWidth="1.8" />
        </g>
      )}
      {styleId === 'loafers' && (
        <g stroke="#241918" strokeWidth="1.3" strokeLinejoin="round">
          <path d="M 11 16 L 19 16 C 23 20, 29 21, 38 22 C 40 23, 40 28, 37 28 L 10 28 Z" fill="#3B2422" />
          <rect x="21" y="18" width="7" height="3" rx="1" fill={a.base} stroke={a.line} strokeWidth="0.9" />
        </g>
      )}
      {styleId === 'heels' && (
        <g stroke="#241922" strokeWidth="1.3" strokeLinejoin="round">
          <path d="M 12 13 L 16 13 L 22 22 L 38 24 C 40 25, 39 28, 36 28 L 19 28 L 14 19 L 14 31 L 11 31 Z" fill={a.base} />
          <line x1="12" y1="14" x2="20" y2="14" stroke={a.highlight} strokeWidth="1.6" />
        </g>
      )}
    </svg>
  );
};

// ============================================================================
// Main High-Detail Full-Body + 360° 2.5D Anime Character Engine (Memoized 60fps)
// ============================================================================

// Sector index (0..7) -> Master Frame index (0=Front, 1=Front3Q, 2=Side, 3=Back3Q, 4=Back)
const SECTOR_TO_MASTER_IDX: readonly number[] = [0, 1, 2, 3, 4, 3, 2, 1];

function normalizeAngle360(deg: number): number {
  const m = deg % 360;
  return m < 0 ? m + 360 : m;
}

const BishoAnime2DInner: React.FC<BishoAnime2DProps> = ({
  config,
  cameraFocus = 'full',
  isZoomed = false,
  studioSideOffset = false,
  profileHeadroomOffset = false,
  interactive = true,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const turnStageRef = useRef<HTMLDivElement | null>(null);
  const badgeRef = useRef<HTMLSpanElement | null>(null);

  // Direct DOM refs to the 5 pre-mounted master SVG layers for atomic 0.1ms sector switch
  const layerFrontRef = useRef<SVGGElement | null>(null);
  const layerFront3QRef = useRef<SVGGElement | null>(null);
  const layerSideRef = useRef<SVGGElement | null>(null);
  const layerBack3QRef = useRef<SVGGElement | null>(null);
  const layerBackRef = useRef<SVGGElement | null>(null);

  const [isBlinking, setIsBlinking] = useState(false);
  const [gazeOffset, setGazeOffset] = useState({ x: 0, y: 0 });

  // ONLY integer sector 0..7 lives in React state (max 8 lightweight updates per full 360° spin)
  const [activeSector, setActiveSector] = useState(0);

  // Pure-ref 60-120fps physics & GPU transform controller (ZERO React re-renders during drag/coast)
  const angleRef = useRef(0);
  const velocityRef = useRef(0); // deg per 16.67ms frame
  const isDraggingRef = useRef(false);
  const sectorRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const lastFrameTimeRef = useRef(0);
  const autoSpinRef = useRef({
    active: false,
    startAngle: 0,
    startTime: 0,
    durationMs: 1800,
  });
  const pointerRef = useRef({
    pointerId: -1,
    lastX: 0,
    lastTime: 0,
  });

  const applyAngleToDom = useCallback((rawAngle: number) => {
    const norm = normalizeAngle360(rawAngle);
    const nextSector = Math.floor(((norm + 22.5) % 360) / 45);
    const centerDeg = nextSector * 45;
    let diff = norm - centerDeg;
    if (diff > 180) diff -= 360;
    if (diff < -180) diff += 360;
    const localOffset = Math.max(-1, Math.min(1, diff / 22.5));
    const isMirrored = nextSector >= 5;

    // 1. Atomic 0.1ms binary layer visibility toggle in the EXACT same frame as scaleX
    if (nextSector !== sectorRef.current) {
      const nextMasterIdx = SECTOR_TO_MASTER_IDX[nextSector];
      const layers = [
        layerFrontRef.current,
        layerFront3QRef.current,
        layerSideRef.current,
        layerBack3QRef.current,
        layerBackRef.current,
      ];
      for (let i = 0; i < layers.length; i++) {
        const el = layers[i];
        if (el) {
          el.style.display = i === nextMasterIdx ? 'inline' : 'none';
        }
      }
      sectorRef.current = nextSector;
      setActiveSector(nextSector);
    }

    // 2. Single GPU-composited transform directly on character stage (zero React re-render)
    if (turnStageRef.current) {
      turnStageRef.current.style.transform = `perspective(1000px) rotateY(${(
        localOffset * 11
      ).toFixed(2)}deg) scaleX(${isMirrored ? -1 : 1}) translateZ(0)`;
    }

    // 3. Direct DOM badge update (zero React re-render)
    if (badgeRef.current) {
      const displayDeg = Math.round(norm) % 360;
      badgeRef.current.textContent = displayDeg === 0 ? '360°' : `${displayDeg}°`;
    }
  }, []);

  const stopMotion = useCallback(() => {
    autoSpinRef.current.active = false;
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    lastFrameTimeRef.current = 0;
  }, []);

  const ensureLoopRunning = useCallback(() => {
    if (rafRef.current !== null) return;
    lastFrameTimeRef.current = 0;

    const tick = (now: number) => {
      const dt = lastFrameTimeRef.current
        ? Math.min(34, Math.max(4, now - lastFrameTimeRef.current))
        : 16.6667;
      lastFrameTimeRef.current = now;
      const frameScale = dt / 16.6667;

      // Mode 1: Quick 360° Showcase Auto-Spin (~1.8s smooth continuous revolution)
      if (autoSpinRef.current.active) {
        const elapsed = now - autoSpinRef.current.startTime;
        const t = Math.min(1, elapsed / autoSpinRef.current.durationMs);
        const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        angleRef.current = normalizeAngle360(autoSpinRef.current.startAngle + 360 * eased);
        applyAngleToDom(angleRef.current);
        if (t < 1) {
          rafRef.current = window.requestAnimationFrame(tick);
        } else {
          autoSpinRef.current.active = false;
          rafRef.current = null;
          lastFrameTimeRef.current = 0;
        }
        return;
      }

      // Mode 2: Active Pointer Dragging
      if (isDraggingRef.current) {
        applyAngleToDom(angleRef.current);
        // Decay velocity if finger pauses briefly before release
        if (now - pointerRef.current.lastTime > 65) {
          velocityRef.current *= Math.pow(0.74, frameScale);
        }
        rafRef.current = window.requestAnimationFrame(tick);
        return;
      }

      // Mode 3: Smooth DeltaTime-Normalized Momentum Coasting (60Hz & 120Hz identical speed)
      if (Math.abs(velocityRef.current) >= 0.08) {
        angleRef.current = normalizeAngle360(
          angleRef.current + velocityRef.current * frameScale
        );
        velocityRef.current *= Math.pow(0.93, frameScale);
        applyAngleToDom(angleRef.current);
        rafRef.current = window.requestAnimationFrame(tick);
        return;
      }

      // Mode 4: Idle — completely stop rAF loop so CPU usage is 0% at rest
      velocityRef.current = 0;
      rafRef.current = null;
      lastFrameTimeRef.current = 0;
    };

    rafRef.current = window.requestAnimationFrame(tick);
  }, [applyAngleToDom]);

  useEffect(() => {
    applyAngleToDom(angleRef.current);
    return () => {
      stopMotion();
    };
  }, [applyAngleToDom, stopMotion]);

  // Quick 360° Showcase Spin (~1.8s silky full revolution, immediately interruptible on touch)
  const handleQuickSpin360 = useCallback(
    (e: React.MouseEvent | React.PointerEvent) => {
      e.stopPropagation();
      isDraggingRef.current = false;
      velocityRef.current = 0;
      autoSpinRef.current = {
        active: true,
        startAngle: angleRef.current,
        startTime: performance.now(),
        durationMs: 1800,
      };
      ensureLoopRunning();
    },
    [ensureLoopRunning]
  );

  const onStagePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!interactive) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      // Interrupt any active auto-spin or inertia immediately
      autoSpinRef.current.active = false;
      isDraggingRef.current = true;
      velocityRef.current = 0;
      pointerRef.current = {
        pointerId: e.pointerId,
        lastX: e.clientX,
        lastTime: performance.now(),
      };
      if (viewportRef.current) {
        viewportRef.current.style.cursor = 'grabbing';
      }
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture is unsupported
      }
      ensureLoopRunning();
    },
    [interactive, ensureLoopRunning]
  );

  const onStagePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current || pointerRef.current.pointerId !== e.pointerId) return;

    const now = performance.now();
    const dx = e.clientX - pointerRef.current.lastX;
    if (dx === 0) return;

    const dt = Math.max(4, now - pointerRef.current.lastTime);
    // Fast, effortless mobile drag sensitivity (~1.15° per horizontal pixel)
    const deltaDeg = dx * 1.15;
    angleRef.current = normalizeAngle360(angleRef.current + deltaDeg);

    // Velocity normalized to degrees per 16.67ms frame
    const instVelPerFrame = Math.max(-30, Math.min(30, (deltaDeg / dt) * 16.6667));
    velocityRef.current = velocityRef.current * 0.35 + instVelPerFrame * 0.65;

    pointerRef.current.lastX = e.clientX;
    pointerRef.current.lastTime = now;
  }, []);

  const finishDrag = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!isDraggingRef.current || pointerRef.current.pointerId !== e.pointerId) return;

      isDraggingRef.current = false;
      if (viewportRef.current) {
        viewportRef.current.style.cursor = interactive ? 'grab' : '';
      }
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }

      // If pointer stopped moving right before release, clear stale velocity
      if (performance.now() - pointerRef.current.lastTime > 90) {
        velocityRef.current = 0;
      }
      ensureLoopRunning();
    },
    [interactive, ensureLoopRunning]
  );

  // Natural periodic eye-blinking timer
  useEffect(() => {
    let blinkTimeout: number | null = null;
    let closeTimeout: number | null = null;

    const scheduleNext = () => {
      const delay = 2900 + Math.random() * 2400;
      blinkTimeout = window.setTimeout(() => {
        setIsBlinking(true);
        closeTimeout = window.setTimeout(() => {
          setIsBlinking(false);
          scheduleNext();
        }, 135);
      }, delay);
    };

    scheduleNext();
    return () => {
      if (blinkTimeout !== null) window.clearTimeout(blinkTimeout);
      if (closeTimeout !== null) window.clearTimeout(closeTimeout);
    };
  }, []);

  // Optional subtle pointer eye-tracking when interactive (paused during drag/spin for 0 re-renders)
  useEffect(() => {
    if (!interactive || !config.lookAt) {
      setGazeOffset({ x: 0, y: 0 });
      return;
    }

    const onPointerMove = (e: PointerEvent) => {
      if (isDraggingRef.current || rafRef.current !== null) return;
      const el = viewportRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = (e.clientX - (rect.left + rect.width / 2)) / (rect.width * 0.5);
      const ny = (e.clientY - (rect.top + rect.height * 0.28)) / (rect.height * 0.5);
      const cx = Math.max(-1, Math.min(1, nx));
      const cy = Math.max(-1, Math.min(1, ny));
      setGazeOffset({ x: cx * 2.1, y: cy * 1.2 });
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
    };
  }, [interactive, config.lookAt]);

  // Derived Palettes (Colored Fine Anime Lineart — Zero Harsh Black Borders)
  const backdrop = getStudioBackdrop(config.backdrop);
  const skinBase = resolve2DSkinToneHex(config.skinTone);
  const skinShadow = useMemo(() => mixHex(skinBase, '#D3776F', 0.22), [skinBase]);
  const skinDeepShadow = useMemo(() => mixHex(skinBase, '#A64F55', 0.33), [skinBase]);
  const skinLine = useMemo(
    () => mixHex(darkenHex(skinBase, 0.55), '#5A3A34', 0.68),
    [skinBase]
  );

  const hairPal = useMemo(
    () => buildHairPalette(config.hairColor || config.hairTint),
    [config.hairColor, config.hairTint]
  );
  const clothPal = useMemo(
    () => buildClothPalette(config.outfitColor, '#23293F'),
    [config.outfitColor]
  );
  const accentPal = useMemo(
    () => buildClothPalette(config.outfitAccentColor, '#D47A6A'),
    [config.outfitAccentColor]
  );

  const rawIris =
    config.eyeColor && config.eyeColor !== 'original'
      ? config.eyeColor
      : config.eyeTint && config.eyeTint !== 'original'
        ? config.eyeTint
        : '#3B6EC9';
  const irisDark = useMemo(() => darkenHex(rawIris, 0.48), [rawIris]);
  const irisMidDeep = useMemo(() => darkenHex(rawIris, 0.24), [rawIris]);
  const irisBright = useMemo(
    () => lightenHex(mixHex(rawIris, '#DCEEFF', 0.28), 0.38),
    [rawIris]
  );

  // Dimensions & Dynamic Proportions (Full-body 360x720 coordinate system, Center X=180)
  const headShape = config.headShape || 'classic_oval';
  const faceWidth = Math.max(0.85, Math.min(1.15, config.faceWidth || 1.0));
  const eyeSize = Math.max(0.8, Math.min(1.2, config.eyeSize || 1.0));
  const eyeSpacing = Math.max(0.85, Math.min(1.15, config.eyeSpacing || 1.0));

  const eyeY = 132;
  const eyeHalfSpan = 23.5 * (0.45 + 0.55 * faceWidth) * eyeSpacing;
  const leftEyeX = 180 - eyeHalfSpan;
  const rightEyeX = 180 + eyeHalfSpan;

  const leftEarX = 180 - 46 * faceWidth;
  const rightEarX = 180 + 46 * faceWidth;

  const accessories = useMemo(
    () => new Set<Accessory2DId>(config.accessories2D || []),
    [config.accessories2D]
  );
  const expr = config.expression || 'smile';
  const hairStyle = config.hairStyle2D || 'long_silky';
  const eyeShape = config.eyeShape || 'round_anime';
  const eyebrowStyle = config.eyebrowStyle || 'soft';
  const eyelashStyle = config.eyelashStyle || 'natural';
  const noseStyle = config.noseStyle || 'anime';
  const outfitStyle = config.outfitStyle2D || 'school_blazer';
  const lowerOutfit = config.lowerOutfit2D || 'pleated_skirt';
  const shoesStyle = config.shoes2D || 'loafers';
  const glassesStyle = config.glassesStyle || 'none';

  const featureInk = '#3A232D';
  const lashInk = '#2B1B26';
  const lightIntensity = Math.max(0.65, Math.min(1.45, config.lightIntensity ?? 1.0));
  const sockFill = '#F6F4F9';
  const sockLine = '#A9A2B8';
  const isOpenShoulderOutfit = outfitStyle === 'evening_dress';

  // Camera Zoom & Framing Transform (transformOrigin: '50% 20%' fixed for all states)
  const effectiveZoom = isZoomed || cameraFocus === 'face' ? 'face' : cameraFocus;
  const stageTransform = useMemo(() => {
    const xShift = studioSideOffset ? '11%' : '0%';
    if (effectiveZoom === 'face') {
      return `translate3d(${xShift}, 22%, 0) scale(2.45)`;
    }
    if (effectiveZoom === 'hair') {
      return `translate3d(${xShift}, 14%, 0) scale(1.92)`;
    }
    const yShift = profileHeadroomOffset ? '2%' : '0%';
    return `translate3d(${xShift}, ${yShift}, 0) scale(1)`;
  }, [effectiveZoom, studioSideOffset, profileHeadroomOffset]);

  // ============================================================================
  // Pre-Mounted Memoized View Props (Zero Re-renders During Drag)
  // ============================================================================
  const activeMasterIdx = SECTOR_TO_MASTER_IDX[activeSector];
  const isSectorMirrored = activeSector >= 5;
  const sideLockShift = (faceWidth - 1) * 42;
  const headContourPath = getHeadContourPathFull(headShape);

  // Static props for BackView (never mirrored, never depends on activeSector)
  const staticBackProps = useMemo<Anime2DViewProps>(
    () => ({
      uid,
      config,
      microProgress: 0,
      mirrored: false,
      isBlinking: false,
      gazeOffset: { x: 0, y: 0 },
      skinBase,
      skinShadow,
      skinDeepShadow,
      skinLine,
      hairPal,
      clothPal,
      accentPal,
      rawIris,
      irisDark,
      irisMidDeep,
      irisBright,
      featureInk,
      lashInk,
      sockFill,
      sockLine,
      headShape,
      faceWidth,
      eyeSize,
      eyeSpacing,
      accessories,
      expr,
      hairStyle,
      eyeShape,
      eyebrowStyle,
      eyelashStyle,
      noseStyle,
      outfitStyle,
      lowerOutfit,
      shoesStyle,
      glassesStyle,
      isOpenShoulderOutfit,
    }),
    [
      uid,
      config,
      skinBase,
      skinShadow,
      skinDeepShadow,
      skinLine,
      hairPal,
      clothPal,
      accentPal,
      rawIris,
      irisDark,
      irisMidDeep,
      irisBright,
      headShape,
      faceWidth,
      eyeSize,
      eyeSpacing,
      accessories,
      expr,
      hairStyle,
      eyeShape,
      eyebrowStyle,
      eyelashStyle,
      noseStyle,
      outfitStyle,
      lowerOutfit,
      shoesStyle,
      glassesStyle,
      isOpenShoulderOutfit,
    ]
  );

  // Memoized props for 3/4 & Side views (only updates when mirrored flips at 180°/0° so BISHσ text stays upright)
  const directionalViewProps = useMemo<Anime2DViewProps>(
    () => ({
      ...staticBackProps,
      mirrored: isSectorMirrored,
      isBlinking,
      gazeOffset,
    }),
    [staticBackProps, isSectorMirrored, isBlinking, gazeOffset]
  );

  // ============================================================================
  // FRONT EYE, EYEBROW, NOSE, MOUTH, GLASSES & RIBBON HELPERS (360x720 scale)
  // ============================================================================

  const renderAnimeEyeFront = (side: 'left' | 'right') => {
    const cx = side === 'left' ? leftEyeX : rightEyeX;
    const s = side === 'left' ? 1 : -1;
    const clipId = `${uid}_eyeClip_${side}`;
    const irisGradId = `${uid}_irisGrad_${side}`;
    const irisRadialId = `${uid}_irisRad_${side}`;

    let upperLash = '';
    let lowerLash = '';
    let clipPathD = '';
    let irisRadiusX = 8.8;
    let irisRadiusY = 10.0;

    if (eyeShape === 'round_anime') {
      upperLash = `M ${-s * 14.5} -1.5 C ${-s * 10} -12.5, ${s * 6} -13, ${s * 13} -2`;
      lowerLash = `M ${-s * 11.5} 8 C ${-s * 3} 11.5, ${s * 6} 11, ${s * 11.5} 6.5`;
      clipPathD = `M ${-s * 14.5} -1 C ${-s * 10} -12.5, ${s * 6} -13, ${s * 13} -1.5 C ${s * 13} 6.5, ${s * 6} 11, ${-s * 1.5} 11 C ${-s * 9} 11, ${-s * 14} 6.5, ${-s * 14.5} -1 Z`;
      irisRadiusX = 9.0;
      irisRadiusY = 10.3;
    } else if (eyeShape === 'sharp_classic') {
      upperLash = `M ${-s * 16} -3.5 C ${-s * 8.5} -10, ${s * 6} -10, ${s * 13.5} -0.8`;
      lowerLash = `M ${-s * 13} 6 C ${-s * 3} 9.5, ${s * 6.5} 8.8, ${s * 12} 5`;
      clipPathD = `M ${-s * 15} -3 C ${-s * 8.5} -10, ${s * 6} -10, ${s * 13.5} -0.8 C ${s * 13} 5, ${s * 6.5} 8.8, ${-s * 1.5} 8.8 C ${-s * 9} 8.8, ${-s * 14} 6, ${-s * 15} -3 Z`;
      irisRadiusX = 8.3;
      irisRadiusY = 9.2;
    } else if (eyeShape === 'soft_calm') {
      upperLash = `M ${-s * 14.5} 0.8 C ${-s * 8} -11, ${s * 6.5} -11.5, ${s * 13} -2`;
      lowerLash = `M ${-s * 12} 8 C ${-s * 3} 11, ${s * 6} 10, ${s * 11.5} 6`;
      clipPathD = `M ${-s * 14.5} 0.8 C ${-s * 8} -11, ${s * 6.5} -11.5, ${s * 13} -2 C ${s * 13} 6, ${s * 6} 10, ${-s * 1.5} 10 C ${-s * 9} 10, ${-s * 14} 7, ${-s * 14.5} 0.8 Z`;
      irisRadiusX = 8.7;
      irisRadiusY = 9.8;
    } else {
      upperLash = `M ${-s * 16.5} -5.8 C ${-s * 8.5} -10, ${s * 6} -10, ${s * 13} 0`;
      lowerLash = `M ${-s * 13.5} 5 C ${-s * 3.5} 10, ${s * 6.5} 9.5, ${s * 11.5} 6`;
      clipPathD = `M ${-s * 16} -5 C ${-s * 8.5} -10, ${s * 6} -10, ${s * 13} 0 C ${s * 12} 6, ${s * 6.5} 9.5, ${-s * 1.5} 9.5 C ${-s * 8.5} 9.5, ${-s * 14.5} 4.5, ${-s * 16} -5 Z`;
      irisRadiusX = 8.4;
      irisRadiusY = 9.3;
    }

    const pupilScale = expr === 'surprised' ? 0.78 : expr === 'mysterious' ? 0.94 : 1;
    const irisDropY = expr === 'shy' ? 1.0 : expr === 'surprised' ? -0.7 : 0.3;
    const dreamyTopClipShift = expr === 'mysterious' ? 4 : expr === 'shy' ? 1.8 : 0;
    const upperEyelidShadow = `M -18 -14 L 18 -14 L 18 ${-3 + dreamyTopClipShift} Q 0 ${-6.5 + dreamyTopClipShift} -18 ${-3 + dreamyTopClipShift} Z`;

    if (isBlinking) {
      return (
        <g key={side} transform={`translate(${cx}, ${eyeY}) scale(${eyeSize})`}>
          <path d={`M ${-s * 14} 1.5 Q 0 6 ${s * 12} 2`} fill="none" stroke={lashInk} strokeWidth="2.1" strokeLinecap="round" />
          <path d={`M ${-s * 14} 1.5 L ${-s * 17} -0.8`} fill="none" stroke={lashInk} strokeWidth="1.4" strokeLinecap="round" />
        </g>
      );
    }

    const upperStrokeWidth =
      eyelashStyle === 'minimal'
        ? 1.7
        : eyelashStyle === 'anime_dramatic'
          ? 3.0
          : eyelashStyle === 'long_lush'
            ? 2.5
            : 2.3;

    return (
      <g key={side} transform={`translate(${cx}, ${eyeY}) scale(${eyeSize})`}>
        <defs>
          <clipPath id={clipId}>
            <path d={clipPathD} />
          </clipPath>
          <linearGradient id={irisGradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={irisDark} />
            <stop offset="32%" stopColor={irisMidDeep} />
            <stop offset="65%" stopColor={rawIris} />
            <stop offset="90%" stopColor={irisBright} />
            <stop offset="100%" stopColor={lightenHex(irisBright, 0.36)} />
          </linearGradient>
          <radialGradient id={irisRadialId} cx="50%" cy="68%" r="55%">
            <stop offset="0%" stopColor={lightenHex(irisBright, 0.4)} stopOpacity="0.65" />
            <stop offset="55%" stopColor={rawIris} stopOpacity="0.15" />
            <stop offset="100%" stopColor={irisDark} stopOpacity="0" />
          </radialGradient>
        </defs>

        <path
          d={`M ${-s * 12.5} -11.5 Q 0 -16.5 ${s * 11} -11.5`}
          fill="none"
          stroke={skinLine}
          strokeWidth="0.9"
          strokeLinecap="round"
          opacity="0.52"
        />

        <g clipPath={`url(#${clipId})`}>
          <rect x="-19" y="-16" width="38" height="32" fill="#FFFFFF" />
          <rect x="-19" y="-16" width="38" height="7" fill="#EAE6F2" opacity="0.55" />

          <g transform={`translate(${gazeOffset.x}, ${gazeOffset.y + irisDropY})`}>
            <ellipse cx="0" cy="0" rx={irisRadiusX} ry={irisRadiusY} fill={`url(#${irisGradId})`} />
            <ellipse cx="0" cy="0" rx={irisRadiusX} ry={irisRadiusY} fill={`url(#${irisRadialId})`} />
            <path
              d={`M ${-irisRadiusX * 0.78} 2.6 Q 0 ${irisRadiusY * 0.96} ${irisRadiusX * 0.78} 2.6 Q 0 ${irisRadiusY * 0.56} ${-irisRadiusX * 0.78} 2.6 Z`}
              fill={irisBright}
              opacity="0.72"
            />
            <path
              d={`M ${-irisRadiusX * 0.54} 4.5 Q 0 ${irisRadiusY * 0.85} ${irisRadiusX * 0.54} 4.5`}
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="0.9"
              strokeLinecap="round"
              opacity="0.52"
            />
            <ellipse cx="0" cy="-0.8" rx={3.7 * pupilScale} ry={4.6 * pupilScale} fill="#171124" />
            <ellipse
              cx="0"
              cy={-irisRadiusY * 0.54}
              rx={irisRadiusX * 0.92}
              ry={irisRadiusY * 0.44}
              fill={irisDark}
              opacity="0.58"
            />
            <ellipse
              cx="0"
              cy="0"
              rx={irisRadiusX}
              ry={irisRadiusY}
              fill="none"
              stroke={irisDark}
              strokeWidth="1.15"
              opacity="0.88"
            />
            <ellipse
              cx="-3.3"
              cy="-4.1"
              rx="2.7"
              ry="2.0"
              transform="rotate(-18 -3.3 -4.1)"
              fill="#FFFFFF"
              opacity="0.97"
            />
            <circle cx="3.8" cy="4.2" r="1.3" fill="#FFFFFF" opacity="0.9" />
            {(expr === 'happy' || expr === 'smile') && (
              <circle cx="3.5" cy="-3.2" r="0.95" fill="#FFFFFF" opacity="0.82" />
            )}
          </g>

          <path d={upperEyelidShadow} fill="#31243B" opacity="0.18" />
          {expr === 'mysterious' && (
            <path d="M -19 -14 L 19 -14 L 19 -3 Q 0 -5 -19 -3 Z" fill={skinBase} stroke={lashInk} strokeWidth="1.5" />
          )}
        </g>

        <path d={upperLash} fill="none" stroke={lashInk} strokeWidth={upperStrokeWidth} strokeLinecap="round" />

        {eyelashStyle === 'natural' && (
          <path
            d={`M ${-s * 14} -1.5 Q ${-s * 16.5} -3.4 ${-s * 18} ${eyeShape === 'cat_eyes' ? -6.5 : -4}`}
            fill="none"
            stroke={lashInk}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        )}
        {eyelashStyle === 'long_lush' && (
          <g fill="none" stroke={lashInk} strokeLinecap="round">
            <path d={`M ${-s * 6.5} -10 Q ${-s * 9} -13.8 ${-s * 10.5} -15`} strokeWidth="1.2" />
            <path d={`M ${-s * 11} -7.2 Q ${-s * 14.2} -10.5 ${-s * 16.8} -12`} strokeWidth="1.35" />
            <path d={`M ${-s * 14.2} -2 Q ${-s * 17} -5 ${-s * 19.5} -6.8`} strokeWidth="1.6" />
          </g>
        )}
        {eyelashStyle === 'cat_winged' && (
          <path d={`M ${-s * 9.5} -8 Q ${-s * 15} -7.2 ${-s * 19.8} -9.5 Q ${-s * 17} -3.8 ${-s * 14} -0.8 Z`} fill={lashInk} />
        )}
        {eyelashStyle === 'anime_dramatic' && (
          <g fill="none" stroke={lashInk} strokeLinecap="round">
            <path d={`M ${s * 2.2} -11 Q ${s * 0.8} -14.5 ${-s * 0.8} -16`} strokeWidth="1.15" />
            <path d={`M ${-s * 5} -10.5 Q ${-s * 7.2} -15 ${-s * 9.5} -16.2`} strokeWidth="1.4" />
            <path d={`M ${-s * 11} -7.2 Q ${-s * 15.2} -11.5 ${-s * 18.5} -13`} strokeWidth="1.6" />
            <path d={`M ${-s * 14} -1.5 Q ${-s * 17.5} -4.5 ${-s * 20} -5.8`} strokeWidth="1.75" />
            <path d={`M ${-s * 11.5} 8 Q ${-s * 14} 8.8 ${-s * 16} 7.2`} strokeWidth="1.2" opacity="0.78" />
          </g>
        )}
        {eyelashStyle === 'lower_doll' && (
          <g fill="none" stroke={lashInk} strokeLinecap="round">
            <path d={`M ${-s * 14} -1.5 Q ${-s * 16} -3.8 ${-s * 17.5} -4.8`} strokeWidth="1.45" />
            <path d={`M ${-s * 9.5} 9 L ${-s * 11} 12`} strokeWidth="1.05" />
            <path d={`M ${-s * 4.5} 10.5 L ${-s * 5.2} 13.6`} strokeWidth="1.05" />
            <path d={`M ${s * 1.5} 10.8 L ${s * 1.8} 13.6`} strokeWidth="1.05" />
            <path d={`M ${s * 7} 9.5 L ${s * 8} 12.2`} strokeWidth="1.05" />
          </g>
        )}

        <path
          d={lowerLash}
          fill="none"
          stroke={skinLine}
          strokeWidth={eyelashStyle === 'lower_doll' ? 1.1 : 0.9}
          strokeLinecap="round"
          opacity={eyelashStyle === 'minimal' ? 0.45 : 0.72}
        />
      </g>
    );
  };

  const renderEyebrowFront = (side: 'left' | 'right') => {
    const cx = side === 'left' ? leftEyeX : rightEyeX;
    const s = side === 'left' ? 1 : -1;
    let yOff = -19 * eyeSize;
    let tiltDeg = 0;

    if (expr === 'surprised') yOff -= 3.5;
    if (expr === 'shy') {
      yOff -= 0.8;
      tiltDeg = s * -9;
    } else if (expr === 'mysterious') {
      yOff += 1.2;
      tiltDeg = s * 6;
    } else if (expr === 'happy') {
      yOff -= 2.2;
      tiltDeg = s * -3;
    }

    const browPath =
      eyebrowStyle === 'soft'
        ? `M ${-s * 11.5} 1.5 Q 0 -2.2 ${s * 11} 0.8`
        : eyebrowStyle === 'confident'
          ? `M ${-s * 12.5} 2.2 Q ${-s * 2} -3 ${s * 11.5} 1.5`
          : `M ${-s * 10} 0.8 Q 0 -3 ${s * 9.5} 1.5`;

    return (
      <g key={`brow_${side}`} transform={`translate(${cx}, ${eyeY + yOff}) rotate(${tiltDeg})`}>
        <path
          d={browPath}
          fill="none"
          stroke={hairPal.line}
          strokeWidth={eyebrowStyle === 'confident' ? 1.85 : 1.45}
          strokeLinecap="round"
        />
      </g>
    );
  };

  const renderNoseFront = () => {
    if (noseStyle === 'dot') {
      return <circle cx="180" cy="153" r="1.05" fill={skinLine} opacity="0.65" />;
    }
    if (noseStyle === 'line') {
      return (
        <path
          d="M 180 147 L 178.5 154 L 180.8 154.6"
          fill="none"
          stroke={skinLine}
          strokeWidth="1.15"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.72"
        />
      );
    }
    return (
      <g>
        <path d="M 180 147.5 L 178 154.5 L 181.5 155 Z" fill={skinShadow} opacity="0.72" />
        <path
          d="M 178.5 154 L 181 154.5"
          fill="none"
          stroke={skinLine}
          strokeWidth="1.15"
          strokeLinecap="round"
          opacity="0.78"
        />
      </g>
    );
  };

  const renderMouthFront = () => {
    const my = 170;
    if (expr === 'happy') {
      return (
        <g>
          <path
            d={`M 171 ${my - 0.5} Q 180 ${my + 1.5} 189 ${my - 0.5} C 188 ${my + 9.5}, 172 ${my + 9.5}, 171 ${my - 0.5} Z`}
            fill="#A63F53"
            stroke={skinLine}
            strokeWidth="1.25"
            strokeLinejoin="round"
          />
          <path d={`M 174 ${my + 5} Q 180 ${my + 1.5} 186 ${my + 5} Q 180 ${my + 8} 174 ${my + 5} Z`} fill="#EE7E8B" />
          <path d={`M 173 ${my} Q 180 ${my + 1.5} 187 ${my} L 186 ${my + 1.8} Q 180 ${my + 2.5} 174 ${my + 1.8} Z`} fill="#FFFFFF" />
        </g>
      );
    }
    if (expr === 'surprised') {
      return <ellipse cx="180" cy={my + 3} rx="3.8" ry="4.8" fill="#BA4D60" stroke={skinLine} strokeWidth="1.25" />;
    }
    if (expr === 'shy') {
      return (
        <path
          d={`M 174 ${my + 1.5} Q 177 ${my + 3.8} 180 ${my + 1.5} Q 183 ${my + 3.8} 186 ${my + 1.5}`}
          fill="none"
          stroke={featureInk}
          strokeWidth="1.25"
          strokeLinecap="round"
        />
      );
    }
    if (expr === 'mysterious') {
      return (
        <path
          d={`M 173.5 ${my + 1.5} Q 180.5 ${my + 3} 187.5 ${my - 0.8}`}
          fill="none"
          stroke={featureInk}
          strokeWidth="1.3"
          strokeLinecap="round"
        />
      );
    }
    if (expr === 'smile') {
      return (
        <g>
          <path d={`M 172 ${my} Q 180 ${my + 5} 188 ${my}`} fill="none" stroke={featureInk} strokeWidth="1.35" strokeLinecap="round" />
          <path d={`M 177 ${my + 4.8} Q 180 ${my + 6} 183 ${my + 4.8}`} fill="none" stroke={skinShadow} strokeWidth="1.0" strokeLinecap="round" />
        </g>
      );
    }
    return (
      <path d={`M 174 ${my + 0.8} Q 180 ${my + 3} 186 ${my + 0.8}`} fill="none" stroke={featureInk} strokeWidth="1.25" strokeLinecap="round" />
    );
  };

  const renderGlassesFront = () => {
    if (glassesStyle === 'none') return null;

    const r = 15.5 * eyeSize;
    const rw = 17.5 * eyeSize;
    const rh = 12 * eyeSize;
    const lx = leftEyeX;
    const rx = rightEyeX;
    const ly = eyeY + 0.5;

    const frameStroke =
      glassesStyle === 'round_gold' ? '#D9B166' : glassesStyle === 'half_rim' ? '#94A3B8' : '#24202D';
    const lensTint =
      glassesStyle === 'sunglasses'
        ? 'rgba(20, 17, 30, 0.72)'
        : glassesStyle === 'round_gold'
          ? 'rgba(255, 248, 232, 0.16)'
          : 'rgba(224, 242, 254, 0.18)';

    return (
      <g id="layer-glasses">
        {glassesStyle === 'round_gold' && (
          <g>
            <circle cx={lx} cy={ly} r={r} fill={lensTint} />
            <circle cx={rx} cy={ly} r={r} fill={lensTint} />
            <g fill="none" stroke={frameStroke} strokeWidth="1.65" strokeLinecap="round">
              <circle cx={lx} cy={ly} r={r} />
              <circle cx={rx} cy={ly} r={r} />
              <path d={`M ${lx + r} ${ly - 1.5} Q 180 ${ly - 5} ${rx - r} ${ly - 1.5}`} />
              <line x1={lx - r} y1={ly - 2} x2={leftEarX + 3} y2={ly - 4} />
              <line x1={rx + r} y1={ly - 2} x2={rightEarX - 3} y2={ly - 4} />
            </g>
          </g>
        )}
        {glassesStyle === 'classic_black' && (
          <g>
            <rect x={lx - rw} y={ly - rh} width={rw * 2} height={rh * 2} rx={4.5 * eyeSize} fill={lensTint} />
            <rect x={rx - rw} y={ly - rh} width={rw * 2} height={rh * 2} rx={4.5 * eyeSize} fill={lensTint} />
            <g fill="none" stroke={frameStroke} strokeWidth="2.0" strokeLinejoin="round" strokeLinecap="round">
              <rect x={lx - rw} y={ly - rh} width={rw * 2} height={rh * 2} rx={4.5 * eyeSize} />
              <rect x={rx - rw} y={ly - rh} width={rw * 2} height={rh * 2} rx={4.5 * eyeSize} />
              <path d={`M ${lx + rw} ${ly - 2} Q 180 ${ly - 5} ${rx - rw} ${ly - 2}`} strokeWidth="1.7" />
              <line x1={lx - rw} y1={ly - 3.5} x2={leftEarX + 3} y2={ly - 5} strokeWidth="1.5" />
              <line x1={rx + rw} y1={ly - 3.5} x2={rightEarX - 3} y2={ly - 5} strokeWidth="1.5" />
            </g>
          </g>
        )}
        {glassesStyle === 'cat_eye' && (
          <g>
            <path
              d={`M ${lx - rw * 1.12} ${ly - rh * 1.08} L ${lx + rw * 0.92} ${ly - rh * 0.72} C ${lx + rw * 0.98} ${ly + rh * 0.95}, ${lx + rw * 0.2} ${ly + rh * 1.1}, ${lx - rw * 0.2} ${ly + rh * 1.02} C ${lx - rw * 0.85} ${ly + rh * 0.92}, ${lx - rw * 1.05} ${ly + rh * 0.1}, ${lx - rw * 1.12} ${ly - rh * 1.08} Z`}
              fill={lensTint}
              stroke={frameStroke}
              strokeWidth="1.9"
              strokeLinejoin="round"
            />
            <path
              d={`M ${rx + rw * 1.12} ${ly - rh * 1.08} L ${rx - rw * 0.92} ${ly - rh * 0.72} C ${rx - rw * 0.98} ${ly + rh * 0.95}, ${rx - rw * 0.2} ${ly + rh * 1.1}, ${rx + rw * 0.2} ${ly + rh * 1.02} C ${rx + rw * 0.85} ${ly + rh * 0.92}, ${rx + rw * 1.05} ${ly + rh * 0.1}, ${rx + rw * 1.12} ${ly - rh * 1.08} Z`}
              fill={lensTint}
              stroke={frameStroke}
              strokeWidth="1.9"
              strokeLinejoin="round"
            />
            <path d={`M ${lx + rw * 0.92} ${ly - rh * 0.6} Q 180 ${ly - rh * 0.9} ${rx - rw * 0.92} ${ly - rh * 0.6}`} fill="none" stroke={frameStroke} strokeWidth="1.6" />
            <line x1={lx - rw * 1.08} y1={ly - rh * 0.95} x2={leftEarX + 3} y2={ly - 5} stroke={frameStroke} strokeWidth="1.5" />
            <line x1={rx + rw * 1.08} y1={ly - rh * 0.95} x2={rightEarX - 3} y2={ly - 5} stroke={frameStroke} strokeWidth="1.5" />
          </g>
        )}
        {glassesStyle === 'half_rim' && (
          <g>
            <rect x={lx - rw} y={ly - rh * 0.92} width={rw * 2} height={rh * 1.84} rx={3 * eyeSize} fill={lensTint} />
            <rect x={rx - rw} y={ly - rh * 0.92} width={rw * 2} height={rh * 1.84} rx={3 * eyeSize} fill={lensTint} />
            <g fill="none" stroke={frameStroke} strokeWidth="1.8" strokeLinecap="round">
              <path d={`M ${lx - rw} ${ly - rh * 0.2} L ${lx - rw} ${ly - rh * 0.7} Q ${lx} ${ly - rh * 1.05} ${lx + rw} ${ly - rh * 0.7} L ${lx + rw} ${ly - rh * 0.2}`} />
              <path d={`M ${rx - rw} ${ly - rh * 0.2} L ${rx - rw} ${ly - rh * 0.7} Q ${rx} ${ly - rh * 1.05} ${rx + rw} ${ly - rh * 0.7} L ${rx + rw} ${ly - rh * 0.2}`} />
              <path d={`M ${lx + rw} ${ly - rh * 0.5} Q 180 ${ly - rh * 0.85} ${rx - rw} ${ly - rh * 0.5}`} strokeWidth="1.4" />
              <line x1={lx - rw} y1={ly - rh * 0.55} x2={leftEarX + 3} y2={ly - 5} strokeWidth="1.4" />
              <line x1={rx + rw} y1={ly - rh * 0.55} x2={rightEarX - 3} y2={ly - 5} strokeWidth="1.4" />
            </g>
          </g>
        )}
        {glassesStyle === 'sunglasses' && (
          <g>
            <path
              d={`M ${lx - rw * 1.08} ${ly - rh} L ${lx + rw * 0.98} ${ly - rh * 0.88} C ${lx + rw} ${ly + rh * 1.05}, ${lx + rw * 0.2} ${ly + rh * 1.18}, ${lx - rw * 0.15} ${ly + rh * 1.12} C ${lx - rw * 0.9} ${ly + rh * 1.04}, ${lx - rw * 1.06} ${ly + rh * 0.2}, ${lx - rw * 1.08} ${ly - rh} Z`}
              fill={lensTint}
              stroke={frameStroke}
              strokeWidth="2.0"
              strokeLinejoin="round"
            />
            <path
              d={`M ${rx + rw * 1.08} ${ly - rh} L ${rx - rw * 0.98} ${ly - rh * 0.88} C ${rx - rw} ${ly + rh * 1.05}, ${rx - rw * 0.2} ${ly + rh * 1.18}, ${rx + rw * 0.15} ${ly + rh * 1.12} C ${rx + rw * 0.9} ${ly + rh * 1.04}, ${rx + rw * 1.06} ${ly + rh * 0.2}, ${rx + rw * 1.08} ${ly - rh} Z`}
              fill={lensTint}
              stroke={frameStroke}
              strokeWidth="2.0"
              strokeLinejoin="round"
            />
            <path d={`M ${lx + rw * 0.96} ${ly - rh * 0.55} Q 180 ${ly - rh * 0.85} ${rx - rw * 0.96} ${ly - rh * 0.55}`} fill="none" stroke={frameStroke} strokeWidth="1.8" />
            <line x1={lx - rw * 1.06} y1={ly - rh * 0.72} x2={leftEarX + 3} y2={ly - 5} stroke={frameStroke} strokeWidth="1.7" />
            <line x1={rx + rw * 1.06} y1={ly - rh * 0.72} x2={rightEarX - 3} y2={ly - 5} stroke={frameStroke} strokeWidth="1.7" />
          </g>
        )}
        {glassesStyle === 'bisho_prism_glasses' && (
          <g strokeLinejoin="round">
            {/* Sharp dark-tinted polygon frames */}
            <polygon
              points={`${lx - rw * 1.12},${ly - rh * 0.75} ${lx + rw * 0.88},${ly - rh * 1.02} ${lx + rw * 1.05},${ly + rh * 0.15} ${lx + rw * 0.55},${ly + rh * 0.96} ${lx - rw * 0.72},${ly + rh * 0.86} ${lx - rw * 1.12},${ly + rh * 0.05}`}
              fill={`url(#${uid}_bishoLensGrad)`}
              stroke={BISHO_PALETTE.obsidian}
              strokeWidth="2.0"
            />
            <polygon
              points={`${rx + rw * 1.12},${ly - rh * 0.75} ${rx - rw * 0.88},${ly - rh * 1.02} ${rx - rw * 1.05},${ly + rh * 0.15} ${rx - rw * 0.55},${ly + rh * 0.96} ${rx + rw * 0.72},${ly + rh * 0.86} ${rx + rw * 1.12},${ly + rh * 0.05}`}
              fill={`url(#${uid}_bishoLensGrad)`}
              stroke={BISHO_PALETTE.obsidian}
              strokeWidth="2.0"
            />
            {/* Glowing purple-magenta brow edge */}
            <path
              d={`M ${lx - rw * 1.08} ${ly - rh * 0.72} L ${lx + rw * 0.85} ${ly - rh * 0.98} M ${rx + rw * 1.08} ${ly - rh * 0.72} L ${rx - rw * 0.85} ${ly - rh * 0.98}`}
              fill="none"
              stroke={`url(#${uid}_bishoPipingGrad)`}
              strokeWidth="1.45"
              strokeLinecap="round"
            />
            {/* Angular silver-obsidian bridge */}
            <path
              d={`M ${lx + rw * 0.92} ${ly - rh * 0.4} L 180 ${ly - rh * 0.72} L ${rx - rw * 0.92} ${ly - rh * 0.4}`}
              fill="none"
              stroke={BISHO_PALETTE.silverTrim}
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            {/* Diagonal violet-magenta prism specular highlights */}
            <line x1={lx - rw * 0.55} y1={ly + rh * 0.52} x2={lx + rw * 0.15} y2={ly - rh * 0.65} stroke="#D946EF" strokeWidth="1.7" strokeLinecap="round" opacity="0.82" />
            <line x1={lx - rw * 0.12} y1={ly + rh * 0.52} x2={lx + rw * 0.42} y2={ly - rh * 0.52} stroke="#FFFFFF" strokeWidth="0.95" strokeLinecap="round" opacity="0.7" />
            <line x1={rx - rw * 0.45} y1={ly + rh * 0.52} x2={rx + rw * 0.25} y2={ly - rh * 0.65} stroke="#D946EF" strokeWidth="1.7" strokeLinecap="round" opacity="0.82" />
            <line x1={rx - rw * 0.02} y1={ly + rh * 0.52} x2={rx + rw * 0.52} y2={ly - rh * 0.52} stroke="#FFFFFF" strokeWidth="0.95" strokeLinecap="round" opacity="0.7" />
            {/* Temple arms with silver-purple σ hinge dots */}
            <line x1={lx - rw * 1.1} y1={ly - rh * 0.52} x2={leftEarX + 3} y2={ly - 5} stroke={BISHO_PALETTE.obsidian} strokeWidth="1.8" />
            <line x1={rx + rw * 1.1} y1={ly - rh * 0.52} x2={rightEarX - 3} y2={ly - 5} stroke={BISHO_PALETTE.obsidian} strokeWidth="1.8" />
            <circle cx={lx - rw * 1.06} cy={ly - rh * 0.45} r="1.8" fill="#C084FC" stroke="#FFFFFF" strokeWidth="0.55" />
            <circle cx={rx + rw * 1.06} cy={ly - rh * 0.45} r="1.8" fill="#C084FC" stroke="#FFFFFF" strokeWidth="0.55" />
          </g>
        )}

        {glassesStyle !== 'bisho_prism_glasses' && (
          <g stroke="#FFFFFF" strokeWidth="1.2" strokeLinecap="round" opacity={glassesStyle === 'sunglasses' ? 0.42 : 0.56}>
            <line x1={lx - 8 * eyeSize} y1={ly - 6 * eyeSize} x2={lx - 2 * eyeSize} y2={ly - 11 * eyeSize} />
            <line x1={lx - 5 * eyeSize} y1={ly - 2 * eyeSize} x2={lx - 0.8 * eyeSize} y2={ly - 6.5 * eyeSize} strokeWidth="0.9" />
            <line x1={rx - 8 * eyeSize} y1={ly - 6 * eyeSize} x2={rx - 2 * eyeSize} y2={ly - 11 * eyeSize} />
            <line x1={rx - 5 * eyeSize} y1={ly - 2 * eyeSize} x2={rx - 0.8 * eyeSize} y2={ly - 6.5 * eyeSize} strokeWidth="0.9" />
          </g>
        )}
      </g>
    );
  };

  const renderSideRibbonFront = () => {
    let rx = 142;
    let ry = 82;
    let rot = -22;
    let scale = 0.78;

    if (hairStyle === 'side_ponytail') {
      rx = 228;
      ry = 112;
      rot = 18;
      scale = 0.76;
    } else if (hairStyle === 'royal_bun') {
      rx = 180;
      ry = 60;
      rot = 0;
      scale = 0.84;
    } else if (hairStyle === 'twin_tails') {
      return (
        <g>
          {[
            { x: 130, y: 90, r: -28 },
            { x: 230, y: 90, r: 28 },
          ].map((pos, idx) => (
            <g
              key={idx}
              transform={`translate(${pos.x}, ${pos.y}) rotate(${pos.r}) scale(0.68)`}
              stroke={accentPal.line}
              strokeWidth="1.5"
              strokeLinejoin="round"
            >
              <path d="M -2 3 L -10 22 L -3 19 Z" fill={accentPal.shadow} />
              <path d="M 2 3 L 10 22 L 3 19 Z" fill={accentPal.shadow} />
              <path d="M 0 0 C -10 -12, -22 -8, -18 4 C -14 10, -4 6, 0 2 Z" fill={accentPal.base} />
              <path d="M 0 0 C 10 -12, 22 -8, 18 4 C 14 10, 4 6, 0 2 Z" fill={accentPal.base} />
              <circle cx="0" cy="1" r="4.2" fill={accentPal.highlight} />
            </g>
          ))}
        </g>
      );
    }

    return (
      <g
        transform={`translate(${rx}, ${ry}) rotate(${rot}) scale(${scale})`}
        stroke={accentPal.line}
        strokeWidth="1.5"
        strokeLinejoin="round"
      >
        <path d="M -2 3 L -11 25 L -3 21 Z" fill={accentPal.shadow} />
        <path d="M 2 3 L 11 25 L 3 21 Z" fill={accentPal.shadow} />
        <path d="M 0 0 C -11 -13, -24 -9, -19 4 C -15 11, -5 6, 0 2 Z" fill={accentPal.base} />
        <path d="M 0 0 C 11 -13, 24 -9, 19 4 C 15 11, 5 6, 0 2 Z" fill={accentPal.base} />
        <circle cx="0" cy="1" r="4.5" fill={accentPal.highlight} />
      </g>
    );
  };

  // ============================================================================
  // SHARED FULL-BODY FRONT LOWER ANATOMY (Legs, Socks, Lower Outfit & Shoes)
  // ============================================================================
  const renderFrontLegsAndShoes = (isBack = false) => {
    const showFullLegs = lowerOutfit !== 'long_dress';
    const sockTopY = lowerOutfit === 'pleated_skirt' ? 508 : 576;

    return (
      <g strokeLinecap="round" strokeLinejoin="round">
        {/* Graceful Full Standing Legs */}
        {showFullLegs && (
          <g>
            {/* Left Leg */}
            <path
              d="M 150 374 C 146 436, 150 486, 154 532 C 155 566, 157 596, 159 628 L 171 628 C 173 594, 174 562, 175 524 C 176 482, 178 434, 179 374 Z"
              fill={skinBase}
              stroke={skinLine}
              strokeWidth="1.45"
            />
            {/* Right Leg */}
            <path
              d="M 181 374 C 182 434, 184 482, 185 524 C 186 562, 187 594, 189 628 L 201 628 C 203 596, 205 566, 206 532 C 210 486, 214 436, 210 374 Z"
              fill={skinBase}
              stroke={skinLine}
              strokeWidth="1.45"
            />
            {/* Delicate Knee Shading */}
            {!isBack ? (
              <g opacity="0.52">
                <path d="M 157 492 Q 163 498 169 492" fill="none" stroke={skinShadow} strokeWidth="1.8" />
                <path d="M 191 492 Q 197 498 203 492" fill="none" stroke={skinShadow} strokeWidth="1.8" />
              </g>
            ) : (
              <g opacity="0.45">
                <path d="M 157 494 Q 163 490 169 494" fill="none" stroke={skinShadow} strokeWidth="1.6" />
                <path d="M 191 494 Q 197 490 203 494" fill="none" stroke={skinShadow} strokeWidth="1.6" />
              </g>
            )}

            {/* Socks (visible unless wearing long pants or tall boots cover ankle) */}
            {lowerOutfit !== 'classic_pants' && shoesStyle !== 'heels' && (
              <g fill={sockFill} stroke={sockLine} strokeWidth="1.25">
                <path
                  d={`M 153 ${sockTopY} Q 163 ${sockTopY + 3} 175 ${sockTopY} L 172 628 L 158 628 Z`}
                />
                <path
                  d={`M 185 ${sockTopY} Q 197 ${sockTopY + 3} 207 ${sockTopY} L 202 628 L 188 628 Z`}
                />
                {/* Accent Stripe on Socks */}
                <path
                  d={`M 154 ${sockTopY + 7} Q 163 ${sockTopY + 9} 174 ${sockTopY + 7} M 186 ${sockTopY + 7} Q 197 ${sockTopY + 9} 206 ${sockTopY + 7}`}
                  fill="none"
                  stroke={accentPal.base}
                  strokeWidth="1.8"
                />
              </g>
            )}
          </g>
        )}

        {/* Ankles peek for Long Dress */}
        {lowerOutfit === 'long_dress' && (
          <g fill={skinBase} stroke={skinLine} strokeWidth="1.35">
            <rect x="158" y="596" width="13" height="32" rx="4" />
            <rect x="189" y="596" width="13" height="32" rx="4" />
          </g>
        )}

        {/* LOWER OUTFIT GARMENT */}
        {lowerOutfit === 'pleated_skirt' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path
              d="M 149 332 L 211 332 C 220 368, 229 412, 236 448 Q 180 458 124 448 C 131 412, 140 368, 149 332 Z"
              fill={clothPal.base}
            />
            {/* Crisp Knife Pleats */}
            <g stroke={clothPal.shadow} strokeWidth="1.5">
              <line x1="158" y1="342" x2="142" y2="447" />
              <line x1="168" y1="342" x2="160" y2="450" />
              <line x1="180" y1="342" x2="180" y2="452" />
              <line x1="192" y1="342" x2="200" y2="450" />
              <line x1="202" y1="342" x2="218" y2="447" />
            </g>
            {/* Accent Trim & Waistband */}
            <path d="M 127 438 Q 180 448 233 438" fill="none" stroke={accentPal.base} strokeWidth="2.8" />
            <rect x="148" y="328" width="64" height="10" rx="2" fill={clothPal.shadow} />
          </g>
        )}

        {lowerOutfit === 'classic_pants' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path
              d="M 149 330 L 211 330 C 216 374, 214 492, 206 618 L 185 618 C 183 526, 182 436, 180 398 C 178 436, 177 526, 175 618 L 154 618 C 146 492, 144 374, 149 330 Z"
              fill={clothPal.base}
            />
            {/* Tailored Center Crease & Belt */}
            <path d="M 164 388 L 164 606 M 196 388 L 196 606" fill="none" stroke={clothPal.shadow} strokeWidth="1.5" opacity="0.6" />
            <rect x="148" y="328" width="64" height="10" rx="2" fill={clothPal.deep} />
            <rect x="174" y="329" width="12" height="8" rx="1.5" fill={accentPal.highlight} stroke={accentPal.line} strokeWidth="1.2" />
          </g>
        )}

        {lowerOutfit === 'long_dress' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path
              d="M 149 332 L 211 332 C 224 416, 236 512, 244 606 Q 180 622 116 606 C 124 512, 136 416, 149 332 Z"
              fill={clothPal.base}
            />
            {/* Flowing Drape Folds */}
            <path
              d="M 158 352 C 148 446, 140 530, 136 604 M 180 352 L 180 612 M 202 352 C 212 446, 220 530, 224 604"
              fill="none"
              stroke={clothPal.shadow}
              strokeWidth="1.8"
              opacity="0.7"
            />
            <path d="M 119 594 Q 180 610 241 594" fill="none" stroke={accentPal.base} strokeWidth="3.2" />
            <path d="M 149 332 Q 180 342 211 332" fill="none" stroke={accentPal.base} strokeWidth="4.2" />
          </g>
        )}

        {lowerOutfit === 'chic_shorts' && (
          <g stroke={clothPal.line} strokeWidth="1.5">
            <path
              d="M 149 330 L 211 330 L 218 408 L 184 408 L 180 384 L 176 408 L 142 408 Z"
              fill={clothPal.base}
            />
            <rect x="142" y="401" width="34" height="7" rx="1.5" fill={clothPal.shadow} />
            <rect x="184" y="401" width="34" height="7" rx="1.5" fill={clothPal.shadow} />
            <rect x="148" y="328" width="64" height="10" rx="2" fill={clothPal.deep} />
            <rect x="174" y="329" width="12" height="8" rx="1.5" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.1" />
          </g>
        )}

        {/* FOOTWEAR (y = 564..668) */}
        {[1, -1].map((dir) => (
          <g
            key={`shoe_${dir}`}
            transform={dir === -1 ? 'translate(360, 0) scale(-1, 1)' : undefined}
          >
            {shoesStyle === 'sneakers' && (
              <g stroke="#262230" strokeWidth="1.4">
                <path
                  d="M 157 624 L 172 624 L 174 646 C 175 656, 173 664, 162 664 C 151 664, 146 658, 149 646 Z"
                  fill="#F5F5F7"
                />
                <path d="M 148 656 L 174 656 L 173 664 C 165 666, 152 666, 148 661 Z" fill="#FFFFFF" />
                <path d="M 154 646 L 171 649" stroke={accentPal.base} strokeWidth="2.5" />
                {!isBack && (
                  <path d="M 159 632 L 169 632 M 157 638 L 170 638" stroke="#94A3B8" strokeWidth="1.4" />
                )}
              </g>
            )}

            {shoesStyle === 'boots' && (
              <g stroke="#1C1824" strokeWidth="1.4">
                <path
                  d="M 154 562 Q 164 566 174 562 L 174 648 C 175 658, 172 665, 162 665 C 151 665, 147 659, 150 647 Z"
                  fill="#292534"
                />
                <path d="M 149 658 L 174 658 L 173 666 L 149 666 Z" fill="#181520" />
                <path d="M 154 614 L 174 614" stroke={accentPal.base} strokeWidth="2.4" />
                {isBack && (
                  <line x1="164" y1="566" x2="164" y2="656" stroke="#64748B" strokeWidth="1.3" strokeDasharray="3 2" />
                )}
              </g>
            )}

            {shoesStyle === 'loafers' && (
              <g stroke="#241918" strokeWidth="1.4">
                <path
                  d="M 156 626 Q 165 631 173 626 L 174 648 C 175 659, 171 664, 162 664 C 152 664, 148 658, 151 646 Z"
                  fill="#3A2322"
                />
                <path d="M 150 658 L 174 658 L 173 665 L 150 665 Z" fill="#211414" />
                {!isBack && (
                  <rect x="157" y="637" width="14" height="5" rx="2" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.1" />
                )}
              </g>
            )}

            {shoesStyle === 'heels' && (
              <g stroke="#241922" strokeWidth="1.35">
                <path
                  d="M 157 624 L 172 624 L 173 650 C 174 659, 170 665, 161 665 C 152 665, 149 659, 152 648 Z"
                  fill={clothPal.base}
                />
                {!isBack && <ellipse cx="163" cy="636" rx="5.5" ry="9" fill={skinBase} stroke={skinLine} strokeWidth="1.1" />}
                <line x1="156" y1="625" x2="173" y2="625" stroke={accentPal.base} strokeWidth="2.2" />
                {isBack && <rect x="160" y="654" width="6" height="14" rx="1.5" fill={clothPal.deep} />}
              </g>
            )}
          </g>
        ))}
      </g>
    );
  };

  // ============================================================================
  // SHARED FULL-BODY FRONT ARMS & HANDS (Resting Gracefully at Sides)
  // ============================================================================
  const renderFrontArmsAndHands = (isBack = false) => {
    const showBareHands = true;
    const isOffShoulder = isOpenShoulderOutfit;
    const isShortSleeveTee = outfitStyle === 'bisho_core_tee';
    const isBishoLongSleeve =
      outfitStyle === 'bisho_tech_hoodie' ||
      outfitStyle === 'bisho_orbital_jacket' ||
      outfitStyle === 'bisho_royal_blazer';

    const sleeveFill =
      outfitStyle === 'bisho_tech_hoodie'
        ? BISHO_PALETTE.obsidianDeep
        : isBishoLongSleeve
          ? BISHO_PALETTE.obsidian
          : clothPal.base;
    const sleeveStroke = isBishoLongSleeve ? BISHO_PALETTE.lineInk : clothPal.line;

    return (
      <g strokeLinecap="round" strokeLinejoin="round">
        {[1, -1].map((dir) => (
          <g
            key={`arm_${dir}`}
            transform={dir === -1 ? 'translate(360, 0) scale(-1, 1)' : undefined}
          >
            {/* Bare Arm (for off-shoulder evening dress or lower arm under BISHσ Core Tee) */}
            {(isOffShoulder || isShortSleeveTee) && (
              <path
                d="M 134 252 C 122 284, 114 334, 112 386 L 126 388 C 129 342, 134 294, 145 264 Z"
                fill={skinBase}
                stroke={skinLine}
                strokeWidth="1.45"
              />
            )}

            {/* Boxy Short Sleeve for BISHσ Core Tee */}
            {isShortSleeveTee && (
              <g>
                <path
                  d="M 145 230 L 122 243 C 115 262, 111 284, 110 304 L 138 308 C 141 286, 144 268, 149 252 Z"
                  fill={BISHO_PALETTE.teeBase}
                  stroke={BISHO_PALETTE.lineInk}
                  strokeWidth="1.5"
                />
                <path
                  d="M 111 297 L 138 301"
                  fill="none"
                  stroke={`url(#${uid}_bishoPipingGrad)`}
                  strokeWidth="2.6"
                />
                <path
                  d="M 112 302 L 137 306"
                  fill="none"
                  stroke={BISHO_PALETTE.hairlineTrim}
                  strokeWidth="1.0"
                />
              </g>
            )}

            {/* Long Sleeves (standard outfits + BISHσ long-sleeve signature outfits) */}
            {!isOffShoulder && !isShortSleeveTee && (
              <g>
                <path
                  d="M 144 230 L 126 242 C 114 274, 108 326, 106 382 L 130 384 C 134 334, 139 294, 148 264 Z"
                  fill={sleeveFill}
                  stroke={sleeveStroke}
                  strokeWidth="1.5"
                />
                {/* Sleeve Crease */}
                <path
                  d="M 122 308 Q 116 342 117 376"
                  fill="none"
                  stroke={isBishoLongSleeve ? BISHO_PALETTE.slatePanel : clothPal.shadow}
                  strokeWidth="2.1"
                />
                {/* Outfit-Specific Cuff & Sleeve Details */}
                {outfitStyle === 'school_blazer' || outfitStyle === 'classic_coat' ? (
                  <path d="M 106 374 L 130 376 L 129 384 L 106 382 Z" fill={clothPal.shadow} stroke={clothPal.line} strokeWidth="1.3" />
                ) : outfitStyle === 'street_jacket' ? (
                  <path d="M 118 258 L 111 366" fill="none" stroke={accentPal.base} strokeWidth="3.2" opacity="0.88" />
                ) : outfitStyle === 'bisho_tech_hoodie' ? (
                  <g>
                    <path d="M 144 230 L 126 242 L 120 264 L 142 256 Z" fill={BISHO_PALETTE.slateShoulder} />
                    <path d="M 120 264 L 142 256" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="2.0" />
                    <path d="M 106 372 L 130 374 L 129 384 L 106 382 Z" fill={BISHO_PALETTE.slatePanel} stroke={BISHO_PALETTE.lineInk} strokeWidth="1.2" />
                    <line x1="107" y1="373" x2="129" y2="375" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.4" />
                  </g>
                ) : outfitStyle === 'bisho_orbital_jacket' ? (
                  <g>
                    {/* Razor-sharp outer violet-magenta sleeve stripe */}
                    <path d="M 124 246 L 110 372" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="3.4" />
                    <path d="M 127 248 L 114 372" fill="none" stroke={BISHO_PALETTE.hairlineTrim} strokeWidth="0.9" />
                    <path d="M 106 372 L 130 374 L 129 384 L 106 382 Z" fill={BISHO_PALETTE.slatePanel} stroke={BISHO_PALETTE.lineInk} strokeWidth="1.2" />
                    <circle cx="118" cy="378" r="1.8" fill={BISHO_PALETTE.silverTrim} />
                  </g>
                ) : outfitStyle === 'bisho_royal_blazer' ? (
                  <g>
                    <path d="M 106 372 L 130 374 L 129 384 L 106 382 Z" fill={BISHO_PALETTE.slatePanel} stroke={BISHO_PALETTE.lineInk} strokeWidth="1.2" />
                    <line x1="107" y1="372" x2="129" y2="374" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.3" />
                    <circle cx="114" cy="378" r="1.5" fill={BISHO_PALETTE.silverTrim} />
                    <circle cx="120" cy="378.5" r="1.5" fill={BISHO_PALETTE.silverTrim} />
                  </g>
                ) : null}
              </g>
            )}

            {/* Slender Anime Hand & Fingers */}
            {showBareHands && (
              <g fill={skinBase} stroke={skinLine} strokeWidth="1.3">
                <path d="M 111 384 C 107 394, 107 408, 112 414 C 115 417, 119 415, 121 411 C 124 414, 127 410, 127 402 C 127 394, 127 388, 125 384 Z" />
                {!isBack && (
                  <path d="M 115 403 L 115 413 M 120 402 L 121 411" fill="none" stroke={skinLine} strokeWidth="1.0" opacity="0.65" />
                )}
              </g>
            )}
          </g>
        ))}
      </g>
    );
  };

  // ============================================================================
  // FRONT UPPER TORSO OUTFIT RENDERER (Full-Body Scale X=180, Y=220..352)
  // ============================================================================
  const renderFrontUpperOutfit = () => (
    <g id="layer-outfit-upper" strokeLinecap="round" strokeLinejoin="round">
      {outfitStyle === 'hoodie' && (
        <g stroke={clothPal.line} strokeWidth="1.5">
          <path
            d="M 152 228 L 126 244 C 126 276, 134 306, 144 338 L 216 338 C 226 306, 234 276, 234 244 L 208 228 C 194 244, 166 244, 152 228 Z"
            fill={clothPal.base}
          />
          <path d="M 145 232 C 142 216, 162 210, 180 210 C 198 210, 218 216, 215 232 C 219 250, 202 264, 180 264 C 158 264, 141 250, 145 232 Z" fill={clothPal.base} />
          <path d="M 155 228 C 158 245, 202 245, 205 228 C 198 220, 162 220, 155 228 Z" fill={clothPal.deep} />
          <path d="M 150 338 L 158 308 Q 180 302 202 308 L 210 338 Z" fill={clothPal.shadow} opacity="0.5" />
          <path d="M 168 254 Q 165 282 167 302 M 192 254 Q 195 282 193 302" fill="none" stroke={accentPal.base} strokeWidth="3.2" />
          <rect x="164" y="300" width="5" height="9" rx="2" fill={accentPal.highlight} stroke={accentPal.line} strokeWidth="1.1" />
          <rect x="191" y="300" width="5" height="9" rx="2" fill={accentPal.highlight} stroke={accentPal.line} strokeWidth="1.1" />
        </g>
      )}

      {outfitStyle === 'school_blazer' && (
        <g stroke={clothPal.line} strokeWidth="1.5">
          {/* Crisp Shirt */}
          <path d="M 154 228 L 146 336 L 214 336 L 206 228 C 194 238, 166 238, 154 228 Z" fill="#F8F7FA" stroke="#A6A0B8" />
          <path d="M 163 226 L 150 250 L 176 262 L 180 245 Z" fill="#FFFFFF" stroke="#B6B0C6" />
          <path d="M 197 226 L 210 250 L 184 262 L 180 245 Z" fill="#FFFFFF" stroke="#B6B0C6" />
          {/* Tailored Blazer */}
          <path
            d="M 154 228 L 126 244 L 144 338 L 216 338 L 234 244 L 206 228 L 180 304 Z"
            fill={clothPal.base}
          />
          <path d="M 154 228 L 140 272 L 156 278 L 180 304 Z" fill={clothPal.shadow} />
          <path d="M 206 228 L 220 272 L 204 278 L 180 304 Z" fill={clothPal.shadow} />
          <circle cx="180" cy="316" r="3.4" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.2" />
          {/* School Bow */}
          <g transform="translate(180, 258) scale(0.75)" stroke={accentPal.line} strokeWidth="1.5">
            <path d="M -4 4 L -16 38 L -5 35 Z" fill={accentPal.shadow} />
            <path d="M 4 4 L 16 38 L 5 35 Z" fill={accentPal.shadow} />
            <path d="M 0 0 C -16 -15, -32 -8, -26 7 C -20 17, -5 9, 0 3 Z" fill={accentPal.base} />
            <path d="M 0 0 C 16 -15, 32 -8, 26 7 C 20 17, 5 9, 0 3 Z" fill={accentPal.base} />
            <rect x="-5" y="-4" width="10" height="10" rx="3" fill={accentPal.highlight} />
          </g>
        </g>
      )}

      {outfitStyle === 'evening_dress' && (
        <g stroke={clothPal.line} strokeWidth="1.5">
          <path d="M 144 236 L 150 276 L 157 276 L 152 234 Z" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.3" />
          <path d="M 216 236 L 210 276 L 203 276 L 208 234 Z" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.3" />
          <path
            d="M 134 268 C 148 262, 166 270, 180 274 C 194 270, 212 262, 226 268 L 214 338 L 146 338 Z"
            fill={clothPal.base}
          />
          <path d="M 142 276 Q 162 290 180 282 Q 198 290 218 276" fill="none" stroke={accentPal.base} strokeWidth="3.2" />
          <circle cx="180" cy="286" r="4" fill={accentPal.highlight} stroke={accentPal.line} strokeWidth="1.2" />
        </g>
      )}

      {outfitStyle === 'street_jacket' && (
        <g stroke={clothPal.line} strokeWidth="1.5">
          <path d="M 154 228 L 146 338 L 214 338 L 206 228 C 192 246, 168 246, 154 228 Z" fill={accentPal.base} stroke={accentPal.line} />
          <path d="M 164 300 L 196 300" stroke="#FFFFFF" strokeOpacity="0.72" strokeWidth="2.4" />
          <path d="M 155 228 L 126 244 L 142 338 L 166 338 L 168 258 Z" fill={clothPal.base} />
          <path d="M 205 228 L 234 244 L 218 338 L 194 338 L 192 258 Z" fill={clothPal.base} />
          <path d="M 154 228 L 164 260 M 206 228 L 196 260" stroke={clothPal.highlight} strokeWidth="4.2" />
        </g>
      )}

      {outfitStyle === 'knit_sweater' && (
        <g stroke={clothPal.line} strokeWidth="1.5">
          <path
            d="M 154 228 L 126 244 C 128 278, 134 308, 144 338 L 216 338 C 226 308, 232 278, 234 244 L 206 228 Z"
            fill={clothPal.base}
          />
          <path d="M 158 210 C 166 216, 194 216, 202 210 L 206 238 C 192 246, 168 246, 154 238 Z" fill={clothPal.shadow} />
          <path d="M 160 264 L 156 334 M 180 256 L 180 334 M 200 264 L 204 334" fill="none" stroke={clothPal.shadow} strokeWidth="1.4" opacity="0.5" />
          <circle cx="204" cy="268" r="4.5" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.2" />
        </g>
      )}

      {outfitStyle === 'classic_coat' && (
        <g stroke={clothPal.line} strokeWidth="1.5">
          <path d="M 158 224 L 202 224 L 196 302 L 164 302 Z" fill={accentPal.highlight} stroke={accentPal.line} />
          <path
            d="M 154 228 L 125 244 L 143 340 L 217 340 L 235 244 L 206 228 L 180 306 Z"
            fill={clothPal.base}
          />
          <path d="M 154 228 L 136 258 L 148 268 L 138 282 L 180 306 Z" fill={clothPal.shadow} />
          <path d="M 206 228 L 224 258 L 212 268 L 222 282 L 180 306 Z" fill={clothPal.shadow} />
          <line x1="180" y1="306" x2="180" y2="340" strokeWidth="1.4" />
          <circle cx="168" cy="322" r="3.4" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.2" />
          <circle cx="192" cy="322" r="3.4" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.2" />
        </g>
      )}

      {/* ================================================================
          OFFICIAL BISHσ SIGNATURE GEOMETRIC OUTFITS (FRONT 0°)
         ================================================================ */}
      {outfitStyle === 'bisho_tech_hoodie' && (
        <g stroke={BISHO_PALETTE.lineInk} strokeWidth="1.5">
          {/* Structured Obsidian Body */}
          <path
            d="M 152 228 L 126 244 C 127 278, 134 308, 143 338 L 217 338 C 226 308, 233 278, 234 244 L 208 228 C 194 242, 166 242, 152 228 Z"
            fill={BISHO_PALETTE.obsidianDeep}
          />
          {/* Angular Slate Shoulder Panels */}
          <path d="M 126 244 L 152 228 L 160 250 L 132 266 Z" fill={BISHO_PALETTE.slateShoulder} />
          <path d="M 234 244 L 208 228 L 200 250 L 228 266 Z" fill={BISHO_PALETTE.slateShoulder} />
          {/* Glowing Violet-Magenta Seam Piping */}
          <path d="M 132 266 L 160 250 M 228 266 L 200 250" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="2.1" />
          {/* Structured Tech Hood Collar */}
          <path
            d="M 146 232 C 143 215, 162 210, 180 210 C 198 210, 217 215, 214 232 C 218 250, 202 262, 180 262 C 158 262, 142 250, 146 232 Z"
            fill={BISHO_PALETTE.slatePanel}
          />
          <path d="M 154 228 C 158 244, 202 244, 206 228 C 198 220, 162 220, 154 228 Z" fill={BISHO_PALETTE.obsidian} />
          <path d="M 148 242 Q 180 264 212 242" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.6" />
          {/* Silver-Tipped Drawstrings */}
          <path d="M 168 254 L 166 284 M 192 254 L 194 284" fill="none" stroke={BISHO_PALETTE.silverTrim} strokeWidth="2.0" />
          <rect x="164" y="282" width="4" height="7" rx="1.2" fill="#FFFFFF" stroke={BISHO_PALETTE.lineInk} strokeWidth="0.9" />
          <rect x="192" y="282" width="4" height="7" rx="1.2" fill="#FFFFFF" stroke={BISHO_PALETTE.lineInk} strokeWidth="0.9" />
          {/* Crisp BISHσ Chest Wordmark */}
          <BishoWordmark x={180} y={295} scale={0.94} />
          {/* Geometric Kangaroo Pocket + Ribbed Hem */}
          <path d="M 149 334 L 157 310 L 203 310 L 211 334 Z" fill={BISHO_PALETTE.slatePanel} opacity="0.65" />
          <path d="M 157 310 L 203 310" fill="none" stroke={BISHO_PALETTE.hairlineTrim} strokeWidth="1.1" />
          <rect x="143" y="330" width="74" height="8" rx="1.5" fill={BISHO_PALETTE.obsidianAlt} />
          <line x1="145" y1="331" x2="215" y2="331" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.4" />
        </g>
      )}

      {outfitStyle === 'bisho_orbital_jacket' && (
        <g stroke={BISHO_PALETTE.lineInk} strokeWidth="1.5">
          {/* Matte Obsidian Cropped Bomber/Tech Jacket */}
          <path
            d="M 152 226 L 126 242 L 143 338 L 217 338 L 234 242 L 208 226 Z"
            fill={BISHO_PALETTE.obsidian}
          />
          {/* Angular Slate V-Chevron Chest Panels */}
          <path d="M 130 250 L 154 234 L 180 264 L 206 234 L 230 250 L 222 284 L 180 298 L 138 284 Z" fill={BISHO_PALETTE.slatePanel} />
          <path d="M 138 284 L 180 298 L 222 284" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="2.1" />
          <path d="M 154 234 L 180 264 L 206 234" fill="none" stroke={BISHO_PALETTE.hairlineTrim} strokeWidth="1.1" />
          {/* Architectural Stand Collar + Violet Piping */}
          <path d="M 155 227 L 160 212 L 200 212 L 205 227 L 180 238 Z" fill={BISHO_PALETTE.obsidianAlt} />
          <path d="M 160 214 L 200 214" fill="none" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.8" />
          {/* Metallic Silver Center Zipper */}
          <line x1="180" y1="236" x2="180" y2="337" stroke={BISHO_PALETTE.silverTrim} strokeWidth="2.3" />
          <rect x="177.5" y="242" width="5" height="8" rx="1.2" fill="#FFFFFF" stroke={BISHO_PALETTE.lineInk} strokeWidth="0.9" />
          {/* Mini Glowing Planet Emblem on Left Chest */}
          <BishoMiniEmblem uid={uid} x={200} y={268} scale={0.56} />
          {/* Hem Piping Band */}
          <rect x="143" y="330" width="74" height="8" rx="1.5" fill={BISHO_PALETTE.obsidianAlt} />
          <line x1="145" y1="331" x2="215" y2="331" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.8" />
        </g>
      )}

      {outfitStyle === 'bisho_royal_blazer' && (
        <g stroke={BISHO_PALETTE.lineInk} strokeWidth="1.5">
          {/* Crisp White Mock-Neck Inner Shirt */}
          <path d="M 161 215 L 199 215 L 202 232 L 196 306 L 164 306 L 158 232 Z" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.2" />
          <line x1="162" y1="221" x2="198" y2="221" stroke="#E2E8F0" strokeWidth="1.1" />
          {/* Deep Obsidian Tailored Blazer */}
          <path
            d="M 154 226 L 126 244 L 143 340 L 217 340 L 234 244 L 206 226 L 180 302 Z"
            fill={BISHO_PALETTE.obsidian}
          />
          {/* Satin Purple-Magenta Notched Lapels */}
          <path d="M 154 226 L 141 258 L 151 266 L 145 278 L 180 302 Z" fill={BISHO_PALETTE.slatePanel} />
          <path d="M 206 226 L 219 258 L 209 266 L 215 278 L 180 302 Z" fill={BISHO_PALETTE.slatePanel} />
          <path
            d="M 154 226 L 141 258 L 151 266 L 145 278 L 180 302 L 215 278 L 209 266 L 219 258 L 206 226"
            fill="none"
            stroke={`url(#${uid}_bishoPipingGrad)`}
            strokeWidth="1.7"
          />
          {/* Double-Breasted Metallic Silver Buttons */}
          <line x1="180" y1="302" x2="180" y2="340" stroke={BISHO_PALETTE.hairlineTrim} strokeWidth="1.1" />
          <circle cx="168" cy="314" r="3.0" fill={BISHO_PALETTE.silverTrim} stroke={BISHO_PALETTE.lineInk} strokeWidth="1.0" />
          <circle cx="192" cy="314" r="3.0" fill={BISHO_PALETTE.silverTrim} stroke={BISHO_PALETTE.lineInk} strokeWidth="1.0" />
          <circle cx="168" cy="328" r="3.0" fill={BISHO_PALETTE.silverTrim} stroke={BISHO_PALETTE.lineInk} strokeWidth="1.0" />
          <circle cx="192" cy="328" r="3.0" fill={BISHO_PALETTE.silverTrim} stroke={BISHO_PALETTE.lineInk} strokeWidth="1.0" />
          {/* Miniature Glowing Planet Lapel Pin */}
          <BishoMiniEmblem uid={uid} x={202} y={262} scale={0.44} />
        </g>
      )}

      {outfitStyle === 'bisho_core_tee' && (
        <g stroke={BISHO_PALETTE.lineInk} strokeWidth="1.5">
          {/* Boxy Obsidian Streetwear Tee */}
          <path
            d="M 153 228 L 126 244 L 142 338 L 218 338 L 234 244 L 207 228 C 194 240, 166 240, 153 228 Z"
            fill={BISHO_PALETTE.teeBase}
          />
          {/* Architectural Slate Shoulder Panel */}
          <path d="M 153 228 L 126 244 L 138 256 L 160 238 Z" fill={BISHO_PALETTE.slatePanel} />
          <path d="M 207 228 L 234 244 L 222 256 L 200 238 Z" fill={BISHO_PALETTE.slatePanel} />
          {/* Ribbed Crew Collar */}
          <path d="M 153 228 C 166 242, 194 242, 207 228" fill="none" stroke={BISHO_PALETTE.silverTrim} strokeOpacity="0.55" strokeWidth="2.4" />
          {/* Crisp Centered BISHσ Chest Typography */}
          <BishoWordmark x={180} y={278} scale={1.06} />
          <line x1="156" y1="291" x2="204" y2="291" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.4" opacity="0.8" />
          {/* Geometric Hem Trim */}
          <line x1="143" y1="331" x2="217" y2="331" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="2.2" />
          <line x1="143" y1="335" x2="217" y2="335" stroke={BISHO_PALETTE.hairlineTrim} strokeWidth="1.0" />
        </g>
      )}
    </g>
  );

  // ============================================================================
  // MASTER FRAME 1: CRISP FULL-BODY FRONT VIEW (0°, 100% Opaque, Memoized)
  // ============================================================================
  const renderFrontTurnaroundView = () => {
    const hairBackDx = 0;
    const earShiftDx = 0;
    const faceFeatureDx = 0;
    const noseDx = 0;
    const frontHairDx = 0;

    return (
      <g>
        {/* BACK HAIR */}
        <g transform={`translate(${hairBackDx}, 0)`} strokeLinejoin="round" strokeLinecap="round">
          {hairStyle === 'side_ponytail' && (
            <g>
              <path
                d="M 125 116 C 123 70, 152 54, 180 54 C 208 54, 237 70, 235 116 C 235 152, 224 190, 208 206 L 152 206 C 136 190, 125 152, 125 116 Z"
                fill={hairPal.deep}
                stroke={hairPal.line}
                strokeWidth="1.5"
              />
              <path
                d="M 220 112 C 264 114, 280 172, 266 250 C 260 282, 246 312, 234 334 C 234 308, 240 292, 226 316 C 218 292, 226 246, 216 204 C 210 178, 212 136, 220 112 Z"
                fill={hairPal.base}
                stroke={hairPal.line}
                strokeWidth="1.5"
              />
              <path d="M 238 134 C 258 166, 256 226, 240 278 C 232 244, 234 188, 224 146 Z" fill={hairPal.shadow} />
              <ellipse cx="224" cy="116" rx="8" ry="5" transform="rotate(20 224 116)" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.3" />
            </g>
          )}
          {hairStyle === 'long_silky' && (
            <g>
              <path
                d="M 118 118 C 114 66, 146 52, 180 52 C 214 52, 246 66, 242 118 C 252 192, 260 298, 248 392 C 236 376, 230 360, 222 388 C 212 372, 198 372, 180 372 C 162 372, 148 372, 138 388 C 130 360, 124 376, 112 392 C 100 298, 108 192, 118 118 Z"
                fill={hairPal.deep}
                stroke={hairPal.line}
                strokeWidth="1.5"
              />
              <path d="M 122 196 C 116 256, 120 324, 128 368 L 142 356 C 136 306, 136 248, 142 206 Z" fill={hairPal.base} opacity="0.58" />
              <path d="M 238 196 C 244 256, 240 324, 232 368 L 218 356 C 224 306, 224 248, 218 206 Z" fill={hairPal.base} opacity="0.58" />
            </g>
          )}
          {hairStyle === 'sleek_bob' && (
            <path
              d="M 120 120 C 116 68, 146 54, 180 54 C 214 54, 244 68, 240 120 C 242 170, 232 212, 210 224 L 150 224 C 128 212, 118 170, 120 120 Z"
              fill={hairPal.deep}
              stroke={hairPal.line}
              strokeWidth="1.5"
            />
          )}
          {hairStyle === 'twin_tails' && (
            <g>
              <path
                d="M 126 118 C 122 68, 150 54, 180 54 C 210 54, 238 68, 234 118 C 232 158, 220 192, 206 206 L 154 206 C 140 192, 128 158, 126 118 Z"
                fill={hairPal.deep}
                stroke={hairPal.line}
                strokeWidth="1.5"
              />
              {[1, -1].map((dir) => (
                <g key={dir} transform={dir === -1 ? 'translate(360, 0) scale(-1, 1)' : undefined}>
                  <path
                    d="M 128 92 C 88 96, 70 162, 80 250 C 84 284, 96 314, 108 328 C 108 304, 112 292, 118 314 C 126 280, 120 228, 126 182 C 128 148, 134 116, 128 92 Z"
                    fill={hairPal.base}
                    stroke={hairPal.line}
                    strokeWidth="1.5"
                  />
                  <path d="M 114 114 C 94 152, 90 220, 98 280 C 106 240, 110 180, 118 134 Z" fill={hairPal.shadow} />
                  <ellipse cx="127" cy="96" rx="7" ry="4.5" transform="rotate(-24 127 96)" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.3" />
                </g>
              ))}
            </g>
          )}
          {hairStyle === 'royal_bun' && (
            <g>
              <ellipse cx="180" cy="48" rx="29" ry="21" fill={hairPal.base} stroke={hairPal.line} strokeWidth="1.5" />
              <path d="M 157 48 Q 180 35 203 48" fill="none" stroke={hairPal.shadow} strokeWidth="2.4" />
              <path d="M 163 41 Q 180 32 197 41" fill="none" stroke={hairPal.highlight} strokeWidth="3.2" opacity="0.62" />
              <path
                d="M 128 116 C 128 74, 152 56, 180 56 C 208 56, 232 74, 232 116 C 232 158, 216 192, 200 202 L 160 202 C 144 192, 128 158, 128 116 Z"
                fill={hairPal.deep}
                stroke={hairPal.line}
                strokeWidth="1.5"
              />
              <path d="M 140 192 C 134 216, 140 234, 150 244 C 146 226, 150 210, 154 196 Z" fill={hairPal.base} stroke={hairPal.line} strokeWidth="1.3" />
              <path d="M 220 192 C 226 216, 220 234, 210 244 C 214 226, 210 210, 206 196 Z" fill={hairPal.base} stroke={hairPal.line} strokeWidth="1.3" />
            </g>
          )}
          {hairStyle === 'short_layered' && (
            <path
              d="M 126 118 C 122 68, 150 55, 180 55 C 210 55, 238 68, 234 118 C 230 156, 220 184, 202 196 L 158 196 C 140 184, 130 156, 126 118 Z"
              fill={hairPal.deep}
              stroke={hairPal.line}
              strokeWidth="1.5"
            />
          )}
          {hairStyle === 'wavy_classic' && (
            <g>
              <path
                d="M 120 116 C 108 144, 122 178, 110 214 C 100 244, 116 274, 104 308 C 100 324, 112 338, 126 346 C 134 326, 140 340, 148 350 L 212 350 C 220 340, 226 326, 234 346 C 248 338, 260 324, 256 308 C 244 274, 260 244, 250 214 C 238 178, 252 144, 240 116 C 236 66, 212 52, 180 52 C 148 52, 124 66, 120 116 Z"
                fill={hairPal.deep}
                stroke={hairPal.line}
                strokeWidth="1.5"
              />
              <path d="M 120 188 C 112 216, 124 246, 116 280 M 240 188 C 248 216, 236 246, 244 280" fill="none" stroke={hairPal.shadow} strokeWidth="4.5" opacity="0.65" />
            </g>
          )}
          {hairStyle === 'wolf_cut' && (
            <path
              d="M 122 116 C 114 154, 118 190, 98 222 L 116 216 C 108 246, 104 272, 96 292 C 112 282, 122 272, 132 258 L 134 292 C 146 278, 156 264, 162 248 L 198 248 C 204 264, 214 278, 226 292 L 228 258 C 238 272, 248 282, 264 292 C 256 272, 252 246, 244 216 L 262 222 C 242 190, 246 154, 238 116 C 234 66, 210 52, 180 52 C 150 52, 126 66, 122 116 Z"
              fill={hairPal.deep}
              stroke={hairPal.line}
              strokeWidth="1.5"
            />
          )}
        </g>

        {/* TORSO, ARMS, LEGS, LOWER GARMENT & SHOES (Crisp 1:1 Front Proportions) */}
        <g>
          {/* Lower Body & Shoes */}
          {renderFrontLegsAndShoes(false)}

          {/* Arms & Hands */}
          {renderFrontArmsAndHands(false)}

          {/* Neck & Upper Skin */}
          <g strokeLinecap="round" strokeLinejoin="round">
            {isOpenShoulderOutfit ? (
              <path
                d="M 167 180 L 167 224 C 152 229, 138 236, 130 248 L 138 288 L 222 288 L 230 248 C 222 236, 208 229, 193 224 L 193 180 Z"
                fill={skinBase}
                stroke={skinLine}
                strokeWidth="1.45"
              />
            ) : (
              <path
                d="M 167 180 L 167 224 C 156 229, 144 235, 136 244 L 146 290 L 214 290 L 224 244 C 216 235, 204 229, 193 224 L 193 180 Z"
                fill={skinBase}
                stroke={skinLine}
                strokeWidth="1.45"
              />
            )}
            <path d="M 167 182 Q 180 206 193 182 L 193 212 Q 180 226 167 212 Z" fill={`url(#${uid}_neckShadow)`} />
            <path d="M 152 246 Q 165 253 175 250 M 208 246 Q 195 253 185 250" fill="none" stroke={skinLine} strokeWidth="1.05" opacity="0.48" />
          </g>

          {/* Upper Outfit */}
          {renderFrontUpperOutfit()}

          {/* Neck & Torso Accessories */}
          <g strokeLinecap="round" strokeLinejoin="round">
            {accessories.has('choker') && (
              <g>
                <path d="M 166 209 Q 180 216 194 209 L 194 216 Q 180 223 166 216 Z" fill="#221C2A" stroke="#17121E" strokeWidth="1.25" />
                <circle cx="180" cy="219" r="3.3" fill={accentPal.highlight} stroke={accentPal.line} strokeWidth="1.15" />
              </g>
            )}
            {accessories.has('silver_necklace') && (
              <g>
                <path d="M 164 224 Q 180 248 196 224" fill="none" stroke="#DCE3EF" strokeWidth="1.4" />
                <path d="M 180 236 L 183.5 241 L 180 246 L 176.5 241 Z" fill="#E0F2FE" stroke="#64748B" strokeWidth="1.0" />
              </g>
            )}
            {accessories.has('bisho_planet_pendant') && (
              <g>
                <path d="M 163 222 Q 180 250 197 222" fill="none" stroke={BISHO_PALETTE.silverTrim} strokeWidth="1.45" />
                <BishoMiniEmblem uid={uid} x={180} y={248} scale={0.54} />
              </g>
            )}
            {accessories.has('scarf') && (
              <g stroke={accentPal.line} strokeWidth="1.35">
                <path d="M 162 212 L 178 220 L 172 282 L 152 278 Z" fill={accentPal.shadow} />
                <path d="M 178 220 L 198 214 L 204 272 L 184 276 Z" fill={accentPal.base} />
                <path d="M 155 214 C 156 200, 204 200, 205 214 C 208 232, 196 242, 180 242 C 164 242, 152 232, 155 214 Z" fill={accentPal.base} />
                <path d="M 160 222 Q 180 230 200 222" fill="none" stroke={accentPal.highlight} strokeWidth="1.8" opacity="0.6" />
              </g>
            )}
            {accessories.has('bisho_crossbody_sling') && (
              <g>
                {/* Diagonal obsidian tech-sling strap from left shoulder to right hip */}
                <path
                  d="M 142 232 L 155 229 L 217 330 L 205 336 Z"
                  fill={BISHO_PALETTE.obsidian}
                  stroke={BISHO_PALETTE.lineInk}
                  strokeWidth="1.3"
                />
                <path
                  d="M 148 231 L 211 333"
                  fill="none"
                  stroke={`url(#${uid}_bishoPipingGrad)`}
                  strokeWidth="1.7"
                />
                {/* Metallic architectural buckle */}
                <g transform="translate(173, 272) rotate(58)">
                  <rect x="-7" y="-5" width="14" height="10" rx="1.6" fill={BISHO_PALETTE.slatePanel} stroke={BISHO_PALETTE.silverTrim} strokeWidth="1.2" />
                  <line x1="0" y1="-4" x2="0" y2="4" stroke={`url(#${uid}_bishoPipingGrad)`} strokeWidth="1.6" />
                </g>
                {/* Geometric obsidian hip pouch */}
                <g transform="translate(198, 326)">
                  <polygon
                    points="-17,-10 18,-14 21,14 -14,18"
                    fill={BISHO_PALETTE.obsidianAlt}
                    stroke={BISHO_PALETTE.lineInk}
                    strokeWidth="1.4"
                  />
                  <polygon
                    points="-14,-7 15,-10 16,2 -13,5"
                    fill={BISHO_PALETTE.slatePanel}
                    stroke={`url(#${uid}_bishoPipingGrad)`}
                    strokeWidth="1.2"
                  />
                  <BishoWordmark x={2} y={-2} scale={0.48} rotate={-7} />
                </g>
              </g>
            )}
          </g>
        </g>

        {/* HEAD BASE & EARS */}
        <g transform={`translate(180, 0) scale(${faceWidth}, 1) translate(-180, 0)`} strokeLinecap="round" strokeLinejoin="round">
          <g transform={`translate(${earShiftDx}, 0)`}>
            <path d="M 134 128 C 126 126, 125 145, 133 153 C 136 156, 138 150, 138 145 Z" fill={skinBase} stroke={skinLine} strokeWidth="1.35" />
            <path d="M 131 135 Q 130 142 134 145" fill="none" stroke={skinShadow} strokeWidth="1.3" />
            <path d="M 226 128 C 234 126, 235 145, 227 153 C 224 156, 222 150, 222 145 Z" fill={skinBase} stroke={skinLine} strokeWidth="1.35" />
            <path d="M 229 135 Q 230 142 226 145" fill="none" stroke={skinShadow} strokeWidth="1.3" />
          </g>
          <path d={headContourPath} fill={skinBase} stroke={skinLine} strokeWidth="1.45" />
          <path d="M 135 106 C 138 75, 158 70, 180 70 C 202 70, 222 75, 225 106 L 223 118 Q 202 104 180 113 Q 158 104 137 118 Z" fill="rgba(40,20,30,0.13)" />
        </g>

        {/* EAR ACCESSORIES */}
        <g transform={`translate(${earShiftDx}, 0)`}>
          {accessories.has('pearl_earrings') &&
            [leftEarX - 2, rightEarX + 2].map((ex, i) => (
              <g key={i}>
                <line x1={ex} y1="149" x2={ex} y2="157" stroke="#D9B166" strokeWidth="1.4" strokeLinecap="round" />
                <circle cx={ex} cy="160" r="3.4" fill="#FAF8F5" stroke="#8C6E63" strokeWidth="1.0" />
              </g>
            ))}
          {accessories.has('gold_hoops') &&
            [leftEarX - 2, rightEarX + 2].map((ex, i) => (
              <circle key={i} cx={ex} cy="158" r="5.2" fill="none" stroke="#D4A64A" strokeWidth="1.75" />
            ))}
        </g>

        {/* FACIAL FEATURES */}
        <g transform={`translate(${faceFeatureDx}, 0)`}>
          {config.blushEnabled && (
            <g opacity={expr === 'shy' ? 0.72 : expr === 'happy' ? 0.56 : 0.36}>
              <ellipse cx={leftEyeX - 6} cy={151} rx="13" ry="6.8" fill={`url(#${uid}_blushGrad)`} />
              <ellipse cx={rightEyeX + 6} cy={151} rx="13" ry="6.8" fill={`url(#${uid}_blushGrad)`} />
            </g>
          )}
          {renderAnimeEyeFront('left')}
          {renderAnimeEyeFront('right')}
          {renderEyebrowFront('left')}
          {renderEyebrowFront('right')}
          <g transform={`translate(${noseDx - faceFeatureDx}, 0)`}>{renderNoseFront()}</g>
          {renderMouthFront()}
          {renderGlassesFront()}
        </g>

        {/* FRONT HAIR & HEAD ACCESSORIES */}
        <g transform={`translate(${frontHairDx}, 0)`} strokeLinecap="round" strokeLinejoin="round">
          <g stroke={hairPal.line} strokeWidth="1.4">
            <path
              d={`M ${132 - sideLockShift} 94 C ${120 - sideLockShift} 128, ${121 - sideLockShift} 172, ${135 - sideLockShift * 0.5} 210 C ${139 - sideLockShift * 0.5} 184, ${138 - sideLockShift} 148, ${139 - sideLockShift} 110 Z`}
              fill={hairPal.base}
            />
            <path
              d={`M ${228 + sideLockShift} 94 C ${240 + sideLockShift} 128, ${239 + sideLockShift} 172, ${225 + sideLockShift * 0.5} 210 C ${221 + sideLockShift * 0.5} 184, ${222 + sideLockShift} 148, ${221 + sideLockShift} 110 Z`}
              fill={hairPal.base}
            />
          </g>

          {hairStyle === 'sleek_bob' ? (
            <path
              d={`M ${124 - sideLockShift} 114 C ${124 - sideLockShift} 64, 150 54, 180 54 C 210 54, ${236 + sideLockShift} 64, ${236 + sideLockShift} 114 C ${225 + sideLockShift} 104, 212 108, 203 113 C 196 102, 188 102, 183 114 C 177 102, 168 102, 161 112 C 152 106, ${138 - sideLockShift} 104, ${124 - sideLockShift} 114 Z`}
              fill={hairPal.base}
              stroke={hairPal.line}
              strokeWidth="1.45"
            />
          ) : (
            <path
              d={`M ${124 - sideLockShift} 114 C ${124 - sideLockShift} 64, 150 54, 180 54 C 210 54, ${236 + sideLockShift} 64, ${236 + sideLockShift} 114 C ${226 + sideLockShift} 98, 215 92, 206 114 C 200 96, 192 92, 184 114 C 178 94, 171 92, 166 112 C 159 95, 150 92, 143 112 C ${137 - sideLockShift * 0.5} 96, ${130 - sideLockShift} 98, ${124 - sideLockShift} 114 Z`}
              fill={hairPal.base}
              stroke={hairPal.line}
              strokeWidth="1.45"
            />
          )}

          {/* Glossy Halo Sheen */}
          <g opacity="0.68">
            <path d="M 141 84 Q 160 74 177 80" fill="none" stroke={hairPal.highlight} strokeWidth="4.6" />
            <path d="M 184 80 Q 203 74 221 85" fill="none" stroke={hairPal.highlight} strokeWidth="4.6" />
            <path d="M 154 89 L 161 87 M 200 87 L 207 89" fill="none" stroke="#FFFFFF" strokeWidth="1.9" opacity="0.85" />
          </g>

          {/* Ahoge */}
          <path d="M 180 54 C 175 40, 189 34, 198 40 C 187 41, 183 47, 182 54" fill={hairPal.base} stroke={hairPal.line} strokeWidth="1.35" />

          {/* Hair Clips, Ribbon, Headphones, Beret & BISHσ Headgear */}
          {accessories.has('hair_clips') && (
            <g transform={`translate(${141 - sideLockShift}, 102) rotate(-18)`}>
              <rect x="-8.5" y="-2.5" width="17" height="4.2" rx="2" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.15" />
              <rect x="-7" y="3" width="15" height="3.8" rx="1.8" transform="rotate(14)" fill="#F5D782" stroke="#8B6B2E" strokeWidth="1.05" />
            </g>
          )}
          {accessories.has('side_ribbon') && renderSideRibbonFront()}
          {accessories.has('headphones') && (
            <g>
              <path d={`M ${124 - sideLockShift} 116 C ${120 - sideLockShift} 50, ${240 + sideLockShift} 50, ${236 + sideLockShift} 116`} fill="none" stroke="#2A2638" strokeWidth="7.2" />
              <path d={`M ${124 - sideLockShift} 116 C ${120 - sideLockShift} 50, ${240 + sideLockShift} 50, ${236 + sideLockShift} 116`} fill="none" stroke={accentPal.base} strokeWidth="3.2" />
              <rect x={116 - sideLockShift} y="113" width="14" height="31" rx="7" fill="#2B2638" stroke="#241E2E" strokeWidth="1.3" />
              <rect x={119 - sideLockShift} y="118" width="7.5" height="21" rx="3.8" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.0" />
              <rect x={230 + sideLockShift} y="113" width="14" height="31" rx="7" fill="#2B2638" stroke="#241E2E" strokeWidth="1.3" />
              <rect x={234 + sideLockShift} y="118" width="7.5" height="21" rx="3.8" fill={accentPal.base} stroke={accentPal.line} strokeWidth="1.0" />
            </g>
          )}
          {accessories.has('bisho_orbital_headphones') && (
            <g>
              {/* Metallic-Obsidian Headband + Violet LED Arch */}
              <path
                d={`M ${123 - sideLockShift} 116 C ${118 - sideLockShift} 46, ${242 + sideLockShift} 46, ${237 + sideLockShift} 116`}
                fill="none"
                stroke={BISHO_PALETTE.obsidian}
                strokeWidth="7.8"
              />
              <path
                d={`M ${123 - sideLockShift} 116 C ${118 - sideLockShift} 46, ${242 + sideLockShift} 46, ${237 + sideLockShift} 116`}
                fill="none"
                stroke={`url(#${uid}_bishoPipingGrad)`}
                strokeWidth="2.4"
              />
              {/* Hexagonal LED Earcups */}
              <polygon
                points={`${114 - sideLockShift},118 ${122 - sideLockShift},110 ${130 - sideLockShift},118 ${130 - sideLockShift},142 ${122 - sideLockShift},150 ${114 - sideLockShift},142`}
                fill={BISHO_PALETTE.obsidian}
                stroke={`url(#${uid}_bishoPipingGrad)`}
                strokeWidth="2.1"
              />
              <polygon
                points={`${230 + sideLockShift},118 ${238 + sideLockShift},110 ${246 + sideLockShift},118 ${246 + sideLockShift},142 ${238 + sideLockShift},150 ${230 + sideLockShift},142`}
                fill={BISHO_PALETTE.obsidian}
                stroke={`url(#${uid}_bishoPipingGrad)`}
                strokeWidth="2.1"
              />
              <text x={122 - sideLockShift} y="133" textAnchor="middle" fill="#C084FC" fontSize="9.5" fontWeight="900">
                σ
              </text>
              <text x={238 + sideLockShift} y="133" textAnchor="middle" fill="#C084FC" fontSize="9.5" fontWeight="900">
                σ
              </text>
            </g>
          )}
          {accessories.has('beret') && (
            <g transform="translate(0, -3)" stroke={accentPal.line} strokeWidth="1.4">
              <path d="M 184 46 L 188 38" fill="none" strokeWidth="2.1" />
              <path d="M 123 82 C 114 60, 145 42, 184 45 C 222 48, 246 62, 236 84 C 214 73, 150 73, 123 82 Z" fill={accentPal.base} />
              <path d="M 127 80 C 155 71, 209 71, 233 82 C 214 88, 148 88, 127 80 Z" fill={accentPal.shadow} />
            </g>
          )}
          {accessories.has('bisho_geo_cap') && (
            <g>
              {/* Structured Obsidian Crown */}
              <path
                d={`M ${126 - sideLockShift} 84 L ${136 - sideLockShift * 0.5} 53 L 180 44 L ${224 + sideLockShift * 0.5} 53 L ${234 + sideLockShift} 84 Z`}
                fill={BISHO_PALETTE.obsidian}
                stroke={BISHO_PALETTE.lineInk}
                strokeWidth="1.5"
              />
              {/* Angular Slate Front Panel */}
              <path d="M 152 82 L 159 50 L 180 46 L 201 50 L 208 82 Z" fill={BISHO_PALETTE.slatePanel} stroke={BISHO_PALETTE.hairlineTrim} strokeWidth="1.0" />
              {/* Curved Visor with Glowing Violet-Magenta Brim Edge */}
              <path
                d={`M ${118 - sideLockShift} 88 Q 180 73 ${242 + sideLockShift} 88 Q 180 99 ${118 - sideLockShift} 88 Z`}
                fill={BISHO_PALETTE.obsidianAlt}
                stroke={BISHO_PALETTE.lineInk}
                strokeWidth="1.4"
              />
              <path
                d={`M ${120 - sideLockShift} 89 Q 180 98 ${240 + sideLockShift} 89`}
                fill="none"
                stroke={`url(#${uid}_bishoPipingGrad)`}
                strokeWidth="2.3"
              />
              {/* Centered Miniature Glowing BISHσ Planet Emblem */}
              <BishoMiniEmblem uid={uid} x={180} y={66} scale={0.62} />
            </g>
          )}
        </g>
      </g>
    );
  };

  // Memoize Front Master Frame so sector toggles NEVER rebuild Front SVG nodes
  const memoizedFrontView = useMemo(
    () => renderFrontTurnaroundView(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [staticBackProps, isBlinking, gazeOffset]
  );

  return (
    <div
      ref={viewportRef}
      onPointerDown={onStagePointerDown}
      onPointerMove={onStagePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      className={`relative w-full h-full overflow-hidden select-none flex items-center justify-center ${
        interactive ? 'cursor-grab' : ''
      } ${className}`}
      style={{
        background: backdrop.backdropCss,
        touchAction: interactive ? 'none' : 'auto',
        userSelect: 'none',
        WebkitUserSelect: 'none',
      }}
    >
      {/* Dynamic Studio Lighting Aura */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={{
          opacity: Math.min(1, 0.38 * lightIntensity),
          background:
            config.backdrop === 'sunset'
              ? 'radial-gradient(circle at 50% 34%, rgba(255,214,186,0.42) 0%, rgba(255,172,152,0.16) 45%, transparent 74%)'
              : backdrop.isLight
                ? 'radial-gradient(circle at 50% 34%, rgba(255,255,255,0.68) 0%, rgba(235,239,252,0.22) 48%, transparent 76%)'
                : 'radial-gradient(circle at 50% 34%, rgba(199,210,254,0.28) 0%, rgba(168,85,247,0.12) 48%, transparent 76%)',
        }}
      />

      {/* Discreet 360° Interactive Angle Badge + Quick 360° Showcase Spin Pill */}
      {interactive && (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={handleQuickSpin360}
          title="عرض دوراني 360°"
          aria-label="عرض دوراني 360°"
          className={`absolute z-30 h-7 px-2.5 rounded-full backdrop-blur-md border text-[10.5px] font-extrabold flex items-center gap-1 shadow-sm transition-transform active:scale-95 cursor-pointer ${
            studioSideOffset ? 'top-[64px] right-3' : 'top-3 right-3'
          } ${
            backdrop.isLight
              ? 'bg-slate-900/20 hover:bg-slate-900/30 border-white/65 text-white'
              : 'bg-white/15 hover:bg-white/25 border-white/40 text-white'
          }`}
        >
          <RotateCcw className="w-3 h-3 opacity-90" />
          <span ref={badgeRef} className="tabular-nums" />
        </button>
      )}

      {/* Smooth 60fps Zoom + Framing Wrapper (Fixed 50% 20% Origin for Zero Jump) */}
      <div
        className="w-full h-full flex items-center justify-center transition-transform duration-300 ease-out will-change-transform"
        style={{
          transformOrigin: '50% 20%',
          transform: stageTransform,
        }}
      >
        <div className="relative w-full h-full max-w-[440px] flex items-center justify-center animate-bisho-2d-breathe">
          {/* Lightweight Static CSS Radial Floor Shadow (Zero SVG Filter Re-rasterization) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-[5.8%] w-[36%] h-[3.4%] rounded-full"
            style={{
              background: backdrop.isLight
                ? 'radial-gradient(ellipse at center, rgba(18,22,40,0.22) 0%, rgba(18,22,40,0.08) 55%, transparent 78%)'
                : 'radial-gradient(ellipse at center, rgba(6,8,16,0.48) 0%, rgba(6,8,16,0.18) 55%, transparent 78%)',
            }}
          />

          {/* Pure GPU-Composited 360° Turnaround Stage (perspective + rotateY + scaleX owned exclusively by rAF ref) */}
          <div
            ref={turnStageRef}
            className="w-full h-full flex items-center justify-center will-change-transform"
            style={{
              transformStyle: 'preserve-3d',
            }}
          >
            <svg
              viewBox="0 0 360 720"
              className="w-full h-full max-h-full block"
              preserveAspectRatio="xMidYMid meet"
              role="img"
              aria-label={config.title || 'شخصية أنمي'}
            >
              <defs>
                <radialGradient id={`${uid}_blushGrad`} cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#F48390" stopOpacity="0.88" />
                  <stop offset="65%" stopColor="#F59AA4" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#F59AA4" stopOpacity="0" />
                </radialGradient>
                <linearGradient id={`${uid}_neckShadow`} x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor={skinDeepShadow} stopOpacity="0.65" />
                  <stop offset="65%" stopColor={skinShadow} stopOpacity="0.45" />
                  <stop offset="100%" stopColor={skinShadow} stopOpacity="0" />
                </linearGradient>
                <BishoBrandDefs uid={uid} />
              </defs>

              {/* ALL 5 PRE-MOUNTED MEMOIZED MASTER FRAMES — INSTANT BINARY DISPLAY SWITCH (<0.1ms, ZERO GHOSTING) */}
              <g ref={layerFrontRef} style={{ display: activeMasterIdx === 0 ? 'inline' : 'none' }}>
                {memoizedFrontView}
              </g>
              <g ref={layerFront3QRef} style={{ display: activeMasterIdx === 1 ? 'inline' : 'none' }}>
                <FrontThreeQuarterView {...directionalViewProps} />
              </g>
              <g ref={layerSideRef} style={{ display: activeMasterIdx === 2 ? 'inline' : 'none' }}>
                <SideProfileView {...directionalViewProps} />
              </g>
              <g ref={layerBack3QRef} style={{ display: activeMasterIdx === 3 ? 'inline' : 'none' }}>
                <BackThreeQuarterView {...directionalViewProps} />
              </g>
              <g ref={layerBackRef} style={{ display: activeMasterIdx === 4 ? 'inline' : 'none' }}>
                <BackView {...staticBackProps} />
              </g>
            </svg>
          </div>
        </div>
      </div>
    </div>
  );
};

export const BishoAnime2D = React.memo(BishoAnime2DInner);
export default BishoAnime2D;
