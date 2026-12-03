import React, { useState, useEffect } from 'react';
import { useEva } from '../context/EvaContext';
import { FollowRelationStatus } from '../lib/privacy';

export interface FollowButtonProps {
  targetUserId: string;
  targetUsername?: string;
  initialIsFollowing?: boolean;
  onFollowToggle?: (isFollowing: boolean) => void;
  className?: string;
}

export const FollowButton: React.FC<FollowButtonProps> = ({
  targetUserId,
  targetUsername,
  initialIsFollowing = false,
  onFollowToggle,
  className = '',
}) => {
  const eva = useEva();
  const isSelf = Boolean(
    eva?.currentUser?.id &&
      (String(eva.currentUser.id) === String(targetUserId) ||
        (targetUsername && eva.currentUser.username === targetUsername))
  );

  const contextStatus: FollowRelationStatus = eva?.getFollowStatus
    ? eva.getFollowStatus(targetUserId)
    : eva?.isUserFollowing?.(targetUserId)
    ? 'accepted'
    : 'none';

  const [status, setStatus] = useState<FollowRelationStatus>(() => {
    if (contextStatus !== 'none') return contextStatus;
    return initialIsFollowing ? 'accepted' : 'none';
  });
  const [isLoading, setIsLoading] = useState<boolean>(false);

  // Synchronize state reactively when context updates
  useEffect(() => {
    setStatus(contextStatus);
  }, [contextStatus]);

  // Do not render follow button for own profile/content
  if (isSelf || !targetUserId) {
    return null;
  }

  const handleToggle = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isLoading || !targetUserId) return;

    const currentUserId = eva?.currentUser?.id;
    if (!currentUserId) {
      eva?.requireAuth?.('سجّل دخولك لمتابعة الحسابات');
      return;
    }
    if (String(currentUserId) === String(targetUserId)) return;

    setIsLoading(true);
    try {
      const nowFollowing = await eva.toggleFollowUser(targetUserId);
      const nextStatus = eva.getFollowStatus
        ? eva.getFollowStatus(targetUserId)
        : nowFollowing
        ? 'accepted'
        : 'none';
      setStatus(nextStatus);
      if (onFollowToggle) onFollowToggle(nextStatus === 'accepted');
    } finally {
      setIsLoading(false);
    }
  };

  const label =
    status === 'accepted'
      ? 'متابَع'
      : status === 'pending'
      ? 'تم إرسال الطلب'
      : 'متابعة';

  const styleClasses =
    status === 'accepted'
      ? 'bg-zinc-800 text-zinc-200 border border-zinc-700 hover:bg-zinc-700'
      : status === 'pending'
      ? 'bg-[#F4F4F8] dark:bg-white/[0.08] text-zinc-600 dark:text-zinc-300 border border-zinc-200/80 dark:border-white/[0.14] backdrop-blur-md hover:bg-zinc-200/70 dark:hover:bg-white/[0.12]'
      : 'bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white shadow-[0_0_12px_rgba(192,38,211,0.35)] hover:opacity-95';

  return (
    <button
      type="button"
      onClick={handleToggle}
      disabled={isLoading}
      className={`px-3 py-1 text-xs font-semibold rounded-full transition-all duration-200 active:scale-95 whitespace-nowrap cursor-pointer ${styleClasses} ${className}`}
    >
      {label}
    </button>
  );
};

export default FollowButton;
