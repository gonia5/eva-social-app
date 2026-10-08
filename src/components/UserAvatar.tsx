import React, { useState, useEffect } from 'react';
import { ShieldCheck, Crown } from 'lucide-react';

interface UserAvatarProps {
  name?: string;
  avatarUrl?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  level?: number;
  isVerified?: boolean;
  isVip?: boolean;
  role?: 'admin' | 'moderator' | 'user';
  hasStory?: boolean;
  isStoryViewed?: boolean;
  onClick?: () => void;
  className?: string;
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  name = 'عضو إيفا',
  avatarUrl,
  size = 'md',
  level,
  isVerified,
  isVip,
  role,
  hasStory = false,
  isStoryViewed = false,
  onClick,
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [avatarUrl]);

  const sizeMap = {
    xs: { box: 'w-7 h-7', text: 'text-[10px]', badge: 'text-[8px] -bottom-1 -end-1 px-1', icon: 'w-2.5 h-2.5' },
    sm: { box: 'w-9 h-9', text: 'text-xs', badge: 'text-[9px] -bottom-1 -end-1 px-1', icon: 'w-3 h-3' },
    md: { box: 'w-11 h-11', text: 'text-sm', badge: 'text-[10px] -bottom-1.5 -end-1.5 px-1.5 py-0.2', icon: 'w-3.5 h-3.5' },
    lg: { box: 'w-16 h-16', text: 'text-lg', badge: 'text-xs -bottom-2 -end-1 px-2 py-0.5', icon: 'w-4 h-4' },
    xl: { box: 'w-24 h-24', text: 'text-2xl', badge: 'text-xs -bottom-2 -end-1 px-2.5 py-0.5', icon: 'w-5 h-5' },
  };

  const cur = sizeMap[size] || sizeMap.md;

  const getInitials = (n?: string) => {
    if (!n || !n.trim()) return 'E';
    const parts = n.trim().split(/\s+/);
    if (parts.length > 1) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return n.slice(0, 2).toUpperCase();
  };

  const getGradient = (n?: string) => {
    const safeName = n || 'EVA';
    const gradients = [
      'from-blue-600 via-indigo-600 to-violet-700',
      'from-violet-600 via-purple-600 to-pink-600',
      'from-cyan-600 via-blue-600 to-indigo-700',
      'from-fuchsia-600 via-pink-600 to-rose-600',
    ];
    let hash = 0;
    for (let i = 0; i < safeName.length; i++) hash += safeName.charCodeAt(i);
    return gradients[hash % gradients.length];
  };

  return (
    <div
      onClick={onClick}
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${
        onClick ? 'cursor-pointer hover:opacity-90 active:scale-95 transition-transform' : ''
      } ${className}`}
    >
      {/* Outer Ring */}
      <div
        className={`rounded-full flex items-center justify-center ${
          hasStory
            ? isStoryViewed
              ? 'p-0.5 bg-slate-700'
              : 'story-ring-active'
            : isVip
            ? 'p-0.5 bg-gradient-to-tr from-amber-400 via-violet-500 to-pink-500'
            : 'p-0.5 bg-gradient-to-tr from-violet-500 via-indigo-500 to-cyan-500'
        }`}
      >
        <div
          className={`${cur.box} rounded-full overflow-hidden bg-[#0F0E1E] border border-black/40 flex items-center justify-center relative`}
        >
          {avatarUrl && !imgFailed ? (
            <img
              src={avatarUrl}
              alt={name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
              onError={() => setImgFailed(true)}
            />
          ) : (
            <div
              className={`w-full h-full bg-gradient-to-tr ${getGradient(
                name
              )} flex items-center justify-center font-bold text-white tracking-wider ${cur.text}`}
            >
              {getInitials(name)}
            </div>
          )}
        </div>
      </div>

      {/* Verified / Crown Badge */}
      {isVip && (
        <div
          className="absolute -top-1 -start-1 w-4 h-4 rounded-full bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center text-black ring-2 ring-[#07060D]"
          title="عضو مميز VIP"
        >
          <Crown className="w-2.5 h-2.5 fill-black" />
        </div>
      )}

      {isVerified && !isVip && (
        <div
          className="absolute -top-1 -start-1 w-4 h-4 rounded-full bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center text-white ring-2 ring-[#07060D]"
          title="حساب موثق"
        >
          <ShieldCheck className="w-2.5 h-2.5" />
        </div>
      )}

      {/* Level Badge */}
      {level !== undefined && (
        <div
          className={`absolute ${cur.badge} rounded-full font-black text-white font-mono leading-none tracking-tight flex items-center gap-0.5 ring-2 ring-[#07060D] ${
            role === 'admin'
              ? 'bg-gradient-to-r from-rose-600 to-pink-600 shadow-sm shadow-rose-900/50'
              : role === 'moderator'
              ? 'bg-gradient-to-r from-violet-600 to-purple-600 shadow-sm shadow-purple-900/50'
              : level >= 10
              ? 'bg-gradient-to-r from-blue-600 to-violet-600'
              : 'bg-slate-800 text-violet-300 border border-violet-500/30'
          }`}
        >
          <span>LV{level}</span>
        </div>
      )}
    </div>
  );
};
