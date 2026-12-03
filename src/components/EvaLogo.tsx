import React from 'react';

export const PLANET_LOGO_SRC =
  '/assets/aistudio/file_00000000c41482129fb7fc046237b333_f7597b7a.png';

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
    lg: 'w-16 h-16',
    xl: 'w-24 h-24',
    '2xl': 'w-28 h-28',
  };

  const textSizes = {
    xs: 'text-sm font-bold tracking-[0.14em]',
    sm: 'text-base font-bold tracking-[0.14em]',
    md: 'text-xl font-bold tracking-[0.16em]',
    lg: 'text-2xl font-bold tracking-[0.18em]',
    xl: 'text-3xl font-bold tracking-[0.18em]',
    '2xl': 'text-4xl font-bold tracking-[0.18em]',
  };

  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <img
        src={PLANET_LOGO_SRC}
        alt="вιѕнσ"
        draggable={false}
        className={`object-contain bg-transparent border-0 shadow-none ring-0 p-0 pointer-events-none select-none ${sizeClasses[size]} ${
          animate ? 'animate-planet-float' : 'animate-none transition-none transform-none'
        }`}
      />

      {showText && (
        <span
          dir="ltr"
          className={`bg-gradient-to-r from-white via-purple-100 to-fuchsia-200 bg-clip-text text-transparent ${textSizes[size]}`}
        >
          вιѕнσ
        </span>
      )}
    </div>
  );
};
