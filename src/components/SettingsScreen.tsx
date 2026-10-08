import React, { useState } from 'react';
import { useEva } from '../context/EvaContext';
import { UserAvatar } from './UserAvatar';
import {
  ArrowRight,
  User,
  Bell,
  Wifi,
  Lock,
  Trash2,
  Info,
  HelpCircle,
  LogOut,
  Check,
  Zap,
  Edit3,
  Shield,
  MessageSquare,
  Heart,
  HardDrive,
  Copy,
  ExternalLink,
  Sparkles,
  X,
  AlertTriangle,
  Database,
  UserCheck,
} from 'lucide-react';

interface SettingsScreenProps {
  onBack: () => void;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({ onBack }) => {
  const {
    currentUser,
    users,
    switchUser,
    updateProfile,
    logout,
    showToast,
    setIsAuthModalOpen,
    setIsSupabaseModalOpen,
  } = useEva();

  if (!currentUser) return null;

  // Settings State Toggles
  const [allowDms, setAllowDms] = useState<boolean>(true);
  const [notifLikes, setNotifLikes] = useState<boolean>(true);
  const [notifComments, setNotifComments] = useState<boolean>(true);
  const [dataSaver, setDataSaver] = useState<boolean>(false);
  const [dmPermission, setDmPermission] = useState<'everyone' | 'followers' | 'none'>('everyone');

  // Edit Profile Form State
  const [usernameInput, setUsernameInput] = useState(currentUser?.username || '');
  const [bioInput, setBioInput] = useState(currentUser?.bio || '');
  const [avatarInput, setAvatarInput] = useState(currentUser?.avatar || '');
  const [isEditingProfile, setIsEditingProfile] = useState(false);

  // Modals & Confirmation dialogs
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [showRulesModal, setShowRulesModal] = useState(false);
  const [showBlockedModal, setShowBlockedModal] = useState(false);

  // Cache calculation helper
  const calculateCacheSize = (): string => {
    try {
      let totalBytes = 0;
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key) {
          totalBytes += (localStorage.getItem(key) || '').length * 2;
        }
      }
      const sizeMb = (totalBytes / (1024 * 1024)).toFixed(2);
      return `${sizeMb} MB`;
    } catch {
      return '1.8 MB';
    }
  };

  const [cacheSize, setCacheSize] = useState<string>(calculateCacheSize());

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!usernameInput.trim()) {
      showToast('يرجى إدخال اسم المستخدم', undefined, 'warning');
      return;
    }

    await updateProfile({
      username: usernameInput.trim(),
      bio: bioInput.trim(),
      avatar: avatarInput.trim() || currentUser.avatar,
    });

    setIsEditingProfile(false);
  };

  const handleClearCache = () => {
    const prevSize = cacheSize;
    try {
      localStorage.removeItem('eva_posts_cache');
      localStorage.removeItem('eva_reels_cache');
      localStorage.removeItem('eva_chat_cache');
    } catch {}
    setCacheSize('0.05 MB');
    showToast('تم مسح الذاكرة المؤقتة!', `تم تفريغ ${prevSize} وتحديث أداء التطبيق`, 'success');
  };

  const handleConfirmLogout = () => {
    setShowLogoutConfirm(false);
    logout();
    setIsAuthModalOpen(true);
  };

  return (
    <div className="w-full pb-28 pt-2 space-y-5 select-none animate-in fade-in duration-200">
      {/* Top Sticky Header */}
      <header className="sticky top-16 z-20 glass-card rounded-2xl p-3.5 border border-violet-500/25 bg-[#0C0A19]/95 backdrop-blur-2xl flex items-center justify-between gap-3 shadow-lg">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="p-2 rounded-xl bg-[#14112B] text-violet-300 hover:text-white border border-violet-500/30 hover:border-pink-500/50 transition-all active:scale-95 flex items-center justify-center shrink-0"
            title="العودة للملف الشخصي"
          >
            <ArrowRight className="w-5 h-5" />
          </button>

          <div>
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <span>إعدادات حساب إيفا</span>
              <Sparkles className="w-4 h-4 text-pink-400" />
            </h2>
            <p className="text-[10px] text-slate-400">إدارة الخصوصية، التفضيلات، والأداء</p>
          </div>
        </div>

        <span className="text-[9px] font-mono font-bold px-2.5 py-1 rounded-full bg-violet-950/80 text-violet-300 border border-violet-500/30">
          EVA v1.2.0
        </span>
      </header>

      {/* Section 1: الحساب والملف الشخصي (Account) */}
      <div className="glass-card rounded-2xl p-4 border border-violet-500/20 space-y-4 bg-[#0D0B1C]">
        <div className="flex items-center justify-between pb-2 border-b border-violet-500/15">
          <h3 className="text-xs font-bold text-white flex items-center gap-2">
            <User className="w-4 h-4 text-pink-400" />
            <span>الحساب والملف الشخصي</span>
          </h3>

          <button
            type="button"
            onClick={() => setIsEditingProfile((prev) => !prev)}
            className="text-xs font-semibold text-violet-300 hover:text-pink-300 flex items-center gap-1.5 bg-violet-950/60 px-3 py-1 rounded-xl border border-violet-500/20"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>{isEditingProfile ? 'إغلاق التعديل' : 'تعديل الملف'}</span>
          </button>
        </div>

        {/* User Card Info */}
        <div className="flex items-center gap-3">
          <UserAvatar
            name={currentUser.username}
            avatarUrl={currentUser.avatar}
            size="md"
            level={currentUser.level}
            isVerified={currentUser.isVerified}
            isVip={currentUser.isVip}
          />

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h4 className="text-xs font-bold text-white truncate">{currentUser.username}</h4>
              <span className="text-[9px] font-mono font-bold text-violet-300 bg-violet-950/80 border border-violet-500/30 px-2 py-0.5 rounded-full">
                LV{currentUser.level}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 font-mono mt-0.5">{currentUser.handle}</p>
            <p className="text-[11px] text-slate-300 mt-1 line-clamp-1">{currentUser.bio || 'لا توجد نبذة تعريفية بعد'}</p>
          </div>
        </div>

        {/* Inline Edit Profile Form */}
        {isEditingProfile && (
          <form onSubmit={handleSaveProfile} className="mt-3 p-3.5 rounded-2xl bg-[#121026] border border-violet-500/30 space-y-3 animate-in fade-in duration-150">
            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">اسم المستخدم:</label>
              <input
                type="text"
                value={usernameInput}
                onChange={(e) => setUsernameInput(e.target.value)}
                className="w-full bg-[#181432] border border-violet-500/30 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-pink-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">النبذة التعريفية (Bio):</label>
              <textarea
                value={bioInput}
                onChange={(e) => setBioInput(e.target.value)}
                rows={2}
                className="w-full bg-[#181432] border border-violet-500/30 rounded-xl p-3 text-xs text-white focus:outline-none focus:border-pink-500 resize-none"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">رابط صورة الملف الشخصي (Avatar URL):</label>
              <input
                type="text"
                value={avatarInput}
                onChange={(e) => setAvatarInput(e.target.value)}
                placeholder="https://..."
                className="w-full bg-[#181432] border border-violet-500/30 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-pink-500 font-mono text-[11px]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsEditingProfile(false)}
                className="px-3 py-1.5 rounded-xl text-xs text-slate-400 hover:text-white"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-xl text-xs font-bold gradient-neon text-white shadow-md flex items-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                <span>حفظ التغيرات</span>
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Section 2: الإشعارات والتفضيلات (Preferences & Toggles) */}
      <div className="glass-card rounded-2xl p-4 border border-violet-500/20 space-y-3.5 bg-[#0D0B1C]">
        <h3 className="text-xs font-bold text-white pb-2 border-b border-violet-500/15 flex items-center gap-2">
          <Bell className="w-4 h-4 text-blue-400" />
          <span>الإشعارات والتفضيلات</span>
        </h3>

        {/* Toggles List */}
        <div className="space-y-3 divide-y divide-violet-500/10">
          {/* Direct Messages Notifs */}
          <div className="flex items-center justify-between pt-1">
            <div className="flex items-center gap-2.5">
              <MessageSquare className="w-4 h-4 text-violet-400 shrink-0" />
              <div>
                <div className="text-xs font-bold text-white">إشعارات الرسائل المباشرة</div>
                <div className="text-[10px] text-slate-400">تنبيه فوري عند استلام رسائل خاصة من الأعضاء</div>
              </div>
            </div>

            {/* Neon Toggle */}
            <button
              type="button"
              onClick={() => setAllowDms((prev) => !prev)}
              className={`w-11 h-6 rounded-full p-1 transition-colors duration-200 shrink-0 ${
                allowDms ? 'bg-gradient-to-r from-violet-600 to-pink-600 shadow-[0_0_12px_rgba(236,72,153,0.5)]' : 'bg-slate-800'
              }`}
            >
              <div
                className={`w-4 h-4 rounded-full bg-white transition-transform duration-200 shadow-md ${
                  allowDms ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Likes Notifs */}
          <div className="flex items-center justify-between pt-3">
            <div className="flex items-center gap-2.5">
              <Heart className="w-4 h-4 text-rose-400 shrink-0" />
              <div>
                <div className="text-xs font-bold text-white">إشعارات الإعجابات والتفاعلات</div>
                <div className="text-[10px] text-slate-400">تنبيه عند إعجاب الأعضاء بمنشوراتك أو الريلز</div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setNotifLikes((prev) => !prev)}
              className={`w-11 h-6 rounded-full p-1 transition-colors duration-200 shrink-0 ${
                notifLikes ? 'bg-gradient-to-r from-violet-600 to-pink-600 shadow-[0_0_12px_rgba(236,72,153,0.5)]' : 'bg-slate-800'
              }`}
            >
              <div
                className={`w-4 h-4 rounded-full bg-white transition-transform duration-200 shadow-md ${
                  notifLikes ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Comments Notifs */}
          <div className="flex items-center justify-between pt-3">
            <div className="flex items-center gap-2.5">
              <MessageSquare className="w-4 h-4 text-emerald-400 shrink-0" />
              <div>
                <div className="text-xs font-bold text-white">إشعارات التعليقات والردود</div>
                <div className="text-[10px] text-slate-400">إشعارك عند إضافة تعليق جديد على محتواك</div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setNotifComments((prev) => !prev)}
              className={`w-11 h-6 rounded-full p-1 transition-colors duration-200 shrink-0 ${
                notifComments ? 'bg-gradient-to-r from-violet-600 to-pink-600 shadow-[0_0_12px_rgba(236,72,153,0.5)]' : 'bg-slate-800'
              }`}
            >
              <div
                className={`w-4 h-4 rounded-full bg-white transition-transform duration-200 shadow-md ${
                  notifComments ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Data Saver Mode */}
          <div className="flex items-center justify-between pt-3">
            <div className="flex items-center gap-2.5">
              <Wifi className="w-4 h-4 text-amber-400 shrink-0" />
              <div>
                <div className="text-xs font-bold text-white">خيار توفير البيانات (Data Saver)</div>
                <div className="text-[10px] text-slate-400">تقليل استهلاك الإنترنت للريلز والصور عالية الدقة</div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setDataSaver((prev) => !prev)}
              className={`w-11 h-6 rounded-full p-1 transition-colors duration-200 shrink-0 ${
                dataSaver ? 'bg-gradient-to-r from-amber-500 to-pink-600 shadow-[0_0_12px_rgba(245,158,11,0.5)]' : 'bg-slate-800'
              }`}
            >
              <div
                className={`w-4 h-4 rounded-full bg-white transition-transform duration-200 shadow-md ${
                  dataSaver ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>
      </div>

      {/* Section 3: الخصوصية والأمان (Privacy & Security) */}
      <div className="glass-card rounded-2xl p-4 border border-violet-500/20 space-y-3.5 bg-[#0D0B1C]">
        <h3 className="text-xs font-bold text-white pb-2 border-b border-violet-500/15 flex items-center gap-2">
          <Lock className="w-4 h-4 text-purple-400" />
          <span>الخصوصية والأمان</span>
        </h3>

        <div className="space-y-3">
          {/* DM Permissions Selection */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-white">من يمكنه إرسال رسائل خاصة لك:</div>
              <div className="text-[10px] text-slate-400">التحكم في المراسلات المباشرة الواردة</div>
            </div>

            <select
              value={dmPermission}
              onChange={(e) => setDmPermission(e.target.value as any)}
              className="bg-[#161330] border border-violet-500/30 rounded-xl px-3 py-1.5 text-xs text-violet-200 focus:outline-none"
            >
              <option value="everyone">الجميع في المنصة</option>
              <option value="followers">المتابعون فقط</option>
              <option value="none">لا أحد (إغلاق الرسائل)</option>
            </select>
          </div>

          {/* Blocked Accounts Option */}
          <div className="pt-2 border-t border-violet-500/10 flex items-center justify-between">
            <div>
              <div className="text-xs font-bold text-white">الحسابات المحظورة</div>
              <div className="text-[10px] text-slate-400">إدارة القائمة السوداء والمستخدمين المكتومين</div>
            </div>

            <button
              type="button"
              onClick={() => setShowBlockedModal(true)}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#15122C] text-slate-300 hover:text-white border border-violet-500/20"
            >
              عرض القائمة
            </button>
          </div>
        </div>
      </div>

      {/* Section 4: النظام والأداء (App & Performance) */}
      <div className="glass-card rounded-2xl p-4 border border-violet-500/20 space-y-3.5 bg-[#0D0B1C]">
        <h3 className="text-xs font-bold text-white pb-2 border-b border-violet-500/15 flex items-center gap-2">
          <HardDrive className="w-4 h-4 text-cyan-400" />
          <span>النظام والأداء</span>
        </h3>

        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs font-bold text-white flex items-center gap-2">
              <span>مسح الذاكرة المؤقتة (Clear Cache)</span>
              <span className="px-2 py-0.2 rounded-full text-[9px] font-mono font-bold bg-cyan-950 text-cyan-300 border border-cyan-500/30">
                {cacheSize}
              </span>
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5">حذف الصور والبيانات المؤقتة لتسريع واستقرار التطبيق</div>
          </div>

          <button
            type="button"
            onClick={handleClearCache}
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-violet-950/80 text-violet-200 hover:text-white border border-violet-500/30 hover:border-pink-500/50 transition-all flex items-center gap-1.5 shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5 text-pink-400" />
            <span>مسح الذاكرة</span>
          </button>
        </div>
      </div>

      {/* Section 6: المزود والبيانات السحابية */}
      <div className="glass-card rounded-2xl p-4 border border-violet-500/20 space-y-3 bg-[#0D0B1C]">
        <h3 className="text-xs font-bold text-white pb-2 border-b border-violet-500/15 flex items-center gap-2">
          <Database className="w-4 h-4 text-blue-400" />
          <span>المزود والبيانات السحابية</span>
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setIsSupabaseModalOpen(true)}
            className="p-3 rounded-xl bg-[#14112B] border border-violet-500/15 hover:border-violet-500/35 text-start flex items-center gap-2.5 transition-colors"
          >
            <Database className="w-4 h-4 text-blue-400 shrink-0" />
            <div>
              <div className="text-xs font-bold text-white">إعدادات قاعدة بيانات Supabase</div>
              <div className="text-[10px] text-slate-400">ربط وتخصيص السحابة مباشرة</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setIsAuthModalOpen(true)}
            className="p-3 rounded-xl bg-[#14112B] border border-violet-500/15 hover:border-violet-500/35 text-start flex items-center gap-2.5 transition-colors"
          >
            <UserCheck className="w-4 h-4 text-pink-400 shrink-0" />
            <div>
              <div className="text-xs font-bold text-white">تسجيل دخول / حساب جديد</div>
              <div className="text-[10px] text-slate-400">إنشاء حساب أو تسجيل الدخول</div>
            </div>
          </button>
        </div>
      </div>

      {/* Prominent Red Log Out Button */}
      <div className="pt-2">
        <button
          type="button"
          onClick={() => setShowLogoutConfirm(true)}
          className="w-full py-3.5 rounded-2xl font-bold text-xs bg-gradient-to-r from-rose-950/80 via-rose-900/60 to-rose-950/80 text-rose-300 hover:text-white border border-rose-500/40 hover:border-rose-500 shadow-lg shadow-rose-950/50 transition-all active:scale-[0.99] flex items-center justify-center gap-2"
        >
          <LogOut className="w-4 h-4 stroke-[2.5]" />
          <span>تسجيل الخروج من الحساب</span>
        </button>
      </div>

      {/* Confirmation Modal for Log Out */}
      {showLogoutConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-150">
          <div className="w-full max-w-sm glass-card rounded-3xl p-5 border border-rose-500/40 bg-[#0E0B1A] shadow-2xl space-y-4 text-center">
            <div className="w-12 h-12 rounded-2xl bg-rose-950/60 border border-rose-500/40 text-rose-400 flex items-center justify-center mx-auto shadow-inner">
              <AlertTriangle className="w-6 h-6" />
            </div>

            <div>
              <h3 className="text-sm font-bold text-white">تسجيل الخروج</h3>
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                هل أنت متأكد من رغبتك في تسجيل الخروج من حساب <span className="text-pink-300 font-bold">{currentUser?.username || ''}</span>؟
              </p>
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowLogoutConfirm(false)}
                className="flex-1 py-2.5 rounded-2xl text-xs font-bold bg-[#14112B] text-slate-300 hover:text-white border border-violet-500/20"
              >
                إلغاء
              </button>

              <button
                type="button"
                onClick={handleConfirmLogout}
                className="flex-1 py-2.5 rounded-2xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white shadow-md shadow-rose-600/30 transition-all"
              >
                نعم، تسجيل الخروج
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rules Modal */}
      {showRulesModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-150">
          <div className="w-full max-w-md glass-card rounded-3xl p-5 border border-violet-500/30 bg-[#0C0A1A] shadow-2xl space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-violet-500/20">
              <h3 className="text-xs font-bold text-white flex items-center gap-2">
                <Shield className="w-4 h-4 text-pink-400" />
                <span>قوانين وشروط مجتمع EVA Social</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowRulesModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs text-slate-300 space-y-2.5 leading-relaxed max-h-72 overflow-y-auto pr-1">
              <p>1. الاحترام المتبادل بين جميع أعضاء المجتمع والابتعاد عن الكراهية أو التنمر.</p>
              <p>2. عدم نشر أي محتوى إباحي أو مخالف للأنظمة والقوانين.</p>
              <p>3. يمنع منعا باتا الرسائل العشوائية (Spam) أو الإعلانات غير المصرح بها.</p>
              <p>4. نحرص على حماية الخصوصية ومنع مشاركة البيانات الشخصية للأخرين.</p>
            </div>

            <button
              type="button"
              onClick={() => setShowRulesModal(false)}
              className="w-full py-2 rounded-xl text-xs font-bold gradient-neon text-white mt-2"
            >
              فهمت وأوافق على القوانين
            </button>
          </div>
        </div>
      )}

      {/* Blocked Accounts Modal */}
      {showBlockedModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-150">
          <div className="w-full max-w-sm glass-card rounded-3xl p-5 border border-violet-500/30 bg-[#0C0A1A] shadow-2xl space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-violet-500/20">
              <h3 className="text-xs font-bold text-white flex items-center gap-2">
                <Lock className="w-4 h-4 text-pink-400" />
                <span>الحسابات المحظورة</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowBlockedModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="py-8 text-center text-xs text-slate-400">
              لا توجد حسابات محظورة حالياً في قائمتك.
            </div>

            <button
              type="button"
              onClick={() => setShowBlockedModal(false)}
              className="w-full py-2 rounded-xl text-xs font-bold bg-[#15122C] text-slate-200"
            >
              إغلاق
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
