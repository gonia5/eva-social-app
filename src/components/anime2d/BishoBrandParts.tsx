import React from 'react';

/**
 * Official BISHσ Geometric Brand Palette Constants
 */
export const BISHO_PALETTE = {
  obsidian: '#0B0A12',
  obsidianDeep: '#0E0D17',
  obsidianAlt: '#141221',
  teeBase: '#0F0E19',
  slatePanel: '#1F1C30',
  slateShoulder: '#1E1B2E',
  lineInk: '#06050A',
  white: '#FFFFFF',
  indigo: '#4F46E5',
  violet: '#A855F7',
  magenta: '#D946EF',
  sigmaGlow: '#C084FC',
  silverTrim: '#E2E8F0',
  hairlineTrim: 'rgba(255,255,255,0.28)',
} as const;

export function isBishoSignatureOutfit(id: string): boolean {
  return (
    id === 'bisho_tech_hoodie' ||
    id === 'bisho_orbital_jacket' ||
    id === 'bisho_royal_blazer' ||
    id === 'bisho_core_tee'
  );
}

/**
 * Shared SVG <defs> for Official BISHσ Gradients & Glows
 */
export const BishoBrandDefs: React.FC<{ uid: string }> = ({ uid }) => (
  <>
    <linearGradient id={`${uid}_bishoRingGrad`} x1="0%" y1="50%" x2="100%" y2="50%">
      <stop offset="0%" stopColor="#4F46E5" />
      <stop offset="52%" stopColor="#A855F7" />
      <stop offset="100%" stopColor="#D946EF" />
    </linearGradient>
    <radialGradient id={`${uid}_bishoPlanetGrad`} cx="36%" cy="32%" r="68%">
      <stop offset="0%" stopColor="#C4B5FD" />
      <stop offset="35%" stopColor="#8B5CF6" />
      <stop offset="75%" stopColor="#4F46E5" />
      <stop offset="100%" stopColor="#1E1B4B" />
    </radialGradient>
    <linearGradient id={`${uid}_bishoPipingGrad`} x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stopColor="#4F46E5" />
      <stop offset="50%" stopColor="#A855F7" />
      <stop offset="100%" stopColor="#D946EF" />
    </linearGradient>
    <linearGradient id={`${uid}_bishoLensGrad`} x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stopColor="#0B0A12" stopOpacity="0.92" />
      <stop offset="55%" stopColor="#1F1C30" stopOpacity="0.86" />
      <stop offset="100%" stopColor="#3B1D5E" stopOpacity="0.88" />
    </linearGradient>
  </>
);

/**
 * Official Miniature BISHσ Geometric Planet-with-Orbital-Ring Emblem
 */
export const BishoMiniEmblem: React.FC<{
  uid: string;
  x?: number;
  y?: number;
  scale?: number;
  rotate?: number;
  ringTilt?: number;
}> = ({ uid, x = 0, y = 0, scale = 1, rotate = 0, ringTilt = -22 }) => (
  <g transform={`translate(${x}, ${y}) rotate(${rotate}) scale(${scale})`}>
    {/* Subtle Outer Aura */}
    <circle cx="0" cy="0" r="11.5" fill="#A855F7" opacity="0.16" />
    {/* Back Half of Tilted Orbital Ring */}
    <path
      d="M -13.5 0 A 13.5 4.2 0 0 1 13.5 0"
      transform={`rotate(${ringTilt})`}
      fill="none"
      stroke={`url(#${uid}_bishoRingGrad)`}
      strokeWidth="2.0"
      strokeLinecap="round"
      opacity="0.72"
    />
    {/* Glowing Planet Sphere */}
    <circle
      cx="0"
      cy="0"
      r="7.2"
      fill={`url(#${uid}_bishoPlanetGrad)`}
      stroke="#E2E8F0"
      strokeOpacity="0.45"
      strokeWidth="0.65"
    />
    {/* Specular Pearl Rim Glint */}
    <ellipse
      cx="-2.3"
      cy="-2.5"
      rx="2.3"
      ry="1.35"
      transform="rotate(-28 -2.3 -2.5)"
      fill="#FFFFFF"
      opacity="0.58"
    />
    {/* Front Half of Tilted Orbital Ring */}
    <path
      d="M 13.5 0 A 13.5 4.2 0 0 1 -13.5 0"
      transform={`rotate(${ringTilt})`}
      fill="none"
      stroke={`url(#${uid}_bishoRingGrad)`}
      strokeWidth="2.3"
      strokeLinecap="round"
    />
    {/* Crisp Specular Spark on Front Ring */}
    <path
      d="M -6 3.5 Q 0 4.5 6 3.2"
      transform={`rotate(${ringTilt})`}
      fill="none"
      stroke="#FFFFFF"
      strokeWidth="0.75"
      strokeLinecap="round"
      opacity="0.75"
    />
  </g>
);

/**
 * Official Crisp BISHσ Wordmark: white "BISH" + glowing violet-magenta "σ"
 * Automatically un-mirrors around its own center when rendered inside a mirrored SVG view.
 */
export const BishoWordmark: React.FC<{
  x?: number;
  y?: number;
  scale?: number;
  rotate?: number;
  mirrored?: boolean;
}> = ({ x = 0, y = 0, scale = 1, rotate = 0, mirrored = false }) => (
  <g
    transform={`translate(${x}, ${y}) rotate(${rotate}) scale(${mirrored ? -scale : scale}, ${scale})`}
  >
    <text
      x="0"
      y="0"
      textAnchor="middle"
      dominantBaseline="central"
      fontFamily="'Outfit', 'Plus Jakarta Sans', system-ui, sans-serif"
      fontWeight="900"
      fontSize="12.5"
      letterSpacing="1.2"
    >
      <tspan fill="#FFFFFF">BISH</tspan>
      <tspan fill="#C084FC" stroke="#D946EF" strokeWidth="0.28">
        σ
      </tspan>
    </text>
  </g>
);
