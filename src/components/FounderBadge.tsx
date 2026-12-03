import React from 'react';

export const FOUNDER_EMAIL = 'ttzojh@gmail.com';

/**
 * Clean Founder identity check.
 * Determined strictly by `user.email === 'ttzojh@gmail.com'` or `profile.role === 'founder'`
 * (or derived `is_founder === true` from those fields) — never relying on legacy string IDs.
 */
export function isFounderAccount(user?: any): boolean {
  if (!user || typeof user !== 'object') return false;

  if (
    user.is_founder === true ||
    String(user.role || '').trim().toLowerCase() === 'founder'
  ) {
    return true;
  }

  const email = String(user.email || '')
    .trim()
    .toLowerCase();
  return email === FOUNDER_EMAIL;
}

export interface FounderBadgeProps {
  size?: 'sm' | 'md';
  className?: string;
}

export const FounderBadge: React.FC<FounderBadgeProps> = ({
  size = 'sm',
  className = '',
}) => {
  const sizeClass =
    size === 'md'
      ? 'px-3.5 py-1 text-[12px]'
      : 'px-2.5 py-[3px] text-[10px]';

  return (
    <span
      dir="rtl"
      className={`inline-flex items-center justify-center rounded-full bg-gradient-to-r from-[#DC2626] via-[#EF4444] to-[#E11D48] text-white font-extrabold leading-none shadow-[0_2px_12px_rgba(239,68,68,0.45)] select-none shrink-0 ${sizeClass} ${className}`.trim()}
    >
      المؤسس
    </span>
  );
};

export default FounderBadge;
