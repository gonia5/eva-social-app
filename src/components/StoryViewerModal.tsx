import React, { useEffect, useState } from 'react';
import { useEva } from '../context/EvaContext';
import { UserAvatar } from './UserAvatar';
import { X, Heart, MessageSquare, Send } from 'lucide-react';

export const StoryViewerModal: React.FC = () => {
  const { activeStory, setActiveStory, openUserProfile, showToast } = useEva();
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (!activeStory) return;
    setProgress(0);
    const interval = setInterval(() => {
      setProgress((prev) => {
        if (prev >= 100) {
          clearInterval(interval);
          setActiveStory(null);
          return 100;
        }
        return prev + 2;
      });
    }, 100);

    return () => clearInterval(interval);
  }, [activeStory, setActiveStory]);

  if (!activeStory) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/95 backdrop-blur-xl flex items-center justify-center p-0 sm:p-4">
      <div className="relative w-full max-w-sm h-full sm:h-[85vh] sm:rounded-3xl overflow-hidden bg-[#0A0914] border border-violet-500/30 flex flex-col justify-between shadow-2xl">
        {/* Top Progress Bar */}
        <div className="absolute top-3 inset-x-3 z-20 flex gap-1">
          <div className="h-1 flex-1 bg-white/30 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-blue-400 via-purple-400 to-pink-400 transition-all duration-100"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>

        {/* Story Header */}
        <div className="absolute top-6 inset-x-4 z-20 flex items-center justify-between">
          <div
            onClick={() => {
              setActiveStory(null);
              openUserProfile(activeStory.authorId || activeStory.author.id);
            }}
            className="flex items-center gap-2.5 cursor-pointer hover:opacity-85 transition-opacity"
            title={`عرض ملف ${activeStory.author.username}`}
          >
            <UserAvatar
              name={activeStory.author.username}
              avatarUrl={activeStory.author.avatar}
              size="sm"
              level={activeStory.author.level}
            />
            <div>
              <div className="text-xs font-bold text-white leading-tight">
                {activeStory.author.username}
              </div>
              <div className="text-[10px] text-slate-300 font-mono">
                {activeStory.author.handle}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setActiveStory(null)}
            className="p-2 rounded-full bg-black/50 text-white hover:bg-black/80 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Story Media */}
        <div className="flex-1 w-full h-full flex items-center justify-center bg-black">
          <img
            src={activeStory.mediaUrl}
            alt="Story media"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>

        {/* Story Caption & Quick Reaction Bar */}
        <div className="absolute bottom-0 inset-x-0 z-20 p-4 bg-gradient-to-t from-black/90 via-black/50 to-transparent space-y-3">
          {activeStory.caption && (
            <p className="text-xs text-white leading-relaxed font-medium bg-black/40 backdrop-blur-md p-3 rounded-2xl border border-white/10">
              {activeStory.caption}
            </p>
          )}

          <div className="flex items-center gap-2">
            <input
              type="text"
              placeholder={`رد على ${activeStory.author.username}...`}
              className="flex-1 bg-white/10 border border-white/20 focus:border-violet-400 rounded-full px-4 py-2 text-xs text-white placeholder:text-slate-400 focus:outline-none backdrop-blur-md"
            />
            <button
              type="button"
              onClick={() => {
                showToast('تم إرسال ردك على القصة!', undefined, 'success');
                setActiveStory(null);
              }}
              className="p-2.5 rounded-full gradient-neon text-white shadow-md shadow-purple-600/40"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
