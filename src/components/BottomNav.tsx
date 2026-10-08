import React from 'react';
import { useEva } from '../context/EvaContext';
import { AppTab } from '../types';
import { UserAvatar } from './UserAvatar';
import {
  Home,
  Film,
  Plus,
  MessageSquare,
  User,
} from 'lucide-react';

export const BottomNav: React.FC = () => {
  const {
    activeTab,
    setActiveTab,
    setIsCreatePostOpen,
    activeChatId,
    chatMessages,
    currentUser,
    isAnyCommentsOpen,
    viewedProfileId,
    setViewedProfileId,
  } = useEva();

  // Foolproof Fix: Completely hide BottomNav when any comments window is open
  if (isAnyCommentsOpen) {
    return null;
  }

  // Hide BottomNav inside active chat room
  if (activeTab === 'chat' && activeChatId !== null) {
    return null;
  }

  const isReelsMode = activeTab === 'reels';

  // Unread messages count for current user (strictly excluding system notification records)
  const unreadChatCount = currentUser ? chatMessages.filter(
    (m) => {
      const text = m.text || '';
      const isNotif = text.includes('"isNotification":true') || text.includes('"isNotification": true');
      return !isNotif && m.receiverId === currentUser.id && !m.isRead;
    }
  ).length : 0;

  return (
    <nav
      className={`fixed bottom-0 inset-x-0 z-40 safe-bottom transition-all duration-300 ${
        isReelsMode
          ? 'bg-gradient-to-t from-black/90 via-black/40 to-transparent border-t-0 pointer-events-auto'
          : 'glass-nav bg-[#080714]/90 backdrop-blur-2xl border-t border-violet-500/15'
      }`}
    >
      <div className="max-w-md mx-auto px-3 h-14 flex items-center justify-around relative">
        {/* 1. Home (الرئيسية 🏠) */}
        <button
          type="button"
          onClick={() => setActiveTab('feed')}
          className="p-2 rounded-xl transition-all relative group active:scale-95"
          title="الرئيسية"
        >
          <Home
            className={`w-6 h-6 transition-all ${
              activeTab === 'feed'
                ? 'text-violet-300 stroke-[2.5] drop-shadow-[0_0_10px_rgba(168,85,247,0.8)]'
                : 'text-slate-400 group-hover:text-slate-200 stroke-[1.8]'
            }`}
          />
        </button>

        {/* 2. Reels (ريلز 🎬) */}
        <button
          type="button"
          onClick={() => setActiveTab('reels')}
          className="p-2 rounded-xl transition-all relative group active:scale-95"
          title="ريلز"
        >
          <Film
            className={`w-6 h-6 transition-all ${
              activeTab === 'reels'
                ? 'text-pink-400 stroke-[2.5] drop-shadow-[0_0_10px_rgba(236,72,153,0.8)]'
                : 'text-slate-400 group-hover:text-slate-200 stroke-[1.8]'
            }`}
          />
        </button>

        {/* 3. Center Floating Neon (+) Create Button */}
        <div className="shrink-0 px-1">
          <button
            type="button"
            onClick={() => setIsCreatePostOpen(true)}
            className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-cyan-500 via-blue-500 to-purple-500 flex items-center justify-center text-white shadow-[0_0_20px_rgba(59,130,246,0.6)] hover:scale-105 active:scale-95 transition-all border border-white/30"
            title="إنشاء منشور جديد"
          >
            <Plus className="w-6 h-6 stroke-[3]" />
          </button>
        </div>

        {/* 4. Chat (الدردشة 💬) */}
        <button
          type="button"
          onClick={() => setActiveTab('chat')}
          className="p-2 rounded-xl transition-all relative group active:scale-95"
          title="الدردشة والمحادثات"
        >
          <MessageSquare
            className={`w-6 h-6 transition-all ${
              activeTab === 'chat'
                ? 'text-violet-300 stroke-[2.5] drop-shadow-[0_0_10px_rgba(168,85,247,0.8)]'
                : 'text-slate-400 group-hover:text-slate-200 stroke-[1.8]'
            }`}
          />
          {unreadChatCount > 0 && (
            <span className="absolute top-1 end-1 w-4 h-4 rounded-full bg-gradient-to-r from-rose-500 to-pink-600 text-white font-black text-[9px] flex items-center justify-center animate-pulse border border-white/20 shadow-[0_0_8px_rgba(244,63,94,0.8)]">
              {unreadChatCount > 9 ? '9+' : unreadChatCount}
            </span>
          )}
        </button>

        {/* 5. Profile (الملف الشخصي 👤) */}
        <button
          type="button"
          onClick={() => {
            setViewedProfileId(null);
            setActiveTab('profile');
          }}
          className="p-1.5 rounded-xl transition-all relative group active:scale-95 flex items-center justify-center"
          title="الملف الشخصي"
        >
          <div
            className={`rounded-full p-0.5 transition-all ${
              activeTab === 'profile' && !viewedProfileId
                ? 'ring-2 ring-violet-400 ring-offset-2 ring-offset-[#080714] shadow-[0_0_12px_rgba(168,85,247,0.8)]'
                : 'opacity-70 group-hover:opacity-100'
            }`}
          >
            <UserAvatar
              name={currentUser?.username || 'زائر'}
              avatarUrl={currentUser?.avatar}
              size="xs"
            />
          </div>
        </button>
      </div>
    </nav>
  );
};
