import React, { useMemo, useCallback, useState } from 'react';
import { useEva } from '../context/EvaContext';
import { EvaStory, EvaUser } from '../types';
import { UserAvatar } from './UserAvatar';
import { formatAtUsername, pickAuthenticName } from '../lib/usernameUtils';
import {
  areStoriesAllViewedLocal,
  getLatestStoryTimestamp,
  readViewedStoryIdsForUser,
  useViewedStorySync,
} from '../lib/storyRing';
import {
  StoryAvatarActionSheet,
  StoryActionTarget,
  useMutedStoryUserIds,
  useStoryLongPress,
} from './StoryAvatarActionSheet';
import { canViewUserContent } from '../lib/privacy';
import { getCachedProfile } from '../lib/profileCache';
import { isApprovedOrOwnedByUser, isPendingReviewItem } from '../lib/mediaModeration';
import { PendingReviewBadge } from './InlineModerationAlert';

interface GroupedUserStory {
  userId: string;
  user: EvaUser;
  stories: EvaStory[];
  hasUnseen: boolean;
}

const getAvatarUrl = (user: EvaUser) =>
  user.avatar || (user as any).avatar_url || '';

const StoryAvatarItem = React.memo(function StoryAvatarItem({
  group,
  isMuted,
  onOpenStory,
  onLongPressStory,
}: {
  group: GroupedUserStory;
  isMuted: boolean;
  onOpenStory: (story: EvaStory) => void;
  onLongPressStory: (target: StoryActionTarget) => void;
}) {
  const user = group.user;
  const firstStory = group.stories[0];

  const handleOpen = useCallback(() => {
    if (!group.stories.length) return;
    const viewedSet = readViewedStoryIdsForUser();
    const firstUnseen = !isMuted
      ? group.stories.find((s) => !viewedSet.has(String(s.id)))
      : undefined;
    onOpenStory(firstUnseen || firstStory);
  }, [firstStory, group.stories, isMuted, onOpenStory]);

  const handleLongPress = useCallback(() => {
    const cleanHandle = String(user.username || user.handle || '')
      .replace(/^@+/, '')
      .trim();
    onLongPressStory({
      userId: group.userId,
      displayName: String(user.full_name || user.name || cleanHandle || 'مستخدم').trim(),
      username: cleanHandle,
      avatar: getAvatarUrl(user),
    });
  }, [group.userId, user, onLongPressStory]);

  const gestureHandlers = useStoryLongPress({
    delayMs: 450,
    moveThresholdPx: 10,
    onLongPress: handleLongPress,
    onClick: handleOpen,
  });

  return (
    <div
      {...gestureHandlers}
      className={`flex flex-col items-center gap-1.5 group cursor-pointer select-none touch-pan-x active:scale-95 transition-transform duration-150 ${
        isMuted ? 'opacity-45' : ''
      }`}
    >
      <UserAvatar
        userId={group.userId}
        name={user.username}
        avatarUrl={getAvatarUrl(user)}
        size="lg"
        level={user.level}
        hideLevelBadge={true}
        hasStory={true}
        isStoryViewed={isMuted || !group.hasUnseen || areStoriesAllViewedLocal(group.stories)}
        clickable={false}
      />
      <span
        dir="ltr"
        className="inline-block font-sans font-semibold tracking-tight text-[11px] leading-tight text-zinc-300 truncate max-w-[74px] text-center group-hover:text-white transition-colors duration-150"
      >
        {formatAtUsername(user, 'user')}
      </span>
    </div>
  );
});

const StoriesBarComponent: React.FC = () => {
  const {
    stories,
    getStoriesForUser,
    currentUser,
    followingIds,
    profilesMap,
    users,
    setActiveStory,
    setIsStoryCreatorOpen,
    openUserProfile,
    showToast,
    requireAuth,
    registerBackHandler,
  } = useEva();
  const viewedSyncVersion = useViewedStorySync();

  const { mutedStoryUserIds, isStoryUserMuted, toggleMuteStoryUser } = useMutedStoryUserIds(
    currentUser?.id
  );
  const [actionTarget, setActionTarget] = useState<StoryActionTarget | null>(null);

  // 1. Current user's own active stories ("قصتك" slot) using getStoriesForUser, sorted oldest-to-newest
  const myActiveStories = useMemo(() => {
    if (!currentUser) return [];
    return [...getStoriesForUser(currentUser, stories)].sort((a: any, b: any) => {
      const aTs = new Date(a?.createdAt || a?.created_at || 0).getTime() || 0;
      const bTs = new Date(b?.createdAt || b?.created_at || 0).getTime() || 0;
      return aTs - bTs;
    });
  }, [currentUser, getStoriesForUser, stories]);
  const myHasActiveStory = myActiveStories.length > 0;
  const myStoryIds = useMemo(
    () => new Set(myActiveStories.map((s: any) => String(s.id))),
    [myActiveStories]
  );

  // 2. Active Stories from other users (< 24h), with muted users pushed to the end
  const groupedFollowedStories = useMemo<GroupedUserStory[]>(() => {
    const viewerId = currentUser?.id ? String(currentUser.id) : '';
    const now = Date.now();
    const TWENTY_FOUR_HOURS = 24 * 60 * 60 * 1000;
    const groupsMap = new Map<string, GroupedUserStory>();

    stories.forEach((story) => {
      if (myStoryIds.has(String(story.id))) return;

      const storyUserId = String(
        story.authorId ||
        story.author?.id ||
        (story as any).userId ||
        (story as any).user_id ||
        (story as any).user?.id ||
        ''
      );

      // Do NOT include the current user in the other users list (they have "قصتك")
      if (!storyUserId || (viewerId && storyUserId === viewerId)) return;

      // Hide pending_review stories from public users (visible only to owner & admins)
      if (!isApprovedOrOwnedByUser(story, viewerId || undefined, currentUser?.role)) return;

      // Enforce strict private account visibility (zero leaks to non-followers / Guests)
      const ownerIsPrivate = Boolean(
        (story.author as any)?.is_private ??
          (story as any)?.user?.is_private ??
          profilesMap?.[storyUserId]?.is_private ??
          users?.find((u) => String(u.id) === storyUserId)?.is_private ??
          getCachedProfile(storyUserId)?.is_private ??
          false
      );
      if (
        !canViewUserContent(
          { id: storyUserId, is_private: ownerIsPrivate },
          viewerId || undefined,
          followingIds
        )
      ) {
        return;
      }

      // Filter stories older than 24h
      const createdAtTime = story.createdAt || (story as any).created_at;
      if (createdAtTime) {
        const storyTime = new Date(createdAtTime).getTime();
        if (!isNaN(storyTime) && now - storyTime >= TWENTY_FOUR_HOURS) return;
      }

      const existing = groupsMap.get(storyUserId);
      const isUnseen = !(story as any).isViewed && !(story as any).is_viewed;

      if (!existing) {
        groupsMap.set(storyUserId, {
          userId: storyUserId,
          user: story.author || ({
            id: storyUserId,
            username: pickAuthenticName((story as any).user_name, (story as any).username) || 'مستخدم',
            avatar: (story as any).user_avatar || '',
          } as EvaUser),
          stories: [story],
          hasUnseen: Boolean(isUnseen),
        });
      } else {
        existing.stories.push(story);
        if (isUnseen) existing.hasUnseen = true;
      }
    });

    const viewedSet = readViewedStoryIdsForUser(currentUser?.id);
    const unseen: GroupedUserStory[] = [];
    const viewed: GroupedUserStory[] = [];
    const muted: GroupedUserStory[] = [];

    Array.from(groupsMap.values()).forEach((group) => {
      const sortedGroupStories = [...group.stories].sort((a: any, b: any) => {
        const aTs = new Date(a?.createdAt || a?.created_at || 0).getTime() || 0;
        const bTs = new Date(b?.createdAt || b?.created_at || 0).getTime() || 0;
        return aTs - bTs;
      });
      const hasUnseenStory =
        sortedGroupStories.some((s) => !viewedSet.has(String(s.id))) && group.hasUnseen !== false;
      const enriched = { ...group, stories: sortedGroupStories, hasUnseen: hasUnseenStory };
      if (mutedStoryUserIds.has(group.userId.trim().toLowerCase())) {
        muted.push(enriched);
      } else if (hasUnseenStory) {
        unseen.push(enriched);
      } else {
        viewed.push(enriched);
      }
    });

    const sortNewest = (a: GroupedUserStory, b: GroupedUserStory) =>
      getLatestStoryTimestamp(b.stories as any) - getLatestStoryTimestamp(a.stories as any);

    unseen.sort(sortNewest);
    viewed.sort(sortNewest);
    muted.sort(sortNewest);

    return [...unseen, ...viewed, ...muted];
  }, [stories, currentUser, myStoryIds, mutedStoryUserIds, viewedSyncVersion, followingIds, profilesMap, users]);

  const openStoryCreator = useCallback(() => {
    if (!requireAuth('سجّل دخولك لإضافة قصة جديدة')) return;
    const ev = new CustomEvent('eva_open_media_studio', {
      detail: { mode: 'story', clearSelection: true },
      cancelable: true,
    });
    const notHandled = window.dispatchEvent(ev);
    if (notHandled) {
      setIsStoryCreatorOpen(true);
    }
  }, [requireAuth, setIsStoryCreatorOpen]);

  const openStoryViewer = useCallback(
    (story: EvaStory) => {
      setActiveStory(story);
    },
    [setActiveStory]
  );

  const handleMyStoryClick = useCallback(() => {
    if (!currentUser) {
      openStoryCreator();
      return;
    }
    if (myHasActiveStory && myActiveStories.length > 0) {
      openStoryViewer(myActiveStories[0]);
    } else {
      openStoryCreator();
    }
  }, [currentUser, myHasActiveStory, myActiveStories, openStoryViewer, openStoryCreator]);

  if (!currentUser && groupedFollowedStories.length === 0) return null;

  return (
    <div className="w-full overflow-x-auto no-scrollbar py-2 px-1 border-b border-zinc-900/80 mb-2 select-none">
      <div className="flex items-center gap-4 min-w-max px-2">
        {/* 1. Your Story Slot ("قصتك" / "إضافة قصة") - Always at the beginning */}
        <div className="flex flex-col items-center gap-1.5 group">
          <div className="relative">
            <UserAvatar
              userId={currentUser?.id || 'guest'}
              name={currentUser?.username || 'زائر'}
              avatarUrl={currentUser ? getAvatarUrl(currentUser) : ''}
              size="lg"
              level={currentUser?.level || 1}
              hideLevelBadge={true}
              hasStory={myHasActiveStory}
              onClick={handleMyStoryClick}
            />
            {/* Plus (+) Badge for Your Story (always visible & clickable to append additional stories) */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openStoryCreator();
              }}
              className="absolute bottom-0 end-0 w-[22px] h-[22px] rounded-full bg-gradient-to-tr from-[#7C3AED] to-[#E879F9] border-2 border-black text-white text-xs font-bold flex items-center justify-center shadow-[0_2px_10px_rgba(168,85,247,0.5)] z-20 cursor-pointer hover:scale-110 active:scale-95 transition-transform duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]"
              title="إضافة قصة جديدة"
              aria-label="إضافة قصة جديدة"
            >
              +
            </button>
          </div>
          <span className="text-xs text-zinc-300 font-normal truncate max-w-[74px] text-center group-hover:text-white transition-colors duration-150">
            {currentUser ? 'قصتك' : 'إضافة قصة'}
          </span>
          {myActiveStories.some((s: any) => isPendingReviewItem(s)) && (
            <PendingReviewBadge compact />
          )}
        </div>

        {/* 2. Followed Users' Stories ONLY */}
        {groupedFollowedStories.map((group) => (
          <StoryAvatarItem
            key={group.userId}
            group={group}
            isMuted={isStoryUserMuted(group.userId)}
            onOpenStory={openStoryViewer}
            onLongPressStory={setActionTarget}
          />
        ))}
      </div>

      <StoryAvatarActionSheet
        target={actionTarget}
        isMuted={isStoryUserMuted(actionTarget?.userId)}
        onClose={() => setActionTarget(null)}
        registerBackHandler={registerBackHandler}
        onVisitProfile={(target) => {
          setActionTarget(null);
          openUserProfile(target.userId);
        }}
        onToggleMute={(target) => {
          const nowMuted = toggleMuteStoryUser(target.userId);
          const label = target.displayName || target.username || 'المستخدم';
          showToast(
            nowMuted ? `تم كتم قصص ${label}` : `تم إلغاء كتم قصص ${label}`,
            undefined,
            nowMuted ? 'info' : 'success'
          );
          setActionTarget(null);
        }}
      />
    </div>
  );
};

export const StoriesBar = React.memo(StoriesBarComponent);

