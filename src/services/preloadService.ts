import { supabase } from '../lib/supabase';
import { getOptimizedMediaUrl, isSafeExternalUrl } from './cloudinaryService';
import { shouldSkipNetworkRequest } from '../lib/supabaseResilience';

export interface PostMetadata {
  postId: string;
  likesCount: number;
  isLiked: boolean;
  commentsCount: number;
  authorAvatar?: string;
  authorUsername?: string;
  mediaUrl?: string;
  fetchedAt: number;
}

// In-memory cache for ultra-fast instant lookups with zero network delay
export const postMetadataCache = new Map<string, PostMetadata>();
const inFlightPrefetches = new Set<string>();

export function getCachedPostMetadata(postId: string | number | undefined): PostMetadata | undefined {
  if (!postId) return undefined;
  return postMetadataCache.get(String(postId));
}

export function setCachedPostMetadata(postId: string | number, partial: Partial<PostMetadata>): PostMetadata {
  const key = String(postId);
  const existing = postMetadataCache.get(key);
  const updated: PostMetadata = {
    postId: key,
    likesCount: partial.likesCount ?? existing?.likesCount ?? 0,
    isLiked: partial.isLiked ?? existing?.isLiked ?? false,
    commentsCount: partial.commentsCount ?? existing?.commentsCount ?? 0,
    authorAvatar: partial.authorAvatar ?? existing?.authorAvatar,
    authorUsername: partial.authorUsername ?? existing?.authorUsername,
    mediaUrl: partial.mediaUrl ?? existing?.mediaUrl,
    fetchedAt: Date.now(),
  };
  postMetadataCache.set(key, updated);
  return updated;
}

class PreloadEngine {
  private preloadedUrls: Set<string> = new Set();
  public cachedReels: any[] = [];
  public cachedPosts: any[] = [];

  // Start silent pre-warming as soon as the app launches (App-Level Pre-fetching)
  public async prewarmAppContent() {
    try {
      if (!supabase || shouldSkipNetworkRequest('preload')) return;

      // Extract current user ID strictly from active Supabase session if available
      let currentUserId: string | null = null;
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        if (sessionData?.session?.user?.id) {
          currentUserId = String(sessionData.session.user.id);
        }
      } catch {}

      const fetchPromises: Promise<any>[] = [
        Promise.resolve(supabase.from('reels').select('*').order('created_at', { ascending: false }).limit(6)),
        Promise.resolve(supabase.from('posts').select('*').order('created_at', { ascending: false }).limit(15)),
        Promise.resolve(supabase.from('stories').select('*').order('created_at', { ascending: false }).limit(30)),
        Promise.resolve(supabase.from('eva_users').select('*').order('created_at', { ascending: false }).limit(25)),
      ];

      // If user is logged in, also pre-warm their conversations/chats
      if (currentUserId) {
        fetchPromises.push(
          Promise.resolve(
            supabase
              .from('messages')
              .select('*')
              .or(`sender_id.eq.${currentUserId},receiver_id.eq.${currentUserId}`)
              .order('created_at', { ascending: false })
              .limit(50)
          )
        );
      }

      const results = await Promise.allSettled(fetchPromises);

      const reelsRes = results[0]?.status === 'fulfilled' ? results[0].value : null;
      const postsRes = results[1]?.status === 'fulfilled' ? results[1].value : null;
      const storiesRes = results[2]?.status === 'fulfilled' ? results[2].value : null;
      const usersRes = results[3]?.status === 'fulfilled' ? results[3].value : null;
      const msgsRes = results[4]?.status === 'fulfilled' ? results[4].value : null;

      // 1. Prewarm Reels
      if (reelsRes?.data && reelsRes.data.length > 0) {
        this.cachedReels = reelsRes.data.filter((r: any) => isSafeExternalUrl(r.video_url));
        if (this.cachedReels[0]?.video_url) this.prebufferVideo(this.cachedReels[0].video_url);
        if (this.cachedReels[1]?.video_url) this.prebufferVideo(this.cachedReels[1].video_url);
      }

      // 2. Prewarm Posts & Cache in Session/Local Storage
      if (postsRes?.data && postsRes.data.length > 0) {
        this.cachedPosts = postsRes.data.filter((p: any) => isSafeExternalUrl(p.media_url));
        try {
          sessionStorage.setItem('eva_session_posts', JSON.stringify(postsRes.data.slice(0, 40)));
          localStorage.setItem('eva_persisted_posts', JSON.stringify(postsRes.data.slice(0, 40)));
        } catch {}

        // Pre-cache the first 4 post images
        this.cachedPosts.slice(0, 4).forEach((post) => {
          if (post.media_url && isSafeExternalUrl(post.media_url)) {
            const img = new Image();
            img.src = getOptimizedMediaUrl(post.media_url, 'image');
          }
        });
      }

      // 3. Prewarm Stories & Cache in Session/Local Storage
      if (storiesRes?.data && storiesRes.data.length > 0) {
        const unexpiredStories = storiesRes.data.filter((s: any) => {
          const createdAt = new Date(s.created_at || s.createdAt || 0).getTime();
          return Date.now() - createdAt < 24 * 60 * 60 * 1000;
        });
        if (unexpiredStories.length > 0) {
          try {
            sessionStorage.setItem('eva_session_stories', JSON.stringify(unexpiredStories));
            localStorage.setItem('eva_stories_cache', JSON.stringify(unexpiredStories));
          } catch {}

          // Preload first 3 story media items
          unexpiredStories.slice(0, 3).forEach((story: any) => {
            const url = story.media_url || story.mediaUrl;
            if (url && isSafeExternalUrl(url)) {
              if (story.is_video || (story.media_type === 'video')) {
                this.prebufferVideo(url);
              } else {
                const img = new Image();
                img.src = getOptimizedMediaUrl(url, 'image');
              }
            }
          });
        }
      }

      // 4. Prewarm Users & Profiles Map
      if (usersRes?.data && usersRes.data.length > 0) {
        try {
          const profilesMap: Record<string, any> = {};
          usersRes.data.forEach((u: any) => {
            if (u?.id) profilesMap[String(u.id)] = u;
          });
          sessionStorage.setItem('eva_session_profiles_map', JSON.stringify(profilesMap));
          localStorage.setItem('eva_cached_users', JSON.stringify(usersRes.data));
        } catch {}
      }

      // 5. Prewarm Messages Cache strictly for verified authenticated user
      if (!currentUserId) {
        try {
          localStorage.removeItem('eva_chat_cache');
        } catch {}
      } else if (msgsRes?.data && msgsRes.data.length > 0) {
        try {
          localStorage.setItem('eva_chat_cache', JSON.stringify(msgsRes.data.slice(-150)));
        } catch {}
      }
    } catch (e) {
      console.warn('Preload silent failure:', e);
    }
  }

  // Pre-buffers video chunks silently into browser cache
  public prebufferVideo(url?: string) {
    if (!url || !isSafeExternalUrl(url) || this.preloadedUrls.has(url)) return;
    this.preloadedUrls.add(url);

    const optimizedUrl = getOptimizedMediaUrl(url, 'video');

    // Create a hidden detached video element to fetch initial seconds
    const hiddenVideo = document.createElement('video');
    hiddenVideo.src = optimizedUrl;
    hiddenVideo.preload = 'auto';
    hiddenVideo.muted = true;
    hiddenVideo.load();
  }
}

export const preloadEngine = new PreloadEngine();

/**
 * Pre-fetches metadata (likes count, user like status, comments count) and media
 * for posts that are approaching the viewport, eliminating perceived layout shifts & latency.
 */
export async function prefetchPostMetadata(
  post: any,
  currentUserId?: string
): Promise<PostMetadata | null> {
  if (!post?.id) return null;
  const postId = String(post.id);

  // If already fetched within 45s or currently in flight, skip duplicate network requests
  const existing = postMetadataCache.get(postId);
  if (existing && Date.now() - existing.fetchedAt < 45000) {
    return existing;
  }
  if (inFlightPrefetches.has(postId)) {
    return existing || null;
  }

  inFlightPrefetches.add(postId);

  try {
    // 1. Pre-warm media and avatar in the background
    const mediaUrl = post.media_url || post.mediaUrl || post.image_url || post.imageUrl || post.video_url;
    const isVideo =
      post.media_type === 'video' ||
      post.type === 'video' ||
      (typeof mediaUrl === 'string' && (mediaUrl.endsWith('.mp4') || mediaUrl.includes('/video/')));

    if (mediaUrl && isSafeExternalUrl(mediaUrl)) {
      if (isVideo) {
        preloadEngine.prebufferVideo(mediaUrl);
      } else {
        const preImg = new Image();
        preImg.src = getOptimizedMediaUrl(mediaUrl, 'image');
      }
    }

    const avatarUrl =
      post.user?.avatar_url ||
      post.user?.avatar ||
      post.user_avatar ||
      post.author?.avatar_url ||
      post.author?.avatar;
    if (avatarUrl && isSafeExternalUrl(avatarUrl)) {
      const preAv = new Image();
      preAv.src = avatarUrl;
    }

    // 2. Fetch live likes and comments metadata concurrently from Supabase
    let likesCount = post.likes_count ?? post.likesCount ?? 0;
    let isLiked = Boolean(post.userHasLiked ?? post.user_has_liked ?? post.isLikedByMe);
    let commentsCount = post.comments_count ?? post.commentsCount ?? 0;

    if (supabase) {
      const promises: Promise<any>[] = [
        // Likes count
        Promise.resolve(
          supabase
            .from('eva_post_likes')
            .select('*', { count: 'exact', head: true })
            .eq('post_id', post.id)
        ),

        // Comments count
        Promise.resolve(
          supabase
            .from('eva_comments')
            .select('*', { count: 'exact', head: true })
            .eq('reel_id', post.id)
        ),
      ];

      if (currentUserId) {
        promises.push(
          Promise.resolve(
            supabase
              .from('eva_post_likes')
              .select('id')
              .match({ post_id: post.id, user_id: currentUserId })
              .maybeSingle()
          )
        );
      }

      const results = await Promise.allSettled(promises);

      const likesRes = results[0];
      if (likesRes.status === 'fulfilled' && !likesRes.value?.error && typeof likesRes.value?.count === 'number') {
        likesCount = likesRes.value.count;
      }

      const commentsRes = results[1];
      if (commentsRes.status === 'fulfilled' && !commentsRes.value?.error && typeof commentsRes.value?.count === 'number') {
        commentsCount = commentsRes.value.count;
      }

      if (currentUserId && results[2]) {
        const userLikeRes = results[2];
        if (userLikeRes.status === 'fulfilled' && !userLikeRes.value?.error) {
          isLiked = Boolean(userLikeRes.value?.data);
        }
      }
    }

    const metadata: PostMetadata = {
      postId,
      likesCount,
      isLiked,
      commentsCount,
      authorAvatar: avatarUrl,
      authorUsername: post.username || post.author?.username,
      mediaUrl,
      fetchedAt: Date.now(),
    };

    postMetadataCache.set(postId, metadata);

    // Notify mounted PostCard instances to update seamlessly
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('eva_post_metadata_prefetched', {
          detail: { postId, metadata },
        })
      );
    }

    return metadata;
  } catch (err) {
    console.warn('Post metadata prefetch warning:', err);
    return null;
  } finally {
    inFlightPrefetches.delete(postId);
  }
}
