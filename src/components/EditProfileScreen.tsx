import React, { useState, useRef, useEffect } from 'react';
import { useEva } from '../context/EvaContext';
import { UserAvatar } from './UserAvatar';
import {
  ArrowRight,
  Camera,
  Image as ImageIcon,
  Check,
  AlertCircle,
  Loader2,
  Sparkles,
  ShieldAlert,
  Info,
} from 'lucide-react';

interface EditProfileScreenProps {
  onBack: () => void;
}

export const EditProfileScreen: React.FC<EditProfileScreenProps> = ({ onBack }) => {
  const { currentUser, updateProfile, showToast, supabaseConfig } = useEva();

  if (!currentUser) return null;

  const [displayName, setDisplayName] = useState(currentUser.username || '');
  const [handle, setHandle] = useState(
    (currentUser.handle || '').replace(/^@/, '')
  );
  const [bio, setBio] = useState(currentUser.bio || '');
  const [previewAvatar, setPreviewAvatar] = useState<string | null>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [handleError, setHandleError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Rate Limiting (3 Edits per 6 Days / 144 Hours)
  const EDIT_LIMIT = 3;
  const WINDOW_MS = 6 * 24 * 60 * 60 * 1000; // 6 days in ms

  const getEditHistory = (): number[] => {
    try {
      const stored = localStorage.getItem(`eva_profile_edits_${currentUser.id}`);
      if (!stored) return [];
      const parsed: number[] = JSON.parse(stored);
      const now = Date.now();
      return parsed.filter((timestamp) => now - timestamp < WINDOW_MS);
    } catch {
      return [];
    }
  };

  const [recentEdits, setRecentEdits] = useState<number[]>(getEditHistory());
  const editsRemaining = Math.max(0, EDIT_LIMIT - recentEdits.length);
  const isLimitReached = recentEdits.length >= EDIT_LIMIT;

  // Calculate remaining time for reset if limit is reached
  const getNextResetTimeFormatted = (): string => {
    if (recentEdits.length === 0) return '';
    const oldest = Math.min(...recentEdits);
    const resetTimestamp = oldest + WINDOW_MS;
    const diffMs = Math.max(0, resetTimestamp - Date.now());
    const hours = Math.floor(diffMs / (1000 * 60 * 60));
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    if (days > 0) {
      return `${days} يوم و ${remHours} ساعة`;
    }
    return `${hours} ساعة`;
  };

  // Validate Username Handle
  const handleHandleChange = (value: string) => {
    const sanitized = value.replace(/[^a-zA-Z0-9_]/g, '');
    setHandle(sanitized);

    if (value !== sanitized) {
      setHandleError('اسم المستخدم يمكن أن يحتوي فقط على أحرف إنجليزية، أرقام، وشحطة سفلية (_)');
    } else if (sanitized.length < 3) {
      setHandleError('يجب أن يتكون اسم المستخدم من 3 أحرف على الأقل');
    } else {
      setHandleError(null);
    }
  };

  // Gallery Image Picker Trigger
  const handleTriggerGalleryPicker = () => {
    fileInputRef.current?.click();
  };

  // Handle Photo File Selection from Gallery
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showToast('يرجى اختيار ملف صورة صالحة', undefined, 'warning');
      return;
    }

    setAvatarFile(file);

    // Instant Local Live Preview
    const reader = new FileReader();
    reader.onload = (event) => {
      if (event.target?.result) {
        setPreviewAvatar(event.target.result as string);
      }
    };
    reader.readAsDataURL(file);
  };

  // Submit & Save Changes
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();

    const isNameOrHandleChanged =
      displayName.trim() !== currentUser.username ||
      `@${handle.trim()}` !== currentUser.handle;

    // Enforce 3 edits limit rule if changing name/handle
    if (isNameOrHandleChanged && isLimitReached) {
      showToast(
        'تم استنفاد محاولات التعديل',
        `يمكنك تعديل اليوزر والاسم مجدداً بعد ${getNextResetTimeFormatted()}`,
        'error'
      );
      return;
    }

    if (handleError) {
      showToast('خطأ في اسم المستخدم', handleError, 'warning');
      return;
    }

    setIsSaving(true);

    try {
      let finalAvatarUrl = currentUser.avatar;

      // Handle Image Upload if new image was chosen
      if (previewAvatar) {
        finalAvatarUrl = previewAvatar;
      }

      // Update Profile state in Context & Supabase
      await updateProfile({
        username: displayName.trim() || currentUser.username,
        handle: handle.trim() ? `@${handle.trim()}` : currentUser.handle,
        bio: bio.trim(),
        avatar: finalAvatarUrl,
      });

      // Record edit timestamp if name/handle was changed
      if (isNameOrHandleChanged) {
        const updatedHistory = [...recentEdits, Date.now()];
        localStorage.setItem(
          `eva_profile_edits_${currentUser.id}`,
          JSON.stringify(updatedHistory)
        );
        setRecentEdits(updatedHistory);
      }

      showToast('تم تحديث بياناتك بنجاح ✨', undefined, 'success');
      onBack();
    } catch {
      showToast('حدث خطأ أثناء حفظ البيانات', 'تأكد من الاتصال بالإنترنت ورابط الصورة', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="w-full min-h-screen bg-[#07060D] text-slate-100 flex flex-col pt-3 pb-24 px-3 sm:px-4 space-y-5 select-none animate-in fade-in duration-200">
      {/* 1. TOP HEADER (RTL Layout) */}
      <header className="sticky top-0 z-30 w-full glass-card rounded-2xl p-3 border border-violet-500/25 bg-[#0C0A19]/95 backdrop-blur-2xl flex items-center justify-between gap-3 shadow-lg">
        {/* Right Corner in RTL: Cancel / Back Button */}
        <button
          type="button"
          onClick={onBack}
          disabled={isSaving}
          className="p-2 rounded-xl bg-[#14112B] text-slate-300 hover:text-white border border-violet-500/30 hover:border-pink-500/50 transition-all active:scale-95 flex items-center justify-center shrink-0 disabled:opacity-50"
          title="إلغاء والعودة"
        >
          <ArrowRight className="w-5 h-5" />
        </button>

        {/* Center Title */}
        <h2 className="text-sm font-bold text-white tracking-tight flex items-center gap-1.5">
          <span>تعديل الملف الشخصي</span>
        </h2>

        {/* Left Corner in RTL: Glowing Save Button */}
        <button
          type="button"
          onClick={handleSave}
          disabled={isSaving || (isLimitReached && (displayName !== currentUser.username || `@${handle}` !== currentUser.handle))}
          className="px-4 py-2 rounded-xl text-xs font-bold text-white gradient-neon shadow-md shadow-purple-600/40 hover:scale-105 active:scale-95 transition-all border border-white/20 flex items-center gap-1.5 disabled:opacity-50 disabled:scale-100 shrink-0"
        >
          {isSaving ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>جاري الحفظ...</span>
            </>
          ) : (
            <>
              <Check className="w-3.5 h-3.5 stroke-[3]" />
              <span>حفظ</span>
            </>
          )}
        </button>
      </header>

      {/* 2. GALLERY PHOTO PICKER SECTION */}
      <section className="glass-card rounded-2xl p-5 border border-violet-500/20 bg-gradient-to-b from-[#13102B] to-[#0A0918] flex flex-col items-center justify-center text-center space-y-3 relative overflow-hidden">
        <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-blue-500 via-purple-500 to-pink-500" />

        {/* Hidden File Input for Device Gallery Only */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleFileSelect}
        />

        {/* Avatar Ring Preview */}
        <div className="relative group cursor-pointer" onClick={handleTriggerGalleryPicker}>
          <div className="p-[3px] rounded-full bg-gradient-to-tr from-cyan-400 via-violet-500 to-pink-500 shadow-[0_0_25px_rgba(168,85,247,0.5)] transition-transform group-hover:scale-105">
            <UserAvatar
              name={displayName || currentUser.username}
              avatarUrl={previewAvatar || currentUser.avatar}
              size="xl"
            />
          </div>

          {/* Floating Camera Overlay Badge */}
          <div className="absolute bottom-0 end-0 p-2 rounded-full gradient-neon text-white border-2 border-[#07060D] shadow-lg shadow-purple-900/80 group-hover:scale-110 transition-transform">
            <Camera className="w-4 h-4" />
          </div>
        </div>

        {/* Change Photo Button */}
        <div>
          <button
            type="button"
            onClick={handleTriggerGalleryPicker}
            className="text-xs font-bold text-violet-300 hover:text-pink-300 flex items-center gap-1.5 bg-violet-950/60 hover:bg-violet-900/80 px-4 py-2 rounded-xl border border-violet-500/30 transition-all shadow-xs"
          >
            <ImageIcon className="w-4 h-4 text-pink-400" />
            <span>تغيير الصورة الشخصية من المعرض</span>
          </button>
          <p className="text-[10px] text-slate-400 mt-1">
            اختر صورة من استوديو جوالك ليتم تحديثها فوراً
          </p>
        </div>
      </section>

      {/* 3. FORM FIELDS & RATE LIMIT GUARDIAN */}
      <form onSubmit={handleSave} className="space-y-4">
        {/* Rate Limit Info Card */}
        <div className={`p-3.5 rounded-2xl border text-xs space-y-1.5 transition-all ${
          isLimitReached
            ? 'bg-rose-950/40 border-rose-500/40 text-rose-200'
            : 'bg-[#100D26] border-violet-500/25 text-slate-300'
        }`}>
          <div className="flex items-center justify-between font-bold">
            <span className="flex items-center gap-1.5">
              <ShieldAlert className={`w-4 h-4 ${isLimitReached ? 'text-rose-400 animate-pulse' : 'text-amber-400'}`} />
              <span>سياسة تعديل اسم المستخدم</span>
            </span>
            <span className={`px-2 py-0.5 rounded-full font-mono font-extrabold text-[10px] ${
              isLimitReached ? 'bg-rose-900 text-rose-200' : 'bg-violet-900/80 text-violet-200'
            }`}>
              المتبقي: {editsRemaining} / {EDIT_LIMIT}
            </span>
          </div>

          <p className="text-[11px] text-slate-300 leading-relaxed">
            يحق لك تغيير اسم المستخدم والاسم الكامل {EDIT_LIMIT} مرات كحد أقصى خلال نافذة 6 أيام (144 ساعة).
          </p>

          {isLimitReached && (
            <div className="pt-1 text-[11px] font-bold text-rose-300 flex items-center gap-1">
              <Info className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              <span>
                استنفدت المحاولات الـ 3. ينتهي الإغلاق بعد: {getNextResetTimeFormatted()}
              </span>
            </div>
          )}
        </div>

        {/* Display Name Field */}
        <div className="glass-card p-4 rounded-2xl border border-violet-500/20 space-y-1.5">
          <label className="block text-xs font-bold text-white">الاسم الكامل (Display Name):</label>
          <input
            type="text"
            value={displayName}
            disabled={isLimitReached && displayName !== currentUser.username}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="ادخل اسمك الكامل..."
            className="w-full bg-[#120F2A] border border-violet-500/30 focus:border-pink-500 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:outline-none transition-colors disabled:opacity-50"
          />
        </div>

        {/* Username Handle Field */}
        <div className="glass-card p-4 rounded-2xl border border-violet-500/20 space-y-1.5">
          <label className="block text-xs font-bold text-white">اسم المستخدم (@Username):</label>
          <div className="relative">
            <span className="absolute start-3 top-1/2 -translate-y-1/2 text-slate-400 font-mono text-xs">@</span>
            <input
              type="text"
              value={handle}
              disabled={isLimitReached && `@${handle}` !== currentUser.handle}
              onChange={(e) => handleHandleChange(e.target.value)}
              placeholder="username"
              className="w-full bg-[#120F2A] border border-violet-500/30 focus:border-pink-500 rounded-xl ps-8 pe-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:outline-none font-mono transition-colors disabled:opacity-50"
            />
          </div>
          {handleError ? (
            <p className="text-[10px] text-rose-400 font-medium flex items-center gap-1 mt-1">
              <AlertCircle className="w-3 h-3 shrink-0" />
              <span>{handleError}</span>
            </p>
          ) : (
            <p className="text-[10px] text-slate-400 mt-1">
              يُسمح بالأحرف الإنجليزية والأرقام والشحطة السفلية (_)
            </p>
          )}
        </div>

        {/* Bio Field */}
        <div className="glass-card p-4 rounded-2xl border border-violet-500/20 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-bold text-white">
            <label>النبذة التعريفية (Bio):</label>
            <span className={`text-[10px] font-mono ${bio.length > 150 ? 'text-rose-400' : 'text-slate-400'}`}>
              {bio.length} / 150
            </span>
          </div>
          <textarea
            value={bio}
            onChange={(e) => setBio(e.target.value.slice(0, 150))}
            placeholder="اكتب نبذة مميزة عنك في مجتمع إيفا النيوني..."
            rows={3}
            className="w-full bg-[#120F2A] border border-violet-500/30 focus:border-pink-500 rounded-xl p-3 text-xs text-white placeholder:text-slate-500 focus:outline-none transition-colors resize-none leading-relaxed"
          />
        </div>
      </form>
    </div>
  );
};
