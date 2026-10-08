import React, { useState, useRef, useEffect } from 'react';
import { useEva } from '../context/EvaContext';
import { UserAvatar } from './UserAvatar';
import {
  Bell,
  Shield,
  Database,
  X,
  Heart,
  MessageSquare,
  Award,
  Sparkles,
  CheckCheck,
  CheckCircle2,
  BellOff,
  UserPlus,
} from 'lucide-react';

export const Header: React.FC = () => {
  const {
    currentUser,
    notifications,
    markNotificationsAsRead,
    markNotificationAsRead,
    setIsSupabaseModalOpen,
    setIsAdminConsoleOpen,
    setActiveTab,
    setActiveCommentsPost,
    posts,
    supabaseConfig,
    setViewedProfileId,
    openUserProfile,
    setSelectedReelId,
    fetchNotifications,
    sendNotification,
  } = useEva();

  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [filterType, setFilterType] = useState<'all' | 'unread' | 'likes' | 'comments' | 'xp' | 'system'>('all');
  const [hasClearedBadge, setHasClearedBadge] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  const realUnreadCount = notifications.filter((n) => !n.isRead).length;
  const unreadCount = hasClearedBadge ? 0 : realUnreadCount;

  // Reset badge clear state when a new unread notification arrives
  const prevUnreadCountRef = useRef(realUnreadCount);
  useEffect(() => {
    if (realUnreadCount > prevUnreadCountRef.current) {
      setHasClearedBadge(false);
    }
    prevUnreadCountRef.current = realUnreadCount;
  }, [realUnreadCount]);

  // Filter notifications based on active tab
  const filteredNotifications = notifications.filter((n) => {
    if (filterType === 'unread') return !n.isRead;
    if (filterType === 'likes') return n.type === 'like';
    if (filterType === 'comments') return n.type === 'comment';
    if (filterType === 'xp') return n.type === 'xp';
    if (filterType === 'system') return n.type === 'system' || n.type === 'badge';
    return true;
  });

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(event.target as Node)) {
        setIsNotifOpen(false);
      }
    };
    if (isNotifOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isNotifOpen]);

  // Relative time formatter helper in Arabic
  const formatTimeAgo = (dateStr: string) => {
    try {
      const diffSec = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
      if (diffSec < 60) return 'الآن';
      if (diffSec < 3600) return `منذ ${Math.floor(diffSec / 60)} دقيقة`;
      if (diffSec < 86400) return `منذ ${Math.floor(diffSec / 3600)} ساعة`;
      return `منذ ${Math.floor(diffSec / 86400)} يوم`;
    } catch {
      return dateStr;
    }
  };

  return (
    <header className="sticky top-0 z-30 w-full glass-nav border-b border-violet-500/20 bg-[#0A0915]/95 backdrop-blur-xl pt-[env(safe-area-inset-top,0px)] shrink-0">
      <div className="max-w-2xl lg:max-w-4xl mx-auto px-4 h-16 flex items-center justify-between gap-3 relative">
        
        {/* ================= TOP RIGHT CORNER (RTL START) ================= */}
        {/* Requirement 1 & 2: Delete Logo and replace with Neon Bell Button & Notification Panel */}
        <div className="relative" ref={panelRef}>
          <button
            type="button"
            onClick={() => {
              setIsNotifOpen((prev) => {
                const next = !prev;
                if (next) {
                  setHasClearedBadge(true); // Reset badge counter to 0 on opening
                }
                return next;
              });
            }}
            className={`relative flex items-center justify-center p-2.5 rounded-2xl active:scale-95 transition-transform duration-100 ${
              isNotifOpen
                ? 'bg-violet-600/30 text-white border-2 border-pink-500/60 shadow-[0_0_20px_rgba(236,72,153,0.4)]'
                : 'bg-[#131127] hover:bg-violet-950/60 text-violet-300 hover:text-white border border-violet-500/30 hover:border-pink-500/50 shadow-[0_0_12px_rgba(168,85,247,0.15)]'
            }`}
            title="لوحة الإشعارات والتنبيهات"
            aria-label="الإشعارات"
          >
            {/* Neon Bell Icon */}
            <Bell className={`w-5 h-5 transition-transform duration-300 ${unreadCount > 0 ? 'animate-bounce-subtle text-pink-400' : 'text-violet-300'}`} />
            
            {/* Red / Glowing Neon Unread Badge */}
            {unreadCount > 0 && (
              <span className="absolute -top-1.5 -end-1.5 min-w-[20px] h-[20px] px-1 rounded-full bg-gradient-to-r from-rose-500 via-pink-500 to-amber-500 text-white font-extrabold text-[10px] flex items-center justify-center shadow-[0_0_12px_rgba(244,63,94,0.9)] animate-pulse border border-white/20">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>

          {/* Glassmorphism Dark Notification Panel Dropdown */}
          {isNotifOpen && (
            <div className="absolute start-0 top-14 w-88 sm:w-96 max-w-[92vw] glass-card rounded-3xl border border-violet-500/40 bg-[#0B0918]/95 backdrop-blur-2xl p-4 shadow-[0_20px_50px_rgba(0,0,0,0.8),0_0_30px_rgba(168,85,247,0.25)] z-50 animate-in fade-in slide-in-from-top-2 duration-200">
              
              {/* Header inside Panel */}
              <div className="flex items-center justify-between pb-3 border-b border-violet-500/20">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-xl bg-violet-500/20 text-pink-400 border border-violet-500/30">
                    <Bell className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-bold text-white">الإشعارات</h3>
                      {realUnreadCount > 0 && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-500/20 text-rose-300 border border-rose-500/30">
                          {realUnreadCount} جديد
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-slate-400">آخر التفاعلات والتحديثات في حسابك</p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap justify-end">
                  {/* Test notification trigger button */}
                  <button
                    type="button"
                    onClick={async () => {
                      if (!currentUser) return;
                      const testMessages = [
                        'أرسل لك رمز أمان مخصص 🔐',
                        'أعجب بمنشورك الأخير في فضاء إيفا 🌌',
                        'علق على الريلز الخاص بك: "رائع جداً! 🎬💥"',
                        'قام بمتابعة حسابك الشخصي للتو 👤✨',
                        'أرسل لك تذكير ترقية المستوى الحالي 🏆🚀'
                      ];
                      const randomMessage = testMessages[Math.floor(Math.random() * testMessages.length)];
                      try {
                        await sendNotification({
                          recipientId: currentUser.id,
                          actionType: 'system',
                          title: '🔔 فحص الإشعار',
                          message: randomMessage,
                          targetId: ''
                        });
                        // Fetch immediately to show in the list in the same second!
                        await fetchNotifications();
                      } catch (err) {
                        console.error('Test notification error:', err);
                      }
                    }}
                    className="flex items-center gap-1 text-[10px] font-extrabold text-pink-400 hover:text-white bg-pink-500/20 hover:bg-pink-500/40 px-2.5 py-1.5 rounded-xl border border-pink-500/30 hover:border-pink-500/50 transition-all shadow-[0_0_10px_rgba(236,72,153,0.15)] active:scale-95"
                    title="إرسال إشعار فحص فوري"
                  >
                    <Sparkles className="w-3 h-3 text-pink-400 animate-pulse" />
                    <span>🔔 فحص الإشعار</span>
                  </button>

                  {realUnreadCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        markNotificationsAsRead();
                        setHasClearedBadge(true);
                      }}
                      className="flex items-center gap-1 text-[10px] font-bold text-violet-300 hover:text-pink-300 bg-violet-950/60 hover:bg-violet-900/80 px-2.5 py-1.5 rounded-xl border border-violet-500/30 transition-all"
                      title="قراءة الكل"
                    >
                      <CheckCheck className="w-3 h-3 text-emerald-400" />
                      <span>تحديد الكل كمقروء</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsNotifOpen(false)}
                    className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-violet-500/20 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Quick Filters */}
              <div className="flex items-center gap-1.5 pt-3 pb-2 overflow-x-auto no-scrollbar border-b border-violet-500/10">
                {[
                  { id: 'all', label: 'الكل' },
                  { id: 'unread', label: `غير مقروء (${unreadCount})` },
                  { id: 'likes', label: 'الإعجابات' },
                  { id: 'comments', label: 'التعليقات' },
                  { id: 'xp', label: 'النقاط XP' },
                  { id: 'system', label: 'الإدارة' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFilterType(f.id as any)}
                    className={`px-2.5 py-1 rounded-xl text-[10px] font-bold whitespace-nowrap transition-all ${
                      filterType === f.id
                        ? 'bg-gradient-to-r from-violet-600 to-pink-600 text-white shadow-sm'
                        : 'bg-[#14112B] text-slate-400 hover:text-slate-200 border border-violet-500/10'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {/* Notification List */}
              <div className="mt-3 space-y-2 max-h-80 overflow-y-auto pr-1 custom-scrollbar">
                {filteredNotifications.length === 0 ? (
                  <div className="py-8 text-center flex flex-col items-center justify-center gap-2">
                    <div className="w-10 h-10 rounded-2xl bg-violet-950/50 flex items-center justify-center text-slate-500 border border-violet-500/20">
                      <BellOff className="w-5 h-5" />
                    </div>
                    <span className="text-xs text-slate-400 font-medium">لا توجد إشعارات حالياً</span>
                  </div>
                ) : (
                  filteredNotifications.map((n) => {
                    const isReel = n.targetType === 'reel' || n.actionType?.includes('reel');
                    return (
                      <div
                        key={n.id}
                        onClick={() => {
                          markNotificationAsRead(n.id);
                          setIsNotifOpen(false);
                          if (n.actionType === 'follow' && n.actorId) {
                            openUserProfile(n.actorId);
                          } else if (isReel) {
                            if (n.targetId) {
                              setSelectedReelId(n.targetId);
                            }
                            setActiveTab('reels');
                          } else {
                            if (n.targetId) {
                              const foundPost = posts.find((p) => p.id === n.targetId);
                              if (foundPost) {
                                setActiveCommentsPost(foundPost);
                              }
                            }
                            setActiveTab('feed');
                          }
                        }}
                        className={`p-3 rounded-2xl transition-all flex items-start gap-3 border cursor-pointer hover:scale-[1.01] active:scale-[0.99] ${
                          !n.isRead
                            ? 'bg-[#15122E]/95 border-pink-500/40 shadow-[0_0_15px_rgba(236,72,153,0.15)]'
                            : 'bg-[#0E0C1D]/60 border-violet-500/10 hover:border-violet-500/20 opacity-85'
                        }`}
                      >
                        {/* Avatar or Icon container */}
                        <div className="shrink-0 mt-0.5 relative">
                          {n.actorAvatar ? (
                            <div className="relative">
                              <UserAvatar
                                name={n.actorName || n.title}
                                avatarUrl={n.actorAvatar}
                                size="xs"
                              />
                              <div className="absolute -bottom-1 -end-1 p-0.5 rounded-full bg-[#0E0C1D] text-pink-400">
                                {n.actionType === 'follow' ? (
                                  <UserPlus className="w-2.5 h-2.5 text-emerald-400" />
                                ) : n.type === 'like' ? (
                                  <Heart className="w-2.5 h-2.5 fill-pink-500 text-pink-500" />
                                ) : (
                                  <MessageSquare className="w-2.5 h-2.5 text-blue-400" />
                                )}
                              </div>
                            </div>
                          ) : (
                            <div className="p-2 rounded-xl shadow-inner">
                              {n.actionType === 'follow' && (
                                <div className="bg-emerald-500/20 text-emerald-400 p-1.5 rounded-xl border border-emerald-500/30">
                                  <UserPlus className="w-4 h-4" />
                                </div>
                              )}
                              {n.type === 'like' && (
                                <div className="bg-rose-500/20 text-rose-400 p-1.5 rounded-xl border border-rose-500/30">
                                  <Heart className="w-4 h-4 fill-rose-500/30" />
                                </div>
                              )}
                              {n.type === 'comment' && (
                                <div className="bg-blue-500/20 text-blue-400 p-1.5 rounded-xl border border-blue-500/30">
                                  <MessageSquare className="w-4 h-4" />
                                </div>
                              )}
                              {n.type === 'xp' && (
                                <div className="bg-amber-500/20 text-amber-400 p-1.5 rounded-xl border border-amber-500/30">
                                  <Award className="w-4 h-4" />
                                </div>
                              )}
                              {(n.type === 'system' || n.type === 'badge') && (
                                <div className="bg-pink-500/20 text-pink-400 p-1.5 rounded-xl border border-pink-500/30">
                                  <Sparkles className="w-4 h-4" />
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Content */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <h4 className="text-xs font-bold text-white truncate">
                              {n.actorName ? `${n.actorName} ✦` : n.title}
                            </h4>
                            <span className="text-[9px] text-slate-400 shrink-0 font-mono">
                              {formatTimeAgo(n.createdAt)}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed">
                            {n.message}
                          </p>
                        </div>

                        {/* Unread indicator */}
                        {!n.isRead && (
                          <span className="w-2 h-2 rounded-full bg-pink-500 shrink-0 mt-2 shadow-[0_0_8px_rgba(236,72,153,1)]" />
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Bottom Footer inside panel */}
              {notifications.length > 0 && (
                <div className="pt-3 mt-2 border-t border-violet-500/20 flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">
                    إجمالي الإشعارات: <span className="text-white font-bold">{notifications.length}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => markNotificationsAsRead()}
                    className="text-violet-300 hover:text-pink-300 font-semibold transition-colors flex items-center gap-1"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    <span>تظليل الكل كمقروء</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ================= TOP LEFT CORNER (RTL END) ================= */}
        <div className="flex items-center gap-2.5">
          {/* Admin shortcut if admin / moderator */}
          {currentUser && (currentUser.role === 'admin' || currentUser.role === 'moderator') && (
            <button
              type="button"
              onClick={() => setIsAdminConsoleOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-violet-950/70 hover:bg-violet-900/80 text-violet-200 border border-violet-500/30 transition-all hover:border-violet-400/60 shadow-xs"
              title="لوحة تحكم المشرف والإشراف"
            >
              <Shield className="w-3.5 h-3.5 text-violet-400" />
              <span className="hidden sm:inline">إشراف EVA</span>
            </button>
          )}

          {/* Profile Avatar button */}
          {currentUser && (
            <div
              onClick={() => {
                setViewedProfileId(null);
                setActiveTab('profile');
              }}
              className="cursor-pointer hover:scale-105 active:scale-95 transition-transform"
              title="الصفحة الشخصية"
            >
              <UserAvatar
                name={currentUser.username}
                avatarUrl={currentUser.avatar}
                size="sm"
                level={currentUser.level}
                isVerified={currentUser.isVerified}
                isVip={currentUser.isVip}
                role={currentUser.role}
              />
            </div>
          )}
        </div>

      </div>
    </header>
  );
};
