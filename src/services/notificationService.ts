import { supabase, isValidUuid } from '../lib/supabase';
import { getCachedProfile, setCachedProfile } from '../lib/profileCache';

export interface AppNotification {
  id: string;
  user_id: string;
  sender_id: string;
  sender_username: string;
  sender_avatar?: string;
  type: 'like' | 'comment' | 'follow' | 'message' | 'story' | 'safety_warning';
  title: string;
  content?: string;
  target_id?: string;
  reel_id?: string;
  story_id?: string;
  media_url?: string;
  reelData?: {
    id?: string;
    video_url?: string;
    thumbnail_url?: string;
  } | null;
  is_read: boolean;
  created_at: string;
}

const getNotificationTitle = (rawType: string, existingTitle?: string): string => {
  const t = String(rawType || '').toLowerCase();
  if (t === 'safety_warning' || t.includes('safety')) return 'تنبيه أمان';
  if (t.includes('story')) return 'نشر قصة جديدة ✨';
  if (t.includes('like')) return 'أعجب بمقطعك';
  if (t.includes('comment')) return 'علق على مقطعك';
  if (t === 'follow') return 'بدأ بمتابعتك';
  if (t === 'message') return 'أرسل لك رسالة جديدة';
  if (existingTitle && existingTitle !== 'إشعار جديد' && existingTitle !== 'إشعار جديد ✦') {
    return existingTitle;
  }
  return existingTitle || 'تفاعل معك في إيفا';
};

const normalizeType = (rawType: string): 'like' | 'comment' | 'follow' | 'message' | 'story' | 'safety_warning' => {
  const t = String(rawType || '').toLowerCase();
  if (t === 'safety_warning' || t.includes('safety')) return 'safety_warning';
  if (t.includes('story')) return 'story';
  if (t.includes('like')) return 'like';
  if (t.includes('comment')) return 'comment';
  if (t === 'follow') return 'follow';
  if (t === 'message') return 'message';
  return 'like';
};

/**
 * Lightweight, non-blocking helper that sends a 'story' notification STRICTLY
 * to users who follow `authorId` (never non-followers, never the author).
 * Uses a single batch `.insert(...)` into `eva_notifications` with automatic
 * schema-compatible fallback so it never throws or blocks story publishing.
 */
export const notifyFollowersOfNewStory = async (
  authorId: string,
  storyId?: string | null,
  storyMediaUrl?: string | null
): Promise<void> => {
  const cleanAuthorId = String(authorId || '').trim();
  if (!cleanAuthorId || !supabase) return;

  const cleanStoryId = String(storyId || '').trim();
  const cleanMediaUrl = String(storyMediaUrl || '').trim();

  try {
    // Query existing follows tables using the exact follower_id / following_id columns
    const [evaFollowsRes, stdFollowsRes] = await Promise.allSettled([
      supabase
        .from('eva_follows')
        .select('follower_id')
        .eq('following_id', cleanAuthorId),
      supabase
        .from('follows')
        .select('follower_id')
        .eq('following_id', cleanAuthorId),
    ]);

    const followerIds = new Set<string>();
    const collect = (res: PromiseSettledResult<any>) => {
      if (res.status === 'fulfilled' && Array.isArray(res.value?.data)) {
        for (const row of res.value.data) {
          const fid = String(row?.follower_id || '').trim();
          if (
            fid &&
            fid !== cleanAuthorId &&
            fid !== 'undefined' &&
            fid !== 'null'
          ) {
            followerIds.add(fid);
          }
        }
      }
    };

    collect(evaFollowsRes);
    collect(stdFollowsRes);

    if (followerIds.size === 0) return;

    const recipientList = Array.from(followerIds);
    const isColumnError = (err: any) => {
      if (!err) return false;
      const code = String(err.code || '');
      const msg = String(err.message || '').toLowerCase();
      return code === 'PGRST204' || code === '42703' || msg.includes('column');
    };

    // 1. Primary batch insert with story_id + media_url when supported
    const richRows = recipientList.map((followerId) => {
      const row: Record<string, any> = {
        recipient_id: followerId,
        actor_id: cleanAuthorId,
        type: 'story',
        is_read: false,
      };
      if (cleanStoryId) row.story_id = cleanStoryId;
      if (cleanMediaUrl && !cleanMediaUrl.startsWith('blob:')) row.media_url = cleanMediaUrl;
      return row;
    });

    const firstAttempt = await supabase.from('eva_notifications').insert(richRows);
    if (!firstAttempt.error) return;

    // 2. Fallback if story_id / media_url columns do not exist: try target_id + content
    if (isColumnError(firstAttempt.error)) {
      const compatRows = recipientList.map((followerId) => {
        const row: Record<string, any> = {
          recipient_id: followerId,
          actor_id: cleanAuthorId,
          type: 'story',
          is_read: false,
        };
        if (cleanStoryId) row.target_id = cleanStoryId;
        if (cleanMediaUrl && !cleanMediaUrl.startsWith('blob:')) row.content = cleanMediaUrl;
        return row;
      });

      const secondAttempt = await supabase.from('eva_notifications').insert(compatRows);
      if (!secondAttempt.error) return;

      // 3. Minimal schema fallback matching exact like/comment/follow core columns
      if (isColumnError(secondAttempt.error)) {
        const minimalRows = recipientList.map((followerId) => ({
          recipient_id: followerId,
          actor_id: cleanAuthorId,
          type: 'story',
          is_read: false,
        }));
        const thirdAttempt = await supabase.from('eva_notifications').insert(minimalRows);
        if (thirdAttempt.error) {
          console.warn('Story follower notification minimal insert error:', thirdAttempt.error.message);
        }
      } else {
        console.warn('Story follower notification compat insert error:', secondAttempt.error.message);
      }
    } else {
      console.warn('Story follower notification insert error:', firstAttempt.error.message);
    }
  } catch (err: any) {
    console.warn('notifyFollowersOfNewStory failed non-blocking:', err?.message || err);
  }
};

// Global dispatcher: sends a notification to recipient only if they are not the actor
export const sendNotification = async ({
  recipientId,
  sender,
  type,
  content = '',
  targetId = ''
}: {
  recipientId?: string;
  sender: { id: string; username: string; avatarUrl?: string; avatar?: string };
  type: 'like' | 'comment' | 'follow' | 'message';
  content?: string;
  targetId?: string;
}) => {
  if (!recipientId || !sender?.id || recipientId === sender.id || !supabase) return;

  const title = getNotificationTitle(type);

  const newNotif: AppNotification = {
    id: crypto.randomUUID(),
    user_id: recipientId,
    sender_id: sender.id,
    sender_username: sender.username || 'عضو EVA',
    sender_avatar: sender.avatarUrl || (sender as any).avatar || '',
    type,
    title,
    content: content || targetId || '',
    target_id: targetId || '',
    is_read: false,
    created_at: new Date().toISOString()
  };

  if (!isValidUuid(recipientId) || !isValidUuid(sender?.id)) {
    return;
  }

  try {
    const payload: Record<string, any> = {
      recipient_id: recipientId,
      actor_id: sender.id,
      type: newNotif.type,
      is_read: false,
    };
    if (newNotif.type !== 'follow' && targetId && isValidUuid(targetId)) {
      payload.reel_id = targetId;
    }

    const { error: notifError } = await supabase
      .from('eva_notifications')
      .insert(payload);

    if (notifError) {
      console.error('Notification Insert Failed:', notifError.message);
    }
  } catch (err: any) {
    console.error('Notification dispatch error:', err?.message || err);
  }
};

// 1. Optimized Fetch & 2. Safe Two-Step User Profile Join
export const fetchUserNotifications = async (userId: string): Promise<AppNotification[]> => {
  if (!isValidUuid(userId) || !supabase) return [];
  try {
    // Step 1: Fetch latest 30 notifications filtered by recipient_id, newest first
    const { data: evaData, error: evaErr } = await supabase
      .from('eva_notifications')
      .select('*')
      .eq('recipient_id', userId)
      .order('created_at', { ascending: false })
      .limit(30);

    if (evaErr) {
      console.warn('Notification Fetch Warning:', evaErr.message);
      return [];
    }

    if (!evaData || !Array.isArray(evaData)) {
      return [];
    }

    // Step 2: Extract unique actor_id values and resolve via TTL profileCache first
    const actorIds = Array.from(
      new Set(
        evaData
          .map((n: any) => String(n.actor_id || n.sender_id || '').trim())
          .filter((id: string) => Boolean(id) && id !== 'undefined' && id !== 'null')
      )
    );

    const userMap: Record<string, { username: string; avatar: string }> = {};
    const uncachedActorIds: string[] = [];

    for (const id of actorIds) {
      const cached = getCachedProfile(id);
      if (cached) {
        userMap[id] = {
          username: cached.username || 'عضو вιѕнσ',
          avatar: cached.avatar_url || cached.avatar || '',
        };
      } else {
        uncachedActorIds.push(id);
      }
    }

    if (uncachedActorIds.length > 0) {
      const { data: usersData, error: usersErr } = await supabase
        .from('eva_users')
        .select('id, username, handle, avatar, avatar_url, level, xp, role, is_banned, status')
        .in('id', uncachedActorIds);

      if (usersErr) {
        console.error('Notification Actor Profiles Fetch Error:', usersErr.message);
      }

      if (usersData && Array.isArray(usersData)) {
        usersData.forEach((u: any) => {
          if (u && u.id) {
            const uid = String(u.id);
            const username = u.username || u.name || u.handle || 'عضو вιѕнσ';
            const avatar = u.avatar || u.avatar_url || '';
            userMap[uid] = { username, avatar };
            setCachedProfile({
              id: uid,
              username,
              handle: u.handle,
              avatar,
              avatar_url: avatar,
              level: u.level,
              points: u.xp,
              xp: u.xp,
              role: u.role,
              is_banned: u.is_banned,
              status: u.status,
            });
          }
        });
      }
    }

    // Step 2b: Extract unique reel_id values for like/comment notifications and fetch from eva_reels
    const reelIds = Array.from(
      new Set(
        evaData
          .map((n: any) => String(n.reel_id || n.target_id || n.post_id || '').trim())
          .filter((id: string) => Boolean(id) && id !== 'undefined' && id !== 'null')
      )
    );

    const reelMap: Record<string, { id: string; video_url: string; thumbnail_url: string }> = {};
    if (reelIds.length > 0) {
      const { data: reelsData } = await supabase
        .from('eva_reels')
        .select('*')
        .in('id', reelIds);

      if (reelsData && Array.isArray(reelsData)) {
        reelsData.forEach((r: any) => {
          if (r && r.id) {
            const videoUrl = r.video_url || r.videoUrl || r.media_url || '';
            const thumbUrl =
              r.thumbnail_url ||
              r.thumbnailUrl ||
              r.poster_url ||
              (videoUrl.includes('cloudinary.com')
                ? videoUrl.replace(/\.(mp4|mov|webm|mkv)(\?.*)?$/i, '.jpg')
                : '');
            reelMap[String(r.id)] = {
              id: String(r.id),
              video_url: videoUrl,
              thumbnail_url: thumbUrl
            };
          }
        });
      }
    }

    return evaData.map((n: any) => {
      const actorId = String(n.actor_id || n.sender_id || '');
      const actorProfile = userMap[actorId];
      const rawType = n.type || n.action_type || 'like';
      const normalizedType = normalizeType(rawType);
      const reelId = String(n.reel_id || n.post_id || n.target_id || '').trim();
      const reelData =
        (normalizedType === 'like' || normalizedType === 'comment') && reelId
          ? reelMap[reelId] || null
          : null;

      return {
        id: String(n.id),
        user_id: String(n.recipient_id || userId),
        sender_id: actorId,
        sender_username:
          actorProfile?.username || n.actor_username || n.actor_name || 'عضو EVA',
        sender_avatar: actorProfile?.avatar || n.actor_avatar || '',
        type: normalizedType,
        title: getNotificationTitle(rawType, n.title),
        content: n.content || n.message || '',
        target_id: reelId,
        reel_id: reelId,
        reelData,
        is_read: Boolean(n.is_read),
        created_at: n.created_at || new Date().toISOString()
      };
    });
  } catch (e: any) {
    console.error('Error fetching notifications:', e?.message || e);
    return [];
  }
};

// Mark single notification as read
export const markNotificationAsRead = async (notificationId: string) => {
  if (!isValidUuid(notificationId) || !supabase) return;
  try {
    await supabase
      .from('eva_notifications')
      .update({ is_read: true })
      .eq('id', notificationId);
  } catch {}
};

// 4. Mark all unread notifications as read for current user
export const markAllNotificationsAsRead = async (userId: string) => {
  if (!isValidUuid(userId) || !supabase) return;
  try {
    await supabase
      .from('eva_notifications')
      .update({ is_read: true })
      .eq('recipient_id', userId)
      .eq('is_read', false);
  } catch {}
};

// Delete notification
export const deleteNotification = async (notificationId: string) => {
  if (!isValidUuid(notificationId) || !supabase) return;
  try {
    await supabase.from('eva_notifications').delete().eq('id', notificationId);
  } catch {}
};

// Shared Realtime channel state for 'eva_notifications' so multiple UI subscribers coexist safely
let activeChannelUserId: string | null = null;
let activeRealtimeChannel: any = null;
const notificationListeners = new Set<(notif: AppNotification) => void>();

// 3. Real-time Push (No Polling) using supabase.channel('eva_notifications')
export const subscribeToUserNotifications = (
  userId: string,
  onNotification: (notif: AppNotification) => void
) => {
  if (!supabase || !userId) return () => {};

  notificationListeners.add(onNotification);

  if (!activeRealtimeChannel || activeChannelUserId !== userId) {
    if (activeRealtimeChannel) {
      try {
        supabase.removeChannel(activeRealtimeChannel);
      } catch {}
    }

    activeChannelUserId = userId;
    try {
      activeRealtimeChannel = supabase
        .channel(`eva_notifications_${userId}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'eva_notifications',
            filter: `recipient_id=eq.${userId}`,
          },
          async (payload) => {
            if (!payload.new) return;
            const n = payload.new as any;
            if (String(n.recipient_id || '') !== String(userId)) return;

            const actorId = String(n.actor_id || n.sender_id || '');
            let senderUsername = n.actor_username || n.actor_name || 'عضو вιѕнσ';
            let senderAvatar = n.actor_avatar || '';

            if (actorId && actorId !== 'undefined' && actorId !== 'null') {
              const cachedActor = getCachedProfile(actorId);
              if (cachedActor) {
                senderUsername = cachedActor.username || senderUsername;
                senderAvatar = cachedActor.avatar_url || cachedActor.avatar || senderAvatar;
              } else {
                try {
                  const { data: actorUser } = await supabase
                    .from('eva_users')
                    .select('id, username, handle, avatar, avatar_url, level, xp')
                    .eq('id', actorId)
                    .maybeSingle();

                  if (actorUser) {
                    senderUsername =
                      actorUser.username || actorUser.handle || senderUsername;
                    senderAvatar = actorUser.avatar || actorUser.avatar_url || senderAvatar;
                    setCachedProfile({
                      id: actorId,
                      username: senderUsername,
                      handle: actorUser.handle,
                      avatar: senderAvatar,
                      avatar_url: senderAvatar,
                      level: actorUser.level,
                      points: actorUser.xp,
                      xp: actorUser.xp,
                    });
                  }
                } catch {}
              }
            }

            const rawType = n.type || n.action_type || 'like';
            const normalizedType = normalizeType(rawType);
            const storyId = String(n.story_id || (normalizedType === 'story' ? n.target_id || '' : '')).trim();
            const reelId =
              normalizedType === 'story'
                ? ''
                : String(n.reel_id || n.post_id || n.target_id || '').trim();
            let storyMediaUrl =
              normalizedType === 'story'
                ? String(
                    n.media_url ||
                      (typeof n.content === 'string' && /^https?:\/\//i.test(n.content.trim())
                        ? n.content.trim()
                        : '')
                  ).trim()
                : '';
            let reelData: { id: string; video_url: string; thumbnail_url: string } | null = null;

            if (normalizedType === 'story' && !storyMediaUrl && actorId) {
              try {
                const { data: latestStory } = await supabase
                  .from('stories')
                  .select('id, media_url, media_type')
                  .eq('user_id', actorId)
                  .order('created_at', { ascending: false })
                  .limit(1)
                  .maybeSingle();
                if (latestStory?.media_url) {
                  const isVid = Boolean(
                    latestStory.media_type === 'video' ||
                      /\.(mp4|mov|webm|mkv|m4v)(\?.*)?$/i.test(latestStory.media_url)
                  );
                  storyMediaUrl =
                    isVid && latestStory.media_url.includes('cloudinary.com')
                      ? latestStory.media_url.replace(/\.(mp4|mov|webm|mkv|m4v)(\?.*)?$/i, '.jpg')
                      : !isVid
                      ? latestStory.media_url
                      : '';
                }
              } catch {}
            }

            if (
              (normalizedType === 'like' || normalizedType === 'comment') &&
              reelId &&
              reelId !== 'undefined' &&
              reelId !== 'null'
            ) {
              try {
                const { data: reelRow } = await supabase
                  .from('eva_reels')
                  .select('*')
                  .eq('id', reelId)
                  .maybeSingle();

                if (reelRow) {
                  const videoUrl = reelRow.video_url || reelRow.videoUrl || reelRow.media_url || '';
                  const thumbUrl =
                    reelRow.thumbnail_url ||
                    reelRow.thumbnailUrl ||
                    reelRow.poster_url ||
                    (videoUrl.includes('cloudinary.com')
                      ? videoUrl.replace(/\.(mp4|mov|webm|mkv)(\?.*)?$/i, '.jpg')
                      : '');
                  reelData = {
                    id: String(reelRow.id),
                    video_url: videoUrl,
                    thumbnail_url: thumbUrl
                  };
                }
              } catch {}
            }

            const enrichedNotif: AppNotification = {
              id: String(n.id),
              user_id: String(n.recipient_id || userId),
              sender_id: actorId,
              sender_username: senderUsername,
              sender_avatar: senderAvatar,
              type: normalizedType,
              title: getNotificationTitle(rawType, n.title),
              content: n.content || n.message || '',
              target_id: normalizedType === 'story' ? storyId : reelId,
              reel_id: reelId,
              story_id: storyId || undefined,
              media_url: storyMediaUrl || undefined,
              reelData,
              is_read: Boolean(n.is_read),
              created_at: n.created_at || new Date().toISOString()
            };

            notificationListeners.forEach((listener) => {
              try {
                listener(enrichedNotif);
              } catch (err) {
                console.warn('Notification listener callback error:', err);
              }
            });
          }
        )
        .subscribe();
    } catch (err) {
      console.warn('Realtime subscription error for notifications:', err);
    }
  }

  return () => {
    notificationListeners.delete(onNotification);
    if (notificationListeners.size === 0 && activeRealtimeChannel) {
      try {
        supabase.removeChannel(activeRealtimeChannel);
      } catch {}
      activeRealtimeChannel = null;
      activeChannelUserId = null;
    }
  };
};
