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
  ShieldAlert,
  Info,
} from 'lucide-react';
import { getSupabaseClient, isValidUuid, SESSION_KEY, saveStoredSessionUser } from '../lib/supabase';
import { saveProfileToPublicProfiles, syncAuthSessionMetadata } from '../lib/profileSync';
import { safeResilientUpdate } from '../lib/supabaseResilience';
import {
  uploadAvatarToCloudinary,
  ensureCloudinaryUrl,
  optimizeCloudinaryAvatarUrl,
  stripBase64Url,
} from '../services/cloudinaryService';
import {
  upsertProfileWithEmail,
  isOfficialEvaEmail,
  dispatchOfficialEvaProfileUpdate,
} from '../context/EvaProfileContext';
import {
  moderateMediaBeforeUpload,
  MEDIA_MODERATION_CHECKING_LABEL,
} from '../lib/mediaModeration';

interface EditProfileScreenProps {
  onBack: () => void;
  currentUser?: any;
}

export const EditProfileScreen: React.FC<EditProfileScreenProps> = ({ onBack, currentUser: propUser }) => {
  const {
    currentUser: contextUser,
    setCurrentUser,
    setUsers,
    setReels,
    setPosts,
    showToast,
  } = useEva();

  // Guard against null user states
  const currentUser = propUser || contextUser || {};

  const [name, setName] = useState<string>(
    currentUser?.name || currentUser?.displayName || currentUser?.username || ''
  );
  const [username, setUsername] = useState<string>(
    (currentUser?.handle ? currentUser.handle.replace(/^@/, '') : '') || currentUser?.username || ''
  );
  const [bio, setBio] = useState<string>(currentUser?.bio || '');
  const [avatarUrl, setAvatarUrl] = useState<string>(
    currentUser?.avatar || currentUser?.avatar_url || currentUser?.photoURL || currentUser?.avatarUrl || ''
  );

  const [previewAvatar, setPreviewAvatar] = useState<string | null>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isModeratingAvatar, setIsModeratingAvatar] = useState(false);
  const [handleError, setHandleError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync the input states inside a useEffect whenever the active user data changes
  useEffect(() => {
    if (currentUser && Object.keys(currentUser).length > 0) {
      setName(currentUser?.name || currentUser?.displayName || currentUser?.username || '');
      setUsername((currentUser?.handle ? currentUser.handle.replace(/^@/, '') : '') || currentUser?.username || '');
      setBio(currentUser?.bio || '');
      setAvatarUrl(currentUser?.avatar || currentUser?.avatar_url || currentUser?.photoURL || currentUser?.avatarUrl || '');
      setPreviewAvatar(null);
      setAvatarFile(null);
      setHandleError(null);
    }
  }, [currentUser?.id, currentUser?.username, currentUser?.name, currentUser?.avatar, currentUser?.photoURL, currentUser?.bio]);

  // Rate Limiting (3 Edits per 6 Days / 144 Hours)
  const EDIT_LIMIT = 3;
  const WINDOW_MS = 6 * 24 * 60 * 60 * 1000; // 6 days in ms

  const getEditHistory = (): number[] => {
    try {
      if (!currentUser?.id) return [];
      const stored = localStorage.getItem(`eva_profile_edits_${currentUser.id}`);
      if (!stored) return [];
      const parsed: number[] = JSON.parse(stored);
      const now = Date.now();
      return parsed.filter((timestamp) => now - timestamp < WINDOW_MS);
    } catch {
      return [];
    }
  };

  const [recentEdits, setRecentEdits] = useState<number[]>(() => getEditHistory());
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
    const sanitized = value.replace(/[^a-zA-Z0-9._]/g, '').toLowerCase();
    setUsername(sanitized);

    if (value !== sanitized) {
      setHandleError('اسم المستخدم يمكن أن يحتوي فقط على أحرف إنجليزية، أرقام، (_) و (.)');
    } else if (sanitized.length < 3) {
      setHandleError('يجب أن يتكون اسم المستخدم من 3 أحرف على الأقل');
    } else {
      setHandleError(null);
    }
  };

  // Handle Photo File Selection from Gallery
  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showToast('يرجى اختيار ملف صورة صالح', undefined, 'warning');
      e.target.value = '';
      return;
    }

    setIsModeratingAvatar(true);
    const modResult = await moderateMediaBeforeUpload(file, 'avatar');
    setIsModeratingAvatar(false);
    if (modResult.decision !== 'approve') {
      e.target.value = '';
      setAvatarFile(null);
      setPreviewAvatar(null);
      showToast(
        modResult.reason_ar || 'تم رفض الصورة لأنها تخالف سياسة المحتوى',
        undefined,
        'error'
      );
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
  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    const currentDisplayName = currentUser?.name || currentUser?.displayName || currentUser?.username || '';
    const currentHandleClean =
      (currentUser?.handle ? currentUser.handle.replace(/^@/, '') : '') || currentUser?.username || '';

    const isNameOrHandleChanged =
      name.trim() !== currentDisplayName ||
      username.trim() !== currentHandleClean;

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
      const uid = currentUser?.id || currentUser?.uid;
      if (!uid) {
        throw new Error('لم يتم العثور على معرّف المستخدم');
      }

      const cleanUsername = username.trim().replace(/^@+/, '').replace(/[^a-zA-Z0-9._]/g, '').toLowerCase();
      if (cleanUsername.length < 3 || !/^[a-zA-Z0-9._]+$/.test(cleanUsername)) {
        throw new Error('يجب أن يتكون اسم المستخدم من 3 أحرف إنجليزية أو أرقام على الأقل (يُسمح بـ _ و . فقط)');
      }
      const cleanName = name.trim() || cleanUsername;
      const cleanHandle = `@${cleanUsername}`;
      const cleanBio = bio.trim();

      const supabase = getSupabaseClient();

      // 1. Check uniqueness in eva_users if username/handle changed
      if (supabase && cleanUsername.toLowerCase() !== currentHandleClean.toLowerCase()) {
        const { data: existingHandles } = await supabase
          .from('eva_users')
          .select('id, handle, username')
          .neq('id', String(uid))
          .or(`handle.ilike.${cleanHandle},username.ilike.${cleanUsername}`)
          .limit(5);

        if (existingHandles && existingHandles.length > 0) {
          throw new Error('اسم المستخدم (@username) مستخدم بالفعل، يرجى اختيار اسم آخر');
        }
      }

      // 2. Fast Image Upload via Cloudinary (Compress max 400x400px, JPEG 0.8 + f_auto,q_auto,w_300,h_300,c_fill)
      let finalAvatarUrl = stripBase64Url(avatarUrl);

      if (avatarFile) {
        setIsModeratingAvatar(true);
        const modResult = await moderateMediaBeforeUpload(avatarFile, 'avatar');
        setIsModeratingAvatar(false);
        if (modResult.decision !== 'approve') {
          setAvatarFile(null);
          setPreviewAvatar(null);
          if (fileInputRef.current) fileInputRef.current.value = '';
          showToast(
            modResult.reason_ar || 'تم رفض الصورة لأنها تخالف سياسة المحتوى',
            undefined,
            'error'
          );
          setIsSaving(false);
          return;
        }
        finalAvatarUrl = await uploadAvatarToCloudinary(avatarFile);
        setAvatarUrl(finalAvatarUrl);
      } else if (avatarUrl && (avatarUrl.startsWith('data:') || avatarUrl.startsWith('blob:'))) {
        const uploadedUrl = await ensureCloudinaryUrl(avatarUrl, 'image');
        finalAvatarUrl = optimizeCloudinaryAvatarUrl(uploadedUrl);
        setAvatarUrl(finalAvatarUrl);
      } else if (finalAvatarUrl) {
        finalAvatarUrl = optimizeCloudinaryAvatarUrl(finalAvatarUrl);
      }

      // Strictly ensure no Base64 or blob URL is ever stored in the database
      finalAvatarUrl = stripBase64Url(finalAvatarUrl);

      // 3. Save Profile Data to eva_users
      if (supabase) {
        const fullUpdatePayload: Record<string, any> = {
          username: cleanName,
          name: cleanName,
          handle: cleanHandle,
          bio: cleanBio,
          avatar: finalAvatarUrl || null,
          avatar_url: finalAvatarUrl || null,
        };

        let { error: updateErr } = await supabase
          .from('eva_users')
          .update(fullUpdatePayload)
          .eq('id', String(uid));

        // Adaptive fallback if eva_users only has the standard columns (username, handle, bio, avatar)
        if (updateErr) {
          const corePayload: Record<string, any> = {
            username: cleanName,
            handle: cleanHandle,
            bio: cleanBio,
            avatar: finalAvatarUrl || null,
          };

          const retry = await supabase
            .from('eva_users')
            .update(corePayload)
            .eq('id', String(uid));

          updateErr = retry.error;

          if (updateErr) {
            const upsertRes = await supabase
              .from('eva_users')
              .upsert(
                {
                  id: String(uid),
                  ...corePayload,
                },
                { onConflict: 'id' }
              );
            updateErr = upsertRes.error;
          }
        }

        if (updateErr) {
          console.error('Supabase eva_users update error:', updateErr);
          throw new Error(updateErr.message || 'تعذر حفظ التعديلات في قاعدة البيانات');
        }

        await saveProfileToPublicProfiles(supabase, {
          id: String(uid),
          username: cleanUsername,
          full_name: cleanName,
          email: currentUser?.email || null,
          avatar_url: finalAvatarUrl || null,
          bio: cleanBio,
        });

        await syncAuthSessionMetadata(supabase, {
          full_name: cleanName,
          username: cleanUsername,
          avatar_url: finalAvatarUrl || null,
        });

        if (isOfficialEvaEmail(currentUser?.email)) {
          dispatchOfficialEvaProfileUpdate({
            id: String(uid),
            name: cleanName,
            username: cleanUsername,
            avatar: finalAvatarUrl || null,
            bio: cleanBio,
          });
        }

        // 4. Sync Across Reels, Comments, Posts & Notifications in the background (No Stale Data)
        void (async () => {
          const tasks: Promise<any>[] = [
            safeResilientUpdate(
              supabase,
              'eva_reels',
              {
                user_name: cleanName,
                user_avatar: finalAvatarUrl || null,
              },
              'user_id',
              String(uid)
            ),
            safeResilientUpdate(
              supabase,
              'reels',
              {
                user_name: cleanName,
                user_avatar: finalAvatarUrl || null,
              },
              'user_id',
              String(uid)
            ),
            safeResilientUpdate(
              supabase,
              'eva_comments',
              {
                username: cleanName,
                user_name: cleanName,
                author_name: cleanName,
                avatar_url: finalAvatarUrl || null,
                user_avatar: finalAvatarUrl || null,
                author_avatar: finalAvatarUrl || null,
              },
              'user_id',
              String(uid)
            ),
            safeResilientUpdate(
              supabase,
              'eva_posts',
              {
                author_name: cleanName,
                author_avatar: finalAvatarUrl || null,
              },
              'author_id',
              String(uid)
            ),
          ];

          if (isValidUuid(String(uid))) {
            tasks.push(
              safeResilientUpdate(
                supabase,
                'eva_notifications',
                {
                  actor_name: cleanName,
                  actor_avatar: finalAvatarUrl || null,
                },
                'actor_id',
                String(uid)
              )
            );
          }

          await Promise.allSettled(tasks);
        })();
      }

      // Record edit timestamp if name/handle was changed
      if (isNameOrHandleChanged && currentUser?.id) {
        const updatedHistory = [...recentEdits, Date.now()];
        localStorage.setItem(
          `eva_profile_edits_${currentUser.id}`,
          JSON.stringify(updatedHistory)
        );
        setRecentEdits(updatedHistory);
      }

      // 5. Immediately update global user, users list, reels, and posts state in the app
      const updatedUserPayload = {
        ...currentUser,
        id: String(uid),
        name: cleanName,
        full_name: cleanName,
        displayName: cleanName,
        display_name: cleanName,
        username: cleanUsername,
        handle: cleanHandle,
        bio: cleanBio,
        avatar: finalAvatarUrl || undefined,
        avatar_url: finalAvatarUrl || undefined,
        photoURL: finalAvatarUrl || undefined,
      };

      saveStoredSessionUser(updatedUserPayload as any);
      if (setCurrentUser) {
        setCurrentUser(updatedUserPayload);
      }

      if (setUsers) {
        setUsers((prev) => {
          const exists = prev.some((u) => String(u.id) === String(uid));
          if (!exists) return [updatedUserPayload as any, ...prev];
          return prev.map((u) =>
            String(u.id) === String(uid) ? { ...u, ...updatedUserPayload } : u
          );
        });
      }

      if (setReels) {
        setReels((prev) =>
          prev.map((r) => {
            const isMine =
              String(r.authorId) === String(uid) ||
              String((r as any).user_id) === String(uid) ||
              String(r.author?.id) === String(uid);
            if (!isMine) return r;
            return {
              ...r,
              user_name: cleanName,
              user_avatar: finalAvatarUrl || undefined,
              author: {
                ...(r.author || updatedUserPayload),
                id: String(uid),
                username: cleanName,
                handle: cleanHandle,
                avatar: finalAvatarUrl || undefined,
              },
            } as any;
          })
        );
      }

      if (setPosts) {
        setPosts((prev) =>
          prev.map((p) => {
            if (String(p.authorId) !== String(uid) && String(p.author?.id) !== String(uid)) {
              return p;
            }
            return {
              ...p,
              author: {
                ...(p.author || updatedUserPayload),
                id: String(uid),
                username: cleanName,
                handle: cleanHandle,
                avatar: finalAvatarUrl || undefined,
              },
            };
          })
        );
      }

      try {
        localStorage.setItem(SESSION_KEY, JSON.stringify(updatedUserPayload));
        localStorage.setItem('eva_session_user', JSON.stringify(updatedUserPayload));
        localStorage.setItem('eva_user', JSON.stringify(updatedUserPayload));
      } catch {}

      showToast('تم تحديث بياناتك بنجاح ✨', undefined, 'success');
      onBack();
    } catch (err: any) {
      console.error('Save error:', err);
      showToast('حدث خطأ أثناء حفظ البيانات', err?.message || 'تأكد من الاتصال بالإنترنت', 'error');
    } finally {
      setIsSaving(false);
      setIsModeratingAvatar(false);
    }
  };

  const currentDisplayAvatar = previewAvatar || avatarUrl || currentUser?.avatar || currentUser?.photoURL;

  return (
    <div className="w-full min-h-screen bg-white text-gray-900 dark:bg-[#07060D] dark:text-slate-100 flex flex-col pt-3 pb-24 px-3 sm:px-4 space-y-5 select-none animate-in fade-in duration-200 transition-colors">
      {/* 1. TOP HEADER (RTL Layout) */}
      <header className="sticky top-0 z-30 w-full glass-card gpu-layer rounded-2xl p-3 border border-gray-200 dark:border-violet-500/25 bg-white/96 dark:bg-[#0C0A19]/96 backdrop-blur-md flex items-center justify-between gap-3 shadow-lg">
        {/* Right Corner in RTL: Cancel / Back Button */}
        <button
          type="button"
          onClick={onBack}
          disabled={isSaving}
          className="p-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 hover:text-gray-900 border border-gray-200 dark:bg-[#14112B] dark:text-slate-300 dark:hover:text-white dark:border-violet-500/30 transition-all active:scale-95 flex items-center justify-center shrink-0 disabled:opacity-50 cursor-pointer"
          title="إلغاء والعودة"
        >
          <ArrowRight className="w-5 h-5" />
        </button>

        {/* Center Title */}
        <h2 className="text-sm font-bold text-gray-900 dark:text-white tracking-tight flex items-center gap-1.5">
          <span>تعديل الملف الشخصي</span>
        </h2>

        {/* Left Corner in RTL: Glowing Save Button */}
        <button
          type="button"
          onClick={handleSave}
          disabled={isSaving || (isLimitReached && (name !== currentUser?.name || username !== currentUser?.username))}
          className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-purple-600 via-indigo-600 to-pink-600 shadow-md shadow-purple-600/40 hover:scale-105 active:scale-95 transition-all border border-white/20 flex items-center gap-1.5 disabled:opacity-50 disabled:scale-100 shrink-0 cursor-pointer"
        >
          {isSaving ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>{isModeratingAvatar ? MEDIA_MODERATION_CHECKING_LABEL : 'جاري الحفظ...'}</span>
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
      <section className="glass-card rounded-2xl p-5 border border-gray-200 dark:border-violet-500/20 bg-gray-50/80 dark:bg-gradient-to-b dark:from-[#13102B] dark:to-[#0A0918] flex flex-col items-center justify-center text-center space-y-3 relative overflow-hidden transition-colors">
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
        <div className="relative group cursor-pointer" onClick={() => fileInputRef.current?.click()}>
          <div className="p-[3px] rounded-full bg-gradient-to-tr from-cyan-400 via-violet-500 to-pink-500 shadow-[0_0_25px_rgba(168,85,247,0.5)] transition-transform group-hover:scale-105">
            <UserAvatar
              name={name || username || 'عضو إيفا'}
              avatarUrl={currentDisplayAvatar}
              size="xl"
            />
          </div>

          {/* Floating Camera Overlay Badge */}
          <div className="absolute bottom-0 end-0 p-2 rounded-full bg-gradient-to-r from-purple-600 to-pink-600 text-white border-2 border-white dark:border-[#07060D] shadow-lg shadow-purple-900/80 group-hover:scale-110 transition-transform">
            <Camera className="w-4 h-4" />
          </div>
        </div>

        {/* Change Photo Button */}
        <div>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="text-xs font-bold text-purple-700 dark:text-violet-300 hover:text-pink-600 dark:hover:text-pink-300 flex items-center gap-1.5 bg-purple-100 hover:bg-purple-200 dark:bg-violet-950/60 dark:hover:bg-violet-900/80 px-4 py-2 rounded-xl border border-purple-200 dark:border-violet-500/30 transition-all shadow-xs cursor-pointer"
          >
            <ImageIcon className="w-4 h-4 text-pink-500" />
            <span>تغيير الصورة الشخصية من المعرض</span>
          </button>
          <p className="text-[10px] text-gray-500 dark:text-slate-400 mt-1">
            اختر صورة من استوديو جوالك ليتم تحديثها فوراً
          </p>
        </div>
      </section>

      {/* 3. FORM FIELDS & RATE LIMIT GUARDIAN */}
      <form onSubmit={handleSave} className="space-y-4">
        {/* Rate Limit Info Card */}
        <div className={`p-3.5 rounded-2xl border text-xs space-y-1.5 transition-all ${
          isLimitReached
            ? 'bg-rose-50 border-rose-200 text-rose-700 dark:bg-rose-950/40 dark:border-rose-500/40 dark:text-rose-200'
            : 'bg-gray-50 border-gray-200 text-gray-700 dark:bg-[#100D26] dark:border-violet-500/25 dark:text-slate-300'
        }`}>
          <div className="flex items-center justify-between font-bold">
            <span className="flex items-center gap-1.5">
              <ShieldAlert className={`w-4 h-4 ${isLimitReached ? 'text-rose-500 animate-pulse' : 'text-amber-500'}`} />
              <span>سياسة تعديل اسم المستخدم</span>
            </span>
            <span className={`px-2 py-0.5 rounded-full font-mono font-extrabold text-[10px] ${
              isLimitReached ? 'bg-rose-100 text-rose-700 dark:bg-rose-900 dark:text-rose-200' : 'bg-violet-100 text-violet-700 dark:bg-violet-900/80 dark:text-violet-200'
            }`}>
              المتبقي: {editsRemaining} / {EDIT_LIMIT}
            </span>
          </div>

          <p className="text-[11px] text-gray-600 dark:text-slate-300 leading-relaxed">
            يحق لك تغيير اسم المستخدم والاسم الكامل {EDIT_LIMIT} مرات كحد أقصى خلال نافذة 6 أيام (144 ساعة).
          </p>

          {isLimitReached && (
            <div className="pt-1 text-[11px] font-bold text-rose-600 dark:text-rose-300 flex items-center gap-1">
              <Info className="w-3.5 h-3.5 text-rose-500 shrink-0" />
              <span>
                استنفدت المحاولات الـ 3. ينتهي الإغلاق بعد: {getNextResetTimeFormatted()}
              </span>
            </div>
          )}
        </div>

        {/* Display Name Field */}
        <div className="glass-card p-4 rounded-2xl border border-gray-200 dark:border-violet-500/20 bg-white dark:bg-transparent space-y-1.5 transition-colors">
          <label className="block text-xs font-bold text-gray-900 dark:text-white">الاسم الكامل (Display Name):</label>
          <input
            type="text"
            value={name}
            disabled={isLimitReached && name !== (currentUser?.name || currentUser?.username)}
            onChange={(e) => setName(e.target.value)}
            placeholder="ادخل اسمك الكامل..."
            className="w-full bg-gray-50 border border-gray-200 focus:border-pink-500 text-gray-900 placeholder:text-gray-400 dark:bg-[#120F2A] dark:border-violet-500/30 dark:focus:border-pink-500 rounded-xl px-3.5 py-2.5 text-xs dark:text-white dark:placeholder:text-slate-500 focus:outline-none transition-colors disabled:opacity-50"
          />
        </div>

        {/* Username Handle Field */}
        <div className="glass-card p-4 rounded-2xl border border-gray-200 dark:border-violet-500/20 bg-white dark:bg-transparent space-y-1.5 transition-colors">
          <label className="block text-xs font-bold text-gray-900 dark:text-white">اسم المستخدم (@Username):</label>
          <div className="relative">
            <span className="absolute start-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-slate-400 font-mono text-xs">@</span>
            <input
              type="text"
              value={username}
              disabled={isLimitReached && username !== currentUser?.username}
              onChange={(e) => handleHandleChange(e.target.value)}
              placeholder="username"
              className="w-full bg-gray-50 border border-gray-200 focus:border-pink-500 text-gray-900 placeholder:text-gray-400 dark:bg-[#120F2A] dark:border-violet-500/30 dark:focus:border-pink-500 rounded-xl ps-8 pe-3.5 py-2.5 text-xs dark:text-white dark:placeholder:text-slate-500 focus:outline-none font-mono transition-colors disabled:opacity-50"
            />
          </div>
          {handleError ? (
            <p className="text-[10px] text-rose-500 font-medium flex items-center gap-1 mt-1">
              <AlertCircle className="w-3 h-3 shrink-0" />
              <span>{handleError}</span>
            </p>
          ) : (
            <p className="text-[10px] text-gray-500 dark:text-slate-400 mt-1">
              يُسمح بالأحرف الإنجليزية والأرقام والشحطة السفلية (_)
            </p>
          )}
        </div>

        {/* Bio Field */}
        <div className="glass-card p-4 rounded-2xl border border-gray-200 dark:border-violet-500/20 bg-white dark:bg-transparent space-y-1.5 transition-colors">
          <div className="flex items-center justify-between text-xs font-bold text-gray-900 dark:text-white">
            <label>النبذة التعريفية (Bio):</label>
            <span className={`text-[10px] font-mono ${bio.length > 150 ? 'text-rose-500' : 'text-gray-400 dark:text-slate-400'}`}>
              {bio.length} / 150
            </span>
          </div>
          <textarea
            value={bio}
            onChange={(e) => setBio(e.target.value.slice(0, 150))}
            placeholder="اكتب نبذة مميزة عنك في مجتمع إيفا النيوني..."
            rows={3}
            className="w-full bg-gray-50 border border-gray-200 focus:border-pink-500 text-gray-900 placeholder:text-gray-400 dark:bg-[#120F2A] dark:border-violet-500/30 dark:focus:border-pink-500 rounded-xl p-3 text-xs dark:text-white dark:placeholder:text-slate-500 focus:outline-none transition-colors resize-none leading-relaxed"
          />
        </div>
      </form>
    </div>
  );
};

export default EditProfileScreen;
