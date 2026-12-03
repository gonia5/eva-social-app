import React from 'react';
import { Sparkles } from 'lucide-react';

interface OfficialEvaBadgeProps {
  size?: 'xs' | 'sm';
  showLabel?: boolean;
  className?: string;
}

/**
 * Subtle official verified AI badge displayed next to EVA's real account
 * across profiles, posts, reels, and chat surfaces.
 */
export const OfficialEvaBadge: React.FC<OfficialEvaBadgeProps> = ({
  size = 'xs',
  showLabel = false,
  className = '',
}) => {
  if (showLabel) {
    return (
      <span
        title="حساب إيفا الرسمي (AI)"
        aria-label="حساب إيفا الرسمي"
        className={`inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-violet-500/20 via-fuchsia-500/20 to-cyan-500/20 border border-violet-400/35 px-2 py-0.5 text-[10px] font-bold tracking-wide text-violet-200 shadow-[0_0_12px_rgba(139,92,246,0.22)] shrink-0 ${className}`}
      >
        <Sparkles className="w-3 h-3 text-cyan-300 shrink-0" />
        <span dir="ltr" className="leading-none">AI</span>
      </span>
    );
  }

  const iconSize = size === 'sm' ? 'w-4 h-4' : 'w-3.5 h-3.5';

  return (
    <span
      title="حساب إيفا الرسمي (AI)"
      aria-label="حساب إيفا الرسمي"
      className={`inline-flex items-center gap-0.5 shrink-0 ${className}`}
    >
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className={`${iconSize} text-violet-400 drop-shadow-[0_0_6px_rgba(167,139,250,0.65)]`}
      >
        <path
          fill="currentColor"
          d="M12 1.75 14.78 3.6l3.3-.2 1.15 3.1 2.75 1.85-.55 3.26 1.57 2.91-2.16 2.52-.2 3.3-3.1 1.15-1.85 2.75-3.26-.55L9.52 25.26 7 23.1l-3.3-.2-1.15-3.1-2.75-1.85.55-3.26-1.57-2.91 2.16-2.52.2-3.3 3.1-1.15 1.85-2.75 3.26.55L12 1.75Z"
          transform="scale(0.92) translate(1 0.5)"
        />
        <path
          fill="#ffffff"
          d="M10.45 15.65a.9.9 0 0 1-.64-.27l-2.6-2.6a.9.9 0 1 1 1.28-1.28l1.96 1.96 4.82-4.82a.9.9 0 0 1 1.28 1.28l-5.46 5.46a.9.9 0 0 1-.64.27Z"
        />
      </svg>
      <span
        dir="ltr"
        className="px-1 py-[1px] rounded bg-violet-500/20 border border-violet-400/35 text-[9px] font-black tracking-wider text-violet-200 leading-none"
      >
        AI
      </span>
    </span>
  );
};

export default OfficialEvaBadge;
