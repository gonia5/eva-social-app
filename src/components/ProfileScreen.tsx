import React, { useState, useEffect } from 'react';
import { useEva } from '../context/EvaContext';
import { EvaUser, EvaPost, EvaReel } from '../types';
import { UserAvatar } from './UserAvatar';
import { SettingsScreen } from './SettingsScreen';
import { EditProfileScreen } from './EditProfileScreen';
import { getUserProfileReels } from '../services/reelsStorage';
import { getSupabaseClient } from '../lib/supabase';
import { normalizeUser, normalizePost, normalizeReel } from '../lib/normalize';
import {
  ArrowRight,
  ArrowLeft,
  MoreHorizontal,
  Grid3X3,
  Film,
  MessageCircle,
  Crown,
  Share2,
  X,
  UserCheck,
  Edit3,
  Heart,
  Loader2,
} from 'lucide-react';

interface ProfileScreenProps {
  viewUser?: EvaUser;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({ viewUser }) => {
  const {
    currentUser,
    users,
    posts,
    reels,
    setActiveTab,
    setActiveChatId,
    openChatWithUser,
    setIsCreatePostOpen,
    showToast,
    viewedProfileId,
    setViewedProfileId,
    viewedProfileUser,
    toggleBlockUser,
    isUserBlocked,
    previousTab,
    supabaseConfig,
    isUserFollowing,
    toggleFollowUser,
    checkFollowStatus,
    sendNotification,
  } = useEva();

  // Resolve target user dynamically from viewedProfileId -> viewUser -> currentUser
  const targetUserId = viewedProfileId || (viewUser ? viewUser.id : currentUser?.id || '');
  const baseUser =
    users.find((u) => u.id === targetUserId) ||
    (viewUser && viewUser.id === targetUserId ? viewUser : null) ||
    (viewedProfileUser && viewedProfileUser.id === targetUserId ? viewedProfileUser : null) ||
    (currentUser && targetUserId === currentUser.id ? currentUser : null);

  const isOwnProfile = Boolean(currentUser && baseUser && baseUser.id === currentUser.id);

  const [fetchedUserData, setFetchedUserData] = useState<EvaUser | null>(null);
  const [fetchedUserPosts, setFetchedUserPosts] = useState<EvaPost[]>([]);
  const [fetchedUserReels, setFetchedUserReels] = useState<EvaReel[]>([]);
  const [isFetchingData, setIsFetchingData] = useState<boolean>(false);

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);
  const [isOptionsMenuOpen, setIsOptionsMenuOpen] = useState(false);
  const [activeTabSub, setActiveTabSub] = useState<'grid' | 'reels' | 'tagged'>('grid');
  const [selectedPost, setSelectedPost] = useState<any>(null);

  const [liveFollowersCount, setLiveFollowersCount] = useState<number>(0);
  const [liveFollowingCount, setLiveFollowingCount] = useState<number>(0);
  const [isFollowing, setIsFollowing] = useState<boolean>(false);

  const displayUser = (!isOwnProfile && fetchedUserData) ? fetchedUserData : baseUser;

  // Requirement 3: Fetch exact follower/following count from eva_follows
  useEffect(() => {
    if (!targetUserId) return;
    let isMounted = true;

    const fetchFollowData = async () => {
      const client = getSupabaseClient(supabaseConfig);
      if (!client || supabaseConfig.mode !== 'live') {
        if (isMounted) {
          setLiveFollowersCount(displayUser?.stats?.followersCount ?? 0);
          setLiveFollowingCount(displayUser?.stats?.followingCount ?? 0);
          setIsFollowing(isUserFollowing(targetUserId));
        }
        return;
      }

      try {
        // 1. Calculate exact followers count from eva_follows
        const { count: followersCountRes } = await client
          .from('eva_follows')
          .select('*', { count: 'exact', head: true })
          .eq('following_id', targetUserId);

        // 2. Calculate exact following count from eva_follows
        const { count: followingCountRes } = await client
          .from('eva_follows')
          .select('*', { count: 'exact', head: true })
          .eq('follower_id', targetUserId);

        // 3. Check currentUser follow status
        if (currentUser?.id) {
          const { data: followRecord } = await client
            .from('eva_follows')
            .select('id')
            .eq('follower_id', currentUser.id)
            .eq('following_id', targetUserId)
            .maybeSingle();

          if (isMounted) {
            setIsFollowing(!!followRecord);
          }
        }

        if (isMounted) {
          setLiveFollowersCount(followersCountRes ?? displayUser?.stats?.followersCount ?? 0);
          setLiveFollowingCount(followingCountRes ?? displayUser?.stats?.followingCount ?? 0);
        }
      } catch (err) {
        console.warn('Error fetching follow counts:', err);
      }
    };

    void fetchFollowData();

    return () => {
      isMounted = false;
    };
  }, [targetUserId, currentUser?.id, supabaseConfig.mode]);

  // Fetch target user's real Supabase profile, posts, and reels if not own profile
  useEffect(() => {
    if (isOwnProfile || !targetUserId) {
      setFetchedUserData(null);
      setFetchedUserPosts([]);
      setFetchedUserReels([]);
      return;
    }

    let isMounted = true;
    const fetchTargetData = async () => {
      const client = getSupabaseClient(supabaseConfig);
      if (!client || supabaseConfig.mode !== 'live') return;

      try {
        setIsFetchingData(true);

        // 1. Check live follow status from database
        void checkFollowStatus(targetUserId);

        // 2. Fetch target user record
        const { data: dbUser } = await client
          .from('eva_users')
          .select('*')
          .eq('id', targetUserId)
          .maybeSingle();

        if (dbUser && isMounted) {
          setFetchedUserData(normalizeUser(dbUser));
        }

        // 3. Fetch target user's posts
        const { data: dbPosts } = await client
          .from('eva_posts')
          .select('*')
          .or(`author_id.eq.${targetUserId},user_id.eq.${targetUserId}`)
          .order('created_at', { ascending: false });

        if (dbPosts && isMounted) {
          const authorRef = dbUser ? normalizeUser(dbUser) : (baseUser || undefined);
          setFetchedUserPosts(dbPosts.map((p: any) => normalizePost(p, authorRef)));
        }

        // 3. Fetch target user's reels
        const { data: dbReels } = await client
          .from('eva_reels')
          .select('*')
          .or(`author_id.eq.${targetUserId},user_id.eq.${targetUserId}`)
          .order('created_at', { ascending: false });

        if (dbReels && isMounted) {
          const authorRef = dbUser ? normalizeUser(dbUser) : (baseUser || undefined);
          setFetchedUserReels(dbReels.map((r: any) => normalizeReel(r, authorRef)));
        }
      } catch (err) {
        console.warn('Could not fetch target user profile from Supabase:', err);
      } finally {
        if (isMounted) {
          setIsFetchingData(false);
        }
      }
    };

    void fetchTargetData();
    return () => {
      isMounted = false;
    };
  }, [targetUserId, isOwnProfile, supabaseConfig.mode]);

  if (!displayUser) return null;

  if (isEditProfileOpen) {
    return <EditProfileScreen onBack={() => setIsEditProfileOpen(false)} />;
  }

  if (isSettingsOpen) {
    return <SettingsScreen onBack={() => setIsSettingsOpen(false)} />;
  }

  const handleBack = () => {
    if (viewedProfileId) {
      setViewedProfileId(null);
    }
    setActiveTab(previousTab || 'feed');
  };

  // Filter posts created by the displayed user (cloud + memory fallback)
  const userPosts = (!isOwnProfile && fetchedUserPosts.length > 0)
    ? fetchedUserPosts
    : posts.filter(
        (p) =>
          p.authorId === displayUser.id ||
          p.author?.id === displayUser.id ||
          (p as any).user_id === displayUser.id
      );

  const postsCount = userPosts.length;

  const handleOpenChatWithUser = () => {
    openChatWithUser(displayUser);
  };

  const handleToggleFollow = async () => {
    if (!currentUser) return;
    const client = getSupabaseClient(supabaseConfig);

    if (isFollowing) {
      // Unfollow
      setIsFollowing(false);
      setLiveFollowersCount((prev) => Math.max(0, prev - 1));

      if (client && supabaseConfig.mode === 'live') {
        try {
          await client
            .from('eva_follows')
            .delete()
            .eq('follower_id', currentUser.id)
            .eq('following_id', displayUser.id);
        } catch (e) {
          console.warn('Error deleting follow row:', e);
        }
      }
      void toggleFollowUser(displayUser.id);
      showToast('تم إلغاء المتابعة', `أنت الآن لا تتابع ${displayUser.username}`, 'info');
    } else {
      // Follow
      setIsFollowing(true);
      setLiveFollowersCount((prev) => prev + 1);

      if (client && supabaseConfig.mode === 'live') {
        try {
          await client
            .from('eva_follows')
            .insert([{ follower_id: currentUser.id, following_id: displayUser.id }]);
        } catch (e) {
          console.warn('Error inserting follow row:', e);
        }
      }

      void sendNotification({
        recipientId: displayUser.id,
        actionType: 'follow',
        title: 'متابع جديد 👤✨',
        message: 'بدأ بمتابعتك الآن 👤✨',
      });

      void toggleFollowUser(displayUser.id);
      showToast('تمت المتابعة بنجاح ✨', `أنت الآن تتابع ${displayUser.username}`, 'success');
    }
  };

  const handleShareAccount = async () => {
    const profileUrl = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `ملف ${displayUser.username} في مجتمع EVA`,
          url: profileUrl,
        });
      } else {
        await navigator.clipboard.writeText(profileUrl);
        showToast('تم نسخ رابط الحساب', 'يمكنك مشاركته مع أصدقائك الآن', 'success');
      }
    } catch {
      showToast('تم نسخ رابط الحساب', 'يمكنك مشاركته مع أصدقائك الآن', 'success');
    }
  };

  return (
    <div className="w-full min-h-screen bg-[#07060D] text-slate-100 flex flex-col pt-3 pb-24 px-3 sm:px-4 space-y-4 select-none animate-in fade-in duration-200">
      {/* 1. TOP HEADER (RTL Layout) */}
      <header className="w-full flex items-center justify-between py-2 px-1 text-white border-b border-white/5 relative">
        {/* Right Corner in RTL: Back Arrow */}
        <button
          type="button"
          onClick={handleBack}
          className="p-1.5 rounded-full hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
          title="العودة"
        >
          <ArrowRight className="w-5 h-5 stroke-[2.2]" />
        </button>

        {/* Center: Handle with Blue Verified Checkmark Badge */}
        <div className="flex items-center gap-1.5 font-sans font-bold text-base text-white tracking-tight">
          <span>{displayUser.handle || `@${displayUser.username}`}</span>
          {(displayUser.isVerified || displayUser.role === 'admin') && (
            <span className="w-4 h-4 rounded-full bg-blue-500 text-white flex items-center justify-center text-[10px] font-black shadow-[0_0_8px_rgba(59,130,246,0.8)]">
              ✓
            </span>
          )}
        </div>

        {/* Left Corner in RTL: Options / Settings Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              if (isOwnProfile) {
                setIsSettingsOpen(true);
              } else {
                setIsOptionsMenuOpen(!isOptionsMenuOpen);
              }
            }}
            className="p-1.5 rounded-full hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
            title={isOwnProfile ? 'إعدادات الحساب' : 'خيارات الحساب'}
          >
            <MoreHorizontal className="w-5 h-5 stroke-[2.2]" />
          </button>

          {/* Other User Dropdown Menu */}
          {!isOwnProfile && isOptionsMenuOpen && (
            <div className="absolute end-0 top-9 w-48 rounded-2xl glass-panel border border-violet-500/30 bg-[#0E0C20]/95 backdrop-blur-2xl p-1.5 shadow-2xl z-50 space-y-1 animate-in fade-in zoom-in-95 duration-100">
              <button
                type="button"
                onClick={() => {
                  setIsOptionsMenuOpen(false);
                  handleShareAccount();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-slate-200 hover:text-white hover:bg-violet-500/20 rounded-xl transition-colors text-start"
              >
                <Share2 className="w-3.5 h-3.5 text-blue-400" />
                <span>مشاركة الملف الشخصي</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsOptionsMenuOpen(false);
                  handleOpenChatWithUser();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-slate-200 hover:text-white hover:bg-violet-500/20 rounded-xl transition-colors text-start"
              >
                <MessageCircle className="w-3.5 h-3.5 text-pink-400" />
                <span>إرسال رسالة</span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  setIsOptionsMenuOpen(false);
                  await toggleBlockUser(displayUser.id);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-rose-300 hover:text-rose-200 hover:bg-rose-500/20 rounded-xl transition-colors text-start"
              >
                <X className="w-3.5 h-3.5 text-rose-400" />
                <span>{isUserBlocked(displayUser.id) ? 'إلغاء حظر المستخدم' : 'حظر هذا المستخدم'}</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* 2. USER PROFILE TOP ROW & BIO SECTION */}
      <section className="space-y-3.5 pt-1">
        {/* Top Row: Avatar on Right, 3 Real Stat Columns on Left */}
        <div className="flex items-center justify-between gap-4">
          {/* Stat Columns (Left Side in RTL - Dynamic Zero Mock Data) */}
          <div className="flex items-center gap-6 sm:gap-8 flex-1 justify-around text-center">
            {/* Stat 1: Following */}
            <div className="flex flex-col items-center">
              <span className="text-[16px] sm:text-[17px] font-semibold text-white tabular-nums leading-snug tracking-normal">
                {liveFollowingCount}
              </span>
              <span className="text-[12px] font-medium text-slate-400 mt-0.5 tracking-normal">يتابع</span>
            </div>

            {/* Stat 2: Followers Count */}
            <div className="flex flex-col items-center">
              <span className="text-[16px] sm:text-[17px] font-semibold text-white tabular-nums leading-snug tracking-normal">
                {liveFollowersCount > 999 ? `${(liveFollowersCount / 1000).toFixed(1)}K` : liveFollowersCount}
              </span>
              <span className="text-[12px] font-medium text-slate-400 mt-0.5 tracking-normal">المتابعين</span>
            </div>

            {/* Stat 3: Posts Count */}
            <div className="flex flex-col items-center">
              <span className="text-[16px] sm:text-[17px] font-semibold text-white tabular-nums leading-snug tracking-normal">
                {postsCount}
              </span>
              <span className="text-[12px] font-medium text-slate-400 mt-0.5 tracking-normal">المنشورات</span>
            </div>
          </div>

          {/* Glowing Avatar (Right Side in RTL - Fixed Gradient Fallback for Broken Images) */}
          <div className="relative shrink-0">
            <div className="p-[2.5px] rounded-full bg-gradient-to-tr from-violet-600 via-purple-500 to-indigo-400 shadow-[0_0_25px_rgba(168,85,247,0.45)]">
              <UserAvatar
                name={displayUser.username}
                avatarUrl={displayUser.avatar}
                size="xl"
              />
            </div>

            {/* LV1 Crown Pill Badge at bottom-center */}
            <div className="absolute -bottom-1.5 start-1/2 -translate-x-1/2 bg-[#0C0A19] border border-violet-500/50 rounded-full px-2 py-0.5 flex items-center gap-1 shadow-lg shadow-purple-950/80">
              <span className="text-[10px] font-bold text-white font-mono">LV{displayUser.level || 1}</span>
              <Crown className="w-3 h-3 text-amber-400 fill-amber-400" />
            </div>
          </div>
        </div>

        {/* Bio Information Block */}
        <div className="space-y-1.5 pt-1 text-start">
          {/* Main Title */}
          <h1 className="text-[16px] font-semibold text-white leading-snug tracking-normal flex items-center gap-1.5">
            <span>{displayUser.username}</span>
          </h1>

          {/* Capsule Badges Row */}
          <div className="flex items-center gap-2 pt-0.5 flex-wrap">
            {displayUser.role === 'admin' && (
              <>
                <span className="px-2.5 py-0.5 text-[11px] font-medium rounded-md bg-[#110E26] text-purple-300 border border-purple-500/30 tracking-normal">
                  المؤسس
                </span>
                <span className="px-2.5 py-0.5 text-[11px] font-medium rounded-md bg-[#0F142E] text-blue-300 border border-blue-500/30 tracking-normal">
                  إدارة رسمية
                </span>
              </>
            )}
            {displayUser.role === 'moderator' && (
              <span className="px-2.5 py-0.5 text-[11px] font-medium rounded-md bg-[#0F1E28] text-teal-300 border border-teal-500/30 tracking-normal">
                مشرف مجتمع
              </span>
            )}
            {displayUser.isVip && (
              <span className="px-2.5 py-0.5 text-[11px] font-medium rounded-md bg-[#251508] text-amber-300 border border-amber-500/30 tracking-normal">
                عضو VIP ✦
              </span>
            )}
            {displayUser.role === 'user' && !displayUser.isVip && (
              <span className="px-2.5 py-0.5 text-[11px] font-medium rounded-md bg-[#13102A] text-slate-300 border border-violet-500/20 tracking-normal">
                عضو مجتمع EVA
              </span>
            )}
          </div>

          {/* Bio Description Prose */}
          <p className="text-[13px] sm:text-[14px] text-slate-300 font-normal leading-relaxed tracking-normal break-words pt-1 flex items-start gap-1">
            <span>{displayUser.bio || (isOwnProfile ? 'المدير العام والمؤسس الرسمي لـ EVA WORLD' : 'عضو في مجتمع EVA WORLD ✨')}</span>
            <span className="text-xs shrink-0 mt-0.5">✍️</span>
          </p>

          {/* XP Level Text & Neon Progress Bar */}
          <div className="space-y-1.5 pt-1.5">
            <div className="text-[12px] font-medium text-slate-400 font-mono tracking-normal">
              مستوى {displayUser.level || 1} • XP {displayUser.xp || 50}
            </div>

            {/* Ultra-thin Glowing Progress Bar */}
            <div className="w-full h-1 bg-[#14122B] rounded-full overflow-hidden border border-white/5 relative">
              <div
                className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-blue-500 to-purple-500 shadow-[0_0_10px_rgba(59,130,246,0.8)]"
                style={{ width: `${Math.min(100, Math.max(15, (displayUser.xp || 50) % 100))}%` }}
              />
            </div>
          </div>
        </div>

        {/* 3. ACTION BUTTONS LOGIC (Own Profile vs Other User) */}
        <div className="grid grid-cols-2 gap-2.5 pt-2">
          {isOwnProfile ? (
            <>
              {/* Edit Profile Button (For Own Profile) */}
              <button
                type="button"
                onClick={() => setIsEditProfileOpen(true)}
                className="w-full py-2.5 px-4 rounded-xl text-xs font-bold text-slate-100 bg-[#14112E] hover:bg-[#1A163A] border border-violet-500/30 hover:border-violet-500/50 backdrop-blur-md transition-all active:scale-95 flex items-center justify-center gap-1.5"
              >
                <Edit3 className="w-3.5 h-3.5 text-violet-300" />
                <span>تعديل الملف الشخصي</span>
              </button>

              {/* Share Account Button (For Own Profile) */}
              <button
                type="button"
                onClick={handleShareAccount}
                className="w-full py-2.5 px-4 rounded-xl text-xs font-bold text-slate-200 bg-[#100D24] hover:bg-[#161232] border border-violet-500/20 hover:border-violet-500/40 backdrop-blur-md transition-all active:scale-95 flex items-center justify-center gap-1.5"
              >
                <Share2 className="w-3.5 h-3.5 text-slate-300" />
                <span>مشاركة الحساب</span>
              </button>
            </>
          ) : (
            <>
              {/* Follow Button (For Other User) */}
              <button
                type="button"
                onClick={handleToggleFollow}
                className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold text-white transition-all shadow-md active:scale-95 flex items-center justify-center gap-1.5 ${
                  isFollowing
                    ? 'bg-violet-950/80 border border-violet-500/40 text-violet-200'
                    : 'gradient-neon shadow-[0_0_15px_rgba(168,85,247,0.35)]'
                }`}
              >
                <span>{isFollowing ? 'تمت المتابعة' : 'متابعة'}</span>
              </button>

              {/* Message Button (For Other User) */}
              <button
                type="button"
                onClick={handleOpenChatWithUser}
                className="w-full py-2.5 px-4 rounded-xl text-xs font-bold text-slate-200 bg-[#120F28]/90 hover:bg-[#181435] border border-violet-500/25 hover:border-violet-500/50 backdrop-blur-md transition-all active:scale-95 flex items-center justify-center gap-1.5"
              >
                <MessageCircle className="w-3.5 h-3.5 text-slate-300" />
                <span>مراسلة</span>
              </button>
            </>
          )}
        </div>
      </section>

      {/* 4. TABS & 3X3 GRID SECTION */}
      <section className="pt-2 space-y-2">
        {/* Tab Bar Header */}
        <div className="flex items-center justify-around border-b border-white/10 pb-0.5">
          {/* Tab 1: Grid */}
          <button
            type="button"
            onClick={() => setActiveTabSub('grid')}
            className={`flex-1 flex justify-center py-2 relative transition-colors ${
              activeTabSub === 'grid' ? 'text-white' : 'text-slate-500 hover:text-slate-300'
            }`}
          >
            <Grid3X3 className="w-5 h-5 stroke-[2]" />
            {activeTabSub === 'grid' && (
              <span className="absolute bottom-0 inset-x-8 h-0.5 bg-gradient-to-r from-blue-400 to-purple-500 shadow-[0_0_8px_rgba(168,85,247,0.8)] rounded-full" />
            )}
          </button>

          {/* Tab 2: Reels */}
          <button
            type="button"
            onClick={() => setActiveTabSub('reels')}
            className={`flex-1 flex justify-center py-2 relative transition-colors ${
              activeTabSub === 'reels' ? 'text-white' : 'text-slate-500 hover:text-slate-300'
            }`}
          >
            <Film className="w-5 h-5 stroke-[2]" />
            {activeTabSub === 'reels' && (
              <span className="absolute bottom-0 inset-x-8 h-0.5 bg-gradient-to-r from-blue-400 to-purple-500 shadow-[0_0_8px_rgba(236,72,153,0.8)] rounded-full" />
            )}
          </button>

          {/* Tab 3: Tagged Profile */}
          <button
            type="button"
            onClick={() => setActiveTabSub('tagged')}
            className={`flex-1 flex justify-center py-2 relative transition-colors ${
              activeTabSub === 'tagged' ? 'text-white' : 'text-slate-500 hover:text-slate-300'
            }`}
          >
            <UserCheck className="w-5 h-5 stroke-[2]" />
            {activeTabSub === 'tagged' && (
              <span className="absolute bottom-0 inset-x-8 h-0.5 bg-gradient-to-r from-blue-400 to-purple-500 shadow-[0_0_8px_rgba(168,85,247,0.8)] rounded-full" />
            )}
          </button>
        </div>

        {/* 3x3 Real User Posts Grid Content */}
        {activeTabSub === 'grid' && (() => {
          if (userPosts.length === 0) {
            return (
              <div className="py-14 text-center text-xs text-slate-400 font-medium flex flex-col items-center justify-center gap-2.5">
                <Grid3X3 className="w-8 h-8 text-slate-600" />
                <span>لا توجد منشورات لهذا الحساب بعد</span>
                {isOwnProfile && (
                  <button
                    type="button"
                    onClick={() => setIsCreatePostOpen(true)}
                    className="mt-1 px-4 py-2 rounded-xl gradient-neon text-white font-bold text-xs shadow-md hover:scale-102 transition-transform"
                  >
                    شارك منشورك الأول 🚀
                  </button>
                )}
              </div>
            );
          }

          return (
            <div className="grid grid-cols-3 gap-1.5 pt-1">
              {userPosts.map((post) => (
                <div
                  key={post.id}
                  onClick={() => setSelectedPost(post)}
                  className="aspect-square rounded-xl bg-[#100D22] border border-white/5 overflow-hidden relative group cursor-pointer hover:border-pink-500/40 transition-all shadow-sm"
                >
                  {post.mediaUrl ? (
                    post.mediaType === 'video' ? (
                      <video src={post.mediaUrl} className="w-full h-full object-cover" muted playsInline preload="metadata" />
                    ) : (
                      <img
                        src={post.mediaUrl}
                        alt=""
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                      />
                    )
                  ) : (
                    <div className="w-full h-full p-2.5 bg-gradient-to-br from-violet-950/40 to-blue-950/40 flex items-center justify-center text-center text-[10px] text-slate-200 font-medium line-clamp-3">
                      {post.content}
                    </div>
                  )}
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2 text-white text-xs font-bold">
                    <Heart className="w-4 h-4 fill-white text-pink-400" />
                    <span>{post.likesCount}</span>
                  </div>
                </div>
              ))}
            </div>
          );
        })()}

        {/* Reels Subtab */}
        {activeTabSub === 'reels' && (() => {
          const userReels = (!isOwnProfile && fetchedUserReels.length > 0)
            ? fetchedUserReels
            : reels.filter(
                (r) =>
                  r.authorId === displayUser.id ||
                  r.author?.id === displayUser.id ||
                  (r as any).user_id === displayUser.id
              );

          if (userReels.length === 0) {
            return (
              <div className="py-12 text-center text-xs text-slate-500 font-medium flex flex-col items-center justify-center gap-2">
                <Film className="w-8 h-8 text-slate-600" />
                <span>لا توجد مقاطع ريلز منشورة بعد</span>
              </div>
            );
          }

          return (
            <div className="grid grid-cols-3 gap-1.5 pt-1">
              {userReels.map((reel) => (
                <div
                  key={reel.id}
                  onClick={() => setActiveTab('reels')}
                  className="aspect-[3/4] rounded-xl bg-[#100D22] border border-white/5 overflow-hidden relative group cursor-pointer hover:border-pink-500/40 transition-all shadow-sm"
                >
                  <video
                    src={reel.videoUrl}
                    className="w-full h-full object-cover"
                    muted
                    playsInline
                    preload="metadata"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent p-2 flex items-end justify-between">
                    <div className="flex items-center gap-1 text-[10px] font-bold text-white font-mono">
                      <Film className="w-3 h-3 text-pink-400" />
                      <span>{reel.likesCount}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          );
        })()}

        {/* Tagged Subtab */}
        {activeTabSub === 'tagged' && (
          <div className="py-12 text-center text-xs text-slate-500 font-medium">
            لا توجد منشورات تمت الإشارة إليك فيها حالياً
          </div>
        )}
      </section>

      {/* Post Viewer Modal */}
      {selectedPost && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-[#120F28] border border-violet-500/30 rounded-2xl p-4 max-w-sm w-full space-y-3 relative shadow-2xl animate-in zoom-in-95 duration-150">
            <button
              type="button"
              onClick={() => setSelectedPost(null)}
              className="absolute top-3 end-3 p-1 rounded-full bg-black/50 text-slate-300 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>

            <div>
              {selectedPost.mediaUrl && (
                selectedPost.mediaType === 'video' ? (
                  <video src={selectedPost.mediaUrl} className="w-full h-64 object-cover rounded-xl" controls autoPlay />
                ) : (
                  <img src={selectedPost.mediaUrl} alt="Post preview" className="w-full h-64 object-cover rounded-xl" />
                )
              )}
              <p className="text-xs text-slate-200 mt-2 font-medium leading-relaxed">{selectedPost.content}</p>
              <div className="flex items-center justify-between pt-3 text-xs text-slate-400 font-mono">
                <span className="flex items-center gap-1 text-pink-400 font-bold">
                  <Heart className="w-4 h-4 fill-pink-400" />
                  {selectedPost.likesCount} إعجاب
                </span>
                <span>{new Date(selectedPost.createdAt || Date.now()).toLocaleDateString('ar-EG')}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
