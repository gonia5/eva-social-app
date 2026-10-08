import React, { useState } from 'react';
import { useEva } from '../context/EvaContext';
import { UserAvatar } from './UserAvatar';
import { PostCategory } from '../types';
import {
  X,
  Image as ImageIcon,
  Sparkles,
  Hash,
  Send,
  Zap,
} from 'lucide-react';

export const CreatePostModal: React.FC = () => {
  const { isCreatePostOpen, setIsCreatePostOpen, currentUser, createPost, showToast } = useEva();

  const [content, setContent] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [category, setCategory] = useState<PostCategory>('general');
  const [tagInput, setTagInput] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isCreatePostOpen) return null;

  const categories: { id: PostCategory; label: string }[] = [
    { id: 'general', label: 'نقاش مفتوح' },
    { id: 'contests', label: 'مسابقات وتحديات' },
    { id: 'gaming', label: 'ألعاب وجيمينج' },
    { id: 'tech', label: 'تقنية وبرمجة' },
    { id: 'design', label: 'تصميم وفنون' },
  ];

  const presetImages = [
    { label: 'فضاء ونيون', url: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=800&auto=format&fit=crop&q=80' },
    { label: 'ألعاب رقمية', url: 'https://images.unsplash.com/photo-1542751371-adc38448a05e?w=800&auto=format&fit=crop&q=80' },
    { label: 'تقنية وبرمجة', url: 'https://images.unsplash.com/photo-1550745165-9bc0b252726f?w=800&auto=format&fit=crop&q=80' },
    { label: 'ألوان مستقبلية', url: 'https://images.unsplash.com/photo-1579783900882-c0d3dad7b119?w=800&auto=format&fit=crop&q=80' },
  ];

  const handleAddTag = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const clean = tagInput.trim().replace(/^#/, '');
      if (clean && !tags.includes(clean)) {
        setTags([...tags, clean]);
        setTagInput('');
      }
    }
  };

  const handleRemoveTag = (t: string) => {
    setTags(tags.filter((item) => item !== t));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim() && !mediaUrl.trim()) {
      showToast('يرجى كتابة نص المنشور أو إرفاق صورة', undefined, 'warning');
      return;
    }

    setIsSubmitting(true);
    try {
      await createPost(
        content.trim(),
        mediaUrl.trim() || undefined,
        mediaUrl ? 'image' : 'none',
        category,
        tags
      );
      setContent('');
      setMediaUrl('');
      setTags([]);
      setIsCreatePostOpen(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-150">
      <div className="relative w-full max-w-lg glass-card rounded-3xl p-5 sm:p-6 border border-violet-500/30 shadow-2xl bg-[#0D0B1C] animate-in zoom-in-95 duration-150 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-violet-500/20 mb-4">
          <div className="flex items-center gap-2">
            <UserAvatar
              name={currentUser?.username || 'زائر'}
              avatarUrl={currentUser?.avatar}
              size="sm"
              level={currentUser?.level}
            />
            <div>
              <div className="text-[15px] font-semibold text-white flex items-center gap-1.5 leading-snug tracking-normal">
                <span>إنشاء منشور جديد</span>
                <span className="text-[11px] font-semibold text-pink-400 bg-pink-950/60 px-1.5 py-0.2 rounded border border-pink-500/30 tracking-normal">
                  +15 XP
                </span>
              </div>
              <div className="text-[12px] text-slate-400 font-mono tracking-normal">{currentUser?.handle || ''}</div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsCreatePostOpen(false)}
            className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-violet-500/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Category Selector */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-400 mb-1.5">اختر القسم:</label>
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
              {categories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategory(c.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
                    category === c.id
                      ? 'gradient-neon text-white shadow-md shadow-purple-900/40'
                      : 'bg-[#121024] text-slate-400 border border-violet-500/20 hover:text-slate-200'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          {/* Content Textarea */}
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="اكتب أفكارك، أسئلتك، أو شارك تحدياً جديداً مع مجتمع EVA..."
            rows={4}
            className="w-full bg-[#080712] border border-violet-500/20 focus:border-violet-500/60 rounded-2xl p-3.5 text-[14px] text-white placeholder:text-slate-500 focus:outline-none leading-relaxed tracking-normal resize-none shadow-inner break-words"
          />

          {/* Media Presets or URL */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-400 mb-1.5 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-violet-400" />
                <span>إرفاق صورة (اختياري):</span>
              </span>
              {mediaUrl && (
                <button
                  type="button"
                  onClick={() => setMediaUrl('')}
                  className="text-[10px] text-rose-400 hover:underline"
                >
                  إزالة الصورة
                </button>
              )}
            </label>

            {/* Quick presets */}
            <div className="grid grid-cols-4 gap-2 mb-2">
              {presetImages.map((p, idx) => (
                <div
                  key={idx}
                  onClick={() => setMediaUrl(p.url)}
                  className={`relative rounded-xl overflow-hidden aspect-video border cursor-pointer group ${
                    mediaUrl === p.url
                      ? 'border-pink-500 ring-2 ring-pink-500/40'
                      : 'border-violet-500/20 hover:border-violet-500/50'
                  }`}
                >
                  <img src={p.url} alt={p.label} className="w-full h-full object-cover" />
                  <div className="absolute inset-0 bg-black/40 flex items-center justify-center p-1">
                    <span className="text-[9px] text-white font-bold truncate">{p.label}</span>
                  </div>
                </div>
              ))}
            </div>

            <input
              type="text"
              value={mediaUrl}
              onChange={(e) => setMediaUrl(e.target.value)}
              placeholder="أو الصق رابط صورة خارجي مباشر (https://...)..."
              className="w-full bg-[#080712] border border-violet-500/15 focus:border-violet-500/40 rounded-xl p-2.5 text-xs text-white placeholder:text-slate-600 focus:outline-none font-mono"
            />
          </div>

          {/* Hashtags Input */}
          <div>
            <label className="block text-[11px] font-semibold text-slate-400 mb-1.5 flex items-center gap-1">
              <Hash className="w-3 h-3 text-pink-400" />
              <span>الوسوم والهاشتاغات (اضغط مسافة أو Enter للإضافة):</span>
            </label>
            <div className="flex flex-wrap items-center gap-1.5 bg-[#080712] border border-violet-500/20 rounded-xl p-2 min-h-[38px]">
              {tags.map((t, idx) => (
                <span
                  key={idx}
                  className="px-2 py-0.5 rounded-lg bg-violet-950 text-violet-300 text-[11px] font-medium border border-violet-500/30 flex items-center gap-1"
                >
                  <span>#{t}</span>
                  <button type="button" onClick={() => handleRemoveTag(t)} className="text-slate-400 hover:text-rose-400">
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={handleAddTag}
                placeholder={tags.length === 0 ? "مثال: تصميم_نيون، برمجة..." : "أضف وسم..."}
                className="bg-transparent text-xs text-white placeholder:text-slate-600 focus:outline-none flex-1 min-w-[80px]"
              />
            </div>
          </div>

          {/* Footer Submit */}
          <div className="flex items-center justify-between pt-3 border-t border-violet-500/20">
            <div className="flex items-center gap-1.5 text-amber-400 text-xs font-semibold">
              <Zap className="w-4 h-4 fill-amber-400" />
              <span>+15 XP فوري لمستواك</span>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || (!content.trim() && !mediaUrl.trim())}
              className="px-5 py-2.5 rounded-xl gradient-neon text-white font-bold text-xs flex items-center gap-2 shadow-lg shadow-purple-600/40 hover:opacity-95 disabled:opacity-50 transition-all"
            >
              <Send className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>{isSubmitting ? 'جاري النشر...' : 'نشر الآن'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
