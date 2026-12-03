import React, { useState, useEffect, useMemo } from 'react';
import { X, Search, Loader2, UserMinus } from 'lucide-react';
import { supabase, getSupabaseClient } from '../lib/supabase';
import { useEva } from '../context/EvaContext';
import { Avatar } from './common/Avatar';

export interface FollowListModalProps {
  isOpen?: boolean;
  onClose?: () => void;
  profileUser?: any;
  initialTab?: 'followers' | 'following';
  currentUser?: any;
}

export const FollowListModal: React.FC<FollowListModalProps> = ({
  isOpen,
  onClose,
  profileUser: propProfileUser,
  initialTab: propInitialTab,
  currentUser: propCurrentUser
}) => {
  const {
    isFollowsListOpen,
    setIsFollowsListOpen,
    followsListConfig,
    currentUser: contextCurrentUser,
    toggleFollowUser,
    openUserProfile,
    supabaseConfig,
    users = []
  } = useEva();

  const showModal = isOpen !== undefined ? isOpen : isFollowsListOpen;
  const handleClose = onClose || (() => setIsFollowsListOpen(false));
  const currentUser = propCurrentUser || contextCurrentUser;

  const profileUser = useMemo(() => {
    if (propProfileUser) return propProfileUser;
    if (followsListConfig?.userId) {
      return {
        id: followsListConfig.userId,
        username: followsListConfig.username || followsListConfig.userId,
        followers_count: 0,
        following_count: 0
      };
    }
    return currentUser;
  }, [propProfileUser, followsListConfig?.userId, followsListConfig?.username, currentUser]);

  const initialTab = propInitialTab || followsListConfig?.initialTab || 'following';

  const [activeTab, setActiveTab] = useState<'followers' | 'following'>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [usersList, setUsersList] = useState<any[]>([]);
  const [followersCount, setFollowersCount] = useState<number>(0);
  const [followingCount, setFollowingCount] = useState<number>(0);

  // Strict ownership check
  const isMyProfile = Boolean(
    currentUser && profileUser &&
    (currentUser.id === profileUser.id || currentUser.username === profileUser.username)
  );

  const targetId = profileUser?.id || '';

  // Track who the current visitor is following for visitor action buttons
  const [myFollowingIds, setMyFollowingIds] = useState<Set<string>>(() => {
    if (!currentUser?.id) return new Set();
    try {
      const cacheKey = `eva_following_${currentUser.id}`;
      const cached: string[] = JSON.parse(localStorage.getItem(cacheKey) || '[]');
      return new Set(cached.map(String));
    } catch {
      return new Set();
    }
  });

  useEffect(() => {
    if (propInitialTab) {
      setActiveTab(propInitialTab);
    } else if (followsListConfig?.initialTab) {
      setActiveTab(followsListConfig.initialTab);
    }
  }, [propInitialTab, followsListConfig?.initialTab, showModal]);

  // Sync visitor's following set
  useEffect(() => {
    const client = getSupabaseClient(supabaseConfig) || getSupabaseClient() || supabase;
    if (!currentUser?.id || !client || !showModal) return;
    const fetchMyFollowing = async () => {
      try {
        const { data } = await client
          .from('eva_follows')
          .select('following_id')
          .eq('follower_id', currentUser.id);
        if (data) {
          const ids = new Set(data.map((r: any) => String(r.following_id)));
          setMyFollowingIds(ids);
          localStorage.setItem(`eva_following_${currentUser.id}`, JSON.stringify(Array.from(ids)));
        }
      } catch (e) {
        console.warn('Error fetching my following list in FollowListModal:', e);
      }
    };
    void fetchMyFollowing();
  }, [showModal, currentUser?.id, supabaseConfig]);

  // Two-step fetch for Followers & Following counts and user details
  useEffect(() => {
    if (!showModal) return;

    let isMounted = true;

    const loadFollowData = async () => {
      setLoading(true);
      setUsersList([]);

      try {
        const client = getSupabaseClient(supabaseConfig) || getSupabaseClient() || supabase;
        if (!client || !profileUser?.id) {
          if (isMounted) {
            setUsersList([]);
          }
          return;
        }

        // 1. Fetch strictly accepted Followers & Following (exclude pending requests)
        const fetchAcceptedIds = async (col: 'follower_id' | 'following_id', filterCol: 'following_id' | 'follower_id') => {
          try {
            const stdRes = await client
              .from('follows')
              .select(col)
              .eq(filterCol, profileUser.id)
              .eq('status', 'accepted');
            if (!stdRes.error && Array.isArray(stdRes.data)) {
              return stdRes.data.map((r: any) => String(r[col] || '')).filter(Boolean);
            }
          } catch {}

          const evaPlain = await client
            .from('eva_follows')
            .select(col)
            .eq(filterCol, profileUser.id);
          return (evaPlain.data?.map((r: any) => String(r[col] || '')) || []).filter(Boolean);
        };

        const [followerIds, followingIds] = await Promise.all([
          fetchAcceptedIds('follower_id', 'following_id'),
          fetchAcceptedIds('following_id', 'follower_id'),
        ]);

        if (isMounted) {
          setFollowersCount(followerIds.length);
          setFollowingCount(followingIds.length);
        }

        // 2 & 3. Select the IDs for the active tab (Followers vs Following)
        let ids: string[] = [];
        if (activeTab === 'followers') {
          // Step A & B for Followers:
          ids = followerIds;
        } else {
          // Step A & B for Following:
          ids = followingIds;
        }

        // Step C: If ids.length === 0, set the list to [] and stop loading
        if (ids.length === 0) {
          if (isMounted) {
            setUsersList([]);
          }
          return;
        }

        // Otherwise, fetch user details from eva_users
        const { data: fetchedUsers, error: usersErr } = await client
          .from('eva_users')
          .select('*')
          .in('id', ids);

        if (usersErr) {
          console.error('Error fetching users from eva_users:', usersErr);
        }

        const usersMap: Record<string, any> = {};
        if (fetchedUsers && Array.isArray(fetchedUsers)) {
          fetchedUsers.forEach((u: any) => {
            if (u && u.id) {
              usersMap[String(u.id)] = {
                ...u,
                id: u.id,
                username: u.username || u.name || u.handle || `عضو_${String(u.id).slice(0, 4)}`,
                full_name: u.full_name || u.name || 'عضو EVA',
                avatar_url: u.avatar_url || u.avatar || ''
              };
            }
          });
        }

        const resolvedUsers = ids.map((id) => {
          const strId = String(id);
          if (usersMap[strId]) {
            return usersMap[strId];
          }

          // Fallback to context users if present
          const contextFound = (users || []).find((u: any) => String(u.id) === strId || u.username === strId);
          if (contextFound) {
            return {
              id: contextFound.id,
              username: contextFound.username || (contextFound as any).name || `عضو_${strId.slice(0, 4)}`,
              full_name: (contextFound as any).full_name || (contextFound as any).name || 'عضو EVA',
              avatar_url: (contextFound as any).avatar_url || contextFound.avatar || ''
            };
          }

          return {
            id: strId,
            username: `عضو_${strId.slice(0, 4)}`,
            full_name: 'عضو EVA',
            avatar_url: ''
          };
        });

        if (isMounted) {
          setUsersList(resolvedUsers);
        }
      } catch (err) {
        console.error('Error loading follow list modal:', err);
        if (isMounted) {
          setUsersList([]);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    void loadFollowData();

    return () => {
      isMounted = false;
    };
  }, [showModal, activeTab, profileUser?.id, supabaseConfig]);

  if (!showModal) return null;

  // Owner action (unfollow or remove follower)
  const handleOwnerAction = async (u: any) => {
    if (!isMyProfile || !currentUser?.id) return;
    const client = getSupabaseClient(supabaseConfig) || getSupabaseClient() || supabase;

    if (activeTab === 'following') {
      // Unfollow
      setUsersList((prev) => prev.filter((item) => item.id !== u.id));
      setFollowingCount((prev) => Math.max(0, prev - 1));

      // Update myFollowingIds
      setMyFollowingIds((prev) => {
        const updated = new Set(prev);
        updated.delete(String(u.id));
        if (u.username) updated.delete(String(u.username));
        localStorage.setItem(`eva_following_${currentUser.id}`, JSON.stringify(Array.from(updated)));
        return updated;
      });

      if (toggleFollowUser) {
        await toggleFollowUser(u.id).catch(() => {});
      }
      if (client) {
        await client
          .from('eva_follows')
          .delete()
          .eq('follower_id', currentUser.id)
          .eq('following_id', u.id);
      }
    } else {
      // Remove follower ("إزالة")
      setUsersList((prev) => prev.filter((item) => item.id !== u.id));
      setFollowersCount((prev) => Math.max(0, prev - 1));

      if (client) {
        await client
          .from('eva_follows')
          .delete()
          .eq('follower_id', u.id)
          .eq('following_id', currentUser.id);
      }
    }
  };

  // Visitor action (follow / unfollow this user)
  const handleToggleVisitorFollow = async (u: any) => {
    if (!currentUser?.id || !u?.id) return;
    const targetUserId = String(u.id);
    const currentlyFollowing = myFollowingIds.has(targetUserId) || (u.username && myFollowingIds.has(String(u.username)));
    const nextState = !currentlyFollowing;

    // Optimistically update set
    setMyFollowingIds((prev) => {
      const updated = new Set(prev);
      if (nextState) {
        updated.add(targetUserId);
      } else {
        updated.delete(targetUserId);
        if (u.username) updated.delete(String(u.username));
      }
      localStorage.setItem(`eva_following_${currentUser.id}`, JSON.stringify(Array.from(updated)));
      return updated;
    });

    if (toggleFollowUser) {
      toggleFollowUser(targetUserId).catch(() => {});
    }

    try {
      const client = getSupabaseClient(supabaseConfig) || getSupabaseClient() || supabase;
      if (client) {
        if (nextState) {
          await client.from('eva_follows').insert({
            follower_id: currentUser.id,
            following_id: targetUserId
          });
        } else {
          await client
            .from('eva_follows')
            .delete()
            .eq('follower_id', currentUser.id)
            .eq('following_id', targetUserId);
        }
      }
    } catch (err) {
      console.warn('Error toggling follow in FollowListModal:', err);
    }
  };

  const filteredUsers = usersList.filter((u) =>
    (u.username || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
    (u.full_name || '').toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-white dark:bg-[#09090b] flex flex-col justify-start select-none font-sans sheet-transition"
      style={{ transform: 'translateZ(0)', willChange: 'transform' }}
    >
      {/* Header */}
      <div className="w-full px-4 pt-10 pb-3 flex items-center justify-between border-b border-zinc-200/80 dark:border-zinc-800/80 bg-white/95 dark:bg-zinc-950/80 backdrop-blur-md">
        <button type="button" onClick={handleClose} className="p-2 text-zinc-600 dark:text-zinc-300 hover:text-[#09090B] dark:hover:text-white active:scale-95 cursor-pointer">
          <X className="w-6 h-6"/>
        </button>
        <span className="text-base font-bold text-[#09090B] dark:text-white tracking-wide">{profileUser?.username || 'المستخدم'}</span>
        <div className="w-8" />
      </div>

      {/* Stable Tabs (Authoritative counts synchronized) */}
      <div className="w-full flex border-b border-zinc-200/80 dark:border-zinc-800 bg-[#F6F6F9]/60 dark:bg-zinc-950/40">
        <button
          type="button"
          onClick={() => setActiveTab('followers')}
          className={`flex-1 py-3.5 text-center text-sm font-bold relative transition-colors cursor-pointer ${
            activeTab === 'followers' ? 'text-[#09090B] dark:text-white' : 'text-zinc-500'
          }`}
        >
          {followersCount} المتابعون
          {activeTab === 'followers' && (
            <span className="absolute bottom-0 inset-x-8 h-0.5 bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] rounded-full" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('following')}
          className={`flex-1 py-3.5 text-center text-sm font-bold relative transition-colors cursor-pointer ${
            activeTab === 'following' ? 'text-[#09090B] dark:text-white' : 'text-zinc-500'
          }`}
        >
          {followingCount} يتابع
          {activeTab === 'following' && (
            <span className="absolute bottom-0 inset-x-8 h-0.5 bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] rounded-full" />
          )}
        </button>
      </div>

      {/* Search Input */}
      <div className="p-4">
        <div className="relative w-full">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-3.5"/>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="بحث..."
            className="w-full bg-[#F4F4F8] dark:bg-zinc-900/90 border border-zinc-200 dark:border-zinc-800 rounded-xl py-2.5 px-10 text-sm text-[#09090B] dark:text-white placeholder-zinc-500 focus:outline-none focus:border-purple-500 text-right"
            dir="rtl"
          />
        </div>
      </div>

      {/* Feed Area */}
      <div
        className="flex-1 overflow-y-auto px-4 pb-6 gpu-accelerated"
        style={{ transform: 'translateZ(0)', willChange: 'transform', WebkitOverflowScrolling: 'touch' }}
      >
        {loading ? (
          <div className="w-full py-20 flex flex-col items-center justify-center gap-3">
            <Loader2 className="w-8 h-8 text-purple-600 dark:text-purple-500 animate-spin"/>
            <span className="text-xs text-zinc-500 dark:text-zinc-400">جاري تحميل القائمة...</span>
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="w-full py-24 flex flex-col items-center justify-center gap-2 text-center text-zinc-500">
            <div className="w-12 h-12 rounded-full bg-[#F4F4F8] dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-zinc-400 dark:text-zinc-600 mb-1">
              <UserMinus className="w-6 h-6"/>
            </div>
            <span className="text-sm font-semibold text-[#09090B] dark:text-zinc-300">
              {activeTab === 'followers'
                ? (isMyProfile ? 'لا يوجد لديك متابعون حتى الآن' : 'لا يوجد متابعون لهذا الحساب حتى الآن')
                : (isMyProfile ? 'أنت لا تتابع أي شخص حتى الآن' : 'هذا الحساب لا يتابع أي شخص حتى الآن')}
            </span>
            <span className="text-xs text-zinc-500 dark:text-zinc-600">
              {activeTab === 'followers'
                ? (isMyProfile ? 'عندما يتابعك شخص ما، سيظهر هنا.' : 'عندما يتابعه شخص ما، سيظهر هنا.')
                : (isMyProfile ? 'الحسابات التي تتابعها ستظهر هنا.' : 'الحسابات التي يتابعها ستظهر هنا.')}
            </span>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {filteredUsers.map((u) => {
              const isCurrentUser = Boolean(
                currentUser && (currentUser.id === u.id || currentUser.username === u.username)
              );
              const isFollowingUser = Boolean(
                myFollowingIds.has(String(u.id)) || (u.username && myFollowingIds.has(String(u.username)))
              );

              return (
                <div
                  key={u.id}
                  className="flex items-center justify-between p-3 rounded-2xl bg-[#F6F6F9] dark:bg-zinc-900/50 border border-zinc-200/80 dark:border-zinc-800/60"
                >
                  <div 
                    className="flex items-center gap-3 cursor-pointer"
                    onClick={() => {
                      if (u && u.id && String(u.id) !== 'undefined' && String(u.id) !== 'null') {
                        openUserProfile?.(u.id);
                      }
                      handleClose();
                    }}
                  >
                    <Avatar
                      src={u.avatar_url}
                      alt={u.username}
                      size="md"
                    />
                    <div className="flex flex-col text-right">
                      <span className="text-sm font-bold text-[#09090B] dark:text-white">{u.username}</span>
                      <span className="text-xs text-zinc-500 dark:text-zinc-400">{u.full_name || 'عضو EVA'}</span>
                    </div>
                  </div>

                  {/* Action buttons: strictly guarded by profile ownership */}
                  {currentUser && !isCurrentUser && (
                    isMyProfile ? (
                      <button
                        type="button"
                        onClick={() => handleOwnerAction(u)}
                        className="px-4 py-1.5 rounded-xl text-xs font-semibold bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700/80 text-[#09090B] dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 transition-all active:scale-95 cursor-pointer shrink-0"
                      >
                        {activeTab === 'following' ? 'إلغاء المتابعة' : 'إزالة'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleToggleVisitorFollow(u)}
                        className={
                          isFollowingUser
                            ? 'px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700/80 text-[#09090B] dark:text-zinc-300 hover:border-zinc-300 dark:hover:text-white dark:hover:border-zinc-500 active:scale-95 transition-all cursor-pointer shrink-0'
                            : 'px-3.5 py-1.5 rounded-xl text-xs font-bold bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white shadow-[0_0_10px_rgba(192,38,211,0.35)] hover:opacity-95 active:scale-95 transition-all cursor-pointer shrink-0'
                        }
                      >
                        {isFollowingUser ? 'يتابع' : 'متابعة'}
                      </button>
                    )
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default FollowListModal;
