import React, { useState, useEffect, useMemo } from 'react';
import { sanitizeAvatarUrl } from '../../lib/normalize';

export interface AvatarProps {
  src?: string | null;
  alt?: string;
  name?: string;
  userId?: string;
  isOnline?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  hasStoryRing?: boolean;
  isUnseenStory?: boolean;
  className?: string;
  onClick?: (e: React.MouseEvent<HTMLDivElement>) => void;
  children?: React.ReactNode;
}

const GRADIENT_PALETTES = [
  'from-violet-600 via-indigo-600 to-indigo-800 shadow-violet-950/40',
  'from-blue-600 via-cyan-600 to-teal-700 shadow-cyan-950/40',
  'from-pink-600 via-rose-600 to-red-700 shadow-rose-950/40',
  'from-emerald-600 via-teal-600 to-cyan-700 shadow-emerald-950/40',
  'from-amber-600 via-orange-600 to-rose-700 shadow-amber-950/40',
  'from-purple-600 via-fuchsia-600 to-pink-700 shadow-purple-950/40',
  'from-sky-500 via-blue-600 to-indigo-700 shadow-blue-950/40',
  'from-indigo-600 via-purple-600 to-violet-800 shadow-indigo-950/40',
];

const sizeClasses: Record<string, { box: string; text: string; dot: string }> = {
  xs: { box: 'w-7 h-7', text: 'text-[11px] font-bold', dot: 'w-2 h-2 bottom-0 end-0 border-[1.5px]' },
  sm: { box: 'w-9 h-9', text: 'text-xs font-bold', dot: 'w-2.5 h-2.5 bottom-0 end-0 border-2' },
  md: { box: 'w-12 h-12', text: 'text-base font-bold', dot: 'w-3 h-3 bottom-0 end-0 border-2' },
  lg: { box: 'w-16 h-16', text: 'text-xl font-black', dot: 'w-3.5 h-3.5 bottom-0.5 end-0.5 border-2' },
  xl: { box: 'w-20 h-20', text: 'text-2xl font-black', dot: 'w-4 h-4 bottom-0.5 end-0.5 border-2' },
  '2xl': { box: 'w-24 h-24', text: 'text-3xl font-black', dot: 'w-4 h-4 bottom-1 end-1 border-[2.5px]' },
};

const ringPaddingClasses: Record<string, string> = {
  xs: 'p-[1.5px]',
  sm: 'p-[2px]',
  md: 'p-[2px]',
  lg: 'p-[2.5px]',
  xl: 'p-[3px]',
  '2xl': 'p-[3px]',
};

const AvatarComponent: React.FC<AvatarProps> = ({
  src,
  alt = 'Avatar',
  name,
  userId,
  isOnline,
  size = 'md',
  hasStoryRing = false,
  isUnseenStory = true,
  className = '',
  onClick,
  children,
}) => {
  const [imageError, setImageError] = useState(false);
  const cleanSrc = sanitizeAvatarUrl(src);

  useEffect(() => {
    setImageError(false);
  }, [cleanSrc]);

  const resolvedName = name || alt || 'EVA';
  const sizeConfig = sizeClasses[size] || sizeClasses.md;
  const ringPad = ringPaddingClasses[size] || ringPaddingClasses.md;

  const firstLetter = useMemo(() => {
    const clean = String(resolvedName || '').trim();
    if (!clean) return 'E';
    return (clean.charAt(0) || 'E').toUpperCase();
  }, [resolvedName]);

  const gradientClass = useMemo(() => {
    const key = String(userId || resolvedName || 'EVA');
    let hash = 0;
    for (let i = 0; i < key.length; i++) {
      hash = (hash << 5) - hash + key.charCodeAt(i);
      hash |= 0;
    }
    return GRADIENT_PALETTES[Math.abs(hash) % GRADIENT_PALETTES.length];
  }, [userId, resolvedName]);

  const avatarContent = (
    <div
      className={`relative ${sizeConfig.box} rounded-full overflow-hidden shrink-0 select-none flex items-center justify-center bg-zinc-900 border border-white/10 shadow-md`}
    >
      {cleanSrc && !imageError ? (
        <img
          src={cleanSrc}
          alt={resolvedName}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImageError(true)}
          className="w-full h-full object-cover rounded-full"
        />
      ) : (
        /* Modern Vibrant Gradient Letter Fallback */
        <div
          className={`w-full h-full rounded-full bg-gradient-to-br ${gradientClass} flex items-center justify-center text-white shadow-inner select-none`}
        >
          <span className={`${sizeConfig.text} tracking-tight drop-shadow-sm`}>
            {firstLetter}
          </span>
        </div>
      )}

      {/* Online indicator */}
      {isOnline && (
        <span
          className={`absolute ${sizeConfig.dot} rounded-full bg-emerald-500 border-zinc-950 shadow-[0_0_8px_rgba(16,185,129,0.7)] z-20`}
          title="متصل الآن"
        />
      )}

      {children}
    </div>
  );

  if (hasStoryRing) {
    const ringGradient = isUnseenStory
      ? 'p-[2px] bg-gradient-to-tr from-[#7C3AED] via-[#C026D3] to-[#F472B6]'
      : 'p-[2px] bg-zinc-300 dark:bg-zinc-700';

    return (
      <div
        onClick={onClick}
        className={`relative inline-flex items-center justify-center shrink-0 rounded-full ${ringGradient} ${
          onClick ? 'cursor-pointer hover:scale-[1.02] active:scale-95 transition-transform' : ''
        } ${className}`}
      >
        <div className="p-[2px] bg-white dark:bg-[#000000] rounded-full flex items-center justify-center">
          {avatarContent}
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={onClick}
      className={`relative inline-flex items-center justify-center shrink-0 ${
        onClick ? 'cursor-pointer hover:opacity-95 active:scale-95 transition-transform' : ''
      } ${className}`}
    >
      {avatarContent}
    </div>
  );
};

export const Avatar = React.memo(AvatarComponent);
export default Avatar;
