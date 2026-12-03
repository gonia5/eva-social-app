import React from 'react';
import { formatAtUsername, USERNAME_PRIMARY_CLASS, USERNAME_SUBTLE_CLASS } from '../lib/usernameUtils';

export interface UsernameHandleProps {
  /** User object or raw username/handle string */
  value: any;
  /** Optional fallback slug if value is empty */
  fallback?: string;
  /** Typography preset */
  variant?: 'primary' | 'subtle' | 'reels' | 'compact';
  /** Additional classes */
  className?: string;
  /** Optional click handler */
  onClick?: (e: React.MouseEvent<HTMLSpanElement>) => void;
  title?: string;
}

const VARIANT_CLASSES: Record<NonNullable<UsernameHandleProps['variant']>, string> = {
  primary: `${USERNAME_PRIMARY_CLASS} text-[#09090B] dark:text-white`,
  subtle: USERNAME_SUBTLE_CLASS,
  reels: `${USERNAME_PRIMARY_CLASS} text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.75)]`,
  compact: 'inline-block font-sans font-semibold tracking-tight text-[13px] leading-tight text-[#09090B] dark:text-white',
};

/**
 * Reusable Instagram-style @username label.
 * Always enforces `dir="ltr"` and `inline-block` so `@` never flips in Arabic RTL layouts.
 */
export const UsernameHandle: React.FC<UsernameHandleProps> = React.memo(
  ({ value, fallback = 'user', variant = 'primary', className = '', onClick, title }) => {
    const formatted = formatAtUsername(value, fallback);
    return (
      <span
        dir="ltr"
        onClick={onClick}
        title={title}
        className={`${VARIANT_CLASSES[variant]} ${className}`.trim()}
      >
        {formatted}
      </span>
    );
  }
);

UsernameHandle.displayName = 'UsernameHandle';

export default UsernameHandle;
