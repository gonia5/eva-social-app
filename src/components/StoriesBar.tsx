import React, { useRef } from 'react';
import { useEva } from '../context/EvaContext';
import { UserAvatar } from './UserAvatar';
import { Plus } from 'lucide-react';

export const StoriesBar: React.FC = () => {
  const { stories, currentUser, setActiveStory, addStory, showToast } = useEva();
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!currentUser) return null;

  const handleAddStoryClick = () => {
    // Quick prompt or file upload
    const presetImages = [
      'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=600&auto=format&fit=crop&q=80',
      'https://images.unsplash.com/photo-1550745165-9bc0b252726f?w=600&auto=format&fit=crop&q=80',
      'https://images.unsplash.com/photo-1542751371-adc38448a05e?w=600&auto=format&fit=crop&q=80',
    ];
    const chosen = presetImages[Math.floor(Math.random() * presetImages.length)];
    addStory(chosen, 'قصة جديدة من ' + currentUser.username);
  };

  return (
    <div className="w-full overflow-x-auto no-scrollbar py-3 px-4 glass-panel rounded-2xl mb-4 border border-violet-500/15 bg-[#0D0C1A]/80 shadow-md">
      <div className="flex items-center gap-4 min-w-max">
        {/* Add Story Button */}
        <div className="flex flex-col items-center gap-1.5 cursor-pointer group" onClick={handleAddStoryClick}>
          <div className="relative w-14 h-14 rounded-full p-0.5 border-2 border-dashed border-violet-500/40 group-hover:border-violet-400 transition-colors flex items-center justify-center bg-[#131127]">
            <UserAvatar name={currentUser.username} avatarUrl={currentUser.avatar} size="md" />
            <div className="absolute bottom-0 end-0 w-4 h-4 rounded-full gradient-neon flex items-center justify-center text-white ring-2 ring-[#0D0C1A]">
              <Plus className="w-3 h-3 stroke-[3]" />
            </div>
          </div>
          <span className="text-[11px] font-semibold text-slate-300 group-hover:text-pink-300 transition-colors">
            أضف قصة
          </span>
        </div>

        {/* Stories list */}
        {stories.map((story) => (
          <div
            key={story.id}
            className="flex flex-col items-center gap-1.5 cursor-pointer group"
            onClick={() => setActiveStory(story)}
          >
            <div className="w-14 h-14 rounded-full story-ring-active flex items-center justify-center p-0.5 group-hover:scale-105 active:scale-95 transition-transform">
              <UserAvatar
                name={story.author?.username || 'عضو إيفا'}
                avatarUrl={story.author?.avatar}
                size="md"
                isVip={story.author?.isVip}
                isVerified={story.author?.isVerified}
              />
            </div>
            <span className="text-[11px] font-medium text-slate-300 max-w-[64px] truncate text-center group-hover:text-violet-300 transition-colors">
              {story.author?.username || 'عضو إيفا'}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};
