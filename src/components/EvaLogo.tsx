import React from 'react';

interface EvaLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  showText?: boolean;
  className?: string;
  animate?: boolean;
}

export const EvaLogo: React.FC<EvaLogoProps> = ({
  size = 'md',
  showText = true,
  className = '',
  animate = false,
}) => {
  const sizeClasses = {
    xs: 'w-6 h-6',
    sm: 'w-8 h-8',
    md: 'w-10 h-10',
    lg: 'w-14 h-14',
    xl: 'w-20 h-20',
    '2xl': 'w-28 h-28',
  };

  const textSizes = {
    xs: 'text-sm font-bold',
    sm: 'text-base font-bold',
    md: 'text-xl font-extrabold tracking-wider',
    lg: 'text-2xl font-black tracking-widest',
    xl: 'text-4xl font-black tracking-widest',
    '2xl': 'text-5xl font-black tracking-widest',
  };

  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      {/* Glowing Star Icon */}
      <div className="relative flex items-center justify-center">
        <div
          className={`absolute inset-0 rounded-2xl bg-gradient-to-tr from-blue-600 via-purple-600 to-pink-500 opacity-60 blur-md ${
            animate ? 'animate-pulse' : ''
          }`}
        />
        <div
          className={`relative rounded-2xl bg-[#0D0C18] border border-purple-500/40 p-1.5 flex items-center justify-center shadow-lg shadow-purple-950/50 ${sizeClasses[size]}`}
        >
          <svg
            viewBox="0 0 100 100"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="w-full h-full drop-shadow-[0_0_8px_rgba(168,85,247,0.8)]"
          >
            <defs>
              <linearGradient id="evaStarGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#3B82F6" />
                <stop offset="45%" stopColor="#A855F7" />
                <stop offset="100%" stopColor="#EC4899" />
              </linearGradient>
              <linearGradient id="evaInnerGlow" x1="50%" y1="0%" x2="50%" y2="100%">
                <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.9" />
                <stop offset="100%" stopColor="#A855F7" stopOpacity="0.2" />
              </linearGradient>
              <filter id="evaGlow" x="-20%" y="-20%" width="140%" height="140%">
                <feGaussianBlur stdDeviation="4" result="blur" />
                <feComposite in="SourceGraphic" in2="blur" operator="over" />
              </filter>
            </defs>

            {/* 4-Pointed Sparkle / Cosmic Star */}
            {/* Background Ray Glow */}
            <path
              d="M50 5 C50 35 65 50 95 50 C65 50 50 65 50 95 C50 65 35 50 5 50 C35 50 50 35 50 5 Z"
              fill="url(#evaStarGrad)"
              opacity="0.35"
              transform="rotate(45 50 50)"
            />

            {/* Primary Diamond Star */}
            <path
              d="M50 0 C50 32 68 50 100 50 C68 50 50 68 50 100 C50 68 32 50 0 50 C32 50 50 32 50 0 Z"
              fill="url(#evaStarGrad)"
              filter="url(#evaGlow)"
            />

            {/* Bright Center Spark */}
            <circle cx="50" cy="50" r="8" fill="#FFFFFF" opacity="0.95" />
            <circle cx="50" cy="50" r="14" fill="#C084FC" opacity="0.5" />
          </svg>
        </div>
      </div>

      {/* Brand Text */}
      {showText && (
        <div className="flex flex-col">
          <span
            className={`bg-gradient-to-r from-blue-400 via-purple-300 to-pink-400 bg-clip-text text-transparent ${textSizes[size]}`}
          >
            EVA
          </span>
          {size === 'xl' || size === '2xl' ? (
            <span className="text-xs text-purple-300/60 font-medium tracking-widest uppercase">
              Social Community
            </span>
          ) : null}
        </div>
      )}
    </div>
  );
};
