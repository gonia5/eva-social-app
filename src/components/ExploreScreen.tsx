import React, { useState, useMemo } from 'react';
import { useEva } from '../context/EvaContext';
import { EvaPost, EvaReel, EvaUser } from '../types';
import { UserAvatar } from './UserAvatar';
import {
  Search,
  Flame,
  Film,
  Rocket,
  Gamepad2,
  Heart,
  MessageCircle,
  X,
  Send,
  Eye,
  Sparkles,
  Image as ImageIcon,
} from 'lucide-react';

type TagCategory = 'all' | 'trending' | 'reels' | 'community' | 'gaming';

interface CombinedExploreItem {
  id: string;
  type: 'post' | 'reel';
  mediaUrl?: string;
  videoUrl?: string;
  mediaType?: 'image' | 'video' | 'none';
  content: string;
  likesCount: number;
  commentsCount: number;
  viewsCount: number;
  author: EvaUser;
  createdAt: string;
  isLikedByMe: boolean;
  tags?: string[];
  category?: string;
  originalPost?: EvaPost;
  originalReel?: EvaReel;
}

// Fallback high-quality cosmic neon image if an external URL breaks
const FALLBACK_MEDIA_URL = 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=600&q=80';

export const ExploreScreen: React.FC = () => {
  const {
    posts,
    reels,
    currentUser,
    toggleLikePost,
    toggleLikeReel,
    addComment,
    addReelComment,
    openUserProfile,
    showToast,
  } = useEva();

  const [searchQuery, setSearchQuery] = useState('');
  const [activeTag, setActiveTag] = useState<TagCategory>('all');
  const [selectedItem, setSelectedItem] = useState<CombinedExploreItem | null>(null);
  const [commentInput, setCommentInput] = useState('');
  const [followingMap, setFollowingMap] = useState<Record<string, boolean>>({});
  const [failedImageIds, setFailedImageIds] = useState<Record<string, boolean>>({});

  // Category Pills Definition
  const categories: { id: TagCategory; label: string; icon: React.ReactNode }[] = [
    { id: 'all', label: 'الكل', icon: <Sparkles className="w-3.5 h-3.5" /> },
    { id: 'trending', label: 'الرائج 🔥', icon: <Flame className="w-3.5 h-3.5 text-amber-400" /> },
    { id: 'reels', label: 'ريلز 🎬', icon: <Film className="w-3.5 h-3.5 text-pink-400" /> },
    { id: 'community', label: 'مجتمع 🚀', icon: <Rocket className="w-3.5 h-3.5 text-cyan-400" /> },
    { id: 'gaming', label: 'ألعاب 🎮', icon: <Gamepad2 className="w-3.5 h-3.5 text-violet-400" /> },
  ];

  // Merge & Media-Only Filtering (Excludes pure text posts so grid is 100% visual media)
  const combinedItems = useMemo<CombinedExploreItem[]>(() => {
    // 1. Media-Only Posts (must have mediaUrl or mediaType image/video)
    const postItems: CombinedExploreItem[] = posts
      .filter((p) => Boolean(p.mediaUrl && p.mediaUrl.trim().length > 0) || p.mediaType === 'image' || p.mediaType === 'video')
      .map((p) => ({
        id: p.id,
        type: 'post',
        mediaUrl: p.mediaUrl,
        mediaType: p.mediaType || 'image',
        content: p.content,
        likesCount: p.likesCount,
        commentsCount: p.commentsCount,
        viewsCount: p.viewsCount || p.likesCount * 3 + 12,
        author: p.author,
        createdAt: p.createdAt,
        isLikedByMe: Boolean(p.isLikedByMe),
        tags: p.tags,
        category: p.category,
        originalPost: p,
      }));

    // 2. All Reels (have videoUrl)
    const reelItems: CombinedExploreItem[] = reels
      .filter((r) => Boolean(r.videoUrl && r.videoUrl.trim().length > 0))
      .map((r) => ({
        id: r.id,
        type: 'reel',
        videoUrl: r.videoUrl,
        mediaType: 'video',
        content: r.caption || 'مقاطع ريلز مجتمع إيفا ✦',
        likesCount: r.likesCount,
        commentsCount: r.commentsCount,
        viewsCount: r.likesCount * 5 + 45,
        author: r.author,
        createdAt: r.createdAt,
        isLikedByMe: Boolean(r.isLikedByMe),
        tags: ['reels', 'EVA_Reels'],
        category: 'reels',
        originalReel: r,
      }));

    // Interleave reels and posts for Instagram Explore mosaic feel
    const merged: CombinedExploreItem[] = [];
    const maxLen = Math.max(postItems.length, reelItems.length);

    for (let i = 0; i < maxLen; i++) {
      if (reelItems[i]) merged.push(reelItems[i]);
      if (postItems[i]) merged.push(postItems[i]);
    }

    return merged;
  }, [posts, reels]);

  // Filter items based on Search Query & Active Tag Category
  const filteredItems = useMemo(() => {
    return combinedItems.filter((item) => {
      // 1. Tag Filtering
      if (activeTag === 'reels' && item.type !== 'reel') return false;
      if (activeTag === 'trending' && item.likesCount < 1) return false;
      if (activeTag === 'gaming' && !item.content.toLowerCase().includes('ألعاب') && !item.tags?.includes('gaming')) {
        return false;
      }
      if (activeTag === 'community' && item.category !== 'general' && !item.tags?.includes('community')) {
        return false;
      }

      // 2. Search Filtering
      if (!searchQuery.trim()) return true;
      const q = searchQuery.trim().toLowerCase();
      const matchContent = item.content.toLowerCase().includes(q);
      const matchUser = item.author.username.toLowerCase().includes(q) || item.author.handle.toLowerCase().includes(q);
      const matchTags = item.tags?.some((t) => t.toLowerCase().includes(q));

      return matchContent || matchUser || matchTags;
    });
  }, [combinedItems, activeTag, searchQuery]);

  // Handle Image Broken Link Error
  const handleImageError = (itemId: string, e: React.SyntheticEvent<HTMLImageElement, Event>) => {
    e.currentTarget.onerror = null;
    e.currentTarget.src = FALLBACK_MEDIA_URL;
    setFailedImageIds((prev) => ({ ...prev, [itemId]: true }));
  };

  // Handle Like Action in Modal
  const handleToggleLike = async (item: CombinedExploreItem) => {
    if (item.type === 'reel') {
      await toggleLikeReel(item.id);
    } else {
      await toggleLikePost(item.id);
    }

    // Update selected item optimistic local state
    setSelectedItem((prev) => {
      if (!prev || prev.id !== item.id) return prev;
      const nextLiked = !prev.isLikedByMe;
      return {
        ...prev,
        isLikedByMe: nextLiked,
        likesCount: Math.max(0, prev.likesCount + (nextLiked ? 1 : -1)),
      };
    });
  };

  // Handle Add Comment in Modal
  const handleCommentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem || !commentInput.trim()) return;

    if (selectedItem.type === 'reel') {
      await addReelComment(selectedItem.id, commentInput.trim());
    } else {
      await addComment(selectedItem.id, commentInput.trim());
    }

    setSelectedItem((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        commentsCount: prev.commentsCount + 1,
      };
    });

    setCommentInput('');
  };

  const handleToggleFollow = (userId: string, username: string) => {
    setFollowingMap((prev) => {
      const isFollowing = Boolean(prev[userId]);
      const nextState = !isFollowing;
      showToast(
        nextState ? 'تمت المتابعة' : 'تم إلغاء المتابعة',
        `أنت الآن ${nextState ? 'تتابع' : 'لا تتابع'} ${username}`,
        'info'
      );
      return { ...prev, [userId]: nextState };
    });
  };

  return (
    <div className="w-full min-h-screen pb-28 pt-2 px-3 sm:px-4 space-y-3.5 select-none animate-in fade-in duration-200 bg-[#07060D]">
      {/* 1. Glass Search Bar */}
      <div className="relative">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="بحث عن حسابات، وسوم، أو محتوى..."
          className="w-full bg-[#0E0C20] border border-violet-500/25 focus:border-pink-500/60 rounded-2xl py-2.5 ps-10 pe-9 text-xs text-white placeholder:text-slate-500 focus:outline-none transition-colors shadow-inner"
        />
        <Search className="w-4 h-4 text-violet-400 absolute start-3.5 top-3" />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="absolute end-3 top-2.5 p-0.5 rounded-full text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* 2. Horizontal Category Tags Bar */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
        {categories.map((cat) => {
          const isActive = activeTag === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveTag(cat.id)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold shrink-0 flex items-center gap-1.5 transition-all active:scale-95 ${
                isActive
                  ? 'gradient-neon text-white shadow-md shadow-purple-600/30 border border-white/20'
                  : 'bg-[#100E26] text-slate-400 hover:text-slate-200 border border-violet-500/15 hover:border-violet-500/30'
              }`}
            >
              {cat.icon}
              <span>{cat.label}</span>
            </button>
          );
        })}
      </div>

      {/* 3. Instagram Explore Dynamic Mosaic Grid (Media-Only 3-Column Grid) */}
      {filteredItems.length === 0 ? (
        <div className="py-20 flex flex-col items-center justify-center text-center gap-3">
          <div className="w-14 h-14 rounded-2xl bg-violet-950/50 border border-violet-500/30 flex items-center justify-center text-amber-400 shadow-xl">
            <Flame className="w-7 h-7" />
          </div>
          <span className="text-xs font-bold text-slate-300">لا توجد وسائط مطابقة للبحث</span>
          <p className="text-[11px] text-slate-500 max-w-xs">
            قم بنشر صورة أو فيديو ريلز جديد ليزهو مجتمع إيفا بالوسائط!
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-1.5 auto-rows-[120px] sm:auto-rows-[160px] pt-1">
          {filteredItems.map((item, index) => {
            // Instagram Mosaic Pattern Logic:
            // Reels or every 6th item span 2 rows vertically
            const isTall = item.type === 'reel' || index % 6 === 2;
            const isVideo = item.type === 'reel' || item.mediaType === 'video';

            return (
              <div
                key={`${item.type}-${item.id}-${index}`}
                onClick={() => setSelectedItem(item)}
                className={`relative rounded-xl overflow-hidden bg-[#110F26] border border-white/5 group cursor-pointer hover:border-pink-500/40 transition-all shadow-sm ${
                  isTall ? 'row-span-2 col-span-1' : 'row-span-1 col-span-1'
                }`}
              >
                {/* 1. Real Video Thumbnail or Image Element with onError Fallback */}
                {isVideo ? (
                  <>
                    <video
                      src={item.videoUrl || item.mediaUrl}
                      preload="metadata"
                      playsInline
                      muted
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    {/* Video Film Badge Icon Top-End */}
                    <div className="absolute top-2 end-2 p-1 rounded-full bg-black/60 backdrop-blur-md text-pink-400 border border-white/10 shadow-md">
                      <Film className="w-3 h-3" />
                    </div>
                  </>
                ) : item.mediaUrl ? (
                  <img
                    src={item.mediaUrl}
                    alt="Explore media"
                    onError={(e) => handleImageError(item.id, e)}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    loading="lazy"
                  />
                ) : (
                  /* Fallback Cosmic Neon Emblem */
                  <div className="w-full h-full bg-gradient-to-br from-violet-950 via-[#120F2A] to-blue-950 flex flex-col items-center justify-center p-2 text-center">
                    <ImageIcon className="w-6 h-6 text-violet-400/60 mb-1" />
                    <span className="text-[9px] text-slate-400 font-mono">EVA Media</span>
                  </div>
                )}

                {/* Bottom Overlay Gradient with Stats */}
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-90 group-hover:opacity-100 transition-opacity flex flex-col justify-end p-2 text-white">
                  <div className="flex items-center justify-between text-[10px] font-bold font-mono">
                    <span className="flex items-center gap-1 text-pink-300 drop-shadow-md">
                      <Heart className={`w-3 h-3 ${item.isLikedByMe ? 'fill-pink-400 text-pink-400' : ''}`} />
                      {item.likesCount}
                    </span>

                    {isVideo && (
                      <span className="flex items-center gap-1 text-slate-300 text-[9px]">
                        <Eye className="w-3 h-3 text-cyan-400" />
                        {item.viewsCount}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 4. Full-Screen High-Res Explore Item Viewer Modal */}
      {selectedItem && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 animate-in fade-in duration-150">
          <div className="w-full max-w-lg bg-[#0C0B1B] border border-violet-500/30 rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[88vh] relative animate-in zoom-in-95 duration-150 text-slate-100">
            {/* Modal Header */}
            <div className="p-3.5 border-b border-violet-500/20 flex items-center justify-between bg-[#0E0C20]">
              <div
                onClick={() => {
                  setSelectedItem(null);
                  openUserProfile(selectedItem.author);
                }}
                className="flex items-center gap-2.5 cursor-pointer group"
              >
                <UserAvatar
                  name={selectedItem.author.username}
                  avatarUrl={selectedItem.author.avatar}
                  size="sm"
                  level={selectedItem.author.level}
                />
                <div>
                  <div className="text-[15px] font-semibold text-white leading-snug tracking-normal group-hover:text-pink-300 transition-colors">
                    {selectedItem.author.username}
                  </div>
                  <div className="text-[12px] text-slate-400 font-mono tracking-normal">
                    {selectedItem.author.handle}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {selectedItem.author.id !== currentUser?.id && (
                  <button
                    type="button"
                    onClick={() => handleToggleFollow(selectedItem.author.id, selectedItem.author.username)}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition-all ${
                      followingMap[selectedItem.author.id]
                        ? 'bg-violet-950 text-violet-300 border border-violet-500/30'
                        : 'gradient-neon text-white shadow-md'
                    }`}
                  >
                    {followingMap[selectedItem.author.id] ? 'متابع' : 'متابعة'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedItem(null)}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Media Canvas / Player */}
            <div className="relative bg-black flex items-center justify-center max-h-[48vh] overflow-hidden shrink-0">
              {selectedItem.type === 'reel' || selectedItem.mediaType === 'video' ? (
                <video
                  src={selectedItem.videoUrl || selectedItem.mediaUrl}
                  className="w-full h-full max-h-[48vh] object-contain"
                  controls
                  autoPlay
                  playsInline
                />
              ) : selectedItem.mediaUrl ? (
                <img
                  src={selectedItem.mediaUrl}
                  alt="Explore post media"
                  onError={(e) => handleImageError(selectedItem.id, e)}
                  className="w-full h-full max-h-[48vh] object-contain"
                />
              ) : (
                <div className="p-6 text-center text-xs font-medium text-slate-200 leading-relaxed max-w-md">
                  {selectedItem.content}
                </div>
              )}
            </div>

            {/* Content Caption & Interactive Actions Bar */}
            <div className="p-3.5 space-y-2 border-b border-violet-500/15 bg-[#0E0C20]">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => handleToggleLike(selectedItem)}
                  className="flex items-center gap-1.5 text-xs font-bold text-white group"
                >
                  <Heart
                    className={`w-5 h-5 transition-transform group-active:scale-125 ${
                      selectedItem.isLikedByMe
                        ? 'fill-pink-500 text-pink-500 drop-shadow-[0_0_8px_rgba(236,72,153,0.8)]'
                        : 'text-slate-300'
                    }`}
                  />
                  <span>{selectedItem.likesCount} إعجاب</span>
                </button>

                <div className="flex items-center gap-1 text-xs text-slate-400 font-mono">
                  <MessageCircle className="w-4 h-4 text-violet-400" />
                  <span>{selectedItem.commentsCount} تعليق</span>
                </div>
              </div>

              <p className="text-[13px] text-slate-200 font-normal leading-relaxed tracking-normal break-words line-clamp-3">
                {selectedItem.content}
              </p>
            </div>

            {/* Comment Input Box */}
            <form
              onSubmit={handleCommentSubmit}
              className="p-3 bg-[#090816] flex items-center gap-2 border-t border-violet-500/20"
            >
              <UserAvatar
                name={currentUser?.username || 'زائر'}
                avatarUrl={currentUser?.avatar}
                size="xs"
              />
              <input
                type="text"
                value={commentInput}
                onChange={(e) => setCommentInput(e.target.value)}
                placeholder="أضف تعليقاً..."
                className="flex-1 bg-[#120F2A] border border-violet-500/30 rounded-full px-4 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-pink-500/60"
              />
              <button
                type="submit"
                disabled={!commentInput.trim()}
                className="p-2 rounded-full gradient-neon text-white disabled:opacity-40 shadow-md"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
