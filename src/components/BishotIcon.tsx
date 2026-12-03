import React, { useId } from 'react';

export interface BishotIconProps {
  className?: string;
  active?: boolean;
  strokeWidth?: number;
}

/**
 * Custom BISHO-exclusive "Bishot" icon:
 * Rounded orbital halo with a crisp play core and a subtle cosmic sparkle accent.
 * Distinct from Instagram's Reels clapperboard / film-strip icon.
 */
export const BishotIcon: React.FC<BishotIconProps> = ({
  className = 'w-5 h-5',
  active = false,
  strokeWidth = 1.9,
}) => {
  const uid = useId();
  const gradId = `bishot-grad-${uid}`;

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`${className}${active ? ' drop-shadow-[0_0_8px_rgba(192,38,211,0.55)]' : ''}`}
    >
      <defs>
        <linearGradient id={gradId} x1="2" y1="22" x2="22" y2="2" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7C3AED" />
          <stop offset="52%" stopColor="#C026D3" />
          <stop offset="100%" stopColor="#F472B6" />
        </linearGradient>
      </defs>

      {/* Subtle tilted cosmic orbital ring inspired by the BISHO planet */}
      <ellipse
        cx="11.5"
        cy="12.5"
        rx="9.5"
        ry="4.2"
        transform="rotate(-24 11.5 12.5)"
        stroke={active ? `url(#${gradId})` : 'currentColor'}
        strokeWidth={Math.max(1.3, strokeWidth - 0.35)}
        strokeLinecap="round"
        opacity={active ? 0.95 : 0.72}
      />

      {/* Rounded cosmic play core */}
      <circle
        cx="11.5"
        cy="12.5"
        r="6.2"
        fill={active ? `url(#${gradId})` : 'none'}
        stroke={active ? `url(#${gradId})` : 'currentColor'}
        strokeWidth={strokeWidth}
      />
      <path
        d="M10.1 9.95C10.1 9.48 10.61 9.19 11.01 9.43L14.55 11.58C14.94 11.81 14.94 12.39 14.55 12.62L11.01 14.77C10.61 15.01 10.1 14.72 10.1 14.25V9.95Z"
        fill={active ? '#FFFFFF' : 'currentColor'}
      />

      {/* 4-point BISHO sparkle accent */}
      <path
        d="M19.2 3.2L19.78 4.82L21.4 5.4L19.78 5.98L19.2 7.6L18.62 5.98L17 5.4L18.62 4.82L19.2 3.2Z"
        fill={active ? '#F472B6' : 'currentColor'}
      />
    </svg>
  );
};

export default BishotIcon;
