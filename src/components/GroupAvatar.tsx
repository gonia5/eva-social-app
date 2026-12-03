import React from 'react';
import { Users } from 'lucide-react';
import { getAvatarOrDefault, DEFAULT_USER_AVATAR_SVG } from '../lib/normalize';

export interface GroupAvatarMember {
  id?: string;
  username?: string;
  name?: string;
  avatar?: string;
  avatar_url?: string;
}

interface GroupAvatarProps {
  avatarUrl?: string | null;
  groupName?: string;
  members?: GroupAvatarMember[];
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showGroupBadge?: boolean;
  className?: string;
  onClick?: () => void;
}

const SIZE_CLASSES: Record<NonNullable<GroupAvatarProps['size']>, string> = {
  sm: 'w-9 h-9',
  md: 'w-10 h-10',
  lg: 'w-[54px] h-[54px]',
  xl: 'w-20 h-20',
};

export const GroupAvatar: React.FC<GroupAvatarProps> = ({
  avatarUrl,
  groupName = 'مجموعة',
  members = [],
  size = 'md',
  showGroupBadge = false,
  className = '',
  onClick,
}) => {
  const cleanAvatarUrl =
    avatarUrl && typeof avatarUrl === 'string' && avatarUrl.trim() && !avatarUrl.includes('data:image/svg+xml')
      ? avatarUrl.trim()
      : '';

  const validMembers = (members || []).filter(Boolean).slice(0, 3);
  const sizeClass = SIZE_CLASSES[size];

  const miniSizeClass =
    size === 'xl'
      ? 'w-11 h-11'
      : size === 'lg'
      ? 'w-8 h-8'
      : size === 'md'
      ? 'w-6 h-6'
      : 'w-5 h-5';

  const badgeSizeClass =
    size === 'lg'
      ? 'w-[18px] h-[18px] -bottom-0.5 -left-0.5'
      : size === 'xl'
      ? 'w-6 h-6 bottom-0 left-0'
      : 'w-4 h-4 -bottom-0.5 -left-0.5';

  const iconSizeClass =
    size === 'xl' ? 'w-8 h-8' : size === 'lg' ? 'w-6 h-6' : size === 'md' ? 'w-[18px] h-[18px]' : 'w-4 h-4';

  return (
    <div
      onClick={onClick}
      className={`relative ${sizeClass} shrink-0 select-none ${onClick ? 'cursor-pointer' : ''} ${className}`}
    >
      {cleanAvatarUrl ? (
        <img
          src={cleanAvatarUrl}
          alt={groupName}
          referrerPolicy="no-referrer"
          onError={(e) => {
            const target = e.currentTarget;
            if (target.src !== DEFAULT_USER_AVATAR_SVG) {
              target.src = DEFAULT_USER_AVATAR_SVG;
            }
          }}
          className="w-full h-full rounded-full object-cover ring-1 ring-zinc-200 dark:ring-white/10 bg-zinc-100 dark:bg-zinc-900"
        />
      ) : validMembers.length >= 2 ? (
        <div className="relative w-full h-full rounded-full bg-[#F4F4F8] dark:bg-[#121218] ring-1 ring-zinc-200/80 dark:ring-white/[0.1] flex items-center justify-center overflow-hidden">
          {validMembers.slice(0, 2).map((m, idx) => {
            const src = getAvatarOrDefault(m.avatar || m.avatar_url, m.username || m.name, m.id);
            const posClass =
              idx === 0
                ? 'absolute top-[12%] right-[10%] z-10'
                : 'absolute bottom-[10%] left-[10%] z-20';
            return (
              <img
                key={String(m.id || idx)}
                src={src}
                alt={m.username || m.name || 'عضو'}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  if (e.currentTarget.src !== DEFAULT_USER_AVATAR_SVG) {
                    e.currentTarget.src = DEFAULT_USER_AVATAR_SVG;
                  }
                }}
                className={`${miniSizeClass} ${posClass} rounded-full object-cover ring-[2px] ring-white dark:ring-[#0B0B0F] bg-zinc-200 dark:bg-zinc-800`}
              />
            );
          })}
        </div>
      ) : (
        <div className="w-full h-full rounded-full bg-gradient-to-br from-[#7C3AED]/15 via-[#C026D3]/10 to-[#F472B6]/15 dark:from-[#7C3AED]/20 dark:via-[#C026D3]/15 dark:to-[#F472B6]/20 ring-1 ring-purple-200 dark:ring-white/10 text-purple-600 dark:text-fuchsia-300 flex items-center justify-center">
          <Users className={iconSizeClass} />
        </div>
      )}

      {showGroupBadge && (
        <span
          className={`absolute ${badgeSizeClass} z-30 rounded-full bg-gradient-to-tr from-[#7C3AED] to-[#C026D3] text-white ring-2 ring-white dark:ring-black flex items-center justify-center shadow-sm`}
        >
          <Users className="w-2.5 h-2.5 stroke-[2.4]" />
        </span>
      )}
    </div>
  );
};

export default GroupAvatar;
