import React, { useState, useMemo } from 'react';
import { useEva } from '../context/EvaContext';
import { StoriesBar } from './StoriesBar';
import { PostCard } from './PostCard';
import { UserAvatar } from './UserAvatar';
import { PostCategory } from '../types';
import {
  Sparkles,
  Image,
  Flame,
  MessageSquare,
  Search,
  Plus,
} from 'lucide-react';

export const FeedScreen: React.FC = () => {
  const { posts, currentUser, setIsCreatePostOpen } = useEva();
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [search, setSearch] = useState<string>('');

  const categories: { id: string; label: string }[] = [
    { id: 'all', label: 'الكل' },
    { id: 'general', label: 'نقاش مفتوح' },
    { id: 'contests', label: 'مسابقات وتحديات' },
    { id: 'gaming', label: 'ألعاب وجيمينج' },
    { id: 'tech', label: 'تقنية وبرمجة' },
    { id: 'design', label: 'تصميم وفنون' },
  ];

  const filteredPosts = useMemo(() => {
    return posts.filter((p) => {
      if (p.status === 'hidden' || p.status === 'deleted') return false;
      if (selectedCategory !== 'all' && p.category !== selectedCategory) return false;
      if (search.trim()) {
        const query = search.toLowerCase();
        const contentMatch = p.content.toLowerCase().includes(query);
        const authorMatch = p.author.username.toLowerCase().includes(query) || p.author.handle.toLowerCase().includes(query);
        const tagMatch = p.tags.some((t) => t.toLowerCase().includes(query));
        if (!contentMatch && !authorMatch && !tagMatch) return false;
      }
      return true;
    });
  }, [posts, selectedCategory, search]);

  return (
    <div className="w-full pb-24 pt-3">
      {/* Top Stories Bar */}
      <StoriesBar />

      {/* Quick Composer Trigger Card */}
      <div
        onClick={() => setIsCreatePostOpen(true)}
        className="glass-card rounded-2xl p-3.5 mb-4 border border-violet-500/20 flex items-center gap-3 cursor-pointer hover:border-violet-500/40 hover:bg-[#151229] transition-all group"
      >
        <UserAvatar
          name={currentUser?.username || 'زائر'}
          avatarUrl={currentUser?.avatar}
          size="sm"
          level={currentUser?.level}
        />
        <div className="flex-1 min-w-0 bg-[#090814] border border-violet-500/15 rounded-xl px-3.5 py-2.5 text-[13px] text-slate-400 group-hover:text-slate-200 transition-colors flex items-center justify-between gap-2">
          <span className="truncate leading-normal tracking-normal">ماذا يخطر ببالك اليوم يا {currentUser?.username || 'صديقنا'}؟</span>
          <span className="text-[11px] font-semibold text-violet-400 bg-violet-950/60 px-2 py-0.5 rounded-lg border border-violet-500/20 shrink-0 tracking-normal">
            +15 XP
          </span>
        </div>
        <button
          type="button"
          className="p-2 rounded-xl gradient-neon text-white shadow-sm shadow-purple-600/30"
          title="نشر منشور"
        >
          <Image className="w-4 h-4" />
        </button>
      </div>

      {/* Categories Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-3 mb-2">
        {categories.map((cat) => {
          const isActive = selectedCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
                isActive
                  ? 'gradient-neon text-white shadow-md shadow-purple-900/40'
                  : 'bg-[#100E20] text-slate-400 border border-violet-500/15 hover:text-slate-200 hover:border-violet-500/30'
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {/* Posts Stream */}
      {filteredPosts.length > 0 ? (
        <div className="space-y-4">
          {filteredPosts.map((post) => (
            <PostCard key={post.id} post={post} />
          ))}
        </div>
      ) : (
        <div className="glass-card rounded-2xl p-8 text-center border border-violet-500/20 my-6">
          <div className="w-12 h-12 rounded-2xl bg-violet-950/50 border border-violet-500/30 text-violet-400 flex items-center justify-center mx-auto mb-3">
            <MessageSquare className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-bold text-white mb-1">لا توجد منشورات في هذا القسم بعد</h3>
          <p className="text-xs text-slate-400 mb-4">كن أول من يشارك أفكاره وتجاربه في مجتمع EVA</p>
          <button
            type="button"
            onClick={() => setIsCreatePostOpen(true)}
            className="px-4 py-2 rounded-xl gradient-neon text-white font-bold text-xs shadow-md shadow-purple-600/30"
          >
            إنشاء منشور جديد (+15 XP)
          </button>
        </div>
      )}
    </div>
  );
};
