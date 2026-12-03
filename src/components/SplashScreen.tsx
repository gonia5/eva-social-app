import React, { useEffect } from 'react';
import { preloadEngine } from '../services/preloadService';

interface SplashScreenProps {
  isExiting?: boolean;
  onFinish?: () => void;
}

/**
 * Shared 360° orbiting luminous ring band rendered inside both the Back (behind-sphere)
 * and Front (in-front-of-sphere) clipped orbital planes so the front arc passes smoothly
 * in front of the planet sphere and the back arc passes cleanly behind it with zero
 * Z-fighting or clipping on Android Chrome / iOS Safari.
 */
const OrbitalRingSvg: React.FC<{ idSuffix: string; isFront?: boolean }> = ({
  idSuffix,
  isFront = false,
}) => (
  <svg
    viewBox="0 0 200 200"
    aria-hidden="true"
    className={`w-full h-full overflow-visible animate-bisho-ring-orbit ${
      isFront
        ? 'drop-shadow-[0_0_16px_rgba(232,121,249,0.68)]'
        : 'drop-shadow-[0_0_12px_rgba(124,58,237,0.45)]'
    }`}
    fill="none"
  >
    <defs>
      {/* Exact royal-violet -> orchid -> soft neon-pink ribbon palette matching BISHO brand logo */}
      <linearGradient
        id={`bishoRingBody-${idSuffix}`}
        x1="8%"
        y1="82%"
        x2="92%"
        y2="18%"
      >
        <stop offset="0%" stopColor="#6D28D9" />
        <stop offset="28%" stopColor="#8B5CF6" />
        <stop offset="56%" stopColor="#C084FC" />
        <stop offset="78%" stopColor="#F0ABFC" />
        <stop offset="93%" stopColor="#F9A8D4" />
        <stop offset="100%" stopColor="#FDF2F8" />
      </linearGradient>

      {/* Luminous purple-magenta-white sheen orbiting 360° around the ring path */}
      <linearGradient
        id={`bishoRingSheen-${idSuffix}`}
        x1="0%"
        y1="50%"
        x2="100%"
        y2="50%"
      >
        <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
        <stop offset="25%" stopColor="#E879F9" stopOpacity="0.32" />
        <stop offset="55%" stopColor="#F5D0FE" stopOpacity="0.82" />
        <stop offset="76%" stopColor="#FFFFFF" stopOpacity="0.98" />
        <stop offset="100%" stopColor="#F472B6" stopOpacity="0" />
      </linearGradient>

      {/* Crisp bright neon contour rim along outer and inner edges of the ring ribbon */}
      <linearGradient
        id={`bishoRingEdge-${idSuffix}`}
        x1="0%"
        y1="100%"
        x2="100%"
        y2="0%"
      >
        <stop offset="0%" stopColor="#A855F7" stopOpacity="0.85" />
        <stop offset="48%" stopColor="#E879F9" stopOpacity="0.95" />
        <stop offset="85%" stopColor="#FFFFFF" stopOpacity="0.95" />
        <stop offset="100%" stopColor="#F472B6" stopOpacity="0.8" />
      </linearGradient>
    </defs>

    {/* Soft outer atmospheric halo around the orbital ring */}
    <circle
      cx="100"
      cy="100"
      r="76"
      stroke={`url(#bishoRingBody-${idSuffix})`}
      strokeWidth="22"
      opacity={isFront ? 0.24 : 0.16}
    />

    {/* Main luminous tapered-look orbital ribbon */}
    <circle
      cx="100"
      cy="100"
      r="76"
      stroke={`url(#bishoRingBody-${idSuffix})`}
      strokeWidth="16"
      opacity={isFront ? 0.98 : 0.86}
    />

    {/* Inner bright core highlight band */}
    <circle
      cx="100"
      cy="100"
      r="76"
      stroke={`url(#bishoRingSheen-${idSuffix})`}
      strokeWidth="8.5"
      strokeDasharray="190 290"
      strokeLinecap="round"
      opacity={isFront ? 0.96 : 0.72}
    />

    {/* Secondary counter-arc subtle violet glint for seamless 360° depth readability */}
    <circle
      cx="100"
      cy="100"
      r="76"
      stroke="#DDD6FE"
      strokeWidth="3.5"
      strokeDasharray="65 415"
      strokeDashoffset="-235"
      strokeLinecap="round"
      opacity={isFront ? 0.55 : 0.35}
    />

    {/* Crisp glowing outer & inner ribbon contour rims */}
    <circle
      cx="100"
      cy="100"
      r="84"
      stroke={`url(#bishoRingEdge-${idSuffix})`}
      strokeWidth="1.5"
      opacity={isFront ? 0.95 : 0.75}
    />
    <circle
      cx="100"
      cy="100"
      r="68"
      stroke={`url(#bishoRingEdge-${idSuffix})`}
      strokeWidth="1.2"
      opacity={isFront ? 0.75 : 0.55}
    />
  </svg>
);

interface BishoPlanetOrbProps {
  /** Unique prefix for SVG defs IDs to avoid collisions if multiple instances ever mount briefly */
  idPrefix?: string;
  /** Enables a refined purple luminous glow surge (used during Welcome Intro finale) */
  isGlowSurge?: boolean;
  /** Optional custom class for the outer container */
  className?: string;
  /** Whether to play the initial entrance animation (default true) */
  animateEntrance?: boolean;
}

/**
 * Reusable exact BISHO 3D Glowing Purple Ringed Planet Rig.
 * Shared identically between SplashScreen and First-Time Welcome Intro.
 */
export const BishoPlanetOrb: React.FC<BishoPlanetOrbProps> = ({
  idPrefix = 'splash',
  isGlowSurge = false,
  className = '',
  animateEntrance = true,
}) => (
  <div className={`relative flex items-center justify-center bg-transparent ${className}`}>
    {/* Exact Soft Breathing Cosmic Radial Backdrop Glow (-z-10) */}
    <div
      aria-hidden="true"
      className={`absolute -z-10 w-64 h-64 rounded-full bg-gradient-to-tr from-[#7C3AED]/26 via-[#C026D3]/22 to-[#F472B6]/16 blur-[65px] pointer-events-none transition-all duration-[900ms] ease-out ${
        isGlowSurge
          ? 'scale-[1.45] opacity-100 from-[#7C3AED]/55 via-[#C026D3]/45 to-[#F472B6]/32'
          : 'animate-pulse scale-100 opacity-100'
      }`}
    />

    {/* Secondary focused purple halo burst during Welcome Intro finale */}
    {isGlowSurge && (
      <div
        aria-hidden="true"
        className="absolute -z-10 w-44 h-44 rounded-full bg-[#A855F7]/35 blur-[42px] pointer-events-none animate-bisho-intro-planet-surge"
      />
    )}

    <div className={`${animateEntrance ? 'animate-bisho-planet-in' : ''} bg-transparent`}>
      <div
        className={`bisho-orbital-stage relative w-44 h-44 flex items-center justify-center bg-transparent pointer-events-none transition-transform duration-[900ms] ease-out ${
          isGlowSurge ? 'scale-[1.06]' : 'scale-100'
        }`}
      >
        {/* LAYER 1 (z-10, STRICTLY BEHIND SPHERE): Back half of the 3D orbiting & tilting ring */}
        <div
          aria-hidden="true"
          className="absolute inset-0 z-10 flex items-center justify-center"
        >
          <div className="animate-bisho-ring-precession bisho-ring-clip-back w-[166px] h-[166px]">
            <OrbitalRingSvg idSuffix={`${idPrefix}-back`} isFront={false} />
          </div>
        </div>

        {/* LAYER 2 (z-20, CENTER): Exact Glowing Purple/Blue/Magenta Planet Sphere (Calm & Centered) */}
        <div className="animate-bisho-planet-float relative z-20 w-[94px] h-[94px] flex items-center justify-center">
          <svg
            viewBox="0 0 120 120"
            aria-label="вιѕнσ"
            className={`w-full h-full overflow-visible transition-[filter] duration-[900ms] ease-out ${
              isGlowSurge
                ? 'drop-shadow-[0_0_38px_rgba(192,132,252,0.88)]'
                : 'drop-shadow-[0_0_24px_rgba(168,85,247,0.52)]'
            }`}
            fill="none"
          >
            <defs>
              {/* Deep midnight-indigo core with electric-violet left atmospheric curve */}
              <radialGradient
                id={`${idPrefix}-bishoSphereBase`}
                cx="58%"
                cy="46%"
                r="66%"
                fx="62%"
                fy="44%"
              >
                <stop offset="0%" stopColor="#050110" />
                <stop offset="34%" stopColor="#120430" />
                <stop offset="62%" stopColor="#3B0764" />
                <stop offset="82%" stopColor="#5B21B6" />
                <stop offset="94%" stopColor="#7C3AED" />
                <stop offset="100%" stopColor="#C084FC" />
              </radialGradient>

              {/* Top-left bright white-lavender specular glow matching original logo */}
              <radialGradient
                id={`${idPrefix}-bishoSphereTopLeftSpec`}
                cx="22%"
                cy="20%"
                r="52%"
              >
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.96" />
                <stop offset="22%" stopColor="#E9D5FF" stopOpacity="0.72" />
                <stop offset="52%" stopColor="#7C3AED" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#3B0764" stopOpacity="0" />
              </radialGradient>

              {/* Bottom-right vivid neon magenta/pink bounce reflection matching original logo */}
              <radialGradient
                id={`${idPrefix}-bishoSphereBottomRightRim`}
                cx="74%"
                cy="86%"
                r="52%"
              >
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
                <stop offset="18%" stopColor="#F5D0FE" stopOpacity="0.88" />
                <stop offset="42%" stopColor="#D946EF" stopOpacity="0.72" />
                <stop offset="72%" stopColor="#9333EA" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#1E063E" stopOpacity="0" />
              </radialGradient>

              {/* Subtle electric-indigo left-lower edge bounce */}
              <radialGradient
                id={`${idPrefix}-bishoSphereLeftIndigo`}
                cx="12%"
                cy="62%"
                r="44%"
              >
                <stop offset="0%" stopColor="#818CF8" stopOpacity="0.58" />
                <stop offset="48%" stopColor="#4F46E5" stopOpacity="0.24" />
                <stop offset="100%" stopColor="#1E1B4B" stopOpacity="0" />
              </radialGradient>

              {/* Crisp glowing purple-magenta outer sphere rim */}
              <linearGradient
                id={`${idPrefix}-bishoSphereContour`}
                x1="15%"
                y1="10%"
                x2="85%"
                y2="92%"
              >
                <stop offset="0%" stopColor="#F5D0FE" stopOpacity="0.95" />
                <stop offset="35%" stopColor="#A855F7" stopOpacity="0.85" />
                <stop offset="70%" stopColor="#D946EF" stopOpacity="0.92" />
                <stop offset="100%" stopColor="#F9A8D4" stopOpacity="0.98" />
              </linearGradient>

              <clipPath id={`${idPrefix}-bishoSphereClip`}>
                <circle cx="60" cy="60" r="54" />
              </clipPath>
            </defs>

            <g clipPath={`url(#${idPrefix}-bishoSphereClip)`}>
              {/* Base cosmic planet body */}
              <circle cx="60" cy="60" r="54" fill={`url(#${idPrefix}-bishoSphereBase)`} />
              {/* Left electric-blue/indigo luminescence */}
              <circle cx="60" cy="60" r="54" fill={`url(#${idPrefix}-bishoSphereLeftIndigo)`} />
              {/* Top-left bright white-violet highlight */}
              <circle cx="60" cy="60" r="54" fill={`url(#${idPrefix}-bishoSphereTopLeftSpec)`} />
              {/* Bottom-right radiant magenta-pink ring reflection */}
              <circle cx="60" cy="60" r="54" fill={`url(#${idPrefix}-bishoSphereBottomRightRim)`} />
            </g>

            {/* Crisp luminous outer contour */}
            <circle
              cx="60"
              cy="60"
              r="54"
              stroke={`url(#${idPrefix}-bishoSphereContour)`}
              strokeWidth="1.4"
            />
          </svg>
        </div>

        {/* LAYER 3 (z-30, STRICTLY IN FRONT OF SPHERE): Front half of the 3D orbiting & tilting ring */}
        <div
          aria-hidden="true"
          className="absolute inset-0 z-30 flex items-center justify-center"
        >
          <div className="animate-bisho-ring-precession bisho-ring-clip-front w-[166px] h-[166px]">
            <OrbitalRingSvg idSuffix={`${idPrefix}-front`} isFront={true} />
          </div>
        </div>
      </div>
    </div>
  </div>
);

export const SplashScreen: React.FC<SplashScreenProps> = ({
  isExiting = false,
  onFinish,
}) => {
  useEffect(() => {
    let isMounted = true;

    // Silent pre-warming of reels & posts in background
    preloadEngine.prewarmAppContent().catch(() => {});

    if (!onFinish) {
      return () => {
        isMounted = false;
      };
    }

    const timer = setTimeout(() => {
      if (isMounted) {
        onFinish();
      }
    }, 1700);

    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [onFinish]);

  return (
    <div
      role="status"
      aria-label="جاري تحميل вιѕнσ"
      className={`fixed inset-0 z-[99999] bg-[#000000] flex flex-col items-center justify-center overflow-hidden select-none transition-[opacity,transform] duration-[400ms] ease-out will-change-[opacity,transform] ${
        isExiting
          ? 'opacity-0 scale-[1.04] pointer-events-none'
          : 'opacity-100 scale-100 pointer-events-auto'
      }`}
    >
      {/* Centerpiece Stack: Animated 3D Ringed Planet + Signature вιѕнσ Wordmark */}
      <div className="relative z-10 flex flex-col items-center justify-center bg-transparent">
        <BishoPlanetOrb idPrefix="splash" />

        {/* Exact Signature вιѕнσ Wordmark (Revealed 180ms after Planet) */}
        <div
          dir="ltr"
          className="animate-bisho-wordmark-in mt-5 inline-flex items-baseline font-semibold text-[34px] tracking-[0.22em] leading-none"
        >
          <span className="text-white">вιѕн</span>
          <span className="bg-gradient-to-tr from-[#7C3AED] via-[#C026D3] to-[#F472B6] bg-clip-text text-transparent drop-shadow-[0_0_16px_rgba(232,121,249,0.65)]">
            σ
          </span>
        </div>
      </div>
    </div>
  );
};

export default SplashScreen;
