import { useState, useEffect, useCallback } from 'react';
import { EvaReel, EvaUser } from '../types';
import { fetchAllReels, fetchUserReels, uploadAndCreateReel, subscribeToReelsRealtime } from '../services/reelsService';
import { getSupabaseClient, getStoredConfig, getStoredUserLikes, saveStoredUserLikes } from '../lib/supabase';

export function useReels(currentUser: EvaUser, users: EvaUser[] = []) {
  const [reels, setReels] = useState<EvaReel[]>([]);
  const [isLoadingReels, setIsLoadingReels] = useState<boolean>(true);

  // 1. Fetch All Reels directly from Supabase / reelsService
  const loadReels = useCallback(async (silent = false) => {
    if (!silent) setIsLoadingReels(true);
    try {
      const fetched = await fetchAllReels(users);
      // Map isLikedByMe based on currentUser
      const userReelLikes = getStoredUserLikes(currentUser.id, 'reels');
      const mapped = fetched.map((r) => ({
        ...r,
        isLikedByMe: userReelLikes.has(r.id),
      }));
      setReels(mapped);
    } catch (err) {
      console.warn('useReels loadReels error:', err);
    } finally {
      setIsLoadingReels(false);
    }
  }, [currentUser.id, users]);

  // Initial fetch
  useEffect(() => {
    void loadReels(false);
  }, [loadReels]);

  // 2. Realtime listener for incoming Reels
  useEffect(() => {
    const config = getStoredConfig();
    const client = getSupabaseClient(config);
    if (!client || config.mode !== 'live') return;

    const unsubscribe = subscribeToReelsRealtime(client, (newReel) => {
      setReels((prev) => {
        if (prev.some((r) => r.id === newReel.id)) return prev;
        return [newReel, ...prev];
      });
    });

    return () => {
      unsubscribe();
    };
  }, []);

  // 3. Create / Upload Reel Function
  const createReel = useCallback(
    async (
      videoFile: File | string,
      caption: string,
      musicTitle?: string
    ): Promise<boolean> => {
      try {
        const created = await uploadAndCreateReel(videoFile, caption, musicTitle, currentUser);
        if (created) {
          setReels((prev) => [created, ...prev]);
          return true;
        }
        return false;
      } catch (err) {
        console.error('useReels createReel error:', err);
        return false;
      }
    },
    [currentUser]
  );

  // 4. Toggle Like Reel (Isolated Per-User Likes)
  const toggleLikeReel = useCallback(
    async (reelId: string) => {
      const userReelLikes = getStoredUserLikes(currentUser.id, 'reels');
      let nextLiked = false;
      let nextLikesCount = 0;

      setReels((prev) =>
        prev.map((r) => {
          if (r.id === reelId) {
            nextLiked = !userReelLikes.has(reelId);
            if (nextLiked) {
              userReelLikes.add(reelId);
            } else {
              userReelLikes.delete(reelId);
            }
            nextLikesCount = Math.max(0, r.likesCount + (nextLiked ? 1 : -1));
            return {
              ...r,
              isLikedByMe: nextLiked,
              likesCount: nextLikesCount,
            };
          }
          return r;
        })
      );

      saveStoredUserLikes(currentUser.id, 'reels', userReelLikes);

      const config = getStoredConfig();
      const client = getSupabaseClient(config);
      if (client && config.mode === 'live') {
        void client.from('eva_reels').update({ likes_count: nextLikesCount }).eq('id', reelId);
        if (nextLiked) {
          void client.from('eva_reel_likes').insert([{ user_id: currentUser.id, reel_id: reelId }]).then((res) => {
            if (res.error && res.error.message.includes('schema cache')) {
              void client.from('reel_likes').insert([{ user_id: currentUser.id, reel_id: reelId }]);
            }
          });
        } else {
          void client.from('eva_reel_likes').delete().eq('user_id', currentUser.id).eq('reel_id', reelId).then((res) => {
            if (res.error && res.error.message.includes('schema cache')) {
              void client.from('reel_likes').delete().eq('user_id', currentUser.id).eq('reel_id', reelId);
            }
          });
        }
      }
    },
    [currentUser.id]
  );

  // 5. Add Reel Comment
  const addReelComment = useCallback(
    async (reelId: string, content: string) => {
      if (!content.trim()) return;
      const newComment = {
        id: `rcom-${Date.now()}`,
        reelId,
        authorId: currentUser.id,
        author: currentUser,
        content: content.trim(),
        createdAt: new Date().toISOString(),
      };

      setReels((prev) =>
        prev.map((r) => {
          if (r.id === reelId) {
            return {
              ...r,
              commentsCount: r.commentsCount + 1,
              comments: [newComment, ...(r.comments || [])],
            };
          }
          return r;
        })
      );
    },
    [currentUser]
  );

  return {
    reels,
    isLoadingReels,
    refreshReels: loadReels,
    fetchUserReels: (userId: string) => fetchUserReels(userId, users),
    createReel,
    toggleLikeReel,
    addReelComment,
  };
}
