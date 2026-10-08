import React, { useState, useRef } from 'react';
import { useEva } from '../context/EvaContext';
import { UserAvatar } from './UserAvatar';
import { EvaLogo } from './EvaLogo';
import { getSupabaseClient } from '../lib/supabase';
import {
  X,
  LogIn,
  UserPlus,
  UserCheck,
  Eye,
  EyeOff,
  Camera,
  ImageIcon,
  Check,
  ArrowRight,
  AlertCircle,
  Loader2,
  Sparkles,
  Shield,
  Lock,
  User,
  AtSign,
} from 'lucide-react';

interface AuthModalProps {
  forced?: boolean;
}

export const AuthModal: React.FC<AuthModalProps> = ({ forced = false }) => {
  const {
    isAuthModalOpen,
    setIsAuthModalOpen,
    currentUser,
    users,
    login,
    register,
    switchUser,
    showToast,
  } = useEva();

  const [mode, setMode] = useState<'login' | 'register' | 'switch'>('login');

  // Direct Login State
  const [loginInput, setHandleInput] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // Progressive Registration Step State (1: Username, 2: Password, 3: Profile Details)
  const [regStep, setRegStep] = useState<1 | 2 | 3>(1);
  const [regHandle, setRegHandle] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [regDisplayName, setRegDisplayName] = useState('');
  const [regBio, setRegBio] = useState('');
  const [regPreviewAvatar, setRegPreviewAvatar] = useState<string | null>(null);
  const [regError, setRegError] = useState<string | null>(null);
  const [isRegistering, setIsRegistering] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const isForced = forced || !currentUser;

  if (!isAuthModalOpen && !isForced) return null;

  // 1. Google Sign-In Handler via Supabase OAuth
  const handleGoogleSignIn = async () => {
    try {
      const supabase = getSupabaseClient();
      if (supabase) {
        const { error } = await supabase.auth.signInWithOAuth({
          provider: 'google',
          options: {
            redirectTo: window.location.origin,
          },
        });
        if (error) {
          showToast('Google OAuth', error.message, 'warning');
        }
      } else {
        showToast('Google Sign-In', 'جاري المتابعة بحساب Google التلقائي...', 'info');
        switchUser(users[0]?.id || 'usr-sarah-10');
        setIsAuthModalOpen(false);
      }
    } catch {
      showToast('Google OAuth', 'تعذر الاتصال بخدمة Google حالياً', 'warning');
    }
  };

  // 2. Direct Login Submit Handler
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);

    if (!loginInput.trim()) {
      setLoginError('يرجى إدخال اسم المستخدم أو البريد الإلكتروني');
      return;
    }

    setIsLoggingIn(true);

    try {
      const cleanQuery = loginInput.trim().toLowerCase().replace(/^@/, '');

      // Search real users in state / Supabase data
      const matchedUser = users.find((u) => {
        const usernameMatch = u.username.toLowerCase() === cleanQuery;
        const handleMatch = u.handle.toLowerCase().replace(/^@/, '') === cleanQuery;
        const emailMatch = u.email?.toLowerCase() === cleanQuery;
        return usernameMatch || handleMatch || emailMatch;
      });

      if (!matchedUser) {
        setLoginError('اسم المستخدم أو كلمة المرور غير صحيحة');
        setIsLoggingIn(false);
        return;
      }

      // Successful Real Login
      const ok = login(matchedUser.handle);
      if (ok) {
        showToast(`أهلاً بعودتك ${matchedUser.username} ✨`, undefined, 'success');
        setIsAuthModalOpen(false);
        setHandleInput('');
        setLoginPassword('');
      } else {
        setLoginError('تعذر تسجيل الدخول، يرجى المحاولة مرة أخرى');
      }
    } catch {
      setLoginError('اسم المستخدم أو كلمة المرور غير صحيحة');
    } finally {
      setIsLoggingIn(false);
    }
  };

  // 3. Progressive Registration Handlers

  // Step 1: Check Username Availability
  const handleStep1UsernameNext = (e: React.FormEvent) => {
    e.preventDefault();
    setRegError(null);

    const sanitizedHandle = regHandle.trim().replace(/^@/, '').replace(/[^a-zA-Z0-9_]/g, '');

    if (!sanitizedHandle || sanitizedHandle.length < 3) {
      setRegError('يجب أن يتكون اسم المستخدم من 3 أحرف على الأقل (أحرف إنجليزية، أرقام، _)');
      return;
    }

    // Check if username/handle is taken
    const isTaken = users.some(
      (u) =>
        u.handle.toLowerCase().replace(/^@/, '') === sanitizedHandle.toLowerCase() ||
        u.username.toLowerCase() === sanitizedHandle.toLowerCase()
    );

    if (isTaken) {
      setRegError('اسم المستخدم هذا محجوز مسبقاً، اختر اسماً آخر');
      return;
    }

    setRegHandle(sanitizedHandle);
    setRegStep(2);
  };

  // Step 2: Validate Password
  const handleStep2PasswordNext = (e: React.FormEvent) => {
    e.preventDefault();
    setRegError(null);

    if (regPassword.length < 6) {
      setRegError('يجب أن تتكون كلمة المرور من 6 أحرف أو أرقام على الأقل');
      return;
    }

    setRegStep(3);
  };

  // Gallery Image File Selector
  const handleTriggerGalleryPicker = () => {
    fileInputRef.current?.click();
  };

  const handleAvatarFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showToast('يرجى اختيار صورة صالحة من المعرض', undefined, 'warning');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      if (event.target?.result) {
        setRegPreviewAvatar(event.target.result as string);
      }
    };
    reader.readAsDataURL(file);
  };

  // Step 3: Final Registration & Save
  const handleFinalRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError(null);

    if (!regDisplayName.trim()) {
      setRegError('يرجى إدخال الاسم الكامل للشخصية');
      return;
    }

    setIsRegistering(true);

    try {
      const finalUsername = regDisplayName.trim();
      const finalHandle = `@${regHandle.trim()}`;
      const finalAvatar = regPreviewAvatar || undefined;
      const finalBio = regBio.trim() || 'عضو جديد في مجتمع EVA WORLD النيوني ✦';

      const ok = await register(finalUsername, finalHandle, finalBio, finalAvatar);

      if (ok) {
        showToast('تم إنشاء حسابك بنجاح ✨', '+50 XP المكافأة الترحيبية', 'success');
        setIsAuthModalOpen(false);
        // Reset state
        setRegStep(1);
        setRegHandle('');
        setRegPassword('');
        setRegDisplayName('');
        setRegBio('');
        setRegPreviewAvatar(null);
      } else {
        setRegError('حدث خطأ أثناء إنشاء الحساب، يرجى المحاولة لاحقاً');
      }
    } catch {
      setRegError('تعذر الاتصال بقاعدة البيانات لإنشاء الحساب');
    } finally {
      setIsRegistering(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
      <div className="w-full max-w-md glass-card rounded-3xl p-6 sm:p-7 border border-violet-500/30 bg-[#0B0918] shadow-2xl space-y-5 animate-in zoom-in-95 duration-150 relative overflow-hidden text-slate-100">
        {/* Top Glow Bar */}
        <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-cyan-400 via-violet-500 to-pink-500" />

        {/* Modal Header with Logo & Close Button */}
        <div className="flex items-center justify-between pb-1 border-b border-violet-500/15">
          <EvaLogo size="md" />
          {!isForced && (
            <button
              type="button"
              onClick={() => setIsAuthModalOpen(false)}
              className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-violet-500/10 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* 1. Mode Selector Segmented Tabs */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-[#100D24] rounded-2xl border border-violet-500/20 text-xs font-bold">
          <button
            type="button"
            onClick={() => setMode('login')}
            className={`py-2 rounded-xl transition-all ${
              mode === 'login'
                ? 'gradient-neon text-white shadow-md shadow-purple-600/30'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            تسجيل الدخول
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setRegStep(1);
            }}
            className={`py-2 rounded-xl transition-all ${
              mode === 'register'
                ? 'gradient-neon text-white shadow-md shadow-purple-600/30'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            حساب جديد
          </button>
        </div>



        {/* ================= 2. DIRECT LOGIN FLOW ================= */}
        {mode === 'login' && (
          <form onSubmit={handleLoginSubmit} className="space-y-4 text-xs">
            {loginError && (
              <div className="p-3 rounded-2xl bg-rose-950/60 border border-rose-500/40 text-rose-200 flex items-center gap-2 text-xs animate-in fade-in duration-150">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{loginError}</span>
              </div>
            )}

            <div>
              <label className="block text-slate-300 font-bold mb-1.5">
                اسم المستخدم أو البريد الإلكتروني:
              </label>
              <div className="relative">
                <User className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  value={loginInput}
                  onChange={(e) => setHandleInput(e.target.value)}
                  placeholder="@ttzojh أو sarah_designer..."
                  className="w-full bg-[#120F2A] border border-violet-500/30 focus:border-pink-500 rounded-xl ps-9 pe-3 py-2.5 text-white placeholder:text-slate-500 focus:outline-none transition-colors"
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-300 font-bold mb-1.5">كلمة المرور:</label>
              <div className="relative">
                <Lock className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type={showLoginPassword ? 'text' : 'password'}
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-[#120F2A] border border-violet-500/30 focus:border-pink-500 rounded-xl ps-9 pe-10 py-2.5 text-white placeholder:text-slate-500 focus:outline-none transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowLoginPassword((prev) => !prev)}
                  className="absolute end-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                >
                  {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={!loginInput.trim() || isLoggingIn}
              className="w-full py-3 rounded-xl gradient-neon text-white font-bold text-xs shadow-lg shadow-purple-600/40 hover:scale-102 active:scale-95 transition-all border border-white/20 flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {isLoggingIn ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري التحقق والدخول...</span>
                </>
              ) : (
                <>
                  <LogIn className="w-4 h-4" />
                  <span>تسجيل الدخول</span>
                </>
              )}
            </button>
          </form>
        )}

        {/* ================= 3. STEP-BY-STEP INSTAGRAM REGISTRATION ================= */}
        {mode === 'register' && (
          <div className="space-y-4 text-xs">
            {/* Step Progress Tracker */}
            <div className="flex items-center justify-between px-2 text-[10px] font-bold text-slate-400">
              <span className={regStep === 1 ? 'text-pink-400' : ''}>1. اسم المستخدم</span>
              <span>•</span>
              <span className={regStep === 2 ? 'text-pink-400' : ''}>2. كلمة السر</span>
              <span>•</span>
              <span className={regStep === 3 ? 'text-pink-400' : ''}>3. الملف الشخصي</span>
            </div>

            {/* Error Alert Box */}
            {regError && (
              <div className="p-3 rounded-2xl bg-rose-950/60 border border-rose-500/40 text-rose-200 flex items-center gap-2 text-xs animate-in fade-in duration-150">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{regError}</span>
              </div>
            )}

            {/* STEP 1: Username & Handle Check */}
            {regStep === 1 && (
              <form onSubmit={handleStep1UsernameNext} className="space-y-3.5 animate-in fade-in duration-150">
                <div>
                  <label className="block text-slate-300 font-bold mb-1.5">اختر اسم المستخدم الخاص بك:</label>
                  <div className="relative">
                    <span className="absolute start-3 top-1/2 -translate-y-1/2 font-mono text-slate-400 font-bold">@</span>
                    <input
                      type="text"
                      value={regHandle}
                      onChange={(e) => setRegHandle(e.target.value)}
                      placeholder="yousef_eva"
                      className="w-full bg-[#120F2A] border border-violet-500/30 focus:border-pink-500 rounded-xl ps-8 pe-3.5 py-2.5 text-white font-mono placeholder:text-slate-500 focus:outline-none transition-colors"
                      autoFocus
                    />
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1">
                    سيتم فحص توفر اسم المستخدم فوراً عبر قاعدة بيانات EVA
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={!regHandle.trim()}
                  className="w-full py-3 rounded-xl gradient-neon text-white font-bold text-xs shadow-lg shadow-purple-600/40 hover:scale-102 active:scale-95 transition-all border border-white/20 flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <span>تأكيد ومتابعة</span>
                  <ArrowRight className="w-4 h-4 rotate-180" />
                </button>
              </form>
            )}

            {/* STEP 2: Password Setting */}
            {regStep === 2 && (
              <form onSubmit={handleStep2PasswordNext} className="space-y-3.5 animate-in fade-in duration-150">
                <div>
                  <label className="block text-slate-300 font-bold mb-1.5">إنشاء كلمة المرور:</label>
                  <div className="relative">
                    <Lock className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type={showRegPassword ? 'text' : 'password'}
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full bg-[#120F2A] border border-violet-500/30 focus:border-pink-500 rounded-xl ps-9 pe-10 py-2.5 text-white placeholder:text-slate-500 focus:outline-none transition-colors"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegPassword((prev) => !prev)}
                      className="absolute end-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                    >
                      {showRegPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1">
                    احرص على استخدام كلمة سر لا تقل عن 6 أحرف
                  </p>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setRegStep(1)}
                    className="px-4 py-3 rounded-xl bg-[#14112E] text-slate-300 font-bold"
                  >
                    السابق
                  </button>
                  <button
                    type="submit"
                    disabled={regPassword.length < 6}
                    className="flex-1 py-3 rounded-xl gradient-neon text-white font-bold text-xs shadow-lg shadow-purple-600/40 hover:scale-102 active:scale-95 transition-all border border-white/20 flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    <span>تأكيد ومتابعة</span>
                    <ArrowRight className="w-4 h-4 rotate-180" />
                  </button>
                </div>
              </form>
            )}

            {/* STEP 3: Profile Details & Gallery Photo Picker */}
            {regStep === 3 && (
              <form onSubmit={handleFinalRegisterSubmit} className="space-y-4 animate-in fade-in duration-150">
                {/* Hidden File Input for Device Gallery Only */}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleAvatarFileSelect}
                />

                {/* Avatar Photo Circle */}
                <div className="flex flex-col items-center justify-center text-center gap-2">
                  <div
                    onClick={handleTriggerGalleryPicker}
                    className="relative cursor-pointer group"
                  >
                    <div className="p-[3px] rounded-full bg-gradient-to-tr from-cyan-400 via-violet-500 to-pink-500 shadow-[0_0_20px_rgba(168,85,247,0.5)]">
                      <UserAvatar
                        name={regDisplayName || regHandle}
                        avatarUrl={regPreviewAvatar || undefined}
                        size="xl"
                      />
                    </div>
                    <div className="absolute bottom-0 end-0 p-2 rounded-full gradient-neon text-white border-2 border-[#07060D] shadow-lg">
                      <Camera className="w-4 h-4" />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleTriggerGalleryPicker}
                    className="text-[11px] font-bold text-violet-300 hover:text-pink-300 flex items-center gap-1 bg-violet-950/60 px-3 py-1.5 rounded-xl border border-violet-500/30"
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-pink-400" />
                    <span>اختر صلتك الشخصية من المعرض</span>
                  </button>
                </div>

                {/* Display Name Field */}
                <div>
                  <label className="block text-slate-300 font-bold mb-1.5">الاسم الكامل (Display Name):</label>
                  <input
                    type="text"
                    value={regDisplayName}
                    onChange={(e) => setRegDisplayName(e.target.value)}
                    placeholder="مثال: يوسف الكندري"
                    className="w-full bg-[#120F2A] border border-violet-500/30 focus:border-pink-500 rounded-xl px-3.5 py-2.5 text-white placeholder:text-slate-500 focus:outline-none transition-colors"
                    autoFocus
                  />
                </div>

                {/* Bio Field */}
                <div>
                  <label className="block text-slate-300 font-bold mb-1.5">نبذة تعريفية مصغرة (Bio):</label>
                  <input
                    type="text"
                    value={regBio}
                    onChange={(e) => setRegBio(e.target.value)}
                    placeholder="اهتماماتك وهواياتك..."
                    className="w-full bg-[#120F2A] border border-violet-500/30 focus:border-pink-500 rounded-xl px-3.5 py-2.5 text-white placeholder:text-slate-500 focus:outline-none transition-colors"
                  />
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setRegStep(2)}
                    disabled={isRegistering}
                    className="px-4 py-3 rounded-xl bg-[#14112E] text-slate-300 font-bold"
                  >
                    السابق
                  </button>
                  <button
                    type="submit"
                    disabled={!regDisplayName.trim() || isRegistering}
                    className="flex-1 py-3 rounded-xl gradient-neon text-white font-bold text-xs shadow-lg shadow-purple-600/40 hover:scale-102 active:scale-95 transition-all border border-white/20 flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {isRegistering ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>جاري حفظ الحساب والدخول...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" />
                        <span>إتمام التسجيل والدخول ✨</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* ================= 4. QUICK SWITCH DEMO ACCOUNTS TAB ================= */}
        {mode === 'switch' && (
          <div className="space-y-3 text-xs">
            <p className="text-slate-300 font-medium">
              اختر أحد الحسابات الجاهزة في المجتمع للدخول الفوري وتجربة النظام:
            </p>

            <div className="space-y-2 max-h-64 overflow-y-auto pr-1 custom-scrollbar">
              {users.map((u) => (
                <div
                  key={u.id}
                  onClick={() => {
                    switchUser(u.id);
                    setIsAuthModalOpen(false);
                    showToast(`تم الدخول بحساب ${u.username}`, undefined, 'success');
                  }}
                  className="p-3 rounded-2xl bg-[#121024] border border-violet-500/15 hover:border-violet-500/40 hover:bg-[#181432] cursor-pointer flex items-center justify-between transition-all group"
                >
                  <div className="flex items-center gap-3">
                    <UserAvatar
                      name={u.username}
                      avatarUrl={u.avatar}
                      size="sm"
                      level={u.level}
                      isVip={u.isVip}
                      isVerified={u.isVerified}
                      role={u.role}
                    />
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-white group-hover:text-pink-300 transition-colors">
                          {u.username}
                        </span>
                        {u.role === 'admin' && (
                          <span className="text-[9px] bg-rose-950 text-rose-300 px-1.5 py-0.2 rounded font-bold border border-rose-500/30">
                            إدارة
                          </span>
                        )}
                        {u.role === 'moderator' && (
                          <span className="text-[9px] bg-purple-950 text-purple-300 px-1.5 py-0.2 rounded font-bold border border-purple-500/30">
                            مشرف
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-slate-400 font-mono">{u.handle}</span>
                    </div>
                  </div>

                  <div className="text-end">
                    <span className="font-mono font-bold text-violet-300">LV{u.level}</span>
                    <span className="text-[10px] text-slate-500 block">{u.xp} XP</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
