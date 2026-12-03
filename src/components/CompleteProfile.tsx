import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sparkles, User, Lock, ArrowLeft, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { supabase, saveStoredSessionUser } from '../lib/supabase';
import { saveProfileToPublicProfiles } from '../lib/profileSync';
import { useEva } from '../context/EvaContext';

export interface CompleteProfileProps {
  onComplete?: () => void;
}

export const CompleteProfile: React.FC<CompleteProfileProps> = ({ onComplete }) => {
  const navigate = useNavigate();
  const { currentUser, setCurrentUser, setCurrentUserId, refreshUserProfile, showToast, session } = useEva();

  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Pre-fill strictly from existing public.profiles row first; only fall back to Google metadata for brand-new accounts
  useEffect(() => {
    const fetchMetadata = async () => {
      try {
        const clientSession = session || (supabase ? (await supabase.auth.getSession()).data.session : null);
        const user = clientSession?.user || currentUser;
        if (!user) return;

        let existingProfile: Record<string, any> | null = null;
        if (supabase && user.id) {
          const { data } = await supabase
            .from('profiles')
            .select('username, full_name, avatar_url')
            .eq('id', user.id)
            .maybeSingle();
          existingProfile = data || null;
        }

        if (existingProfile) {
          if (existingProfile.avatar_url) setAvatarUrl(existingProfile.avatar_url);
          if ((existingProfile.full_name || existingProfile.username) && !fullName) {
            setFullName(existingProfile.full_name || existingProfile.username);
          }
          if (existingProfile.username && !username) {
            setUsername(String(existingProfile.username).replace(/[^a-zA-Z0-9_]/g, '').toLowerCase());
          }
          return;
        }

        const meta = (user as any).user_metadata || {};
        const googleAvatar = meta.avatar_url || meta.picture || (currentUser as any)?.avatar_url || (currentUser as any)?.avatar || '';
        const googleName = meta.full_name || meta.name || (currentUser as any)?.full_name || currentUser?.username || '';
        const suggestedUsername = (user.email?.split('@')[0] || '').replace(/[^a-zA-Z0-9_]/g, '');

        if (googleAvatar) setAvatarUrl(googleAvatar);
        if (googleName && !fullName) setFullName(googleName);
        if (suggestedUsername && !username) setUsername(suggestedUsername);
      } catch (err) {
        console.warn('Metadata pre-fill note:', err);
      }
    };
    fetchMetadata();
  }, [session, currentUser]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const cleanUsername = username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    const cleanFullName = fullName.trim();

    if (!cleanUsername || cleanUsername.length < 3) {
      setErrorMessage('يجب أن يتكون اسم المستخدم من 3 أحرف على الأقل (أحرف إنجليزية وأرقام)');
      return;
    }

    if (!cleanFullName) {
      setErrorMessage('يرجى إدخال الاسم الكامل أو الاسم المستعار');
      return;
    }

    if (password.length < 6) {
      setErrorMessage('يجب أن تتكون كلمة المرور من 6 أحرف على الأقل لحماية حسابك');
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage('كلمتا المرور غير متطابقتين');
      return;
    }

    setIsSubmitting(true);
    try {
      const clientSession = session || (supabase ? (await supabase.auth.getSession()).data.session : null);
      const userId = clientSession?.user?.id || currentUser?.id;
      const userEmail = clientSession?.user?.email || currentUser?.email || `${cleanUsername}@eva.local`;

      if (!userId) {
        throw new Error('لم يتم العثور على جلسة مستخدم صالحة. يرجى إعادة تسجيل الدخول.');
      }

      if (supabase) {
        // 1. Persist to public.profiles (Single Source of Truth)
        const profileRes = await saveProfileToPublicProfiles(supabase, {
          id: userId,
          username: cleanUsername,
          full_name: cleanFullName,
          avatar_url: avatarUrl || null,
          email: userEmail,
        });

        if (!profileRes.ok && profileRes.error && profileRes.error.code !== 'PGRST205') {
          throw profileRes.error;
        }

        // 2. Persist to eva_users for feeds, search & chats
        const { error: evaUserError } = await supabase
          .from('eva_users')
          .upsert({
            id: userId,
            username: cleanUsername,
            handle: `@${cleanUsername}`,
            email: userEmail,
            avatar: avatarUrl || null,
          });

        if (evaUserError) {
          if (evaUserError.code === '23505') {
            const { error: retryErr } = await supabase
              .from('eva_users')
              .upsert({
                id: userId,
                username: `${cleanFullName} (${cleanUsername})`,
                handle: `@${cleanUsername}`,
                email: userEmail,
                avatar: avatarUrl || null,
              });
            if (retryErr) throw retryErr;
          } else {
            throw evaUserError;
          }
        }

        // 3. Link manual password AND overwrite old Google user_metadata in Supabase Auth session
        if (clientSession?.user) {
          const { error: pwdError } = await supabase.auth.updateUser({
            password,
            data: {
              full_name: cleanFullName,
              name: cleanFullName,
              display_name: cleanFullName,
              username: cleanUsername,
              avatar_url: avatarUrl || null,
              picture: avatarUrl || null,
            },
          });
          if (pwdError) {
            console.warn('Auth updateUser warning:', pwdError.message);
          }
        }
      }

      // 4. CRITICAL: Immediately update local Context state & localStorage so Router knows profile is complete
      try {
        localStorage.setItem('eva_onboarding_completed', 'true');
        localStorage.setItem('eva_has_seen_onboarding', 'true');
      } catch {}

      const completedUser = {
        ...(currentUser || {}),
        id: userId,
        username: cleanUsername,
        full_name: cleanFullName,
        display_name: cleanFullName,
        name: cleanFullName,
        handle: `@${cleanUsername}`,
        email: userEmail,
        avatar: avatarUrl || currentUser?.avatar,
        avatar_url: avatarUrl || currentUser?.avatar_url || currentUser?.avatar,
        bio: currentUser?.bio || 'عضو في مجتمع вιѕнσ ✦',
        xp: currentUser?.xp ?? 0,
        level: currentUser?.level ?? 1,
        role: currentUser?.role || ('user' as const),
        status: 'active' as const,
        is_banned: false,
        isVerified: currentUser?.isVerified ?? false,
        isVip: currentUser?.isVip ?? false,
        createdAt: currentUser?.createdAt || new Date().toISOString(),
        lastActiveAt: new Date().toISOString(),
        stats: currentUser?.stats || { postsCount: 0, commentsCount: 0, followersCount: 0, followingCount: 0, likesReceived: 0 },
        badges: currentUser?.badges || ['عضو موثق'],
      };

      saveStoredSessionUser(completedUser as any);
      if (setCurrentUser) {
        setCurrentUser(completedUser);
      }
      if (setCurrentUserId) {
        setCurrentUserId(userId);
      }

      if (refreshUserProfile) {
        await refreshUserProfile();
      }

      showToast('تم إكمال ملفك الشخصي بنجاح! مرحباً بك في EVA', undefined, 'success');

      if (onComplete) {
        onComplete();
      }

      // 5. Navigate to Home cleanly
      navigate('/', { replace: true });
    } catch (error: any) {
      console.error('Profile update error:', error?.message || error);
      const errMsg = error?.message || 'حدث خطأ أثناء حفظ الملف الشخصي';
      setErrorMessage('حدث خطأ أثناء الحفظ: ' + errMsg);
      showToast('حدث خطأ أثناء الحفظ', errMsg, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-gradient-to-br from-slate-950 via-[#07060D] to-slate-900 text-white flex items-center justify-center p-4" dir="rtl">
      <div className="w-full max-w-md bg-zinc-950/75 border border-white/10 backdrop-blur-md rounded-3xl p-6 sm:p-8 shadow-2xl relative overflow-hidden">
        {/* Glow Effects */}
        <div className="absolute -top-24 -right-24 w-48 h-48 bg-purple-600/20 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-48 h-48 bg-pink-600/20 rounded-full blur-3xl pointer-events-none" />

        <div className="text-center mb-6 relative z-10">
          <div className="w-16 h-16 mx-auto mb-3 rounded-2xl bg-gradient-to-tr from-purple-600 to-pink-500 p-0.5 shadow-lg shadow-purple-500/20 flex items-center justify-center">
            {avatarUrl ? (
              <img src={avatarUrl} alt="Avatar" className="w-full h-full rounded-[14px] object-cover" />
            ) : (
              <div className="w-full h-full bg-[#13111C] rounded-[14px] flex items-center justify-center">
                <Sparkles className="w-8 h-8 text-purple-400" />
              </div>
            )}
          </div>
          <h2 className="text-2xl font-black bg-gradient-to-r from-purple-200 via-pink-200 to-white bg-clip-text text-transparent">
            إكمال الملف الشخصي ✦
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            خصص اسم المستخدم وكلمة المرور لتسجيل الدخول بأي طريقة مستقبلاً
          </p>
        </div>

        {errorMessage && (
          <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs sm:text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 relative z-10">
          {/* Full Name */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">الاسم المعروض (الاسم الكامل)</label>
            <div className="relative">
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="مثال: هاني العتيبي"
                className="w-full px-4 py-3 rounded-xl bg-black/40 border border-white/10 text-white placeholder-slate-500 text-sm focus:outline-none focus:border-purple-500 transition-colors pl-10"
              />
              <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5 pointer-events-none" />
            </div>
          </div>

          {/* Username */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">اسم المستخدم (المعرّف @)</label>
            <div className="relative">
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                placeholder="username"
                dir="ltr"
                className="w-full px-4 py-3 rounded-xl bg-black/40 border border-white/10 text-white placeholder-slate-500 text-sm focus:outline-none focus:border-purple-500 transition-colors text-left pl-8"
              />
              <span className="text-slate-400 absolute left-3.5 top-3.5 font-mono text-sm pointer-events-none">@</span>
            </div>
            <p className="text-[10px] text-slate-500 mt-1">أحرف إنجليزية وأرقام وشرطة سفلية فقط</p>
          </div>

          {/* Password */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">تعيين كلمة مرور للحساب</label>
            <div className="relative">
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                dir="ltr"
                className="w-full px-4 py-3 rounded-xl bg-black/40 border border-white/10 text-white placeholder-slate-500 text-sm focus:outline-none focus:border-purple-500 transition-colors pl-10"
              />
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5 pointer-events-none" />
            </div>
          </div>

          {/* Confirm Password */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">تأكيد كلمة المرور</label>
            <div className="relative">
              <input
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                dir="ltr"
                className="w-full px-4 py-3 rounded-xl bg-black/40 border border-white/10 text-white placeholder-slate-500 text-sm focus:outline-none focus:border-purple-500 transition-colors pl-10"
              />
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5 pointer-events-none" />
            </div>
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full mt-2 py-3 px-6 rounded-xl font-bold text-sm bg-gradient-to-r from-purple-600 via-pink-600 to-purple-600 hover:from-purple-500 hover:to-pink-500 text-white shadow-lg shadow-purple-600/30 transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>جاري حفظ البيانات...</span>
              </>
            ) : (
              <>
                <span>تأكيد ومتابعة إلى EVA</span>
                <ArrowLeft className="w-4 h-4" />
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};

export default CompleteProfile;
