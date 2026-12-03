import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  Search,
  X,
  Play,
  Heart,
  Eye,
  Sparkles,
  Plus,
  Users,
  Compass,
  Image as ImageIcon,
} from 'lucide-react';
import { BishotIcon } from './BishotIcon';
import { useEva } from '../context/EvaContext';
import { getSupabaseClient } from '../lib/supabase';
import { EvaPost, EvaReel, EvaUser } from '../types';
import { LevelBadge } from './LevelBadge';
import {
  getMediaUrl,
  isPixabayOrExternalItem,
  getAvatarOrDefault,
  sanitizeAvatarUrl,
  normalizeUser,
} from '../lib/normalize';
import {
  optimizeCloudinaryVideoUrl,
  generateCloudinaryVideoPoster,
} from '../services/cloudinaryService';
import {
  filterAndRankUsers,
  getUserDisplayName,
  sanitizeSearchQuery,
} from '../lib/usernameUtils';

type ExploreChip = 'all' | 'trending' | 'reels' | 'posts' | 'people';

interface DiscoveryTile {
  key: string;
  kind: 'reel' | 'post';
  id: string;
  mediaUrl: string;
  posterUrl?: string;
  isVideo: boolean;
  caption: string;
  authorName: string;
  authorId: string;
  likesCount: number;
  viewsCount: number;
  commentsCount: number;
  engagementScore: number;
  createdAtMs: number;
}

const DISCOVERY_CHIPS: Array<{ id: ExploreChip; label: string }> = [
  { id: 'all', label: 'الكل' },
  { id: 'trending', label: 'الترند 🔥' },
  { id: 'reels', label: 'Bishot' },
  { id: 'posts', label: 'المنشورات' },
  { id: 'people', label: 'الأشخاص' },
];

function formatCompactCount(val: number): string {
  if (!val || val <= 0) return '0';
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (val >= 1_000) return `${(val / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(val);
}

function isVideoMediaUrl(url: string, mediaType?: string): boolean {
  if (mediaType === 'video') return true;
  if (!url) return false;
  const clean = url.toLowerCase();
  return (
    clean.endsWith('.mp4') ||
    clean.endsWith('.mov') ||
    clean.endsWith('.webm') ||
    clean.endsWith('.m4v') ||
    clean.includes('.mp4?') ||
    clean.includes('.mov?') ||
    clean.includes('.webm?')
  );
}

export const ExploreScreen: React.FC = () => {
  const {
    currentUser,
    users,
    setUsers,
    posts,
    reels,
    supabaseConfig,
    isUserFollowing,
    toggleFollowUser,
    openUserProfile,
    setSelectedPostId,
    setSelectedReelId,
    pushNavigation,
    blockedByMeIds,
    blockedMeIds,
    blockedUsers,
  } = useEva();

  const [searchQuery, setSearchQuery] = useState('');
  const [activeChip, setActiveChip] = useState<ExploreChip>('all');
  const [remoteUsers, setRemoteUsers] = useState<EvaUser[]>([]);
  const [isSearchingUsers, setIsSearchingUsers] = useState(false);
  const [pendingFollowIds, setPendingFollowIds] = useState<Set<string>>(new Set());

  const cleanQuery = useMemo(() => sanitizeSearchQuery(searchQuery).trim(), [searchQuery]);
  const isSearching = cleanQuery.length > 0;

  // Live debounced Supabase user search when typing in search bar
  useEffect(() => {
    if (!cleanQuery) {
      setRemoteUsers([]);
      setIsSearchingUsers(false);
      return;
    }

    const client = getSupabaseClient(supabaseConfig) || getSupabaseClient();
    if (!client) return;

    let cancelled = false;
    setIsSearchingUsers(true);

    const timer = window.setTimeout(async () => {
      try {
        const sanitizedPattern = cleanQuery.replace(/[%_,()]/g, '').trim();
        if (!sanitizedPattern) {
          if (!cancelled) {
            setRemoteUsers([]);
            setIsSearchingUsers(false);
          }
          return;
        }

        const orFilter = `username.ilike.%${sanitizedPattern}%,handle.ilike.%${sanitizedPattern}%,full_name.ilike.%${sanitizedPattern}%`;

        const [evaRes, profRes] = await Promise.allSettled([
          client.from('eva_users').select('*').or(orFilter).limit(20),
          client.from('profiles').select('*').or(orFilter).limit(20),
        ]);

        if (cancelled) return;

        const merged = new Map<string, EvaUser>();
        const ingestRows = (rows: any[] | null | undefined) => {
          if (!Array.isArray(rows)) return;
          rows.forEach((raw) => {
            if (!raw?.id || (raw as any).isGroup) return;
            const norm = normalizeUser(raw);
            if (!norm.id || norm.is_banned || norm.status === 'banned') return;
            const existing = merged.get(String(norm.id));
            merged.set(String(norm.id), existing ? { ...existing, ...norm } : norm);
          });
        };

        if (evaRes.status === 'fulfilled' && !evaRes.value.error) {
          ingestRows(evaRes.value.data);
        }
        if (profRes.status === 'fulfilled' && !profRes.value.error) {
          ingestRows(profRes.value.data);
        }

        const list = Array.from(merged.values());
        setRemoteUsers(list);

        if (list.length > 0 && setUsers) {
          setUsers((prev) => {
            const map = new Map(prev.map((u) => [String(u.id), u]));
            list.forEach((nu) => {
              const old = map.get(String(nu.id));
              map.set(String(nu.id), old ? { ...old, ...nu } : nu);
            });
            return Array.from(map.values());
          });
        }
      } catch {
      } finally {
        if (!cancelled) setIsSearchingUsers(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [cleanQuery, supabaseConfig, setUsers]);

  // All real non-blocked, non-banned users
  const realUsersPool = useMemo(() => {
    const map = new Map<string, EvaUser>();
    const addCandidate = (u: EvaUser) => {
      if (!u?.id) return;
      const uid = String(u.id);
      if ((u as any).isGroup || (u as any).type === 'group') return;
      if (u.is_banned || u.status === 'banned') return;
      if (blockedByMeIds?.has(uid) || blockedMeIds?.has(uid) || blockedUsers?.includes(uid)) return;
      const prev = map.get(uid);
      map.set(uid, prev ? { ...prev, ...u } : u);
    };
    (users || []).forEach(addCandidate);
    remoteUsers.forEach(addCandidate);
    return Array.from(map.values());
  }, [users, remoteUsers, blockedByMeIds, blockedMeIds, blockedUsers]);

  // Featured Creators ("مبدعون مقترحون") — strictly real users excluding current user
  const suggestedCreators = useMemo(() => {
    const myId = currentUser?.id ? String(currentUser.id) : '';
    return realUsersPool
      .filter((u) => String(u.id) !== myId)
      .sort((a, b) => {
        const aFollow = isUserFollowing(String(a.id)) ? 1 : 0;
        const bFollow = isUserFollowing(String(b.id)) ? 1 : 0;
        if (aFollow !== bFollow) return aFollow - bFollow; // Show unfollowed creators first
        const aHasAvatar = sanitizeAvatarUrl(a.avatar_url || a.avatar) ? 1 : 0;
        const bHasAvatar = sanitizeAvatarUrl(b.avatar_url || b.avatar) ? 1 : 0;
        if (aHasAvatar !== bHasAvatar) return bHasAvatar - aHasAvatar;
        return Number(b.xp || 0) - Number(a.xp || 0);
      })
      .slice(0, 16);
  }, [realUsersPool, currentUser?.id, isUserFollowing]);

  // Matched users during live search or in "الأشخاص" chip
  const displayedUsers = useMemo(() => {
    const myId = currentUser?.id ? String(currentUser.id) : '';
    if (isSearching) {
      return filterAndRankUsers(realUsersPool, cleanQuery, 20).filter(
        (u) => String(u.id) !== myId
      );
    }
    return suggestedCreators;
  }, [isSearching, realUsersPool, cleanQuery, suggestedCreators, currentUser?.id]);

  const handleToggleFollow = useCallback(
    async (e: React.MouseEvent, userId: string) => {
      e.stopPropagation();
      if (!userId || pendingFollowIds.has(userId)) return;
      setPendingFollowIds((prev) => {
        const next = new Set(prev);
        next.add(userId);
        return next;
      });
      try {
        await toggleFollowUser(userId);
      } finally {
        setPendingFollowIds((prev) => {
          const next = new Set(prev);
          next.delete(userId);
          return next;
        });
      }
    },
    [pendingFollowIds, toggleFollowUser]
  );

  // Build unified discovery items from real Supabase posts & reels (ZERO mock/external items)
  const allDiscoveryItems = useMemo<DiscoveryTile[]>(() => {
    const items: DiscoveryTile[] = [];
    const seenKeys = new Set<string>();

    // 1. Real Reels
    (reels || []).forEach((reel: EvaReel) => {
      if (!reel?.id || isPixabayOrExternalItem(reel)) return;
      const authorId = String(reel.user_id || (reel as any).author_id || reel.author?.id || '');
      if (
        authorId &&
        (blockedByMeIds?.has(authorId) || blockedMeIds?.has(authorId) || blockedUsers?.includes(authorId))
      ) {
        return;
      }
      const rawUrl =
        getMediaUrl(reel) ||
        reel.video_url ||
        (reel as any).videoUrl ||
        (reel as any).media_url ||
        '';
      if (!rawUrl || rawUrl.toLowerCase().includes('pixabay')) return;

      const optimizedUrl = optimizeCloudinaryVideoUrl(rawUrl) || rawUrl;
      const poster =
        generateCloudinaryVideoPoster(rawUrl) ||
        reel.thumbnailUrl ||
        (reel as any).thumbnail_url ||
        undefined;

      const likesCount = Number((reel as any).likes_count ?? reel.likesCount ?? 0);
      const viewsCount = Number((reel as any).views_count ?? reel.viewsCount ?? 0);
      const commentsCount = Number((reel as any).comments_count ?? reel.commentsCount ?? 0);
      const createdMs = Date.parse((reel as any).created_at || reel.createdAt || '') || 0;

      const key = `reel:${reel.id}`;
      if (seenKeys.has(key)) return;
      seenKeys.add(key);

      items.push({
        key,
        kind: 'reel',
        id: String(reel.id),
        mediaUrl: optimizedUrl,
        posterUrl: poster,
        isVideo: true,
        caption: String(reel.caption || (reel as any).content || ''),
        authorName: String(
          reel.author?.username || (reel as any).username || (reel as any).author_name || ''
        ),
        authorId,
        likesCount,
        viewsCount,
        commentsCount,
        engagementScore: likesCount * 2 + commentsCount * 3 + Math.floor(viewsCount * 0.25),
        createdAtMs: createdMs,
      });
    });

    // 2. Real Posts
    (posts || []).forEach((post: EvaPost) => {
      if (!post?.id || isPixabayOrExternalItem(post)) return;
      if (post.status && post.status !== 'published') return;
      const authorId = String(post.authorId || (post as any).author_id || post.author?.id || '');
      if (
        authorId &&
        (blockedByMeIds?.has(authorId) || blockedMeIds?.has(authorId) || blockedUsers?.includes(authorId))
      ) {
        return;
      }

      const rawMedia = getMediaUrl(post) || post.mediaUrl || '';
      if (rawMedia.toLowerCase().includes('pixabay')) return;
      const hasContent = Boolean(post.content && post.content.trim().length > 0);
      if (!rawMedia && !hasContent) return;

      const isVid = Boolean(rawMedia && isVideoMediaUrl(rawMedia, post.mediaType));
      const finalMedia = isVid ? optimizeCloudinaryVideoUrl(rawMedia) || rawMedia : rawMedia;
      const poster = isVid ? generateCloudinaryVideoPoster(rawMedia) || undefined : undefined;

      const likesCount = Number((post as any).likes_count ?? post.likesCount ?? 0);
      const viewsCount = Number((post as any).views_count ?? post.viewsCount ?? 0);
      const commentsCount = Number((post as any).comments_count ?? post.commentsCount ?? 0);
      const createdMs = Date.parse((post as any).created_at || post.createdAt || '') || 0;

      const key = `post:${post.id}`;
      if (seenKeys.has(key)) return;
      seenKeys.add(key);

      items.push({
        key,
        kind: 'post',
        id: String(post.id),
        mediaUrl: finalMedia,
        posterUrl: poster,
        isVideo: isVid,
        caption: String(post.content || ''),
        authorName: String(post.author?.username || post.user?.username || ''),
        authorId,
        likesCount,
        viewsCount,
        commentsCount,
        engagementScore: likesCount * 2 + commentsCount * 3 + Math.floor(viewsCount * 0.25),
        createdAtMs: createdMs,
      });
    });

    return items;
  }, [reels, posts, blockedByMeIds, blockedMeIds, blockedUsers]);

  // Filter + Sort discovery items according to active chip & search query
  const filteredDiscoveryItems = useMemo<DiscoveryTile[]>(() => {
    if (activeChip === 'people' && !isSearching) return [];

    let list = [...allDiscoveryItems];

    if (activeChip === 'reels') {
      list = list.filter((item) => item.kind === 'reel');
    } else if (activeChip === 'posts') {
      list = list.filter((item) => item.kind === 'post');
    }

    if (isSearching) {
      const q = cleanQuery.toLowerCase();
      list = list.filter(
        (item) =>
          item.caption.toLowerCase().includes(q) ||
          item.authorName.toLowerCase().includes(q)
      );
    }

    if (activeChip === 'trending') {
      list.sort((a, b) => {
        if (b.engagementScore !== a.engagementScore) return b.engagementScore - a.engagementScore;
        return b.createdAtMs - a.createdAtMs;
      });
    } else {
      // Balanced recency + engagement
      list.sort((a, b) => {
        if (b.createdAtMs !== a.createdAtMs) return b.createdAtMs - a.createdAtMs;
        return b.engagementScore - a.engagementScore;
      });
    }

    return list;
  }, [allDiscoveryItems, activeChip, isSearching, cleanQuery]);

  // Precompute Bento large spans (every 1st / 7th Reel item spans 2 rows)
  const gridItemsWithSpan = useMemo(() => {
    let reelIndex = 0;
    return filteredDiscoveryItems.map((item) => {
      let isBentoTall = false;
      if (item.kind === 'reel') {
        if (reelIndex % 7 === 0) {
          isBentoTall = true;
        }
        reelIndex += 1;
      }
      return { item, isBentoTall };
    });
  }, [filteredDiscoveryItems]);

  const handleOpenMediaStudio = useCallback(() => {
    window.dispatchEvent(
      new CustomEvent('eva_open_media_studio', {
        detail: { mode: activeChip === 'reels' ? 'reel' : 'post' },
      })
    );
  }, [activeChip]);

  const handleTilePress = useCallback(
    (item: DiscoveryTile) => {
      if (item.kind === 'reel') {
        setSelectedReelId(item.id);
        pushNavigation({ tab: 'reels' });
      } else {
        setSelectedPostId(item.id);
      }
    },
    [setSelectedReelId, pushNavigation, setSelectedPostId]
  );

  return (
    <div
      dir="rtl"
      className="w-full h-[100dvh] overflow-y-auto scroll-container pb-24 bg-white dark:bg-[#000000] text-[#09090B] dark:text-white select-none transition-colors duration-200"
    >
      {/* 1. Sticky Sleek Header: Full-Width Search Pill + Horizontal Discovery Chips */}
      <header className="sticky top-0 z-20 px-4 pt-3 pb-2.5 backdrop-blur-xl bg-white/90 dark:bg-[#000000]/90 border-b border-zinc-200/70 dark:border-white/[0.06]">
        {/* Row 1 — Full-Width Search Pill */}
        <div className="w-full h-10 px-4 rounded-full bg-[#F4F4F8] dark:bg-white/[0.07] border border-zinc-200 dark:border-white/[0.08] focus-within:border-purple-500/50 dark:focus-within:border-fuchsia-500/45 flex items-center gap-2.5 text-[#09090B] dark:text-white transition-colors">
          <Search className="w-4 h-4 text-zinc-400 dark:text-zinc-500 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث عن مستخدمين، منشورات، أو Bishot..."
            className="flex-1 min-w-0 bg-transparent text-[13.5px] text-[#09090B] dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="مسح البحث"
              className="w-6 h-6 rounded-full bg-zinc-200/80 dark:bg-white/[0.1] text-zinc-600 dark:text-zinc-300 flex items-center justify-center active:scale-90 transition-transform shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Row 2 — Horizontal Scrollable Discovery Chips */}
        <div className="mt-2.5 flex items-center gap-2 overflow-x-auto no-scrollbar">
          {DISCOVERY_CHIPS.map((chip) => {
            const isActive = activeChip === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setActiveChip(chip.id)}
                className={`px-3.5 h-8 rounded-full text-[12.5px] whitespace-nowrap transition-all duration-150 active:scale-95 shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white font-semibold shadow-[0_0_14px_rgba(192,38,211,0.35)] border border-transparent'
                    : 'bg-[#F4F4F8] text-zinc-600 border border-zinc-200 hover:bg-zinc-200/70 dark:bg-white/[0.06] dark:text-zinc-400 dark:border-white/[0.07] dark:hover:bg-white/[0.1]'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* 2. Instant Live Search Results (Users) OR "الأشخاص" Directory */}
      {(isSearching || activeChip === 'people') && (
        <section className="px-4 pt-3 pb-2">
          {(displayedUsers.length > 0 || isSearchingUsers) && (
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-[12px] font-bold text-zinc-500 dark:text-zinc-400">
                <Users className="w-3.5 h-3.5 text-fuchsia-500" />
                <span>{isSearching ? 'الحسابات المطابقة' : 'المبدعون على вιѕнσ'}</span>
              </div>
              {isSearchingUsers && (
                <span className="text-[11px] text-fuchsia-500 font-medium">جاري البحث...</span>
              )}
            </div>
          )}

          {displayedUsers.length > 0 ? (
            <div className="space-y-1.5">
              {displayedUsers.map((u) => {
                const uid = String(u.id);
                const following = isUserFollowing(uid);
                const isPending = pendingFollowIds.has(uid);
                const displayName = getUserDisplayName(u);
                const rawHandle = (u.handle || u.username || 'user').replace(/^@+/, '');
                const avatarSrc = getAvatarOrDefault(
                  sanitizeAvatarUrl(u.avatar_url || u.avatar),
                  displayName
                );

                return (
                  <div
                    key={uid}
                    onClick={() => openUserProfile(u)}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-2xl bg-[#F4F4F8]/80 hover:bg-[#EFEFF5] dark:bg-[#0B0B0F] dark:hover:bg-white/[0.05] border border-zinc-200/60 dark:border-white/[0.06] transition-colors cursor-pointer active:scale-[0.99]"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <img
                        src={avatarSrc}
                        alt={displayName}
                        loading="lazy"
                        className="w-11 h-11 rounded-full object-cover ring-1 ring-black/10 dark:ring-white/10 shrink-0 bg-zinc-200 dark:bg-zinc-900"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-[13.5px] font-bold text-[#09090B] dark:text-white truncate">
                            {displayName}
                          </span>
                          <LevelBadge user={u} points={u.xp} level={u.level} size="sm" />
                        </div>
                        <p className="text-[12px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5" dir="ltr">
                          @{rawHandle}
                        </p>
                      </div>
                    </div>

                    {String(currentUser?.id || '') !== uid && (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={(e) => handleToggleFollow(e, uid)}
                        className={`h-8 px-4 rounded-full text-[12px] font-semibold transition-all active:scale-95 shrink-0 cursor-pointer ${
                          following
                            ? 'bg-white dark:bg-white/[0.08] text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-white/[0.1]'
                            : 'bg-gradient-to-r from-[#7C3AED] to-[#C026D3] text-white shadow-[0_4px_12px_rgba(192,38,211,0.3)]'
                        }`}
                      >
                        {following ? 'متابَع' : 'متابعة'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          ) : activeChip === 'people' && !isSearchingUsers ? (
            <div className="py-20 flex flex-col items-center justify-center text-center gap-3">
              <div className="w-16 h-16 rounded-3xl bg-gradient-to-br from-[#7C3AED]/15 via-[#C026D3]/15 to-[#F472B6]/15 border border-fuchsia-500/25 shadow-[0_0_32px_rgba(192,38,211,0.18)] flex items-center justify-center text-fuchsia-500 dark:text-fuchsia-400">
                <Users className="w-7 h-7" />
              </div>
              <p className="text-[14px] font-bold text-[#09090B] dark:text-white">
                لا يوجد مبدعون آخرون بعد
              </p>
            </div>
          ) : null}
        </section>
      )}

      {/* 3. Featured Creators Strip ("مبدعون مقترحون") */}
      {!isSearching && activeChip !== 'people' && suggestedCreators.length > 0 && (
        <section className="pt-3 pb-2">
          <div className="px-4 mb-2.5 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-fuchsia-500" />
              <h2 className="text-[13px] font-bold text-[#09090B] dark:text-white">
                مبدعون مقترحون
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setActiveChip('people')}
              className="text-[11.5px] font-semibold text-fuchsia-600 dark:text-fuchsia-400 hover:opacity-80 cursor-pointer"
            >
              عرض الكل
            </button>
          </div>

          <div className="px-4 flex items-stretch gap-2.5 overflow-x-auto no-scrollbar">
            {suggestedCreators.map((u) => {
              const uid = String(u.id);
              const following = isUserFollowing(uid);
              const isPending = pendingFollowIds.has(uid);
              const displayName = getUserDisplayName(u);
              const avatarSrc = getAvatarOrDefault(
                sanitizeAvatarUrl(u.avatar_url || u.avatar),
                displayName
              );

              return (
                <div
                  key={uid}
                  onClick={() => openUserProfile(u)}
                  className="w-[128px] shrink-0 p-3 rounded-[20px] bg-[#F4F4F8] border border-zinc-200/80 dark:bg-[#0B0B0F] dark:border-white/[0.07] flex flex-col items-center text-center gap-1.5 cursor-pointer active:scale-[0.97] transition-transform"
                >
                  <img
                    src={avatarSrc}
                    alt={displayName}
                    loading="lazy"
                    className="w-12 h-12 rounded-full object-cover ring-2 ring-fuchsia-500/30 bg-zinc-200 dark:bg-zinc-900"
                  />
                  <span className="text-[13px] font-bold text-[#09090B] dark:text-white truncate w-full leading-tight mt-0.5">
                    {displayName}
                  </span>
                  <LevelBadge user={u} points={u.xp} level={u.level} size="sm" />
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={(e) => handleToggleFollow(e, uid)}
                    className={`w-full h-7 mt-1 rounded-full text-[11.5px] font-semibold active:scale-95 transition-all cursor-pointer ${
                      following
                        ? 'bg-white dark:bg-white/[0.08] text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-white/[0.09]'
                        : 'bg-gradient-to-r from-[#7C3AED] to-[#C026D3] text-white shadow-[0_4px_12px_rgba(192,38,211,0.3)]'
                    }`}
                  >
                    {following ? 'متابَع' : 'متابعة'}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 4. Instagram-Style Visual Bento Discovery Grid (Posts + Reels Together) */}
      {(activeChip !== 'people' || isSearching) && (
        <>
          {gridItemsWithSpan.length > 0 ? (
            <section className="mt-2">
              {isSearching && displayedUsers.length > 0 && (
                <div className="px-4 py-2 text-[12px] font-bold text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
                  <Compass className="w-3.5 h-3.5 text-fuchsia-500" />
                  <span>المنشورات و Bishot</span>
                </div>
              )}

              <div className="grid grid-cols-3 grid-flow-dense gap-[2px] pb-24">
                {gridItemsWithSpan.map(({ item, isBentoTall }) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => handleTilePress(item)}
                    className={`relative overflow-hidden bg-zinc-100 dark:bg-[#0B0B0F] group cursor-pointer active:opacity-90 transition-opacity ${
                      isBentoTall ? 'row-span-2 h-full min-h-[240px]' : 'aspect-square'
                    }`}
                  >
                    {item.mediaUrl ? (
                      item.isVideo ? (
                        item.posterUrl ? (
                          <img
                            src={item.posterUrl}
                            alt={item.caption || 'Bishot'}
                            loading="lazy"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                          />
                        ) : (
                          <video
                            src={`${item.mediaUrl}#t=0.1`}
                            muted
                            playsInline
                            preload="metadata"
                            className="w-full h-full object-cover"
                          />
                        )
                      ) : (
                        <img
                          src={item.mediaUrl}
                          alt={item.caption || 'منشور'}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                        />
                      )
                    ) : (
                      /* Sleek Minimal Text-Only Post Tile */
                      <div className="w-full h-full p-2.5 flex flex-col justify-between text-right bg-gradient-to-br from-[#F4F4F8] to-[#EAEAF2] dark:from-[#101018] dark:to-[#08080C] border border-zinc-200/50 dark:border-white/[0.04]">
                        <p className="text-[11px] leading-snug font-medium text-[#09090B] dark:text-zinc-200 line-clamp-4">
                          {item.caption}
                        </p>
                        {item.authorName && (
                          <span className="text-[9.5px] font-semibold text-fuchsia-600 dark:text-fuchsia-400 truncate">
                            {item.authorName}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Subtle Gradient Scrim at bottom for legibility */}
                    {item.mediaUrl && (
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/55 to-transparent" />
                    )}

                    {/* Top-Left Bishot Badge or Video Indicator */}
                    {item.kind === 'reel' ? (
                      <div className="pointer-events-none absolute top-2 left-2 w-6 h-6 rounded-full bg-black/50 backdrop-blur-md border border-purple-400/25 flex items-center justify-center text-white shadow-sm">
                        <BishotIcon active className="w-3.5 h-3.5" />
                      </div>
                    ) : item.isVideo ? (
                      <div className="pointer-events-none absolute top-2 left-2 w-6 h-6 rounded-full bg-black/50 backdrop-blur-md border border-white/15 flex items-center justify-center text-white">
                        <BishotIcon className="w-3.5 h-3.5" />
                      </div>
                    ) : null}

                    {/* Bottom-Right Translucent Likes / Views Pill */}
                    <div className="pointer-events-none absolute bottom-1.5 right-1.5 bg-black/45 backdrop-blur-md px-1.5 py-0.5 rounded-full text-[10px] font-semibold text-white flex items-center gap-1 tabular-nums">
                      {item.kind === 'reel' && item.viewsCount > 0 ? (
                        <>
                          <Eye className="w-2.5 h-2.5 text-white/90" />
                          <span>{formatCompactCount(item.viewsCount)}</span>
                        </>
                      ) : (
                        <>
                          <Heart className="w-2.5 h-2.5 fill-white/90 text-white/90" />
                          <span>{formatCompactCount(item.likesCount)}</span>
                        </>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </section>
          ) : (
            /* 5. Refined Minimal Empty State (Only when 0 items match) */
            (!isSearching || (displayedUsers.length === 0 && !isSearchingUsers)) && (
              <div className="py-24 px-6 flex flex-col items-center justify-center text-center gap-3.5">
                <div className="w-16 h-16 rounded-3xl bg-gradient-to-br from-[#7C3AED]/15 via-[#C026D3]/15 to-[#F472B6]/15 border border-fuchsia-500/25 shadow-[0_0_32px_rgba(192,38,211,0.2)] flex items-center justify-center text-fuchsia-600 dark:text-fuchsia-400">
                  {activeChip === 'reels' ? (
                    <BishotIcon active className="w-7 h-7" />
                  ) : activeChip === 'posts' ? (
                    <ImageIcon className="w-7 h-7" />
                  ) : (
                    <Compass className="w-7 h-7" />
                  )}
                </div>

                <div className="space-y-1">
                  <p className="text-[15px] font-bold text-[#09090B] dark:text-white">
                    {isSearching ? 'لا توجد نتائج مطابقة' : 'لا يوجد محتوى هنا بعد'}
                  </p>
                  <p className="text-[12.5px] text-zinc-500 dark:text-zinc-400 max-w-[240px]">
                    {isSearching
                      ? 'جرّب البحث بكلمة أو اسم مستخدم آخر'
                      : 'شارك أول لحظاتك عبر استوديو النشر الآن'}
                  </p>
                </div>

                {isSearching ? (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="mt-1 h-9 px-5 rounded-full bg-[#F4F4F8] dark:bg-white/[0.08] border border-zinc-200 dark:border-white/[0.1] text-[12.5px] font-semibold text-[#09090B] dark:text-white active:scale-95 transition-transform cursor-pointer"
                  >
                    مسح البحث
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleOpenMediaStudio}
                    className="mt-1 h-10 px-5 rounded-full bg-gradient-to-r from-[#7C3AED] via-[#C026D3] to-[#F472B6] text-white text-[13px] font-bold shadow-[0_6px_22px_rgba(192,38,211,0.38)] flex items-center gap-1.5 active:scale-95 transition-transform cursor-pointer"
                  >
                    <Plus className="w-4 h-4 stroke-[2.5]" />
                    <span>استوديو النشر</span>
                  </button>
                )}
              </div>
            )
          )}
        </>
      )}
    </div>
  );
};

export default ExploreScreen;
